import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";

export type ModelProviderConfigResult =
  | { status: "configured"; model: LanguageModel; modelId: string }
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

function readEnvValue(env: NodeJS.ProcessEnv, key: string): string | undefined {
  const value = env[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

export function resolvePlaygroundAgentModel(
  options: ResolvePlaygroundAgentModelOptions = {},
): ModelProviderConfigResult {
  const env = options.env ?? process.env;
  const apiKey = readEnvValue(env, "OPENAI_API_KEY");
  const modelId = readEnvValue(env, "PLAYGROUND_AGENT_MODEL");
  const baseURL = readEnvValue(env, "OPENAI_BASE_URL");

  if (!apiKey || !modelId) {
    return {
      status: "not_configured",
      error: {
        code: "agent_not_configured",
        message:
          "Playground Agent runtime is not configured. Set OPENAI_API_KEY and PLAYGROUND_AGENT_MODEL in the dev server environment.",
      },
    };
  }

  const provider = createOpenAI({
    apiKey,
    ...(baseURL ? { baseURL } : {}),
  });

  return { status: "configured", model: provider.chat(modelId), modelId };
}
