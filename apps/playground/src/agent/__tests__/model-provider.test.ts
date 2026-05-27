import { generateText, stepCountIs, streamText, tool, type LanguageModel } from "ai";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { resolvePlaygroundAgentModel } from "../server/modelProvider";

function createSseResponse(events: readonly string[]): Response {
  return new Response(events.join(""), {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

function createJsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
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

  it("disables DeepSeek thinking for tool calls to avoid reasoning_content replay failures", async () => {
    const requestBodies: unknown[] = [];
    const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      requestBodies.push(typeof init?.body === "string" ? JSON.parse(init.body) : undefined);

      if (requestBodies.length === 1) {
        return createSseResponse([
          `data: ${JSON.stringify({
            id: "chatcmpl-test",
            choices: [
              {
                index: 0,
                delta: { reasoning_content: "Need canvas context." },
                finish_reason: null,
              },
            ],
          })}\n\n`,
          `data: ${JSON.stringify({
            id: "chatcmpl-test",
            choices: [
              {
                index: 0,
                delta: {
                  tool_calls: [
                    {
                      index: 0,
                      id: "call_read_canvas",
                      type: "function",
                      function: { name: "readCanvas", arguments: "{}" },
                    },
                  ],
                },
                finish_reason: null,
              },
            ],
          })}\n\n`,
          `data: ${JSON.stringify({
            id: "chatcmpl-test",
            choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }],
            usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
          })}\n\n`,
          "data: [DONE]\n\n",
        ]);
      }

      return createSseResponse([
        `data: ${JSON.stringify({
          id: "chatcmpl-test",
          choices: [{ index: 0, delta: { content: "done" }, finish_reason: null }],
        })}\n\n`,
        `data: ${JSON.stringify({
          id: "chatcmpl-test",
          choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
          usage: { prompt_tokens: 2, completion_tokens: 1, total_tokens: 3 },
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
      prompt: "read the canvas",
      maxRetries: 0,
      stopWhen: stepCountIs(3),
      tools: {
        readCanvas: tool({
          description: "Read the current canvas state.",
          inputSchema: z.object({}),
          execute: async () => ({ ok: true }),
        }),
      },
    });
    for await (const _event of stream.fullStream) {
      void _event;
    }

    expect(requestBodies[0]).toEqual(expect.objectContaining({ thinking: { type: "disabled" } }));
    const secondRequest = requestBodies[1];
    expect(secondRequest).toEqual(expect.objectContaining({ thinking: { type: "disabled" } }));
    if (!secondRequest || typeof secondRequest !== "object" || !("messages" in secondRequest)) {
      throw new Error("Expected the second DeepSeek request to include messages");
    }

    expect(JSON.stringify(secondRequest)).not.toContain("reasoning_content");
  });

  it("prints redacted DeepSeek request diagnostics when debug logging is enabled", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const fetcher = vi.fn(async () =>
      createSseResponse([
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
      ]),
    );
    vi.stubGlobal("fetch", fetcher);

    const result = resolvePlaygroundAgentModel({
      env: {
        PLAYGROUND_AGENT_PROVIDER: "deepseek",
        DEEPSEEK_API_KEY: "deepseek-secret",
        PLAYGROUND_AGENT_MODEL: "deepseek-v4-pro",
        PLAYGROUND_AGENT_DEBUG_DEEPSEEK: "1",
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

    expect(info).toHaveBeenCalledWith(
      "[playground-agent:deepseek] request",
      expect.objectContaining({
        body: expect.objectContaining({
          model: "deepseek-v4-pro",
          thinking: { type: "enabled" },
          toolsCount: 0,
          messagesCount: expect.any(Number),
          messages: expect.any(Array),
        }),
      }),
    );
    expect(JSON.stringify(info.mock.calls)).not.toContain("deepseek-secret");
    expect(JSON.stringify(info.mock.calls)).not.toContain("hello");
  });

  it("leaves non-stream DeepSeek JSON responses readable by the OpenAI adapter", async () => {
    const fetcher = vi.fn(async () =>
      createJsonResponse({
        id: "chatcmpl-test",
        choices: [
          {
            index: 0,
            message: { role: "assistant", content: "json answer" },
            finish_reason: "stop",
          },
        ],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }),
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

    const response = await generateText({
      model: result.model,
      prompt: "hello",
      maxRetries: 0,
    });

    expect(response.text).toBe("json answer");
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
