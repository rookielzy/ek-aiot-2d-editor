import type { CanvasNodeRef, CanvasPlanOperation } from "../contracts/types";
import { compareStableText } from "../internal/stable-order";
import type { PlanCompilerIssue } from "./types";

function collectNodeRefs(operation: CanvasPlanOperation): readonly CanvasNodeRef[] {
  if (operation.kind === "create_devices") return [];
  if (operation.kind === "update_devices") return operation.updates.map((item) => item.target);
  if (operation.kind === "delete_devices" || operation.kind === "layout_devices") {
    return operation.targets;
  }
  if (operation.kind === "connect_ports" || operation.kind === "disconnect_ports") {
    return operation.connections.flatMap((connection) => [
      connection.source.node,
      connection.target.node,
    ]);
  }
  return operation.bindings.map((binding) => binding.target);
}

export function sortPlanOperations(
  operations: readonly CanvasPlanOperation[],
):
  | { readonly status: "sorted"; readonly operations: readonly CanvasPlanOperation[] }
  | { readonly status: "failed"; readonly issue: PlanCompilerIssue } {
  const byId = new Map(operations.map((operation) => [operation.operationId, operation]));
  const ownerByPlanRef = new Map<string, string>();
  for (const operation of operations) {
    if (operation.kind !== "create_devices") continue;
    for (const device of operation.devices)
      ownerByPlanRef.set(device.planRef, operation.operationId);
  }
  const dependencies = new Map<string, Set<string>>();
  for (const operation of operations) {
    const current = new Set(operation.dependsOn);
    for (const dependency of current) {
      if (!byId.has(dependency)) {
        return {
          status: "failed",
          issue: {
            code: "OPERATION_REFERENCE_NOT_FOUND",
            path: "$.operations",
            message: `Unknown operation dependency ${dependency}`,
            operationId: operation.operationId,
          },
        };
      }
    }
    for (const reference of collectNodeRefs(operation)) {
      if (!("planRef" in reference)) continue;
      const owner = ownerByPlanRef.get(reference.planRef);
      if (!owner) {
        return {
          status: "failed",
          issue: {
            code: "PLAN_REFERENCE_NOT_FOUND",
            path: "$.operations",
            message: `Unknown planRef ${reference.planRef}`,
            operationId: operation.operationId,
          },
        };
      }
      if (owner !== operation.operationId) current.add(owner);
    }
    dependencies.set(operation.operationId, current);
  }

  const remaining = new Map(
    [...dependencies.entries()].map(([operationId, values]) => [operationId, new Set(values)]),
  );
  const sorted: CanvasPlanOperation[] = [];
  while (remaining.size > 0) {
    const ready = [...remaining.entries()]
      .filter(([, values]) => values.size === 0)
      .map(([operationId]) => operationId)
      .sort(compareStableText);
    if (ready.length === 0) {
      return {
        status: "failed",
        issue: {
          code: "DEPENDENCY_CYCLE",
          path: "$.operations",
          message: "Operation dependency graph contains a cycle",
        },
      };
    }
    for (const operationId of ready) {
      const operation = byId.get(operationId);
      if (operation) sorted.push(operation);
      remaining.delete(operationId);
      for (const values of remaining.values()) values.delete(operationId);
    }
  }
  return { status: "sorted", operations: sorted };
}
