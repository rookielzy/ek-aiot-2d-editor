import {
  decodeEditorDocumentValue,
  type EditorDocumentValidationError,
  type EditorDocumentValidationErrorCategory,
  type EditorDocumentValidationResult,
} from "../utils/editorDocumentCodec";

export type {
  EditorDocumentValidationError,
  EditorDocumentValidationErrorCategory,
  EditorDocumentValidationResult,
};

export {
  areDataBindingItemsEqual,
  areEditorDocumentsEqual,
  areRuntimeHttpDatasetsEqual,
  cloneCanvasConfig,
  cloneEditorDocument,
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
} from "./documentOperations";

/** Projects an unknown value onto schema v1 and returns path-aware validation diagnostics. */
export function validateEditorDocument(value: unknown): EditorDocumentValidationResult {
  return decodeEditorDocumentValue(value);
}
