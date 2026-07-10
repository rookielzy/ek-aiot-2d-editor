import {
  validateCanvasIntentCandidate,
  type AgentRuntimeError,
  type AgentTimelineEvent,
  type AgentUnresolvedItem,
  type CanvasIntent,
} from "@ek-aiot/2d-editor-core";

import {
  DEEPSEEK_STRICT_TOOL_NAME,
  createDeepSeekSchemaProfile,
  validateDeepSeekStrictSchema,
  type DeepSeekSchemaMode,
  type DeepSeekSchemaProfile,
} from "./deepseekSchemaProfile";
import type { ProviderFailureCode } from "./errorCodes";
import type { AgentProviderAdapter, AgentProviderInput, AgentProviderResult } from "./types";
import { declaredContentLengthExceeds, isAbortError } from "../transport/http";

const DEFAULT_MODEL = "deepseek-v4-pro";
const DEFAULT_BASE_URL = "https://api.deepseek.com";
const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_MAX_OUTPUT_TOKENS = 1_024;
const DEFAULT_MAX_RESPONSE_BYTES = 256_000;

const invalidCandidateUnresolved: AgentUnresolvedItem = {
  code: "provider_invalid_candidate",
  safeSummary: "A provider proposal was ignored because it was invalid.",
};

const providerUnresolved: AgentUnresolvedItem = {
  code: "provider_unresolved",
  safeSummary: "The provider could not resolve part of the request.",
};

type JsonRecord = Record<string, unknown>;

export interface DeepSeekServerConfig {
  apiKey?: string;
  model: string;
  baseUrl: string;
  enableThinking: boolean;
  timeoutMs: number;
  maxOutputTokens: number;
  maxResponseBytes: number;
}

export interface ResolveDeepSeekServerConfigOptions {
  env?: Readonly<Record<string, string | undefined>>;
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  enableThinking?: boolean;
  timeoutMs?: number;
  maxOutputTokens?: number;
  maxResponseBytes?: number;
}

export interface CreateDeepSeekAdapterOptions extends ResolveDeepSeekServerConfigOptions {
  config?: DeepSeekServerConfig;
  fetch?: typeof globalThis.fetch;
  mode?: DeepSeekSchemaMode;
  strictSchema?: unknown;
}

type DeepSeekFailureCode = ProviderFailureCode;

type ReadResponseResult =
  | { kind: "ok"; text: string }
  | { kind: "aborted" }
  | { kind: "failed" }
  | { kind: "too_large" };

type ParsedEnvelopeResult =
  | { ok: true; candidateIntents: unknown[]; unresolved: unknown[] }
  | { ok: false; code: DeepSeekFailureCode };

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}

function normalizeBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

function normalizeTimeout(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_TIMEOUT_MS;
  return Math.max(0, Math.trunc(value));
}

function normalizePositiveLimit(value: number | undefined, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(1, Math.trunc(value));
}

export function resolveDeepSeekServerConfig(
  options: ResolveDeepSeekServerConfigOptions = {},
): DeepSeekServerConfig {
  const env = options.env ?? process.env;
  return {
    apiKey: nonEmptyString(options.apiKey ?? env.DEEPSEEK_API_KEY),
    model: nonEmptyString(options.model ?? env.EK_AGENT_MODEL) ?? DEFAULT_MODEL,
    baseUrl: normalizeBaseUrl(options.baseUrl ?? env.EK_AGENT_BASE_URL ?? DEFAULT_BASE_URL),
    enableThinking: options.enableThinking ?? env.EK_AGENT_ENABLE_THINKING === "1",
    timeoutMs: normalizeTimeout(options.timeoutMs),
    maxOutputTokens: normalizePositiveLimit(options.maxOutputTokens, DEFAULT_MAX_OUTPUT_TOKENS),
    maxResponseBytes: normalizePositiveLimit(options.maxResponseBytes, DEFAULT_MAX_RESPONSE_BYTES),
  };
}

