import { parseEditorDocumentJson, type EditorDocument } from "@ek-aiot/2d-editor-core";

import { diffEditorDocuments } from "../validation/diffEditorDocuments";
import type { AgentToolDefinition, CreateEditorAgentToolsOptions } from "../types";

function toRecord(input: object): Record<string, unknown> {
  return input as Record<string, unknown>;
}

export type CandidateDocumentParseResult =
  | { ok: true; document: EditorDocument }
  | { ok: false; message: string };

export function parseCandidateDocument(value: unknown): CandidateDocumentParseResult {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, message: "candidateDocument must be an EditorDocument object." };
  }

  let serialized: string;
  try {
    serialized = JSON.stringify(value);
  } catch {
    return { ok: false, message: "candidateDocument must be JSON-serializable." };
  }

  if (typeof serialized !== "string") {
    return { ok: false, message: "candidateDocument must be an EditorDocument object." };
  }

  const parsed = parseEditorDocumentJson(serialized);
  if (!parsed.ok) {
    return { ok: false, message: `candidateDocument is invalid: ${parsed.error}` };
  }

  return { ok: true, document: parsed.value };
}

function readMaxRecords(input: object): number | undefined {
  const value = toRecord(input).maxRecords;
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function readCandidateDocument(input: object): EditorDocument | undefined {
  const candidate = toRecord(input).candidateDocument;
  const parsed = parseCandidateDocument(candidate);
  return parsed.ok ? parsed.document : undefined;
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
        const parsed = parseCandidateDocument(toRecord(input).candidateDocument);
        if (!parsed.ok) {
          return {
            ok: false,
            code: "candidate-document-required",
            message: parsed.message,
          };
        }

        return {
          ok: true,
          diff: diffEditorDocuments({
            currentDocument: options.getDocument(),
            candidateDocument: parsed.document,
            maxRecords: readMaxRecords(input),
          }),
        };
      },
    },
  ];
}
