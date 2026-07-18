import type { DataBindingItem, MaterialItem, NodeInstance } from "../types/schema";
import {
  buildNodeFromProjectedMaterial,
  projectNodeDeviceInfo,
  projectNodeDropWorld,
  projectNodeMaterial,
  resolveNodesWithAddedMaterial,
  resolveNodesWithDeviceInfo,
  resolveTextMultiFallback,
} from "../commands/nodeCommands";

import { normalizeDataBindingItem } from "./document";
import { captureHistoryCheckpoint } from "./history";
import type { HeadlessState } from "./state";

const DEFAULT_DATA_BINDING_NAME_FALLBACK = "New Binding";

export function createDefaultDataBindingItem(
  params: { propertyName?: string; fallbackPropertyName?: string } = {},
): DataBindingItem {
  const resolvedPropertyName =
    typeof params.propertyName === "string"
      ? params.propertyName
      : typeof params.fallbackPropertyName === "string"
        ? params.fallbackPropertyName
        : DEFAULT_DATA_BINDING_NAME_FALLBACK;

  return normalizeDataBindingItem({
    id: crypto.randomUUID(),
    propertyId: "",
    propertyName: resolvedPropertyName,
    relativeVisual: {
      x: 0,
      y: -20,
      fontSize: 13,
      fill: "#0f172a",
      fontFamily: "Arial",
      align: "left",
      visible: true,
    },
    format: {
      unit: "",
      precision: 1,
      prefix: undefined,
      suffix: undefined,
    },
  });
}

export function createNodeFromMaterial(params: {
  material: MaterialItem;
  dropWorld: { x: number; y: number };
  zIndex: number;
  textMultiFallback?: string;
  fallbackTextMultiFallback?: string;
}): NodeInstance {
  return buildNodeFromProjectedMaterial({
    nodeId: crypto.randomUUID(),
    material: projectNodeMaterial(params.material),
    dropWorld: params.dropWorld,
    zIndex: params.zIndex,
    textMultiFallback: resolveTextMultiFallback(params),
  });
}

export function addNodeFromMaterial(
  state: HeadlessState,
  params: {
    materialType: string;
    dropWorld: { x: number; y: number };
    textMultiFallback?: string;
    fallbackTextMultiFallback?: string;
  },
): string | null {
  if (!Number.isFinite(params.dropWorld.x) || !Number.isFinite(params.dropWorld.y)) return null;

  const material = state.materials.find((item) => item.type === params.materialType);
  if (!material) return null;

  const nodeId = crypto.randomUUID();
  const nextNodes = resolveNodesWithAddedMaterial(state.nodes, {
    nodeId,
    material: projectNodeMaterial(material),
    dropWorld: projectNodeDropWorld(params.dropWorld),
    textMultiFallback: resolveTextMultiFallback(params),
  });
  if (!nextNodes) return null;

  captureHistoryCheckpoint(state, { mergeKey: null });
  state.nodes = nextNodes;
  return nodeId;
}

export function patchNodeDeviceInfo(
  state: HeadlessState,
  params: { id: string; deviceId: string; deviceName: string },
): void {
  const nextNodes = resolveNodesWithDeviceInfo(state.nodes, {
    nodeId: params.id,
    deviceInfo: projectNodeDeviceInfo(params),
  });
  if (!nextNodes) return;

  captureHistoryCheckpoint(state, { mergeKey: null });
  state.nodes = nextNodes;
}
