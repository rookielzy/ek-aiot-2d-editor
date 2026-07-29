import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { z } from "zod";

import {
  PlanningSessionError,
  type createPlanningSessionService,
} from "../sessions/planning-session.js";
import { parseAgentTurnRequest } from "./request-schema.js";

type PlanningSessionService = ReturnType<typeof createPlanningSessionService>;

export interface AgentAuthAdapter {
  authenticate(request: IncomingMessage): Promise<boolean>;
}

class HttpRequestError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function readJson(request: IncomingMessage, maximumBytes: number): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
    size += buffer.byteLength;
    if (size > maximumBytes) throw new HttpRequestError(413, "Request body is too large");
    chunks.push(buffer);
  }
  if (size === 0) throw new HttpRequestError(400, "Request body is required");
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw new HttpRequestError(400, "Request body must be valid JSON");
  }
}

function json(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

function writeSse(response: ServerResponse, event: { readonly stage: string }): void {
  response.write(`event: ${event.stage}\ndata: ${JSON.stringify(event)}\n\n`);
}

function errorResponse(response: ServerResponse, error: unknown): void {
  if (error instanceof PlanningSessionError) {
    json(response, error.httpStatus, { error: { code: error.code, message: error.message } });
    return;
  }
  if (error instanceof HttpRequestError) {
    json(response, error.status, { error: { code: "INVALID_REQUEST", message: error.message } });
    return;
  }
  if (error instanceof z.ZodError) {
    json(response, 400, {
      error: { code: "INVALID_REQUEST", message: "Request contract is invalid" },
    });
    return;
  }
  json(response, 500, {
    error: { code: "INTERNAL_ERROR", message: "Agent server request failed" },
  });
}

export function createAgentHttpServer(options: {
  readonly sessions: PlanningSessionService;
  readonly auth?: AgentAuthAdapter;
  readonly maximumBodyBytes?: number;
}): Server {
  return createServer(async (request, response) => {
    try {
      if (options.auth && !(await options.auth.authenticate(request))) {
        json(response, 401, {
          error: { code: "UNAUTHORIZED", message: "Authentication required" },
        });
        return;
      }
      const url = new URL(request.url ?? "/", "http://agent.local");
      if (request.method === "GET" && url.pathname === "/health") {
        json(response, 200, { status: "ok" });
        return;
      }
      const cancelMatch = /^\/agent\/sessions\/([^/]+)\/cancel$/.exec(url.pathname);
      if (request.method === "POST" && cancelMatch) {
        const sessionId = decodeURIComponent(cancelMatch[1] ?? "");
        const cancelled = options.sessions.cancelSession(sessionId);
        json(response, cancelled ? 202 : 404, {
          status: cancelled ? "cancellation_requested" : "session_not_active",
        });
        return;
      }
      if (request.method !== "POST" || url.pathname !== "/agent/turns") {
        json(response, 404, { error: { code: "NOT_FOUND", message: "Route not found" } });
        return;
      }
      if (!(request.headers["content-type"] ?? "").toLowerCase().includes("application/json")) {
        throw new HttpRequestError(415, "Content-Type must be application/json");
      }

      const turn = parseAgentTurnRequest(
        await readJson(request, options.maximumBodyBytes ?? 2 * 1024 * 1024),
      );
      const controller = new AbortController();
      request.once("aborted", () => controller.abort());
      response.once("close", () => {
        if (!response.writableEnded) controller.abort();
      });
      const iterator = options.sessions.streamTurn(turn, controller.signal)[Symbol.asyncIterator]();
      const first = await iterator.next();
      response.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });
      if (!first.done) writeSse(response, first.value);
      for await (const event of { [Symbol.asyncIterator]: () => iterator })
        writeSse(response, event);
      response.end();
    } catch (error) {
      if (!response.headersSent) errorResponse(response, error);
      else response.end();
    }
  });
}
