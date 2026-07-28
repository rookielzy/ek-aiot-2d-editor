import type { EditorDocument, MaterialItem, NodeInstance } from "@ek-aiot/2d-editor-core";

import { compareStableText } from "../internal/stable-order";
import type {
  CanvasPlanningProjection,
  PlanningContextPolicyDecision,
  PlanningProjectionMaterial,
  PlanningProjectionNode,
  PlanningProjectionPolicy,
  PlanningProjectionPort,
  SafeDataPointCatalog,
} from "./types";

function compareIdentity(left: { readonly id: string }, right: { readonly id: string }): number {
  return compareStableText(left.id, right.id);
}

function compareType(left: { readonly type: string }, right: { readonly type: string }): number {
  return compareStableText(left.type, right.type);
}

function uniqueSorted(values: readonly string[]): string[] {
  return [...new Set(values)].sort(compareStableText);
}

function projectPorts(node: { readonly ports?: readonly PlanningProjectionPort[] }) {
  return [...(node.ports ?? [])].sort(compareIdentity).map((port) => ({
    id: port.id,
    direction: port.direction,
    medium: port.medium,
    role: port.role,
    anchor: { x: port.anchor.x, y: port.anchor.y },
  }));
}

function projectNode(node: NodeInstance): PlanningProjectionNode {
  const resolvedBindings = node.businessData.dataBindings.map((binding) => ({
    id: binding.id,
    status: binding.status ?? ("legacy" as const),
    propertyId: binding.propertyId,
    propertyName: binding.propertyName,
  }));
  const pendingBindings = (node.businessData.pendingBindings ?? []).map((binding) => ({
    id: binding.id,
    status: "pending" as const,
    propertyName: binding.propertyName,
    ...(binding.propertyIdHint ? { propertyIdHint: binding.propertyIdHint } : {}),
    reason: binding.reason,
  }));
  return {
    id: node.id,
    type: node.type,
    name: node.name,
    bounds: {
      x: node.visual.x,
      y: node.visual.y,
      width: node.visual.width,
      height: node.visual.height,
      rotation: node.visual.rotation,
      scaleX: node.visual.scaleX,
      scaleY: node.visual.scaleY,
    },
    visible: node.visual.visible,
    ports: projectPorts(node),
    bindings: [...resolvedBindings, ...pendingBindings].sort(compareIdentity),
  };
}

function projectMaterial(material: MaterialItem): PlanningProjectionMaterial {
  return {
    type: material.type,
    name: material.name,
    category: material.category,
    defaultSize: {
      width: material.defaultVisual.width,
      height: material.defaultVisual.height,
    },
    ports: projectPorts(material),
  };
}

function buildAdjacency(document: EditorDocument): ReadonlyMap<string, readonly string[]> {
  const neighbors = new Map<string, Set<string>>();
  for (const node of document.nodes) {
    const connection = node.connectionData;
    if (!connection) continue;
    const sourceNeighbors = neighbors.get(connection.source.nodeId) ?? new Set<string>();
    const targetNeighbors = neighbors.get(connection.target.nodeId) ?? new Set<string>();
    sourceNeighbors.add(connection.target.nodeId);
    targetNeighbors.add(connection.source.nodeId);
    neighbors.set(connection.source.nodeId, sourceNeighbors);
    neighbors.set(connection.target.nodeId, targetNeighbors);
  }
  return new Map(
    [...neighbors.entries()].map(([nodeId, values]) => [
      nodeId,
      [...values].sort(compareStableText),
    ]),
  );
}

function resolveRelevantNodeIds(
  document: EditorDocument,
  policy: Extract<PlanningProjectionPolicy, { readonly mode: "relevant" }>,
): { readonly nodeIds: readonly string[]; readonly seeds: readonly string[] } {
  const available = new Set(
    document.nodes.filter((node) => node.type !== "pipe_path").map((node) => node.id),
  );
  const seeds = uniqueSorted(policy.seedNodeIds).filter((nodeId) => available.has(nodeId));
  const maxNodes = Number.isInteger(policy.maxNodes) && policy.maxNodes > 0 ? policy.maxNodes : 1;
  const queue = [...seeds];
  const visited = new Set<string>();
  const adjacency = buildAdjacency(document);
  while (queue.length > 0 && visited.size < maxNodes) {
    const nodeId = queue.shift();
    if (!nodeId || visited.has(nodeId) || !available.has(nodeId)) continue;
    visited.add(nodeId);
    for (const neighbor of adjacency.get(nodeId) ?? []) {
      if (!visited.has(neighbor)) queue.push(neighbor);
    }
  }
  return { nodeIds: [...visited].sort(compareStableText), seeds };
}

