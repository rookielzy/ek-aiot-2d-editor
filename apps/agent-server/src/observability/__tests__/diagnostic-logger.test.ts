import { describe, expect, it, vi } from "vitest";

import { createPlanningDiagnosticLogger } from "../diagnostic-logger.js";

const record = {
  name: "planning.attempt" as const,
  diagnosticId: "diagnostic-1",
  planningSessionId: "session-1",
  turnId: "turn-1",
  providerId: "deepseek",
  modelId: "deepseek-v4-pro",
  attempt: 0,
  purpose: "plan" as const,
  outcome: "invalid" as const,
  issueCount: 1,
  issueCodes: ["PLAN_INVALID"],
  issuePaths: ["$.operations"],
  durationMs: 12,
};

const payload = {
  candidatePlan: { secret: "candidate" },
  previousPlan: null,
  inputFeedback: null,
  validationFeedback: {
    issues: [{ code: "PLAN_INVALID", path: "$.operations", message: "secret feedback" }],
    requiresClarification: false,
  },
};

describe("planning diagnostic logger", () => {
  it("emits one redacted JSON line by default", () => {
    const write = vi.fn();
    const logger = createPlanningDiagnosticLogger({ includePayloads: false, write });

    logger.record(record, payload);

    expect(write).toHaveBeenCalledOnce();
    const line = String(write.mock.calls[0]?.[0]);
    expect(line.startsWith("[canvas-agent:attempt] ")).toBe(true);
    expect(JSON.parse(line.slice("[canvas-agent:attempt] ".length))).toEqual(record);
    expect(line).not.toContain("candidate");
    expect(line).not.toContain("secret feedback");
  });

  it("includes structured payloads only when explicitly enabled", () => {
    const write = vi.fn();
    const logger = createPlanningDiagnosticLogger({ includePayloads: true, write });

    logger.record(record, payload);

    const line = String(write.mock.calls[0]?.[0]);
    expect(JSON.parse(line.slice("[canvas-agent:attempt] ".length))).toEqual({
      ...record,
      payload,
    });
  });

  it("does not throw when serialization or the output sink fails", () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    const logger = createPlanningDiagnosticLogger({
      includePayloads: true,
      write: () => {
        throw new Error("output unavailable");
      },
    });

    expect(() => logger.record(record, { ...payload, candidatePlan: circular })).not.toThrow();
  });
});