function createTimelineEvent(params: {
  id: string;
  phase: AgentTimelineEvent["phase"];
  status: AgentTimelineEvent["status"];
  safeSummary: string;
  tool?: AgentTimelineEvent["tool"];
}): AgentTimelineEvent {
  return {
    id: params.id,
    phase: params.phase,
    status: params.status,
    safeSummary: params.safeSummary,
    tool: params.tool,
  };
}

function createFailure(params: {
  code: DeepSeekFailureCode;
  safeSummary: string;
  retryable?: boolean;
}): AgentProviderResult {
  const error: AgentRuntimeError = {
    code: params.code,
    safeSummary: params.safeSummary,
    retryable: params.retryable,
  };
  return {
    timeline: [
      createTimelineEvent({
        id: "provider-call",
        phase: "provider_call",
        status: "error",
        safeSummary: "The provider proposal request did not complete.",
      }),
    ],
    candidateIntents: [],
    unresolved: [],
    errors: [error],
  };
}

function configurationFailure(code: DeepSeekFailureCode): AgentProviderResult {
  if (code === "agent_not_configured") {
    return createFailure({
      code,
      safeSummary: "The agent provider is not configured.",
    });
  }
  return createFailure({
    code,
    safeSummary: "The agent provider configuration is invalid.",
  });
}

function requestFailure(code: DeepSeekFailureCode): AgentProviderResult {
  switch (code) {
    case "provider_aborted":
      return createFailure({
        code,
        safeSummary: "The provider request was cancelled.",
        retryable: true,
      });
    case "provider_invalid_response":
      return createFailure({
        code,
        safeSummary: "The provider returned an invalid proposal response.",
        retryable: true,
      });
    case "provider_invalid_tool_call":
      return createFailure({
        code,
        safeSummary: "The provider returned an invalid proposal tool call.",
        retryable: true,
      });
    case "provider_missing_tool_call":
      return createFailure({
        code,
        safeSummary: "The provider did not return the requested proposal tool call.",
        retryable: true,
      });
    case "provider_request_failed":
      return createFailure({
        code,
        safeSummary: "The provider request failed.",
        retryable: true,
      });
    case "provider_response_too_large":
      return createFailure({
        code,
        safeSummary: "The provider response exceeded the allowed size.",
      });
    case "provider_timeout":
      return createFailure({
        code,
        safeSummary: "The provider request timed out.",
        retryable: true,
      });
    case "provider_truncated_response":
      return createFailure({
        code,
        safeSummary: "The provider proposal response was truncated.",
        retryable: true,
      });
    default:
      return createFailure({
        code: "provider_unavailable",
        safeSummary: "The provider is unavailable.",
        retryable: true,
      });
  }
}

function resolveEndpoint(baseUrl: string): URL | undefined {
  try {
    const base = new URL(baseUrl);
    if (base.protocol !== "https:" && base.protocol !== "http:") return undefined;
    return new URL("chat/completions", `${normalizeBaseUrl(base.toString())}/`);
  } catch {
    return undefined;
  }
}

function isBetaBaseUrl(baseUrl: string): boolean {
  try {
    const url = new URL(baseUrl);
    return url.pathname.replace(/\/+$/, "").endsWith("/beta");
  } catch {
    return false;
  }
}

