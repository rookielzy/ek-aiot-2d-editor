import type { EditorDocument, MaterialItem, NodeInstance } from "../types/schema";
import { isTextNodeType } from "../utils/nodeTypes";
import { MIN_NODE_SIZE } from "../utils/render";

import type { AgentCanvasContext } from "./context";
import { buildAgentDomainDiff, type AgentDomainDiff } from "./diff";
import {
  type AgentDeviceInfoValidationPolicy,
  validateAgentDeviceInfo,
} from "./deviceInfoValidation";
import {
  type AgentProposalTargetSnapshot,
  type AgentTargetFingerprint,
  createAgentProposalTargetSnapshot,
  createAgentTargetFingerprint,
} from "./fingerprint";
import { agentRuntimeProtocolVersion, canvasIntentIrVersion } from "./protocol";
import type { AgentRuntimeProtocolVersion, CanvasIntentIrVersion } from "./protocol";
import {
  type AgentCanvasTarget,
  type AgentTargetSummary,
  type AgentWorldBounds,
  classifyAgentCanvasScope,
  getAgentNodeWorldBounds,
  isAgentPipeNode,
} from "./scope";
import type {
  AgentPipeEndpointNodeIds,
  AgentUnresolvedItem,
  AgentValidationIssue,
  AgentWorldPoint,
  AgentWorldRect,
  CanvasIntent,
} from "./types";
import { validateCanvasIntentCandidate } from "./types";

export const agentCreatedNodeRefPrefix = "created:" as const;

export type AgentNodeRef =
  | { kind: "existing"; nodeId: string }
  | { kind: "created"; clientRef: string };

export interface AgentPipeEndpointNodeRefs {
  from: AgentNodeRef;
  to: AgentNodeRef;
}

export type AgentProposalStep =
  | {
      kind: "create_material_node";
      stepId: string;
      clientRef?: string;
      materialType: string;
      dropWorld: AgentWorldPoint;
    }
  | {
      kind: "move_node";
      stepId: string;
      nodeId: string;
      from: AgentWorldPoint;
      toVisualTopLeft: AgentWorldPoint;
    }
  | {
      kind: "create_pipe";
      stepId: string;
      points: AgentWorldPoint[];
      endpointNodeRefs?: AgentPipeEndpointNodeRefs;
    }
  | {
      kind: "reconnect_pipe";
      stepId: string;
      pipeId: string;
      points: AgentWorldPoint[];
      endpointNodeRefs: AgentPipeEndpointNodeRefs;
    }
  | {
      kind: "set_node_text";
      stepId: string;
      nodeRef: AgentNodeRef;
      from: string;
      to: string;
    }
  | {
      kind: "set_node_name";
      stepId: string;
      nodeRef: AgentNodeRef;
      from: string;
      to: string;
    }
  | {
      kind: "set_device_info";
      stepId: string;
      nodeRef: AgentNodeRef;
      from: {
        isBound: boolean;
        deviceId?: string;
        deviceName?: string;
      };
      to: {
        deviceId: string;
        deviceName: string;
      };
    };

export interface AgentProposal {
  agentRuntimeProtocolVersion: AgentRuntimeProtocolVersion;
  canvasIntentIrVersion: CanvasIntentIrVersion;
  target: AgentTargetSummary;
  targetSnapshot: AgentProposalTargetSnapshot;
  targetFingerprint: AgentTargetFingerprint;
  steps: AgentProposalStep[];
  domainDiff: AgentDomainDiff;
  validationIssues: AgentValidationIssue[];
  unresolved: AgentUnresolvedItem[];
  warnings: AgentValidationIssue[];
}

export interface CompileAgentProposalOptions {
  document: EditorDocument;
  materials: readonly MaterialItem[];
  context: AgentCanvasContext;
  candidateIntents: readonly unknown[];
  deviceInfoPolicy?: Partial<AgentDeviceInfoValidationPolicy>;
}

type ParsedCandidate =
  | { ok: true; index: number; value: CanvasIntent }
  | { ok: false; index: number; issues: AgentValidationIssue[] };

function targetFromSummary(summary: AgentTargetSummary): AgentCanvasTarget {
  if (summary.kind === "selection") return { kind: "selection", nodeIds: summary.requestedNodeIds };
  return { kind: "rect", rect: summary.rect };
}

