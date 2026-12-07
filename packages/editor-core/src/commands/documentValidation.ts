import { UNDERLAY_MAX_WORLD_SIZE } from "../geometry/canvasUnderlay";
import {
  CanvasSizeMode,
  CanvasUnderlayKind,
  ConnectionPortRole,
  EditorSchemaVersion,
  RuntimeHttpDatasetMethod,
} from "../types/schema";
import type {
  CanvasConfig,
  CanvasUnderlay,
  ConnectionPort,
  DataBindingItem,
  EditorDocument,
  NodeInstance,
  PipeFlowControlValue,
  PipeFlowSpeedMode,
  RuntimeHttpDataset,
  RuntimeHttpDatasetEntry,
  RuntimeHttpDatasetMapping,
  RuntimeVisualRule,
  TopologicalConnection,
} from "../types/schema";

type JsonPrimitive = string | number | boolean | null;
type JsonValue = JsonPrimitive | JsonObject | JsonValue[];
type JsonObject = { [key: string]: JsonValue };

export type EditorDocumentValidationErrorCategory =
  | "missing-field"
  | "invalid-type"
  | "invalid-value"
  | "out-of-range"
  | "unsupported-schema"
  | "duplicate-id"
  | "invalid-document";

export interface EditorDocumentValidationError {
  category: EditorDocumentValidationErrorCategory;
  path: string;
  message: string;
  firstPath?: string;
}

export type EditorDocumentValidationResult =
  | { ok: true; value: EditorDocument }
  | { ok: false; error: EditorDocumentValidationError };

export type RuntimeHttpDatasetValidationResult =
  | { ok: true; value: RuntimeHttpDataset }
  | { ok: false; error: EditorDocumentValidationError };

export type ConnectionPortsValidationResult =
  | { ok: true; value: ConnectionPort[] }
  | { ok: false; error: EditorDocumentValidationError };

function pathKey(path: string, key: string): string {
  return path.length > 0 ? `${path}.${key}` : key;
}

function pathIndex(path: string, index: number): string {
  return `${path}[${index}]`;
}

class EditorDocumentValidationException extends Error {
  readonly details: EditorDocumentValidationError;

  constructor(details: EditorDocumentValidationError) {
    super(details.message);
    this.name = "EditorDocumentValidationException";
    this.details = details;
  }
}

function validationFailure(error: unknown): { ok: false; error: EditorDocumentValidationError } {
  if (error instanceof EditorDocumentValidationException) {
    return { ok: false, error: error.details };
  }
  if (error instanceof Error) {
    return {
      ok: false,
      error: {
        category: "invalid-document",
        path: "(root)",
        message: error.message,
      },
    };
  }
  return {
    ok: false,
    error: {
      category: "invalid-document",
      path: "(root)",
      message: "Invalid document",
    },
  };
}

function fail(
  category: EditorDocumentValidationErrorCategory,
  path: string,
  message: string,
  firstPath?: string,
): never {
  throw new EditorDocumentValidationException({ category, path, message, firstPath });
}

function missingField(path: string): never {
  fail("missing-field", path, `Missing field: ${path}`);
}

function invalidType(path: string, expected: string): never {
  fail("invalid-type", path, `Invalid type: ${path} (expected ${expected})`);
}

function invalidValue(path: string, expected: string): never {
  fail("invalid-value", path, `Invalid value: ${path} (expected ${expected})`);
}

function outOfRange(path: string, range: string): never {
  fail("out-of-range", path, `Out of range: ${path} (${range})`);
}

function duplicateId(path: string, firstPath: string): never {
  fail("duplicate-id", path, `Duplicate id: ${path} (first defined at ${firstPath})`, firstPath);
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

function requireArray(value: JsonValue, path: string): JsonValue[] {
  if (!Array.isArray(value)) invalidType(path, "array");
  for (let index = 0; index < value.length; index += 1) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    if (!descriptor || !("value" in descriptor) || descriptor.value === undefined) {
      invalidType(pathIndex(path, index), "defined array item");
    }
  }
  return value;
}

function requireString(value: JsonValue, path: string): string {
  if (typeof value !== "string") invalidType(path, "string");
  return value;
}

function requireNonBlankVerbatimString(value: JsonValue, path: string): string {
  const raw = requireString(value, path);
  if (raw.trim().length === 0) outOfRange(path, "non-empty string");
  return raw;
}

function requireNonBlankId(value: JsonValue, path: string): string {
  return requireNonBlankVerbatimString(value, path);
}

function requireBoolean(value: JsonValue, path: string): boolean {
  if (typeof value !== "boolean") invalidType(path, "boolean");
  return value;
}

function requireFiniteNumber(value: JsonValue, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) invalidType(path, "number");
  return value;
}

function requirePositiveFiniteNumber(value: JsonValue, path: string): number {
  const raw = requireFiniteNumber(value, path);
  if (raw <= 0) outOfRange(path, "> 0");
  return raw;
}

function requireRuntimeHttpDatasetMethod(value: JsonValue, path: string): RuntimeHttpDatasetMethod {
  const raw = requireString(value, path);
  if (raw === RuntimeHttpDatasetMethod.GET || raw === RuntimeHttpDatasetMethod.POST) return raw;
  invalidValue(path, '"GET"|"POST"');
}

function requirePipeFlowControlValue(value: JsonValue, path: string): PipeFlowControlValue {
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  invalidType(path, "string|number|boolean");
}

function requirePipeFlowSpeedMode(value: JsonValue, path: string): PipeFlowSpeedMode {
  const raw = requireString(value, path);
  if (raw === "fixed" || raw === "value") return raw;
  invalidValue(path, '"fixed"|"value"');
}

function isHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

function requireHexColor(value: JsonValue, path: string): string {
  const raw = requireString(value, path);
  if (isHexColor(raw)) return raw;
  invalidValue(path, '"#RRGGBB"');
}

function requireRuntimeVisualRuleTarget(
  value: JsonValue,
  path: string,
): RuntimeVisualRule["target"] {
  const raw = requireString(value, path);
  if (
    raw === "fill" ||
    raw === "stroke" ||
    raw === "opacity" ||
    raw === "visible" ||
    raw === "blink"
  )
    return raw;
  invalidValue(path, '"fill"|"stroke"|"opacity"|"visible"|"blink"');
}

function requireRuntimeVisualRuleMode(
  value: JsonValue,
  path: string,
): "boolean" | "enum" | "threshold" {
  const raw = requireString(value, path);
  if (raw === "boolean" || raw === "enum" || raw === "threshold") return raw;
  invalidValue(path, '"boolean"|"enum"|"threshold"');
}

function assertUniqueIds(items: readonly { id: string }[], collectionPath: string): void {
  const firstPaths = new Map<string, string>();
  items.forEach((item, index) => {
    const path = pathKey(pathIndex(collectionPath, index), "id");
    const firstPath = firstPaths.get(item.id);
    if (firstPath !== undefined) duplicateId(path, firstPath);
    firstPaths.set(item.id, path);
  });
}

