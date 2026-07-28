import type { MaterialItem, MaterialPortDirection, NodeInstance } from "../types/schema";
import { isTextNodeType, MULTI_LINE_TEXT_TYPE } from "../utils/nodeTypes";
import { MIN_NODE_SIZE } from "../utils/render";
import { issueDocumentCommand } from "./commandIssuer";
import {
  allocateCommandIdentity,
  commandInputTypeError,
  requireNonBlankIdentity,
} from "./contentCommandSupport";
import {
  cloneMaterialPortDefinitions,
  normalizeDeviceInfo,
  normalizeVisualStyleForNode,
} from "./documentOperations";
import type { DeepReadonly, DocumentCommand } from "./types";

const DEFAULT_TEXT_MULTI_FALLBACK = "Multiline Text";

type ProjectedMaterial = {
  readonly type: string;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly ports: ProjectedMaterialPort[];
};

type ProjectedMaterialPort = {
  readonly id: string;
  readonly direction: MaterialPortDirection;
  readonly medium: string;
  readonly role: string;
  readonly anchor: { readonly x: number; readonly y: number };
};

type ProjectedDropWorld = {
  readonly x: number | null;
  readonly y: number | null;
};

export type AddNodeFromMaterialCommandInput = {
  readonly nodeId?: string;
  readonly material: DeepReadonly<MaterialItem>;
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
  readonly material: ProjectedMaterial;
  readonly dropWorld: ProjectedDropWorld;
  readonly textMultiFallback: string;
};

export type SetNodeTextIntent = {
  readonly nodeId: string;
  readonly text: string;
};

export type SetNodeNameIntent = {
  readonly nodeId: string;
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

function projectMaterialPorts(value: unknown): ProjectedMaterialPort[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw commandInputTypeError("material ports", "expected an array");
  }

  const ids = new Set<string>();
  return value.map((candidate, index) => {
    const label = `material ports[${index}]`;
    const port = requireObjectField(candidate, label);
    const id = requireStringField(port.id, `${label} id`).trim();
    if (id.length === 0) {
      throw commandInputTypeError(`${label} id`, "expected a non-empty string");
    }
    if (ids.has(id)) throw commandInputTypeError(`${label} id`, "expected a unique id");
    ids.add(id);

    const direction = requireStringField(port.direction, `${label} direction`);
    if (direction !== "input" && direction !== "output" && direction !== "bidirectional") {
      throw commandInputTypeError(
        `${label} direction`,
        'expected "input", "output", or "bidirectional"',
      );
    }
    const medium = requireStringField(port.medium, `${label} medium`).trim();
    const role = requireStringField(port.role, `${label} role`).trim();
    if (medium.length === 0) {
      throw commandInputTypeError(`${label} medium`, "expected a non-empty string");
    }
    if (role.length === 0) {
      throw commandInputTypeError(`${label} role`, "expected a non-empty string");
    }

    const anchor = requireObjectField(port.anchor, `${label} anchor`);
    const x = anchor.x;
    const y = anchor.y;
    if (typeof x !== "number" || !Number.isFinite(x) || x < 0 || x > 1) {
      throw commandInputTypeError(`${label} anchor x`, "expected a number between 0 and 1");
    }
    if (typeof y !== "number" || !Number.isFinite(y) || y < 0 || y > 1) {
      throw commandInputTypeError(`${label} anchor y`, "expected a number between 0 and 1");
    }

    return { id, direction, medium, role, anchor: { x, y } };
  });
}

export function projectNodeMaterial(material: DeepReadonly<MaterialItem>): ProjectedMaterial {
  const materialValue = requireObjectField(material, "material");
  const defaultVisual = requireObjectField(materialValue.defaultVisual, "material default visual");
  return {
    type: requireStringField(materialValue.type, "material type"),
    name: requireStringField(materialValue.name, "material name"),
    width: projectMaterialDimension(defaultVisual.width, "material width"),
    height: projectMaterialDimension(defaultVisual.height, "material height"),
    ports: projectMaterialPorts(materialValue.ports),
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
  if (params.material.ports.length > 0) {
    node.ports = cloneMaterialPortDefinitions(params.material.ports);
  }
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

export function resolveNodesWithName(
  nodes: readonly NodeInstance[],
  intent: SetNodeNameIntent,
): NodeInstance[] | undefined {
  const index = nodes.findIndex((node) => node.id === intent.nodeId);
  const node = nodes[index];
  if (!node || node.name === intent.name) return undefined;
  const nextNodes = [...nodes];
  nextNodes.splice(index, 1, { ...node, name: intent.name });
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
    nodeId:
      input.nodeId === undefined
        ? allocateCommandIdentity("Node ID")
        : requireNonBlankIdentity(input.nodeId, "Node ID"),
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

export function createSetNodeNameCommand(nodeId: string, name: string): DocumentCommand {
  const intent: SetNodeNameIntent = {
    nodeId: requireNonBlankIdentity(nodeId, "Node ID"),
    name,
  };
  return issueDocumentCommand({ type: "node.set-name" }, intent, (draft, frozenIntent) => {
    const nextNodes = resolveNodesWithName(draft.nodes, frozenIntent);
    if (nextNodes) draft.nodes = nextNodes;
    return {};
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

export function createSetNodeDeviceInfoCommand(
  input: SetNodeDeviceInfoCommandInput,
): DocumentCommand {
  const intent: SetNodeDeviceInfoIntent = {
    nodeId: requireNonBlankIdentity(input.nodeId, "Node ID"),
    deviceInfo: projectNodeDeviceInfo(input),
  };
  return issueDocumentCommand({ type: "node.set-device-info" }, intent, (draft, frozenIntent) => {
    const nextNodes = resolveNodesWithDeviceInfo(draft.nodes, frozenIntent);
    if (nextNodes) draft.nodes = nextNodes;
    return {};
  });
}