function issue(params: {
  code: AgentValidationIssue["code"];
  safeSummary: string;
  path?: string;
  expected?: string;
  received?: string;
}): AgentValidationIssue {
  return {
    code: params.code,
    severity: "error",
    safeSummary: params.safeSummary,
    path: params.path,
    expected: params.expected,
    received: params.received,
  };
}

function warning(params: {
  code: AgentValidationIssue["code"];
  safeSummary: string;
  path?: string;
  received?: string;
}): AgentValidationIssue {
  return {
    code: params.code,
    severity: "warning",
    safeSummary: params.safeSummary,
    path: params.path,
    received: params.received,
  };
}

function rectToBounds(rect: AgentWorldRect): AgentWorldBounds {
  const minX = Math.min(rect.x, rect.x + rect.width);
  const maxX = Math.max(rect.x, rect.x + rect.width);
  const minY = Math.min(rect.y, rect.y + rect.height);
  const maxY = Math.max(rect.y, rect.y + rect.height);
  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
    right: maxX,
    bottom: maxY,
  };
}

function boundsInside(inner: AgentWorldBounds, outer: AgentWorldBounds): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.right <= outer.right &&
    inner.bottom <= outer.bottom
  );
}

function pointInside(point: AgentWorldPoint, bounds: AgentWorldBounds): boolean {
  return (
    point.x >= bounds.x &&
    point.x <= bounds.right &&
    point.y >= bounds.y &&
    point.y <= bounds.bottom
  );
}

function hasExecutablePipePoints(points: readonly AgentWorldPoint[]): boolean {
  const cleaned: AgentWorldPoint[] = [];
  for (const point of points) {
    const prev = cleaned[cleaned.length - 1];
    if (prev && prev.x === point.x && prev.y === point.y) continue;
    cleaned.push(point);
  }
  return cleaned.length >= 2;
}

function nodeBoundsAtTopLeft(node: NodeInstance, topLeft: AgentWorldPoint): AgentWorldBounds {
  const current = getAgentNodeWorldBounds(node);
  return {
    x: topLeft.x,
    y: topLeft.y,
    width: current.width,
    height: current.height,
    right: topLeft.x + current.width,
    bottom: topLeft.y + current.height,
  };
}

function getMaterialDefaultSize(material: MaterialItem): { width: number; height: number } {
  return {
    width: Number.isFinite(material.defaultVisual.width)
      ? Math.max(MIN_NODE_SIZE, material.defaultVisual.width)
      : MIN_NODE_SIZE,
    height: Number.isFinite(material.defaultVisual.height)
      ? Math.max(MIN_NODE_SIZE, material.defaultVisual.height)
      : MIN_NODE_SIZE,
  };
}

function materialBoundsAtDropWorld(
  material: MaterialItem,
  dropWorld: AgentWorldPoint,
): AgentWorldBounds {
  const { width, height } = getMaterialDefaultSize(material);
  const x = dropWorld.x - width / 2;
  const y = dropWorld.y - height / 2;
  return { x, y, width, height, right: x + width, bottom: y + height };
}

function refKey(ref: AgentNodeRef): string {
  return ref.kind === "existing" ? `existing:${ref.nodeId}` : ref.clientRef;
}

function nodeRefTargetId(ref: AgentNodeRef): string {
  return ref.kind === "existing" ? ref.nodeId : ref.clientRef;
}

function stepOrder(step: AgentProposalStep): number {
  switch (step.kind) {
    case "create_material_node":
      return 0;
    case "move_node":
      return 1;
    case "set_node_text":
    case "set_node_name":
    case "set_device_info":
      return 2;
    case "create_pipe":
      return 3;
    case "reconnect_pipe":
      return 4;
  }
}

function sortedSteps(steps: readonly AgentProposalStep[]): AgentProposalStep[] {
  return steps.slice().sort((a, b) => {
    const order = stepOrder(a) - stepOrder(b);
    if (order !== 0) return order;
    return a.stepId.localeCompare(b.stepId);
  });
}

