import { tool } from "@langchain/core/tools";
import { ChatOpenAI } from "@langchain/openai";
import { z } from "zod";

import { DeepSeekTransportFailure } from "./deepseek.js";
import type {
  DeepSeekTransport,
  DeepSeekTransportRequest,
  DeepSeekTransportToolCall,
} from "./types.js";

const planTool = tool(async () => "Plan received", {
  name: "propose_canvas_change_plan",
  description: "Return exactly one declarative CanvasChangePlan object.",
  schema: z.record(z.string(), z.unknown()),
});

function messageContent(value: unknown): string {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return "";
  return value
    .map((part) =>
      typeof part === "object" && part !== null && "text" in part && typeof part.text === "string"
        ? part.text
        : "",
    )
    .join("");
}

function transportFailure(error: unknown): DeepSeekTransportFailure {
  if (error instanceof DeepSeekTransportFailure) return error;
  const status =
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    typeof error.status === "number"
      ? error.status
      : undefined;
  return new DeepSeekTransportFailure(
    error instanceof Error ? error.message : "DeepSeek request failed",
    status,
  );
}

export function createLangChainDeepSeekTransport(options: {
  readonly apiKey: string;
  readonly baseUrl?: string;
}): DeepSeekTransport {
  const models = new Map<DeepSeekTransportRequest["thinking"], ChatOpenAI>();
  const modelFor = (thinking: DeepSeekTransportRequest["thinking"]): ChatOpenAI => {
    const existing = models.get(thinking);
    if (existing) return existing;
    const model = new ChatOpenAI({
      apiKey: options.apiKey,
      model: "deepseek-v4-pro",
      maxRetries: 0,
      streamUsage: false,
      configuration: { baseURL: options.baseUrl ?? "https://api.deepseek.com" },
      modelKwargs: {
        thinking: { type: thinking },
        ...(thinking === "enabled" ? { reasoning_effort: "high" } : {}),
      },
    });
    models.set(thinking, model);
    return model;
  };

  return {
    async invoke(request) {
      try {
        const model = modelFor(request.thinking);
        const messages = [...request.messages];
        const response =
          request.outputMode === "plan-tool"
            ? await model
                .bindTools([planTool], {
                  tool_choice: "propose_canvas_change_plan",
                  strict: request.strictToolCall,
                })
                .invoke(messages, { signal: request.signal })
            : await model.invoke(messages, {
                signal: request.signal,
                response_format: { type: "json_object" },
              });
        const toolCalls: DeepSeekTransportToolCall[] = (response.tool_calls ?? []).map((call) => ({
          name: call.name,
          arguments: call.args,
        }));
        return { content: messageContent(response.content), toolCalls };
      } catch (error) {
        throw transportFailure(error);
      }
    },
  };
}
