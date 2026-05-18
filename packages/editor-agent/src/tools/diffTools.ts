import type { EditorDocument } from "@ek-aiot/2d-editor-core";

import { diffEditorDocuments } from "../validation/diffEditorDocuments";
import type { AgentToolDefinition, CreateEditorAgentToolsOptions } from "../types";

function toRecord(input: object): Record<string, unknown> {
  return input as Record<string, unknown>;
}

function isEditorDocumentLike(value: unknown): value is EditorDocument {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<EditorDocument>;
  return typeof record.schemaVersion === "number" && Array.isArray(record.nodes) && !!record.canvas;
}

function readMaxRecords(input: object): number | undefined {
  const value = toRecord(input).maxRecords;
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function readCandidateDocument(input: object): EditorDocument | undefined {
  const candidate = toRecord(input).candidateDocument;
  return isEditorDocumentLike(candidate) ? candidate : undefined;
}

export function createDiffTools(
  options: CreateEditorAgentToolsOptions,
): AgentToolDefinition<object, unknown>[] {
  return [
    {
      name: "diff_editor_documents",
      mcpCompatibleName: "diff_editor_documents",
      description:
        "Compare a candidate document against the current document as domain diff records.",
      mode: "proposal",
      risk: "medium",
      requiresApproval: false,
      returnsSensitiveData: false,
      input: {
        kind: "object",
        required: ["candidateDocument"],
        fields: [
          {
            name: "candidateDocument",
            type: "object",
            description: "Candidate EditorDocument value to compare with the current document.",
          },
          {
            name: "maxRecords",
            type: "number",
            description: "Optional maximum diff record count returned to the caller.",
          },
        ],
      },
      execute: (input) => {
        const candidateDocument = readCandidateDocument(input);
        if (!candidateDocument) {
          return {
            ok: false,
            code: "candidate-document-required",
            message: "candidateDocument must be an EditorDocument-like object.",
          };
        }

        return {
          ok: true,
          diff: diffEditorDocuments({
            currentDocument: options.getDocument(),
            candidateDocument,
            maxRecords: readMaxRecords(input),
          }),
        };
      },
    },
  ];
}
