import { describe, expect, it, vi } from "vitest";

import {
  agentRuntimeProtocolVersion,
  canvasIntentIrVersion,
  type AgentCanvasContext,
  type AgentRuntimeProposeRequest,
  type AgentRuntimeProposeResponse,
} from "@ek-aiot/2d-editor-core";

import { createAgentHandler, type CreateAgentHandlerOptions } from "../server/agentHandler";
import type { AgentProviderAdapter, AgentProviderResult } from "../provider/types";
import type { SafeDiagnosticEvent } from "../server/safeLogger";

const rawPrompt =
  "Arrange deviceId=DEVICE_SENTINEL_2a93 at site=SITE_SENTINEL_b0d7 beside asset:ASSET_SENTINEL_f8a1.";
const contextSentinel = "CONTEXT_SENTINEL_6cc4";
const providerSentinel = "PROVIDER_RESPONSE_SENTINEL_114d";
const reasoningSentinel = "REASONING_SENTINEL_8e91";
const apiKeySentinel = "API_KEY_SENTINEL_7f60";
const authorizationSentinel = "AUTHORIZATION_SENTINEL_920a";
const clientCorrelationId = "CLIENT_CORRELATION_SENTINEL_792e";

type JsonRecord = Record<string, unknown>;

function createSafeContext(): AgentCanvasContext {
  return {
    protocol: {
      agentRuntimeProtocolVersion,
      canvasIntentIrVersion,
    },
    target: {
      kind: "selection",
      requestedNodeIds: [contextSentinel],
      missingNodeIds: [],
    },
    writableNodes: [],
    readonlyNodes: [],
    affectedPipes: [],
    materials: [],
    extraContext: [],
    redaction: {
      entries: [{ field: "deviceId", action: "mask" }],
      maskedFields: ["deviceId"],
      omittedFields: [],
    },
    budget: {
      policy: {
        maxWritableNodes: 25,
        maxReadonlyContextNodes: 40,
        maxAffectedPipes: 25,
        maxMaterials: 60,
        maxExtraContextItems: 20,
        maxSafeContextChars: 20_000,
      },
      originalCounts: {
        writableNodes: 0,
        readonlyNodes: 0,
        affectedPipes: 0,
        materials: 0,
        extraContext: 0,
      },
      includedCounts: {
        writableNodes: 0,
        readonlyNodes: 0,
        affectedPipes: 0,
        materials: 0,
        extraContext: 0,
      },
      totalChars: 64,
      truncatedByCharBudget: false,
    },
    warnings: [],
    skipped: [],
  };
}

function createRequestBody(
  overrides: Partial<AgentRuntimeProposeRequest> = {},
): AgentRuntimeProposeRequest {
  return {
    agentRuntimeProtocolVersion,
    canvasIntentIrVersion,
    userPrompt: rawPrompt,
    promptMetadata: {
      locale: "en-US",
      source: "host",
      correlationId: clientCorrelationId,
    },
    context: createSafeContext(),
    ...overrides,
  };
}

function createRequest(
  params: {
    body?: unknown;
    method?: string;
    contentType?: string;
    url?: string;
    origin?: string;
    headers?: HeadersInit;
  } = {},
): Request {
  const method = params.method ?? "POST";
  const headers = new Headers(params.headers);
  if (params.contentType !== undefined) {
    headers.set("content-type", params.contentType);
  } else if (!headers.has("content-type")) {
    headers.set("content-type", "application/json; charset=utf-8");
  }
  if (params.origin !== undefined) {
    headers.set("origin", params.origin);
  } else if (!headers.has("origin")) {
    headers.set("origin", "http://trusted.test");
  }

  return new Request(params.url ?? "http://trusted.test/api/agent/propose", {
    method,
    headers,
    body:
      method === "GET" || method === "HEAD"
        ? undefined
        : typeof params.body === "string"
          ? params.body
          : JSON.stringify(params.body ?? createRequestBody()),
  });
}

