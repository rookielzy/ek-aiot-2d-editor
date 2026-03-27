import { isTextNodeType } from "../../../utils/nodeTypes";
import type { EditorStore } from "../../editor.store";

import { createDemoNode, createNodeFromMaterial } from "../factories";
import { normalizeDeviceInfo } from "../normalize";

export function addNodeFromMaterial(
  this: EditorStore,
  params: {
    materialType: string;
    dropWorld: { x: number; y: number };
    textMultiFallback?: string;
  },
): string | null {
  if (!Number.isFinite(params.dropWorld.x) || !Number.isFinite(params.dropWorld.y)) return null;

  const material = this.materials.find((item) => item.type === params.materialType);
  if (!material) return null;

  const maxZIndex = this.nodes.reduce(
    (currentMax, node) => Math.max(currentMax, node.visual.zIndex),
    -1,
  );
  const node = createNodeFromMaterial({
    material,
    dropWorld: params.dropWorld,
    zIndex: maxZIndex + 1,
    textMultiFallback: params.textMultiFallback,
  });

  this.captureHistoryCheckpoint({ mergeKey: null });
  this.nodes.push(node);
  return node.id;
}

export function addDemoNode(this: EditorStore): void {
  this.captureHistoryCheckpoint({ mergeKey: null });
  this.nodes.push(createDemoNode({ index: this.nodes.length }));
}

export function patchNodeText(this: EditorStore, params: { id: string; text: string }): void {
  const index = this.nodes.findIndex((node) => node.id === params.id);
  if (index < 0) return;

  const node = this.nodes[index];
  if (!node || !isTextNodeType(node.type)) return;

  const nextText = params.text;
  if (nextText === node.name) return;

  this.captureHistoryCheckpoint({ mergeKey: null });
  const nextNode = { ...node, name: nextText };
  this.nodes.splice(index, 1, nextNode);
}

export function patchNodeDeviceInfo(
  this: EditorStore,
  params: { id: string; deviceId: string; deviceName: string },
): void {
  const index = this.nodes.findIndex((node) => node.id === params.id);
  if (index < 0) return;

  const node = this.nodes[index];
  if (!node) return;

  const nextDeviceInfo = normalizeDeviceInfo({
    isBound: true,
    deviceId: params.deviceId,
    deviceName: params.deviceName,
  });

  const prev = node.businessData.deviceInfo;
  if (
    prev.isBound === nextDeviceInfo.isBound &&
    prev.deviceId === nextDeviceInfo.deviceId &&
    prev.deviceName === nextDeviceInfo.deviceName
  )
    return;

  this.captureHistoryCheckpoint({ mergeKey: null });
  const nextNode = {
    ...node,
    businessData: { ...node.businessData, deviceInfo: nextDeviceInfo },
  };
  this.nodes.splice(index, 1, nextNode);
}
