import { describe, expect, it } from "vitest";

import { readAgentModelConfiguration } from "../model-config.js";

describe("Agent model server configuration", () => {
  it("uses the fake model unless DeepSeek is explicitly enabled", () => {
    expect(readAgentModelConfiguration({})).toEqual({ provider: "fake" });
  });

  it("reads the DeepSeek credential and thinking configuration only from server environment", () => {
    expect(
      readAgentModelConfiguration({
        AGENT_MODEL_PROVIDER: "deepseek",
        DEEPSEEK_API_KEY: " server-secret ",
        DEEPSEEK_BASE_URL: " https://models.example.test/ ",
        DEEPSEEK_MODEL: "deepseek-v4-pro",
        DEEPSEEK_REASONING_EFFORT: "max",
        DEEPSEEK_REQUEST_TIMEOUT_MS: "45000",
      }),
    ).toEqual({
      provider: "deepseek",
      apiKey: "server-secret",
      baseUrl: "https://models.example.test/",
      model: "deepseek-v4-pro",
      thinking: "enabled",
      reasoningEffort: "max",
      requestTimeoutMs: 45_000,
    });
  });

  it.each([
    [{ AGENT_MODEL_PROVIDER: "deepseek" }, "DEEPSEEK_API_KEY is required"],
    [
      {
        AGENT_MODEL_PROVIDER: "deepseek",
        DEEPSEEK_API_KEY: "secret",
        DEEPSEEK_REASONING_EFFORT: "low",
      },
      "DEEPSEEK_REASONING_EFFORT must be high or max",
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
