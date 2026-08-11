import { describe, expect, it } from "vitest";

import { AgentModelError, modelRetryDelay } from "../model-error.js";

describe("model retry policy", () => {
  it("uses bounded exponential backoff only for retryable model failures", () => {
    const temporary = new AgentModelError(
      "model_service_unavailable",
      "The model service is temporarily unavailable.",
      true,
    );
    const invalid = new AgentModelError(
      "model_invalid_parameters",
      "The model request parameters were rejected.",
      false,
    );

    expect(modelRetryDelay(temporary, 1, { baseDelayMs: 250, maxDelayMs: 600 })).toBe(250);
    expect(modelRetryDelay(temporary, 2, { baseDelayMs: 250, maxDelayMs: 600 })).toBe(500);
    expect(modelRetryDelay(temporary, 3, { baseDelayMs: 250, maxDelayMs: 600 })).toBe(600);
    expect(modelRetryDelay(invalid, 1, { baseDelayMs: 250, maxDelayMs: 600 })).toBeNull();
  });
});
