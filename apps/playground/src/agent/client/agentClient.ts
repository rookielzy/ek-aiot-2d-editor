import type {
  PlaygroundAgentRequest,
  PlaygroundAgentResponse,
  PlaygroundAgentStreamEvent,
} from "../types";
import { isRecord } from "../types";

export interface PostPlaygroundAgentRequestOptions {
  fetcher?: typeof fetch;
  endpoint?: string;
}

export interface StreamPlaygroundAgentRequestOptions extends PostPlaygroundAgentRequestOptions {
  onEvent?: (event: PlaygroundAgentStreamEvent) => void;
}

function createClientError(message: string): PlaygroundAgentResponse {
  return {
    ok: false,
    error: {
      code: "model_error",
      message,
    },
  };
}

function isPlaygroundAgentResponse(value: unknown): value is PlaygroundAgentResponse {
  if (!isRecord(value)) return false;
  if (value.ok === true) {
    return (
      typeof value.kind === "string" &&
      typeof value.answer === "string" &&
      typeof value.auditRecordId === "string" &&
      Array.isArray(value.issues) &&
      Array.isArray(value.toolCalls)
    );
  }

  return (
    value.ok === false &&
    isRecord(value.error) &&
    typeof value.error.code === "string" &&
    typeof value.error.message === "string"
  );
}

function isPlaygroundAgentStreamEvent(value: unknown): value is PlaygroundAgentStreamEvent {
  if (!isRecord(value) || typeof value.type !== "string") return false;

  if (value.type === "status") {
    return (
      (value.status === "thinking" || value.status === "streaming") &&
      typeof value.message === "string"
    );
  }

  if (value.type === "text_delta" || value.type === "reasoning_delta") {
    return typeof value.text === "string";
  }

  if (value.type === "tool_call") {
    return typeof value.toolName === "string";
  }

  if (value.type === "tool_result") {
    return (
      typeof value.toolName === "string" &&
      (value.status === "ok" || value.status === "error") &&
      (value.errorSummary === undefined || typeof value.errorSummary === "string")
    );
  }

  if (value.type === "final") {
    return isPlaygroundAgentResponse(value.response) && value.response.ok;
  }

  if (value.type === "error") {
    return isPlaygroundAgentResponse(value.response) && !value.response.ok;
  }

  return false;
}

function parseStreamEventLine(line: string): PlaygroundAgentStreamEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return null;
  }

  return isPlaygroundAgentStreamEvent(parsed) ? parsed : null;
}

function terminalResponseFrom(event: PlaygroundAgentStreamEvent): PlaygroundAgentResponse | null {
  if (event.type === "final" || event.type === "error") return event.response;
  return null;
}

async function readStreamResponse(
  response: Response,
  onEvent?: (event: PlaygroundAgentStreamEvent) => void,
): Promise<PlaygroundAgentResponse> {
  if (!response.body) {
    return createClientError(`Agent stream endpoint returned HTTP ${response.status}.`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalResponse: PlaygroundAgentResponse | null = null;

  async function handleLine(line: string): Promise<PlaygroundAgentResponse | null> {
    const trimmed = line.trim();
    if (trimmed.length === 0) return null;

    const event = parseStreamEventLine(trimmed);
    if (!event) {
      return createClientError("Agent stream returned malformed event data.");
    }

    onEvent?.(event);
    finalResponse = terminalResponseFrom(event) ?? finalResponse;
    return null;
  }

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    let newlineIndex = buffer.indexOf("\n");
    while (newlineIndex >= 0) {
      const line = buffer.slice(0, newlineIndex);
      buffer = buffer.slice(newlineIndex + 1);
      const errorResponse = await handleLine(line);
      if (errorResponse) return errorResponse;
      newlineIndex = buffer.indexOf("\n");
    }
  }

  buffer += decoder.decode();
  const trailingError = await handleLine(buffer);
  if (trailingError) return trailingError;

  if (finalResponse) return finalResponse;
  if (!response.ok)
    return createClientError(`Agent stream endpoint returned HTTP ${response.status}.`);
  return createClientError("Agent stream ended before a final response.");
}

export async function postPlaygroundAgentRequest(
  request: PlaygroundAgentRequest,
  options: PostPlaygroundAgentRequestOptions = {},
): Promise<PlaygroundAgentResponse> {
  const fetcher = options.fetcher ?? fetch;
  const endpoint = options.endpoint ?? "/api/agent";

  try {
    const response = await fetcher(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
    });
    const body = (await response.json()) as PlaygroundAgentResponse;

    if (!response.ok && body.ok) {
      return {
        ok: false,
        error: {
          code: "model_error",
          message: `Agent endpoint returned HTTP ${response.status}.`,
        },
      };
    }

    return body;
  } catch {
    return {
      ok: false,
      error: {
        code: "model_error",
        message: "Unable to reach the local Agent endpoint.",
      },
    };
  }
}

export async function streamPlaygroundAgentRequest(
  request: PlaygroundAgentRequest,
  options: StreamPlaygroundAgentRequestOptions = {},
): Promise<PlaygroundAgentResponse> {
  const fetcher = options.fetcher ?? fetch;
  const endpoint = options.endpoint ?? "/api/agent/stream";

  try {
    const response = await fetcher(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-playground-agent-stream": "reasoning_delta",
      },
      body: JSON.stringify(request),
    });

    return await readStreamResponse(response, options.onEvent);
  } catch {
    return createClientError("Unable to reach the local Agent stream endpoint.");
  }
}
