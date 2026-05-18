import { diffEditorDocuments } from "../validation/diffEditorDocuments";
import { readCandidateDocument } from "./diffTools";
import type {
  AgentProposalSummary,
  AgentToolDefinition,
  CreateEditorAgentToolsOptions,
} from "../types";

function readString(input: object, key: string): string | undefined {
  const value = (input as Record<string, unknown>)[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function readMaxRecords(input: object): number | undefined {
  const value = (input as Record<string, unknown>).maxRecords;
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function createProposalTools(
  options: CreateEditorAgentToolsOptions,
): AgentToolDefinition<object, unknown>[] {
  return [
    {
      name: "describe_change_proposal",
      mcpCompatibleName: "describe_change_proposal",
      description:
        "Describe a candidate document proposal with diff summary and approval metadata.",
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
            description: "Candidate EditorDocument value to summarize as a proposal.",
          },
          {
            name: "title",
            type: "string",
            description: "Optional proposal title supplied by the host or model runtime.",
          },
          {
            name: "rationale",
            type: "string",
            description: "Optional concise reason for the proposed change.",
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

        const proposal: AgentProposalSummary = {
          title: readString(input, "title"),
          rationale: readString(input, "rationale"),
          diff: diffEditorDocuments({
            currentDocument: options.getDocument(),
            candidateDocument,
            maxRecords: readMaxRecords(input),
          }),
          requiresApproval: true,
          canApplyLive: false,
        };

        return { ok: true, proposal };
      },
    },
  ];
}
