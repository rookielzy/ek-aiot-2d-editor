import { toRaw } from "vue";

import { EditorSchemaVersion, type EditorDocument } from "../../../types/schema";
import type { EditorStore } from "../../editor.store";

import { cloneCanvasConfig, cloneNodeInstance, cloneRuntimeHttpDatasets } from "../clone";
import {
  normalizeBusinessData,
  normalizeRuntimeHttpDatasets,
  normalizeRuntimeStyle,
  normalizeVisualStyleForNode,
} from "../normalize";

export function exportDocument(this: EditorStore): EditorDocument {
  const runtimeDatasets = cloneRuntimeHttpDatasets(this.runtimeDatasets);
  const document: EditorDocument = {
    schemaVersion: EditorSchemaVersion,
    canvas: cloneCanvasConfig(this.canvas),
    nodes: toRaw(this.nodes).map((node) => cloneNodeInstance(node)),
  };
  if (runtimeDatasets.length > 0) document.runtimeDatasets = runtimeDatasets;
  return document;
}

export function applyDocument(this: EditorStore, doc: EditorDocument): void {
  const rawDoc = toRaw(doc);
  this.canvas = cloneCanvasConfig(rawDoc.canvas);
  this.runtimeDatasets = normalizeRuntimeHttpDatasets(rawDoc.runtimeDatasets);
  this.nodes = toRaw(rawDoc.nodes).map((node) => {
    const cloned = cloneNodeInstance(node);
    const style = normalizeVisualStyleForNode({ type: cloned.type, visual: cloned.visual });
    const businessData = normalizeBusinessData(cloned.businessData);
    const runtimeStyle = normalizeRuntimeStyle(cloned.runtimeStyle);
    return { ...cloned, visual: { ...cloned.visual, ...style }, businessData, runtimeStyle };
  });
  this.selectedNodeIds = [];
}
