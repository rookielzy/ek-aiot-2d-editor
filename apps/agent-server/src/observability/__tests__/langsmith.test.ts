import { describe, expect, it, vi } from "vitest";

import { createLangSmithTraceSink } from "../langsmith.js";

const record = {
  name: "planning.turn" as const,
  planningSessionId: "session-1",
  turnId: "turn-1",
  providerId: "deepseek",
  modelId: "deepseek-v4-pro",
  outcome: "ready" as const,
  eventCount: 4,
  durationMs: 12,
};

describe("LangSmith trace sink", () => {
  it("omits planning payloads by default", async () => {
    const createRun = vi.fn(async () => undefined);
    const sink = createLangSmithTraceSink({
      projectName: "test",
      includePayloads: false,
      client: { createRun },
    });

    await sink.record(record, { userMessage: "secret", projection: { secret: true } });

    expect(createRun).toHaveBeenCalledWith(expect.objectContaining({ inputs: {}, outputs: {} }));
  });

  it("includes payloads only when development tracing opts in", async () => {
    const createRun = vi.fn(async () => undefined);
    const sink = createLangSmithTraceSink({
      projectName: "test",
      includePayloads: true,
      client: { createRun },
    });
    const payload = { userMessage: "development input" };

    await sink.record(record, payload);

    expect(createRun).toHaveBeenCalledWith(
      expect.objectContaining({
        inputs: { payload },
        outputs: { payload, outcome: "ready" },
      }),
    );
  });
});
