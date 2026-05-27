import { generateText, streamText, stepCountIs, type LanguageModel, type ToolSet } from "ai";
import { createEditorAgentTools } from "@ek-aiot/2d-editor-agent";
import type { AgentIssue } from "@ek-aiot/2d-editor-agent";
import type { MaterialItem } from "@ek-aiot/2d-editor";

import type { AgentAuditRecord, PlaygroundAgentAuditLog } from "./auditLog";
import {
  playgroundAgentAuditLog,
  redactEditorDocumentForAgent,
  redactSensitiveText,
} from "./auditLog";
import { createAiSdkEditorTools } from "./editorAgentTools";
import {
  createDefaultPlaygroundAgentModelCapabilities,
  DEEPSEEK_THINKING_HEADER,
  resolvePlaygroundAgentModel,
  type ModelProviderConfigResult,
  type PlaygroundAgentModelCapabilities,
} from "./modelProvider";
import {
  createAgentErrorResponse,
  isPlaygroundAgentRequest,
  isRecord,
  type PlaygroundAgentPendingProposal,
  type PlaygroundAgentErrorResponse,
  type PlaygroundAgentRequest,
  type PlaygroundAgentRequestKind,
  type PlaygroundAgentResponse,
  type PlaygroundAgentStreamEvent,
  type PlaygroundAgentToolCallTrace,
} from "../types";

export interface AgentGenerateTextInput {
  model: LanguageModel;
  capabilities: PlaygroundAgentModelCapabilities;
  tools: ToolSet;
  activeTools: string[];
  system: string;
  prompt: string;
  maxSteps: number;
}

export interface AgentGenerateTextResult {
  text: string;
  finishReason?: string;
  stepCount?: number;
  exceededMaxSteps?: boolean;
  toolCalls?: readonly { toolName: string }[];
  toolResults?: readonly { toolName: string; output: unknown }[];
}

export type AgentGenerateText = (input: AgentGenerateTextInput) => Promise<AgentGenerateTextResult>;

function createProviderHeaders(input: AgentGenerateTextInput): Record<string, string> | undefined {
  if (input.capabilities.reasoningMode !== "deepseek") return undefined;

  return {
    [DEEPSEEK_THINKING_HEADER]: input.activeTools.length > 0 ? "disabled" : "enabled",
  };
}

export interface AgentStreamTextPart {
  type: string;
  text?: string;
  delta?: string;
  textDelta?: string;
  reasoningText?: string;
  reasoning?: string;
  reasoning_content?: string;
  rawValue?: unknown;
  toolName?: string;
  output?: unknown;
  finishReason?: string;
  error?: unknown;
}

export interface AgentStreamTextResult {
  fullStream: AsyncIterable<AgentStreamTextPart>;
  text?: string | PromiseLike<string>;
  finishReason?: string | PromiseLike<string | undefined>;
  steps?: readonly unknown[] | PromiseLike<readonly unknown[]>;
  toolCalls?: readonly { toolName: string }[] | PromiseLike<readonly { toolName: string }[]>;
  toolResults?:
    | readonly { toolName: string; output: unknown }[]
    | PromiseLike<readonly { toolName: string; output: unknown }[]>;
}

export type AgentStreamText = (
  input: AgentGenerateTextInput,
) => AgentStreamTextResult | Promise<AgentStreamTextResult>;

export interface RunEditorAgentOptions {
  model?: LanguageModel;
  modelCapabilities?: PlaygroundAgentModelCapabilities;
  resolveModel?: () => ModelProviderConfigResult;
  generate?: AgentGenerateText;
  stream?: AgentStreamText;
  auditLog?: Pick<PlaygroundAgentAuditLog, "append">;
  createProposalId?: () => string;
  maxSteps?: number;
  now?: () => number;
}

const DEFAULT_MAX_STEPS = 320;
const DEFAULT_INJECTED_MODEL_CAPABILITIES: PlaygroundAgentModelCapabilities = {
  provider: "openai",
  modelId: "injected",
  supportsTools: true,
  supportsReasoningStream: false,
  reasoningMode: "none",
};

