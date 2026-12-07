import { createUuid } from "@ek-aiot/uuid";
import type { JsonPrimitive } from "./types";

const MAX_IDENTITY_ALLOCATION_ATTEMPTS = 1024;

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
  return requireNonBlankIdentity(createUuid(), label);
}

export function allocateUniqueCommandIdentity(label: string, unavailableIds: Set<string>): string {
  for (let attempt = 0; attempt < MAX_IDENTITY_ALLOCATION_ATTEMPTS; attempt += 1) {
    const id = allocateCommandIdentity(label);
    if (unavailableIds.has(id)) continue;
    unavailableIds.add(id);
    return id;
  }
  throw commandInputTypeError(label, "could not allocate a unique identity");
}

export function hasValidIdentityNamespace(items: readonly { readonly id: unknown }[]): boolean {
  const ids = new Set<string>();
  for (const item of items) {
    if (typeof item.id !== "string" || item.id.trim().length === 0 || ids.has(item.id)) {
      return false;
    }
    ids.add(item.id);
  }
  return true;
}

export function projectClampedInteger(value: number, min: number, max: number): number | null {
  if (!Number.isFinite(value)) return null;
  return Math.max(min, Math.min(max, Math.trunc(value)));
}

export function projectClampedNumber(value: number, min: number, max: number): number | null {
  if (!Number.isFinite(value)) return null;
  return Math.max(min, Math.min(max, value));
}
