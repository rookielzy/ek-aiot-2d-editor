import type { BindingRuntimeValue, BindingValues } from "../../types/runtime";
import type { RuntimeHttpDataset, RuntimeHttpDatasetMapping } from "../../types/schema";
import {
  parseBindingValuesServerMessageV1,
  reduceBindingValuesByServerMessageV1,
} from "../protocolV1";

type JsonPrimitive = string | number | boolean | null;
type JsonValue = JsonPrimitive | JsonObject | JsonValue[];
type JsonObject = { [key: string]: JsonValue };

export type RuntimeDatasetMappingErrorKind = "invalid-json" | "protocol" | "path" | "type";

export interface RuntimeDatasetMappingError {
  kind: RuntimeDatasetMappingErrorKind;
  path: string;
  message: string;
}

export type MapRuntimeDatasetResponseResult =
  | { ok: true; values: BindingValues }
  | { ok: false; error: RuntimeDatasetMappingError };

function isJsonObject(value: JsonValue): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseJson(text: string): { ok: true; value: JsonValue } | { ok: false; error: string } {
  try {
    return { ok: true, value: JSON.parse(text.replace(/^\uFEFF/, "").trim()) as JsonValue };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Invalid JSON",
    };
  }
}

function splitPath(path: string): string[] {
  const trimmed = path.trim();
  if (trimmed.length === 0) return [];
  return trimmed.split(".").map((item) => item.trim());
}

function readPath(root: JsonValue, path: string): { ok: true; value: JsonValue } | { ok: false } {
  let current: JsonValue = root;
  for (const segment of splitPath(path)) {
    if (segment.length === 0) return { ok: false };
    if (!isJsonObject(current)) return { ok: false };
    if (!Object.prototype.hasOwnProperty.call(current, segment)) return { ok: false };
    const next = current[segment];
    if (next === undefined) return { ok: false };
    current = next;
  }
  return { ok: true, value: current };
}

function toRuntimeValue(value: JsonValue, path: string): BindingRuntimeValue {
  if (value === null) return null;
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  throw new Error(`Invalid runtime value at ${path}`);
}

function mapObject(
  root: JsonValue,
  mapping: Extract<RuntimeHttpDatasetMapping, { mode: "object" }>,
) {
  const result = readPath(root, mapping.objectPath);
  const path = mapping.objectPath.trim() || "(root)";
  if (!result.ok) {
    return {
      ok: false as const,
      error: { kind: "path" as const, path, message: `Missing path: ${path}` },
    };
  }

  if (!isJsonObject(result.value)) {
    return {
      ok: false as const,
      error: { kind: "type" as const, path, message: `Invalid type at ${path}: expected object` },
    };
  }

  const values: BindingValues = {};
  try {
    for (const key of Object.keys(result.value)) {
      values[key] = toRuntimeValue(result.value[key] ?? null, `${path}.${key}`);
    }
  } catch (error) {
    return {
      ok: false as const,
      error: {
        kind: "type" as const,
        path,
        message: error instanceof Error ? error.message : "Invalid runtime value",
      },
    };
  }

  return { ok: true as const, values };
}

function mapArray(root: JsonValue, mapping: Extract<RuntimeHttpDatasetMapping, { mode: "array" }>) {
  const result = readPath(root, mapping.arrayPath);
  const path = mapping.arrayPath.trim() || "(root)";
  if (!result.ok) {
    return {
      ok: false as const,
      error: { kind: "path" as const, path, message: `Missing path: ${path}` },
    };
  }

  if (!Array.isArray(result.value)) {
    return {
      ok: false as const,
      error: { kind: "type" as const, path, message: `Invalid type at ${path}: expected array` },
    };
  }

  const values: BindingValues = {};
  try {
    result.value.forEach((item, index) => {
      const itemPath = `${path}[${index}]`;
      if (!isJsonObject(item)) throw new Error(`Invalid type at ${itemPath}: expected object`);
      const keyValue = readPath(item, mapping.keyField);
      if (
        !keyValue.ok ||
        typeof keyValue.value !== "string" ||
        keyValue.value.trim().length === 0
      ) {
        throw new Error(`Invalid binding key at ${itemPath}.${mapping.keyField}`);
      }
      const value = readPath(item, mapping.valueField);
      if (!value.ok) throw new Error(`Missing value at ${itemPath}.${mapping.valueField}`);
      values[keyValue.value.trim()] = toRuntimeValue(
        value.value,
        `${itemPath}.${mapping.valueField}`,
      );
    });
  } catch (error) {
    return {
      ok: false as const,
      error: {
        kind: "type" as const,
        path,
        message: error instanceof Error ? error.message : "Invalid array mapping",
      },
    };
  }

  return { ok: true as const, values };
}

export function mapRuntimeDatasetResponse(params: {
  dataset: Pick<RuntimeHttpDataset, "mapping">;
  text: string;
  currentValues?: BindingValues;
}): MapRuntimeDatasetResponseResult {
  if (params.dataset.mapping.mode === "v1") {
    const parsed = parseBindingValuesServerMessageV1(params.text);
    if (!parsed.ok) {
      return {
        ok: false,
        error: { kind: "protocol", path: "(root)", message: parsed.error },
      };
    }
    if (parsed.value.kind === "error") {
      return {
        ok: false,
        error: { kind: "protocol", path: "(root)", message: parsed.value.message },
      };
    }
    return {
      ok: true,
      values: reduceBindingValuesByServerMessageV1(params.currentValues ?? {}, parsed.value),
    };
  }

  const parsed = parseJson(params.text);
  if (!parsed.ok) {
    return {
      ok: false,
      error: { kind: "invalid-json", path: "(root)", message: parsed.error },
    };
  }

  if (params.dataset.mapping.mode === "object") {
    return mapObject(parsed.value, params.dataset.mapping);
  }

  return mapArray(parsed.value, params.dataset.mapping);
}
