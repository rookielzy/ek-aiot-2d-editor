import { randomUUID } from "node:crypto";

import { createEditorAgentTools } from "@ek-aiot/2d-editor-agent";
import type { AgentValidationResult } from "@ek-aiot/2d-editor-agent";

import { McpServerSafeError } from "../redaction";
import type { DocumentCandidateInput, DocumentStore } from "../store/documentStore";
import type { DocumentTarget } from "../store/documentTargets";
import { executeAgentTool, toDocumentMetadata, toJsonObject } from "./toolResults";

export interface ProposalToolInput extends DocumentTarget, DocumentCandidateInput {
  maxRecords?: number;
  title?: string;
  rationale?: string;
  storeCandidateSession?: boolean;
}

function createCurrentCatalog(
  dependencies: { documentStore: DocumentStore },
  input: ProposalToolInput,
) {
  const current = dependencies.documentStore.load(input);
  const candidate = dependencies.documentStore.loadCandidate(input);
  const catalog = createEditorAgentTools({
    getDocument: () => current.document,
  });
  return { current, candidate, catalog };
}

export async function diffEditorDocuments(
  dependencies: { documentStore: DocumentStore },
  input: ProposalToolInput,
): Promise<object> {
  const { current, candidate, catalog } = createCurrentCatalog(dependencies, input);
  const result = await executeAgentTool(catalog.getTool("diff_editor_documents"), {
    candidateDocument: candidate.document,
    maxRecords: input.maxRecords,
  });
  return {
    ok: true,
    document: toDocumentMetadata(current),
    candidate: toDocumentMetadata(candidate),
    result,
  };
}

export async function createEditorChangeProposal(
  dependencies: { documentStore: DocumentStore },
  input: ProposalToolInput,
): Promise<object> {
  const { current, candidate, catalog } = createCurrentCatalog(dependencies, input);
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

  const proposalResult = await executeAgentTool(catalog.getTool("describe_change_proposal"), {
    candidateDocument: candidate.document,
    title: input.title,
    rationale: input.rationale,
    maxRecords: input.maxRecords,
  });
  const proposal = toJsonObject(proposalResult).proposal as
    | { diff?: { summary?: { total?: number } } }
    | undefined;
  const candidateSession =
    input.storeCandidateSession === true
      ? dependencies.documentStore.createSession(candidate.document)
      : undefined;

  return {
    ok: true,
    proposalId: `proposal-${randomUUID()}`,
    status: proposal?.diff?.summary?.total === 0 ? "no-change" : "pending-review",
    document: toDocumentMetadata(current),
    candidate: toDocumentMetadata(candidate),
    candidateSession: candidateSession ? toDocumentMetadata(candidateSession) : undefined,
    result: proposalResult,
  };
}
