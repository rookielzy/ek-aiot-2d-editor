import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";

export type PlaygroundAgentProviderId = "openai" | "deepseek";

export interface PlaygroundAgentModelCapabilities {
  provider: PlaygroundAgentProviderId;
  modelId: string;
  supportsTools: boolean;
  supportsReasoningStream: boolean;
  reasoningMode: "none" | "deepseek";
}

export type ModelProviderConfigResult =
  | {
      status: "configured";
      model: LanguageModel;
      modelId: string;
      capabilities?: PlaygroundAgentModelCapabilities;
    }
  | {
      status: "not_configured";
      error: {
        code: "agent_not_configured";
        message: string;
      };
    };

export interface ResolvePlaygroundAgentModelOptions {
  env?: NodeJS.ProcessEnv;
}

export interface PlaygroundAgentModelEnvSummary {
  provider: PlaygroundAgentProviderId | "unsupported";
  modelId?: string;
  baseURL?: string;
  debugDeepSeek: boolean;
  hasProviderKey: boolean;
}

const DEFAULT_DEEPSEEK_BASE_URL = "https://api.deepseek.com";
const DEBUG_DEEPSEEK_ENV = "PLAYGROUND_AGENT_DEBUG_DEEPSEEK";
export const DEEPSEEK_THINKING_HEADER = "x-playground-deepseek-thinking";

