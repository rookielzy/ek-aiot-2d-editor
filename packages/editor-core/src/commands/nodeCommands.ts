import { copyFrameAsset } from "../materials/frameAsset";
import { pendingRotation } from "../materials/svgPart";
import { copyRotation } from "../runtime/conditions";
import type { ConnectionPort, MaterialItem, NodeInstance } from "../types/schema";
import { isTextNodeType, MULTI_LINE_TEXT_TYPE } from "../utils/nodeTypes";
import { MIN_NODE_SIZE } from "../utils/render";
import { issueDocumentCommand } from "./commandIssuer";
import { canonicalizeCommandTargetIds } from "./spatialCommandSupport";
import {
  allocateCommandIdentity,
  commandInputTypeError,
  type JsonIntentProjection,
  requireNonBlankIdentity,
} from "./contentCommandSupport";
import { cloneConnectionPorts, normalizeVisualStyleForNode } from "./documentOperations";
import { decodeConnectionPortsValue } from "./documentValidation";
import type { DeepReadonly, DocumentCommand } from "./types";

const DEFAULT_TEXT_MULTI_FALLBACK = "Multiline Text";

type ProjectedMaterial = {
  bitmapLayers?: NonNullable<NodeInstance["bitmapLayers"]>;
  frameAsset?: NonNullable<NodeInstance["frameAsset"]>;
  readonly rotation?: import("../types/schema").RotationRule;
  readonly type: string;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly connectionPorts: ConnectionPort[];
};

type ProjectedDropWorld = {
  readonly x: number | null;
  readonly y: number | null;
};

export type AddNodeFromMaterialCommandInput = {
  readonly material: MaterialItem;
  readonly dropWorld: { readonly x: number; readonly y: number };
  readonly textMultiFallback?: string;
  readonly fallbackTextMultiFallback?: string;
};

export type AddNodeFromMaterialCommandOutput = { readonly nodeId: string };

export type AddNodeFromMaterialIntent = {
  readonly nodeId: string;
  readonly material: JsonIntentProjection<ProjectedMaterial>;
  readonly dropWorld: ProjectedDropWorld;
  readonly textMultiFallback: string;
};

export type SetNodeTextIntent = {
  readonly nodeId: string;
  readonly text: string;
};

export type SetNodesTextIntent = {
  readonly targetIds: string[];
  readonly text: string;
};

export type SetNodesNameIntent = {
  readonly targetIds: string[];
  readonly name: string;
};

function requireObjectField(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw commandInputTypeError(label, "expected an object");
  }
  return value as Record<string, unknown>;
}

function requireStringField(value: unknown, label: string): string {
  if (typeof value !== "string") {
    throw commandInputTypeError(label, "expected a string");
  }
  return value;
}

function projectMaterialDimension(value: unknown, label: string): number {
  if (typeof value !== "number") {
    throw commandInputTypeError(label, "expected a number");
  }
  return Number.isFinite(value) ? Math.max(MIN_NODE_SIZE, value) : MIN_NODE_SIZE;
}

export function projectNodeMaterial(material: MaterialItem): ProjectedMaterial {
  const materialValue = requireObjectField(material, "material");
  const defaultVisual = requireObjectField(materialValue.defaultVisual, "material default visual");
  const connectionPorts = decodeConnectionPortsValue(
    materialValue.connectionPorts ?? [],
    "material.connectionPorts",
  );
  if (!connectionPorts.ok)
    throw commandInputTypeError(connectionPorts.error.path, connectionPorts.error.message);
  const part = material.impeller?.svg?.definition;
  const rotation = part && pendingRotation(part);
  return {
    ...(rotation ? { rotation } : {}),
    ...(material.bitmapLayers
      ? { bitmapLayers: material.bitmapLayers.map((l) => ({ ...l })) }
      : {}),
    ...(material.frameAsset ? { frameAsset: copyFrameAsset(material.frameAsset) } : {}),
    type: requireStringField(materialValue.type, "material type"),
    name: requireStringField(materialValue.name, "material name"),
    width: projectMaterialDimension(defaultVisual.width, "material width"),
    height: projectMaterialDimension(defaultVisual.height, "material height"),
    connectionPorts: connectionPorts.value,
  };
}

export function projectNodeDropWorld(dropWorld: {
  readonly x: number;
  readonly y: number;
}): ProjectedDropWorld {
  return {
    x: Number.isFinite(dropWorld.x) ? dropWorld.x : null,
    y: Number.isFinite(dropWorld.y) ? dropWorld.y : null,
  };
}

export function resolveTextMultiFallback(params: {
  readonly textMultiFallback?: string;
  readonly fallbackTextMultiFallback?: string;
}): string {
  if (typeof params.textMultiFallback === "string") return params.textMultiFallback;
  if (typeof params.fallbackTextMultiFallback === "string") {
    return params.fallbackTextMultiFallback;
  }
  return DEFAULT_TEXT_MULTI_FALLBACK;
}

