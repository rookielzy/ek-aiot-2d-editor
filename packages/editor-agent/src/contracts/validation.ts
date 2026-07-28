import type { PlanValidationIssue, PlanValidationIssueCode } from "./types";

export type ValidationContext = { readonly issues: PlanValidationIssue[] };

export function issue(
  context: ValidationContext,
  code: PlanValidationIssueCode,
  path: string,
  message: string,
): void {
  context.issues.push({ code, path, message });
}

export function objectValue(
  context: ValidationContext,
  value: unknown,
  path: string,
): Record<string, unknown> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  issue(context, "INVALID_TYPE", path, "Expected an object");
  return {};
}

export function exactKeys(
  context: ValidationContext,
  value: Record<string, unknown>,
  path: string,
  required: readonly string[],
  optional: readonly string[] = [],
): void {
  const allowed = new Set([...required, ...optional]);
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) issue(context, "UNKNOWN_FIELD", `${path}.${key}`, "Unknown field");
  }
  for (const key of required) {
    if (!(key in value)) issue(context, "MISSING_FIELD", `${path}.${key}`, "Missing field");
  }
}

export function nonBlankString(context: ValidationContext, value: unknown, path: string): string {
  if (typeof value !== "string") {
    issue(context, "INVALID_TYPE", path, "Expected a string");
    return "";
  }
  const normalized = value.trim();
  if (normalized.length === 0) issue(context, "INVALID_VALUE", path, "Expected a non-empty string");
  return normalized;
}

export function finiteNonNegativeInteger(
  context: ValidationContext,
  value: unknown,
  path: string,
): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    issue(context, "INVALID_VALUE", path, "Expected a non-negative integer");
    return 0;
  }
  return value;
}

export function arrayValue<T>(
  context: ValidationContext,
  value: unknown,
  path: string,
  parseItem: (candidate: unknown, itemPath: string) => T,
): T[] {
  if (!Array.isArray(value)) {
    issue(context, "INVALID_TYPE", path, "Expected an array");
    return [];
  }
  return value.map((candidate, index) => parseItem(candidate, `${path}[${index}]`));
}

export function enumValue<const T extends string>(
  context: ValidationContext,
  value: unknown,
  path: string,
  values: readonly T[],
): T {
  if (typeof value === "string" && values.includes(value as T)) return value as T;
  issue(context, "INVALID_VALUE", path, `Expected one of: ${values.join(", ")}`);
  return values[0] as T;
}

export function uniqueStrings(
  context: ValidationContext,
  values: readonly string[],
  paths: readonly string[],
): void {
  const seen = new Set<string>();
  values.forEach((value, index) => {
    if (seen.has(value))
      issue(context, "DUPLICATE_ID", paths[index] ?? "$", "Expected a unique ID");
    seen.add(value);
  });
}
