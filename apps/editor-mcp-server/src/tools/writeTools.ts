import { createEditorAgentTools } from "@ek-aiot/2d-editor-agent";
import type { AgentValidationResult } from "@ek-aiot/2d-editor-agent";

import { McpServerSafeError } from "../redaction";
import type { DocumentCandidateInput, DocumentStore } from "../store/documentStore";
import { executeAgentTool, toJsonObject } from "./toolResults";

export interface WriteToolInput extends DocumentCandidateInput {
  documentPath?: string;
  baselineHash?: string;
  outputPath?: string;
}

export async function saveEditorCandidateDocument(
  dependencies: { documentStore: DocumentStore; allowWrite: boolean },
  input: WriteToolInput,
): Promise<object> {
  if (!dependencies.allowWrite) {
    throw new McpServerSafeError("write-disabled", "Document writes are disabled by server config");
  }
  if (!input.documentPath) {
    throw new McpServerSafeError("invalid-document-target", "documentPath is required for writes");
  }
  if (!input.baselineHash) {
    throw new McpServerSafeError("baseline-required", "baselineHash is required for writes");
  }

  const candidate = dependencies.documentStore.loadCandidate(input);
  const candidateCatalog = createEditorAgentTools({
    getDocument: () => candidate.document,
  });
  const validationResult = await executeAgentTool(
    candidateCatalog.getTool("validate_editor_document"),
    {},
  );
  const validation = toJsonObject(validationResult).validation as AgentValidationResult | undefined;
  if (validation && validation.counts.error > 0) {
    throw new McpServerSafeError("candidate-validation-failed", "Candidate document has errors", {
      counts: validation.counts,
    });
  }

  const current = dependencies.documentStore.load({ documentPath: input.documentPath });
  const currentCatalog = createEditorAgentTools({
    getDocument: () => current.document,
  });
  const diff = await executeAgentTool(currentCatalog.getTool("diff_editor_documents"), {
    candidateDocument: candidate.document,
  });
  const written = dependencies.documentStore.write({
    documentPath: input.documentPath,
    baselineHash: input.baselineHash,
    outputPath: input.outputPath,
    candidate: input,
  });

  return {
    ok: true,
    writtenPath: written.writtenPath,
    previousHash: written.previousHash,
    newHash: written.newHash,
    diff,
  };
}
