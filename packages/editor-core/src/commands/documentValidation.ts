import { CanvasSizeMode, EditorSchemaVersion, RuntimeHttpDatasetMethod } from "../types/schema";
import type {
  CanvasConfig,
  DataBindingItem,
  EditorDocument,
  MaterialPortDefinition,
  MaterialPortDirection,
  NodeInstance,
  PendingDataBindingItem,
  PipeConnectionData,
  PipeFlowControlValue,
  PipeFlowSpeedMode,
  RuntimeHttpDataset,
  RuntimeHttpDatasetEntry,
  RuntimeHttpDatasetMapping,
  RuntimeVisualRule,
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

function requireNonBlankId(value: JsonValue, path: string): string {
  const id = requireString(value, path);
  if (id.trim().length === 0) outOfRange(path, "non-empty string");
  return id;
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

function requireMaterialPortDirection(value: JsonValue, path: string): MaterialPortDirection {
  const raw = requireString(value, path);
  if (raw === "input" || raw === "output" || raw === "bidirectional") return raw;
  invalidValue(path, '"input"|"output"|"bidirectional"');
}

function requireNonBlankString(value: JsonValue, path: string): string {
  const raw = requireString(value, path).trim();
  if (raw.length === 0) outOfRange(path, "non-empty string");
  return raw;
}

function requireNumberInUnitInterval(value: JsonValue, path: string): number {
  const raw = requireFiniteNumber(value, path);
  if (raw < 0 || raw > 1) outOfRange(path, "between 0 and 1");
  return raw;
}

function parseMaterialPortDefinition(value: JsonValue, path: string): MaterialPortDefinition {
  const obj = requireObject(value, path);
  const anchorPath = pathKey(path, "anchor");
  const anchor = requireObject(requireField(obj, "anchor", path), anchorPath);

  return {
    id: requireNonBlankString(requireField(obj, "id", path), pathKey(path, "id")),
    direction: requireMaterialPortDirection(
      requireField(obj, "direction", path),
      pathKey(path, "direction"),
    ),
    medium: requireNonBlankString(requireField(obj, "medium", path), pathKey(path, "medium")),
    role: requireNonBlankString(requireField(obj, "role", path), pathKey(path, "role")),
    anchor: {
      x: requireNumberInUnitInterval(
        requireField(anchor, "x", anchorPath),
        pathKey(anchorPath, "x"),
      ),
      y: requireNumberInUnitInterval(
        requireField(anchor, "y", anchorPath),
        pathKey(anchorPath, "y"),
      ),
    },
  };
}

function parsePipeConnectionEndpoint(value: JsonValue, path: string) {
  const obj = requireObject(value, path);
  return {
    nodeId: requireNonBlankId(requireField(obj, "nodeId", path), pathKey(path, "nodeId")),
    portId: requireNonBlankString(requireField(obj, "portId", path), pathKey(path, "portId")),
  };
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
      bodyJson,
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

function parseCanvas(value: JsonValue, path: string): CanvasConfig {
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

  return {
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
}

function parseDataBindingItem(
  value: JsonValue,
  path: string,
  includeV2Fields: boolean,
): DataBindingItem {
  const obj = requireObject(value, path);

  const idPath = pathKey(path, "id");
  const propertyIdPath = pathKey(path, "propertyId");
  const propertyNamePath = pathKey(path, "propertyName");

  const id = requireNonBlankId(requireField(obj, "id", path), idPath);
  const statusValue = includeV2Fields ? getField(obj, "status") : undefined;
  const statusPath = pathKey(path, "status");
  const statusRaw = statusValue === undefined ? "legacy" : requireString(statusValue, statusPath);
  if (statusRaw !== "legacy" && statusRaw !== "resolved") {
    invalidValue(statusPath, '"legacy"|"resolved"');
  }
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
    status: statusRaw,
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

function parsePendingDataBindingItem(value: JsonValue, path: string): PendingDataBindingItem {
  const obj = requireObject(value, path);
  const statusPath = pathKey(path, "status");
  const status = requireString(requireField(obj, "status", path), statusPath);
  if (status !== "pending") invalidValue(statusPath, '"pending"');

  const reasonPath = pathKey(path, "reason");
  const reason = requireString(requireField(obj, "reason", path), reasonPath);
  if (reason !== "no-match" && reason !== "ambiguous-match") {
    invalidValue(reasonPath, '"no-match"|"ambiguous-match"');
  }

  const propertyIdHintValue = getField(obj, "propertyIdHint");
  const propertyIdHint =
    propertyIdHintValue === undefined
      ? undefined
      : requireNonBlankString(propertyIdHintValue, pathKey(path, "propertyIdHint"));
  const item: PendingDataBindingItem = {
    id: requireNonBlankId(requireField(obj, "id", path), pathKey(path, "id")),
    status: "pending",
    propertyName: requireNonBlankString(
      requireField(obj, "propertyName", path),
      pathKey(path, "propertyName"),
    ),
    reason,
  };
  if (propertyIdHint !== undefined) item.propertyIdHint = propertyIdHint;
  return item;
}

function parseNodeInstance(value: JsonValue, path: string, includeV2Fields: boolean): NodeInstance {
  const obj = requireObject(value, path);

  const idPath = pathKey(path, "id");
  const typePath = pathKey(path, "type");
  const namePath = pathKey(path, "name");

  const id = requireNonBlankId(requireField(obj, "id", path), idPath);
  const type = requireString(requireField(obj, "type", path), typePath);
  const name = requireString(requireField(obj, "name", path), namePath);

  const portsValue = includeV2Fields ? getField(obj, "ports") : undefined;
  const portsPath = pathKey(path, "ports");
  let ports: MaterialPortDefinition[] | undefined;
  if (portsValue !== undefined) {
    const portsArray = requireArray(portsValue, portsPath);
    const parsedPorts = portsArray.map((port, index) =>
      parseMaterialPortDefinition(port, pathIndex(portsPath, index)),
    );
    assertUniqueIds(parsedPorts, portsPath);
    if (parsedPorts.length > 0) ports = parsedPorts;
  }

  const geometryDataValue = getField(obj, "geometryData");
  const geometryDataPath = pathKey(path, "geometryData");
  let geometryData: NodeInstance["geometryData"] = undefined;

  if (geometryDataValue !== undefined) {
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
  } else if (type === "pipe_path") {
    missingField(geometryDataPath);
  }

  const connectionDataValue = includeV2Fields ? getField(obj, "connectionData") : undefined;
  const connectionDataPath = pathKey(path, "connectionData");
  let connectionData: PipeConnectionData | undefined;
  if (connectionDataValue !== undefined) {
    if (type !== "pipe_path") {
      invalidValue(connectionDataPath, `only allowed for type="pipe_path"`);
    }
    const connectionDataObj = requireObject(connectionDataValue, connectionDataPath);
    connectionData = {
      source: parsePipeConnectionEndpoint(
        requireField(connectionDataObj, "source", connectionDataPath),
        pathKey(connectionDataPath, "source"),
      ),
      target: parsePipeConnectionEndpoint(
        requireField(connectionDataObj, "target", connectionDataPath),
        pathKey(connectionDataPath, "target"),
      ),
    };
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
  let pendingBindings: PendingDataBindingItem[] | undefined;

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
        parseDataBindingItem(binding, pathIndex(dataBindingsPath, index), includeV2Fields),
      );
      assertUniqueIds(dataBindings, dataBindingsPath);
    }

    const pendingBindingsValue = includeV2Fields
      ? getField(businessDataObj, "pendingBindings")
      : undefined;
    const pendingBindingsPath = pathKey(businessDataPath, "pendingBindings");
    if (pendingBindingsValue !== undefined) {
      const pendingArray = requireArray(pendingBindingsValue, pendingBindingsPath);
      const parsedPending = pendingArray.map((binding, index) =>
        parsePendingDataBindingItem(binding, pathIndex(pendingBindingsPath, index)),
      );
      assertUniqueIds(parsedPending, pendingBindingsPath);

      const resolvedBindingPaths = new Map(
        dataBindings.map((binding, index) => [
          binding.id,
          pathKey(pathIndex(dataBindingsPath, index), "id"),
        ]),
      );
      parsedPending.forEach((binding, index) => {
        const firstPath = resolvedBindingPaths.get(binding.id);
        if (firstPath !== undefined) {
          duplicateId(pathKey(pathIndex(pendingBindingsPath, index), "id"), firstPath);
        }
      });
      if (parsedPending.length > 0) pendingBindings = parsedPending;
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

  const businessData: NodeInstance["businessData"] = {
    deviceInfo,
    dataBindings,
  };
  if (pendingBindings) businessData.pendingBindings = pendingBindings;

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
    businessData,
  };
  if (ports) node.ports = ports;
  if (connectionData) node.connectionData = connectionData;
  return node;
}

function validateSemanticPipeTopology(nodes: readonly NodeInstance[]): void {
  const nodeById = new Map(nodes.map((node, index) => [node.id, { node, index }] as const));

  const resolveEndpoint = (
    endpoint: PipeConnectionData["source"],
    endpointPath: string,
  ): MaterialPortDefinition => {
    const target = nodeById.get(endpoint.nodeId);
    if (!target) invalidValue(pathKey(endpointPath, "nodeId"), "existing node id");

    const port = target.node.ports?.find((candidate) => candidate.id === endpoint.portId);
    if (!port) invalidValue(pathKey(endpointPath, "portId"), "existing port id on referenced node");
    return port;
  };

  nodes.forEach((node, index) => {
    const connection = node.connectionData;
    if (!connection) return;

    const connectionPath = pathKey(pathIndex("nodes", index), "connectionData");
    const sourcePath = pathKey(connectionPath, "source");
    const targetPath = pathKey(connectionPath, "target");
    if (
      connection.source.nodeId === connection.target.nodeId &&
      connection.source.portId === connection.target.portId
    ) {
      invalidValue(pathKey(targetPath, "portId"), "endpoint different from source");
    }
    const sourcePort = resolveEndpoint(connection.source, sourcePath);
    const targetPort = resolveEndpoint(connection.target, targetPath);

    if (sourcePort.direction === "input") {
      invalidValue(pathKey(sourcePath, "portId"), "output or bidirectional port");
    }
    if (targetPort.direction === "output") {
      invalidValue(pathKey(targetPath, "portId"), "input or bidirectional port");
    }
    if (sourcePort.medium !== targetPort.medium) {
      invalidValue(
        pathKey(targetPath, "portId"),
        `port with medium ${JSON.stringify(sourcePort.medium)}`,
      );
    }
  });
}

export function decodeEditorDocumentValue(value: unknown): EditorDocumentValidationResult {
  try {
    const root = value as JsonValue;
    if (!isJsonObject(root)) invalidType("(root)", "object");

    const schemaVersionValue = requireField(root, "schemaVersion", "");
    const schemaVersion = requireFiniteNumber(schemaVersionValue, "schemaVersion");
    if (schemaVersion !== 1 && schemaVersion !== EditorSchemaVersion) {
      fail("unsupported-schema", "schemaVersion", `Unsupported schemaVersion: ${schemaVersion}`);
    }

    const canvas = parseCanvas(requireField(root, "canvas", ""), "canvas");
    const includeV2Fields = schemaVersion === EditorSchemaVersion;
    const nodesValue = requireField(root, "nodes", "");
    const nodesArray = requireArray(nodesValue, "nodes");
    const nodes = nodesArray.map((node, index) =>
      parseNodeInstance(node, pathIndex("nodes", index), includeV2Fields),
    );
    assertUniqueIds(nodes, "nodes");
    validateSemanticPipeTopology(nodes);
    const runtimeDatasets = parseRuntimeHttpDatasets(getField(root, "runtimeDatasets"));

    const document: EditorDocument = {
      schemaVersion: EditorSchemaVersion,
      canvas,
      nodes,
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
