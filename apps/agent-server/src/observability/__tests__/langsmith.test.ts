import { describe, expect, it, vi } from "vitest";

import { createLangSmithTraceSink } from "../langsmith.js";

const record = {
  name: "planning.turn" as const,
  diagnosticId: "diagnostic-1",
  planningSessionId: "session-1",
  turnId: "turn-1",
  providerId: "deepseek",
  modelId: "deepseek-v4-pro",
  outcome: "ready" as const,
  eventCount: 4,
  durationMs: 12,
};

const attemptRecord = {
  name: "planning.attempt" as const,
  diagnosticId: "diagnostic-1",
  planningSessionId: "session-1",
  turnId: "turn-1",
  providerId: "deepseek",
  modelId: "deepseek-v4-pro",
  attempt: 1,
  purpose: "repair" as const,
  outcome: "invalid" as const,
  issueCount: 1,
  issueCodes: ["PLAN_INVALID"],
  issuePaths: ["$.operations"],
  durationMs: 8,
};

const attemptPayload = {
  candidatePlan: { planId: "candidate-2" },
  previousPlan: { planId: "candidate-1" },
  inputFeedback: {
    issues: [{ code: "PLAN_INVALID" as const, path: "$", message: "repair this" }],
    requiresClarification: false,
  },
  validationFeedback: {
    issues: [{ code: "PLAN_INVALID" as const, path: "$.operations", message: "still invalid" }],
    requiresClarification: false,
  },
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

  it("records safe attempt metadata while omitting candidate payloads by default", async () => {
    const createRun = vi.fn(async () => undefined);
    const sink = createLangSmithTraceSink({
      projectName: "test",
      includePayloads: false,
      client: { createRun },
    });

    await sink.record(attemptRecord, attemptPayload);

    expect(createRun).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "planning.attempt",
        inputs: {},
        outputs: {},
        extra: {
          metadata: expect.objectContaining({
            diagnosticId: "diagnostic-1",
            attempt: 1,
            purpose: "repair",
            outcome: "invalid",
            issueCodes: ["PLAN_INVALID"],
            issuePaths: ["$.operations"],
          }),
        },
      }),
    );
  });

  it("separates attempt inputs and outputs when full payload tracing is enabled", async () => {
    const createRun = vi.fn(async () => undefined);
    const sink = createLangSmithTraceSink({
      projectName: "test",
      includePayloads: true,
      client: { createRun },
    });

    await sink.record(attemptRecord, attemptPayload);

    expect(createRun).toHaveBeenCalledWith(
      expect.objectContaining({
        inputs: {
          previousPlan: attemptPayload.previousPlan,
          inputFeedback: attemptPayload.inputFeedback,
        },
        outputs: {
          candidatePlan: attemptPayload.candidatePlan,
          validationFeedback: attemptPayload.validationFeedback,
          outcome: "invalid",
        },
      }),
    );
  });
});
