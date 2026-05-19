import { redactValue } from "./redaction";
import type { JsonValue } from "./redaction";

export type LogLevel = "debug" | "info" | "warn" | "error" | "silent";

const LEVELS: Record<Exclude<LogLevel, "silent">, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export interface LoggerSink {
  write: (chunk: string) => void;
}

export interface EditorMcpLogger {
  debug: (event: string, data?: unknown) => void;
  info: (event: string, data?: unknown) => void;
  warn: (event: string, data?: unknown) => void;
  error: (event: string, data?: unknown) => void;
}

export interface CreateLoggerOptions {
  level?: LogLevel;
  stderr?: LoggerSink;
}

function shouldLog(configured: LogLevel, candidate: Exclude<LogLevel, "silent">): boolean {
  if (configured === "silent") return false;
  return LEVELS[candidate] >= LEVELS[configured];
}

function toLogLine(level: Exclude<LogLevel, "silent">, event: string, data: unknown): string {
  const payload: Record<string, JsonValue> = {
    level,
    event,
    time: new Date().toISOString(),
  };
  if (data !== undefined) payload.data = redactValue(data);
  return `${JSON.stringify(payload)}\n`;
}

export function createLogger(options: CreateLoggerOptions = {}): EditorMcpLogger {
  const level = options.level ?? "info";
  const stderr = options.stderr ?? process.stderr;

  const emit = (candidate: Exclude<LogLevel, "silent">, event: string, data?: unknown): void => {
    if (!shouldLog(level, candidate)) return;
    stderr.write(toLogLine(candidate, event, data));
  };

  return {
    debug: (event, data) => emit("debug", event, data),
    info: (event, data) => emit("info", event, data),
    warn: (event, data) => emit("warn", event, data),
    error: (event, data) => emit("error", event, data),
  };
}