function requireNonBlankString(value: JsonValue, path: string): string {
  const raw = requireString(value, path);
  const normalized = raw.trim();
  if (normalized.length === 0) outOfRange(path, "non-empty string");
  return normalized;
}

function parseConnectionPort(value: JsonValue, path: string): ConnectionPort {
  const obj = requireObject(value, path);
  const id = requireNonBlankId(requireField(obj, "id", path), pathKey(path, "id"));
  const name = requireNonBlankString(requireField(obj, "name", path), pathKey(path, "name"));
  const rolePath = pathKey(path, "role");
  const roleValue = requireString(requireField(obj, "role", path), rolePath);
  if (
    roleValue !== ConnectionPortRole.INLET &&
    roleValue !== ConnectionPortRole.OUTLET &&
    roleValue !== ConnectionPortRole.BIDIRECTIONAL
  ) {
    invalidValue(rolePath, '"inlet"|"outlet"|"bidirectional"');
  }
  const category = requireNonBlankString(
    requireField(obj, "category", path),
    pathKey(path, "category"),
  );

  const descriptionValue = getField(obj, "description");
  const description =
    descriptionValue === undefined
      ? undefined
      : requireString(descriptionValue, pathKey(path, "description")).trim() || undefined;
  const mediumValue = getField(obj, "medium");
  const medium =
    mediumValue === undefined
      ? undefined
      : requireNonBlankString(mediumValue, pathKey(path, "medium"));

  const positionPath = pathKey(path, "position");
  const positionObj = requireObject(requireField(obj, "position", path), positionPath);
  const position = {
    x: requireNumberInRange(
      requireField(positionObj, "x", positionPath),
      pathKey(positionPath, "x"),
      0,
      1,
    ),
    y: requireNumberInRange(
      requireField(positionObj, "y", positionPath),
      pathKey(positionPath, "y"),
      0,
      1,
    ),
  };

  const outwardPath = pathKey(path, "outward");
  const outwardObj = requireObject(requireField(obj, "outward", path), outwardPath);
  const outwardX = requireFiniteNumber(
    requireField(outwardObj, "x", outwardPath),
    pathKey(outwardPath, "x"),
  );
  const outwardY = requireFiniteNumber(
    requireField(outwardObj, "y", outwardPath),
    pathKey(outwardPath, "y"),
  );
  const outwardLength = Math.hypot(outwardX, outwardY);
  if (!Number.isFinite(outwardLength) || outwardLength === 0) {
    outOfRange(outwardPath, "finite non-zero vector");
  }

  const port: ConnectionPort = {
    id,
    name,
    role: roleValue,
    category,
    position,
    outward: { x: outwardX / outwardLength, y: outwardY / outwardLength },
  };
  if (description) port.description = description;
  if (medium) port.medium = medium;
  return port;
}

function parseConnectionPorts(
  value: JsonValue | undefined,
  path: string,
): ConnectionPort[] | undefined {
  if (value === undefined) return undefined;
  const ports = requireArray(value, path).map((port, index) =>
    parseConnectionPort(port, pathIndex(path, index)),
  );
  assertUniqueIds(ports, path);
  return ports.length > 0 ? ports : undefined;
}

export function decodeConnectionPortsValue(
  value: unknown,
  path = "connectionPorts",
): ConnectionPortsValidationResult {
  try {
    const ports = parseConnectionPorts(value as JsonValue, path);
    return { ok: true, value: ports ?? [] };
  } catch (error) {
    return validationFailure(error);
  }
}

