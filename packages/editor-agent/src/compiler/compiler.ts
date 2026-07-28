import {
  createAddNodeFromMaterialCommand,
  createConnectPortsCommand,
  createDeleteNodesCommand,
  createDisconnectPortsCommand,
  createHeadlessEditor,
  createLayoutNodesCommand,
  createRemoveNodeDataBindingCommand,
  createSetNodeNameCommand,
  createUpsertNodeDataBindingCommand,
  createUpsertNodePendingDataBindingCommand,
  type DataBindingItem,
  type DocumentCommand,
  type EditorDocument,
  type PendingDataBindingItem,
} from "@ek-aiot/2d-editor-core";

import { parseCanvasChangePlan } from "../contracts/plan";
import type { CanvasChangePlanV1, CanvasNodeRef, CanvasPlanOperation } from "../contracts/types";
import { compareStableText } from "../internal/stable-order";
import { sortPlanOperations } from "./graph";
import { allocateStableIdentity, hashCanonicalValue } from "./hash";
import { buildPlanImpactSummary } from "./impact";
import { validatePlanPolicy } from "./policy";
import { compiledPlanIntegrityPayload, sealCompiledPlan } from "./seal";
import {
  EDITOR_AGENT_ALGORITHM_REVISION,
  type CompileCanvasChangePlanInput,
  type CompileCanvasChangePlanResult,
  type CompiledCommandDescriptor,
  type CompiledPlan,
  type PlanCompilerIssue,
} from "./types";

const DEFAULT_PLACEMENT = {
  direction: "row",
  spacing: "normal",
  region: "canvas",
} as const;

function feedback(issues: readonly PlanCompilerIssue[]): CompileCanvasChangePlanResult {
  return {
    status: "failed",
    feedback: {
      issues,
      requiresClarification: issues.some((item) => item.code === "SELECTOR_NOT_ALLOWED"),
    },
  };
}

function compilerIssue(
  code: PlanCompilerIssue["code"],
  message: string,
  operationId?: string,
): PlanCompilerIssue {
  return {
    code,
    path: operationId ? "$.operations" : "$",
    message,
    ...(operationId ? { operationId } : {}),
  };
}

function resolveNodeId(
  reference: CanvasNodeRef,
  planRefIds: ReadonlyMap<string, string>,
  operationId: string,
): string | PlanCompilerIssue {
  if ("nodeId" in reference) return reference.nodeId;
  return (
    planRefIds.get(reference.planRef) ??
    compilerIssue("PLAN_REFERENCE_NOT_FOUND", `Unknown planRef ${reference.planRef}`, operationId)
  );
}

function isIssue(value: string | PlanCompilerIssue): value is PlanCompilerIssue {
  return typeof value !== "string";
}

function defaultBinding(
  bindingId: string,
  propertyId: string,
  propertyName: string,
): DataBindingItem {
  return {
    id: bindingId,
    status: "resolved",
    propertyId,
    propertyName,
    relativeVisual: {
      x: 0,
      y: -20,
      fontSize: 13,
      fill: "#0f172a",
      fontFamily: "Arial",
      align: "left",
      visible: true,
    },
    format: { unit: "", precision: 1 },
  };
}

async function buildPlanRefIds(
  planId: string,
  operations: readonly CanvasPlanOperation[],
): Promise<Map<string, string>> {
  const entries = await Promise.all(
    operations.flatMap((operation) =>
      operation.kind === "create_devices"
        ? operation.devices.map(
            async (device) =>
              [
                device.planRef,
                await allocateStableIdentity("agent-node", [planId, device.planRef]),
              ] as const,
          )
        : [],
    ),
  );
  return new Map(entries);
}

async function commandIdentity(
  prefix: string,
  planId: string,
  operationId: string,
  itemIndex: number,
): Promise<string> {
  return allocateStableIdentity(prefix, [planId, operationId, String(itemIndex)]);
}

type CompileState = {
  readonly sandbox: ReturnType<typeof createHeadlessEditor>;
  readonly task: Exclude<ReturnType<ReturnType<typeof createHeadlessEditor>["beginTask"]>, never>;
  readonly commands: DocumentCommand[];
  readonly descriptors: CompiledCommandDescriptor[];
  readonly warnings: string[];
};