function getWriteBounds(params: {
  target: AgentTargetSummary;
  targetSnapshot: AgentProposalTargetSnapshot;
}): AgentWorldBounds | undefined {
  if (params.target.kind === "rect") return rectToBounds(params.target.rect);
  return params.targetSnapshot.selectionWriteBounds;
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function compileAgentProposal(options: CompileAgentProposalOptions): AgentProposal {
  const parsedCandidates: ParsedCandidate[] = options.candidateIntents.map((candidate, index) => {
    const result = validateCanvasIntentCandidate(candidate);
    return result.ok
      ? { ok: true, index, value: result.value }
      : { ok: false, index, issues: result.issues };
  });

  const validationIssues: AgentValidationIssue[] = [];
  const unresolved: AgentUnresolvedItem[] = [];
  const warnings: AgentValidationIssue[] = [];
  const steps: AgentProposalStep[] = [];
  const propertyWriters = new Map<string, { stepId: string; value: unknown }>();
  const createdRefs = new Map<
    string,
    Extract<AgentProposalStep, { kind: "create_material_node" }>
  >();
  const assignedDeviceIds = new Map<string, string>();

  const scope = classifyAgentCanvasScope(
    options.document,
    targetFromSummary(options.context.target),
  );
  const nodeMap = new Map(options.document.nodes.map((node) => [node.id, node]));
  const writableNodeIds = new Set(scope.writableNodeIds);
  const contextMaterialTypes = new Set(options.context.materials.map((material) => material.type));
  const fullMaterials = new Map(options.materials.map((material) => [material.type, material]));
  const clientRefCounts = new Map<string, number>();
  for (const item of parsedCandidates) {
    if (item.ok && item.value.kind === "create_material_node" && item.value.clientRef) {
      clientRefCounts.set(
        item.value.clientRef,
        (clientRefCounts.get(item.value.clientRef) ?? 0) + 1,
      );
    }
  }

  const preliminarySnapshot = createAgentProposalTargetSnapshot({
    document: options.document,
    materials: options.materials,
    target: options.context.target,
  });
  const writeBounds = getWriteBounds({
    target: options.context.target,
    targetSnapshot: preliminarySnapshot,
  });

  function addStep(step: AgentProposalStep, propertyKey?: string, value?: unknown): boolean {
    if (propertyKey) {
      const existing = propertyWriters.get(propertyKey);
      if (existing) {
        if (sameJson(existing.value, value)) {
          warnings.push(
            warning({
              code: "intent_conflict",
              path: propertyKey,
              safeSummary: `Duplicate intent for "${propertyKey}" was ignored because it writes the same value.`,
            }),
          );
          return false;
        }

        const existingIndex = steps.findIndex((item) => item.stepId === existing.stepId);
        if (existingIndex >= 0) steps.splice(existingIndex, 1);
        propertyWriters.delete(propertyKey);
        validationIssues.push(
          issue({
            code: "intent_conflict",
            path: propertyKey,
            safeSummary: `Conflicting intents tried to write "${propertyKey}" with different values.`,
          }),
        );
        return false;
      }
      propertyWriters.set(propertyKey, { stepId: step.stepId, value });
    }

    steps.push(step);
    return true;
  }

  function addCoordinateIssue(path: string): void {
    validationIssues.push(
      issue({
        code: "coordinate_out_of_target",
        path,
        safeSummary: "Candidate coordinates are outside the proposal target write bounds.",
      }),
    );
  }

  function addPipePointsIssue(path: string): void {
    validationIssues.push(
      issue({
        code: "pipe_points_required",
        path,
        safeSummary: "Pipe intent must provide at least two executable world points.",
      }),
    );
  }

  function materialUnresolved(materialType: string): AgentUnresolvedItem {
    const skipped = options.context.skipped.find(
      (item) =>
        (item.kind === "material" || item.kind === "safe_context_chars") &&
        item.id === materialType,
    );
    if (fullMaterials.has(materialType) && skipped) {
      return {
        code: "material_budget_omitted",
        targetKind: "material",
        targetId: materialType,
        safeSummary: `Material "${materialType}" was omitted from the safe context budget.`,
      };
    }

    return {
      code: "material_not_found",
      targetKind: "material",
      targetId: materialType,
      safeSummary: `Material "${materialType}" is not available for agent proposal creation.`,
    };
  }

  function validateClientRef(clientRef: string | undefined, path: string): boolean {
    if (clientRef === undefined) return true;
    if (!clientRef.startsWith(agentCreatedNodeRefPrefix)) {
      validationIssues.push(
        issue({
          code: "generated_node_ref_conflict",
          path,
          expected: `${agentCreatedNodeRefPrefix}*`,
          received: clientRef,
          safeSummary: `Generated node ref "${clientRef}" must use the reserved "${agentCreatedNodeRefPrefix}" prefix.`,
        }),
      );
      return false;
    }
    if (nodeMap.has(clientRef)) {
      validationIssues.push(
        issue({
          code: "generated_node_ref_conflict",
          path,
          received: clientRef,
          safeSummary: `Generated node ref "${clientRef}" conflicts with an existing node id.`,
        }),
      );
      return false;
    }
    if ((clientRefCounts.get(clientRef) ?? 0) > 1) {
      validationIssues.push(
        issue({
          code: "generated_node_ref_duplicate",
          path,
          received: clientRef,
          safeSummary: `Generated node ref "${clientRef}" is declared more than once.`,
        }),
      );
      return false;
    }
    return true;
  }

  function parseNodeRef(raw: string, path: string): AgentNodeRef | null {
    if (raw.startsWith(agentCreatedNodeRefPrefix)) {
      if (!createdRefs.has(raw)) {
        validationIssues.push(
          issue({
            code: "generated_node_ref_missing",
            path,
            received: raw,
            safeSummary: `Generated node ref "${raw}" does not refer to an earlier created node step.`,
          }),
        );
        return null;
      }
      return { kind: "created", clientRef: raw };
    }

    const node = nodeMap.get(raw);
    if (!node) {
      validationIssues.push(
        issue({
          code: "node_not_found",
          path,
          received: raw,
          safeSummary: `Node "${raw}" does not exist.`,
        }),
      );
      return null;
    }
    if (!writableNodeIds.has(raw) || isAgentPipeNode(node)) {
      validationIssues.push(
        issue({
          code: "node_not_writable",
          path,
          received: raw,
          safeSummary: `Node "${raw}" is outside the writable target scope.`,
        }),
      );
      return null;
    }
    return { kind: "existing", nodeId: raw };
  }

  function parseEndpointRefs(
    endpointNodeIds: AgentPipeEndpointNodeIds | undefined,
    path: string,
  ): AgentPipeEndpointNodeRefs | null {
    if (!endpointNodeIds?.from || !endpointNodeIds.to) {
      validationIssues.push(
        issue({
          code: "pipe_endpoint_out_of_scope",
          path,
          safeSummary: "Pipe intent must provide both endpoint node refs.",
        }),
      );
      return null;
    }

    const from = parseNodeRef(endpointNodeIds.from, `${path}.from`);
    const to = parseNodeRef(endpointNodeIds.to, `${path}.to`);
    if (!from || !to) return null;
    return { from, to };
  }

  function currentNodeForRef(ref: AgentNodeRef): NodeInstance | undefined {
    if (ref.kind === "existing") return nodeMap.get(ref.nodeId);
    const createStep = createdRefs.get(ref.clientRef);
    if (!createStep) return undefined;
    const material = fullMaterials.get(createStep.materialType);
    if (!material) return undefined;
    const { width, height } = getMaterialDefaultSize(material);
    return {
      id: ref.clientRef,
      type: material.type,
      name: material.name,
      visual: {
        x: createStep.dropWorld.x - width / 2,
        y: createStep.dropWorld.y - height / 2,
        width,
        height,
        rotation: 0,
        zIndex: 0,
        scaleX: 1,
        scaleY: 1,
        opacity: 1,
        visible: true,
        fill: "",
        stroke: "",
        strokeWidth: 0,
      },
      businessData: {
        deviceInfo: { isBound: false },
        dataBindings: [],
      },
    };
  }

  for (const candidate of parsedCandidates) {
    const stepId = `step-${candidate.index + 1}`;
    if (!candidate.ok) {
      validationIssues.push(...candidate.issues);
      continue;
    }

    const intent = candidate.value;
    if (intent.kind === "unresolved_request") {
      unresolved.push({
        code: intent.code,
        targetKind: "prompt",
        safeSummary: intent.safeSummary,
      });
      continue;
    }

    if (intent.kind === "create_material_node") {
      if (!validateClientRef(intent.clientRef, `candidateIntents[${candidate.index}].clientRef`)) {
        continue;
      }
      if (!contextMaterialTypes.has(intent.materialType)) {
        unresolved.push(materialUnresolved(intent.materialType));
        continue;
      }
      const material = fullMaterials.get(intent.materialType);
      if (!material) {
        unresolved.push(materialUnresolved(intent.materialType));
        continue;
      }
      if (
        !writeBounds ||
        !boundsInside(materialBoundsAtDropWorld(material, intent.position), writeBounds)
      ) {
        addCoordinateIssue(`candidateIntents[${candidate.index}].position`);
        continue;
      }

      const step: AgentProposalStep = {
        kind: "create_material_node",
        stepId,
        clientRef: intent.clientRef,
        materialType: intent.materialType,
        dropWorld: intent.position,
      };
      if (addStep(step) && intent.clientRef) {
        createdRefs.set(intent.clientRef, step);
      }
      continue;
    }

    if (intent.kind === "move_node") {
      if (intent.nodeId.startsWith(agentCreatedNodeRefPrefix)) {
        validationIssues.push(
          issue({
            code: "generated_node_ref_missing",
            path: `candidateIntents[${candidate.index}].nodeId`,
            received: intent.nodeId,
            safeSummary: "Move node intent cannot target a generated node ref.",
          }),
        );
        continue;
      }
      const node = nodeMap.get(intent.nodeId);
      if (!node) {
        validationIssues.push(
          issue({
            code: "node_not_found",
            path: `candidateIntents[${candidate.index}].nodeId`,
            received: intent.nodeId,
            safeSummary: `Node "${intent.nodeId}" does not exist.`,
          }),
        );
        continue;
      }
      if (!writableNodeIds.has(intent.nodeId) || isAgentPipeNode(node)) {
        validationIssues.push(
          issue({
            code: "node_not_writable",
            path: `candidateIntents[${candidate.index}].nodeId`,
            received: intent.nodeId,
            safeSummary: `Node "${intent.nodeId}" is outside the writable target scope.`,
          }),
        );
        continue;
      }
      if (!writeBounds || !boundsInside(nodeBoundsAtTopLeft(node, intent.position), writeBounds)) {
        addCoordinateIssue(`candidateIntents[${candidate.index}].position`);
        continue;
      }
      addStep(
        {
          kind: "move_node",
          stepId,
          nodeId: intent.nodeId,
          from: { x: node.visual.x, y: node.visual.y },
          toVisualTopLeft: intent.position,
        },
        `move:${intent.nodeId}`,
        intent.position,
      );
      continue;
    }

    if (intent.kind === "set_node_text") {
      const ref = parseNodeRef(intent.nodeId, `candidateIntents[${candidate.index}].nodeId`);
      if (!ref) continue;
      const node = currentNodeForRef(ref);
      if (!node || !isTextNodeType(node.type)) {
        validationIssues.push(
          issue({
            code: "node_type_not_text",
            path: `candidateIntents[${candidate.index}].nodeId`,
            received: node?.type,
            safeSummary: `Node "${nodeRefTargetId(ref)}" is not a text node.`,
          }),
        );
        continue;
      }
      addStep(
        {
          kind: "set_node_text",
          stepId,
          nodeRef: ref,
          from: node.name,
          to: intent.text,
        },
        `text:${refKey(ref)}`,
        intent.text,
      );
      continue;
    }

    if (intent.kind === "set_node_name") {
      const ref = parseNodeRef(intent.nodeId, `candidateIntents[${candidate.index}].nodeId`);
      if (!ref) continue;
      const node = currentNodeForRef(ref);
      addStep(
        {
          kind: "set_node_name",
          stepId,
          nodeRef: ref,
          from: node?.name ?? "",
          to: intent.name.trim(),
        },
        `name:${refKey(ref)}`,
        intent.name.trim(),
      );
      continue;
    }

    if (intent.kind === "set_device_info") {
      const ref = parseNodeRef(intent.nodeId, `candidateIntents[${candidate.index}].nodeId`);
      if (!ref) continue;
      const node = currentNodeForRef(ref);
      const targetRefKey = refKey(ref);
      const result = validateAgentDeviceInfo({
        document: options.document,
        deviceId: intent.deviceId,
        deviceName: intent.deviceName,
        targetNodeId: ref.kind === "existing" ? ref.nodeId : undefined,
        targetRefKey,
        assignedDeviceIds,
        policy: options.deviceInfoPolicy,
        path: `candidateIntents[${candidate.index}]`,
      });
      if (!result.ok) {
        validationIssues.push(...result.issues);
        continue;
      }
      const added = addStep(
        {
          kind: "set_device_info",
          stepId,
          nodeRef: ref,
          from: node?.businessData.deviceInfo ?? { isBound: false },
          to: result.value,
        },
        `device:${targetRefKey}`,
        result.value,
      );
      if (added) assignedDeviceIds.set(result.value.deviceId, targetRefKey);
      continue;
    }

    if (intent.kind === "create_pipe") {
      let endpointNodeRefs: AgentPipeEndpointNodeRefs | undefined;
      if (intent.endpointNodeIds) {
        const refs = parseEndpointRefs(
          intent.endpointNodeIds,
          `candidateIntents[${candidate.index}].endpointNodeIds`,
        );
        if (!refs) continue;
        endpointNodeRefs = refs;
      } else if (options.context.target.kind === "selection") {
        validationIssues.push(
          issue({
            code: "unknown_endpoint_relation",
            path: `candidateIntents[${candidate.index}].endpointNodeIds`,
            safeSummary: "Selection target pipe creation requires endpoint node refs.",
          }),
        );
        continue;
      }

      if (!writeBounds || !intent.points.every((point) => pointInside(point, writeBounds))) {
        addCoordinateIssue(`candidateIntents[${candidate.index}].points`);
        continue;
      }
      if (!hasExecutablePipePoints(intent.points)) {
        addPipePointsIssue(`candidateIntents[${candidate.index}].points`);
        continue;
      }
      addStep({
        kind: "create_pipe",
        stepId,
        points: intent.points,
        endpointNodeRefs,
      });
      continue;
    }

    if (intent.kind === "reconnect_pipe") {
      const pipe = nodeMap.get(intent.pipeId);
      if (!pipe || !isAgentPipeNode(pipe)) {
        validationIssues.push(
          issue({
            code: "pipe_not_found",
            path: `candidateIntents[${candidate.index}].pipeId`,
            received: intent.pipeId,
            safeSummary: `Pipe "${intent.pipeId}" does not exist.`,
          }),
        );
        continue;
      }
      const scopePipe = scope.affectedPipes.find((item) => item.id === intent.pipeId);
      if (
        !scopePipe ||
        (options.context.target.kind === "selection" && scopePipe.scope !== "writable")
      ) {
        validationIssues.push(
          issue({
            code: "pipe_not_writable",
            path: `candidateIntents[${candidate.index}].pipeId`,
            received: intent.pipeId,
            safeSummary: `Pipe "${intent.pipeId}" is outside the writable target scope.`,
          }),
        );
        continue;
      }
      if (scopePipe.riskCodes.includes("crosses_target_boundary")) {
        validationIssues.push(
          issue({
            code: "pipe_crosses_target_boundary",
            path: `candidateIntents[${candidate.index}].pipeId`,
            received: intent.pipeId,
            safeSummary: `Pipe "${intent.pipeId}" crosses the proposal target boundary.`,
          }),
        );
        continue;
      }
      if (!intent.points || !hasExecutablePipePoints(intent.points)) {
        addPipePointsIssue(`candidateIntents[${candidate.index}].points`);
        continue;
      }
      const endpointNodeRefs = parseEndpointRefs(
        intent.endpointNodeIds,
        `candidateIntents[${candidate.index}].endpointNodeIds`,
      );
      if (!endpointNodeRefs) continue;
      if (!writeBounds || !intent.points.every((point) => pointInside(point, writeBounds))) {
        addCoordinateIssue(`candidateIntents[${candidate.index}].points`);
        continue;
      }
      addStep(
        {
          kind: "reconnect_pipe",
          stepId,
          pipeId: intent.pipeId,
          points: intent.points,
          endpointNodeRefs,
        },
        `reconnect:${intent.pipeId}`,
        intent.points,
      );
    }
  }

  const finalSteps = sortedSteps(steps);
  const targetSnapshot = createAgentProposalTargetSnapshot({
    document: options.document,
    materials: options.materials,
    target: options.context.target,
    steps: finalSteps,
  });
  const targetFingerprint = createAgentTargetFingerprint(targetSnapshot);

  return {
    agentRuntimeProtocolVersion,
    canvasIntentIrVersion,
    target: targetSnapshot.target,
    targetSnapshot,
    targetFingerprint,
    steps: finalSteps,
    domainDiff: buildAgentDomainDiff({
      steps: finalSteps,
      validationIssues,
      unresolved,
      warnings,
    }),
    validationIssues,
    unresolved,
    warnings,
  };
}

export function summarizeAgentProposalStep(step: AgentProposalStep): string {
  switch (step.kind) {
    case "create_material_node":
      return `create ${step.materialType}`;
    case "move_node":
      return `move ${step.nodeId}`;
    case "create_pipe":
      return "create pipe";
    case "reconnect_pipe":
      return `reconnect ${step.pipeId}`;
    case "set_node_text":
      return `set text ${nodeRefTargetId(step.nodeRef)}`;
    case "set_node_name":
      return `set name ${nodeRefTargetId(step.nodeRef)}`;
    case "set_device_info":
      return `set device ${nodeRefTargetId(step.nodeRef)}`;
  }
}
