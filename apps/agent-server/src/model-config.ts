import { createDeepSeekModel } from "./deepseek-model.js";
import type { AgentModel } from "./turn-worker.js";
import { createFakeAgentModel } from "./turn-worker.js";
import type { AgentConversationSettings } from "@ek-aiot/agent-protocol";

type ServerEnvironment = Readonly<Record<string, string | undefined>>;

export type AgentModelConfiguration = { conversationSettings: AgentConversationSettings } & (
  | { provider: "fake" }
  | {
      provider: "deepseek";
      apiKey: string;
      baseUrl: string;
      model: string;
      requestTimeoutMs: number;
    }
);

export function readAgentModelConfiguration(
  environment: ServerEnvironment,
): AgentModelConfiguration {
  const provider = environment.AGENT_MODEL_PROVIDER?.trim() || "fake";
  if (provider === "fake") {
    return {
      provider: "fake",
      conversationSettings: { thinkingMode: "enabled", reasoningEffort: "high" },
    };
  }
  if (provider !== "deepseek") {
    throw new Error("AGENT_MODEL_PROVIDER must be fake or deepseek.");
  }
  const reasoningEffort = environment.DEEPSEEK_REASONING_EFFORT?.trim() || "high";
  if (reasoningEffort !== "low" && reasoningEffort !== "high" && reasoningEffort !== "max") {
    throw new Error("DEEPSEEK_REASONING_EFFORT must be low, high, or max.");
  }
  const conversationSettings: AgentConversationSettings = {
    thinkingMode: "enabled",
    reasoningEffort,
  };
  const apiKey = environment.DEEPSEEK_API_KEY?.trim();
  if (!apiKey) throw new Error("DEEPSEEK_API_KEY is required when DeepSeek is enabled.");
  const requestTimeoutMs = Number(environment.DEEPSEEK_REQUEST_TIMEOUT_MS ?? "120000");
  if (!Number.isInteger(requestTimeoutMs) || requestTimeoutMs < 1) {
    throw new Error("DEEPSEEK_REQUEST_TIMEOUT_MS must be a positive integer.");
  }
  return {
    provider: "deepseek",
    conversationSettings,
    apiKey,
    baseUrl: environment.DEEPSEEK_BASE_URL?.trim() || "https://api.deepseek.com",
    model: environment.DEEPSEEK_MODEL?.trim() || "deepseek-v4-pro",
    requestTimeoutMs,
  };
}

export function createAgentModelFromConfiguration(
  configuration: AgentModelConfiguration,
  dependencies: { fetch?: typeof globalThis.fetch } = {},
): AgentModel {
  if (configuration.provider === "deepseek") {
    return createDeepSeekModel({
      apiKey: configuration.apiKey,
      baseUrl: configuration.baseUrl,
      model: configuration.model,
      requestTimeoutMs: configuration.requestTimeoutMs,
      ...(dependencies.fetch ? { fetch: dependencies.fetch } : {}),
    });
  }
  return createFakeAgentModel(async ({ userMessage, thinkingSettings }, stream) => {
    const reasoning = "Process the persisted user message and produce a development reply.";
    const reply = `Received: ${userMessage}`;
    if (thinkingSettings.thinkingMode === "enabled") {
      await stream.emit({ kind: "reasoning", text: reasoning });
    }
    await stream.emit({ kind: "assistant", text: reply });
    return {
      status: "completed",
      ...(thinkingSettings.thinkingMode === "enabled" ? { reasoning } : {}),
      reply,
    };
  });
}

export function createAgentModelFromEnvironment(
  environment: ServerEnvironment,
  dependencies: { fetch?: typeof globalThis.fetch } = {},
): AgentModel {
  const configuration = readAgentModelConfiguration(environment);
  return createAgentModelFromConfiguration(configuration, dependencies);
}