export function buildNodeFromProjectedMaterial(params: {
  readonly nodeId: string;
  readonly material: DeepReadonly<ProjectedMaterial>;
  readonly dropWorld: { readonly x: number; readonly y: number };
  readonly zIndex: number;
  readonly textMultiFallback: string;
}): NodeInstance {
  const baseVisual: NodeInstance["visual"] = {
    x: params.dropWorld.x - params.material.width / 2,
    y: params.dropWorld.y - params.material.height / 2,
    width: params.material.width,
    height: params.material.height,
    rotation: 0,
    zIndex: params.zIndex,
    scaleX: 1,
    scaleY: 1,
    opacity: 1,
    visible: true,
    fill: "",
    stroke: "",
    strokeWidth: Number.NaN,
  };
  const style = normalizeVisualStyleForNode({ type: params.material.type, visual: baseVisual });

  const node: NodeInstance = {
    id: params.nodeId,
    type: params.material.type,
    name:
      params.material.type === MULTI_LINE_TEXT_TYPE
        ? params.textMultiFallback
        : params.material.name,
    visual: { ...baseVisual, ...style },
    businessData: {
      dataBindings: [],
    },
  };
  if (params.material.bitmapLayers)
    node.bitmapLayers = params.material.bitmapLayers.map((l) => ({ ...l }));
  if (params.material.frameAsset) node.frameAsset = copyFrameAsset(params.material.frameAsset);
  if (params.material.rotation) node.motion = { rotation: copyRotation(params.material.rotation) };
  const connectionPorts = cloneConnectionPorts(params.material.connectionPorts);
  if (connectionPorts.length > 0) node.connectionPorts = connectionPorts;
  return node;
}

export function resolveNodesWithAddedMaterial(
  nodes: readonly NodeInstance[],
  intent: DeepReadonly<AddNodeFromMaterialIntent>,
): NodeInstance[] | undefined {
  if (intent.dropWorld.x === null || intent.dropWorld.y === null) return undefined;
  let maxZIndex = -1;
  for (const node of nodes) {
    if (node.id === intent.nodeId) return undefined;
    maxZIndex = Math.max(maxZIndex, node.visual.zIndex);
  }
  const node = buildNodeFromProjectedMaterial({
    nodeId: intent.nodeId,
    material: intent.material,
    dropWorld: { x: intent.dropWorld.x, y: intent.dropWorld.y },
    zIndex: maxZIndex + 1,
    textMultiFallback: intent.textMultiFallback,
  });
  return [...nodes, node];
}

export function resolveNodesWithText(
  nodes: readonly NodeInstance[],
  intent: SetNodeTextIntent,
): NodeInstance[] | undefined {
  const index = nodes.findIndex((node) => node.id === intent.nodeId);
  if (index < 0) return undefined;

  const node = nodes[index];
  if (!node || !isTextNodeType(node.type) || node.name === intent.text) return undefined;

  const nextNodes = [...nodes];
  nextNodes.splice(index, 1, { ...node, name: intent.text });
  return nextNodes;
}

export function createAddNodeFromMaterialCommand(
  input: AddNodeFromMaterialCommandInput,
): DocumentCommand<AddNodeFromMaterialCommandOutput> {
  const material = projectNodeMaterial(input.material);
  const intent: AddNodeFromMaterialIntent = {
    nodeId: allocateCommandIdentity("Node ID"),
    material,
    dropWorld: projectNodeDropWorld(input.dropWorld),
    textMultiFallback: resolveTextMultiFallback(input),
  };

  return issueDocumentCommand({ type: "node.add-from-material" }, intent, (draft, frozenIntent) => {
    const nextNodes = resolveNodesWithAddedMaterial(draft.nodes, frozenIntent);
    if (!nextNodes) return {};
    draft.nodes = nextNodes;
    return {
      output: { nodeId: frozenIntent.nodeId },
      selectionHint: { kind: "replace", nodeIds: [frozenIntent.nodeId] },
    };
  });
}

export function createSetNodeTextCommand(nodeId: string, text: string): DocumentCommand {
  const intent: SetNodeTextIntent = {
    nodeId: requireNonBlankIdentity(nodeId, "Node ID"),
    text,
  };
  return issueDocumentCommand({ type: "node.set-text" }, intent, (draft, frozenIntent) => {
    const nextNodes = resolveNodesWithText(draft.nodes, frozenIntent);
    if (nextNodes) draft.nodes = nextNodes;
    return {};
  });
}

export function createSetNodesTextCommand(
  targetIds: readonly string[],
  text: string,
): DocumentCommand {
  const intent: SetNodesTextIntent = {
    targetIds: canonicalizeCommandTargetIds(targetIds),
    text,
  };
  return issueDocumentCommand({ type: "nodes.set-text" }, intent, (draft, frozenIntent) => {
    const targetSet = new Set(frozenIntent.targetIds);
    let changed = false;
    const nextNodes = draft.nodes.map((node) => {
      if (
        !targetSet.has(node.id) ||
        !isTextNodeType(node.type) ||
        node.name === frozenIntent.text
      ) {
        return node;
      }
      changed = true;
      return { ...node, name: frozenIntent.text };
    });
    if (changed) draft.nodes = nextNodes;
    return {};
  });
}

export function createSetNodesNameCommand(
  targetIds: readonly string[],
  name: string,
): DocumentCommand {
  const intent: SetNodesNameIntent = {
    targetIds: canonicalizeCommandTargetIds(targetIds),
    name,
  };
  return issueDocumentCommand({ type: "nodes.set-name" }, intent, (draft, frozenIntent) => {
    const targetSet = new Set(frozenIntent.targetIds);
    let changed = false;
    const nextNodes = draft.nodes.map((node) => {
      if (!targetSet.has(node.id) || node.name === frozenIntent.name) return node;
      changed = true;
      return { ...node, name: frozenIntent.name };
    });
    if (changed) draft.nodes = nextNodes;
    return {};
  });
}
