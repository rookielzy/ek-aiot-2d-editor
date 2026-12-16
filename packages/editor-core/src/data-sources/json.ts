import type { JsonPrimitive, JsonValue } from "../commands/types";

export type { JsonPrimitive, JsonValue };

const UNSAFE_OBJECT_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object") {
    return false;
  }
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function isUnsafeObjectKey(key: string): boolean {
  return UNSAFE_OBJECT_KEYS.has(key);
}

/** Returns true if the string contains ASCII control characters (0x00..0x1F or 0x7F). */
export function hasControlChars(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

/** Returns true if the string contains ASCII control characters or whitespace. */
export function hasWhitespaceOrControlChars(value: string): boolean {
  return /\s/.test(value) || hasControlChars(value);
}
