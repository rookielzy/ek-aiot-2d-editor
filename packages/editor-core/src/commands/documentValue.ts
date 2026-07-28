import {
  decodeEditorDocumentValue,
  type EditorDocumentValidationError,
  type EditorDocumentValidationErrorCategory,
  type EditorDocumentValidationResult,
} from "./documentValidation";
import { CanvasSizeMode, type CanvasConfig, type EditorDocument } from "../types/schema";
import type {
  JsonValue,
  JsonValueIsolationError,
  JsonValueIsolationErrorCategory,
  JsonValueIsolationResult,
  ReadonlyEditorDocument,
  TypedJsonValueIsolationResult,
} from "./types";
import { cloneEditorDocument } from "./documentOperations";

export type {
  EditorDocumentValidationError,
  EditorDocumentValidationErrorCategory,
  EditorDocumentValidationResult,
};

export {
  areDataBindingItemsEqual,
  areEditorDocumentsEqual,
  areRuntimeHttpDatasetsEqual,
  cloneCanvasConfig,
  cloneEditorDocument,
  cloneMaterialPortDefinition,
  cloneMaterialPortDefinitions,
  cloneNodeInstance,
  clonePendingDataBindingItem,
  clonePipeConnectionData,
  cloneRuntimeHttpDataset,
  cloneRuntimeHttpDatasets,
  normalizeBusinessData,
  normalizeDataBindingItem,
  normalizeDeviceInfo,
  normalizeEditorDocument,
  normalizePendingDataBindingItem,
  normalizeRuntimeHttpDataset,
  normalizeRuntimeHttpDatasets,
  normalizeRuntimeStyle,
  normalizeVisualStyleForNode,
} from "./documentOperations";

export function createDefaultCanvasConfig(): CanvasConfig {
  return {
    sizeMode: CanvasSizeMode.FIT,
    fixedSize: { width: 1920, height: 1080 },
    backgroundColor: "#ffffff",
    grid: {
      enabled: true,
      size: 24,
      color: "#e2e8f0",
      opacity: 1,
      strokeWidth: 1,
    },
  };
}

/** Migrates supported inputs onto the canonical schema and returns path-aware diagnostics. */
export function validateEditorDocument(value: unknown): EditorDocumentValidationResult {
  return decodeEditorDocumentValue(value);
}

type MutableJsonValueResult =
  | { ok: true; value: JsonValue }
  | { ok: false; error: JsonValueIsolationError };

type JsonValueIsolationFailure = Extract<MutableJsonValueResult, { ok: false }>;

function isolationFailure(
  category: JsonValueIsolationErrorCategory,
  path: string,
  detail: string,
  firstPath?: string,
): JsonValueIsolationFailure {
  const error: JsonValueIsolationError = {
    category,
    path,
    message: `${path}: ${detail}`,
  };
  if (firstPath !== undefined) error.firstPath = firstPath;
  return { ok: false, error };
}

function appendObjectPath(path: string, key: string): string {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)
    ? `${path}.${key}`
    : `${path}[${JSON.stringify(key)}]`;
}

function isArrayIndexKey(key: string, length: number): boolean {
  const index = Number(key);
  return Number.isInteger(index) && index >= 0 && index < length && String(index) === key;
}