async function defaultGenerateText(
  input: AgentGenerateTextInput,
): Promise<AgentGenerateTextResult> {
  const result = await generateText({
    model: input.model,
    tools: input.tools,
    activeTools: input.activeTools,
    system: input.system,
    prompt: input.prompt,
    headers: createProviderHeaders(input),
    stopWhen: stepCountIs(input.maxSteps),
    maxRetries: 0,
  });

  return {
    text: result.text,
    finishReason: result.finishReason,
    stepCount: result.steps.length,
    exceededMaxSteps: result.steps.length >= input.maxSteps && result.finishReason === "tool-calls",
    toolCalls: result.toolCalls.map((item) => ({ toolName: item.toolName })),
    toolResults: result.toolResults.map((item) => ({
      toolName: item.toolName,
      output: item.output,
    })),
  };
}

function defaultStreamText(input: AgentGenerateTextInput): AgentStreamTextResult {
  const result = streamText({
    model: input.model,
    tools: input.tools,
    activeTools: input.activeTools,
    system: input.system,
    prompt: input.prompt,
    headers: createProviderHeaders(input),
    includeRawChunks: input.capabilities.supportsReasoningStream,
    stopWhen: stepCountIs(input.maxSteps),
    maxRetries: 0,
  });

  return {
    fullStream: result.fullStream as AsyncIterable<AgentStreamTextPart>,
    text: result.text,
    finishReason: result.finishReason,
    steps: result.steps,
    toolCalls: result.toolCalls as PromiseLike<readonly { toolName: string }[]>,
    toolResults: result.toolResults as PromiseLike<
      readonly { toolName: string; output: unknown }[]
    >,
  };
}

function buildSystemPrompt(kind: PlaygroundAgentRequestKind): string {
  const sharedPolicy = [
    "You are the local playground agent runtime for an industrial 2D editor.",
    "Never ask for or reveal provider keys, cookies, authorization headers, runtime values, or resolved dataset values.",
    "Use only the provided editor tools. Do not invent live editor mutations.",
    "If a write/apply operation is requested, stop with an approval-required explanation. Live apply is deferred.",
  ];

  if (kind === "audit") {
    return [
      ...sharedPolicy,
      "Mode: audit. You may only read context, list nodes, collect required binding keys, and validate the document.",
      "Return concise issues and summarize the tool findings.",
    ].join("\n");
  }

  if (kind === "propose") {
    return [
      ...sharedPolicy,
      "Mode: propose. You may produce a candidate document proposal for preview and approval.",
      "Use the proposal tool to return a candidate document with diff summary and rationale.",
      "candidateDocument must be a complete EditorDocument, not a partial patch: include full canvas and full node visual/businessData fields.",
      "Use context.creationCatalog as the source of createable objects. Entries with creationMode=material_drag are normal material objects; pipe_path has creationMode=point_path and is not created by dragging a material.",
      "When proposing a pipe_path node, include geometryData.kind=pipe_path and geometryData.points with at least two local points relative to visual.x/y; use the visual bounding box of the world points.",
      "Do not apply a proposal. A denied approval must not be retried as the same write.",
    ].join("\n");
  }

  return [
    ...sharedPolicy,
    "Mode: approval response. Record the approval status and do not call model tools.",
  ].join("\n");
}

function buildUserPrompt(request: PlaygroundAgentRequest): string {
  const safePayload = {
    kind: request.kind,
    prompt: request.kind === "approval_response" ? undefined : redactSensitiveText(request.prompt),
    approval:
      request.kind === "approval_response"
        ? {
            ...request.approval,
            ...(request.approval.reason
              ? { reason: redactSensitiveText(request.approval.reason) }
              : {}),
          }
        : undefined,
    context: {
      ...request.context,
      document: redactEditorDocumentForAgent(request.context.document),
    },
  };

  return JSON.stringify(safePayload);
}

