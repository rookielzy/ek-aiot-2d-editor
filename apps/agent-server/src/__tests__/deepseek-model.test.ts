import { describe, expect, it, vi } from "vitest";

import { createDeepSeekModel } from "../deepseek-model.js";
import { projectModelContext } from "../model-context.js";
import type { AgentModelInput, AgentModelStream } from "../turn-worker.js";

function streamResponse(frames: readonly string[]): Response {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const frame of frames) controller.enqueue(encoder.encode(frame));
        controller.close();
      },
    }),
    { headers: { "content-type": "text/event-stream" } },
  );
}

function input(
  signal = new AbortController().signal,
  thinkingSettings: AgentModelInput["thinkingSettings"] = {
    thinkingMode: "enabled",
    reasoningEffort: "high",
  },
): AgentModelInput {
  return {
    attemptId: "attempt-1",
    turnId: "turn-1",
    documentRef: "document-1",
    conversationId: "conversation-1",
    userMessage: "Move the title",
    toolResults: [],
    thinkingSettings,
    context: {
      systemConstraints: "Use only the curated tools.",
      toolCatalog: ["nodes.move"],
      rollingSummary: { text: "", coveredEventCursor: null },
      recentMessages: [],
      relevantFacts: [],
      workspaceSummary: null,
      currentIntent: "Move the title",
      activeToolLoop: [],
      audit: {
        maxCharacters: 12_000,
        usedCharacters: 0,
        requiredStateExceedsBudget: false,
        coveredEventCursor: null,
        workspaceRevision: null,
        includedEventCursors: [],
        rollingSummarySourceEventCount: 0,
        rollingSummaryOmittedLineCount: 0,
        trimmedCategories: [],
      },
    },
    signal,
  };
}

async function completeMoveToolLoop(options: {
  thinkingSettings: AgentModelInput["thinkingSettings"];
  toolCallId: string;
  responses: readonly [readonly string[], readonly string[]];
}) {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(streamResponse(options.responses[0]))
    .mockResolvedValueOnce(streamResponse(options.responses[1]));
  const model = createDeepSeekModel({ apiKey: "server-secret", fetch });
  const modelInput = input(new AbortController().signal, options.thinkingSettings);

  const first = await model.generate(modelInput, { emit: async () => undefined });
  if (first.status !== "continue") throw new Error("Expected a tool continuation.");
  const toolResult = {
    toolCallId: options.toolCallId,
    name: "nodes.move" as const,
    status: "changed" as const,
    summary: "Moved the title.",
    data: { documentRevision: 8, targetIds: ["title"] },
  };
  modelInput.attemptId = "attempt-2";
  modelInput.context.activeToolLoop = [
    {
      ...(first.reasoning !== undefined ? { reasoning: first.reasoning } : {}),
      ...(first.reply !== undefined ? { assistantContent: first.reply } : {}),
      assistantToolCalls: first.toolCalls,
      toolResults: [toolResult],
    },
  ];
  const second = await model.generate(modelInput, { emit: async () => undefined });
  const bodies = fetch.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));

  return { bodies, second, toolResult };
}