function runCommand(
  state: CompileState,
  command: DocumentCommand,
  operationId: string,
  targetNodeIds: readonly string[],
): PlanCompilerIssue | null {
  if (state.task.status !== "started") {
    return compilerIssue("COMMAND_FAILED", state.task.message, operationId);
  }
  const result = state.sandbox.executeInTask(state.task.task, command);
  state.commands.push(command);
  state.descriptors.push({
    index: state.descriptors.length,
    operationId,
    commandType: command.type,
    targetNodeIds: [...new Set(targetNodeIds)].sort(compareStableText),
  });
  if (result.status === "failed") {
    return compilerIssue("COMMAND_FAILED", result.message, operationId);
  }
  if (result.status === "no-op") state.warnings.push(`${operationId}:${command.type}:no-op`);
  return null;
}

function ensureNodesExist(
  document: EditorDocument,
  nodeIds: readonly string[],
  operationId: string,
): PlanCompilerIssue | null {
  const available = new Set(document.nodes.map((node) => node.id));
  const missing = nodeIds.find((nodeId) => !available.has(nodeId));
  return missing
    ? compilerIssue("NODE_NOT_FOUND", `Node ${missing} does not exist`, operationId)
    : null;
}

async function compileOperation(input: {
  readonly operation: CanvasPlanOperation;
  readonly planId: string;
  readonly planRefIds: ReadonlyMap<string, string>;
  readonly materialByType: ReadonlyMap<
    string,
    CompileCanvasChangePlanInput["materialCatalog"]["materials"][number]
  >;
  readonly dataPointById: ReadonlyMap<
    string,
    CompileCanvasChangePlanInput["safeDataPointCatalog"]["entries"][number]
  >;
  readonly state: CompileState;
  readonly defaultsApplied: string[];
  readonly bindingOverwriteKeys: Set<string>;
}): Promise<PlanCompilerIssue | null> {
  const { operation, planRefIds, state } = input;
  const resolve = (reference: CanvasNodeRef) =>
    resolveNodeId(reference, planRefIds, operation.operationId);

  if (operation.kind === "create_devices") {
    const createdIds: string[] = [];
    for (const device of operation.devices) {
      const nodeId = planRefIds.get(device.planRef);
      const material = input.materialByType.get(device.materialType);
      if (!nodeId) {
        return compilerIssue(
          "PLAN_REFERENCE_NOT_FOUND",
          `Unknown planRef ${device.planRef}`,
          operation.operationId,
        );
      }
      if (!material) {
        return compilerIssue(
          "MATERIAL_NOT_FOUND",
          `Unknown material ${device.materialType}`,
          operation.operationId,
        );
      }
      const canvas = state.sandbox.exportDocument().canvas.fixedSize;
      const issue = runCommand(
        state,
        createAddNodeFromMaterialCommand({
          nodeId,
          material,
          dropWorld: { x: canvas.width / 2, y: canvas.height / 2 },
        }),
        operation.operationId,
        [nodeId],
      );
      if (issue) return issue;
      createdIds.push(nodeId);
    }
    if (createdIds.length > 0) {
      const placement = operation.placement ?? DEFAULT_PLACEMENT;
      if (!operation.placement)
        input.defaultsApplied.push("create_devices.placement=normal-row-canvas");
      return runCommand(
        state,
        createLayoutNodesCommand({ targetIds: createdIds, ...placement }),
        operation.operationId,
        createdIds,
      );
    }
    return null;
  }

  if (operation.kind === "update_devices") {
    for (const update of operation.updates) {
      const nodeId = resolve(update.target);
      if (isIssue(nodeId)) return nodeId;
      const missing = ensureNodesExist(
        state.sandbox.exportDocument(),
        [nodeId],
        operation.operationId,
      );
      if (missing) return missing;
      const issue = runCommand(
        state,
        createSetNodeNameCommand(nodeId, update.name),
        operation.operationId,
        [nodeId],
      );
      if (issue) return issue;
    }
    return null;
  }

  if (operation.kind === "delete_devices" || operation.kind === "layout_devices") {
    const nodeIds = operation.targets.map(resolve);
    const resolutionIssue = nodeIds.find(isIssue);
    if (resolutionIssue) return resolutionIssue;
    const resolvedIds = nodeIds as string[];
    const missing = ensureNodesExist(
      state.sandbox.exportDocument(),
      resolvedIds,
      operation.operationId,
    );
    if (missing) return missing;
    return runCommand(
      state,
      operation.kind === "delete_devices"
        ? createDeleteNodesCommand({ targetIds: resolvedIds })
        : createLayoutNodesCommand({
            targetIds: resolvedIds,
            direction: operation.direction,
            spacing: operation.spacing,
            region: operation.region,
          }),
      operation.operationId,
      resolvedIds,
    );
  }

  if (operation.kind === "connect_ports") {
    for (const [index, connection] of operation.connections.entries()) {
      const sourceNodeId = resolve(connection.source.node);
      const targetNodeId = resolve(connection.target.node);
      if (isIssue(sourceNodeId)) return sourceNodeId;
      if (isIssue(targetNodeId)) return targetNodeId;
      const missing = ensureNodesExist(
        state.sandbox.exportDocument(),
        [sourceNodeId, targetNodeId],
        operation.operationId,
      );
      if (missing) return missing;
      const source = { nodeId: sourceNodeId, portId: connection.source.portId };
      const target = { nodeId: targetNodeId, portId: connection.target.portId };
      const command = createConnectPortsCommand({
        pipeId: await commandIdentity("agent-pipe", input.planId, operation.operationId, index),
        source,
        target,
        spacing: connection.spacing,
      });
      const issue = runCommand(state, command, operation.operationId, [sourceNodeId, targetNodeId]);
      if (issue) return issue;
    }
    return null;
  }

  if (operation.kind === "disconnect_ports") {
    for (const connection of operation.connections) {
      const sourceNodeId = resolve(connection.source.node);
      const targetNodeId = resolve(connection.target.node);
      if (isIssue(sourceNodeId)) return sourceNodeId;
      if (isIssue(targetNodeId)) return targetNodeId;
      const missing = ensureNodesExist(
        state.sandbox.exportDocument(),
        [sourceNodeId, targetNodeId],
        operation.operationId,
      );
      if (missing) return missing;
      const issue = runCommand(
        state,
        createDisconnectPortsCommand({
          source: { nodeId: sourceNodeId, portId: connection.source.portId },
          target: { nodeId: targetNodeId, portId: connection.target.portId },
        }),
        operation.operationId,
        [sourceNodeId, targetNodeId],
      );
      if (issue) return issue;
    }
    return null;
  }

  if (operation.kind === "upsert_bindings") {
    for (const [index, bindingIntent] of operation.bindings.entries()) {
      const nodeId = resolve(bindingIntent.target);
      if (isIssue(nodeId)) return nodeId;
      const node = state.sandbox
        .exportDocument()
        .nodes.find((candidate) => candidate.id === nodeId);
      if (!node)
        return compilerIssue(
          "NODE_NOT_FOUND",
          `Node ${nodeId} does not exist`,
          operation.operationId,
        );
      const dataPoint = input.dataPointById.get(bindingIntent.dataPointId);
      if (!dataPoint) {
        return compilerIssue(
          "DATA_POINT_NOT_FOUND",
          `Unknown safe data point ${bindingIntent.dataPointId}`,
          operation.operationId,
        );
      }
      let bindingId: string;
      if ("bindingId" in bindingIntent.binding) {
        bindingId = bindingIntent.binding.bindingId;
        if (!node.businessData.dataBindings.some((binding) => binding.id === bindingId)) {
          return compilerIssue(
            "BINDING_NOT_FOUND",
            `Binding ${bindingId} does not exist on node ${nodeId}`,
            operation.operationId,
          );
        }
        input.bindingOverwriteKeys.add(`${nodeId}\u0000${bindingId}`);
      } else {
        bindingId = await allocateStableIdentity("agent-binding", [
          input.planId,
          operation.operationId,
          bindingIntent.binding.bindingRef,
          String(index),
        ]);
      }
      input.defaultsApplied.push(`${operation.operationId}:${bindingId}:binding-display-defaults`);
      const issue = runCommand(
        state,
        createUpsertNodeDataBindingCommand({
          nodeId,
          binding: defaultBinding(bindingId, dataPoint.propertyId, dataPoint.displayName),
        }),
        operation.operationId,
        [nodeId],
      );
      if (issue) return issue;
    }
    return null;
  }

  for (const bindingIntent of operation.bindings) {
    const nodeId = resolve(bindingIntent.target);
    if (isIssue(nodeId)) return nodeId;
    const node = state.sandbox.exportDocument().nodes.find((candidate) => candidate.id === nodeId);
    if (!node)
      return compilerIssue(
        "NODE_NOT_FOUND",
        `Node ${nodeId} does not exist`,
        operation.operationId,
      );
    if (!node.businessData.dataBindings.some((binding) => binding.id === bindingIntent.bindingId)) {
      return compilerIssue(
        "BINDING_NOT_FOUND",
        `Binding ${bindingIntent.bindingId} does not exist on node ${nodeId}`,
        operation.operationId,
      );
    }
    const issue = runCommand(
      state,
      createRemoveNodeDataBindingCommand({ nodeId, bindingId: bindingIntent.bindingId }),
      operation.operationId,
      [nodeId],
    );
    if (issue) return issue;
  }
  return null;
}

