import type { IncomingMessage, ServerResponse } from "node:http";

import { redactEditorDocumentForAgent, redactSensitiveData, redactSensitiveText } from "./auditLog";
import { runEditorAgent, runEditorAgentStream, type RunEditorAgentOptions } from "./editorAgent";
import type { PlaygroundAgentResponse, PlaygroundAgentStreamEvent } from "../types";
import { createAgentErrorResponse } from "../types";

export interface PlaygroundAgentEndpointResult {
  status: number;
  headers: Record<string, string>;
  body: PlaygroundAgentResponse;
}

export interface PlaygroundAgentStreamEndpointResult {
  status: number;
  headers: Record<string, string>;
  events: PlaygroundAgentStreamEvent[];
}

export interface HandlePlaygroundAgentEndpointInput {
  method: string | undefined;
  bodyText: string;
  runAgent?: typeof runEditorAgent;
  runOptions?: RunEditorAgentOptions;
  maxBodyBytes?: number;
}

export interface HandlePlaygroundAgentStreamEndpointInput {
  method: string | undefined;
  bodyText: string;
  headers?: Record<string, string | string[] | undefined>;
  runAgentStream?: typeof runEditorAgentStream;
  runOptions?: RunEditorAgentOptions;
  maxBodyBytes?: number;
}

export interface SendPlaygroundAgentNodeResponseOptions {
  runOptions?: RunEditorAgentOptions;
  maxBodyBytes?: number;
}

const DEFAULT_MAX_BODY_BYTES = 256 * 1024;
const STREAM_HEADERS = {
  "content-type": "application/x-ndjson; charset=utf-8",
  "cache-control": "no-cache",
  "x-accel-buffering": "no",
};

function redactAgentResponse(body: PlaygroundAgentResponse): PlaygroundAgentResponse {
  const redacted = redactSensitiveData(body) as PlaygroundAgentResponse;
  if (body.ok && redacted.ok && body.proposal?.candidateDocument && redacted.proposal) {
    redacted.proposal = {
      ...redacted.proposal,
      candidateDocument: redactEditorDocumentForAgent(body.proposal.candidateDocument),
    };
  }
  return redacted;
}

function jsonResult(status: number, body: PlaygroundAgentResponse): PlaygroundAgentEndpointResult {
  return {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
    body: redactAgentResponse(body),
  };
}

function streamResult(
  status: number,
  events: PlaygroundAgentStreamEvent[],
): PlaygroundAgentStreamEndpointResult {
  return {
    status,
    headers: STREAM_HEADERS,
    events: events.map((event) => redactAgentStreamEvent(event)),
  };
}

function streamErrorResult(
  status: number,
  body: PlaygroundAgentResponse,
): PlaygroundAgentStreamEndpointResult {
  return streamResult(status, [createStreamTerminalEvent(body)]);
}

function createStreamTerminalEvent(response: PlaygroundAgentResponse): PlaygroundAgentStreamEvent {
  if (response.ok) return { type: "final", response };
  return { type: "error", response };
}

function redactAgentStreamEvent(event: PlaygroundAgentStreamEvent): PlaygroundAgentStreamEvent {
  if (event.type === "final") {
    return createStreamTerminalEvent(redactAgentResponse(event.response));
  }

  if (event.type === "error") {
    return createStreamTerminalEvent(redactAgentResponse(event.response));
  }

  const redacted = redactSensitiveData(event) as PlaygroundAgentStreamEvent;
  if (redacted.type === "text_delta" || redacted.type === "reasoning_delta") {
    return {
      ...redacted,
      text: redactSensitiveText(redacted.text),
    };
  }

  if (redacted.type === "tool_result" && redacted.errorSummary) {
    return {
      ...redacted,
      errorSummary: redactSensitiveText(redacted.errorSummary),
    };
  }

  return redacted;
}

function readHeaderValue(
  headers: Record<string, string | string[] | undefined> | undefined,
  key: string,
): string | undefined {
  if (!headers) return undefined;
  const value = headers[key] ?? headers[key.toLowerCase()];
  if (Array.isArray(value)) return value.join(",");
  return value;
}

function supportsReasoningStreamEvents(
  headers: Record<string, string | string[] | undefined> | undefined,
): boolean {
  const value = readHeaderValue(headers, "x-playground-agent-stream");
  if (!value) return false;
  return value
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .includes("reasoning_delta");
}

function filterAgentStreamEvent(
  event: PlaygroundAgentStreamEvent,
  options: { supportsReasoningDelta: boolean },
): PlaygroundAgentStreamEvent | null {
  if (event.type === "reasoning_delta" && !options.supportsReasoningDelta) return null;
  return event;
}

function serializeStreamEvent(event: PlaygroundAgentStreamEvent): string {
  return `${JSON.stringify(redactAgentStreamEvent(event))}\n`;
}

