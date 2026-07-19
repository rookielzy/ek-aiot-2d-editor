import type {
  CanvasConfig,
  EditorDocument,
  NodeInstance,
  RuntimeHttpDataset,
} from "../types/schema";
import { EditorSchemaVersion } from "../types/schema";
import { assignDocumentReplacement } from "../commands/documentCommands";
import {
  cloneCanvasConfig,
  cloneNodeInstance,
  cloneRuntimeHttpDataset,
  cloneRuntimeHttpDatasets,
  normalizeBusinessData,
  normalizeDataBindingItem,
  normalizeDeviceInfo,
  normalizeEditorDocument,
  normalizeRuntimeHttpDataset,
  normalizeRuntimeHttpDatasets,
  normalizeRuntimeStyle,
  normalizeVisualStyleForNode,
  validateEditorDocument,
} from "../commands/documentValue";

export {
  cloneCanvasConfig,
  cloneNodeInstance,
  cloneRuntimeHttpDataset,
  cloneRuntimeHttpDatasets,
  normalizeBusinessData,
  normalizeDataBindingItem,
  normalizeDeviceInfo,
  normalizeRuntimeHttpDataset,
  normalizeRuntimeHttpDatasets,
  normalizeRuntimeStyle,
  normalizeVisualStyleForNode,
};

export interface HeadlessDocumentReadableState {
  canvas: CanvasConfig;
  nodes: NodeInstance[];
  runtimeDatasets: RuntimeHttpDataset[];
}

export interface HeadlessDocumentWritableState extends HeadlessDocumentReadableState {
  selectedNodeIds: string[];
}

export function exportHeadlessDocument(state: HeadlessDocumentReadableState): EditorDocument {
  return normalizeEditorDocument({
    schemaVersion: EditorSchemaVersion,
    canvas: state.canvas,
    nodes: state.nodes,
    ...(state.runtimeDatasets.length > 0 ? { runtimeDatasets: state.runtimeDatasets } : {}),
  });
}

export function applyHeadlessDocument(
  state: HeadlessDocumentWritableState,
  doc: EditorDocument,
): void {
  const inputSchemaVersion: unknown = doc.schemaVersion;
  if (inputSchemaVersion !== EditorSchemaVersion) {
    throw new Error(`Unsupported schemaVersion: ${String(inputSchemaVersion)}`);
  }

  const normalized = normalizeEditorDocument(doc);
  const validation = validateEditorDocument(normalized);
  if (!validation.ok) throw new Error(validation.error.message);

  assignDocumentReplacement(state, validation.value, { keepEmptyRuntimeDatasets: true });
  state.selectedNodeIds = [];
}
