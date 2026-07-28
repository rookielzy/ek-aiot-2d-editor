import { compareStableText } from "../internal/stable-order";

function canonicalize(value: unknown, inArray: boolean): string | undefined {
  if (value === null) return "null";
  if (typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number") return Number.isFinite(value) ? JSON.stringify(value) : "null";
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalize(item, true) ?? "null").join(",")}]`;
  }
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => compareStableText(left, right))
      .flatMap(([key, child]) => {
        const serialized = canonicalize(child, false);
        return serialized === undefined ? [] : [`${JSON.stringify(key)}:${serialized}`];
      });
    return `{${entries.join(",")}}`;
  }
  return inArray ? "null" : undefined;
}

export function canonicalJsonString(value: unknown): string {
  return canonicalize(value, false) ?? "null";
}

export async function hashCanonicalValue(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalJsonString(value));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function allocateStableIdentity(
  prefix: string,
  parts: readonly string[],
): Promise<string> {
  const digest = await hashCanonicalValue({ prefix, parts });
  return `${prefix}-${digest.slice(0, 24)}`;
}
