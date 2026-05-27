import { describe, expect, it, vi } from "vitest";

import { buildPlaygroundAgentRequest } from "../client/buildPlaygroundAgentRequest";
import {
  handlePlaygroundAgentEndpoint,
  handlePlaygroundAgentStreamEndpoint,
} from "../server/agentEndpoint";
import type { PlaygroundAgentStreamEvent } from "../types";
import { resolvePlaygroundAgentModel } from "../server/modelProvider";
import { createPlaygroundAgentRunOptions } from "../server/runOptions";
import type { PlaygroundAgentResponse } from "../types";
import { createChangedTestDocument, testAgentInput } from "./fixtures";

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
    expect(result.status === "configured" && result.capabilities).toEqual({
      provider: "openai",
      modelId: "gpt-test",
      supportsTools: true,
      supportsReasoningStream: false,
      reasoningMode: "none",
    });
    expect(result.status === "configured" && (result.model as { provider?: string }).provider).toBe(
      "openai.chat",
    );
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

  it("returns a configured DeepSeek model profile without exposing the provider key", () => {
    const result = resolvePlaygroundAgentModel({
      env: {
        PLAYGROUND_AGENT_PROVIDER: "deepseek",
        DEEPSEEK_API_KEY: "deepseek-secret",
        PLAYGROUND_AGENT_MODEL: "deepseek-reasoner",
      },
    });

    expect(result.status).toBe("configured");
    expect(result.status === "configured" && result.modelId).toBe("deepseek-reasoner");
    expect(result.status === "configured" && result.capabilities).toEqual({
      provider: "deepseek",
      modelId: "deepseek-reasoner",
      supportsTools: false,
      supportsReasoningStream: true,
      reasoningMode: "deepseek",
    });
    expect(result.status === "configured" && (result.model as { provider?: string }).provider).toBe(
      "deepseek.chat",
    );
    expect(JSON.stringify(result)).not.toContain("deepseek-secret");
  });

  it("marks current DeepSeek thinking models as reasoning-capable with tool support", () => {
    for (const modelId of ["deepseek-v4-flash", "deepseek-v4-pro"]) {
      const result = resolvePlaygroundAgentModel({
        env: {
          PLAYGROUND_AGENT_PROVIDER: "deepseek",
          DEEPSEEK_API_KEY: "deepseek-secret",
          PLAYGROUND_AGENT_MODEL: modelId,
        },
      });

      expect(result.status).toBe("configured");
      expect(result.status === "configured" && result.capabilities).toEqual({
        provider: "deepseek",
        modelId,
        supportsTools: true,
        supportsReasoningStream: true,
        reasoningMode: "deepseek",
      });
    }
  });

  it("infers the DeepSeek provider from deepseek-prefixed model ids", () => {
    const result = resolvePlaygroundAgentModel({
      env: {
        DEEPSEEK_API_KEY: "deepseek-secret",
        PLAYGROUND_AGENT_MODEL: "deepseek-v4-pro",
      },
    });

    expect(result.status).toBe("configured");
    expect(result.status === "configured" && result.capabilities).toEqual({
      provider: "deepseek",
      modelId: "deepseek-v4-pro",
      supportsTools: true,
      supportsReasoningStream: true,
      reasoningMode: "deepseek",
    });
    expect(result.status === "configured" && (result.model as { provider?: string }).provider).toBe(
      "deepseek.chat",
    );
  });

  it("normalizes missing DeepSeek config without exposing env values", () => {
    const result = resolvePlaygroundAgentModel({
      env: {
        PLAYGROUND_AGENT_PROVIDER: "deepseek",
        DEEPSEEK_API_KEY: "deepseek-secret",
      },
    });

    expect(result).toEqual({
      status: "not_configured",
      error: {
        code: "agent_not_configured",
        message:
          "Playground Agent runtime is not configured. Set DEEPSEEK_API_KEY and PLAYGROUND_AGENT_MODEL in the dev server environment.",
      },
    });
    expect(JSON.stringify(result)).not.toContain("deepseek-secret");
  });

  it("rejects unknown provider profiles without exposing env values", () => {
    const result = resolvePlaygroundAgentModel({
      env: {
        PLAYGROUND_AGENT_PROVIDER: "custom",
        OPENAI_API_KEY: "sk-test-secret",
        DEEPSEEK_API_KEY: "deepseek-secret",
        PLAYGROUND_AGENT_MODEL: "gpt-test",
      },
    });

    expect(result).toEqual({
      status: "not_configured",
      error: {
        code: "agent_not_configured",
        message:
          "Playground Agent provider is not supported. Set PLAYGROUND_AGENT_PROVIDER to openai or deepseek.",
      },
    });
    expect(JSON.stringify(result)).not.toContain("sk-test-secret");
    expect(JSON.stringify(result)).not.toContain("deepseek-secret");
  });

  it("allows the dev server plugin to pass Vite-loaded server env", () => {
    const runOptions = createPlaygroundAgentRunOptions({
      OPENAI_API_KEY: "sk-test-secret",
      PLAYGROUND_AGENT_MODEL: "gpt-test",
    });

    const result = runOptions.resolveModel?.();

    expect(result?.status).toBe("configured");
    expect(result?.status === "configured" && result.modelId).toBe("gpt-test");
    expect(
      result?.status === "configured" && (result.model as { provider?: string }).provider,
    ).toBe("openai.chat");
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

  it("preserves applicable candidate document structure while redacting secret-like values", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "propose",
      prompt: "调整背景色",
      requestId: "request-candidate-redact",
      ...testAgentInput,
    });
    const candidateDocument = createChangedTestDocument();
    candidateDocument.runtimeDatasets[0].request.headers[0].value = "Bearer demo-token";

    const result = await handlePlaygroundAgentEndpoint({
      method: "POST",
      bodyText: JSON.stringify(request),
      runAgent: async () =>
        ({
          ok: true,
          kind: "propose",
          answer: "proposal",
          auditRecordId: "audit-1",
          issues: [],
          toolCalls: [],
          proposal: {
            id: "proposal-1",
            status: "pending",
            risk: "medium",
            baseDocumentHash: request.context.documentHash,
            candidateDocument,
            summary: {
              diff: { records: [], summary: { total: 0 } },
              requiresApproval: true,
              canApplyLive: false,
            },
          },
          token: "demo-token",
        }) as unknown as PlaygroundAgentResponse,
    });

    if (!result.body.ok || !result.body.proposal?.candidateDocument) {
      throw new Error("Expected candidate proposal response");
    }

    const candidate = result.body.proposal.candidateDocument;
    expect(candidate.runtimeDatasets[0].request.query[0].key).toBe("site");
    expect(candidate.runtimeDatasets[0].request.headers[0].key).toBe("Authorization");
    expect(candidate.runtimeDatasets[0].request.headers[0].value).toBe("Bearer [redacted]");
    expect(JSON.stringify(result.body)).not.toContain("demo-token");
  });
});

