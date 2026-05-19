import type { IncomingMessage, ServerResponse } from "node:http";

import { redactEditorDocumentForAgent, redactSensitiveData } from "./auditLog";
import { runEditorAgent, type RunEditorAgentOptions } from "./editorAgent";
import type { PlaygroundAgentResponse } from "../types";
import { createAgentErrorResponse } from "../types";

export interface PlaygroundAgentEndpointResult {
  status: number;
  headers: Record<string, string>;
  body: PlaygroundAgentResponse;
}

export interface HandlePlaygroundAgentEndpointInput {
  method: string | undefined;
  bodyText: string;
  runAgent?: typeof runEditorAgent;
  runOptions?: RunEditorAgentOptions;
  maxBodyBytes?: number;
}

export interface SendPlaygroundAgentNodeResponseOptions {
  runOptions?: RunEditorAgentOptions;
  maxBodyBytes?: number;
}

const DEFAULT_MAX_BODY_BYTES = 256 * 1024;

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

export async function handlePlaygroundAgentEndpoint(
  input: HandlePlaygroundAgentEndpointInput,
): Promise<PlaygroundAgentEndpointResult> {
  if (input.method !== "POST") {
    return jsonResult(
      405,
      createAgentErrorResponse("method_not_allowed", "Use POST for /api/agent."),
    );
  }

  const maxBodyBytes = input.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  if (Buffer.byteLength(input.bodyText, "utf8") > maxBodyBytes) {
    return jsonResult(
      413,
      createAgentErrorResponse("payload_too_large", "Agent request body is too large."),
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(input.bodyText);
  } catch {
    return jsonResult(400, createAgentErrorResponse("invalid_request", "Invalid JSON body."));
  }

  const runAgent = input.runAgent ?? runEditorAgent;
  const response = await runAgent(parsed, input.runOptions);
  const status = response.ok ? 200 : response.error.code === "agent_not_configured" ? 503 : 400;
  return jsonResult(status, response);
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