function createSuccessResult(): AgentProviderResult {
  return {
    timeline: [
      {
        id: "provider-call",
        phase: "provider_call",
        status: "completed",
        safeSummary: "The provider proposal response was received.",
      },
    ],
    candidateIntents: [
      {
        kind: "create_material_node",
        materialType: "pump",
        position: { x: 120, y: 80 },
      },
    ],
    unresolved: [],
    errors: [],
  };
}

function createProvider(result: AgentProviderResult = createSuccessResult()): {
  adapter: AgentProviderAdapter;
  propose: ReturnType<typeof vi.fn<AgentProviderAdapter["propose"]>>;
} {
  const propose = vi.fn<AgentProviderAdapter["propose"]>().mockResolvedValue(result);
  return {
    adapter: { propose },
    propose,
  };
}

function createOptions(
  adapter: AgentProviderAdapter,
  overrides: Partial<CreateAgentHandlerOptions> = {},
): CreateAgentHandlerOptions {
  return {
    provider: adapter,
    requestPolicy: {
      trustedHosts: ["trusted.test"],
      trustedOrigins: ["http://trusted.test"],
      authorizeRequest: () => true,
      rateLimit: {
        maxRequests: 100,
        windowMs: 60_000,
      },
    },
    ...overrides,
  };
}

async function readResponse(response: Response): Promise<AgentRuntimeProposeResponse> {
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("content-type")).toContain("application/json");
  expect(response.headers.has("access-control-allow-origin")).toBe(false);
  return (await response.json()) as AgentRuntimeProposeResponse;
}

function expectSafeFailure(response: AgentRuntimeProposeResponse, code: string): void {
  expect(response).toMatchObject({
    agentRuntimeProtocolVersion,
    canvasIntentIrVersion,
    timeline: [],
    candidateIntents: [],
    unresolved: [],
    errors: [
      {
        code,
        safeSummary: expect.any(String),
      },
    ],
  });
}

