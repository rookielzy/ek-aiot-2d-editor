import {
  addNodeFromMaterial as addNodeFromMaterialCore,
  patchNodeDeviceInfo as patchNodeDeviceInfoCore,
} from "@ek-aiot/2d-editor-core";

import { ZH_CN_MESSAGES } from "../../../i18n/messages";
import { isTextNodeType } from "../../../utils/nodeTypes";
import type { EditorStore } from "../../editor.store";

import { createDemoNode } from "../factories";

export function addNodeFromMaterial(
  this: EditorStore,
  params: {
    materialType: string;
    dropWorld: { x: number; y: number };
    textMultiFallback?: string;
  },
): string | null {
  return addNodeFromMaterialCore(this, {
    materialType: params.materialType,
    dropWorld: params.dropWorld,
    textMultiFallback: params.textMultiFallback,
    fallbackTextMultiFallback: ZH_CN_MESSAGES.defaults.textMultiFallback,
  });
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
  patchNodeDeviceInfoCore(this, params);
}
