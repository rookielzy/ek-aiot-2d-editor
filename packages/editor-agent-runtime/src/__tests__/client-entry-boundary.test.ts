import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, expectTypeOf, it, vi } from "vitest";

import {
  agentRuntimeProtocolVersion,
  canvasIntentIrVersion,
  type AgentCanvasContext,
  type AgentRuntimeClient,
  type AgentRuntimeProposeRequest,
  type AgentRuntimeProposeResponse,
} from "../../../editor-core/src/index";
import { createAgentRuntimeClient } from "../client";
import {
  agentRuntimeProtocolVersion as runtimeAgentRuntimeProtocolVersion,
  canvasIntentIrVersion as runtimeCanvasIntentIrVersion,
} from "../protocol";

const packageRoot = fileURLToPath(new URL("../../", import.meta.url));

function createRequest(): AgentRuntimeProposeRequest {
  return {
    agentRuntimeProtocolVersion,
    canvasIntentIrVersion,
    userPrompt: "Arrange the selected equipment.",
    promptMetadata: {
      locale: "en-US",
      source: "host",
      correlationId: "shell-request-1",
    },
    context: {
      safeContextMarker: "SAFE_CONTEXT_MARKER",
    } as unknown as AgentCanvasContext,
  };
}

function createResponse(): AgentRuntimeProposeResponse {
  return {
    agentRuntimeProtocolVersion,
    canvasIntentIrVersion,
    timeline: [],
    candidateIntents: [],
    unresolved: [],
    errors: [],
  };
}

function expectSafeFailure(value: AgentRuntimeProposeResponse, secret: string): void {
  expect(value).toMatchObject({
    agentRuntimeProtocolVersion,
    canvasIntentIrVersion,
    timeline: [],
    candidateIntents: [],
    unresolved: [],
    errors: [
      {
        code: expect.any(String),
        safeSummary: expect.any(String),
      },
    ],
  });
  expect(JSON.stringify(value)).not.toContain(secret);
}

describe("agent runtime browser client entry", () => {
  it("implements the core client contract and re-exports core protocol identities", () => {
    expectTypeOf<ReturnType<typeof createAgentRuntimeClient>>().toEqualTypeOf<AgentRuntimeClient>();
    expect(runtimeAgentRuntimeProtocolVersion).toBe(agentRuntimeProtocolVersion);
    expect(runtimeCanvasIntentIrVersion).toBe(canvasIntentIrVersion);
  });

  it("posts the untouched core envelope with same-origin credentials and returns JSON unchanged", async () => {
    const response = createResponse();
    const fetchImplementation = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(response), {
        headers: { "content-type": "application/json" },
      }),
    );
    const request = createRequest();
    const client = createAgentRuntimeClient({
      endpoint: "/api/agent/propose",
      fetch: fetchImplementation,
    });

    await expect(client.propose(request)).resolves.toEqual(response);

    expect(fetchImplementation).toHaveBeenCalledTimes(1);
    const [input, init] = fetchImplementation.mock.calls[0] ?? [];
    expect(input).toBe("/api/agent/propose");
    expect(init).toMatchObject({
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
    });
    expect(init?.headers).not.toHaveProperty("authorization");
  });

  it.each([
    {
      name: "an abort",
      fetchResult: () => Promise.reject(new DOMException("CLIENT_ABORT_SECRET", "AbortError")),
      secret: "CLIENT_ABORT_SECRET",
    },
    {
      name: "a network failure",
      fetchResult: () => Promise.reject(new Error("NETWORK_SECRET")),
      secret: "NETWORK_SECRET",
    },
    {
      name: "a non-OK response",
      fetchResult: () =>
        Promise.resolve(
          new Response("HTTP_RESPONSE_SECRET", { status: 503, statusText: "SECRET" }),
        ),
      secret: "HTTP_RESPONSE_SECRET",
    },
    {
      name: "a non-JSON response",
      fetchResult: () =>
        Promise.resolve(
          new Response("NON_JSON_SECRET", {
            headers: { "content-type": "text/plain" },
          }),
        ),
      secret: "NON_JSON_SECRET",
    },
    {
      name: "a JSON payload with a non-JSON content type",
      fetchResult: () =>
        Promise.resolve(
          new Response(JSON.stringify(createResponse()), {
            headers: { "content-type": "text/plain" },
          }),
        ),
      secret: "SAFE_CONTEXT_MARKER",
    },
  ])("maps $name to a sanitized runtime response", async ({ fetchResult, secret }) => {
    const fetchImplementation = vi.fn<typeof fetch>(fetchResult);
    const client = createAgentRuntimeClient({
      endpoint: "/api/agent/propose",
      fetch: fetchImplementation,
    });

    const result = await client.propose(createRequest());

    expectSafeFailure(result, secret);
  });

  it("aborts an injected fetch when the configured timeout expires", async () => {
    const fetchImplementation = vi.fn<typeof fetch>(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("TIMEOUT_SECRET", "AbortError"));
          });
        }),
    );
    const client = createAgentRuntimeClient({
      endpoint: "/api/agent/propose",
      fetch: fetchImplementation,
      timeoutMs: 0,
    });

    const result = await client.propose(createRequest());

    expect(fetchImplementation.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expectSafeFailure(result, "TIMEOUT_SECRET");
  });

  it("keeps the client and protocol source graph browser-safe", () => {
    const files = [
      path.join(packageRoot, "src/client/index.ts"),
      path.join(packageRoot, "src/client/createAgentRuntimeClient.ts"),
      path.join(packageRoot, "src/transport/http.ts"),
      path.join(packageRoot, "src/protocol.ts"),
    ];
    const forbiddenSpecifier =
      /(?:^|\/)(?:server|provider|providers)(?:\/|$)|^node:|^(?:ai|openai|deepseek)$/;

    for (const filePath of files) {
      const source = readFileSync(filePath, "utf8");
      const specifiers = [
        ...source.matchAll(
          /(?:import|export)\s+(?:type\s+)?(?:[^"']*?\s+from\s+)?["']([^"']+)["']/g,
        ),
      ].map((match) => match[1] ?? "");

      expect(specifiers.filter((specifier) => forbiddenSpecifier.test(specifier))).toEqual([]);
      expect(source).not.toContain("process.env");
      expect(source).not.toContain("DEEPSEEK_API_KEY");
    }
  });
});
