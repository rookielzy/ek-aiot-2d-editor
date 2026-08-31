import { describe, expect, it } from "vitest";

import { readAgentModelConfiguration } from "../model-config.js";

describe("Agent model server configuration", () => {
  it("uses the fake model unless DeepSeek is explicitly enabled", () => {
    expect(readAgentModelConfiguration({})).toEqual({
      provider: "fake",
      conversationSettings: { thinkingMode: "enabled", reasoningEffort: "high" },
    });
  });

  it("ignores DeepSeek-only settings when the fake model is selected", () => {
    expect(
      readAgentModelConfiguration({
        AGENT_MODEL_PROVIDER: "fake",
        DEEPSEEK_REASONING_EFFORT: "medium",
      }),
    ).toEqual({
      provider: "fake",
      conversationSettings: { thinkingMode: "enabled", reasoningEffort: "high" },
    });
  });

  it.each(["low", "high", "max"] as const)(
    "reads DeepSeek's %s default effort only from the server environment",
    (reasoningEffort) => {
      expect(
        readAgentModelConfiguration({
          AGENT_MODEL_PROVIDER: "deepseek",
          DEEPSEEK_API_KEY: " server-secret ",
          DEEPSEEK_BASE_URL: " https://models.example.test/ ",
          DEEPSEEK_MODEL: "deepseek-v4-pro",
          DEEPSEEK_REASONING_EFFORT: reasoningEffort,
          DEEPSEEK_REQUEST_TIMEOUT_MS: "45000",
        }),
      ).toEqual({
        provider: "deepseek",
        conversationSettings: { thinkingMode: "enabled", reasoningEffort },
        apiKey: "server-secret",
        baseUrl: "https://models.example.test/",
        model: "deepseek-v4-pro",
        requestTimeoutMs: 45_000,
      });
    },
  );

  it.each([
    [{ AGENT_MODEL_PROVIDER: "deepseek" }, "DEEPSEEK_API_KEY is required"],
    [
      {
        AGENT_MODEL_PROVIDER: "deepseek",
        DEEPSEEK_API_KEY: "secret",
        DEEPSEEK_REASONING_EFFORT: "medium",
      },
      "DEEPSEEK_REASONING_EFFORT must be low, high, or max",
    ],
    [
      {
        AGENT_MODEL_PROVIDER: "deepseek",
        DEEPSEEK_API_KEY: "secret",
        DEEPSEEK_REASONING_EFFORT: "xhigh",
      },
      "DEEPSEEK_REASONING_EFFORT must be low, high, or max",
    ],
    [
      {
        AGENT_MODEL_PROVIDER: "deepseek",
        DEEPSEEK_API_KEY: "secret",
        DEEPSEEK_REQUEST_TIMEOUT_MS: "0",
      },
      "DEEPSEEK_REQUEST_TIMEOUT_MS must be a positive integer",
    ],
  ] as const)("rejects invalid server model configuration", (environment, message) => {
    expect(() => readAgentModelConfiguration(environment)).toThrow(message);
  });
});
