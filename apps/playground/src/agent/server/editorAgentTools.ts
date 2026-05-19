import { tool, type Tool, type ToolSet } from "ai";
import { z } from "zod";
import { parseEditorDocumentJson, type EditorDocument } from "@ek-aiot/2d-editor-core";
import type {
  AgentProposalSummary,
  AgentToolCatalog,
  AgentToolDefinition,
  AgentToolInputDescriptor,
} from "@ek-aiot/2d-editor-agent";

import type { PlaygroundAgentPendingProposal, PlaygroundAgentToolCallTrace } from "../types";
import { isRecord } from "../types";
import { redactSensitiveData } from "./auditLog";

export interface CreateAiSdkEditorToolsOptions {
  agentTools: AgentToolCatalog;
  baseDocumentHash?: string;
  createProposalId?: () => string;
  onProposal?: (proposal: PlaygroundAgentPendingProposal) => void;
  onToolCall?: (trace: PlaygroundAgentToolCallTrace) => void;
  now?: () => number;
}

export interface CreateAiSdkEditorToolsResult {
  tools: ToolSet;
  proposals: PlaygroundAgentPendingProposal[];
  traces: PlaygroundAgentToolCallTrace[];
}

function schemaForDescriptorField(
  field: NonNullable<AgentToolInputDescriptor["fields"]>[number],
): z.ZodType<unknown> {
  if (field.type === "string") return z.string();
  if (field.type === "number") return z.number();
  if (field.type === "boolean") return z.boolean();
  if (field.type === "array") return z.array(z.unknown());
  return z.record(z.string(), z.unknown());
}

function buildInputSchema(
  descriptor: AgentToolInputDescriptor,
): z.ZodType<Record<string, unknown>> {
  const required = new Set(descriptor.required ?? []);
  const shape: Record<string, z.ZodType<unknown>> = {};

  for (const field of descriptor.fields ?? []) {
    const fieldSchema = schemaForDescriptorField(field).describe(field.description);
    shape[field.name] = required.has(field.name) ? fieldSchema : fieldSchema.optional();
  }

  return z.object(shape).passthrough();
}

function toErrorSummary(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "Unknown tool error";
}

function readToolError(output: unknown): string | undefined {
  if (!isRecord(output) || output.ok !== false) return undefined;
  if (typeof output.message === "string") return output.message;
  if (typeof output.code === "string") return output.code;
  return "Tool returned an error result";
}

function readProposalSummary(output: unknown): AgentProposalSummary | undefined {
  if (!isRecord(output) || output.ok !== true) return undefined;
  if (!isRecord(output.proposal)) return undefined;
  return output.proposal as unknown as AgentProposalSummary;
}

type CandidateDocumentReadResult =
  | { ok: true; document: EditorDocument }
  | { ok: false; message: string };

