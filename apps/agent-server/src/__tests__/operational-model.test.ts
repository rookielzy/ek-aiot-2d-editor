import { describe, expect, it } from "vitest";

import type { OperationalLogEvent, OperationalLogger } from "../operational-logger.js";
import { withOperationalModelLogging } from "../operational-model.js";
import { createFakeAgentModel, type AgentModelInput } from "../turn-worker.js";

describe("Agent model operational logging", () => {
  it("logs provider latency and usage without model content", async () => {
    const events: OperationalLogEvent[] = [];
    const times = [100, 137];
    const model = withOperationalModelLogging(
      createFakeAgentModel(async () => ({
        status: "completed",
        reasoning: "raw reasoning secret",
        reply: "assistant reply secret",
        usage: {
          promptTokens: 10,
          completionTokens: 7,
          totalTokens: 17,
          reasoningTokens: 4,
          cachedPromptTokens: 3,
        },
      })),
      collectingLogger(events),
      () => times.shift()!,
    );

    await model.generate(secretInput(), { emit: async () => undefined });

    expect(events).toEqual([
      {
        event: "model.request.completed",
        correlationId: "turn-1",
        turnId: "turn-1",
        attemptId: "attempt-1",
        outcome: "completed",
        durationMs: 37,
        promptTokens: 10,
        completionTokens: 7,
        reasoningTokens: 4,
        cachedPromptTokens: 3,
      },
    ]);
    expect(JSON.stringify(events)).not.toMatch(/prompt secret|reasoning secret|reply secret/);
  });

  it("logs failed provider calls without exposing error messages", async () => {
    const events: OperationalLogEvent[] = [];
    const model = withOperationalModelLogging(
      createFakeAgentModel(async () => {
        throw new Error("api_key=secret full prompt secret");
      }),
      collectingLogger(events),
      () => 100,
    );

    await expect(model.generate(secretInput(), { emit: async () => undefined })).rejects.toThrow();

    expect(events).toEqual([
      {
        event: "model.request.completed",
        correlationId: "turn-1",
        turnId: "turn-1",
        attemptId: "attempt-1",
        outcome: "error",
        durationMs: 0,
      },
    ]);
    expect(JSON.stringify(events)).not.toContain("secret");
  });
});

function secretInput(): AgentModelInput {
  return {
    attemptId: "attempt-1",
    turnId: "turn-1",
    userMessage: "full prompt secret",
  } as AgentModelInput;
}

function collectingLogger(events: OperationalLogEvent[]): OperationalLogger {
  return {
    info: (event) => events.push(event),
    error: (event) => events.push(event),
  };
}