function parseRuntimeVisualRule(value: JsonValue, path: string): RuntimeVisualRule {
  const obj = requireObject(value, path);

  const idPath = pathKey(path, "id");
  const propertyIdPath = pathKey(path, "propertyId");
  const targetPath = pathKey(path, "target");
  const modePath = pathKey(path, "mode");
  const casesPath = pathKey(path, "cases");

  const id = requireNonBlankId(requireField(obj, "id", path), idPath);

  const propertyIdRaw = requireString(requireField(obj, "propertyId", path), propertyIdPath);
  const propertyId = propertyIdRaw.trim();

  const target = requireRuntimeVisualRuleTarget(requireField(obj, "target", path), targetPath);
  const mode = requireRuntimeVisualRuleMode(requireField(obj, "mode", path), modePath);
  const casesArray = requireArray(requireField(obj, "cases", path), casesPath);

  if (target === "opacity" || target === "blink") {
    if (mode === "boolean") {
      const cases = casesArray.map((item, index) => {
        const casePath = pathIndex(casesPath, index);
        const caseObj = requireObject(item, casePath);
        return {
          when: requireBoolean(requireField(caseObj, "when", casePath), pathKey(casePath, "when")),
          value: requireNumberInRange(
            requireField(caseObj, "value", casePath),
            pathKey(casePath, "value"),
            0,
            1,
          ),
        };
      });
      return { id, propertyId, target, mode: "boolean", cases };
    }

    if (mode === "enum") {
      const cases = casesArray.map((item, index) => {
        const casePath = pathIndex(casesPath, index);
        const caseObj = requireObject(item, casePath);
        return {
          when: requirePipeFlowControlValue(
            requireField(caseObj, "when", casePath),
            pathKey(casePath, "when"),
          ),
          value: requireNumberInRange(
            requireField(caseObj, "value", casePath),
            pathKey(casePath, "value"),
            0,
            1,
          ),
        };
      });
      return { id, propertyId, target, mode: "enum", cases };
    }

    const cases = casesArray.map((item, index) => {
      const casePath = pathIndex(casesPath, index);
      const caseObj = requireObject(item, casePath);
      const whenObj = requireObject(
        requireField(caseObj, "when", casePath),
        pathKey(casePath, "when"),
      );
      const minValue = getField(whenObj, "min");
      const maxValue = getField(whenObj, "max");
      const min =
        minValue === undefined
          ? undefined
          : requireFiniteNumber(minValue, pathKey(pathKey(casePath, "when"), "min"));
      const max =
        maxValue === undefined
          ? undefined
          : requireFiniteNumber(maxValue, pathKey(pathKey(casePath, "when"), "max"));
      return {
        when: { min, max },
        value: requireNumberInRange(
          requireField(caseObj, "value", casePath),
          pathKey(casePath, "value"),
          0,
          1,
        ),
      };
    });
    return { id, propertyId, target, mode: "threshold", cases };
  }

  if (target === "visible") {
    if (mode === "boolean") {
      const cases = casesArray.map((item, index) => {
        const casePath = pathIndex(casesPath, index);
        const caseObj = requireObject(item, casePath);
        return {
          when: requireBoolean(requireField(caseObj, "when", casePath), pathKey(casePath, "when")),
          value: requireBoolean(
            requireField(caseObj, "value", casePath),
            pathKey(casePath, "value"),
          ),
        };
      });
      return { id, propertyId, target, mode: "boolean", cases };
    }

    if (mode === "enum") {
      const cases = casesArray.map((item, index) => {
        const casePath = pathIndex(casesPath, index);
        const caseObj = requireObject(item, casePath);
        return {
          when: requirePipeFlowControlValue(
            requireField(caseObj, "when", casePath),
            pathKey(casePath, "when"),
          ),
          value: requireBoolean(
            requireField(caseObj, "value", casePath),
            pathKey(casePath, "value"),
          ),
        };
      });
      return { id, propertyId, target, mode: "enum", cases };
    }

    const cases = casesArray.map((item, index) => {
      const casePath = pathIndex(casesPath, index);
      const caseObj = requireObject(item, casePath);
      const whenObj = requireObject(
        requireField(caseObj, "when", casePath),
        pathKey(casePath, "when"),
      );
      const minValue = getField(whenObj, "min");
      const maxValue = getField(whenObj, "max");
      const min =
        minValue === undefined
          ? undefined
          : requireFiniteNumber(minValue, pathKey(pathKey(casePath, "when"), "min"));
      const max =
        maxValue === undefined
          ? undefined
          : requireFiniteNumber(maxValue, pathKey(pathKey(casePath, "when"), "max"));
      return {
        when: { min, max },
        value: requireBoolean(requireField(caseObj, "value", casePath), pathKey(casePath, "value")),
      };
    });
    return { id, propertyId, target, mode: "threshold", cases };
  }

  if (mode === "boolean") {
    const cases = casesArray.map((item, index) => {
      const casePath = pathIndex(casesPath, index);
      const caseObj = requireObject(item, casePath);
      return {
        when: requireBoolean(requireField(caseObj, "when", casePath), pathKey(casePath, "when")),
        value: requireHexColor(
          requireField(caseObj, "value", casePath),
          pathKey(casePath, "value"),
        ),
      };
    });
    return { id, propertyId, target, mode: "boolean", cases };
  }

  if (mode === "enum") {
    const cases = casesArray.map((item, index) => {
      const casePath = pathIndex(casesPath, index);
      const caseObj = requireObject(item, casePath);
      return {
        when: requirePipeFlowControlValue(
          requireField(caseObj, "when", casePath),
          pathKey(casePath, "when"),
        ),
        value: requireHexColor(
          requireField(caseObj, "value", casePath),
          pathKey(casePath, "value"),
        ),
      };
    });
    return { id, propertyId, target, mode: "enum", cases };
  }

  const cases = casesArray.map((item, index) => {
    const casePath = pathIndex(casesPath, index);
    const caseObj = requireObject(item, casePath);
    const whenObj = requireObject(
      requireField(caseObj, "when", casePath),
      pathKey(casePath, "when"),
    );
    const minValue = getField(whenObj, "min");
    const maxValue = getField(whenObj, "max");
    const min =
      minValue === undefined
        ? undefined
        : requireFiniteNumber(minValue, pathKey(pathKey(casePath, "when"), "min"));
    const max =
      maxValue === undefined
        ? undefined
        : requireFiniteNumber(maxValue, pathKey(pathKey(casePath, "when"), "max"));
    return {
      when: { min, max },
      value: requireHexColor(requireField(caseObj, "value", casePath), pathKey(casePath, "value")),
    };
  });
  return { id, propertyId, target, mode: "threshold", cases };
}

function parseRuntimeHttpDatasetEntry(value: JsonValue, path: string): RuntimeHttpDatasetEntry {
  const obj = requireObject(value, path);
  const idPath = pathKey(path, "id");
  const keyPath = pathKey(path, "key");
  const valuePath = pathKey(path, "value");
  const enabledPath = pathKey(path, "enabled");

  const id = requireNonBlankId(requireField(obj, "id", path), idPath);

  return {
    id,
    key: requireString(requireField(obj, "key", path), keyPath),
    value: requireString(requireField(obj, "value", path), valuePath),
    enabled: requireBoolean(requireField(obj, "enabled", path), enabledPath),
  };
}

function parseRuntimeHttpDatasetMapping(value: JsonValue, path: string): RuntimeHttpDatasetMapping {
  const obj = requireObject(value, path);
  const mode = requireString(requireField(obj, "mode", path), pathKey(path, "mode"));

  if (mode === "v1") return { mode: "v1" };

  if (mode === "object") {
    return {
      mode: "object",
      objectPath: requireString(requireField(obj, "objectPath", path), pathKey(path, "objectPath")),
    };
  }

  if (mode === "array") {
    return {
      mode: "array",
      arrayPath: requireString(requireField(obj, "arrayPath", path), pathKey(path, "arrayPath")),
      keyField: requireString(requireField(obj, "keyField", path), pathKey(path, "keyField")),
      valueField: requireString(requireField(obj, "valueField", path), pathKey(path, "valueField")),
    };
  }

  invalidValue(pathKey(path, "mode"), '"v1"|"object"|"array"');
}

function parseRuntimeHttpDataset(value: JsonValue, path: string): RuntimeHttpDataset {
  const obj = requireObject(value, path);
  const idPath = pathKey(path, "id");
  const namePath = pathKey(path, "name");
  const requestPath = pathKey(path, "request");
  const requestObj = requireObject(requireField(obj, "request", path), requestPath);

  const id = requireNonBlankId(requireField(obj, "id", path), idPath);

  const queryValue = requireField(requestObj, "query", requestPath);
  const headersValue = requireField(requestObj, "headers", requestPath);
  const bodyJsonValue = getField(requestObj, "bodyJson");
  const bodyJson =
    bodyJsonValue === undefined
      ? undefined
      : requireString(bodyJsonValue, pathKey(requestPath, "bodyJson"));
  const queryPath = pathKey(requestPath, "query");
  const query = requireArray(queryValue, queryPath).map((entry, index) =>
    parseRuntimeHttpDatasetEntry(entry, pathIndex(queryPath, index)),
  );
  assertUniqueIds(query, queryPath);
  const headersPath = pathKey(requestPath, "headers");
  const headers = requireArray(headersValue, headersPath).map((entry, index) =>
    parseRuntimeHttpDatasetEntry(entry, pathIndex(headersPath, index)),
  );
  assertUniqueIds(headers, headersPath);

  return {
    id,
    name: requireString(requireField(obj, "name", path), namePath),
    enabled: requireBoolean(requireField(obj, "enabled", path), pathKey(path, "enabled")),
    request: {
      method: requireRuntimeHttpDatasetMethod(
        requireField(requestObj, "method", requestPath),
        pathKey(requestPath, "method"),
      ),
      url: requireString(requireField(requestObj, "url", requestPath), pathKey(requestPath, "url")),
      query,
      headers,
      ...(bodyJson === undefined ? {} : { bodyJson }),
      includeRequiredKeys: requireBoolean(
        requireField(requestObj, "includeRequiredKeys", requestPath),
        pathKey(requestPath, "includeRequiredKeys"),
      ),
      requiredKeysParamName: requireString(
        requireField(requestObj, "requiredKeysParamName", requestPath),
        pathKey(requestPath, "requiredKeysParamName"),
      ),
      intervalMs: requirePositiveFiniteNumber(
        requireField(requestObj, "intervalMs", requestPath),
        pathKey(requestPath, "intervalMs"),
      ),
      timeoutMs: requirePositiveFiniteNumber(
        requireField(requestObj, "timeoutMs", requestPath),
        pathKey(requestPath, "timeoutMs"),
      ),
    },
    mapping: parseRuntimeHttpDatasetMapping(
      requireField(obj, "mapping", path),
      pathKey(path, "mapping"),
    ),
  };
}

