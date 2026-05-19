export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

const REDACTED = "[REDACTED]";
const SENSITIVE_KEY_PATTERN =
  /^(authorization|cookie|token|api[-_]?key|apikey|key|password|secret|bindingvalues|runtime(dataset)?variables)$/i;
const OPAQUE_VALUE_PATTERN = /^[A-Za-z0-9._~+/=-]{32,}$/;

export class McpServerSafeError extends Error {
  readonly code: string;
  readonly details?: JsonValue;

  constructor(code: string, message: string, details?: JsonValue) {
    super(message);
    this.name = "McpServerSafeError";
    this.code = code;
    this.details = details;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY_PATTERN.test(key.toLowerCase());
}

function redactString(value: string): string {
  if (/^Bearer\s+\S+/i.test(value)) return "Bearer [REDACTED]";
  if (/^(?:Basic|Digest)\s+\S+/i.test(value)) return REDACTED;
  if (OPAQUE_VALUE_PATTERN.test(value) && /[A-Za-z]/.test(value) && /\d/.test(value))
    return REDACTED;
  return value;
}

export function redactValue(value: unknown): JsonValue {
  if (value === undefined) return null;
  if (value === null || typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "string") return redactString(value);
  if (Array.isArray(value)) return value.map((item) => redactValue(item));
  if (!isRecord(value)) return String(value);

  const output: Record<string, JsonValue> = {};
  for (const [key, child] of Object.entries(value)) {
    output[key] = isSensitiveKey(key) ? REDACTED : redactValue(child);
  }
  return output;
}

export interface SafeClientError {
  ok: false;
  code: string;
  message: string;
  details?: JsonValue;
}

export function toSafeClientError(
  error: unknown,
  fallbackCode = "internal-error",
): SafeClientError {
  if (error instanceof McpServerSafeError) {
    return {
      ok: false,
      code: error.code,
      message: error.message,
      details: error.details === undefined ? undefined : redactValue(error.details),
    };
  }

  if (error instanceof Error) {
    return {
      ok: false,
      code: fallbackCode,
      message: redactString(error.message),
    };
  }

  return {
    ok: false,
    code: fallbackCode,
    message: "Unknown error",
  };
}

export function assertNever(value: never): never {
  throw new McpServerSafeError("unexpected-state", `Unexpected state: ${String(value)}`);
}
