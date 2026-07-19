import type { JsonPrimitive } from "./types";

export type JsonIntentProjection<TValue> = TValue extends JsonPrimitive
  ? TValue
  : TValue extends readonly (infer TItem)[]
    ? JsonIntentProjection<TItem>[]
    : TValue extends object
      ? { [TKey in keyof TValue]: JsonIntentProjection<TValue[TKey]> }
      : never;

export function commandInputTypeError(label: string, message: string): TypeError {
  return new TypeError(`Invalid ${label}: ${message}`);
}

export function requireNonBlankIdentity(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw commandInputTypeError(label, "expected a non-blank identity");
  }
  return value;
}

export function allocateCommandIdentity(label: string): string {
  return requireNonBlankIdentity(crypto.randomUUID(), label);
}

export function projectClampedInteger(value: number, min: number, max: number): number | null {
  if (!Number.isFinite(value)) return null;
  return Math.max(min, Math.min(max, Math.trunc(value)));
}

export function projectClampedNumber(value: number, min: number, max: number): number | null {
  if (!Number.isFinite(value)) return null;
  return Math.max(min, Math.min(max, value));
}
