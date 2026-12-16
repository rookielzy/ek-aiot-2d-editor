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
import {
  cloneConnectionPorts,
  normalizeDeviceInfo,
  normalizeVisualStyleForNode,
} from "./documentOperations";
import { decodeConnectionPortsValue } from "./documentValidation";
import type { DeepReadonly, DocumentCommand } from "./types";

const DEFAULT_TEXT_MULTI_FALLBACK = "Multiline Text";

type ProjectedMaterial = {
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

export type SetNodeDeviceInfoCommandInput = {
  readonly nodeId: string;
  readonly deviceId: string;
  readonly deviceName: string;
};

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

export type SetNodeDeviceInfoIntent = {
  readonly nodeId: string;
  readonly deviceInfo: NodeInstance["businessData"]["deviceInfo"];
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
  return {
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
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
  };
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

function deviceInfoEquals(
  left: NodeInstance["businessData"]["deviceInfo"],
  right: NodeInstance["businessData"]["deviceInfo"],
): boolean {
  return (
    left.isBound === right.isBound &&
    left.deviceId === right.deviceId &&
    left.deviceName === right.deviceName
  );
}

export function projectNodeDeviceInfo(params: {
  readonly deviceId: string;
  readonly deviceName: string;
}): NodeInstance["businessData"]["deviceInfo"] {
  return normalizeDeviceInfo({
    isBound: true,
    deviceId: params.deviceId,
    deviceName: params.deviceName,
  });
}

export function resolveNodesWithDeviceInfo(
  nodes: readonly NodeInstance[],
  intent: SetNodeDeviceInfoIntent,
): NodeInstance[] | undefined {
  const index = nodes.findIndex((node) => node.id === intent.nodeId);
  if (index < 0) return undefined;

  const node = nodes[index];
  if (!node || deviceInfoEquals(node.businessData.deviceInfo, intent.deviceInfo)) return undefined;

  const nextNode: NodeInstance = {
    ...node,
    businessData: {
      ...node.businessData,
      deviceInfo: { ...intent.deviceInfo },
    },
  };
  const nextNodes = [...nodes];
  nextNodes.splice(index, 1, nextNode);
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

export function createSetNodeDeviceInfoCommand(
  input: SetNodeDeviceInfoCommandInput,
): DocumentCommand {
  const intent: SetNodeDeviceInfoIntent = {
    nodeId: requireNonBlankIdentity(input.nodeId, "Node ID"),
    deviceInfo: projectNodeDeviceInfo(input),
  };
  return issueDocumentCommand({ type: "node.set-device-info" }, intent, (draft, frozenIntent) => {
    const hasNode = draft.nodes.some((node) => node.id === frozenIntent.nodeId);
    if (!hasNode) return {};
    const nextNodes = resolveNodesWithDeviceInfo(draft.nodes, frozenIntent);
    if (nextNodes) draft.nodes = nextNodes;
    if (Object.prototype.hasOwnProperty.call(draft.dataSources.bindings, frozenIntent.nodeId)) {
      delete draft.dataSources.bindings[frozenIntent.nodeId];
    }
    return {};
  });
}
