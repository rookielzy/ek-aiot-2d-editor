import { describe, expect, it, vi } from "vitest";

import {
  agentRuntimeProtocolVersion,
  canvasIntentIrVersion,
  collectUnsafeAgentRuntimePayloadIssues,
  type AgentCanvasContext,
} from "@ek-aiot/2d-editor-core";

import { createDeepSeekAdapter, resolveDeepSeekServerConfig } from "../provider/deepseekAdapter";
import type { AgentProviderInput } from "../provider/types";

const promptSentinel = "PROMPT_SENTINEL_2f281a";
const contextSentinel = "CONTEXT_SENTINEL_156b7c";
const providerSentinel = "PROVIDER_RESPONSE_SENTINEL_93c4de";
const reasoningSentinel = "REASONING_SENTINEL_e6b80f";
const apiKeySentinel = "API_KEY_SENTINEL_274ee1";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function createInput(): AgentProviderInput {
  return {
    redactedPrompt: promptSentinel,
    safeContext: {
      safeContextMarker: contextSentinel,
    } as unknown as AgentCanvasContext,
    locale: "zh-CN",
    agentRuntimeProtocolVersion,
    canvasIntentIrVersion,
  };
}

function configuredEnv(
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return {
    DEEPSEEK_API_KEY: apiKeySentinel,
    ...overrides,
  };
}

function providerResponse(params: {
  content?: string;
  finishReason?: string | null;
  reasoningContent?: string;
  toolCalls?: unknown;
}): Response {
  return new Response(
    JSON.stringify({
      choices: [
        {
          finish_reason: params.finishReason ?? "stop",
          message: {
            ...(params.content === undefined ? {} : { content: params.content }),
            ...(params.reasoningContent === undefined
              ? {}
              : { reasoning_content: params.reasoningContent }),
            ...(params.toolCalls === undefined ? {} : { tool_calls: params.toolCalls }),
          },
        },
      ],
    }),
    { headers: { "content-type": "application/json" } },
  );
}

function jsonModeResponse(
  envelope: unknown,
  options: { reasoningContent?: string } = {},
): Response {
  return providerResponse({
    content: JSON.stringify(envelope),
    reasoningContent: options.reasoningContent,
  });
}

function createFetch(response: Response): ReturnType<typeof vi.fn<typeof fetch>> {
  return vi.fn<typeof fetch>().mockResolvedValue(response);
}

function createCancellableResponse(
  params: {
    status?: number;
    headers?: HeadersInit;
  } = {},
): { response: Response; cancel: ReturnType<typeof vi.fn<(reason?: unknown) => void>> } {
  const cancel = vi.fn<(reason?: unknown) => void>();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(providerSentinel));
    },
    cancel(reason) {
      cancel(reason);
    },
  });
  return {
    response: new Response(body, {
      status: params.status ?? 200,
      headers: params.headers,
    }),
    cancel,
  };
}

function parseRequestBody(fetchImplementation: ReturnType<typeof vi.fn<typeof fetch>>): JsonRecord {
  const init = fetchImplementation.mock.calls[0]?.[1];
  expect(init).toBeDefined();
  expect(typeof init?.body).toBe("string");
  const parsed: unknown = JSON.parse(init?.body as string);
  expect(isRecord(parsed)).toBe(true);
  if (!isRecord(parsed)) throw new Error("Expected JSON request body.");
  return parsed;
}

function expectSafeOutput(value: unknown): void {
  const serialized = JSON.stringify(value);
  for (const secret of [
    promptSentinel,
    contextSentinel,
    providerSentinel,
    reasoningSentinel,
    apiKeySentinel,
    "Bearer",
  ]) {
    expect(serialized).not.toContain(secret);
  }
  expect(collectUnsafeAgentRuntimePayloadIssues(value)).toEqual([]);
}

