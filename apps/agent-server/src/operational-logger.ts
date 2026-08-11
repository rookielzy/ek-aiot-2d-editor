import type { AgentRetentionCleanupResult } from "./retention.js";

export type AgentTurnOperationalStatus =
  | "queued"
  | "running"
  | "awaiting_approval"
  | "awaiting_clarification"
  | "awaiting_tool_result"
  | "awaiting_write_lease"
  | "awaiting_continue"
  | "interrupted"
  | "completed"
  | "partially_completed"
  | "failed"
  | "stopped"
  | "superseded"
  | "already_terminal";

export type OperationalLogEvent =
  | { event: "lifecycle.starting" }
  | { event: "lifecycle.started"; host: string; port: number }
  | { event: "lifecycle.startup_failed"; errorName: string }
  | {
      event: "lifecycle.shutdown_started";
      reason: "SIGINT" | "SIGTERM" | "startup_failure";
    }
  | {
      event: "lifecycle.resource_close_completed";
      resource: "http" | "worker" | "database";
      durationMs: number;
    }
  | {
      event: "lifecycle.resource_close_failed";
      resource: "http" | "worker" | "database";
      outcome: "failed" | "timed_out";
      durationMs: number;
    }
  | {
      event: "lifecycle.shutdown_completed";
      reason: "SIGINT" | "SIGTERM" | "startup_failure";
      status: "completed" | "failed" | "timed_out";
      durationMs: number;
    }
  | { event: "dependency.error"; dependency: "postgres" | "pg_boss"; errorName: string }
  | {
      event: "http.request.completed";
      requestId: string;
      method: string;
      route: string;
      statusCode: number;
      durationMs: number;
    }
  | {
      event: "turn.state";
      correlationId: string;
      turnId: string;
      status: AgentTurnOperationalStatus;
    }
  | {
      event: "queue.enqueue.completed";
      correlationId: string;
      turnId: string;
      jobId: string;
    }
  | { event: "queue.recovery.completed"; recoveredTurns: number }
  | {
      event: "queue.job.started";
      correlationId: string;
      turnId: string;
    }
  | {
      event: "queue.job.completed";
      correlationId: string;
      turnId: string;
      status: AgentTurnOperationalStatus;
      durationMs: number;
    }
  | {
      event: "queue.job.failed";
      correlationId: string;
      turnId: string;
      errorName: string;
      durationMs: number;
    }
  | ({
      event: "retention.cleanup.completed";
      jobId: string;
      durationMs: number;
    } & AgentRetentionCleanupResult)
  | {
      event: "retention.cleanup.failed";
      jobId: string;
      errorName: string;
      durationMs: number;
    }
  | {
      event: "model.request.completed";
      correlationId: string;
      turnId: string;
      attemptId: string;
      outcome: "completed" | "continue" | "failed" | "error";
      durationMs: number;
      promptTokens?: number;
      completionTokens?: number;
      reasoningTokens?: number;
      cachedPromptTokens?: number;
    };

export interface OperationalLogger {
  info(event: OperationalLogEvent): void;
  error(event: OperationalLogEvent): void;
}

export const noopOperationalLogger: OperationalLogger = {
  info: () => undefined,
  error: () => undefined,
};

interface JsonLogSink {
  write(chunk: string): unknown;
}

export function createJsonOperationalLogger(
  options: {
    clock?: () => Date;
    sink?: JsonLogSink;
  } = {},
): OperationalLogger {
  const clock = options.clock ?? (() => new Date());
  const sink = options.sink ?? process.stdout;
  const write = (level: "info" | "error", event: OperationalLogEvent): void => {
    try {
      sink.write(`${JSON.stringify({ timestamp: clock().toISOString(), level, ...event })}\n`);
    } catch {
      // Operational logging must not take down the service.
    }
  };
  return {
    info: (event) => write("info", event),
    error: (event) => write("error", event),
  };
}

export function errorName(error: unknown): string {
  if (error instanceof TypeError) return "TypeError";
  if (error instanceof RangeError) return "RangeError";
  if (error instanceof SyntaxError) return "SyntaxError";
  if (error instanceof Error) return "Error";
  return "UnknownError";
}
