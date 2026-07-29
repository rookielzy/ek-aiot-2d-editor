import { z } from "zod";

import { planningMessages } from "../prompts/planning.js";
import { requirementMessages } from "../prompts/requirements.js";
import type {
  DeepSeekTransport,
  DeepSeekTransportRequest,
  DeepSeekTransportResponse,
  PlanningInput,
  PlanningModelPort,
  ProviderCapabilities,
  RequirementInput,
  RequirementResult,
} from "./types.js";

const intentSchema = z.object({
  summary: z.string().trim().min(1).max(1_000),
  requestedOperations: z.array(z.string().min(1)),
  targetNodeIds: z.array(z.string().min(1)),
});

const requirementSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("ready"), intent: intentSchema }),
  z.object({
    status: z.literal("clarification"),
    intent: intentSchema,
    question: z.object({ id: z.string().min(1), prompt: z.string().min(1) }),
  }),
]);

export class DeepSeekTransportFailure extends Error {
  readonly status: number | undefined;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "DeepSeekTransportFailure";
    this.status = status;
  }
}

function isRetryable(error: unknown): boolean {
  if (!(error instanceof DeepSeekTransportFailure)) return false;
  return error.status === undefined || error.status === 429 || error.status >= 500;
}

function parseJson(content: string): unknown {
  try {
    return JSON.parse(content) as unknown;
  } catch {
    return { providerOutputError: { code: "MALFORMED_JSON" } };
  }
}

async function invokeWithRetries(
  transport: DeepSeekTransport,
  request: DeepSeekTransportRequest,
): Promise<DeepSeekTransportResponse> {
  let attempt = 0;
  while (true) {
    if (request.signal.aborted) throw new DOMException("The operation was aborted", "AbortError");
    try {
      return await transport.invoke(request);
    } catch (error) {
      if (request.signal.aborted) throw new DOMException("The operation was aborted", "AbortError");
      if (!isRetryable(error) || attempt >= 2) throw error;
      attempt += 1;
    }
  }
}

function request(input: Omit<DeepSeekTransportRequest, "model">): DeepSeekTransportRequest {
  return { ...input, model: "deepseek-v4-pro" };
}

export function createDeepSeekPlanningModel(options: {
  readonly transport: DeepSeekTransport;
  readonly capabilities?: ProviderCapabilities;
}): PlanningModelPort {
  let capabilities = options.capabilities ?? {
    toolCalls: false,
    jsonOutput: true,
    strictToolCalls: false,
  };

  return {
    providerId: "deepseek",
    modelId: "deepseek-v4-pro",
    async probeCapabilities(signal) {
      let toolCalls = false;
      let jsonOutput = false;
      let strictToolCalls = false;
      for (const strictToolCall of [true, false] as const) {
        try {
          const response = await invokeWithRetries(
            options.transport,
            request({
              purpose: "probe-tool",
              thinking: "enabled",
              outputMode: "plan-tool",
              strictToolCall,
              messages: [
                { role: "system", content: "Call the supplied plan tool exactly once." },
                { role: "user", content: "Return a minimal JSON probe object." },
              ],
              signal,
            }),
          );
          toolCalls =
            response.toolCalls.length === 1 &&
            response.toolCalls[0]?.name === "propose_canvas_change_plan";
          strictToolCalls = toolCalls && strictToolCall;
          if (toolCalls) break;
        } catch (error) {
          if (signal.aborted) throw error;
        }
      }
      try {
        const response = await invokeWithRetries(
          options.transport,
          request({
            purpose: "probe-json",
            thinking: "disabled",
            outputMode: "json",
            strictToolCall: false,
            messages: [
              { role: "system", content: "Return JSON only." },
              { role: "user", content: '{"probe":true}' },
            ],
            signal,
          }),
        );
        const parsed = parseJson(response.content);
        jsonOutput =
          typeof parsed === "object" && parsed !== null && !("providerOutputError" in parsed);
      } catch (error) {
        if (signal.aborted) throw error;
        jsonOutput = false;
      }
      capabilities = { toolCalls, jsonOutput, strictToolCalls };
      return capabilities;
    },
    async analyzeRequirements(
      input: RequirementInput,
      signal: AbortSignal,
    ): Promise<RequirementResult> {
      const response = await invokeWithRetries(
        options.transport,
        request({
          purpose: "requirements",
          thinking: "disabled",
          outputMode: "json",
          strictToolCall: false,
          messages: requirementMessages(input),
          signal,
        }),
      );
      return requirementSchema.parse(parseJson(response.content));
    },
    async proposePlan(input: PlanningInput, signal: AbortSignal): Promise<unknown> {
      if (!capabilities.toolCalls && !capabilities.jsonOutput) {
        throw new Error("DeepSeek supports neither plan tool calls nor JSON output");
      }
      const outputMode = capabilities.toolCalls ? "plan-tool" : "json";
      const response = await invokeWithRetries(
        options.transport,
        request({
          purpose: input.repairAttempt > 0 ? "repair" : "plan",
          thinking: "enabled",
          outputMode,
          strictToolCall: capabilities.strictToolCalls,
          messages: planningMessages(input),
          signal,
        }),
      );
      if (outputMode === "json") return parseJson(response.content);
      if (response.toolCalls.length !== 1) {
        return { providerOutputError: { code: "EXPECTED_SINGLE_PLAN_TOOL_CALL" } };
      }
      const call = response.toolCalls[0];
      return call?.name === "propose_canvas_change_plan"
        ? call.arguments
        : { providerOutputError: { code: "UNKNOWN_PLAN_TOOL", name: call?.name ?? "" } };
    },
  };
}
