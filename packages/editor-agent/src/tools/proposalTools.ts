import { diffEditorDocuments } from "../validation/diffEditorDocuments";
import { parseCandidateDocument } from "./diffTools";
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
            description:
              "Complete candidate EditorDocument value to summarize as a proposal. This is not a patch: include full canvas and full node objects with visual and businessData fields.",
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
        const parsed = parseCandidateDocument((input as Record<string, unknown>).candidateDocument);
        if (!parsed.ok) {
          return {
            ok: false,
            code: "candidate-document-required",
            message: parsed.message,
          };
        }

        const candidateDocument = parsed.document;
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