async function compilePendingBindings(input: {
  readonly plan: CanvasChangePlanV1;
  readonly planRefIds: ReadonlyMap<string, string>;
  readonly state: CompileState;
}): Promise<PlanCompilerIssue | null> {
  for (const binding of input.plan.unresolvedBindings) {
    const nodeId = resolveNodeId(
      binding.target,
      input.planRefIds,
      `pending:${binding.pendingBindingRef}`,
    );
    if (isIssue(nodeId)) return nodeId;
    const missing = ensureNodesExist(
      input.state.sandbox.exportDocument(),
      [nodeId],
      `pending:${binding.pendingBindingRef}`,
    );
    if (missing) return missing;
    const pending: PendingDataBindingItem = {
      id: await allocateStableIdentity("agent-pending", [
        input.plan.planId,
        binding.pendingBindingRef,
      ]),
      status: "pending",
      propertyName: binding.propertyName,
      ...(binding.propertyIdHint ? { propertyIdHint: binding.propertyIdHint } : {}),
      reason: binding.reason,
    };
    const issue = runCommand(
      input.state,
      createUpsertNodePendingDataBindingCommand({ nodeId, binding: pending }),
      `pending:${binding.pendingBindingRef}`,
      [nodeId],
    );
    if (issue) return issue;
  }
  return null;
}

