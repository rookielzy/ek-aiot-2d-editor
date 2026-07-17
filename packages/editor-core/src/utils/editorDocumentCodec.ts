import { decodeEditorDocumentValue } from "../commands/documentValidation";
import { normalizeEditorDocument } from "../commands/documentOperations";
import type { EditorDocument } from "../types/schema";

export type ParseEditorDocumentResult =
  | { ok: true; value: EditorDocument }
  | { ok: false; error: string };

export function parseEditorDocumentJson(text: string): ParseEditorDocumentResult {
  try {
    const trimmed = text.replace(/^\uFEFF/, "").trim();
    const root: unknown = JSON.parse(trimmed);
    const decoded = decodeEditorDocumentValue(root);
    if (!decoded.ok) return { ok: false, error: decoded.error.message };

    const normalized = normalizeEditorDocument(decoded.value);
    const canonicalValidation = decodeEditorDocumentValue(normalized);
    if (!canonicalValidation.ok) {
      return { ok: false, error: canonicalValidation.error.message };
    }
    return { ok: true, value: normalized };
  } catch (error) {
    if (error instanceof Error) return { ok: false, error: error.message };
    return { ok: false, error: "Invalid document" };
  }
}