function parseRuntimeHttpDatasets(value: JsonValue | undefined): RuntimeHttpDataset[] | undefined {
  if (value === undefined) return undefined;
  const datasetsArray = requireArray(value, "runtimeDatasets");
  const datasets = datasetsArray.map((dataset, index) =>
    parseRuntimeHttpDataset(dataset, pathIndex("runtimeDatasets", index)),
  );
  assertUniqueIds(datasets, "runtimeDatasets");
  return datasets;
}

export function decodeRuntimeHttpDatasetValue(value: unknown): RuntimeHttpDatasetValidationResult {
  try {
    return { ok: true, value: parseRuntimeHttpDataset(value as JsonValue, "runtimeDataset") };
  } catch (error) {
    return validationFailure(error);
  }
}

function parsePipeFlowValueList(
  obj: JsonObject,
  key: "flowActiveValues" | "flowReverseValues",
  path: string,
): PipeFlowControlValue[] | undefined {
  const values = getField(obj, key);
  if (values === undefined) return undefined;
  const arrayPath = pathKey(path, key);
  const array = requireArray(values, arrayPath);
  return array.map((item, index) => requirePipeFlowControlValue(item, pathIndex(arrayPath, index)));
}

function requireIntInRange(value: JsonValue, path: string, min: number, max: number): number {
  const numberValue = requireFiniteNumber(value, path);
  if (!Number.isInteger(numberValue)) invalidType(path, "integer");
  if (numberValue < min || numberValue > max) outOfRange(path, `${min}..${max}`);
  return numberValue;
}

function requireNumberInRange(value: JsonValue, path: string, min: number, max: number): number {
  const numberValue = requireFiniteNumber(value, path);
  if (numberValue < min || numberValue > max) outOfRange(path, `${min}..${max}`);
  return numberValue;
}

function requireCanvasSizeMode(value: JsonValue, path: string): CanvasConfig["sizeMode"] {
  const raw = requireString(value, path);
  if (raw === CanvasSizeMode.FIT || raw === CanvasSizeMode.FIXED) return raw;
  invalidValue(path, `"${CanvasSizeMode.FIT}"|"${CanvasSizeMode.FIXED}"`);
}

function requireBindingAlign(
  value: JsonValue,
  path: string,
): DataBindingItem["relativeVisual"]["align"] {
  const raw = requireString(value, path);
  if (raw === "left" || raw === "center" || raw === "right") return raw;
  invalidValue(path, `"left"|"center"|"right"`);
}

function requirePageNumber(value: JsonValue, path: string): number {
  const page = requireFiniteNumber(value, path);
  if (!Number.isInteger(page)) invalidType(path, "integer");
  if (page < 1) outOfRange(path, ">= 1");
  return page;
}

function parseCanvasUnderlay(value: JsonValue, path: string): CanvasUnderlay {
  const obj = requireObject(value, path);
  const field = (key: string): JsonValue => requireField(obj, key, path);
  const kindPath = pathKey(path, "kind");
  if (requireString(field("kind"), kindPath) !== CanvasUnderlayKind.PDF) {
    invalidValue(kindPath, `"${CanvasUnderlayKind.PDF}"`);
  }
  const pageSizePath = pathKey(path, "pageSize");
  const pageSizeObj = requireObject(field("pageSize"), pageSizePath);
  const underlay: CanvasUnderlay = {
    kind: CanvasUnderlayKind.PDF,
    src: requireNonBlankVerbatimString(field("src"), pathKey(path, "src")),
    page: requirePageNumber(field("page"), pathKey(path, "page")),
    pageSize: {
      width: requirePositiveFiniteNumber(
        requireField(pageSizeObj, "width", pageSizePath),
        pathKey(pageSizePath, "width"),
      ),
      height: requirePositiveFiniteNumber(
        requireField(pageSizeObj, "height", pageSizePath),
        pathKey(pageSizePath, "height"),
      ),
    },
    width: requireIntInRange(field("width"), pathKey(path, "width"), 1, UNDERLAY_MAX_WORLD_SIZE),
    height: requireIntInRange(field("height"), pathKey(path, "height"), 1, UNDERLAY_MAX_WORLD_SIZE),
    opacity: requireNumberInRange(field("opacity"), pathKey(path, "opacity"), 0, 1),
    visible: requireBoolean(field("visible"), pathKey(path, "visible")),
  };
  const fileName = getField(obj, "fileName");
  if (fileName !== undefined)
    underlay.fileName = requireString(fileName, pathKey(path, "fileName"));
  return underlay;
}

export type CanvasUnderlayValidationResult =
  | { ok: true; value: CanvasUnderlay }
  | { ok: false; error: EditorDocumentValidationError };

export function decodeCanvasUnderlayValue(
  value: unknown,
  path = "underlay",
): CanvasUnderlayValidationResult {
  try {
    return { ok: true, value: parseCanvasUnderlay(value as JsonValue, path) };
  } catch (error) {
    return validationFailure(error);
  }
}