function freezeTree<T>(value: T): T {
  if (typeof value !== "object" || value === null || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) freezeTree(child);
  return Object.freeze(value);
}

export function createCanvasPlanningProjection(input: {
  readonly document: EditorDocument;
  readonly documentRevision: number;
  readonly materials: readonly MaterialItem[];
  readonly materialCatalogRevision: string;
  readonly selection: readonly string[];
  readonly safeDataPointCatalog: SafeDataPointCatalog;
  readonly policy: PlanningProjectionPolicy;
}): CanvasPlanningProjection {
  const allDeviceNodes = input.document.nodes.filter((node) => node.type !== "pipe_path");
  const relevant =
    input.policy.mode === "relevant"
      ? resolveRelevantNodeIds(input.document, input.policy)
      : {
          nodeIds: allDeviceNodes.map((node) => node.id).sort(compareStableText),
          seeds: [] as string[],
        };
  const includedNodeIds = new Set(relevant.nodeIds);
  const includedNodes = allDeviceNodes
    .filter((node) => includedNodeIds.has(node.id))
    .sort(compareIdentity);
  const includedTypes = new Set(includedNodes.map((node) => node.type));
  const connections = input.document.nodes
    .filter(
      (node) =>
        node.connectionData &&
        includedNodeIds.has(node.connectionData.source.nodeId) &&
        includedNodeIds.has(node.connectionData.target.nodeId),
    )
    .sort(compareIdentity)
    .map((node) => ({
      pipeId: node.id,
      source: {
        nodeId: node.connectionData?.source.nodeId ?? "",
        portId: node.connectionData?.source.portId ?? "",
      },
      target: {
        nodeId: node.connectionData?.target.nodeId ?? "",
        portId: node.connectionData?.target.portId ?? "",
      },
    }));
  const safeDataPoints = [...input.safeDataPointCatalog.entries]
    .filter(
      (entry) => input.policy.mode === "full" || !entry.nodeId || includedNodeIds.has(entry.nodeId),
    )
    .sort(compareIdentity)
    .map((entry) => ({
      id: entry.id,
      ...(entry.nodeId ? { nodeId: entry.nodeId } : {}),
      propertyId: entry.propertyId,
      displayName: entry.displayName,
      dataType: entry.dataType,
      ...(entry.deviceSemantic ? { deviceSemantic: entry.deviceSemantic } : {}),
    }));
  const projection: CanvasPlanningProjection = {
    projectionVersion: 1,
    documentRevision: input.documentRevision,
    documentSchemaVersion: input.document.schemaVersion,
    materialCatalogRevision: input.materialCatalogRevision,
    safeDataPointCatalogRevision: input.safeDataPointCatalog.revision,
    canvas: {
      sizeMode: input.document.canvas.sizeMode,
      width: input.document.canvas.fixedSize.width,
      height: input.document.canvas.fixedSize.height,
    },
    context: {
      mode: input.policy.mode,
      truncated: includedNodes.length < allDeviceNodes.length,
      seedNodeIds: relevant.seeds,
    },
    nodes: includedNodes.map(projectNode),
    materials: input.materials
      .filter((material) => input.policy.mode === "full" || includedTypes.has(material.type))
      .sort(compareType)
      .map(projectMaterial),
    connections,
    selection: uniqueSorted(input.selection).filter((nodeId) => includedNodeIds.has(nodeId)),
    safeDataPoints,
  };
  return freezeTree(projection);
}

export function choosePlanningContextPolicy(input: {
  readonly contextWindowTokens: number;
  readonly fullProjectionTokens: number;
}): PlanningContextPolicyDecision {
  const contextWindowTokens = Number.isFinite(input.contextWindowTokens)
    ? Math.max(0, Math.floor(input.contextWindowTokens))
    : 0;
  const reservedTokens = Math.max(8192, Math.ceil(contextWindowTokens * 0.25));
  const availableInputTokens = Math.max(0, contextWindowTokens - reservedTokens);
  return {
    mode: input.fullProjectionTokens <= availableInputTokens ? "full" : "relevant",
    availableInputTokens,
  };
}
