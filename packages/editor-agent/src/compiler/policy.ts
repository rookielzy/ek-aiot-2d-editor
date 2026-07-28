import { CANVAS_PLAN_OPERATION_KINDS, type CanvasChangePlanV1 } from "../contracts/types";
import type { AgentCapabilityPolicy, PlanCompilerIssue } from "./types";

export function createDefaultAgentCapabilityPolicy(revision: string): AgentCapabilityPolicy {
  return {
    revision,
    allowedOperations: [...CANVAS_PLAN_OPERATION_KINDS],
    limits: {
      operations: 100,
      createdDevices: 100,
      updatedDevices: 100,
      deletedDevices: 100,
      connectionChanges: 200,
      bindingChanges: 200,
      cascadeDeletes: 100,
    },
  };
}

function limitIssue(label: string, actual: number, limit: number): PlanCompilerIssue {
  return {
    code: "POLICY_LIMIT_EXCEEDED",
    path: "$.operations",
    message: `${label} count ${actual} exceeds policy limit ${limit}`,
  };
}

export function validatePlanPolicy(
  plan: CanvasChangePlanV1,
  policy: AgentCapabilityPolicy,
): readonly PlanCompilerIssue[] {
  const allowed = new Set(policy.allowedOperations);
  for (const operation of plan.operations) {
    if (!allowed.has(operation.kind)) {
      return [
        {
          code: "OPERATION_NOT_ALLOWED",
          path: "$.operations",
          message: `Operation ${operation.kind} is not allowed by policy`,
          operationId: operation.operationId,
        },
      ];
    }
  }
  const createdDevices = plan.operations.reduce(
    (count, operation) =>
      count + (operation.kind === "create_devices" ? operation.devices.length : 0),
    0,
  );
  const updatedDevices = plan.operations.reduce(
    (count, operation) =>
      count + (operation.kind === "update_devices" ? operation.updates.length : 0),
    0,
  );
  const deletedDevices = plan.operations.reduce(
    (count, operation) =>
      count + (operation.kind === "delete_devices" ? operation.targets.length : 0),
    0,
  );
  const connectionChanges = plan.operations.reduce(
    (count, operation) =>
      count +
      (operation.kind === "connect_ports" || operation.kind === "disconnect_ports"
        ? operation.connections.length
        : 0),
    0,
  );
  const bindingChanges =
    plan.unresolvedBindings.length +
    plan.operations.reduce(
      (count, operation) =>
        count +
        (operation.kind === "upsert_bindings" || operation.kind === "delete_bindings"
          ? operation.bindings.length
          : 0),
      0,
    );
  const checks: Array<[string, number, number]> = [
    ["operation", plan.operations.length, policy.limits.operations],
    ["created device", createdDevices, policy.limits.createdDevices],
    ["updated device", updatedDevices, policy.limits.updatedDevices],
    ["deleted device", deletedDevices, policy.limits.deletedDevices],
    ["connection change", connectionChanges, policy.limits.connectionChanges],
    ["binding change", bindingChanges, policy.limits.bindingChanges],
  ];
  const failed = checks.find(([, actual, limit]) => actual > limit);
  return failed ? [limitIssue(...failed)] : [];
}