describe("agent handler request guards", () => {
  it.each([
    {
      name: "non-POST method",
      request: () => createRequest({ method: "GET" }),
      code: "agent_method_not_allowed",
      options: {} as Partial<CreateAgentHandlerOptions>,
    },
    {
      name: "non-JSON content type",
      request: () => createRequest({ contentType: "text/plain" }),
      code: "agent_content_type_invalid",
      options: {} as Partial<CreateAgentHandlerOptions>,
    },
    {
      name: "body above the configured byte limit",
      request: () => createRequest({ body: "x".repeat(512) }),
      code: "agent_body_too_large",
      options: {
        requestPolicy: {
          trustedHosts: ["trusted.test"],
          trustedOrigins: ["http://trusted.test"],
          authorizeRequest: () => true,
          bodyLimitBytes: 32,
        },
      } as Partial<CreateAgentHandlerOptions>,
    },
    {
      name: "malformed JSON",
      request: () => createRequest({ body: "{invalid" }),
      code: "agent_request_invalid",
      options: {} as Partial<CreateAgentHandlerOptions>,
    },
    {
      name: "a prompt above the configured character limit",
      request: () => createRequest({ body: createRequestBody({ userPrompt: "x".repeat(41) }) }),
      code: "agent_request_invalid",
      options: {
        requestPolicy: {
          trustedHosts: ["trusted.test"],
          trustedOrigins: ["http://trusted.test"],
          authorizeRequest: () => true,
          promptMaxChars: 40,
        },
      } as Partial<CreateAgentHandlerOptions>,
    },
    {
      name: "a non-record envelope",
      request: () => createRequest({ body: [] }),
      code: "agent_request_invalid",
      options: {} as Partial<CreateAgentHandlerOptions>,
    },
    {
      name: "missing redaction metadata",
      request: () => {
        const body = createRequestBody();
        const context = { ...body.context } as JsonRecord;
        delete context.redaction;
        return createRequest({ body: { ...body, context } });
      },
      code: "agent_request_invalid",
      options: {} as Partial<CreateAgentHandlerOptions>,
    },
    {
      name: "missing budget metadata",
      request: () => {
        const body = createRequestBody();
        const context = { ...body.context } as JsonRecord;
        delete context.budget;
        return createRequest({ body: { ...body, context } });
      },
      code: "agent_request_invalid",
      options: {} as Partial<CreateAgentHandlerOptions>,
    },
    {
      name: "malformed redaction metadata shape",
      request: () => {
        const body = createRequestBody();
        return createRequest({
          body: {
            ...body,
            context: {
              ...body.context,
              redaction: {
                entries: [{ field: "deviceId", action: "mask" }],
                maskedFields: "deviceId",
                omittedFields: [],
              },
            },
          },
        });
      },
      code: "agent_request_invalid",
      options: {} as Partial<CreateAgentHandlerOptions>,
    },
    {
      name: "malformed budget metadata shape",
      request: () => {
        const body = createRequestBody();
        return createRequest({
          body: {
            ...body,
            context: {
              ...body.context,
              budget: {
                ...body.context.budget,
                originalCounts: {},
              },
            },
          },
        });
      },
      code: "agent_request_invalid",
      options: {} as Partial<CreateAgentHandlerOptions>,
    },
    {
      name: "mismatched top-level protocol version",
      request: () =>
        createRequest({
          body: createRequestBody({ agentRuntimeProtocolVersion: 99 as 1 }),
        }),
      code: "agent_runtime_incompatible",
      options: {} as Partial<CreateAgentHandlerOptions>,
    },
    {
      name: "mismatched context protocol version",
      request: () => {
        const body = createRequestBody();
        return createRequest({
          body: {
            ...body,
            context: {
              ...body.context,
              protocol: {
                agentRuntimeProtocolVersion: 99,
                canvasIntentIrVersion,
              },
            },
          },
        });
      },
      code: "agent_runtime_incompatible",
      options: {} as Partial<CreateAgentHandlerOptions>,
    },
    {
      name: "untrusted host and origin",
      request: () =>
        createRequest({
          url: "http://untrusted.test/api/agent/propose",
          origin: "http://untrusted.test",
        }),
      code: "agent_request_untrusted_host",
      options: {} as Partial<CreateAgentHandlerOptions>,
    },
    {
      name: "an untrusted origin",
      request: () => createRequest({ origin: "http://untrusted.test" }),
      code: "agent_request_untrusted_origin",
      options: {} as Partial<CreateAgentHandlerOptions>,
    },
  ])("rejects $name without calling the provider", async ({ request, code, options }) => {
    const provider = createProvider();
    const handler = createAgentHandler(createOptions(provider.adapter, options));

    const response = await readResponse(await handler(request()));

    expectSafeFailure(response, code);
    expect(provider.propose).not.toHaveBeenCalled();
  });

  it("fails closed in production when no authorization hook is configured", async () => {
    const provider = createProvider();
    const handler = createAgentHandler(
      createOptions(provider.adapter, {
        requestPolicy: {
          trustedHosts: ["trusted.test"],
          trustedOrigins: ["http://trusted.test"],
        },
      }),
    );

    const response = await readResponse(await handler(createRequest()));

    expectSafeFailure(response, "agent_unauthorized");
    expect(provider.propose).not.toHaveBeenCalled();
  });

  it("fails closed when an authorization hook returns a non-boolean truthy value", async () => {
    const provider = createProvider();
    const handler = createAgentHandler(
      createOptions(provider.adapter, {
        requestPolicy: {
          trustedHosts: ["trusted.test"],
          trustedOrigins: ["http://trusted.test"],
          authorizeRequest: () => ({ authorized: false }) as unknown as boolean,
        },
      }),
    );

    const response = await readResponse(await handler(createRequest()));

    expectSafeFailure(response, "agent_unauthorized");
    expect(provider.propose).not.toHaveBeenCalled();
  });

  it("uses a bounded per-process rate bucket without trusting forwarded headers", async () => {
    const provider = createProvider();
    const handler = createAgentHandler(
      createOptions(provider.adapter, {
        requestPolicy: {
          trustedHosts: ["trusted.test"],
          trustedOrigins: ["http://trusted.test"],
          authorizeRequest: () => true,
          rateLimit: {
            maxRequests: 1,
            windowMs: 60_000,
            maxEntries: 1,
          },
        },
      }),
    );

    await readResponse(
      await handler(createRequest({ headers: { "x-forwarded-for": "10.0.0.1" } })),
    );
    const second = await readResponse(
      await handler(createRequest({ headers: { "x-forwarded-for": "203.0.113.7" } })),
    );

    expectSafeFailure(second, "agent_rate_limited");
    expect(provider.propose).toHaveBeenCalledTimes(1);
  });
});