function isNonNegativeSafeInteger(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

function isPositiveSafeInteger(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

function hasValidConfig(params: {
  config: DeepSeekServerConfig;
  profile: DeepSeekSchemaProfile;
}): DeepSeekFailureCode | undefined {
  if (!nonEmptyString(params.config.apiKey)) return "agent_not_configured";
  if (
    !nonEmptyString(params.config.model) ||
    resolveEndpoint(params.config.baseUrl) === undefined ||
    typeof params.config.enableThinking !== "boolean" ||
    !isNonNegativeSafeInteger(params.config.timeoutMs) ||
    !isPositiveSafeInteger(params.config.maxOutputTokens) ||
    !isPositiveSafeInteger(params.config.maxResponseBytes)
  ) {
    return "provider_configuration_invalid";
  }
  if (params.profile.mode !== "strict_tool") return undefined;
  if (!isBetaBaseUrl(params.config.baseUrl)) return "provider_configuration_invalid";
  if (!validateDeepSeekStrictSchema(params.profile.tool?.function.parameters).ok) {
    return "provider_configuration_invalid";
  }
  return undefined;
}

function createProviderRequest(params: {
  config: DeepSeekServerConfig;
  input: AgentProviderInput;
  profile: DeepSeekSchemaProfile;
}): string {
  const userPayload = JSON.stringify({
    prompt: params.input.redactedPrompt,
    context: params.input.safeContext,
    locale: params.input.locale,
    protocol: {
      agentRuntimeProtocolVersion: params.input.agentRuntimeProtocolVersion,
      canvasIntentIrVersion: params.input.canvasIntentIrVersion,
    },
  });
  const request: JsonRecord = {
    model: params.config.model,
    stream: false,
    max_tokens: params.config.maxOutputTokens,
    thinking: { type: params.config.enableThinking ? "enabled" : "disabled" },
    messages: [
      { role: "system", content: params.profile.systemInstruction },
      { role: "user", content: userPayload },
    ],
  };

  if (params.profile.mode === "json") {
    request.response_format = params.profile.responseFormat;
  } else {
    request.tools = [params.profile.tool];
    request.tool_choice = {
      type: "function",
      function: { name: DEEPSEEK_STRICT_TOOL_NAME },
    };
  }
  return JSON.stringify(request);
}

function readChunkWithAbort<T>(params: { promise: Promise<T>; signal: AbortSignal }): Promise<T> {
  if (params.signal.aborted) {
    const error = new Error("Provider request aborted.");
    error.name = "AbortError";
    return Promise.reject(error);
  }

  return new Promise((resolve, reject) => {
    const onAbort = () => {
      params.signal.removeEventListener("abort", onAbort);
      const error = new Error("Provider request aborted.");
      error.name = "AbortError";
      reject(error);
    };
    params.signal.addEventListener("abort", onAbort, { once: true });
    params.promise.then(
      (value) => {
        params.signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error: unknown) => {
        params.signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

function createProviderAbortController(signal: AbortSignal | undefined): {
  controller: AbortController;
  dispose(): void;
} {
  const controller = new AbortController();
  const abort = (): void => controller.abort();
  if (signal?.aborted) {
    abort();
  } else {
    signal?.addEventListener("abort", abort, { once: true });
  }

  return {
    controller,
    dispose(): void {
      signal?.removeEventListener("abort", abort);
    },
  };
}

async function discardResponseBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // Discarding an unread provider response is best-effort resource cleanup.
  }
}

async function readResponseText(params: {
  response: Response;
  maxResponseBytes: number;
  signal: AbortSignal;
}): Promise<ReadResponseResult> {
  if (declaredContentLengthExceeds(params.response.headers, params.maxResponseBytes)) {
    await discardResponseBody(params.response);
    return { kind: "too_large" };
  }
  if (params.response.body === null) return { kind: "ok", text: "" };

  const reader = params.response.body.getReader();
  const decoder = new TextDecoder();
  let bytesRead = 0;
  const textParts: string[] = [];
  try {
    while (true) {
      const chunk = await readChunkWithAbort({ promise: reader.read(), signal: params.signal });
      if (chunk.done) break;
      bytesRead += chunk.value.byteLength;
      if (bytesRead > params.maxResponseBytes) {
        await reader.cancel();
        return { kind: "too_large" };
      }
      textParts.push(decoder.decode(chunk.value, { stream: true }));
    }
    textParts.push(decoder.decode());
    return { kind: "ok", text: textParts.join("") };
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    return isAbortError(error) || params.signal.aborted ? { kind: "aborted" } : { kind: "failed" };
  } finally {
    reader.releaseLock();
  }
}

function parseJson(value: string): unknown | undefined {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return undefined;
  }
}

function firstCompletion(value: unknown): JsonRecord | undefined {
  if (!isRecord(value) || !Array.isArray(value.choices)) return undefined;
  const choice = value.choices[0];
  return isRecord(choice) ? choice : undefined;
}

function parseJsonEnvelope(value: unknown): ParsedEnvelopeResult {
  if (
    !isRecord(value) ||
    !Array.isArray(value.candidateIntents) ||
    !Array.isArray(value.unresolved)
  ) {
    return { ok: false, code: "provider_invalid_response" };
  }
  return {
    ok: true,
    candidateIntents: value.candidateIntents,
    unresolved: value.unresolved,
  };
}

function parseProviderResponse(params: {
  profile: DeepSeekSchemaProfile;
  responseText: string;
}): ParsedEnvelopeResult {
  const response = parseJson(params.responseText);
  const completion = firstCompletion(response);
  if (!completion) return { ok: false, code: "provider_invalid_response" };
  if (completion.finish_reason === "length") {
    return { ok: false, code: "provider_truncated_response" };
  }
  if (!isRecord(completion.message)) return { ok: false, code: "provider_invalid_response" };

  if (params.profile.mode === "json") {
    const content = completion.message.content;
    if (typeof content !== "string" || content.trim().length === 0) {
      return { ok: false, code: "provider_invalid_response" };
    }
    const envelope = parseJson(content);
    return envelope === undefined
      ? { ok: false, code: "provider_invalid_response" }
      : parseJsonEnvelope(envelope);
  }

  const toolCalls = completion.message.tool_calls;
  if (!Array.isArray(toolCalls)) return { ok: false, code: "provider_missing_tool_call" };
  const selectedCall = toolCalls.find(
    (call) =>
      isRecord(call) &&
      isRecord(call.function) &&
      call.function.name === DEEPSEEK_STRICT_TOOL_NAME &&
      typeof call.function.arguments === "string",
  );
  if (!isRecord(selectedCall) || !isRecord(selectedCall.function)) {
    return { ok: false, code: "provider_missing_tool_call" };
  }
  const envelope = parseJson(selectedCall.function.arguments as string);
  return envelope === undefined
    ? { ok: false, code: "provider_invalid_tool_call" }
    : parseJsonEnvelope(envelope);
}

function candidateSource(value: unknown): unknown {
  if (!isRecord(value) || typeof value.kind !== "string") return value;

  switch (value.kind) {
    case "create_material_node":
      return {
        kind: value.kind,
        materialType: value.materialType,
        position: value.position,
        ...(value.clientRef === undefined ? {} : { clientRef: value.clientRef }),
      };
    case "move_node":
      return { kind: value.kind, nodeId: value.nodeId, position: value.position };
    case "create_pipe":
      return {
        kind: value.kind,
        points: value.points,
        ...(value.endpointNodeIds === undefined ? {} : { endpointNodeIds: value.endpointNodeIds }),
      };
    case "reconnect_pipe":
      return {
        kind: value.kind,
        pipeId: value.pipeId,
        ...(value.points === undefined ? {} : { points: value.points }),
        ...(value.endpointNodeIds === undefined ? {} : { endpointNodeIds: value.endpointNodeIds }),
      };
    case "set_node_text":
      return { kind: value.kind, nodeId: value.nodeId, text: value.text };
    case "set_node_name":
      return { kind: value.kind, nodeId: value.nodeId, name: value.name };
    case "set_device_info":
      return {
        kind: value.kind,
        nodeId: value.nodeId,
        deviceId: value.deviceId,
        deviceName: value.deviceName,
      };
    default:
      return { kind: value.kind };
  }
}

function normalizeEnvelope(params: {
  candidateIntents: unknown[];
  unresolved: unknown[];
}): AgentProviderResult {
  const candidateIntents: CanvasIntent[] = [];
  const unresolved: AgentUnresolvedItem[] = [];
  let invalidCandidateCount = 0;

  for (const candidate of params.candidateIntents) {
    if (isRecord(candidate) && candidate.kind === "unresolved_request") {
      unresolved.push({ ...providerUnresolved });
      continue;
    }

    const validated = validateCanvasIntentCandidate(candidateSource(candidate));
    if (!validated.ok || validated.value.kind === "unresolved_request") {
      invalidCandidateCount += 1;
      unresolved.push({ ...invalidCandidateUnresolved });
      continue;
    }
    candidateIntents.push(validated.value);
  }

  for (let index = 0; index < params.unresolved.length; index += 1) {
    unresolved.push({ ...providerUnresolved });
  }

  return {
    timeline: [
      createTimelineEvent({
        id: "provider-call",
        phase: "provider_call",
        status: "completed",
        safeSummary: "The provider proposal response was received.",
      }),
      createTimelineEvent({
        id: "proposal-normalization",
        phase: "build_proposal",
        status: "completed",
        safeSummary: "The provider proposal was normalized.",
        tool: {
          toolName: "proposal_normalization",
          outputCount: candidateIntents.length,
          unresolvedCount: unresolved.length,
          validationIssueCount: invalidCandidateCount,
        },
      }),
    ],
    candidateIntents,
    unresolved,
    errors: [],
  };
}

function createAdapterFailureForRead(
  result: ReadResponseResult,
  timedOut: boolean,
): AgentProviderResult {
  switch (result.kind) {
    case "too_large":
      return requestFailure("provider_response_too_large");
    case "aborted":
      return requestFailure(timedOut ? "provider_timeout" : "provider_aborted");
    default:
      return requestFailure("provider_invalid_response");
  }
}

export function createDeepSeekAdapter(
  options: CreateDeepSeekAdapterOptions = {},
): AgentProviderAdapter {
  const config = options.config ?? resolveDeepSeekServerConfig(options);
  const profile = createDeepSeekSchemaProfile({
    mode: options.mode,
    strictSchema: options.strictSchema,
  });
  const fetchImplementation = options.fetch ?? globalThis.fetch;

  return {
    async propose(input): Promise<AgentProviderResult> {
      const configError = hasValidConfig({ config, profile });
      if (configError !== undefined) return configurationFailure(configError);
      if (typeof fetchImplementation !== "function") return requestFailure("provider_unavailable");

      const endpoint = resolveEndpoint(config.baseUrl);
      if (endpoint === undefined) return configurationFailure("provider_configuration_invalid");

      let body: string;
      try {
        body = createProviderRequest({ config, input, profile });
      } catch {
        return requestFailure("provider_invalid_response");
      }

      if (input.signal?.aborted) return requestFailure("provider_aborted");

      const providerAbort = createProviderAbortController(input.signal);
      let timedOut = false;
      const timeoutId = setTimeout(() => {
        timedOut = true;
        providerAbort.controller.abort();
      }, config.timeoutMs);

      try {
        let response: Response;
        try {
          response = await fetchImplementation(endpoint.toString(), {
            method: "POST",
            headers: {
              accept: "application/json",
              authorization: `Bearer ${config.apiKey}`,
              "content-type": "application/json",
            },
            body,
            signal: providerAbort.controller.signal,
          });
        } catch (error) {
          if (timedOut) return requestFailure("provider_timeout");
          if (input.signal?.aborted || providerAbort.controller.signal.aborted) {
            return requestFailure("provider_aborted");
          }
          return requestFailure(isAbortError(error) ? "provider_aborted" : "provider_unavailable");
        }

        if (!response.ok) {
          await discardResponseBody(response);
          return requestFailure("provider_request_failed");
        }

        const responseText = await readResponseText({
          response,
          maxResponseBytes: config.maxResponseBytes,
          signal: providerAbort.controller.signal,
        });
        if (responseText.kind !== "ok") {
          return createAdapterFailureForRead(responseText, timedOut);
        }

        const parsed = parseProviderResponse({ profile, responseText: responseText.text });
        if (!parsed.ok) return requestFailure(parsed.code);
        return normalizeEnvelope(parsed);
      } finally {
        clearTimeout(timeoutId);
        providerAbort.dispose();
      }
    },
  };
}