function materialSummariesToMaterialItems(
  request: PlaygroundAgentRequest,
): readonly MaterialItem[] | undefined {
  if (request.context.materials.length === 0) return undefined;

  return request.context.materials.map((material) => ({
    type: material.type,
    name: material.name ?? material.type,
    category: material.category ?? "basic_shape",
    thumbnail: "",
    defaultVisual: {
      width: material.defaultSize?.width ?? 120,
      height: material.defaultSize?.height ?? 80,
      renderType: material.renderType ?? "rect",
    },
  }));
}

function createCatalog(request: PlaygroundAgentRequest) {
  return createEditorAgentTools({
    getDocument: () => request.context.document,
    getSelectedNodeIds: () => request.context.selectedNodeIds,
    getMode: () => request.context.mode,
    getMaterials: () => materialSummariesToMaterialItems(request),
    getRuntimeDatasetVariableNames: () => request.context.runtimeDatasetVariableNames,
    allowReadEditorDocument: false,
  });
}

function normalizeToolCalls(
  traces: readonly PlaygroundAgentToolCallTrace[],
  generated: AgentGenerateTextResult,
): PlaygroundAgentToolCallTrace[] {
  if (traces.length > 0) return [...traces];

  const generatedCalls = new Map<string, PlaygroundAgentToolCallTrace>();
  for (const call of generated.toolCalls ?? []) {
    generatedCalls.set(call.toolName, { name: call.toolName, status: "ok" });
  }
  for (const result of generated.toolResults ?? []) {
    generatedCalls.set(result.toolName, { name: result.toolName, status: "ok" });
  }
  return [...generatedCalls.values()];
}

function readIssuesFromOutput(output: unknown): AgentIssue[] {
  if (!isRecord(output) || !isRecord(output.validation)) return [];
  const issues = output.validation.issues;
  return Array.isArray(issues) ? (issues as AgentIssue[]) : [];
}

function collectIssues(result: AgentGenerateTextResult): AgentIssue[] {
  return (result.toolResults ?? []).flatMap((item) => readIssuesFromOutput(item.output));
}

function appendAudit(
  auditLog: Pick<PlaygroundAgentAuditLog, "append">,
  input: {
    request: PlaygroundAgentRequest;
    toolCalls?: readonly PlaygroundAgentToolCallTrace[];
    proposal?: PlaygroundAgentPendingProposal;
    finalStatus: "ok" | "error";
    errorSummary?: string;
  },
): AgentAuditRecord {
  return auditLog.append({
    request: input.request,
    toolCalls: input.toolCalls,
    proposalId:
      input.request.kind === "approval_response"
        ? input.request.approval.proposalId
        : input.proposal?.id,
    approvalStatus:
      input.request.kind === "approval_response" ? input.request.approval.status : undefined,
    finalStatus: input.finalStatus,
    errorSummary: input.errorSummary,
  });
}

function resolveModel(options: RunEditorAgentOptions): ModelProviderConfigResult {
  if (options.model) {
    return {
      status: "configured",
      model: options.model,
      modelId: "injected",
      capabilities: options.modelCapabilities ?? DEFAULT_INJECTED_MODEL_CAPABILITIES,
    };
  }

  const result = options.resolveModel ? options.resolveModel() : resolvePlaygroundAgentModel();
  if (result.status === "not_configured") return result;

  return {
    ...result,
    capabilities:
      result.capabilities ?? createDefaultPlaygroundAgentModelCapabilities(result.modelId),
  };
}

function requireModelCapabilities(
  modelResult: Extract<ModelProviderConfigResult, { status: "configured" }>,
): PlaygroundAgentModelCapabilities {
  return (
    modelResult.capabilities ?? createDefaultPlaygroundAgentModelCapabilities(modelResult.modelId)
  );
}

function activeToolNamesFor(request: PlaygroundAgentRequest): string[] {
  const catalog = createCatalog(request);
  return catalog.tools
    .filter((item) => {
      if (request.kind === "audit") return item.mode === "read";
      if (request.kind === "propose") return item.mode === "read" || item.mode === "proposal";
      return false;
    })
    .map((item) => item.name);
}

function toErrorSummary(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "Unknown model error";
}

function agentDebugEnabled(): boolean {
  const value = process.env.PLAYGROUND_AGENT_DEBUG_DEEPSEEK;
  return value === "1" || value === "true";
}