describe("agent handler provider boundary", () => {
  it("rejects a throwing prompt redactor before provider invocation", async () => {
    const provider = createProvider();
    const handler = createAgentHandler(
      createOptions(provider.adapter, {
        promptRedactor: () => {
          throw new Error("PROMPT_REDACTOR_SECRET");
        },
      }),
    );

    const response = await readResponse(await handler(createRequest()));

    expectSafeFailure(response, "agent_prompt_redaction_failed");
    expect(JSON.stringify(response)).not.toContain("PROMPT_REDACTOR_SECRET");
    expect(provider.propose).not.toHaveBeenCalled();
  });

  it("authorizes, redacts, then invokes the provider with only a redacted prompt and safe context", async () => {
    const order: string[] = [];
    const provider = createProvider();
    provider.propose.mockImplementation(async (input) => {
      order.push("provider");
      expect(input.redactedPrompt).toBe("MASKED_PROMPT");
      expect(input).toEqual({
        redactedPrompt: "MASKED_PROMPT",
        safeContext: createSafeContext(),
        locale: "en-US",
        agentRuntimeProtocolVersion,
        canvasIntentIrVersion,
      });
      return createSuccessResult();
    });
    const authorizeRequest = vi.fn(() => {
      order.push("authorize");
      return true;
    });
    const promptRedactor = vi.fn(() => {
      order.push("redact");
      return "MASKED_PROMPT";
    });
    const handler = createAgentHandler(
      createOptions(provider.adapter, {
        requestPolicy: {
          trustedHosts: ["trusted.test"],
          trustedOrigins: ["http://trusted.test"],
          authorizeRequest,
        },
        promptRedactor,
      }),
    );

    const response = await readResponse(await handler(createRequest()));

    expect(order).toEqual(["authorize", "redact", "provider"]);
    expect(response.errors).toEqual([]);
    expect(response.candidateIntents).toEqual(createSuccessResult().candidateIntents);
  });

  it("uses default and host redaction without exposing raw sentinels in responses or diagnostics", async () => {
    const logger = vi.fn<(event: SafeDiagnosticEvent) => void>();
    const diagnostics = vi.fn<(event: SafeDiagnosticEvent) => void>();
    const provider = createProvider({
      timeline: [
        {
          id: "unsafe-timeline",
          phase: "provider_call",
          status: "completed",
          safeSummary: `${rawPrompt} ${providerSentinel} ${reasoningSentinel}`,
        } as AgentProviderResult["timeline"][number],
      ],
      candidateIntents: createSuccessResult().candidateIntents,
      unresolved: [
        {
          code: "provider_unresolved",
          safeSummary: `${contextSentinel} ${providerSentinel}`,
        },
      ],
      errors: [
        {
          code: "provider_request_failed",
          safeSummary: `${apiKeySentinel} ${reasoningSentinel}`,
        },
      ],
    });
    const handler = createAgentHandler(
      createOptions(provider.adapter, {
        logger,
        diagnostics,
        createCorrelationId: () => "server-correlation-1",
      }),
    );

    const response = await readResponse(await handler(createRequest()));
    const sentinels = [
      rawPrompt,
      contextSentinel,
      providerSentinel,
      reasoningSentinel,
      apiKeySentinel,
      authorizationSentinel,
      clientCorrelationId,
    ];

    expect(provider.propose.mock.calls[0]?.[0]?.redactedPrompt).not.toContain(
      "DEVICE_SENTINEL_2a93",
    );
    expect(provider.propose.mock.calls[0]?.[0]?.redactedPrompt).not.toContain("SITE_SENTINEL_b0d7");
    expect(provider.propose.mock.calls[0]?.[0]?.redactedPrompt).not.toContain(
      "ASSET_SENTINEL_f8a1",
    );
    for (const sentinel of sentinels) {
      expect(JSON.stringify(response)).not.toContain(sentinel);
      expect(JSON.stringify(logger.mock.calls)).not.toContain(sentinel);
      expect(JSON.stringify(diagnostics.mock.calls)).not.toContain(sentinel);
    }
    expect(JSON.stringify(response)).not.toContain("server-correlation-1");
  });

  it("preserves a configured provider-not-configured result in the core envelope", async () => {
    const provider = createProvider({
      timeline: [],
      candidateIntents: [],
      unresolved: [],
      errors: [
        {
          code: "agent_not_configured",
          safeSummary: "A raw provider key should not be copied here.",
        },
      ],
    });
    const handler = createAgentHandler(createOptions(provider.adapter));

    const response = await readResponse(await handler(createRequest()));

    expect(response).toMatchObject({
      agentRuntimeProtocolVersion,
      canvasIntentIrVersion,
      errors: [
        {
          code: "agent_not_configured",
          safeSummary: expect.any(String),
        },
      ],
    });
    expect(provider.propose).toHaveBeenCalledTimes(1);
  });

  it("maps provider throws to a safe response and never logs raw request material", async () => {
    const logger = vi.fn<(event: SafeDiagnosticEvent) => void>();
    const provider = createProvider();
    provider.propose.mockRejectedValue(
      new Error(
        `${rawPrompt} ${contextSentinel} ${providerSentinel} ${reasoningSentinel} ${apiKeySentinel} ${authorizationSentinel}`,
      ),
    );
    const handler = createAgentHandler(createOptions(provider.adapter, { logger }));

    const response = await readResponse(
      await handler(createRequest({ headers: { authorization: authorizationSentinel } })),
    );

    expectSafeFailure(response, "provider_unavailable");
    for (const sentinel of [
      rawPrompt,
      contextSentinel,
      providerSentinel,
      reasoningSentinel,
      apiKeySentinel,
      authorizationSentinel,
      clientCorrelationId,
    ]) {
      expect(JSON.stringify(response)).not.toContain(sentinel);
      expect(JSON.stringify(logger.mock.calls)).not.toContain(sentinel);
    }
  });

  it("rejects malformed or unsafe provider output without copying its payload into diagnostics", async () => {
    const logger = vi.fn<(event: SafeDiagnosticEvent) => void>();
    const provider = createProvider({
      timeline: [],
      candidateIntents: [],
      unresolved: [],
      errors: [],
      rawProviderResponse: providerSentinel,
    } as unknown as AgentProviderResult);
    const handler = createAgentHandler(createOptions(provider.adapter, { logger }));

    const response = await readResponse(await handler(createRequest()));

    expectSafeFailure(response, "provider_invalid_response");
    expect(JSON.stringify(response)).not.toContain(providerSentinel);
    expect(JSON.stringify(logger.mock.calls)).not.toContain(providerSentinel);
  });

  it("drops a valid-shaped candidate when it echoes the raw prompt", async () => {
    const provider = createProvider({
      timeline: [],
      candidateIntents: [
        {
          kind: "set_node_text",
          nodeId: "node-1",
          text: rawPrompt,
        },
      ],
      unresolved: [],
      errors: [],
    });
    const handler = createAgentHandler(createOptions(provider.adapter));

    const response = await readResponse(await handler(createRequest()));

    expect(response.candidateIntents).toEqual([]);
    expect(response.unresolved).toEqual([
      {
        code: "provider_invalid_candidate",
        safeSummary: "A provider proposal was ignored because it was invalid.",
      },
    ]);
    expect(JSON.stringify(response)).not.toContain(rawPrompt);
  });

  it("allows a raw prompt only in an explicit localhost development demo and still hides it downstream", async () => {
    const provider = createProvider();
    const logger = vi.fn<(event: SafeDiagnosticEvent) => void>();
    const handler = createAgentHandler({
      provider: provider.adapter,
      logger,
      requestPolicy: {
        environment: "development",
        localDemo: {
          enabled: true,
          allowUnauthenticatedDev: true,
          allowRawPromptForDemo: true,
        },
      },
    });
    const request = createRequest({
      url: "http://localhost:5173/api/agent/propose",
      origin: "http://localhost:5173",
    });

    const response = await readResponse(await handler(request, { remoteAddress: "127.0.0.1" }));

    expect(provider.propose.mock.calls[0]?.[0]?.redactedPrompt).toBe(rawPrompt);
    expect(JSON.stringify(response)).not.toContain(rawPrompt);
    expect(JSON.stringify(logger.mock.calls)).not.toContain(rawPrompt);
  });

  it("does not honor localhost demo headers from a non-loopback peer", async () => {
    const provider = createProvider();
    const handler = createAgentHandler({
      provider: provider.adapter,
      requestPolicy: {
        environment: "development",
        localDemo: {
          enabled: true,
          allowUnauthenticatedDev: true,
          allowRawPromptForDemo: true,
        },
      },
    });

    const response = await readResponse(
      await handler(
        createRequest({
          url: "http://localhost:5173/api/agent/propose",
          origin: "http://localhost:5173",
        }),
        { remoteAddress: "198.51.100.20" },
      ),
    );

    expectSafeFailure(response, "agent_unauthorized");
    expect(provider.propose).not.toHaveBeenCalled();
  });

  it("forwards a trusted request cancellation signal to the provider", async () => {
    const provider = createProvider();
    const controller = new AbortController();
    const handler = createAgentHandler(createOptions(provider.adapter));

    await readResponse(await handler(createRequest(), { signal: controller.signal }));

    expect(provider.propose.mock.calls[0]?.[0]?.signal).toBe(controller.signal);
  });

  it("does not enable the unauthenticated or raw-prompt demo bypass outside explicit localhost development", async () => {
    const provider = createProvider();
    const handler = createAgentHandler({
      provider: provider.adapter,
      requestPolicy: {
        environment: "production",
        localDemo: {
          enabled: true,
          allowUnauthenticatedDev: true,
          allowRawPromptForDemo: true,
        },
      },
    });

    const response = await readResponse(
      await handler(
        createRequest({
          url: "http://localhost:5173/api/agent/propose",
          origin: "http://localhost:5173",
        }),
      ),
    );

    expectSafeFailure(response, "agent_unauthorized");
    expect(provider.propose).not.toHaveBeenCalled();
  });

  it("does not treat a non-local development origin as an unauthenticated demo", async () => {
    const provider = createProvider();
    const handler = createAgentHandler({
      provider: provider.adapter,
      requestPolicy: {
        environment: "development",
        localDemo: {
          enabled: true,
          allowUnauthenticatedDev: true,
        },
      },
    });

    const response = await readResponse(
      await handler(
        createRequest({
          url: "http://untrusted.test/api/agent/propose",
          origin: "http://untrusted.test",
        }),
      ),
    );

    expectSafeFailure(response, "agent_unauthorized");
    expect(provider.propose).not.toHaveBeenCalled();
  });
});
