import { describe, expect, it, vi } from "vitest";

import { buildPlaygroundAgentRequest } from "../client/buildPlaygroundAgentRequest";
import { handlePlaygroundAgentEndpoint } from "../server/agentEndpoint";
import { resolvePlaygroundAgentModel } from "../server/modelProvider";
import type { PlaygroundAgentResponse } from "../types";
import { testAgentInput } from "./fixtures";

describe("model provider configuration", () => {
  it("returns a configured model from server-side env", () => {
    const result = resolvePlaygroundAgentModel({
      env: {
        OPENAI_API_KEY: "sk-test-secret",
        PLAYGROUND_AGENT_MODEL: "gpt-test",
      },
    });

    expect(result.status).toBe("configured");
    expect(result.status === "configured" && result.modelId).toBe("gpt-test");
  });

  it("normalizes missing config without exposing env values", () => {
    const result = resolvePlaygroundAgentModel({
      env: {
        OPENAI_API_KEY: "sk-test-secret",
      },
    });

    expect(result).toEqual({
      status: "not_configured",
      error: {
        code: "agent_not_configured",
        message:
          "Playground Agent runtime is not configured. Set OPENAI_API_KEY and PLAYGROUND_AGENT_MODEL in the dev server environment.",
      },
    });
    expect(JSON.stringify(result)).not.toContain("sk-test-secret");
  });
});

describe("handlePlaygroundAgentEndpoint", () => {
  it("routes POST /api/agent requests to the injected runner", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查画布",
      requestId: "request-endpoint",
      ...testAgentInput,
    });
    const runAgent = vi.fn(async () => ({
      ok: true as const,
      kind: "audit" as const,
      answer: "ok",
      auditRecordId: "audit-1",
      issues: [],
      toolCalls: [],
    }));

    const result = await handlePlaygroundAgentEndpoint({
      method: "POST",
      bodyText: JSON.stringify(request),
      runAgent,
    });

    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ ok: true, auditRecordId: "audit-1" });
    expect(runAgent).toHaveBeenCalledTimes(1);
  });

  it("rejects GET without calling the runner", async () => {
    const runAgent = vi.fn();

    const result = await handlePlaygroundAgentEndpoint({
      method: "GET",
      bodyText: "",
      runAgent,
    });

    expect(result.status).toBe(405);
    expect(result.body).toEqual({
      ok: false,
      error: { code: "method_not_allowed", message: "Use POST for /api/agent." },
    });
    expect(runAgent).not.toHaveBeenCalled();
  });

  it("rejects invalid JSON before model execution", async () => {
    const runAgent = vi.fn();

    const result = await handlePlaygroundAgentEndpoint({
      method: "POST",
      bodyText: "{bad json",
      runAgent,
    });

    expect(result.status).toBe(400);
    expect(result.body).toEqual({
      ok: false,
      error: { code: "invalid_request", message: "Invalid JSON body." },
    });
    expect(runAgent).not.toHaveBeenCalled();
  });

  it("maps missing provider config to agent_not_configured", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查配置",
      requestId: "request-not-configured",
      ...testAgentInput,
    });

    const result = await handlePlaygroundAgentEndpoint({
      method: "POST",
      bodyText: JSON.stringify(request),
      runOptions: {
        resolveModel: () => ({
          status: "not_configured",
          error: { code: "agent_not_configured", message: "missing config" },
        }),
      },
    });

    expect(result.status).toBe(503);
    expect(result.body).toEqual({
      ok: false,
      error: { code: "agent_not_configured", message: "missing config" },
      auditRecordId: expect.stringMatching(/^audit-/),
    });
  });

  it("redacts token-like fields from endpoint responses", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查错误",
      requestId: "request-redact",
      ...testAgentInput,
    });

    const result = await handlePlaygroundAgentEndpoint({
      method: "POST",
      bodyText: JSON.stringify(request),
      runAgent: async () =>
        ({
          ok: false,
          error: {
            code: "model_error",
            message: "safe",
          },
          auditRecordId: "audit-1",
          token: "demo-token",
        }) as unknown as PlaygroundAgentResponse,
    });

    expect(JSON.stringify(result.body)).not.toContain("demo-token");
  });
});