function summarizeModelError(error: unknown): Record<string, unknown> {
  if (!isRecord(error)) return { message: toErrorSummary(error) };

  return {
    name: error.name,
    message: typeof error.message === "string" ? redactSensitiveText(error.message) : undefined,
    statusCode: error.statusCode,
    url: error.url,
    traceId: isRecord(error.responseHeaders) ? error.responseHeaders["x-ds-trace-id"] : undefined,
    responseBody:
      typeof error.responseBody === "string" ? redactSensitiveText(error.responseBody) : undefined,
    requestBody: isRecord(error.requestBodyValues)
      ? {
          model: error.requestBodyValues.model,
          stream: error.requestBodyValues.stream,
          toolsCount: Array.isArray(error.requestBodyValues.tools)
            ? error.requestBodyValues.tools.length
            : 0,
          messagesCount: Array.isArray(error.requestBodyValues.messages)
            ? error.requestBodyValues.messages.length
            : 0,
        }
      : undefined,
  };
}

function logAgentModelError(error: unknown, auditRecordId: string): void {
  if (!agentDebugEnabled()) return;
  console.error("[playground-agent:model-error]", {
    auditRecordId,
    error: summarizeModelError(error),
  });
}

async function resolveOptional<T>(value: T | PromiseLike<T> | undefined): Promise<T | undefined> {
  if (value === undefined) return undefined;
  return await value;
}

function readStreamToolName(part: AgentStreamTextPart): string | undefined {
  return typeof part.toolName === "string" && part.toolName.length > 0 ? part.toolName : undefined;
}

function readReasoningText(part: AgentStreamTextPart): string | undefined {
  if (part.type === "reasoning-delta" && typeof part.text === "string") return part.text;
  if (part.type === "reasoning-delta" && typeof part.delta === "string") return part.delta;
  if (part.type === "reasoning" && typeof part.textDelta === "string") return part.textDelta;
  if (part.type === "reasoning" && typeof part.text === "string") return part.text;
  if (part.type === "raw" && isRecord(part.rawValue)) {
    return (
      readRawDeepSeekReasoningText(part.rawValue) ??
      readRawDeepSeekReasoningText(part.rawValue.rawValue)
    );
  }
  if (typeof part.reasoningText === "string") return part.reasoningText;
  if (typeof part.reasoning === "string") return part.reasoning;
  if (typeof part.reasoning_content === "string") return part.reasoning_content;
  return undefined;
}

function readRawDeepSeekReasoningText(rawValue: unknown): string | undefined {
  if (!isRecord(rawValue) || rawValue.ek_aiot_reasoning !== true) return undefined;
  if (typeof rawValue.ek_aiot_reasoning_content === "string") {
    return rawValue.ek_aiot_reasoning_content;
  }

  const choices = Array.isArray(rawValue.choices) ? rawValue.choices : [];
  const choice = choices[0];
  if (!isRecord(choice) || !isRecord(choice.delta)) return undefined;
  return typeof choice.delta.content === "string" ? choice.delta.content : undefined;
}

function createTerminalStreamEvent(response: PlaygroundAgentResponse): PlaygroundAgentStreamEvent {
  if (response.ok) return { type: "final", response };
  return { type: "error", response };
}