function cloneAndFreezeJsonValueAtPath(
  value: unknown,
  path: string,
  ancestors: Map<object, string>,
): MutableJsonValueResult {
  if (value === null || typeof value === "string" || typeof value === "boolean") {
    return { ok: true, value };
  }

  if (typeof value === "number") {
    return Number.isFinite(value)
      ? { ok: true, value }
      : isolationFailure("non-finite-number", path, "expected a finite JSON number");
  }

  if (typeof value !== "object") {
    return isolationFailure("invalid-type", path, `unsupported JSON value type ${typeof value}`);
  }

  const firstPath = ancestors.get(value);
  if (firstPath !== undefined) {
    return isolationFailure(
      "cyclic-reference",
      path,
      `cyclic reference points back to ${firstPath}`,
      firstPath,
    );
  }

  ancestors.set(value, path);
  try {
    if (Array.isArray(value)) {
      for (const key of Reflect.ownKeys(value)) {
        if (key === "length") continue;
        if (typeof key !== "string" || !isArrayIndexKey(key, value.length)) {
          return isolationFailure(
            "invalid-property",
            path,
            "JSON arrays cannot contain named or symbol properties",
          );
        }
      }

      const output: JsonValue[] = [];
      for (let index = 0; index < value.length; index += 1) {
        const itemPath = `${path}[${index}]`;
        const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
        if (!descriptor || !("value" in descriptor)) {
          return isolationFailure(
            "undefined-array-item",
            itemPath,
            "JSON arrays cannot contain holes or accessor items",
          );
        }
        if (descriptor.value === undefined) {
          return isolationFailure(
            "undefined-array-item",
            itemPath,
            "JSON arrays cannot contain undefined items",
          );
        }

        const itemResult = cloneAndFreezeJsonValueAtPath(descriptor.value, itemPath, ancestors);
        if (!itemResult.ok) return itemResult;
        output.push(itemResult.value);
      }

      Object.freeze(output);
      return { ok: true, value: output };
    }

    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      return isolationFailure("non-plain-object", path, "expected a plain JSON object or array");
    }

    const output: { [key: string]: JsonValue } = {};
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== "string") {
        return isolationFailure(
          "invalid-property",
          path,
          "JSON objects cannot contain symbol properties",
        );
      }

      const propertyPath = appendObjectPath(path, key);
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !descriptor.enumerable || !("value" in descriptor)) {
        return isolationFailure(
          "invalid-property",
          propertyPath,
          "JSON object properties must be enumerable data properties",
        );
      }

      const propertyResult = cloneAndFreezeJsonValueAtPath(
        descriptor.value,
        propertyPath,
        ancestors,
      );
      if (!propertyResult.ok) return propertyResult;
      Object.defineProperty(output, key, {
        value: propertyResult.value,
        enumerable: true,
        configurable: true,
        writable: true,
      });
    }

    Object.freeze(output);
    return { ok: true, value: output };
  } finally {
    ancestors.delete(value);
  }
}

export function cloneAndFreezeJsonValue<TValue extends JsonValue>(
  value: TValue,
): TypedJsonValueIsolationResult<TValue>;
export function cloneAndFreezeJsonValue(value: unknown): JsonValueIsolationResult;
export function cloneAndFreezeJsonValue(value: unknown): JsonValueIsolationResult {
  try {
    const result = cloneAndFreezeJsonValueAtPath(value, "$", new Map<object, string>());
    if (!result.ok) return result;
    return { ok: true, value: result.value };
  } catch {
    return isolationFailure(
      "property-access-error",
      "$",
      "could not inspect the supplied JSON value",
    );
  }
}

function freezeReachableContainers(value: unknown): void {
  if (typeof value !== "object" || value === null) return;
  for (const child of Object.values(value)) freezeReachableContainers(child);
  Object.freeze(value);
}

declare const committedEditorDocumentBrand: unique symbol;

/** An isolated canonical document whose package ownership has been made immutable. */
export type CommittedEditorDocument = ReadonlyEditorDocument & {
  readonly [committedEditorDocumentBrand]: true;
};

/** Claims an isolated canonical document and recursively freezes it in place. */
export function commitEditorDocument(document: EditorDocument): CommittedEditorDocument {
  freezeReachableContainers(document);
  return document as unknown as CommittedEditorDocument;
}

/** Returns an isolated, recursively frozen schema clone without freezing the input document. */
export function createReadonlyEditorDocumentSnapshot(
  document: EditorDocument,
): ReadonlyEditorDocument {
  const snapshot = cloneEditorDocument(document);
  freezeReachableContainers(snapshot);
  return snapshot as ReadonlyEditorDocument;
}