function parseCanvas(value: JsonValue, path: string, parseUnderlay: boolean): CanvasConfig {
  const obj = requireObject(value, path);

  const sizeModePath = pathKey(path, "sizeMode");
  const sizeMode = requireCanvasSizeMode(requireField(obj, "sizeMode", path), sizeModePath);

  const fixedSizePath = pathKey(path, "fixedSize");
  const fixedSizeObj = requireObject(requireField(obj, "fixedSize", path), fixedSizePath);

  const fixedWidthPath = pathKey(fixedSizePath, "width");
  const fixedHeightPath = pathKey(fixedSizePath, "height");
  const fixedWidth = requireIntInRange(
    requireField(fixedSizeObj, "width", fixedSizePath),
    fixedWidthPath,
    1,
    16384,
  );
  const fixedHeight = requireIntInRange(
    requireField(fixedSizeObj, "height", fixedSizePath),
    fixedHeightPath,
    1,
    16384,
  );

  const backgroundColorPath = pathKey(path, "backgroundColor");
  const backgroundColor = requireString(
    requireField(obj, "backgroundColor", path),
    backgroundColorPath,
  );

  const gridPath = pathKey(path, "grid");
  const gridObj = requireObject(requireField(obj, "grid", path), gridPath);

  const gridEnabledPath = pathKey(gridPath, "enabled");
  const gridSizePath = pathKey(gridPath, "size");
  const gridColorPath = pathKey(gridPath, "color");
  const gridOpacityPath = pathKey(gridPath, "opacity");
  const gridStrokeWidthPath = pathKey(gridPath, "strokeWidth");

  const gridEnabled = requireBoolean(requireField(gridObj, "enabled", gridPath), gridEnabledPath);
  const gridSize = requireIntInRange(requireField(gridObj, "size", gridPath), gridSizePath, 4, 512);
  const gridColor = requireString(requireField(gridObj, "color", gridPath), gridColorPath);
  const gridOpacity = requireNumberInRange(
    requireField(gridObj, "opacity", gridPath),
    gridOpacityPath,
    0,
    1,
  );
  const gridStrokeWidth = requireIntInRange(
    requireField(gridObj, "strokeWidth", gridPath),
    gridStrokeWidthPath,
    1,
    8,
  );

  const snappingValue = getField(obj, "snapping");
  let snapping: CanvasConfig["snapping"];
  if (snappingValue !== undefined) {
    const snappingPath = pathKey(path, "snapping");
    const snappingObj = requireObject(snappingValue, snappingPath);
    snapping = {
      enabled: requireBoolean(
        requireField(snappingObj, "enabled", snappingPath),
        pathKey(snappingPath, "enabled"),
      ),
    };
  }

  const canvas: CanvasConfig = {
    sizeMode,
    fixedSize: { width: fixedWidth, height: fixedHeight },
    backgroundColor,
    grid: {
      enabled: gridEnabled,
      size: gridSize,
      color: gridColor,
      opacity: gridOpacity,
      strokeWidth: gridStrokeWidth,
    },
  };
  if (snapping) canvas.snapping = snapping;
  const underlayValue = parseUnderlay ? getField(obj, "underlay") : undefined;
  if (underlayValue !== undefined) {
    canvas.underlay = parseCanvasUnderlay(underlayValue, pathKey(path, "underlay"));
  }
  return canvas;
}

function parseDataBindingItem(value: JsonValue, path: string): DataBindingItem {
  const obj = requireObject(value, path);

  const idPath = pathKey(path, "id");
  const propertyIdPath = pathKey(path, "propertyId");
  const propertyNamePath = pathKey(path, "propertyName");

  const id = requireNonBlankId(requireField(obj, "id", path), idPath);
  const propertyId = requireString(requireField(obj, "propertyId", path), propertyIdPath);
  const propertyName = requireString(requireField(obj, "propertyName", path), propertyNamePath);

  const relativeVisualPath = pathKey(path, "relativeVisual");
  const relativeObj = requireObject(requireField(obj, "relativeVisual", path), relativeVisualPath);

  const relativeXPath = pathKey(relativeVisualPath, "x");
  const relativeYPath = pathKey(relativeVisualPath, "y");
  const relativeFontSizePath = pathKey(relativeVisualPath, "fontSize");
  const relativeFillPath = pathKey(relativeVisualPath, "fill");
  const relativeFontFamilyPath = pathKey(relativeVisualPath, "fontFamily");
  const relativeAlignPath = pathKey(relativeVisualPath, "align");
  const relativeVisiblePath = pathKey(relativeVisualPath, "visible");

  const x = requireFiniteNumber(requireField(relativeObj, "x", relativeVisualPath), relativeXPath);
  const y = requireFiniteNumber(requireField(relativeObj, "y", relativeVisualPath), relativeYPath);
  const fontSize = requireFiniteNumber(
    requireField(relativeObj, "fontSize", relativeVisualPath),
    relativeFontSizePath,
  );
  if (fontSize < 1) outOfRange(relativeFontSizePath, ">= 1");

  const fill = requireString(
    requireField(relativeObj, "fill", relativeVisualPath),
    relativeFillPath,
  );
  const fontFamily = requireString(
    requireField(relativeObj, "fontFamily", relativeVisualPath),
    relativeFontFamilyPath,
  );
  const align = requireBindingAlign(
    requireField(relativeObj, "align", relativeVisualPath),
    relativeAlignPath,
  );
  const visible = requireBoolean(
    requireField(relativeObj, "visible", relativeVisualPath),
    relativeVisiblePath,
  );

  const formatPath = pathKey(path, "format");
  const formatObj = requireObject(requireField(obj, "format", path), formatPath);

  const unitPath = pathKey(formatPath, "unit");
  const precisionPath = pathKey(formatPath, "precision");
  const prefixPath = pathKey(formatPath, "prefix");
  const suffixPath = pathKey(formatPath, "suffix");

  const unit = requireString(requireField(formatObj, "unit", formatPath), unitPath);
  const precision = requireIntInRange(
    requireField(formatObj, "precision", formatPath),
    precisionPath,
    0,
    6,
  );

  const prefixRaw = getField(formatObj, "prefix");
  const suffixRaw = getField(formatObj, "suffix");
  const prefix = prefixRaw === undefined ? undefined : requireString(prefixRaw, prefixPath);
  const suffix = suffixRaw === undefined ? undefined : requireString(suffixRaw, suffixPath);

  return {
    id,
    propertyId,
    propertyName,
    relativeVisual: {
      x,
      y,
      fontSize,
      fill,
      fontFamily,
      align,
      visible,
    },
    format: {
      unit,
      precision,
      prefix,
      suffix,
    },
  };
}

function parseFinitePoint(value: JsonValue, path: string): { x: number; y: number } {
  const point = requireObject(value, path);
  return {
    x: requireFiniteNumber(requireField(point, "x", path), pathKey(path, "x")),
    y: requireFiniteNumber(requireField(point, "y", path), pathKey(path, "y")),
  };
}

