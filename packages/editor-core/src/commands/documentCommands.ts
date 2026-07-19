import type { EditorDocument, RuntimeHttpDataset } from "../types/schema";
import { issueDocumentCommand } from "./commandIssuer";
import { cloneEditorDocument, normalizeEditorDocument } from "./documentOperations";
import { validateEditorDocument } from "./documentValue";
import type { DeepReadonly, DocumentCommand, JsonPrimitive } from "./types";

type JsonIntentProjection<TValue> = TValue extends JsonPrimitive
  ? TValue
  : TValue extends readonly (infer TItem)[]
    ? JsonIntentProjection<TItem>[]
    : TValue extends object
      ? { [TKey in keyof TValue]: JsonIntentProjection<TValue[TKey]> }
      : never;

type DocumentReplacementIntent = {
  readonly replacement: JsonIntentProjection<EditorDocument>;
};

export interface DocumentReplacementTarget {
  schemaVersion?: EditorDocument["schemaVersion"];
  canvas: EditorDocument["canvas"];
  nodes: EditorDocument["nodes"];
  runtimeDatasets?: RuntimeHttpDataset[];
}

export interface DocumentReplacementAssignmentOptions {
  readonly keepEmptyRuntimeDatasets?: boolean;
}

function invalidReplacementDocument(path: string, message: string): TypeError {
  return new TypeError(`Invalid replacement document at ${path}: ${message}`);
}

export function prepareDocumentReplacement(value: unknown): EditorDocument {
  const decoded = validateEditorDocument(value);
  if (!decoded.ok) {
    throw invalidReplacementDocument(decoded.error.path, decoded.error.message);
  }

  let normalized: EditorDocument;
  try {
    normalized = normalizeEditorDocument(decoded.value);
  } catch {
    throw invalidReplacementDocument("(root)", "document could not be normalized");
  }

  const validated = validateEditorDocument(normalized);
  if (!validated.ok) {
    throw invalidReplacementDocument(validated.error.path, validated.error.message);
  }
  return normalized;
}

export function assignDocumentReplacement(
  target: DocumentReplacementTarget,
  replacement: DeepReadonly<EditorDocument>,
  options: DocumentReplacementAssignmentOptions = {},
): void {
  // The replacement has already passed schema validation and issuer isolation.
  const next = cloneEditorDocument(replacement);
  if ("schemaVersion" in target) target.schemaVersion = next.schemaVersion;
  target.canvas = next.canvas;
  target.nodes = next.nodes;
  if (next.runtimeDatasets) {
    target.runtimeDatasets = next.runtimeDatasets;
  } else if (options.keepEmptyRuntimeDatasets) {
    target.runtimeDatasets = [];
  } else {
    delete target.runtimeDatasets;
  }
}

export function createReplaceDocumentCommand(document: EditorDocument): DocumentCommand {
  const intent: DocumentReplacementIntent = {
    replacement: prepareDocumentReplacement(document),
  };
  return issueDocumentCommand({ type: "document.replace" }, intent, (draft, frozenIntent) => {
    assignDocumentReplacement(draft, frozenIntent.replacement);
    return {};
  });
}