async function streamGenerateText(
  input: AgentGenerateTextInput,
  stream: AgentStreamText,
  emit: (event: PlaygroundAgentStreamEvent) => void,
): Promise<AgentGenerateTextResult> {
  const result = await stream(input);
  const textParts: string[] = [];
  const streamToolCalls: { toolName: string }[] = [];
  const streamToolResults: { toolName: string; output: unknown }[] = [];
  let streamFinishReason: string | undefined;

  for await (const part of result.fullStream) {
    const reasoningText = readReasoningText(part);
    if (reasoningText !== undefined) {
      emit({ type: "reasoning_delta", text: reasoningText });
      if (part.type !== "raw") continue;
    }

    if (part.type === "text-delta" && typeof part.text === "string") {
      textParts.push(part.text);
      emit({ type: "text_delta", text: part.text });
      continue;
    }

    if (part.type === "tool-call") {
      const toolName = readStreamToolName(part);
      if (toolName) {
        streamToolCalls.push({ toolName });
        emit({ type: "tool_call", toolName });
      }
      continue;
    }

    if (part.type === "tool-result") {
      const toolName = readStreamToolName(part);
      if (toolName) {
        streamToolResults.push({ toolName, output: part.output });
        emit({ type: "tool_result", toolName, status: "ok" });
      }
      continue;
    }

    if (part.type === "tool-error") {
      const toolName = readStreamToolName(part);
      if (toolName) {
        emit({
          type: "tool_result",
          toolName,
          status: "error",
          errorSummary: redactSensitiveText(toErrorSummary(part.error)),
        });
      }
      continue;
    }

    if (part.type === "raw") {
      continue;
    }

    if (part.type === "finish" && typeof part.finishReason === "string") {
      streamFinishReason = part.finishReason;
      continue;
    }

    if (part.type === "error") {
      throw part.error instanceof Error ? part.error : new Error(toErrorSummary(part.error));
    }
  }

  const text = (await resolveOptional(result.text)) ?? textParts.join("");
  const finishReason = (await resolveOptional(result.finishReason)) ?? streamFinishReason;
  const steps = await resolveOptional(result.steps);
  const toolCalls = await resolveOptional(result.toolCalls);
  const toolResults = await resolveOptional(result.toolResults);

  return {
    text,
    finishReason,
    stepCount: steps?.length,
    exceededMaxSteps:
      steps !== undefined && steps.length >= input.maxSteps && finishReason === "tool-calls",
    toolCalls: toolCalls && toolCalls.length > 0 ? toolCalls : streamToolCalls,
    toolResults: toolResults && toolResults.length > 0 ? toolResults : streamToolResults,
  };
}

function createUnsupportedCapabilityResponse(
  auditLog: Pick<PlaygroundAgentAuditLog, "append">,
  request: PlaygroundAgentRequest,
  capabilities: PlaygroundAgentModelCapabilities,
): PlaygroundAgentErrorResponse {
  const audit = appendAudit(auditLog, {
    request,
    toolCalls: [],
    finalStatus: "error",
    errorSummary: "unsupported_model_capability",
  });

  return createAgentErrorResponse(
    "agent_not_configured",
    `Playground Agent model ${capabilities.modelId} does not support tool calling for ${request.kind} requests. Choose a tool-capable model or disable the tool-dependent action.`,
    audit.id,
  );
}