function parseConnectionRouteGeometry(
  value: JsonValue,
  path: string,
): Extract<NonNullable<NodeInstance["geometryData"]>, { kind: "connection_route" }> {
  const geometry = requireObject(value, path);
  const kindPath = pathKey(path, "kind");
  const kind = requireString(requireField(geometry, "kind", path), kindPath);
  if (kind !== "connection_route") invalidValue(kindPath, '"connection_route"');

  const connectionIdPath = pathKey(path, "connectionId");
  const connectionId = requireNonBlankId(
    requireField(geometry, "connectionId", path),
    connectionIdPath,
  );
  const modePath = pathKey(path, "mode");
  const mode = requireString(requireField(geometry, "mode", path), modePath);
  if (mode !== "orthogonal" && mode !== "free") {
    invalidValue(modePath, '"orthogonal"|"free"');
  }

  const waypointsPath = pathKey(path, "waypoints");
  const waypoints = requireArray(requireField(geometry, "waypoints", path), waypointsPath).map(
    (waypointValue, index) => {
      const waypointPath = pathIndex(waypointsPath, index);
      const waypoint = requireObject(waypointValue, waypointPath);
      return {
        id: requireNonBlankId(
          requireField(waypoint, "id", waypointPath),
          pathKey(waypointPath, "id"),
        ),
        position: parseFinitePoint(
          requireField(waypoint, "position", waypointPath),
          pathKey(waypointPath, "position"),
        ),
      };
    },
  );
  assertUniqueIds(waypoints, waypointsPath);

  const pointsPath = pathKey(path, "points");
  const points = requireArray(requireField(geometry, "points", path), pointsPath).map(
    (point, index) => parseFinitePoint(point, pathIndex(pointsPath, index)),
  );
  if (points.length < 2) outOfRange(pointsPath, "length >= 2");

  const clearancePath = pathKey(path, "clearance");
  const clearance = requireFiniteNumber(requireField(geometry, "clearance", path), clearancePath);
  if (clearance < 0) outOfRange(clearancePath, ">= 0");
  const leadLengthPath = pathKey(path, "leadLength");
  const leadLength = requireFiniteNumber(
    requireField(geometry, "leadLength", path),
    leadLengthPath,
  );
  if (leadLength <= 0) outOfRange(leadLengthPath, "> 0");

  return { kind: "connection_route", connectionId, mode, waypoints, points, clearance, leadLength };
}