function validateEndpointRequest(
  input: {
    method: string | undefined;
    bodyText: string;
    maxBodyBytes?: number;
  },
  path: "/api/agent" | "/api/agent/stream",
): { ok: true; parsed: unknown } | { ok: false; status: number; body: PlaygroundAgentResponse } {
  if (input.method !== "POST") {
    return {
      ok: false,
      status: 405,
      body: createAgentErrorResponse("method_not_allowed", `Use POST for ${path}.`),
    };
  }

  const maxBodyBytes = input.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  if (Buffer.byteLength(input.bodyText, "utf8") > maxBodyBytes) {
    return {
      ok: false,
      status: 413,
      body: createAgentErrorResponse("payload_too_large", "Agent request body is too large."),
    };
  }

  try {
    return { ok: true, parsed: JSON.parse(input.bodyText) };
  } catch {
    return {
      ok: false,
      status: 400,
      body: createAgentErrorResponse("invalid_request", "Invalid JSON body."),
    };
  }
}

export async function handlePlaygroundAgentEndpoint(
  input: HandlePlaygroundAgentEndpointInput,
): Promise<PlaygroundAgentEndpointResult> {
  const validation = validateEndpointRequest(input, "/api/agent");
  if (!validation.ok) return jsonResult(validation.status, validation.body);

  const runAgent = input.runAgent ?? runEditorAgent;
  const response = await runAgent(validation.parsed, input.runOptions);
  const status = response.ok ? 200 : response.error.code === "agent_not_configured" ? 503 : 400;
  return jsonResult(status, response);
}

export async function handlePlaygroundAgentStreamEndpoint(
  input: HandlePlaygroundAgentStreamEndpointInput,
): Promise<PlaygroundAgentStreamEndpointResult> {
  const validation = validateEndpointRequest(input, "/api/agent/stream");
  if (!validation.ok) return streamErrorResult(validation.status, validation.body);

  const events: PlaygroundAgentStreamEvent[] = [];
  const runAgentStream = input.runAgentStream ?? runEditorAgentStream;
  const supportsReasoningDelta = supportsReasoningStreamEvents(input.headers);
  for await (const event of runAgentStream(validation.parsed, input.runOptions)) {
    const filteredEvent = filterAgentStreamEvent(event, { supportsReasoningDelta });
    if (filteredEvent) events.push(filteredEvent);
  }

  return streamResult(200, events);
}

export function readNodeRequestBody(
  request: IncomingMessage,
  maxBodyBytes = DEFAULT_MAX_BODY_BYTES,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    request.on("data", (chunk: Buffer) => {
      totalBytes += chunk.byteLength;
      if (totalBytes > maxBodyBytes) {
        reject(new Error("payload_too_large"));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("error", reject);
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
  });
}

export async function sendPlaygroundAgentNodeResponse(
  request: IncomingMessage,
  response: ServerResponse,
  options: SendPlaygroundAgentNodeResponseOptions = {},
): Promise<void> {
  try {
    const bodyText = await readNodeRequestBody(request, options.maxBodyBytes);
    const result = await handlePlaygroundAgentEndpoint({
      method: request.method,
      bodyText,
      runOptions: options.runOptions,
      maxBodyBytes: options.maxBodyBytes,
    });
    response.statusCode = result.status;
    for (const [key, value] of Object.entries(result.headers)) {
      response.setHeader(key, value);
    }
    response.end(JSON.stringify(result.body));
  } catch (error) {
    const code = error instanceof Error ? error.message : "invalid_request";
    const result = jsonResult(
      code === "payload_too_large" ? 413 : 400,
      createAgentErrorResponse(
        code === "payload_too_large" ? "payload_too_large" : "invalid_request",
        code === "payload_too_large"
          ? "Agent request body is too large."
          : "Unable to read agent request body.",
      ),
    );
    response.statusCode = result.status;
    response.setHeader("content-type", result.headers["content-type"]);
    response.end(JSON.stringify(result.body));
  }
}

export async function sendPlaygroundAgentStreamNodeResponse(
  request: IncomingMessage,
  response: ServerResponse,
  options: SendPlaygroundAgentNodeResponseOptions = {},
): Promise<void> {
  try {
    const bodyText = await readNodeRequestBody(request, options.maxBodyBytes);
    const validation = validateEndpointRequest(
      {
        method: request.method,
        bodyText,
        maxBodyBytes: options.maxBodyBytes,
      },
      "/api/agent/stream",
    );

    response.statusCode = validation.ok ? 200 : validation.status;
    for (const [key, value] of Object.entries(STREAM_HEADERS)) {
      response.setHeader(key, value);
    }

    if (!validation.ok) {
      response.end(serializeStreamEvent(createStreamTerminalEvent(validation.body)));
      return;
    }

    const supportsReasoningDelta = supportsReasoningStreamEvents(request.headers);
    for await (const event of runEditorAgentStream(validation.parsed, options.runOptions)) {
      const filteredEvent = filterAgentStreamEvent(event, { supportsReasoningDelta });
      if (filteredEvent) response.write(serializeStreamEvent(filteredEvent));
    }
    response.end();
  } catch (error) {
    const code = error instanceof Error ? error.message : "invalid_request";
    const body = createAgentErrorResponse(
      code === "payload_too_large" ? "payload_too_large" : "invalid_request",
      code === "payload_too_large"
        ? "Agent request body is too large."
        : "Unable to read agent request body.",
    );
    response.statusCode = code === "payload_too_large" ? 413 : 400;
    for (const [key, value] of Object.entries(STREAM_HEADERS)) {
      response.setHeader(key, value);
    }
    response.end(serializeStreamEvent(createStreamTerminalEvent(body)));
  }
}