export async function compileCanvasChangePlan(
  input: CompileCanvasChangePlanInput,
): Promise<CompileCanvasChangePlanResult> {
  const parsed = parseCanvasChangePlan(input.plan);
  if (parsed.status === "invalid") {
    return feedback(
      parsed.issues.map((item) => ({
        code:
          item.code === "PLAN_SCHEMA_INCOMPATIBLE"
            ? "PLAN_SCHEMA_INCOMPATIBLE"
            : item.code === "SELECTOR_NOT_ALLOWED"
              ? "SELECTOR_NOT_ALLOWED"
              : "PLAN_INVALID",
        path: item.path,
        message: item.message,
      })),
    );
  }
  const plan = parsed.plan;
  const snapshot = input.editor.getSnapshot();
  if (plan.baseDocumentRevision !== snapshot.documentRevision) {
    return feedback([
      compilerIssue(
        "STALE_DOCUMENT",
        `Plan revision ${plan.baseDocumentRevision} does not match document revision ${snapshot.documentRevision}`,
      ),
    ]);
  }
  if (plan.baseMaterialCatalogRevision !== input.materialCatalog.revision) {
    return feedback([
      compilerIssue(
        "STALE_MATERIAL_CATALOG",
        `Plan material revision ${plan.baseMaterialCatalogRevision} does not match ${input.materialCatalog.revision}`,
      ),
    ]);
  }
  const policyIssues = validatePlanPolicy(plan, input.policy);
  if (policyIssues.length > 0) return feedback(policyIssues);
  const sorted = sortPlanOperations(plan.operations);
  if (sorted.status === "failed") return feedback([sorted.issue]);

  const before = input.editor.exportDocument();
  const baseDocumentHash = await hashCanonicalValue(before);
  const planRefIds = await buildPlanRefIds(plan.planId, plan.operations);
  const existingIds = new Set(before.nodes.map((node) => node.id));
  const collision = [...planRefIds.values()].find((nodeId) => existingIds.has(nodeId));
  if (collision)
    return feedback([
      compilerIssue("PLAN_INVALID", `Allocated node ID ${collision} already exists`),
    ]);
  const sandbox = createHeadlessEditor({ initialDocument: before });
  const task = sandbox.beginTask({ taskId: `dry-run:${plan.planId}` });
  if (task.status !== "started") return feedback([compilerIssue("COMMAND_FAILED", task.message)]);
  const state: CompileState = { sandbox, task, commands: [], descriptors: [], warnings: [] };
  const materialByType = new Map(
    input.materialCatalog.materials.map((material) => [material.type, material]),
  );
  const dataPointById = new Map(
    input.safeDataPointCatalog.entries.map((dataPoint) => [dataPoint.id, dataPoint]),
  );
  const defaultsApplied: string[] = [];
  const bindingOverwriteKeys = new Set<string>();
  try {
    for (const operation of sorted.operations) {
      const issue = await compileOperation({
        operation,
        planId: plan.planId,
        planRefIds,
        materialByType,
        dataPointById,
        state,
        defaultsApplied,
        bindingOverwriteKeys,
      });
      if (issue) return feedback([issue]);
    }
    const pendingIssue = await compilePendingBindings({ plan, planRefIds, state });
    if (pendingIssue) return feedback([pendingIssue]);
  } catch (error) {
    return feedback([
      compilerIssue(
        "COMMAND_FAILED",
        error instanceof Error ? error.message : "Command creation failed",
      ),
    ]);
  }
  const commit = sandbox.commitTask(task.task);
  if (commit.status === "failed")
    return feedback([compilerIssue("COMMAND_FAILED", commit.message)]);
  const after = sandbox.exportDocument();
  const impactSummary = buildPlanImpactSummary({
    before,
    after,
    defaultsApplied,
    warnings: state.warnings,
    bindingOverwriteKeys,
  });
  if (impactSummary.cascadedPipeIds.length > input.policy.limits.cascadeDeletes) {
    return feedback([
      compilerIssue(
        "POLICY_LIMIT_EXCEEDED",
        `Cascade delete count ${impactSummary.cascadedPipeIds.length} exceeds policy limit ${input.policy.limits.cascadeDeletes}`,
      ),
    ]);
  }
  const resultDocumentHash = await hashCanonicalValue(after);
  const planHash = await hashCanonicalValue(plan);
  const compiledWithoutIntegrity: Omit<CompiledPlan, "integrityHash"> = {
    compiledPlanId: "",
    planId: plan.planId,
    baseDocumentRevision: plan.baseDocumentRevision,
    baseDocumentHash,
    baseMaterialCatalogRevision: input.materialCatalog.revision,
    safeDataPointCatalogRevision: input.safeDataPointCatalog.revision,
    policyRevision: input.policy.revision,
    algorithmRevision: EDITOR_AGENT_ALGORITHM_REVISION,
    planHash,
    commands: state.descriptors,
    impactSummary,
    resultDocumentHash,
  };
  const integrityHash = await hashCanonicalValue(
    compiledPlanIntegrityPayload(compiledWithoutIntegrity),
  );
  const compiledPlan: CompiledPlan = {
    ...compiledWithoutIntegrity,
    compiledPlanId: `compiled-${integrityHash.slice(0, 24)}`,
    integrityHash,
  };
  return {
    status: "compiled",
    compiledPlan: sealCompiledPlan(compiledPlan, { plan, commands: state.commands }),
  };
}