function parseNodeInstance(value: JsonValue, path: string, parsePorts: boolean): NodeInstance {
  const obj = requireObject(value, path);

  const idPath = pathKey(path, "id");
  const typePath = pathKey(path, "type");
  const namePath = pathKey(path, "name");

  const id = requireNonBlankId(requireField(obj, "id", path), idPath);
  const type = requireString(requireField(obj, "type", path), typePath);
  const name = requireString(requireField(obj, "name", path), namePath);
  const connectionPorts = parsePorts
    ? parseConnectionPorts(getField(obj, "connectionPorts"), pathKey(path, "connectionPorts"))
    : undefined;

  const geometryDataValue = getField(obj, "geometryData");
  const geometryDataPath = pathKey(path, "geometryData");
  let geometryData: NodeInstance["geometryData"] = undefined;

  if (geometryDataValue !== undefined && type === "connection_route") {
    geometryData = parseConnectionRouteGeometry(geometryDataValue, geometryDataPath);
  } else if (geometryDataValue !== undefined) {
    if (type !== "pipe_path") invalidValue(geometryDataPath, `only allowed for type="pipe_path"`);

    const geometryObj = requireObject(geometryDataValue, geometryDataPath);
    const kindPath = pathKey(geometryDataPath, "kind");
    const kind = requireString(requireField(geometryObj, "kind", geometryDataPath), kindPath);
    if (kind !== "pipe_path") invalidValue(kindPath, `"pipe_path"`);

    const pointsPath = pathKey(geometryDataPath, "points");
    const pointsArray = requireArray(
      requireField(geometryObj, "points", geometryDataPath),
      pointsPath,
    );
    if (pointsArray.length < 2) outOfRange(pointsPath, "length >= 2");

    const points = pointsArray.map((pointValue, index) => {
      const pointPath = pathIndex(pointsPath, index);
      const pointObj = requireObject(pointValue, pointPath);

      const xPath = pathKey(pointPath, "x");
      const yPath = pathKey(pointPath, "y");

      const x = requireFiniteNumber(requireField(pointObj, "x", pointPath), xPath);
      const y = requireFiniteNumber(requireField(pointObj, "y", pointPath), yPath);
      return { x, y };
    });

    const cornerRadiusPath = pathKey(geometryDataPath, "cornerRadius");
    const cornerRadiusValue = getField(geometryObj, "cornerRadius");
    const cornerRadius =
      cornerRadiusValue === undefined
        ? 0
        : requireFiniteNumber(cornerRadiusValue, cornerRadiusPath);
    if (cornerRadius < 0) outOfRange(cornerRadiusPath, ">= 0");

    const dashedPath = pathKey(geometryDataPath, "dashed");
    const dashedValue = getField(geometryObj, "dashed");
    const dashed = dashedValue === undefined ? false : requireBoolean(dashedValue, dashedPath);

    const arrowStartPath = pathKey(geometryDataPath, "arrowStart");
    const arrowStartValue = getField(geometryObj, "arrowStart");
    const arrowStart =
      arrowStartValue === undefined ? false : requireBoolean(arrowStartValue, arrowStartPath);

    const arrowEndPath = pathKey(geometryDataPath, "arrowEnd");
    const arrowEndValue = getField(geometryObj, "arrowEnd");
    const arrowEnd =
      arrowEndValue === undefined ? false : requireBoolean(arrowEndValue, arrowEndPath);

    const flowEnabledPath = pathKey(geometryDataPath, "flowEnabled");
    const flowEnabledValue = getField(geometryObj, "flowEnabled");
    const flowEnabled =
      flowEnabledValue === undefined
        ? undefined
        : requireBoolean(flowEnabledValue, flowEnabledPath);

    const flowBindingKeyPath = pathKey(geometryDataPath, "flowBindingKey");
    const flowBindingKeyValue = getField(geometryObj, "flowBindingKey");
    const flowBindingKey =
      flowBindingKeyValue === undefined
        ? undefined
        : requireString(flowBindingKeyValue, flowBindingKeyPath);

    const flowActiveValues = parsePipeFlowValueList(
      geometryObj,
      "flowActiveValues",
      geometryDataPath,
    );
    const flowReverseValues = parsePipeFlowValueList(
      geometryObj,
      "flowReverseValues",
      geometryDataPath,
    );

    const flowSpeedModePath = pathKey(geometryDataPath, "flowSpeedMode");
    const flowSpeedModeValue = getField(geometryObj, "flowSpeedMode");
    const flowSpeedMode =
      flowSpeedModeValue === undefined
        ? undefined
        : requirePipeFlowSpeedMode(flowSpeedModeValue, flowSpeedModePath);

    const flowSpeedPath = pathKey(geometryDataPath, "flowSpeed");
    const flowSpeedValue = getField(geometryObj, "flowSpeed");
    const flowSpeed =
      flowSpeedValue === undefined ? undefined : requireFiniteNumber(flowSpeedValue, flowSpeedPath);
    if (flowSpeed !== undefined && flowSpeed < 0) outOfRange(flowSpeedPath, ">= 0");

    const flowSpeedBindingKeyPath = pathKey(geometryDataPath, "flowSpeedBindingKey");
    const flowSpeedBindingKeyValue = getField(geometryObj, "flowSpeedBindingKey");
    const flowSpeedBindingKey =
      flowSpeedBindingKeyValue === undefined
        ? undefined
        : requireString(flowSpeedBindingKeyValue, flowSpeedBindingKeyPath);

    geometryData = {
      kind: "pipe_path",
      points,
      cornerRadius,
      dashed,
      arrowStart,
      arrowEnd,
      flowEnabled,
      flowBindingKey,
      flowActiveValues,
      flowReverseValues,
      flowSpeedMode,
      flowSpeed,
      flowSpeedBindingKey,
    };
  } else if (type === "pipe_path" || type === "connection_route") {
    missingField(geometryDataPath);
  }

  const visualPath = pathKey(path, "visual");
  const visualObj = requireObject(requireField(obj, "visual", path), visualPath);

  const xPath = pathKey(visualPath, "x");
  const yPath = pathKey(visualPath, "y");
  const widthPath = pathKey(visualPath, "width");
  const heightPath = pathKey(visualPath, "height");
  const rotationPath = pathKey(visualPath, "rotation");
  const zIndexPath = pathKey(visualPath, "zIndex");
  const scaleXPath = pathKey(visualPath, "scaleX");
  const scaleYPath = pathKey(visualPath, "scaleY");
  const opacityPath = pathKey(visualPath, "opacity");
  const visiblePath = pathKey(visualPath, "visible");
  const fillPath = pathKey(visualPath, "fill");
  const strokePath = pathKey(visualPath, "stroke");
  const strokeWidthPath = pathKey(visualPath, "strokeWidth");

  const x = requireFiniteNumber(requireField(visualObj, "x", visualPath), xPath);
  const y = requireFiniteNumber(requireField(visualObj, "y", visualPath), yPath);
  const width = requireFiniteNumber(requireField(visualObj, "width", visualPath), widthPath);
  const height = requireFiniteNumber(requireField(visualObj, "height", visualPath), heightPath);
  if (width <= 0) outOfRange(widthPath, "> 0");
  if (height <= 0) outOfRange(heightPath, "> 0");

  const rotation = requireFiniteNumber(
    requireField(visualObj, "rotation", visualPath),
    rotationPath,
  );
  const zIndex = requireFiniteNumber(requireField(visualObj, "zIndex", visualPath), zIndexPath);
  const scaleX = requireFiniteNumber(requireField(visualObj, "scaleX", visualPath), scaleXPath);
  const scaleY = requireFiniteNumber(requireField(visualObj, "scaleY", visualPath), scaleYPath);
  const opacity = requireNumberInRange(
    requireField(visualObj, "opacity", visualPath),
    opacityPath,
    0,
    1,
  );
  const visible = requireBoolean(requireField(visualObj, "visible", visualPath), visiblePath);
  const fill = requireString(requireField(visualObj, "fill", visualPath), fillPath);
  const stroke = requireString(requireField(visualObj, "stroke", visualPath), strokePath);
  const strokeWidth = requireFiniteNumber(
    requireField(visualObj, "strokeWidth", visualPath),
    strokeWidthPath,
  );
  if (strokeWidth < 0) outOfRange(strokeWidthPath, ">= 0");

  const businessDataValue = getField(obj, "businessData");
  const businessDataPath = pathKey(path, "businessData");

  let deviceInfo: NodeInstance["businessData"]["deviceInfo"] = { isBound: false };
  let dataBindings: DataBindingItem[] = [];

  if (businessDataValue !== undefined) {
    const businessDataObj = requireObject(businessDataValue, businessDataPath);

    const deviceInfoValue = getField(businessDataObj, "deviceInfo");
    const deviceInfoPath = pathKey(businessDataPath, "deviceInfo");
    if (deviceInfoValue !== undefined) {
      const deviceInfoObj = requireObject(deviceInfoValue, deviceInfoPath);
      const isBoundValue = getField(deviceInfoObj, "isBound");
      const isBoundPath = pathKey(deviceInfoPath, "isBound");
      const isBound =
        isBoundValue === undefined ? false : requireBoolean(isBoundValue, isBoundPath);

      const deviceIdValue = getField(deviceInfoObj, "deviceId");
      const deviceNameValue = getField(deviceInfoObj, "deviceName");
      const deviceId =
        deviceIdValue === undefined
          ? undefined
          : requireString(deviceIdValue, pathKey(deviceInfoPath, "deviceId"));
      const deviceName =
        deviceNameValue === undefined
          ? undefined
          : requireString(deviceNameValue, pathKey(deviceInfoPath, "deviceName"));

      deviceInfo = { isBound, deviceId, deviceName };
    }

    const dataBindingsValue = getField(businessDataObj, "dataBindings");
    const dataBindingsPath = pathKey(businessDataPath, "dataBindings");
    if (dataBindingsValue !== undefined) {
      const bindingsArray = requireArray(dataBindingsValue, dataBindingsPath);
      dataBindings = bindingsArray.map((binding, index) =>
        parseDataBindingItem(binding, pathIndex(dataBindingsPath, index)),
      );
      assertUniqueIds(dataBindings, dataBindingsPath);
    }
  }

  const runtimeStyleValue = getField(obj, "runtimeStyle");
  const runtimeStylePath = pathKey(path, "runtimeStyle");
  let runtimeStyle: NodeInstance["runtimeStyle"] = undefined;
  if (runtimeStyleValue !== undefined) {
    const runtimeStyleObj = requireObject(runtimeStyleValue, runtimeStylePath);
    const visualRulesValue = getField(runtimeStyleObj, "visualRules");
    if (visualRulesValue !== undefined) {
      const visualRulesPath = pathKey(runtimeStylePath, "visualRules");
      const visualRulesArray = requireArray(visualRulesValue, visualRulesPath);
      const visualRules = visualRulesArray.map((rule, index) =>
        parseRuntimeVisualRule(rule, pathIndex(visualRulesPath, index)),
      );
      assertUniqueIds(visualRules, visualRulesPath);
      runtimeStyle = { visualRules };
    }
  }

  const node: NodeInstance = {
    id,
    type,
    name,
    visual: {
      x,
      y,
      width,
      height,
      rotation,
      zIndex,
      scaleX,
      scaleY,
      opacity,
      visible,
      fill,
      stroke,
      strokeWidth,
    },
    geometryData,
    runtimeStyle,
    businessData: {
      deviceInfo,
      dataBindings,
    },
  };
  if (connectionPorts) node.connectionPorts = connectionPorts;
  return node;
}

function parseTopologyEndpoint(value: JsonValue, path: string): TopologicalConnection["source"] {
  const endpoint = requireObject(value, path);
  return {
    nodeId: requireNonBlankId(requireField(endpoint, "nodeId", path), pathKey(path, "nodeId")),
    portId: requireNonBlankId(requireField(endpoint, "portId", path), pathKey(path, "portId")),
  };
}