export async function runEditorAgent(
  rawRequest: unknown,
  options: RunEditorAgentOptions = {},
): Promise<PlaygroundAgentResponse> {
  if (!isPlaygroundAgentRequest(rawRequest)) {
    return createAgentErrorResponse(
      "invalid_request",
      "Agent request is malformed or missing required fields.",
    );
  }

  const request = rawRequest;
  const auditLog = options.auditLog ?? playgroundAgentAuditLog;

  if (request.kind === "approval_response") {
    const audit = appendAudit(auditLog, {
      request,
      toolCalls: [],
      finalStatus: "ok",
    });

    return {
      ok: true,
      kind: request.kind,
      answer:
        request.approval.status === "denied"
          ? "Approval denial recorded. The runtime will not retry the denied write."
          : "Approval response recorded. Live apply is deferred in this unit.",
      auditRecordId: audit.id,
      issues: [],
      toolCalls: [],
    };
  }

  const modelResult = resolveModel(options);
  if (modelResult.status === "not_configured") {
    const audit = appendAudit(auditLog, {
      request,
      toolCalls: [],
      finalStatus: "error",
      errorSummary: modelResult.error.code,
    });
    return createAgentErrorResponse(modelResult.error.code, modelResult.error.message, audit.id);
  }

  const catalog = createCatalog(request);
  const activeTools = activeToolNamesFor(request);
  const capabilities = requireModelCapabilities(modelResult);
  if (activeTools.length > 0 && !capabilities.supportsTools) {
    return createUnsupportedCapabilityResponse(auditLog, request, capabilities);
  }

  const proposals: PlaygroundAgentPendingProposal[] = [];
  const aiTools = createAiSdkEditorTools({
    agentTools: catalog,
    baseDocumentHash: request.context.documentHash,
    createProposalId: options.createProposalId,
    now: options.now,
    onProposal: (proposal) => proposals.push(proposal),
  });
  const maxSteps = options.maxSteps ?? DEFAULT_MAX_STEPS;
  const generate = options.generate ?? defaultGenerateText;

  try {
    const generated = await generate({
      model: modelResult.model,
      capabilities,
      tools: aiTools.tools,
      activeTools,
      system: buildSystemPrompt(request.kind),
      prompt: buildUserPrompt(request),
      maxSteps,
    });
    const toolCalls = normalizeToolCalls(aiTools.traces, generated);
    const proposal = proposals[0] ?? aiTools.proposals[0];
    const issues = collectIssues(generated);

    if (generated.exceededMaxSteps) {
      if (request.kind === "propose" && proposal) {
        const audit = appendAudit(auditLog, {
          request,
          toolCalls,
          proposal,
          finalStatus: "ok",
        });

        return {
          ok: true,
          kind: request.kind,
          answer:
            generated.text ||
            "Proposal captured before the tool step limit; review the generated change before applying.",
          auditRecordId: audit.id,
          issues,
          proposal,
          toolCalls,
        };
      }

      const audit = appendAudit(auditLog, {
        request,
        toolCalls,
        proposal,
        finalStatus: "error",
        errorSummary: "tool_loop_exhausted",
      });
      return createAgentErrorResponse(
        "tool_error",
        "Agent tool loop stopped after the configured step limit.",
        audit.id,
      );
    }

    const audit = appendAudit(auditLog, {
      request,
      toolCalls,
      proposal,
      finalStatus: "ok",
    });

    return {
      ok: true,
      kind: request.kind,
      answer: generated.text,
      auditRecordId: audit.id,
      issues,
      ...(proposal ? { proposal } : {}),
      toolCalls,
    };
  } catch (error) {
    const summary = toErrorSummary(error);
    const audit = appendAudit(auditLog, {
      request,
      toolCalls: aiTools.traces,
      finalStatus: "error",
      errorSummary: summary,
    });
    logAgentModelError(error, audit.id);

    return createAgentErrorResponse("model_error", "Agent model execution failed.", audit.id);
  }
}

export async function* runEditorAgentStream(
  rawRequest: unknown,
  options: RunEditorAgentOptions = {},
): AsyncGenerator<PlaygroundAgentStreamEvent> {
  if (!isPlaygroundAgentRequest(rawRequest)) {
    yield createTerminalStreamEvent(
      createAgentErrorResponse(
        "invalid_request",
        "Agent request is malformed or missing required fields.",
      ),
    );
    return;
  }

  yield { type: "status", status: "thinking", message: "Thinking" };

  const queuedEvents: PlaygroundAgentStreamEvent[] = [];
  let wake: (() => void) | undefined;
  let done = false;

  const wakeGenerator = (): void => {
    wake?.();
    wake = undefined;
  };

  const emit = (event: PlaygroundAgentStreamEvent): void => {
    queuedEvents.push(event);
    wakeGenerator();
  };

  const runner = runEditorAgent(rawRequest, {
    ...options,
    generate: (input) => streamGenerateText(input, options.stream ?? defaultStreamText, emit),
  })
    .then((response) => emit(createTerminalStreamEvent(response)))
    .catch(() =>
      emit(
        createTerminalStreamEvent(
          createAgentErrorResponse("model_error", "Agent model execution failed."),
        ),
      ),
    )
    .finally(() => {
      done = true;
      wakeGenerator();
    });

  while (!done || queuedEvents.length > 0) {
    const event = queuedEvents.shift();
    if (event) {
      yield event;
      continue;
    }

    await new Promise<void>((resolve) => {
      wake = resolve;
    });
  }

  await runner;
}

export const editorAgentInternals = {
  buildSystemPrompt,
  buildUserPrompt,
};
