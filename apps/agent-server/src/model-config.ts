import { createDeepSeekModel } from "./deepseek-model.js";
import type { AgentModel } from "./turn-worker.js";
import { createFakeAgentModel } from "./turn-worker.js";

type ServerEnvironment = Readonly<Record<string, string | undefined>>;

export type AgentModelConfiguration =
  | { provider: "fake" }
  | {
      provider: "deepseek";
      apiKey: string;
      baseUrl: string;
      model: string;
      thinking: "enabled";
      reasoningEffort: "high" | "max";
      requestTimeoutMs: number;
    };

export function readAgentModelConfiguration(
  environment: ServerEnvironment,
): AgentModelConfiguration {
  const provider = environment.AGENT_MODEL_PROVIDER?.trim() || "fake";
  if (provider === "fake") return { provider: "fake" };
  if (provider !== "deepseek") {
    throw new Error("AGENT_MODEL_PROVIDER must be fake or deepseek.");
  }
  const apiKey = environment.DEEPSEEK_API_KEY?.trim();
  if (!apiKey) throw new Error("DEEPSEEK_API_KEY is required when DeepSeek is enabled.");
  const reasoningEffort = environment.DEEPSEEK_REASONING_EFFORT?.trim() || "high";
  if (reasoningEffort !== "high" && reasoningEffort !== "max") {
    throw new Error("DEEPSEEK_REASONING_EFFORT must be high or max.");
  }
  const requestTimeoutMs = Number(environment.DEEPSEEK_REQUEST_TIMEOUT_MS ?? "120000");
  if (!Number.isInteger(requestTimeoutMs) || requestTimeoutMs < 1) {
    throw new Error("DEEPSEEK_REQUEST_TIMEOUT_MS must be a positive integer.");
  }
  return {
    provider: "deepseek",
    apiKey,
    baseUrl: environment.DEEPSEEK_BASE_URL?.trim() || "https://api.deepseek.com",
    model: environment.DEEPSEEK_MODEL?.trim() || "deepseek-v4-pro",
    thinking: "enabled",
    reasoningEffort,
    requestTimeoutMs,
  };
}

export function createAgentModelFromEnvironment(
  environment: ServerEnvironment,
  dependencies: { fetch?: typeof globalThis.fetch } = {},
): AgentModel {
  const configuration = readAgentModelConfiguration(environment);
  if (configuration.provider === "deepseek") {
    return createDeepSeekModel({
      apiKey: configuration.apiKey,
      baseUrl: configuration.baseUrl,
      model: configuration.model,
      reasoningEffort: configuration.reasoningEffort,
      requestTimeoutMs: configuration.requestTimeoutMs,
      ...(dependencies.fetch ? { fetch: dependencies.fetch } : {}),
    });
  }
  return createFakeAgentModel(async ({ userMessage }, stream) => {
    const reasoning = "Process the persisted user message and produce a development reply.";
    const reply = `Received: ${userMessage}`;
    await stream.emit({ kind: "reasoning", text: reasoning });
    await stream.emit({ kind: "assistant", text: reply });
    return { status: "completed", reasoning, reply };
  });
}
