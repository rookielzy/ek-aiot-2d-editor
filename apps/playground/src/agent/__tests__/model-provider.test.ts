import { streamText, type LanguageModel } from "ai";
import { describe, expect, it, vi } from "vitest";

import { resolvePlaygroundAgentModel } from "../server/modelProvider";

function createSseResponse(events: readonly string[]): Response {
  return new Response(events.join(""), {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

describe("DeepSeek model provider adapter", () => {
  it("adds the DeepSeek thinking request body parameter without exposing the key", async () => {
    let requestBody: unknown;
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      requestBody = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      return createSseResponse([
        `data: ${JSON.stringify({
          id: "chatcmpl-test",
          choices: [{ index: 0, delta: { content: "ok" }, finish_reason: null }],
        })}\n\n`,
        `data: ${JSON.stringify({
          id: "chatcmpl-test",
          choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        })}\n\n`,
        "data: [DONE]\n\n",
      ]);
    });
    vi.stubGlobal("fetch", fetcher);

    const result = resolvePlaygroundAgentModel({
      env: {
        PLAYGROUND_AGENT_PROVIDER: "deepseek",
        DEEPSEEK_API_KEY: "deepseek-secret",
        PLAYGROUND_AGENT_MODEL: "deepseek-v4-pro",
      },
    });

    if (result.status !== "configured") throw new Error("Expected configured DeepSeek model");

    const stream = streamText({
      model: result.model,
      prompt: "hello",
      maxRetries: 0,
    });

    for await (const _event of stream.fullStream) {
      void _event;
    }

    expect(requestBody).toEqual(expect.objectContaining({ thinking: { type: "enabled" } }));
    expect(JSON.stringify(result)).not.toContain("deepseek-secret");
  });

  it("uses the default DeepSeek base URL when no override is configured", async () => {
    let requestUrl = "";
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      requestUrl = String(input);
      return createSseResponse([
        `data: ${JSON.stringify({
          id: "chatcmpl-test",
          choices: [{ index: 0, delta: { content: "ok" }, finish_reason: null }],
        })}\n\n`,
        `data: ${JSON.stringify({
          id: "chatcmpl-test",
          choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        })}\n\n`,
        "data: [DONE]\n\n",
      ]);
    });
    vi.stubGlobal("fetch", fetcher);

    const result = resolvePlaygroundAgentModel({
      env: {
        PLAYGROUND_AGENT_PROVIDER: "deepseek",
        DEEPSEEK_API_KEY: "deepseek-secret",
        PLAYGROUND_AGENT_MODEL: "deepseek-v4-pro",
      },
    });

    if (result.status !== "configured") throw new Error("Expected configured DeepSeek model");

    const stream = streamText({
      model: result.model,
      prompt: "hello",
      maxRetries: 0,
    });

    for await (const _event of stream.fullStream) {
      void _event;
    }

    expect(requestUrl).toBe("https://api.deepseek.com/chat/completions");
  });

  it("honors a custom DeepSeek base URL", async () => {
    let requestUrl = "";
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      requestUrl = String(input);
      return createSseResponse([
        `data: ${JSON.stringify({
          id: "chatcmpl-test",
          choices: [{ index: 0, delta: { content: "ok" }, finish_reason: null }],
        })}\n\n`,
        `data: ${JSON.stringify({
          id: "chatcmpl-test",
          choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        })}\n\n`,
        "data: [DONE]\n\n",
      ]);
    });
    vi.stubGlobal("fetch", fetcher);

    const result = resolvePlaygroundAgentModel({
      env: {
        PLAYGROUND_AGENT_PROVIDER: "deepseek",
        DEEPSEEK_API_KEY: "deepseek-secret",
        DEEPSEEK_BASE_URL: "https://deepseek.local/v1",
        PLAYGROUND_AGENT_MODEL: "deepseek-v4-pro",
      },
    });

    if (result.status !== "configured") throw new Error("Expected configured DeepSeek model");

    const stream = streamText({
      model: result.model,
      prompt: "hello",
      maxRetries: 0,
    });

    for await (const _event of stream.fullStream) {
      void _event;
    }

    expect(requestUrl).toBe("https://deepseek.local/v1/chat/completions");
  });

  it("translates DeepSeek reasoning_content SSE chunks into raw reasoning markers", async () => {
    const fetcher = vi.fn(async () =>
      createSseResponse([
        `data: ${JSON.stringify({
          id: "chatcmpl-test",
          choices: [
            {
              index: 0,
              delta: { reasoning_content: "thinking privately" },
              finish_reason: null,
            },
          ],
        })}\n\n`,
        `data: ${JSON.stringify({
          id: "chatcmpl-test",
          choices: [{ index: 0, delta: { content: "answer" }, finish_reason: null }],
        })}\n\n`,
        `data: ${JSON.stringify({
          id: "chatcmpl-test",
          choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        })}\n\n`,
        "data: [DONE]\n\n",
      ]),
    );
    vi.stubGlobal("fetch", fetcher);

    const result = resolvePlaygroundAgentModel({
      env: {
        PLAYGROUND_AGENT_PROVIDER: "deepseek",
        DEEPSEEK_API_KEY: "deepseek-secret",
        PLAYGROUND_AGENT_MODEL: "deepseek-v4-pro",
      },
    });

    if (result.status !== "configured") throw new Error("Expected configured DeepSeek model");

    const stream = streamText({
      model: result.model,
      prompt: "hello",
      maxRetries: 0,
      includeRawChunks: true,
    });
    const rawReasoningEvents: string[] = [];
    const textEvents: string[] = [];
    for await (const event of stream.fullStream) {
      if (event.type === "raw" && event.rawValue.ek_aiot_reasoning === true) {
        rawReasoningEvents.push(event.rawValue.ek_aiot_reasoning_content);
      }
      if (event.type === "text-delta") textEvents.push(event.text);
    }

    expect(rawReasoningEvents).toEqual(["thinking privately"]);
    expect(textEvents).toEqual(["answer"]);
  });

  it("leaves OpenAI models unwrapped by the DeepSeek adapter", () => {
    const result = resolvePlaygroundAgentModel({
      env: {
        PLAYGROUND_AGENT_PROVIDER: "openai",
        OPENAI_API_KEY: "sk-test-secret",
        PLAYGROUND_AGENT_MODEL: "gpt-test",
      },
    });

    expect(result.status === "configured" && (result.model as LanguageModel)).toMatchObject({
      provider: "openai.chat",
    });
  });
});
