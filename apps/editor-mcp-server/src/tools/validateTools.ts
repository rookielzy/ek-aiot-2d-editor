import { createEditorAgentTools } from "@ek-aiot/2d-editor-agent";

import type { DocumentStore } from "../store/documentStore";
import type { DocumentTarget } from "../store/documentTargets";
import { executeAgentTool, toDocumentMetadata } from "./toolResults";

export interface ValidateToolInput extends DocumentTarget {
  datasetMappedValuePreviews?: { datasetId: string; datasetName?: string; keys: string[] }[];
}

export async function validateEditorDocument(
  dependencies: { documentStore: DocumentStore },
  input: ValidateToolInput,
): Promise<object> {
  const loaded = dependencies.documentStore.load(input);
  const catalog = createEditorAgentTools({
    getDocument: () => loaded.document,
    getDatasetMappedValuePreviews: () => input.datasetMappedValuePreviews,
  });
  const result = await executeAgentTool(catalog.getTool("validate_editor_document"), {});
  return { ok: true, document: toDocumentMetadata(loaded), result };
}
