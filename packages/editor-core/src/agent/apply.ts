import type { EditorDocument, MaterialItem, NodeInstance } from "../types/schema";

import {
  addNodeFromMaterial,
  addPipeFromWorldPoints,
  createHeadlessState,
  exportHeadlessDocument,
  patchNodeDeviceInfo,
  patchNodeName,
  patchNodeText,
  patchNodesVisual,
  patchPipeFromWorldPoints,
} from "../headless";
import { getAgentPipeWorldPoints } from "./scope";
import {
  type AgentNodeRef,
  type AgentProposal,
  type AgentProposalStep,
  summarizeAgentProposalStep,
} from "./proposal";
import { type AgentProposalStaleDetails, checkAgentProposalStale } from "./fingerprint";
import type { AgentValidationIssue, AgentWorldPoint } from "./types";

export interface AgentProposalApplySummary {
  appliedStepCount: number;
  createdNodeIds: string[];
  createdPipeIds: string[];
  changedNodeIds: string[];
  changedPipeIds: string[];
}

export type ApplyAgentProposalResult =
  | {
      ok: true;
      nextDocument: EditorDocument;
      summary: AgentProposalApplySummary;
    }
  | {
      ok: false;
      reason: "stale" | "apply_failed";
      issues: AgentValidationIssue[];
      stale?: AgentProposalStaleDetails;
    };

function applyIssue(params: {
  step?: AgentProposalStep;
  safeSummary: string;
  path?: string;
}): AgentValidationIssue {
  return {
    code: "proposal_apply_failed",
    severity: "error",
    path: params.path,
    safeSummary: params.step
      ? `${params.safeSummary} Failed step: ${summarizeAgentProposalStep(params.step)}.`
      : params.safeSummary,
  };
}

function findNode(nodes: readonly NodeInstance[], id: string): NodeInstance | undefined {
  return nodes.find((node) => node.id === id);
}

function resolveNodeRef(
  ref: AgentNodeRef,
  createdNodeIds: ReadonlyMap<string, string>,
): string | null {
  if (ref.kind === "existing") return ref.nodeId;
  return createdNodeIds.get(ref.clientRef) ?? null;
}

function samePoint(a: AgentWorldPoint, b: AgentWorldPoint): boolean {
  return a.x === b.x && a.y === b.y;
}

function samePoints(a: readonly AgentWorldPoint[], b: readonly AgentWorldPoint[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((point, index) => {
    const next = b[index];
    return next !== undefined && samePoint(point, next);
  });
}

export function applyAgentProposalToDocument(options: {
  proposal: AgentProposal;
  document: EditorDocument;
  materials: readonly MaterialItem[];
}): ApplyAgentProposalResult {
  const stale = checkAgentProposalStale({
    proposal: options.proposal,
    document: options.document,
    materials: options.materials,
  });
  if (stale.stale) {
    return {
      ok: false,
      reason: "stale",
      issues: [stale.issue],
      stale: stale.details,
    };
  }

  const state = createHeadlessState({
    initialDocument: options.document,
    initialState: { materials: [...options.materials] },
  });
  const createdNodeRefs = new Map<string, string>();
  const summary: AgentProposalApplySummary = {
    appliedStepCount: 0,
    createdNodeIds: [],
    createdPipeIds: [],
    changedNodeIds: [],
    changedPipeIds: [],
  };

  function fail(step: AgentProposalStep, safeSummary: string): ApplyAgentProposalResult {
    return {
      ok: false,
      reason: "apply_failed",
      issues: [applyIssue({ step, safeSummary })],
    };
  }

  for (const step of options.proposal.steps) {
    if (step.kind === "create_material_node") {
      const id = addNodeFromMaterial(state, {
        materialType: step.materialType,
        dropWorld: step.dropWorld,
      });
      if (!id) return fail(step, "Material node could not be created in the draft.");
      const node = findNode(state.nodes, id);
      if (!node || node.type !== step.materialType) {
        return fail(step, "Created node did not match the requested material type.");
      }
      if (step.clientRef) createdNodeRefs.set(step.clientRef, id);
      summary.createdNodeIds.push(id);
      summary.appliedStepCount += 1;
      continue;
    }

    if (step.kind === "move_node") {
      patchNodesVisual(state, [{ id: step.nodeId, patch: step.toVisualTopLeft }]);
      const node = findNode(state.nodes, step.nodeId);
      if (
        !node ||
        node.visual.x !== step.toVisualTopLeft.x ||
        node.visual.y !== step.toVisualTopLeft.y
      ) {
        return fail(step, "Node move did not reach the requested visual top-left.");
      }
      summary.changedNodeIds.push(step.nodeId);
      summary.appliedStepCount += 1;
      continue;
    }

    if (step.kind === "set_node_text" || step.kind === "set_node_name") {
      const nodeId = resolveNodeRef(step.nodeRef, createdNodeRefs);
      if (!nodeId) return fail(step, "Generated node ref could not be resolved in the draft.");
      if (step.kind === "set_node_text") patchNodeText(state, { id: nodeId, text: step.to });
      else patchNodeName(state, { id: nodeId, name: step.to });
      const node = findNode(state.nodes, nodeId);
      const expectedName = step.kind === "set_node_text" ? step.to : step.to.trim();
      if (!node || node.name !== expectedName) {
        return fail(step, "Node text/name update did not reach the expected value.");
      }
      summary.changedNodeIds.push(nodeId);
      summary.appliedStepCount += 1;
      continue;
    }

    if (step.kind === "set_device_info") {
      const nodeId = resolveNodeRef(step.nodeRef, createdNodeRefs);
      if (!nodeId) return fail(step, "Generated node ref could not be resolved in the draft.");
      patchNodeDeviceInfo(state, {
        id: nodeId,
        deviceId: step.to.deviceId,
        deviceName: step.to.deviceName,
      });
      const node = findNode(state.nodes, nodeId);
      if (
        !node ||
        node.businessData.deviceInfo.deviceId !== step.to.deviceId ||
        node.businessData.deviceInfo.deviceName !== step.to.deviceName
      ) {
        return fail(step, "Device info update did not reach the expected value.");
      }
      summary.changedNodeIds.push(nodeId);
      summary.appliedStepCount += 1;
      continue;
    }

    if (step.kind === "create_pipe") {
      const id = addPipeFromWorldPoints(state, { points: step.points });
      if (!id) return fail(step, "Pipe could not be created in the draft.");
      const pipe = findNode(state.nodes, id);
      if (!pipe || !samePoints(getAgentPipeWorldPoints(pipe), step.points)) {
        return fail(step, "Created pipe did not match the requested world points.");
      }
      summary.createdPipeIds.push(id);
      summary.appliedStepCount += 1;
      continue;
    }

    if (step.kind === "reconnect_pipe") {
      patchPipeFromWorldPoints(state, { id: step.pipeId, pointsWorld: step.points });
      const pipe = findNode(state.nodes, step.pipeId);
      if (!pipe || !samePoints(getAgentPipeWorldPoints(pipe), step.points)) {
        return fail(step, "Reconnected pipe did not match the requested world points.");
      }
      summary.changedPipeIds.push(step.pipeId);
      summary.appliedStepCount += 1;
    }
  }

  return {
    ok: true,
    nextDocument: exportHeadlessDocument(state),
    summary: {
      ...summary,
      createdNodeIds: Array.from(new Set(summary.createdNodeIds)),
      createdPipeIds: Array.from(new Set(summary.createdPipeIds)),
      changedNodeIds: Array.from(new Set(summary.changedNodeIds)),
      changedPipeIds: Array.from(new Set(summary.changedPipeIds)),
    },
  };
}