describe("DeepSeekModelAdapter", () => {
  it.each(["low", "high", "max"] as const)(
    "sends enabled thinking with the turn's %s reasoning effort",
    async (reasoningEffort) => {
      const fetch = vi
        .fn<typeof globalThis.fetch>()
        .mockResolvedValue(
          streamResponse([
            'data: {"choices":[{"delta":{"content":"Done."},"finish_reason":"stop"}]}\n\n',
            "data: [DONE]\n\n",
          ]),
        );

      await createDeepSeekModel({ apiKey: "server-secret", fetch }).generate(
        input(new AbortController().signal, { thinkingMode: "enabled", reasoningEffort }),
        { emit: async () => undefined },
      );

      const [, init] = fetch.mock.calls[0] ?? [];
      expect(JSON.parse(String(init?.body))).toMatchObject({
        thinking: { type: "enabled" },
        reasoning_effort: reasoningEffort,
      });
    },
  );

  it("sends disabled thinking and omits reasoning_effort", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(
        streamResponse([
          'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call-disabled","type":"function","function":{"name":"nodes__move","arguments":"{\\"targetIds\\":[\\"title\\"],\\"delta\\":{\\"x\\":1,\\"y\\":0},\\"expectedRevision\\":1}"}}]},"finish_reason":"tool_calls"}]}\n\n',
          "data: [DONE]\n\n",
        ]),
      );

    const modelInput = input(new AbortController().signal, {
      thinkingMode: "disabled",
      reasoningEffort: "max",
    });
    modelInput.context.activeToolLoop = [
      {
        reasoning: "This must not be forwarded in disabled mode.",
        assistantContent: "I will move it.",
        assistantToolCalls: [
          {
            toolCallId: "call-previous-disabled",
            name: "nodes.move",
            arguments: {
              targetIds: ["title"],
              delta: { x: 1, y: 0 },
              expectedRevision: 1,
            },
          },
        ],
        toolResults: [
          {
            toolCallId: "call-previous-disabled",
            name: "nodes.move",
            status: "changed",
            summary: "Moved the title.",
            data: { documentRevision: 2, targetIds: ["title"] },
          },
        ],
      },
    ];

    await expect(
      createDeepSeekModel({ apiKey: "server-secret", fetch }).generate(modelInput, {
        emit: async () => undefined,
      }),
    ).resolves.toMatchObject({
      status: "continue",
      toolCalls: [expect.objectContaining({ toolCallId: "call-disabled", name: "nodes.move" })],
    });

    const [, init] = fetch.mock.calls[0] ?? [];
    const body = JSON.parse(String(init?.body));
    expect(body.thinking).toEqual({ type: "disabled" });
    expect(body).not.toHaveProperty("reasoning_effort");
    const assistantMessage = body.messages.find(
      (message: { role?: string }) => message.role === "assistant",
    );
    expect(assistantMessage).not.toHaveProperty("reasoning_content");
  });

  it("rejects reasoning content returned for a disabled turn without emitting it", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(
        streamResponse([
          'data: {"choices":[{"delta":{"reasoning_content":"Unexpected reasoning."},"finish_reason":null}]}\n\n',
          'data: {"choices":[{"delta":{"content":"Done."},"finish_reason":"stop"}]}\n\n',
          "data: [DONE]\n\n",
        ]),
      );
    const emit = vi.fn<AgentModelStream["emit"]>();

    await expect(
      createDeepSeekModel({ apiKey: "server-secret", fetch }).generate(
        input(new AbortController().signal, {
          thinkingMode: "disabled",
          reasoningEffort: "max",
        }),
        { emit },
      ),
    ).rejects.toMatchObject({
      code: "model_protocol_error",
      retryable: false,
      message: "The model returned a malformed streaming response.",
    });
    expect(emit).not.toHaveBeenCalled();
  });

  it("streams genuine reasoning and assistant content and returns usage", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(
        streamResponse([
          'data: {"choices":[{"delta":{"reasoning_content":"Inspect "},"finish_reason":null}]}\n\n',
          'data: {"choices":[{"delta":{"reasoning_content":"the title."},"finish_reason":null}]}\n\n',
          'data: {"choices":[{"delta":{"content":"I will move it."},"finish_reason":"stop"}]}\n\n',
          'data: {"choices":[],"usage":{"prompt_tokens":11,"completion_tokens":7,"total_tokens":18,"completion_tokens_details":{"reasoning_tokens":4}}}\n\n',
          "data: [DONE]\n\n",
        ]),
      );
    const deltas: Array<{ kind: "reasoning" | "assistant"; text: string }> = [];
    const stream: AgentModelStream = {
      async emit(delta) {
        deltas.push(delta);
      },
    };
    const model = createDeepSeekModel({ apiKey: "server-secret", fetch });

    await expect(model.generate(input(), stream)).resolves.toEqual({
      status: "completed",
      reasoning: "Inspect the title.",
      reply: "I will move it.",
      usage: {
        promptTokens: 11,
        completionTokens: 7,
        totalTokens: 18,
        reasoningTokens: 4,
      },
    });
    expect(deltas).toEqual([
      { kind: "reasoning", text: "Inspect " },
      { kind: "reasoning", text: "the title." },
      { kind: "assistant", text: "I will move it." },
    ]);
    expect(fetch).toHaveBeenCalledOnce();
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe("https://api.deepseek.com/chat/completions");
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer server-secret");
    expect(new Headers(init?.headers).get("x-agent-attempt-id")).toBe("attempt-1");
    expect(JSON.parse(String(init?.body))).toMatchObject({
      model: "deepseek-v4-pro",
      stream: true,
      stream_options: { include_usage: true },
      thinking: { type: "enabled" },
      reasoning_effort: "high",
      messages: [
        { role: "system", content: expect.stringContaining("Use only the curated tools.") },
        { role: "user", content: "Move the title" },
      ],
    });
  });

  it("reassembles tool call deltas and returns the complete active tool loop", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(
        streamResponse([
          'data: {"choices":[{"delta":{"reasoning_content":"Move after inspection."},"finish_reason":null}]}\n\n',
          'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call-move","type":"function","function":{"name":"nodes__","arguments":"{\\"targetIds\\":[\\"title\\"],"}}]},"finish_reason":null}]}\n\n',
          'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"move","arguments":"\\"delta\\":{\\"x\\":20,\\"y\\":0},\\"expectedRevision\\":7}"}}]},"finish_reason":"tool_calls"}]}\n\n',
          "data: [DONE]\n\n",
        ]),
      );
    const modelInput = input();
    modelInput.context.activeToolLoop = [
      {
        reasoning: "Inspect the title first.",
        assistantContent: "I will inspect it.",
        assistantToolCalls: [
          {
            toolCallId: "call-previous-move",
            name: "nodes.move",
            arguments: {
              targetIds: ["title"],
              delta: { x: 5, y: 0 },
              expectedRevision: 6,
              fencingToken: 9,
            },
          },
        ],
        toolResults: [
          {
            toolCallId: "call-previous-move",
            name: "nodes.move",
            status: "changed",
            summary: "Moved the title.",
            data: { documentRevision: 7, targetIds: ["title"] },
          },
        ],
      },
    ];

    await expect(
      createDeepSeekModel({ apiKey: "server-secret", fetch }).generate(modelInput, {
        emit: async () => undefined,
      }),
    ).resolves.toEqual({
      status: "continue",
      reasoning: "Move after inspection.",
      reply: "",
      toolCalls: [
        {
          toolCallId: "call-move",
          name: "nodes.move",
          arguments: {
            targetIds: ["title"],
            delta: { x: 20, y: 0 },
            expectedRevision: 7,
          },
        },
      ],
    });

    const [, init] = fetch.mock.calls[0] ?? [];
    const body = JSON.parse(String(init?.body));
    expect(body.tools).toEqual(
      expect.arrayContaining([
        {
          type: "function",
          function: {
            name: "nodes__move",
            description: "Agent tool nodes.move",
            parameters: expect.objectContaining({ type: "object" }),
          },
        },
      ]),
    );
    const moveParameters = body.tools.find(
      (tool: { function?: { name?: string } }) => tool.function?.name === "nodes__move",
    )?.function.parameters;
    expect(moveParameters.properties).not.toHaveProperty("fencingToken");
    expect(moveParameters.required).not.toContain("fencingToken");
    expect(body.messages.slice(-2)).toEqual([
      {
        role: "assistant",
        content: "I will inspect it.",
        reasoning_content: "Inspect the title first.",
        tool_calls: [
          {
            id: "call-previous-move",
            type: "function",
            function: {
              name: "nodes__move",
              arguments: '{"targetIds":["title"],"delta":{"x":5,"y":0},"expectedRevision":6}',
            },
          },
        ],
      },
      {
        role: "tool",
        tool_call_id: "call-previous-move",
        content: JSON.stringify(modelInput.context.activeToolLoop[0]?.toolResults[0]),
      },
    ]);
  });

  it("rejects enabled tool calls that omit genuine reasoning content", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(
        streamResponse([
          'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call-without-reasoning","type":"function","function":{"name":"nodes__move","arguments":"{\\"targetIds\\":[\\"title\\"],\\"delta\\":{\\"x\\":1,\\"y\\":0},\\"expectedRevision\\":1}"}}]},"finish_reason":"tool_calls"}]}\n\n',
          "data: [DONE]\n\n",
        ]),
      );

    await expect(
      createDeepSeekModel({ apiKey: "server-secret", fetch }).generate(input(), {
        emit: async () => undefined,
      }),
    ).rejects.toMatchObject({
      code: "model_protocol_error",
      retryable: false,
      message: "The model returned a malformed streaming response.",
    });
  });

  it("completes an enabled tool loop with the same effort and genuine reasoning", async () => {
    const { bodies, second, toolResult } = await completeMoveToolLoop({
      thinkingSettings: { thinkingMode: "enabled", reasoningEffort: "low" },
      toolCallId: "call-enabled-loop",
      responses: [
        [
          'data: {"choices":[{"delta":{"reasoning_content":"Inspect the title before moving it."},"finish_reason":null}]}\n\n',
          'data: {"choices":[{"delta":{"content":"I will move it.","tool_calls":[{"index":0,"id":"call-enabled-loop","type":"function","function":{"name":"nodes__move","arguments":"{\\"targetIds\\":[\\"title\\"],\\"delta\\":{\\"x\\":10,\\"y\\":0},\\"expectedRevision\\":7}"}}]},"finish_reason":"tool_calls"}]}\n\n',
          "data: [DONE]\n\n",
        ],
        [
          'data: {"choices":[{"delta":{"reasoning_content":"The move succeeded."},"finish_reason":null}]}\n\n',
          'data: {"choices":[{"delta":{"content":"The title was moved."},"finish_reason":"stop"}]}\n\n',
          "data: [DONE]\n\n",
        ],
      ],
    });

    expect(second).toEqual({
      status: "completed",
      reasoning: "The move succeeded.",
      reply: "The title was moved.",
    });

    expect(bodies).toHaveLength(2);
    expect(bodies.map((body) => body.thinking)).toEqual([{ type: "enabled" }, { type: "enabled" }]);
    expect(bodies.map((body) => body.reasoning_effort)).toEqual(["low", "low"]);
    expect(bodies[1]?.tools).toEqual(bodies[0]?.tools);
    expect(bodies[1]?.messages.slice(-2)).toEqual([
      {
        role: "assistant",
        content: "I will move it.",
        reasoning_content: "Inspect the title before moving it.",
        tool_calls: [
          {
            id: "call-enabled-loop",
            type: "function",
            function: {
              name: "nodes__move",
              arguments: '{"targetIds":["title"],"delta":{"x":10,"y":0},"expectedRevision":7}',
            },
          },
        ],
      },
      {
        role: "tool",
        tool_call_id: "call-enabled-loop",
        content: JSON.stringify(toolResult),
      },
    ]);
  });

  it("completes a disabled tool loop without reasoning or reasoning effort", async () => {
    const { bodies, second, toolResult } = await completeMoveToolLoop({
      thinkingSettings: { thinkingMode: "disabled", reasoningEffort: "max" },
      toolCallId: "call-disabled-loop",
      responses: [
        [
          'data: {"choices":[{"delta":{"content":"I will move it.","tool_calls":[{"index":0,"id":"call-disabled-loop","type":"function","function":{"name":"nodes__move","arguments":"{\\"targetIds\\":[\\"title\\"],\\"delta\\":{\\"x\\":10,\\"y\\":0},\\"expectedRevision\\":7}"}}]},"finish_reason":"tool_calls"}]}\n\n',
          "data: [DONE]\n\n",
        ],
        [
          'data: {"choices":[{"delta":{"content":"The title was moved."},"finish_reason":"stop"}]}\n\n',
          "data: [DONE]\n\n",
        ],
      ],
    });

    expect(second).toEqual({
      status: "completed",
      reply: "The title was moved.",
    });

    expect(bodies).toHaveLength(2);
    expect(bodies.map((body) => body.thinking)).toEqual([
      { type: "disabled" },
      { type: "disabled" },
    ]);
    expect(bodies.every((body) => !("reasoning_effort" in body))).toBe(true);
    expect(bodies[1]?.tools).toEqual(bodies[0]?.tools);
    expect(
      bodies.every((body) =>
        body.messages.every(
          (message: Record<string, unknown>) => !("reasoning_content" in message),
        ),
      ),
    ).toBe(true);
    expect(bodies[1]?.messages.slice(-2)).toEqual([
      {
        role: "assistant",
        content: "I will move it.",
        tool_calls: [
          {
            id: "call-disabled-loop",
            type: "function",
            function: {
              name: "nodes__move",
              arguments: '{"targetIds":["title"],"delta":{"x":10,"y":0},"expectedRevision":7}',
            },
          },
        ],
      },
      {
        role: "tool",
        tool_call_id: "call-disabled-loop",
        content: JSON.stringify(toolResult),
      },
    ]);
  });

  it("projects the real pipe creation schema into the provider tool catalog", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(
        streamResponse([
          'data: {"choices":[{"delta":{"content":"Ready."},"finish_reason":"stop"}]}\n\n',
          "data: [DONE]\n\n",
        ]),
      );
    const modelInput = input();
    modelInput.context.toolCatalog = ["pipes.create"];

    await expect(
      createDeepSeekModel({ apiKey: "server-secret", fetch }).generate(modelInput, {
        emit: async () => undefined,
      }),
    ).resolves.toMatchObject({ status: "completed" });

    const [, init] = fetch.mock.calls[0] ?? [];
    const body = JSON.parse(String(init?.body));
    const pipeTool = body.tools.find(
      (tool: { function?: { name?: string } }) => tool.function?.name === "pipes__create",
    );
    expect(pipeTool).toMatchObject({
      type: "function",
      function: {
        name: "pipes__create",
        description: "Agent tool pipes.create",
        parameters: {
          type: "object",
          properties: {
            points: {
              type: "array",
              minItems: 2,
              maxItems: 50,
              items: {
                type: "object",
                properties: { x: { type: "number" }, y: { type: "number" } },
                required: ["x", "y"],
                additionalProperties: false,
              },
            },
            name: { type: "string", minLength: 1 },
            expectedRevision: { type: "integer", minimum: 0 },
          },
          required: ["points", "expectedRevision"],
          additionalProperties: false,
        },
      },
    });
    expect(pipeTool.function.parameters.properties).not.toHaveProperty("fencingToken");
  });

  it("projects requested active topology tools with domain descriptions and no fencing", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(
        streamResponse([
          'data: {"choices":[{"delta":{"content":"Ready."},"finish_reason":"stop"}]}\n\n',
          "data: [DONE]\n\n",
        ]),
      );
    const modelInput = input();
    modelInput.context.toolCatalog = [
      "pipes.create",
      "connections.find",
      "connections.create",
      "connections.create_branch",
    ];

    await expect(
      createDeepSeekModel({ apiKey: "server-secret", fetch }).generate(modelInput, {
        emit: async () => undefined,
      }),
    ).resolves.toMatchObject({ status: "completed" });

    const [, init] = fetch.mock.calls[0] ?? [];
    const body = JSON.parse(String(init?.body));
    expect(body.tools.map((tool: { function: { name: string } }) => tool.function.name)).toEqual([
      "pipes__create",
      "connections__find",
      "connections__create",
      "connections__create_branch",
    ]);
    const createTool = body.tools.find(
      (tool: { function: { name: string } }) => tool.function.name === "connections__create",
    ).function;
    expect(createTool.description).toContain("nodeId and portId");
    expect(createTool.description).toContain("route intent");
    expect(createTool.description).toContain("structured domain error");
    expect(createTool.parameters.properties).not.toHaveProperty("fencingToken");
    expect(createTool.parameters.required).not.toContain("fencingToken");
  });

  it("classifies an interrupted stream as retryable without joining partial output", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(
        streamResponse([
          'data: {"choices":[{"delta":{"content":"partial secret output"},"finish_reason":null}]}\n\n',
        ]),
      );

    await expect(
      createDeepSeekModel({ apiKey: "server-secret", fetch }).generate(input(), {
        emit: async () => undefined,
      }),
    ).rejects.toMatchObject({
      code: "model_stream_interrupted",
      retryable: true,
      message: "The model stream ended before completion.",
    });
  });

  it("classifies a streaming body read failure as an interrupted stream", async () => {
    const providerFailure = new TypeError("provider socket detail must not leak");
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
      new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.error(providerFailure);
          },
        }),
        { headers: { "content-type": "text/event-stream" } },
      ),
    );

    await expect(
      createDeepSeekModel({ apiKey: "server-secret", fetch }).generate(input(), {
        emit: async () => undefined,
      }),
    ).rejects.toMatchObject({
      code: "model_stream_interrupted",
      retryable: true,
      message: "The model stream ended before completion.",
    });
  });

  it("classifies a malformed stream frame as a non-retryable protocol error", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(streamResponse(["data: not-json-and-must-not-leak\n\n"]));

    await expect(
      createDeepSeekModel({ apiKey: "server-secret", fetch }).generate(input(), {
        emit: async () => undefined,
      }),
    ).rejects.toMatchObject({
      code: "model_protocol_error",
      retryable: false,
      message: "The model returned a malformed streaming response.",
    });
  });

  it("rejects a successful non-SSE response as a protocol error", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(new Response('{"unexpected":"json"}', { status: 200 }));

    await expect(
      createDeepSeekModel({ apiKey: "server-secret", fetch }).generate(input(), {
        emit: async () => undefined,
      }),
    ).rejects.toMatchObject({
      code: "model_protocol_error",
      retryable: false,
    });
  });

  it.each([
    [429, "model_rate_limited", true, "The model service is rate limited."],
    [503, "model_service_unavailable", true, "The model service is temporarily unavailable."],
    [400, "model_invalid_request", false, "The model request was rejected."],
    [401, "model_authentication_failed", false, "The model service credentials were rejected."],
    [402, "model_quota_exhausted", false, "The model service account has insufficient balance."],
    [422, "model_invalid_parameters", false, "The model request parameters were rejected."],
  ] as const)(
    "classifies HTTP %i without exposing the provider response",
    async (status, code, retryable, message) => {
      const fetch = vi
        .fn<typeof globalThis.fetch>()
        .mockResolvedValue(
          new Response('{"error":{"message":"provider detail must not leak"}}', { status }),
        );

      await expect(
        createDeepSeekModel({ apiKey: "server-secret", fetch }).generate(input(), {
          emit: async () => undefined,
        }),
      ).rejects.toMatchObject({ code, retryable, message });
    },
  );

  it("classifies a temporary fetch failure without exposing its details", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockRejectedValue(new TypeError("socket failed with provider detail"));

    await expect(
      createDeepSeekModel({ apiKey: "server-secret", fetch }).generate(input(), {
        emit: async () => undefined,
      }),
    ).rejects.toMatchObject({
      code: "model_transport_error",
      retryable: true,
      message: "The model service could not be reached.",
    });
  });

  it("aborts the fetch when the model request timeout expires", async () => {
    let requestSignal: AbortSignal | undefined;
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation((_url, init) => {
      requestSignal = init?.signal ?? undefined;
      return new Promise((_resolve, reject) => {
        requestSignal?.addEventListener("abort", () => reject(requestSignal?.reason), {
          once: true,
        });
      });
    });

    await expect(
      createDeepSeekModel({ apiKey: "server-secret", fetch, requestTimeoutMs: 5 }).generate(
        input(),
        { emit: async () => undefined },
      ),
    ).rejects.toMatchObject({
      code: "model_timeout",
      retryable: true,
      message: "The model request timed out.",
    });
    expect(requestSignal?.aborted).toBe(true);
  });

  it("preserves the caller abort reason for user stop", async () => {
    const controller = new AbortController();
    const stopReason = new Error("Agent turn was stopped by the user.");
    const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation((_url, init) => {
      const requestSignal = init?.signal;
      return new Promise((_resolve, reject) => {
        requestSignal?.addEventListener("abort", () => reject(requestSignal.reason), {
          once: true,
        });
      });
    });
    const generation = createDeepSeekModel({ apiKey: "server-secret", fetch }).generate(
      input(controller.signal),
      { emit: async () => undefined },
    );

    controller.abort(stopReason);

    await expect(generation).rejects.toBe(stopReason);
  });

  it("exposes underlay read field only on canvas.get_settings and rejects underlay writes from the model", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        streamResponse([
          'data: {"choices":[{"delta":{"reasoning_content":"Inspecting underlay."},"finish_reason":null}]}\n\n',
          'data: {"choices":[{"delta":{"content":"No underlay edits."},"finish_reason":"stop"}]}\n\n',
          "data: [DONE]\n\n",
        ]),
      )
      .mockResolvedValueOnce(
        streamResponse([
          'data: {"choices":[{"delta":{"reasoning_content":"Try to hide underlay."},"finish_reason":null}]}\n\n',
          'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call-bad-underlay","type":"function","function":{"name":"canvas__update_settings","arguments":"{\\"settings\\":{\\"underlay\\":{\\"visible\\":false}},\\"expectedRevision\\":7}"}}]},"finish_reason":"tool_calls"}]}\n\n',
          "data: [DONE]\n\n",
        ]),
      );

    const modelInput = input();
    modelInput.context.toolCatalog = projectModelContext({
      currentTurnId: "turn-1",
      currentUserMessage: "Inspect the canvas",
      events: [],
      toolCalls: [],
      contentBlocks: [],
    }).toolCatalog;
    modelInput.context.workspaceSummary = {
      sourceToolCallId: "workspace-1",
      documentRevision: 7,
      snapshotRevision: 10,
      nodeCount: 1,
      selectedCount: 0,
      materialCount: 2,
      underlay: {
        kind: "pdf",
        width: 1123,
        height: 794,
        page: 1,
        visible: true,
      },
    };

    const model = createDeepSeekModel({ apiKey: "server-secret", fetch });
    await expect(
      model.generate(modelInput, { emit: async () => undefined }),
    ).resolves.toMatchObject({ status: "completed" });

    const [, init] = fetch.mock.calls[0] ?? [];
    const body = JSON.parse(String(init?.body)) as {
      messages: Array<{ role: string; content: string }>;
      tools: Array<{
        function: {
          name: string;
          parameters: {
            properties?: Record<
              string,
              {
                items?: { enum?: string[] };
                properties?: Record<string, unknown>;
                additionalProperties?: boolean;
              }
            >;
          };
        };
      }>;
    };
    const toolNames = body.tools.map((tool) => tool.function.name);
    expect(toolNames).not.toEqual(expect.arrayContaining([expect.stringMatching(/underlay/i)]));
    const getSettingsTool = body.tools.find(
      (tool) => tool.function.name === "canvas__get_settings",
    );
    expect(getSettingsTool?.function.parameters.properties?.fields?.items?.enum).toContain(
      "underlay",
    );
    const updateSettingsTool = body.tools.find(
      (tool) => tool.function.name === "canvas__update_settings",
    );
    expect(
      updateSettingsTool?.function.parameters.properties?.settings?.properties,
    ).not.toHaveProperty("underlay");
    expect(updateSettingsTool?.function.parameters.properties?.settings?.additionalProperties).toBe(
      false,
    );
    expect(body.messages[0]?.content).toContain('"underlay":{"kind":"pdf","width":1123');

    await expect(model.generate(modelInput, { emit: async () => undefined })).rejects.toMatchObject(
      { code: "model_protocol_error", retryable: false },
    );
  });

  it("exports read-only motion tools without fencingToken and parses motion__inspect calls", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(
      streamResponse([
        `data: ${JSON.stringify({
          choices: [
            {
              delta: {
                reasoning_content: "Inspect the pump motion diagnostics first.",
                tool_calls: [
                  {
                    index: 0,
                    id: "call-motion-1",
                    type: "function",
                    function: {
                      name: "motion__inspect",
                      arguments: JSON.stringify({ query: { name: "循环泵" } }),
                    },
                  },
                ],
              },
              finish_reason: "tool_calls",
            },
          ],
        })}\n\n`,
        "data: [DONE]\n\n",
      ]),
    );
    const projection = projectModelContext({
      currentTurnId: "turn-motion",
      currentUserMessage: "水泵为何不转？",
      events: [],
      toolCalls: [],
      contentBlocks: [],
    });
    const model = createDeepSeekModel({ apiKey: "server-secret", fetch });
    const result = await model.generate(
      {
        ...input(),
        userMessage: "水泵为何不转？",
        context: projection,
      },
      { emit: async () => undefined },
    );

    const [, init] = fetch.mock.calls[0] ?? [];
    const body = JSON.parse(String(init?.body)) as {
      tools: Array<{
        function: {
          name: string;
          parameters: { properties?: Record<string, unknown>; required?: string[] };
        };
      }>;
    };
    const motionToolNames = [
      "motion__inspect",
      "motion__rules__find",
      "motion__fields__list",
      "motion__templates__list",
    ];
    for (const name of motionToolNames) {
      const tool = body.tools.find((item) => item.function.name === name);
      expect(tool).toBeDefined();
      expect(tool?.function.parameters.properties).not.toHaveProperty("fencingToken");
      expect(tool?.function.parameters.properties).not.toHaveProperty("expectedRevision");
    }

    expect(result).toMatchObject({
      status: "continue",
      toolCalls: [
        {
          toolCallId: "call-motion-1",
          name: "motion.inspect",
          arguments: { query: { name: "循环泵" } },
        },
      ],
    });
  });

  it("exports persistent motion edit tools without fencingToken and parses motion__rotation__set calls", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(
      streamResponse([
        `data: ${JSON.stringify({
          choices: [
            {
              delta: {
                reasoning_content: "Configure rotation with verified impeller and rpm field.",
                tool_calls: [
                  {
                    index: 0,
                    id: "call-motion-edit-1",
                    type: "function",
                    function: {
                      name: "motion__rotation__set",
                      arguments: JSON.stringify({
                        targetId: "pump-1",
                        operation: "create",
                        rule: {
                          enabled: true,
                          direction: "clockwise",
                          rpm: 30,
                          pivotX: 50,
                          pivotY: 50,
                        },
                        expectedRevision: 2,
                      }),
                    },
                  },
                ],
              },
              finish_reason: "tool_calls",
            },
          ],
        })}\n\n`,
        "data: [DONE]\n\n",
      ]),
    );
    const projection = projectModelContext({
      currentTurnId: "turn-motion-edit",
      currentUserMessage: "给泵配置旋转动效",
      events: [],
      toolCalls: [],
      contentBlocks: [],
    });
    const model = createDeepSeekModel({ apiKey: "server-secret", fetch });
    const result = await model.generate(
      {
        ...input(),
        userMessage: "给泵配置旋转动效",
        context: projection,
      },
      { emit: async () => undefined },
    );

    const [, init] = fetch.mock.calls[0] ?? [];
    const body = JSON.parse(String(init?.body)) as {
      tools: Array<{
        function: {
          name: string;
          parameters: { properties?: Record<string, unknown>; required?: string[] };
        };
      }>;
    };
    const writeToolNames = [
      "motion__rotation__set",
      "motion__style__upsert",
      "motion__preset__apply",
      "motion__rule__delete",
      "motion__preset__save",
      "motion__batch__apply",
      "motion__sequence__apply",
      "motion__scenario__save",
    ];
    for (const name of writeToolNames) {
      const tool = body.tools.find((item) => item.function.name === name);
      expect(tool).toBeDefined();
      expect(tool?.function.parameters.properties).not.toHaveProperty("fencingToken");
      expect(tool?.function.parameters.required).not.toContain("fencingToken");
      expect(tool?.function.parameters.properties).toHaveProperty("expectedRevision");
    }
    const previewTool = body.tools.find((item) => item.function.name === "motion__batch__preview");
    expect(previewTool).toBeDefined();
    expect(previewTool?.function.parameters.properties).not.toHaveProperty("fencingToken");
    expect(previewTool?.function.parameters.properties).not.toHaveProperty("expectedRevision");

    const scenarioPreviewTool = body.tools.find(
      (item) => item.function.name === "motion__scenario__preview",
    );
    expect(scenarioPreviewTool).toBeDefined();
    expect((scenarioPreviewTool?.function.parameters as { type?: string }).type).toBe("object");
    expect(scenarioPreviewTool?.function.parameters.properties).toHaveProperty("plan");
    expect(scenarioPreviewTool?.function.parameters.properties).not.toHaveProperty("fencingToken");
    expect(scenarioPreviewTool?.function.parameters.properties).not.toHaveProperty(
      "expectedRevision",
    );

    const auditTool = body.tools.find((item) => item.function.name === "motion__audit");
    expect(auditTool).toBeDefined();
    expect(auditTool?.function.parameters.properties).not.toHaveProperty("fencingToken");
    expect(auditTool?.function.parameters.properties).not.toHaveProperty("expectedRevision");

    expect(result).toMatchObject({
      status: "continue",
      toolCalls: [
        {
          toolCallId: "call-motion-edit-1",
          name: "motion.rotation.set",
          arguments: {
            targetId: "pump-1",
            operation: "create",
            expectedRevision: 2,
          },
        },
      ],
    });
    expect(result.status === "continue" && result.toolCalls[0]?.arguments).not.toHaveProperty(
      "fencingToken",
    );
  });
});
