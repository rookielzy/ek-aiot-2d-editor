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

/** Projects an unknown value onto schema v1 and returns path-aware validation diagnostics. */
export function validateEditorDocument(value: unknown): EditorDocumentValidationResult {
  return decodeEditorDocumentValue(value);
}