function parseTopologicalConnection(value: JsonValue, path: string): TopologicalConnection {
  const connection = requireObject(value, path);
  return {
    id: requireNonBlankId(requireField(connection, "id", path), pathKey(path, "id")),
    source: parseTopologyEndpoint(
      requireField(connection, "source", path),
      pathKey(path, "source"),
    ),
    target: parseTopologyEndpoint(
      requireField(connection, "target", path),
      pathKey(path, "target"),
    ),
    routeNodeId: requireNonBlankId(
      requireField(connection, "routeNodeId", path),
      pathKey(path, "routeNodeId"),
    ),
  };
}

function invalidTopology(path: string, detail: string): never {
  fail("invalid-document", path, `Invalid topology: ${path} (${detail})`);
}

function validateTopologyIntegrity(
  nodes: readonly NodeInstance[],
  connections: readonly TopologicalConnection[],
): void {
  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  const connectionsById = new Map(connections.map((connection) => [connection.id, connection]));
  const occupiedPorts = new Set<string>();
  const occupiedRouteNodes = new Set<string>();

  const resolvePort = (endpoint: TopologicalConnection["source"], path: string): ConnectionPort => {
    const node = nodesById.get(endpoint.nodeId);
    if (!node) invalidTopology(pathKey(path, "nodeId"), `node "${endpoint.nodeId}" was not found`);
    const port = node.connectionPorts?.find((candidate) => candidate.id === endpoint.portId);
    if (!port) {
      invalidTopology(
        pathKey(path, "portId"),
        `port "${endpoint.portId}" was not found on node "${endpoint.nodeId}"`,
      );
    }
    return port;
  };

  connections.forEach((connection, index) => {
    const path = pathIndex("topologicalConnections", index);
    const sourcePath = pathKey(path, "source");
    const targetPath = pathKey(path, "target");
    const source = resolvePort(connection.source, sourcePath);
    const target = resolvePort(connection.target, targetPath);

    for (const [endpoint, endpointPath] of [
      [connection.source, sourcePath],
      [connection.target, targetPath],
    ] as const) {
      const occupancyKey = `${endpoint.nodeId}\u0000${endpoint.portId}`;
      if (occupiedPorts.has(occupancyKey)) {
        invalidTopology(endpointPath, `port "${endpoint.portId}" is occupied more than once`);
      }
      occupiedPorts.add(occupancyKey);
    }

    if (
      source.role !== ConnectionPortRole.OUTLET &&
      source.role !== ConnectionPortRole.BIDIRECTIONAL
    ) {
      invalidTopology(sourcePath, `source port role "${source.role}" cannot be a source`);
    }
    if (
      target.role !== ConnectionPortRole.INLET &&
      target.role !== ConnectionPortRole.BIDIRECTIONAL
    ) {
      invalidTopology(targetPath, `target port role "${target.role}" cannot be a target`);
    }
    if (source.category !== target.category) {
      invalidTopology(
        targetPath,
        `connection categories "${source.category}" and "${target.category}" differ`,
      );
    }
    if (source.medium && target.medium && source.medium !== target.medium) {
      invalidTopology(
        targetPath,
        `connection media "${source.medium}" and "${target.medium}" differ`,
      );
    }

    const routePath = pathKey(path, "routeNodeId");
    if (occupiedRouteNodes.has(connection.routeNodeId)) {
      invalidTopology(
        routePath,
        `route node "${connection.routeNodeId}" is referenced more than once`,
      );
    }
    occupiedRouteNodes.add(connection.routeNodeId);
    const routeNode = nodesById.get(connection.routeNodeId);
    if (!routeNode || routeNode.type !== "connection_route") {
      invalidTopology(routePath, `connection route node "${connection.routeNodeId}" was not found`);
    }
    const routeGeometry = routeNode.geometryData;
    if (routeGeometry?.kind !== "connection_route") {
      invalidTopology(
        routePath,
        `node "${connection.routeNodeId}" has no connection route geometry`,
      );
    }
    if (routeGeometry.connectionId !== connection.id) {
      invalidTopology(
        routePath,
        `route back-reference does not match connection "${connection.id}"`,
      );
    }
  });

  nodes.forEach((node, index) => {
    if (node.type !== "connection_route") return;
    const geometry = node.geometryData;
    const path = pathKey(pathKey(pathIndex("nodes", index), "geometryData"), "connectionId");
    if (geometry?.kind !== "connection_route") {
      invalidTopology(path, `node "${node.id}" has no connection route geometry`);
    }
    const connection = connectionsById.get(geometry.connectionId);
    if (!connection) {
      invalidTopology(path, `connection "${geometry.connectionId}" was not found`);
    }
    if (connection.routeNodeId !== node.id) {
      invalidTopology(path, `connection "${geometry.connectionId}" points to another route node`);
    }
  });
}

export function decodeEditorDocumentValue(value: unknown): EditorDocumentValidationResult {
  try {
    const root = value as JsonValue;
    if (!isJsonObject(root)) invalidType("(root)", "object");

    const schemaVersionValue = requireField(root, "schemaVersion", "");
    const schemaVersion = requireFiniteNumber(schemaVersionValue, "schemaVersion");
    if (schemaVersion !== 1 && schemaVersion !== 2 && schemaVersion !== EditorSchemaVersion) {
      fail("unsupported-schema", "schemaVersion", `Unsupported schemaVersion: ${schemaVersion}`);
    }
    const hasTopology = schemaVersion >= 2;

    const canvas = parseCanvas(
      requireField(root, "canvas", ""),
      "canvas",
      schemaVersion === EditorSchemaVersion,
    );
    const nodesValue = requireField(root, "nodes", "");
    const nodesArray = requireArray(nodesValue, "nodes");
    const nodes = nodesArray.map((node, index) =>
      parseNodeInstance(node, pathIndex("nodes", index), hasTopology),
    );
    assertUniqueIds(nodes, "nodes");
    const runtimeDatasets = parseRuntimeHttpDatasets(getField(root, "runtimeDatasets"));
    let topologicalConnections: TopologicalConnection[] = [];
    if (hasTopology) {
      const topologyPath = "topologicalConnections";
      const topology = requireArray(requireField(root, topologyPath, ""), topologyPath);
      topologicalConnections = topology.map((connection, index) =>
        parseTopologicalConnection(connection, pathIndex(topologyPath, index)),
      );
      assertUniqueIds(topologicalConnections, topologyPath);
    }
    validateTopologyIntegrity(nodes, topologicalConnections);

    const document: EditorDocument = {
      schemaVersion: EditorSchemaVersion,
      canvas,
      nodes,
      topologicalConnections,
    };
    if (runtimeDatasets && runtimeDatasets.length > 0) document.runtimeDatasets = runtimeDatasets;

    return {
      ok: true,
      value: document,
    };
  } catch (error) {
    return validationFailure(error);
  }
}
