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

const DEFAULT_DEEPSEEK_BASE_URL = "https://api.deepseek.com";
function readEnvValue(env: NodeJS.ProcessEnv, key: string): string | undefined {
  const value = env[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function readProviderId(env: NodeJS.ProcessEnv): PlaygroundAgentProviderId | undefined {
  const provider = readEnvValue(env, "PLAYGROUND_AGENT_PROVIDER") ?? "openai";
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

async function readRequestBody(init: RequestInit | undefined): Promise<unknown> {
  const body = init?.body;
  if (typeof body !== "string") return undefined;

  try {
    return JSON.parse(body) as unknown;
  } catch {
    return undefined;
  }
}

function createSseDataLine(value: unknown): string {
  return `data: ${JSON.stringify(value)}\n\n`;
}

function injectDeepSeekThinkingBody(body: unknown): unknown {
  if (!isRecord(body) || isRecord(body.thinking)) return body;

  return {
    ...body,
    thinking: {
      type: "enabled",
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

function createDeepSeekFetch(fetcher: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    const body = injectDeepSeekThinkingBody(await readRequestBody(init));
    const response = await fetcher(input, {
      ...init,
      ...(body ? { body: JSON.stringify(body) } : {}),
    });

    if (!response.body) return response;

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

export function resolvePlaygroundAgentModel(
  options: ResolvePlaygroundAgentModelOptions = {},
): ModelProviderConfigResult {
  const env = options.env ?? process.env;
  const providerId = readProviderId(env);
  const modelId = readEnvValue(env, "PLAYGROUND_AGENT_MODEL");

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
    ...(providerId === "deepseek" ? { fetch: createDeepSeekFetch() } : {}),
  });

  return {
    status: "configured",
    model: provider.chat(modelId),
    modelId,
    capabilities: createCapabilities(providerId, modelId),
  };
}
