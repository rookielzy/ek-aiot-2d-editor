import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { describe, expect, it, vi } from "vitest";

import {
  agentRuntimeProtocolVersion,
  canvasIntentIrVersion,
  type AgentCanvasContext,
  type AgentRuntimeProposeRequest,
} from "@ek-aiot/2d-editor-core";

import { createAgentHandler, type AgentHandler } from "../server/agentHandler";
import { createNodeAgentHandler, type NodeAgentHandler } from "../server/nodeAgentHandler";
import type { AgentProviderAdapter } from "../provider/types";

function createProposalRequest(): AgentRuntimeProposeRequest {
  const context: AgentCanvasContext = {
    protocol: {
      agentRuntimeProtocolVersion,
      canvasIntentIrVersion,
    },
    target: {
      kind: "selection",
      requestedNodeIds: [],
      missingNodeIds: [],
    },
    writableNodes: [],
    readonlyNodes: [],
    affectedPipes: [],
    materials: [],
    extraContext: [],
    redaction: {
      entries: [],
      maskedFields: [],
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
      totalChars: 0,
      truncatedByCharBudget: false,
    },
    warnings: [],
    skipped: [],
  };

  return {
    agentRuntimeProtocolVersion,
    canvasIntentIrVersion,
    userPrompt: "Arrange the selected equipment.",
    promptMetadata: {
      locale: "en-US",
      source: "host",
    },
    context,
  };
}

async function listen(server: Server): Promise<string> {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  const address = server.address() as AddressInfo | null;
  if (address === null) throw new Error("The test server did not expose an address.");
  return `http://127.0.0.1:${address.port}`;
}

async function close(server: Server): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error === undefined ? resolve() : reject(error)));
  });
}

async function withNodeServer<T>(
  createHandler: (origin: string) => NodeAgentHandler,
  run: (origin: string) => Promise<T>,
): Promise<T> {
  const server = createServer();
  const origin = await listen(server);
  const handler = createHandler(origin);
  server.on("request", (request, response) => {
    void handler(request, response);
  });

  try {
    return await run(origin);
  } finally {
    await close(server);
  }
}

describe("Node agent handler", () => {
  it("forwards method, URL, headers, body, direct socket address, and the Web response", async () => {
    let seenBody: string | undefined;
    const handler = vi.fn<AgentHandler>(async (request, context) => {
      expect(request.method).toBe("POST");
      expect(new URL(request.url).pathname).toBe("/api/agent/propose");
      expect(request.headers.get("x-agent-request")).toBe("preserved");
      expect(context?.remoteAddress).toMatch(/127\.0\.0\.1$/);
      seenBody = await request.text();
      return new Response('{"safe":true}', {
        status: 202,
        headers: {
          "cache-control": "no-store",
          "content-type": "application/json; charset=utf-8",
          "x-agent-result": "sanitized",
        },
      });
    });

    await withNodeServer(
      () => createNodeAgentHandler(handler),
      async (origin) => {
        const response = await fetch(`${origin}/api/agent/propose`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-agent-request": "preserved",
          },
          body: '{"request":"body"}',
        });

        expect(response.status).toBe(202);
        expect(response.headers.get("cache-control")).toBe("no-store");
        expect(response.headers.get("x-agent-result")).toBe("sanitized");
        await expect(response.text()).resolves.toBe('{"safe":true}');
      },
    );

    expect(handler).toHaveBeenCalledTimes(1);
    expect(seenBody).toBe('{"request":"body"}');
  });

  it("uses the shared handler for valid local requests and preserves its direct-address context", async () => {
    const propose = vi.fn<AgentProviderAdapter["propose"]>().mockResolvedValue({
      timeline: [],
      candidateIntents: [],
      unresolved: [],
      errors: [],
    });
    let remoteAddress: string | undefined;

    await withNodeServer(
      (origin) =>
        createNodeAgentHandler(
          createAgentHandler({
            provider: { propose },
            requestPolicy: {
              trustedHosts: ["127.0.0.1"],
              trustedOrigins: [origin],
              authorizeRequest: (_request, context) => {
                remoteAddress = context.remoteAddress;
                return true;
              },
            },
          }),
        ),
      async (origin) => {
        const response = await fetch(`${origin}/api/agent/propose`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin,
          },
          body: JSON.stringify(createProposalRequest()),
        });

        await expect(response.json()).resolves.toMatchObject({
          agentRuntimeProtocolVersion,
          canvasIntentIrVersion,
          errors: [],
        });
      },
    );

    expect(remoteAddress).toMatch(/127\.0\.0\.1$/);
    expect(propose).toHaveBeenCalledTimes(1);
  });

  it("aborts the handler context when the client disconnects", async () => {
    let startHandler: (() => void) | undefined;
    let observeAbort: (() => void) | undefined;
    const handlerStarted = new Promise<void>((resolve) => {
      startHandler = resolve;
    });
    const handlerAborted = new Promise<void>((resolve) => {
      observeAbort = resolve;
    });
    const handler = vi.fn<AgentHandler>(async (_request, context) => {
      startHandler?.();
      await new Promise<void>((resolve) => {
        if (context?.signal?.aborted) {
          resolve();
          return;
        }
        context?.signal?.addEventListener("abort", () => resolve(), { once: true });
      });
      observeAbort?.();
      return new Response(null, { status: 204 });
    });

    await withNodeServer(
      () => createNodeAgentHandler(handler),
      async (origin) => {
        const controller = new AbortController();
        const pendingResponse = fetch(`${origin}/api/agent/propose`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{}",
          signal: controller.signal,
        }).catch(() => undefined);

        await handlerStarted;
        controller.abort();
        await pendingResponse;
        await handlerAborted;
      },
    );

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("maps bridge exceptions to a safe HTTP response without exposing the error", async () => {
    const handler = vi.fn<AgentHandler>().mockRejectedValue(new Error("NODE_BRIDGE_SECRET"));

    await withNodeServer(
      () => createNodeAgentHandler(handler),
      async (origin) => {
        const response = await fetch(`${origin}/api/agent/propose`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{}",
        });

        expect(response.status).toBe(500);
        expect(response.headers.get("cache-control")).toBe("no-store");
        const body = await response.json();
        expect(body).toMatchObject({
          errors: [{ code: "agent_runtime_unavailable" }],
        });
        expect(JSON.stringify(body)).not.toContain("NODE_BRIDGE_SECRET");
      },
    );
  });

  it("returns shared handler guard failures without invoking the provider", async () => {
    const propose = vi.fn<AgentProviderAdapter["propose"]>().mockResolvedValue({
      timeline: [],
      candidateIntents: [],
      unresolved: [],
      errors: [],
    });

    await withNodeServer(
      (origin) =>
        createNodeAgentHandler(
          createAgentHandler({
            provider: { propose },
            requestPolicy: {
              trustedHosts: ["127.0.0.1"],
              trustedOrigins: [origin],
              authorizeRequest: () => true,
            },
          }),
        ),
      async (origin) => {
        const methodFailure = await fetch(`${origin}/api/agent/propose`, {
          headers: { origin },
        });
        await expect(methodFailure.json()).resolves.toMatchObject({
          errors: [{ code: "agent_method_not_allowed" }],
        });

        const originFailure = await fetch(`${origin}/api/agent/propose`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://untrusted.example",
          },
          body: JSON.stringify(createProposalRequest()),
        });
        await expect(originFailure.json()).resolves.toMatchObject({
          errors: [{ code: "agent_request_untrusted_origin" }],
        });
      },
    );

    expect(propose).not.toHaveBeenCalled();
  });
});