function readCandidateDocument(input: Record<string, unknown>): CandidateDocumentReadResult {
  const candidate = input.candidateDocument;
  if (!isRecord(candidate)) {
    return { ok: false, message: "candidateDocument must be an EditorDocument object." };
  }

  let serialized: string;
  try {
    serialized = JSON.stringify(candidate);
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

function createPendingProposal(
  proposal: AgentProposalSummary,
  agentTool: AgentToolDefinition,
  createProposalId: () => string,
  candidateDocument: EditorDocument,
  baseDocumentHash?: string,
): PlaygroundAgentPendingProposal {
  return {
    id: createProposalId(),
    status: "pending",
    risk: agentTool.risk,
    summary: proposal,
    ...(candidateDocument ? { candidateDocument } : {}),
    ...(baseDocumentHash ? { baseDocumentHash } : {}),
  };
}

function createModelVisibleProposal(
  proposal: PlaygroundAgentPendingProposal,
): Omit<PlaygroundAgentPendingProposal, "candidateDocument"> {
  return {
    id: proposal.id,
    status: proposal.status,
    risk: proposal.risk,
    summary: proposal.summary,
    ...(proposal.baseDocumentHash ? { baseDocumentHash: proposal.baseDocumentHash } : {}),
  };
}

function createAiSdkTool(
  agentTool: AgentToolDefinition,
  options: Required<Pick<CreateAiSdkEditorToolsOptions, "createProposalId" | "now">> & {
    baseDocumentHash?: string;
    onProposal?: (proposal: PlaygroundAgentPendingProposal) => void;
    onToolCall?: (trace: PlaygroundAgentToolCallTrace) => void;
    proposals: PlaygroundAgentPendingProposal[];
    traces: PlaygroundAgentToolCallTrace[];
  },
): Tool<Record<string, unknown>, unknown> {
  const inputSchema = buildInputSchema(agentTool.input);

  return tool({
    description: agentTool.description,
    inputSchema,
    execute: async (input: Record<string, unknown>) => {
      const startedAt = options.now();
      const parsedInput = inputSchema.safeParse(input);

      if (!parsedInput.success) {
        const trace: PlaygroundAgentToolCallTrace = {
          name: agentTool.name,
          mode: agentTool.mode,
          status: "error",
          elapsedMs: Math.max(0, options.now() - startedAt),
          errorSummary: "Invalid tool input",
        };
        options.traces.push(trace);
        options.onToolCall?.(trace);
        return {
          ok: false,
          code: "invalid_tool_input",
          message: "Tool input failed schema validation.",
        };
      }

      try {
        const rawOutput = await agentTool.execute(parsedInput.data);
        const toolError = readToolError(rawOutput);
        const proposalSummary = readProposalSummary(rawOutput);
        let pendingProposal: PlaygroundAgentPendingProposal | undefined;

        if (proposalSummary) {
          const candidateResult = readCandidateDocument(parsedInput.data);
          if (!candidateResult.ok) {
            const trace: PlaygroundAgentToolCallTrace = {
              name: agentTool.name,
              mode: agentTool.mode,
              status: "error",
              elapsedMs: Math.max(0, options.now() - startedAt),
              errorSummary: candidateResult.message,
            };
            options.traces.push(trace);
            options.onToolCall?.(trace);
            return {
              ok: false,
              code: "candidate-document-invalid",
              message: candidateResult.message,
            };
          }

          pendingProposal = createPendingProposal(
            proposalSummary,
            agentTool,
            options.createProposalId,
            candidateResult.document,
            options.baseDocumentHash,
          );
        }

        if (pendingProposal) {
          options.proposals.push(pendingProposal);
          options.onProposal?.(pendingProposal);
        }

        const trace: PlaygroundAgentToolCallTrace = {
          name: agentTool.name,
          mode: agentTool.mode,
          status: toolError ? "error" : "ok",
          elapsedMs: Math.max(0, options.now() - startedAt),
          ...(pendingProposal ? { proposalId: pendingProposal.id } : {}),
          ...(toolError ? { errorSummary: toolError } : {}),
        };
        options.traces.push(trace);
        options.onToolCall?.(trace);

        const output = pendingProposal
          ? {
              ...(rawOutput as Record<string, unknown>),
              proposal: createModelVisibleProposal(pendingProposal),
            }
          : rawOutput;

        return redactSensitiveData(output);
      } catch (error) {
        const trace: PlaygroundAgentToolCallTrace = {
          name: agentTool.name,
          mode: agentTool.mode,
          status: "error",
          elapsedMs: Math.max(0, options.now() - startedAt),
          errorSummary: toErrorSummary(error),
        };
        options.traces.push(trace);
        options.onToolCall?.(trace);
        return {
          ok: false,
          code: "tool_execution_failed",
          message: trace.errorSummary,
        };
      }
    },
  });
}

export function createAiSdkEditorTools(
  options: CreateAiSdkEditorToolsOptions,
): CreateAiSdkEditorToolsResult {
  const proposals: PlaygroundAgentPendingProposal[] = [];
  const traces: PlaygroundAgentToolCallTrace[] = [];
  const createProposalId =
    options.createProposalId ??
    (() => `proposal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  const now = options.now ?? (() => performance.now());

  const entries = options.agentTools.tools.map((agentTool) => [
    agentTool.name,
    createAiSdkTool(agentTool, {
      createProposalId,
      now,
      baseDocumentHash: options.baseDocumentHash,
      proposals,
      traces,
      onProposal: options.onProposal,
      onToolCall: options.onToolCall,
    }),
  ]);

  return {
    tools: Object.fromEntries(entries) as ToolSet,
    proposals,
    traces,
  };
}
