import type { EditorDocument, MaterialItem, NodeInstance } from "../types/schema";

import { summarizeAgentMaterials } from "./materials";
import {
  type AgentCanvasTarget,
  type AgentTargetSummary,
  type AgentWorldBounds,
  classifyAgentCanvasScope,
  getAgentNodeWorldBounds,
  getAgentPipeWorldBounds,
  getAgentPipeWorldPoints,
  isAgentPipeNode,
} from "./scope";
import type { AgentProposalStep } from "./proposal";
import type { AgentValidationIssue } from "./types";

export interface AgentProposalTargetSnapshot {
  target: AgentTargetSummary;
  writableNodeIds: string[];
  readonlyNodeIds: string[];
  fingerprintedPipeIds: string[];
  materialTypes: string[];
  selectionWriteBounds?: AgentWorldBounds;
  fingerprintSource: unknown;
}

export interface AgentTargetFingerprint {
  value: string;
  safeSummary: string;
  nodeIds: string[];
  pipeIds: string[];
  materialTypes: string[];
}

export interface AgentProposalStaleDetails {
  expected: AgentTargetFingerprint;
  current: AgentTargetFingerprint;
  safeSummary: string;
}

export type CheckAgentProposalStaleResult =
  | { stale: false; expected: AgentTargetFingerprint; current: AgentTargetFingerprint }
  | { stale: true; issue: AgentValidationIssue; details: AgentProposalStaleDetails };

function targetFromSummary(summary: AgentTargetSummary): AgentCanvasTarget {
  if (summary.kind === "selection") {
    return { kind: "selection", nodeIds: summary.requestedNodeIds };
  }
  return { kind: "rect", rect: summary.rect };
}

function compareStrings(a: string, b: string): number {
  return a.localeCompare(b);
}

function unionBounds(bounds: readonly AgentWorldBounds[]): AgentWorldBounds | undefined {
  const first = bounds[0];
  if (!first) return undefined;
  let x = first.x;
  let y = first.y;
  let right = first.right;
  let bottom = first.bottom;

  for (const item of bounds.slice(1)) {
    x = Math.min(x, item.x);
    y = Math.min(y, item.y);
    right = Math.max(right, item.right);
    bottom = Math.max(bottom, item.bottom);
  }

  return {
    x,
    y,
    width: right - x,
    height: bottom - y,
    right,
    bottom,
  };
}

function getStepExistingPipeIds(steps: readonly AgentProposalStep[] | undefined): string[] {
  if (!steps) return [];
  const ids = new Set<string>();
  for (const step of steps) {
    if (step.kind === "reconnect_pipe") ids.add(step.pipeId);
  }
  return Array.from(ids);
}

function getFingerprintPipeIds(params: {
  document: EditorDocument;
  target: AgentTargetSummary;
  steps?: readonly AgentProposalStep[];
}): string[] {
  const scope = classifyAgentCanvasScope(params.document, targetFromSummary(params.target));
  const ids = new Set(getStepExistingPipeIds(params.steps));

  for (const pipe of scope.affectedPipes) {
    if (params.target.kind === "rect") ids.add(pipe.id);
    else if (pipe.scope === "writable") ids.add(pipe.id);
  }

  return Array.from(ids).sort(compareStrings);
}

function nodeFingerprint(node: NodeInstance): unknown {
  return {
    id: node.id,
    type: node.type,
    visual: {
      x: node.visual.x,
      y: node.visual.y,
      width: node.visual.width,
      height: node.visual.height,
      rotation: node.visual.rotation,
      scaleX: node.visual.scaleX,
      scaleY: node.visual.scaleY,
      visible: node.visual.visible,
    },
    name: node.name,
    deviceInfo: node.businessData.deviceInfo,
    dataBindingCount: node.businessData.dataBindings.length,
    runtimeVisualRuleCount: node.runtimeStyle?.visualRules?.length ?? 0,
  };
}

function pipeFingerprint(node: NodeInstance): unknown {
  return {
    id: node.id,
    bounds: getAgentPipeWorldBounds(node),
    points: getAgentPipeWorldPoints(node),
    geometry:
      node.geometryData?.kind === "pipe_path"
        ? {
            cornerRadius: node.geometryData.cornerRadius,
            dashed: node.geometryData.dashed,
            arrowStart: node.geometryData.arrowStart,
            arrowEnd: node.geometryData.arrowEnd,
            flowEnabled: node.geometryData.flowEnabled,
            flowBindingKey: node.geometryData.flowBindingKey,
            flowActiveValues: node.geometryData.flowActiveValues,
            flowReverseValues: node.geometryData.flowReverseValues,
            flowSpeedMode: node.geometryData.flowSpeedMode,
            flowSpeed: node.geometryData.flowSpeed,
            flowSpeedBindingKey: node.geometryData.flowSpeedBindingKey,
          }
        : undefined,
  };
}

function normalizeForStableJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => normalizeForStableJson(item));
  if (value === null || typeof value !== "object") return value;

  const record = value as Record<string, unknown>;
  const next: Record<string, unknown> = {};
  for (const key of Object.keys(record).sort(compareStrings)) {
    const child = record[key];
    if (child === undefined) continue;
    next[key] = normalizeForStableJson(child);
  }
  return next;
}

export function stableAgentJsonStringify(value: unknown): string {
  return JSON.stringify(normalizeForStableJson(value));
}

export function hashAgentFingerprintSource(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

export function createAgentProposalTargetSnapshot(params: {
  document: EditorDocument;
  materials: readonly MaterialItem[];
  target: AgentTargetSummary;
  steps?: readonly AgentProposalStep[];
}): AgentProposalTargetSnapshot {
  const scope = classifyAgentCanvasScope(params.document, targetFromSummary(params.target));
  const nodeMap = new Map(params.document.nodes.map((node) => [node.id, node]));
  const pipeIds = getFingerprintPipeIds(params);
  const pipeIdSet = new Set(pipeIds);

  const writableNodes = scope.writableNodeIds
    .slice()
    .sort(compareStrings)
    .map((id) => nodeMap.get(id))
    .filter((node): node is NodeInstance => node !== undefined);
  const readonlyNodeIds = scope.readonlyNodeIds.slice().sort(compareStrings);

  const selectedPipeBounds =
    params.target.kind === "selection"
      ? scope.affectedPipes.filter((pipe) => pipe.scope === "writable").map((pipe) => pipe.bounds)
      : [];
  const selectionWriteBounds =
    params.target.kind === "selection"
      ? unionBounds([
          ...writableNodes.map((node) => getAgentNodeWorldBounds(node)),
          ...selectedPipeBounds,
        ])
      : undefined;

  const pipes = params.document.nodes
    .filter((node) => pipeIdSet.has(node.id) && isAgentPipeNode(node))
    .sort((a, b) => compareStrings(a.id, b.id))
    .map((node) => pipeFingerprint(node));

  const materials = summarizeAgentMaterials(params.materials);
  const materialTypes = materials.map((material) => material.type);
  const fingerprintSource = {
    schemaVersion: params.document.schemaVersion,
    target: scope.target,
    writableNodes: writableNodes.map((node) => nodeFingerprint(node)),
    readonlyNodeIds,
    pipes,
    materials,
  };

  return {
    target: scope.target,
    writableNodeIds: writableNodes.map((node) => node.id),
    readonlyNodeIds,
    fingerprintedPipeIds: pipeIds,
    materialTypes,
    selectionWriteBounds,
    fingerprintSource,
  };
}

export function createAgentTargetFingerprint(
  snapshot: AgentProposalTargetSnapshot,
): AgentTargetFingerprint {
  const source = stableAgentJsonStringify(snapshot.fingerprintSource);
  return {
    value: hashAgentFingerprintSource(source),
    safeSummary: `target=${snapshot.target.kind}; nodes=${snapshot.writableNodeIds.length}; pipes=${snapshot.fingerprintedPipeIds.length}; materials=${snapshot.materialTypes.length}`,
    nodeIds: snapshot.writableNodeIds.slice(),
    pipeIds: snapshot.fingerprintedPipeIds.slice(),
    materialTypes: snapshot.materialTypes.slice(),
  };
}

export function checkAgentProposalStale(params: {
  proposal: {
    target: AgentTargetSummary;
    steps: readonly AgentProposalStep[];
    targetFingerprint: AgentTargetFingerprint;
  };
  document: EditorDocument;
  materials: readonly MaterialItem[];
}): CheckAgentProposalStaleResult {
  const snapshot = createAgentProposalTargetSnapshot({
    document: params.document,
    materials: params.materials,
    target: params.proposal.target,
    steps: params.proposal.steps,
  });
  const current = createAgentTargetFingerprint(snapshot);
  const expected = params.proposal.targetFingerprint;

  if (current.value === expected.value) return { stale: false, expected, current };

  const safeSummary = `Agent proposal target changed before apply; expected fingerprint ${expected.value}, current fingerprint ${current.value}.`;
  return {
    stale: true,
    issue: {
      code: "proposal_stale",
      severity: "error",
      safeSummary,
      expected: expected.value,
      received: current.value,
    },
    details: {
      expected,
      current,
      safeSummary,
    },
  };
}
