import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import { describe, expect, it, vi } from "vitest";

import type { ViteDevServer } from "vite";

import type { AgentHandler } from "../server/agentHandler";
import { createViteAgentPlugin } from "../server/viteAgentPlugin";

type ConnectMiddleware = (
  request: IncomingMessage,
  response: ServerResponse,
  next: (error?: unknown) => void,
) => void;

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

function registerMiddleware(plugin: ReturnType<typeof createViteAgentPlugin>): {
  middleware: ConnectMiddleware;
  registrations: () => number;
} {
  let registeredMiddleware: ConnectMiddleware | undefined;
  let registrationCount = 0;
  const viteServer = {
    middlewares: {
      use(middleware: ConnectMiddleware): void {
        registrationCount += 1;
        registeredMiddleware = middleware;
      },
    },
  } as unknown as ViteDevServer;

  if (typeof plugin.configureServer !== "function") {
    throw new Error("The Vite plugin did not expose configureServer.");
  }
  const configureServer = plugin.configureServer as (server: ViteDevServer) => void;
  configureServer(viteServer);
  if (registeredMiddleware === undefined) {
    throw new Error("The Vite plugin did not register a middleware.");
  }

  return {
    middleware: registeredMiddleware,
    registrations: () => registrationCount,
  };
}

async function withMiddlewareServer<T>(
  middleware: ConnectMiddleware,
  run: (origin: string, nextCalls: () => number) => Promise<T>,
): Promise<T> {
  let nextCallCount = 0;
  const server = createServer((request, response) => {
    middleware(request, response, () => {
      nextCallCount += 1;
      response.statusCode = 204;
      response.end();
    });
  });
  const origin = await listen(server);

  try {
    return await run(origin, () => nextCallCount);
  } finally {
    await close(server);
  }
}

describe("Vite agent plugin", () => {
  it("registers only a configureServer middleware, delegates the configured endpoint, and calls next for unrelated paths", async () => {
    let received: { method: string; path: string; body: string } | undefined;
    const handler = vi.fn<AgentHandler>(async (request) => {
      received = {
        method: request.method,
        path: new URL(request.url).pathname,
        body: await request.text(),
      };
      return new Response('{"delegated":true}', {
        status: 201,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "x-agent-host": "injected-handler",
        },
      });
    });
    const plugin = createViteAgentPlugin({
      handler,
      endpoint: "/internal/agent-propose",
    });
    const { middleware, registrations } = registerMiddleware(plugin);

    expect(registrations()).toBe(1);
    expect(plugin.configurePreviewServer).toBeUndefined();

    await withMiddlewareServer(middleware, async (origin, nextCalls) => {
      const unrelated = await fetch(`${origin}/assets/application.js`);
      expect(unrelated.status).toBe(204);
      expect(handler).not.toHaveBeenCalled();
      expect(nextCalls()).toBe(1);

      const proposal = await fetch(`${origin}/internal/agent-propose?attempt=1`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: '{"proposal":true}',
      });
      expect(proposal.status).toBe(201);
      expect(proposal.headers.get("x-agent-host")).toBe("injected-handler");
      await expect(proposal.text()).resolves.toBe('{"delegated":true}');
      expect(nextCalls()).toBe(1);
    });

    expect(handler).toHaveBeenCalledTimes(1);
    expect(received).toEqual({
      method: "POST",
      path: "/internal/agent-propose",
      body: '{"proposal":true}',
    });
  });
});