describe("handlePlaygroundAgentStreamEndpoint", () => {
  it("routes POST /api/agent/stream requests to the injected stream runner", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查画布",
      requestId: "request-stream-endpoint",
      ...testAgentInput,
    });
    const events: PlaygroundAgentStreamEvent[] = [
      { type: "status", status: "thinking", message: "Thinking" },
      { type: "reasoning_delta", text: "checking" },
      { type: "text_delta", text: "ok" },
      {
        type: "final",
        response: {
          ok: true,
          kind: "audit",
          answer: "ok",
          auditRecordId: "audit-1",
          issues: [],
          toolCalls: [],
        },
      },
    ];
    const runAgentStream = vi.fn(async function* () {
      yield* events;
    });

    const result = await handlePlaygroundAgentStreamEndpoint({
      method: "POST",
      bodyText: JSON.stringify(request),
      headers: { "x-playground-agent-stream": "reasoning_delta" },
      runAgentStream,
    });

    expect(result.status).toBe(200);
    expect(result.headers["content-type"]).toBe("application/x-ndjson; charset=utf-8");
    expect(result.events).toEqual(events);
    expect(runAgentStream).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid stream requests without invoking the stream runner", async () => {
    const runAgentStream = vi.fn();

    const result = await handlePlaygroundAgentStreamEndpoint({
      method: "GET",
      bodyText: "",
      runAgentStream,
    });

    expect(result.status).toBe(405);
    expect(result.events).toEqual([
      {
        type: "error",
        response: {
          ok: false,
          error: {
            code: "method_not_allowed",
            message: "Use POST for /api/agent/stream.",
          },
        },
      },
    ]);
    expect(runAgentStream).not.toHaveBeenCalled();
  });

  it("redacts final stream proposal candidate documents before emission", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "propose",
      prompt: "调整背景色",
      requestId: "request-stream-redact",
      ...testAgentInput,
    });
    const candidateDocument = createChangedTestDocument();
    candidateDocument.runtimeDatasets[0].request.headers[0].value = "Bearer demo-token";

    const result = await handlePlaygroundAgentStreamEndpoint({
      method: "POST",
      bodyText: JSON.stringify(request),
      runAgentStream: async function* () {
        yield {
          type: "final",
          response: {
            ok: true,
            kind: "propose",
            answer: "proposal",
            auditRecordId: "audit-1",
            issues: [],
            toolCalls: [],
            proposal: {
              id: "proposal-1",
              status: "pending",
              risk: "medium",
              baseDocumentHash: request.context.documentHash,
              candidateDocument,
              summary: {
                diff: { records: [], summary: { total: 0 } },
                requiresApproval: true,
                canApplyLive: false,
              },
            },
          },
        };
      },
    });

    const finalEvent = result.events[0];
    if (finalEvent?.type !== "final" || !finalEvent.response.proposal?.candidateDocument) {
      throw new Error("Expected redacted final proposal event");
    }

    const candidate = finalEvent.response.proposal.candidateDocument;
    expect(candidate.runtimeDatasets[0].request.headers[0].key).toBe("Authorization");
    expect(candidate.runtimeDatasets[0].request.headers[0].value).toBe("Bearer [redacted]");
    expect(JSON.stringify(result.events)).not.toContain("demo-token");
  });

  it("redacts reasoning stream deltas before emission", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查推理",
      requestId: "request-reasoning-redact",
      ...testAgentInput,
    });

    const result = await handlePlaygroundAgentStreamEndpoint({
      method: "POST",
      bodyText: JSON.stringify(request),
      headers: { "x-playground-agent-stream": "reasoning_delta" },
      runAgentStream: async function* () {
        yield { type: "reasoning_delta", text: "token Bearer demo-token" };
        yield {
          type: "final",
          response: {
            ok: true,
            kind: "audit",
            answer: "ok",
            auditRecordId: "audit-1",
            issues: [],
            toolCalls: [],
          },
        };
      },
    });

    expect(result.events[0]).toEqual({
      type: "reasoning_delta",
      text: "token Bearer [redacted]",
    });
    expect(JSON.stringify(result.events)).not.toContain("demo-token");
  });

  it("drops reasoning deltas unless the stream client declares support", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查推理",
      requestId: "request-reasoning-opt-in",
      ...testAgentInput,
    });

    const result = await handlePlaygroundAgentStreamEndpoint({
      method: "POST",
      bodyText: JSON.stringify(request),
      runAgentStream: async function* () {
        yield { type: "status", status: "thinking", message: "Thinking" };
        yield { type: "reasoning_delta", text: "private reasoning" };
        yield { type: "text_delta", text: "answer" };
        yield {
          type: "final",
          response: {
            ok: true,
            kind: "audit",
            answer: "answer",
            auditRecordId: "audit-1",
            issues: [],
            toolCalls: [],
          },
        };
      },
    });

    expect(result.events.map((event) => event.type)).toEqual(["status", "text_delta", "final"]);
    expect(JSON.stringify(result.events)).not.toContain("private reasoning");
  });
});