describe("DeepSeek adapter", () => {
  it("uses the server-only defaults and JSON mode with disabled thinking", async () => {
    const fetchImplementation = createFetch(
      jsonModeResponse({
        candidateIntents: [
          {
            kind: "create_material_node",
            materialType: "pump",
            position: { x: 120, y: 80 },
          },
        ],
        unresolved: [],
      }),
    );
    const adapter = createDeepSeekAdapter({
      env: configuredEnv(),
      fetch: fetchImplementation,
    });

    const result = await adapter.propose(createInput());
    const request = parseRequestBody(fetchImplementation);

    expect(fetchImplementation.mock.calls[0]?.[0]).toBe(
      "https://api.deepseek.com/chat/completions",
    );
    expect(request).toMatchObject({
      model: "deepseek-v4-pro",
      max_tokens: 1024,
      response_format: { type: "json_object" },
      thinking: { type: "disabled" },
    });
    expect(fetchImplementation.mock.calls[0]?.[1]).toMatchObject({ method: "POST" });
    expect(JSON.stringify(request.messages)).toContain(promptSentinel);
    expect(JSON.stringify(request.messages)).toContain(contextSentinel);
    expect(JSON.stringify(request.messages)).toMatch(/JSON.*only|only.*JSON/i);
    expect(JSON.stringify(request.messages)).toContain("writableNodes");
    expect(JSON.stringify(request.messages)).toContain("create_material_node");
    expect(result.candidateIntents).toEqual([
      {
        kind: "create_material_node",
        materialType: "pump",
        position: { x: 120, y: 80 },
      },
    ]);
    expect(result.timeline).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ phase: "provider_call", status: "completed" }),
        expect.objectContaining({ phase: "build_proposal", status: "completed" }),
      ]),
    );
    expectSafeOutput(result);
  });

  it("resolves testable server configuration overrides and enables thinking only explicitly", async () => {
    const config = resolveDeepSeekServerConfig({
      env: configuredEnv({
        EK_AGENT_MODEL: "deepseek-test-model",
        EK_AGENT_BASE_URL: "https://deepseek.example.test/api/",
        EK_AGENT_ENABLE_THINKING: "1",
      }),
      maxOutputTokens: 321,
    });
    expect(config).toMatchObject({
      model: "deepseek-test-model",
      baseUrl: "https://deepseek.example.test/api",
      enableThinking: true,
      maxOutputTokens: 321,
    });

    const fetchImplementation = createFetch(
      jsonModeResponse({ candidateIntents: [], unresolved: [] }),
    );
    const result = await createDeepSeekAdapter({ config, fetch: fetchImplementation }).propose(
      createInput(),
    );
    const request = parseRequestBody(fetchImplementation);

    expect(fetchImplementation.mock.calls[0]?.[0]).toBe(
      "https://deepseek.example.test/api/chat/completions",
    );
    expect(request).toMatchObject({
      model: "deepseek-test-model",
      max_tokens: 321,
      thinking: { type: "enabled" },
    });
    expect(result.errors).toEqual([]);
    expectSafeOutput(result);
  });

  it("returns a sanitized not-configured result without fetching when the server key is absent", async () => {
    const fetchImplementation = vi.fn<typeof fetch>();
    const result = await createDeepSeekAdapter({
      env: {},
      fetch: fetchImplementation,
    }).propose(createInput());

    expect(fetchImplementation).not.toHaveBeenCalled();
    expect(result.errors[0]?.code).toBe("agent_not_configured");
    expectSafeOutput(result);
  });

  it("normalizes invalid candidates and provider-authored unresolved items without copying sentinels", async () => {
    const fetchImplementation = createFetch(
      jsonModeResponse({
        candidateIntents: [
          {
            kind: "create_material_node",
            materialType: "pump",
            position: { x: 20, y: 40 },
            rawProviderResponse: providerSentinel,
          },
          {
            kind: "delete_node",
            nodeId: providerSentinel,
          },
          {
            kind: "unresolved_request",
            code: providerSentinel,
            safeSummary: providerSentinel,
          },
        ],
        unresolved: [
          {
            code: providerSentinel,
            safeSummary: providerSentinel,
            targetId: providerSentinel,
          },
        ],
        rawProviderResponse: providerSentinel,
      }),
    );
    const result = await createDeepSeekAdapter({
      env: configuredEnv(),
      fetch: fetchImplementation,
    }).propose(createInput());

    expect(result.candidateIntents).toEqual([
      {
        kind: "create_material_node",
        materialType: "pump",
        position: { x: 20, y: 40 },
      },
    ]);
    expect(result.unresolved).toEqual([
      {
        code: "provider_invalid_candidate",
        safeSummary: "A provider proposal was ignored because it was invalid.",
      },
      {
        code: "provider_unresolved",
        safeSummary: "The provider could not resolve part of the request.",
      },
      {
        code: "provider_unresolved",
        safeSummary: "The provider could not resolve part of the request.",
      },
    ]);
    expectSafeOutput(result);
  });

  it.each([
    {
      name: "an HTTP failure",
      response: () => new Response(providerSentinel, { status: 503 }),
      expectedCode: "provider_request_failed",
    },
    {
      name: "empty completion content",
      response: () => providerResponse({ content: "" }),
      expectedCode: "provider_invalid_response",
    },
    {
      name: "missing completion content",
      response: () => providerResponse({}),
      expectedCode: "provider_invalid_response",
    },
    {
      name: "malformed completion JSON",
      response: () => providerResponse({ content: `{${providerSentinel}` }),
      expectedCode: "provider_invalid_response",
    },
    {
      name: "a truncated completion",
      response: () =>
        providerResponse({
          content: JSON.stringify({ candidateIntents: [], unresolved: [] }),
          finishReason: "length",
        }),
      expectedCode: "provider_truncated_response",
    },
  ])("maps $name to a stable safe error", async ({ response, expectedCode }) => {
    const fetchImplementation = createFetch(response());
    const result = await createDeepSeekAdapter({
      env: configuredEnv(),
      fetch: fetchImplementation,
    }).propose(createInput());

    expect(result).toMatchObject({
      candidateIntents: [],
      unresolved: [],
      errors: [{ code: expectedCode, safeSummary: expect.any(String) }],
    });
    expectSafeOutput(result);
  });

  it("maps a fetch abort caused by its timeout without leaking the abort reason", async () => {
    const fetchImplementation = vi.fn<typeof fetch>(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException(providerSentinel, "AbortError"));
          });
        }),
    );
    const result = await createDeepSeekAdapter({
      env: configuredEnv(),
      fetch: fetchImplementation,
      timeoutMs: 0,
    }).propose(createInput());

    expect(fetchImplementation.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expect(result.errors[0]?.code).toBe("provider_timeout");
    expectSafeOutput(result);
  });

  it("maps a caller cancellation to provider_aborted without waiting for the timeout", async () => {
    const caller = new AbortController();
    const fetchImplementation = vi.fn<typeof fetch>(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener(
            "abort",
            () => reject(new DOMException(providerSentinel, "AbortError")),
            { once: true },
          );
        }),
    );
    const resultPromise = createDeepSeekAdapter({
      env: configuredEnv(),
      fetch: fetchImplementation,
    }).propose({ ...createInput(), signal: caller.signal });

    caller.abort();
    const result = await resultPromise;

    expect(fetchImplementation.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expect(result.errors[0]?.code).toBe("provider_aborted");
    expectSafeOutput(result);
  });

  it("does not start a provider call after its caller has already cancelled", async () => {
    const caller = new AbortController();
    caller.abort();
    const fetchImplementation = vi.fn<typeof fetch>();

    const result = await createDeepSeekAdapter({
      env: configuredEnv(),
      fetch: fetchImplementation,
    }).propose({ ...createInput(), signal: caller.signal });

    expect(fetchImplementation).not.toHaveBeenCalled();
    expect(result.errors[0]?.code).toBe("provider_aborted");
    expectSafeOutput(result);
  });

  it("cancels an unread non-success provider response body", async () => {
    const discarded = createCancellableResponse({ status: 503 });
    const result = await createDeepSeekAdapter({
      env: configuredEnv(),
      fetch: createFetch(discarded.response),
    }).propose(createInput());

    expect(discarded.cancel).toHaveBeenCalledTimes(1);
    expect(result.errors[0]?.code).toBe("provider_request_failed");
    expectSafeOutput(result);
  });

  it("cancels a response declared larger than the configured limit", async () => {
    const discarded = createCancellableResponse({ headers: { "content-length": "64" } });
    const result = await createDeepSeekAdapter({
      env: configuredEnv(),
      fetch: createFetch(discarded.response),
      maxResponseBytes: 32,
    }).propose(createInput());

    expect(discarded.cancel).toHaveBeenCalledTimes(1);
    expect(result.errors[0]?.code).toBe("provider_response_too_large");
    expectSafeOutput(result);
  });

  it("rejects an oversized provider response before parsing or returning its body", async () => {
    const fetchImplementation = createFetch(
      new Response(providerSentinel.repeat(20), {
        headers: { "content-type": "application/json" },
      }),
    );
    const result = await createDeepSeekAdapter({
      env: configuredEnv(),
      fetch: fetchImplementation,
      maxResponseBytes: 32,
    }).propose(createInput());

    expect(result.errors[0]?.code).toBe("provider_response_too_large");
    expectSafeOutput(result);
  });

  it("uses strict tool mode only with a beta base URL and explicitly selects the tool", async () => {
    const fetchImplementation = createFetch(
      providerResponse({
        toolCalls: [
          {
            type: "function",
            function: {
              name: "submit_canvas_proposal",
              arguments: JSON.stringify({ candidateIntents: [], unresolved: [] }),
            },
          },
        ],
      }),
    );
    const result = await createDeepSeekAdapter({
      env: configuredEnv({ EK_AGENT_BASE_URL: "https://api.deepseek.com/beta" }),
      fetch: fetchImplementation,
      mode: "strict_tool",
    }).propose(createInput());
    const request = parseRequestBody(fetchImplementation);

    expect(request).toMatchObject({
      tool_choice: {
        type: "function",
        function: { name: "submit_canvas_proposal" },
      },
    });
    expect(request).not.toHaveProperty("response_format");
    expect(result.errors).toEqual([]);
    expectSafeOutput(result);
  });

  it("rejects invalid strict configuration before fetch and never silently downgrades", async () => {
    const fetchImplementation = vi.fn<typeof fetch>();
    const result = await createDeepSeekAdapter({
      env: configuredEnv({ EK_AGENT_BASE_URL: "https://api.deepseek.com/beta" }),
      fetch: fetchImplementation,
      mode: "strict_tool",
      strictSchema: {
        type: "object",
        properties: {},
        required: [],
        additionalProperties: false,
        minLength: 1,
      },
    }).propose(createInput());

    expect(fetchImplementation).not.toHaveBeenCalled();
    expect(result.errors[0]?.code).toBe("provider_configuration_invalid");
    expectSafeOutput(result);
  });

  it("rejects strict tool mode outside a beta base URL before fetch", async () => {
    const fetchImplementation = vi.fn<typeof fetch>();
    const result = await createDeepSeekAdapter({
      env: configuredEnv(),
      fetch: fetchImplementation,
      mode: "strict_tool",
    }).propose(createInput());

    expect(fetchImplementation).not.toHaveBeenCalled();
    expect(result.errors[0]?.code).toBe("provider_configuration_invalid");
    expectSafeOutput(result);
  });

  it("maps a strict response without the selected tool to a stable safe error", async () => {
    const fetchImplementation = createFetch(providerResponse({ toolCalls: [] }));
    const result = await createDeepSeekAdapter({
      env: configuredEnv({ EK_AGENT_BASE_URL: "https://api.deepseek.com/beta" }),
      fetch: fetchImplementation,
      mode: "strict_tool",
    }).propose(createInput());

    expect(result.errors[0]?.code).toBe("provider_missing_tool_call");
    expectSafeOutput(result);
  });

  it("maps malformed strict tool arguments to a stable safe error", async () => {
    const fetchImplementation = createFetch(
      providerResponse({
        toolCalls: [
          {
            type: "function",
            function: {
              name: "submit_canvas_proposal",
              arguments: `{${providerSentinel}`,
            },
          },
        ],
      }),
    );
    const result = await createDeepSeekAdapter({
      env: configuredEnv({ EK_AGENT_BASE_URL: "https://api.deepseek.com/beta" }),
      fetch: fetchImplementation,
      mode: "strict_tool",
    }).propose(createInput());

    expect(result.errors[0]?.code).toBe("provider_invalid_tool_call");
    expectSafeOutput(result);
  });

  it("rejects an explicit unbounded server config before fetch", async () => {
    const fetchImplementation = vi.fn<typeof fetch>();
    const result = await createDeepSeekAdapter({
      config: {
        apiKey: apiKeySentinel,
        model: "deepseek-test-model",
        baseUrl: "https://api.deepseek.com",
        enableThinking: false,
        timeoutMs: 100,
        maxOutputTokens: 0,
        maxResponseBytes: 0,
      },
      fetch: fetchImplementation,
    }).propose(createInput());

    expect(fetchImplementation).not.toHaveBeenCalled();
    expect(result.errors[0]?.code).toBe("provider_configuration_invalid");
    expectSafeOutput(result);
  });

  it("does not return reasoning content when thinking is explicitly enabled", async () => {
    const fetchImplementation = createFetch(
      jsonModeResponse(
        { candidateIntents: [], unresolved: [] },
        { reasoningContent: reasoningSentinel },
      ),
    );
    const result = await createDeepSeekAdapter({
      env: configuredEnv({ EK_AGENT_ENABLE_THINKING: "1" }),
      fetch: fetchImplementation,
    }).propose(createInput());

    const request = parseRequestBody(fetchImplementation);
    expect(request.thinking).toEqual({ type: "enabled" });
    expectSafeOutput(result);
  });
});
