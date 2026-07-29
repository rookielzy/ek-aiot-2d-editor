import type {
  AgentServerError,
  AgentServerEvent,
  AgentTurnRequest,
  CanvasAgentClient,
  ClarificationQuestion,
  HttpCanvasAgentClientOptions,
} from "./types";

const COMMON_FIELDS = ["stage", "planningSessionId", "sequence"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.length === 0)
    throw new Error(`Invalid SSE event field: ${field}`);
  return value;
}

function requirePublicMessage(value: unknown, field: string): string {
  const message = requireString(value, field);
  if (message.trim().length === 0 || message.length > 1_000) {
    throw new Error(`Invalid SSE event field: ${field}`);
  }
  return message;
}

function requireStructuredAssistantMessage(value: unknown): string {
  const message = requireString(value, "text");
  if (message.trim().length === 0 || message.length > 200_000) {
    throw new Error("Invalid SSE event field: text");
  }
  return message;
}

function requireSequence(value: unknown): number {
  if (!Number.isSafeInteger(value) || Number(value) < 0) {
    throw new Error("Invalid SSE event field: sequence");
  }
  return Number(value);
}

function requireDiagnosticId(value: unknown): string {
  const diagnosticId = requireString(value, "error.diagnosticId");
  if (!/^[A-Za-z0-9._-]{1,128}$/u.test(diagnosticId) || !/[^.]/u.test(diagnosticId)) {
    throw new Error("Invalid SSE event field: error.diagnosticId");
  }
  return diagnosticId;
}

function assertKnownFields(record: Record<string, unknown>, allowed: readonly string[]): void {
  for (const field of Object.keys(record)) {
    if (!allowed.includes(field)) throw new Error(`Unknown SSE event field: ${field}`);
  }
}

function parseQuestion(value: unknown): ClarificationQuestion {
  if (!isRecord(value)) throw new Error("Invalid SSE event field: question");
  assertKnownFields(value, ["id", "prompt"]);
  return {
    id: requireString(value.id, "question.id"),
    prompt: requireString(value.prompt, "question.prompt"),
  };
}

function parseError(value: unknown): AgentServerError {
  if (!isRecord(value)) throw new Error("Invalid SSE event field: error");
  assertKnownFields(value, ["code", "message", "retryable", "diagnosticId"]);
  if (typeof value.retryable !== "boolean")
    throw new Error("Invalid SSE event field: error.retryable");
  const diagnosticId =
    value.diagnosticId === undefined ? undefined : requireDiagnosticId(value.diagnosticId);
  return {
    code: requireString(value.code, "error.code"),
    message: requireString(value.message, "error.message"),
    retryable: value.retryable,
    ...(diagnosticId ? { diagnosticId } : {}),
  };
}

export function parseAgentServerEvent(value: unknown): AgentServerEvent {
  if (!isRecord(value)) throw new Error("Invalid SSE event payload");
  const stage = requireString(value.stage, "stage");
  const common = {
    planningSessionId: requireString(value.planningSessionId, "planningSessionId"),
    sequence: requireSequence(value.sequence),
  };

  if (["analyzing", "planning", "validating", "repairing"].includes(stage)) {
    assertKnownFields(value, COMMON_FIELDS);
    return { ...common, stage: stage as "analyzing" | "planning" | "validating" | "repairing" };
  }
  if (stage === "assistant_message") {
    assertKnownFields(value, [...COMMON_FIELDS, "kind", "text"]);
    const kind = requireString(value.kind, "kind");
    if (kind === "analysis_summary") {
      return { ...common, stage, kind, text: requirePublicMessage(value.text, "text") };
    }
    if (kind === "plan_candidate" || kind === "validation_feedback") {
      return { ...common, stage, kind, text: requireStructuredAssistantMessage(value.text) };
    }
    throw new Error(`Unknown assistant message kind: ${kind}`);
  }
  if (stage === "awaiting_clarification") {
    assertKnownFields(value, [...COMMON_FIELDS, "question"]);
    return { ...common, stage, question: parseQuestion(value.question) };
  }
  if (stage === "ready") {
    assertKnownFields(value, [...COMMON_FIELDS, "plan"]);
    if (!("plan" in value)) throw new Error("Invalid SSE event field: plan");
    return { ...common, stage, plan: value.plan };
  }
  if (stage === "failed") {
    assertKnownFields(value, [...COMMON_FIELDS, "error"]);
    return { ...common, stage, error: parseError(value.error) };
  }
  throw new Error(`Unknown SSE stage: ${stage}`);
}

async function* decodeSse(response: Response): AsyncIterable<AgentServerEvent> {
  if (!response.ok) throw new Error(`Canvas Agent request failed with HTTP ${response.status}`);
  if (!response.body) throw new Error("Canvas Agent response has no body");
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("text/event-stream")) {
    throw new Error(
      `Expected text/event-stream, received ${contentType || "unknown content type"}`,
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      buffer = buffer.split("\r\n").join("\n");
      let boundary = buffer.indexOf("\n\n");
      while (boundary >= 0) {
        const record = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const data = record
          .split("\n")
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trimStart())
          .join("\n");
        if (data.length > 0) yield parseAgentServerEvent(JSON.parse(data) as unknown);
        boundary = buffer.indexOf("\n\n");
      }
      if (done) break;
    }
  } finally {
    reader.releaseLock();
  }
  if (buffer.trim().length > 0) throw new Error("Incomplete SSE event at end of stream");
}

export function createHttpCanvasAgentClient(
  options: HttpCanvasAgentClientOptions,
): CanvasAgentClient {
  const fetchImplementation = options.fetch ?? globalThis.fetch;
  if (typeof fetchImplementation !== "function")
    throw new Error("A fetch implementation is required");

  return {
    async *streamTurn(request: AgentTurnRequest, signal: AbortSignal) {
      const response = await fetchImplementation(options.endpoint, {
        method: "POST",
        headers: {
          Accept: "text/event-stream",
          "Content-Type": "application/json",
          ...options.headers,
        },
        body: JSON.stringify(request),
        signal,
      });
      yield* decodeSse(response);
    },
  };
}
