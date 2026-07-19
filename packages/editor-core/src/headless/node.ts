import type { DataBindingItem, MaterialItem, NodeInstance } from "../types/schema";
import { createDefaultDataBindingWithIdentity } from "../commands/bindingCommands";
import {
  buildNodeFromProjectedMaterial,
  projectNodeDeviceInfo,
  projectNodeDropWorld,
  projectNodeMaterial,
  resolveNodesWithAddedMaterial,
  resolveNodesWithDeviceInfo,
  resolveTextMultiFallback,
} from "../commands/nodeCommands";

import { captureHistoryCheckpoint } from "./history";
import type { HeadlessState } from "./state";

export function createDefaultDataBindingItem(
  params: { propertyName?: string; fallbackPropertyName?: string } = {},
): DataBindingItem {
  return createDefaultDataBindingWithIdentity(crypto.randomUUID(), params);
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
