import { performance } from "node:perf_hooks";

import type { OperationalLogger } from "./operational-logger.js";
import type { AgentModel, AgentModelUsage } from "./turn-worker.js";

function usageFields(usage: AgentModelUsage | undefined): Partial<{
  promptTokens: number;
  completionTokens: number;
  reasoningTokens: number;
  cachedPromptTokens: number;
}> {
  if (!usage) return {};
  return {
    promptTokens: usage.promptTokens,
    completionTokens: usage.completionTokens,
    ...(usage.reasoningTokens === undefined ? {} : { reasoningTokens: usage.reasoningTokens }),
    ...(usage.cachedPromptTokens === undefined
      ? {}
      : { cachedPromptTokens: usage.cachedPromptTokens }),
  };
}

export function withOperationalModelLogging(
  model: AgentModel,
  logger: OperationalLogger,
  now: () => number = () => performance.now(),
): AgentModel {
  return {
    async generate(input, stream) {
      const startedAt = now();
      try {
        const result = await model.generate(input, stream);
        logger.info({
          event: "model.request.completed",
          correlationId: input.turnId,
          turnId: input.turnId,
          attemptId: input.attemptId,
          outcome: result.status,
          durationMs: Math.max(0, Math.round(now() - startedAt)),
          ...usageFields("usage" in result ? result.usage : undefined),
        });
        return result;
      } catch (error) {
        logger.error({
          event: "model.request.completed",
          correlationId: input.turnId,
          turnId: input.turnId,
          attemptId: input.attemptId,
          outcome: "error",
          durationMs: Math.max(0, Math.round(now() - startedAt)),
        });
        throw error;
      }
    },
  };
}
