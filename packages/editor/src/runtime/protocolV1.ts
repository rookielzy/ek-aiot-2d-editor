import type { BindingRuntimeValue, BindingValues } from "../types/runtime";

export const BINDING_VALUES_PROTOCOL_V1 = 1 as const;
export type BindingValuesProtocolVersionV1 = typeof BINDING_VALUES_PROTOCOL_V1;

export type BindingValuesServerMessageV1 =
  | { v: 1; kind: "snapshot"; ts?: number; values: BindingValues }
  | { v: 1; kind: "patch"; ts?: number; values: Record<string, BindingRuntimeValue> }
  | { v: 1; kind: "error"; ts?: number; message: string; code?: string };

export type ParseBindingValuesServerMessageV1Result =
  | { ok: true; value: BindingValuesServerMessageV1 }
  | { ok: false; error: string };

type JsonPrimitive = string | number | boolean | null;
type JsonValue = JsonPrimitive | JsonObject | JsonValue[];
type JsonObject = { [key: string]: JsonValue };

function pathKey(path: string, key: string): string {
  return path.length > 0 ? `${path}.${key}` : key;
}

function fail(message: string): never {
  throw new Error(message);
}

function missingField(path: string): never {
  fail(`Missing field: ${path}`);
}

function invalidType(path: string, expected: string): never {
  fail(`Invalid type: ${path} (expected ${expected})`);
}

function invalidValue(path: string, expected: string): never {
  fail(`Invalid value: ${path} (expected ${expected})`);
}

function isJsonObject(value: JsonValue): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getField(obj: JsonObject, key: string): JsonValue | undefined {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) return undefined;
  return obj[key];
}

function requireField(obj: JsonObject, key: string, path: string): JsonValue {
  const value = getField(obj, key);
  if (value === undefined) missingField(pathKey(path, key));
  return value;
}

function requireObject(value: JsonValue, path: string): JsonObject {
  if (!isJsonObject(value)) invalidType(path, "object");
  return value;
}

function requireString(value: JsonValue, path: string): string {
  if (typeof value !== "string") invalidType(path, "string");
  return value;
}

function requireNonEmptyStringTrimmed(value: JsonValue, path: string): string {
  const raw = requireString(value, path);
  if (raw.trim().length === 0) invalidValue(path, "non-empty string");
  return raw;
}

function requireFiniteNumber(value: JsonValue, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) invalidType(path, "finite number");
  return value;
}

function requireOptionalFiniteNumber(
  value: JsonValue | undefined,
  path: string,
): number | undefined {
  if (value === undefined) return undefined;
  return requireFiniteNumber(value, path);
}

function requireBindingRuntimeValue(value: JsonValue, path: string): BindingRuntimeValue {
  if (value === null) return null;
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) invalidType(path, "finite number");
    return value;
  }
  invalidType(path, "string|finite number|boolean|null");
}

function parseBindingValuesMap(
  value: JsonValue,
  path: string,
): Record<string, BindingRuntimeValue> {
  const obj = requireObject(value, path);
  const values: Record<string, BindingRuntimeValue> = {};
  for (const key of Object.keys(obj)) {
    const raw = getField(obj, key);
    if (raw === undefined) missingField(pathKey(path, key));
    values[key] = requireBindingRuntimeValue(raw, pathKey(path, key));
  }
  return values;
}

function parseBindingValuesServerMessageV1FromJson(value: JsonValue): BindingValuesServerMessageV1 {
  const root = requireObject(value, "(root)");

  const v = requireFiniteNumber(requireField(root, "v", ""), "v");
  if (v !== BINDING_VALUES_PROTOCOL_V1) invalidValue("v", `${BINDING_VALUES_PROTOCOL_V1}`);

  const kind = requireString(requireField(root, "kind", ""), "kind");
  const ts = requireOptionalFiniteNumber(getField(root, "ts"), "ts");

  if (kind === "snapshot") {
    const values = parseBindingValuesMap(requireField(root, "values", ""), "values");
    return ts === undefined
      ? { v: 1, kind: "snapshot", values }
      : { v: 1, kind: "snapshot", ts, values };
  }

  if (kind === "patch") {
    const values = parseBindingValuesMap(requireField(root, "values", ""), "values");
    return ts === undefined ? { v: 1, kind: "patch", values } : { v: 1, kind: "patch", ts, values };
  }

  if (kind === "error") {
    const message = requireNonEmptyStringTrimmed(requireField(root, "message", ""), "message");
    const codeRaw = getField(root, "code");
    const code = codeRaw === undefined ? undefined : requireString(codeRaw, "code");

    if (ts === undefined)
      return code === undefined
        ? { v: 1, kind: "error", message }
        : { v: 1, kind: "error", message, code };
    return code === undefined
      ? { v: 1, kind: "error", ts, message }
      : { v: 1, kind: "error", ts, message, code };
  }

  invalidValue("kind", '"snapshot"|"patch"|"error"');
}

export function parseBindingValuesServerMessageV1(
  text: string,
): ParseBindingValuesServerMessageV1Result {
  try {
    const trimmed = text.replace(/^\uFEFF/, "").trim();
    const root = JSON.parse(trimmed) as JsonValue;
    return { ok: true, value: parseBindingValuesServerMessageV1FromJson(root) };
  } catch (error) {
    if (error instanceof Error) return { ok: false, error: error.message };
    return { ok: false, error: "Invalid message" };
  }
}

export function reduceBindingValuesByServerMessageV1(
  current: BindingValues,
  message: BindingValuesServerMessageV1,
): BindingValues {
  if (message.kind === "snapshot") return message.values;
  if (message.kind === "patch") return { ...current, ...message.values };
  return current;
}
