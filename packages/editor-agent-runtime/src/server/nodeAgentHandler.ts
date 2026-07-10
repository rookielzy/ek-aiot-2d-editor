import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import {
  agentRuntimeProtocolVersion,
  canvasIntentIrVersion,
  type AgentRuntimeProposeResponse,
} from "@ek-aiot/2d-editor-core";

import type { AgentHandler } from "./agentHandler";

export type NodeAgentHandler = (
  request: IncomingMessage,
  response: ServerResponse,
) => Promise<void>;

function headersFromNode(headers: IncomingHttpHeaders): Headers {
  const webHeaders = new Headers();
  for (const [name, value] of Object.entries(headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) webHeaders.append(name, item);
    } else {
      webHeaders.set(name, value);
    }
  }
  return webHeaders;
}

function isHttpsRequest(request: IncomingMessage): boolean {
  return "encrypted" in request.socket && request.socket.encrypted === true;
}

function requestUrl(request: IncomingMessage): string {
  const protocol = isHttpsRequest(request) ? "https" : "http";
  const host = request.headers.host ?? "localhost";
  return new URL(request.url ?? "/", `${protocol}://${host}`).toString();
}

function requestAllowsBody(method: string): boolean {
  return method.toUpperCase() !== "GET" && method.toUpperCase() !== "HEAD";
}

function createDisconnectSignal(
  request: IncomingMessage,
  response: ServerResponse,
): {
  signal: AbortSignal;
  dispose(): void;
} {
  const controller = new AbortController();
  const abort = (): void => controller.abort();
  const abortWhenResponseCloses = (): void => {
    if (!response.writableEnded) abort();
  };

  request.once("aborted", abort);
  request.once("error", abort);
  response.once("close", abortWhenResponseCloses);
  if (request.aborted || request.destroyed || response.destroyed) abort();

  return {
    signal: controller.signal,
    dispose(): void {
      request.off("aborted", abort);
      request.off("error", abort);
      response.off("close", abortWhenResponseCloses);
    },
  };
}

function requestFromNode(request: IncomingMessage): Request {
  const method = request.method ?? "GET";
  const init: RequestInit & { duplex?: "half" } = {
    method,
    headers: headersFromNode(request.headers),
  };
  if (requestAllowsBody(method)) {
    init.body = Readable.toWeb(request) as ReadableStream<Uint8Array>;
    init.duplex = "half";
  }
  return new Request(requestUrl(request), init);
}

async function writeWebResponse(params: {
  source: Response;
  destination: ServerResponse;
}): Promise<void> {
  params.destination.statusCode = params.source.status;
  for (const [name, value] of params.source.headers) {
    params.destination.setHeader(name, value);
  }
  if (params.source.body === null) {
    params.destination.end();
    return;
  }
  await pipeline(
    Readable.fromWeb(params.source.body as unknown as import("node:stream/web").ReadableStream),
    params.destination,
  );
}

function safeFailureBody(): AgentRuntimeProposeResponse {
  return {
    agentRuntimeProtocolVersion,
    canvasIntentIrVersion,
    timeline: [],
    candidateIntents: [],
    unresolved: [],
    errors: [
      {
        code: "agent_runtime_unavailable",
        safeSummary: "Agent runtime is unavailable.",
        retryable: true,
      },
    ],
  };
}

function writeSafeFailure(response: ServerResponse): void {
  if (response.writableEnded || response.destroyed) return;
  if (response.headersSent) {
    response.destroy();
    return;
  }
  try {
    response.statusCode = 500;
    response.setHeader("cache-control", "no-store");
    response.setHeader("content-type", "application/json; charset=utf-8");
    response.end(JSON.stringify(safeFailureBody()));
  } catch {
    response.destroy();
  }
}

/**
 * Bridges Node's HTTP streams to the framework-neutral Web Request/Response handler.
 * The direct socket address is the only peer-address signal passed to request policy.
 */
export function createNodeAgentHandler(handler: AgentHandler): NodeAgentHandler {
  return async (request, response): Promise<void> => {
    const disconnect = createDisconnectSignal(request, response);
    try {
      const webResponse = await handler(requestFromNode(request), {
        remoteAddress: request.socket.remoteAddress,
        signal: disconnect.signal,
      });
      await writeWebResponse({ source: webResponse, destination: response });
    } catch {
      writeSafeFailure(response);
    } finally {
      disconnect.dispose();
    }
  };
}