function readEnvValue(env: NodeJS.ProcessEnv, key: string): string | undefined {
  const value = env[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function inferProviderIdFromModel(modelId: string | undefined): PlaygroundAgentProviderId {
  return modelId?.startsWith("deepseek-") ? "deepseek" : "openai";
}

function readProviderId(
  env: NodeJS.ProcessEnv,
  modelId?: string,
): PlaygroundAgentProviderId | undefined {
  const provider =
    readEnvValue(env, "PLAYGROUND_AGENT_PROVIDER") ?? inferProviderIdFromModel(modelId);
  if (provider === "openai" || provider === "deepseek") return provider;
  return undefined;
}

function createCapabilities(
  provider: PlaygroundAgentProviderId,
  modelId: string,
): PlaygroundAgentModelCapabilities {
  const isLegacyDeepSeekReasoner = provider === "deepseek" && modelId === "deepseek-reasoner";
  const isDeepSeekThinkingModel =
    provider === "deepseek" &&
    (modelId === "deepseek-v4-flash" || modelId === "deepseek-v4-pro" || isLegacyDeepSeekReasoner);

  return {
    provider,
    modelId,
    supportsTools: !isLegacyDeepSeekReasoner,
    supportsReasoningStream: isDeepSeekThinkingModel,
    reasoningMode: isDeepSeekThinkingModel ? "deepseek" : "none",
  };
}

export function createDefaultPlaygroundAgentModelCapabilities(
  modelId: string,
): PlaygroundAgentModelCapabilities {
  return createCapabilities("openai", modelId);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function maybeReadString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function readDeepSeekDebugEnabled(env: NodeJS.ProcessEnv): boolean {
  const value = readEnvValue(env, DEBUG_DEEPSEEK_ENV);
  return value === "1" || value === "true";
}

async function readRequestBody(init: RequestInit | undefined): Promise<unknown> {
  const body = init?.body;
  if (typeof body !== "string") return undefined;

  try {
    return JSON.parse(body) as unknown;
  } catch {
    return undefined;
  }
}

function summarizeDeepSeekMessage(message: unknown): Record<string, unknown> {
  if (!isRecord(message)) return { kind: typeof message };

  return {
    role: message.role,
    hasContent: typeof message.content === "string" && message.content.length > 0,
    contentLength: typeof message.content === "string" ? message.content.length : undefined,
    toolCallCount: Array.isArray(message.tool_calls) ? message.tool_calls.length : 0,
    toolCallIdCount: Array.isArray(message.tool_calls)
      ? message.tool_calls.filter(
          (toolCall) => isRecord(toolCall) && typeof toolCall.id === "string",
        ).length
      : 0,
    hasReasoningContent:
      typeof message.reasoning_content === "string" && message.reasoning_content.length > 0,
    reasoningContentLength:
      typeof message.reasoning_content === "string" ? message.reasoning_content.length : undefined,
  };
}

function summarizeDeepSeekBody(body: unknown): Record<string, unknown> {
  if (!isRecord(body)) return { bodyType: typeof body };

  return {
    model: body.model,
    stream: body.stream,
    thinking: body.thinking,
    reasoningEffort: body.reasoning_effort,
    toolChoice: body.tool_choice,
    toolsCount: Array.isArray(body.tools) ? body.tools.length : 0,
    messagesCount: Array.isArray(body.messages) ? body.messages.length : 0,
    messages: Array.isArray(body.messages)
      ? body.messages.map((message) => summarizeDeepSeekMessage(message))
      : undefined,
  };
}

function logDeepSeekDebug(enabled: boolean, event: string, payload: Record<string, unknown>): void {
  if (!enabled) return;
  console.info(`[playground-agent:deepseek] ${event}`, payload);
}

function createSseDataLine(value: unknown): string {
  return `data: ${JSON.stringify(value)}\n\n`;
}

function requestUsesTools(body: Record<string, unknown>): boolean {
  return Array.isArray(body.tools) && body.tools.length > 0;
}

function readHeader(init: RequestInit | undefined, key: string): string | undefined {
  const headers = new Headers(init?.headers);
  const value = headers.get(key);
  return value === null ? undefined : value;
}

function injectDeepSeekThinkingBody(body: unknown, forcedType?: "enabled" | "disabled"): unknown {
  if (!isRecord(body)) return body;
  if (isRecord(body.thinking)) return body;

  return {
    ...body,
    thinking: {
      type: forcedType ?? (requestUsesTools(body) ? "disabled" : "enabled"),
    },
  };
}

function createDeepSeekReasoningMarkerChunk(
  chunk: Record<string, unknown>,
  choice: Record<string, unknown>,
  extra: Record<string, unknown>,
): Record<string, unknown> {
  return {
    ...chunk,
    choices: [
      {
        ...choice,
        delta: {},
      },
    ],
    ...extra,
  };
}

function translateDeepSeekReasoningChunk(chunk: unknown): string[] {
  if (!isRecord(chunk)) return [];

  const lines: string[] = [];
  const choices = Array.isArray(chunk.choices) ? chunk.choices : [];
  for (const choice of choices) {
    if (!isRecord(choice) || !isRecord(choice.delta)) continue;

    const reasoningText =
      maybeReadString(choice.delta.reasoning_content) ??
      maybeReadString(choice.delta.reasoningContent);
    if (!reasoningText) continue;

    lines.push(
      createSseDataLine(
        createDeepSeekReasoningMarkerChunk(chunk, choice, {
          ek_aiot_reasoning_start: true,
        }),
      ),
      createSseDataLine(
        createDeepSeekReasoningMarkerChunk(chunk, choice, {
          ek_aiot_reasoning: true,
          ek_aiot_reasoning_content: reasoningText,
        }),
      ),
      createSseDataLine(
        createDeepSeekReasoningMarkerChunk(chunk, choice, {
          ek_aiot_reasoning_end: true,
        }),
      ),
    );
  }

  return lines;
}

function translateDeepSeekReasoningEvent(data: string): string[] {
  if (data === "[DONE]") return [`data: ${data}\n\n`];

  try {
    const chunk = JSON.parse(data) as unknown;
    return [...translateDeepSeekReasoningChunk(chunk), createSseDataLine(chunk)];
  } catch {
    return [`data: ${data}\n\n`];
  }
}

function createDeepSeekFetch(
  fetcher: typeof fetch = fetch,
  options: { debug?: boolean } = {},
): typeof fetch {
  return async (input, init) => {
    const forcedThinkingType = readHeader(init, DEEPSEEK_THINKING_HEADER);
    const body = injectDeepSeekThinkingBody(
      await readRequestBody(init),
      forcedThinkingType === "enabled" || forcedThinkingType === "disabled"
        ? forcedThinkingType
        : undefined,
    );
    const requestInit = {
      ...init,
      ...(body ? { body: JSON.stringify(body) } : {}),
    };
    const requestHeaders = new Headers(requestInit.headers);
    requestHeaders.delete(DEEPSEEK_THINKING_HEADER);
    logDeepSeekDebug(options.debug === true, "request", {
      url: String(input),
      bodyMutated: body !== undefined,
      forcedThinkingType,
      body: summarizeDeepSeekBody(body),
    });

    const response = await fetcher(input, {
      ...requestInit,
      headers: requestHeaders,
    });

    if (!response.body) return response;

    if (options.debug === true && !response.ok) {
      const responseBody = await response.clone().text();
      logDeepSeekDebug(true, "error-response", {
        status: response.status,
        statusText: response.statusText,
        contentType: response.headers.get("content-type"),
        traceId: response.headers.get("x-ds-trace-id"),
        body: responseBody,
      });
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("text/event-stream")) {
      return response;
    }

    let sseBuffer = "";
    const stream = response.body
      .pipeThrough(new TextDecoderStream())
      .pipeThrough(
        new TransformStream<string, string>({
          transform(chunk, controller) {
            sseBuffer += chunk;
            const events = sseBuffer.split("\n\n");
            sseBuffer = events.pop() ?? "";

            for (const eventText of events) {
              const dataLine = eventText
                .split("\n")
                .find((line: string) => line.startsWith("data: "));
              if (!dataLine) continue;

              for (const translatedLine of translateDeepSeekReasoningEvent(dataLine.slice(6))) {
                controller.enqueue(translatedLine);
              }
            }
          },
          flush(controller) {
            if (!sseBuffer) return;

            const dataLine = sseBuffer
              .split("\n")
              .find((line: string) => line.startsWith("data: "));
            if (!dataLine) return;

            for (const translatedLine of translateDeepSeekReasoningEvent(dataLine.slice(6))) {
              controller.enqueue(translatedLine);
            }
          },
        }),
      )
      .pipeThrough(new TextEncoderStream());

    return new Response(stream, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  };
}

export function summarizePlaygroundAgentModelEnv(
  env: NodeJS.ProcessEnv,
): PlaygroundAgentModelEnvSummary {
  const modelId = readEnvValue(env, "PLAYGROUND_AGENT_MODEL");
  const providerId = readProviderId(env, modelId);
  const provider = providerId ?? "unsupported";
  const baseURL =
    providerId === "deepseek"
      ? (readEnvValue(env, "DEEPSEEK_BASE_URL") ?? DEFAULT_DEEPSEEK_BASE_URL)
      : readEnvValue(env, "OPENAI_BASE_URL");
  const apiKey =
    providerId === "deepseek"
      ? readEnvValue(env, "DEEPSEEK_API_KEY")
      : providerId === "openai"
        ? readEnvValue(env, "OPENAI_API_KEY")
        : undefined;

  return {
    provider,
    ...(modelId ? { modelId } : {}),
    ...(baseURL ? { baseURL } : {}),
    debugDeepSeek: readDeepSeekDebugEnabled(env),
    hasProviderKey: apiKey !== undefined,
  };
}

export function resolvePlaygroundAgentModel(
  options: ResolvePlaygroundAgentModelOptions = {},
): ModelProviderConfigResult {
  const env = options.env ?? process.env;
  const modelId = readEnvValue(env, "PLAYGROUND_AGENT_MODEL");
  const providerId = readProviderId(env, modelId);

  if (!providerId) {
    return {
      status: "not_configured",
      error: {
        code: "agent_not_configured",
        message:
          "Playground Agent provider is not supported. Set PLAYGROUND_AGENT_PROVIDER to openai or deepseek.",
      },
    };
  }

  const apiKey =
    providerId === "deepseek"
      ? readEnvValue(env, "DEEPSEEK_API_KEY")
      : readEnvValue(env, "OPENAI_API_KEY");
  const baseURL =
    providerId === "deepseek"
      ? (readEnvValue(env, "DEEPSEEK_BASE_URL") ?? DEFAULT_DEEPSEEK_BASE_URL)
      : readEnvValue(env, "OPENAI_BASE_URL");

  if (!apiKey || !modelId) {
    const requiredKey = providerId === "deepseek" ? "DEEPSEEK_API_KEY" : "OPENAI_API_KEY";
    return {
      status: "not_configured",
      error: {
        code: "agent_not_configured",
        message: `Playground Agent runtime is not configured. Set ${requiredKey} and PLAYGROUND_AGENT_MODEL in the dev server environment.`,
      },
    };
  }

  const provider = createOpenAI({
    apiKey,
    name: providerId,
    ...(baseURL ? { baseURL } : {}),
    ...(providerId === "deepseek"
      ? { fetch: createDeepSeekFetch(fetch, { debug: readDeepSeekDebugEnabled(env) }) }
      : {}),
  });

  return {
    status: "configured",
    model: provider.chat(modelId),
    modelId,
    capabilities: createCapabilities(providerId, modelId),
  };
}
