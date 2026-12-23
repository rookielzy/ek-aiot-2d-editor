import { validFrameAsset, MAX_FRAMES } from "../materials/frameAsset";
import { validSvgPart } from "../materials/svgPart";
import { copyCustom, validCustomEffect } from "../runtime/customEffect";
import { flowKeys } from "../types/schema";
import { cloneSequenceStep, validSequenceStep, validScenarios } from "../types/scenario";
import { calculate, symbols, type CalculationFailure } from "../runtime/calculation";
import {
  MAX_DEPTH,
  MAX_NODES,
  MAX_OPERANDS,
  operatorList,
  validOperands,
  operandKind,
  type MotionCondition,
  type ConditionLeaf,
} from "../runtime/conditions";
import { isMechanical } from "../runtime/mechanical";
import { liquidPartsError } from "../runtime/liquidParts";
import { isRangeFill } from "../runtime/rangeFill";
import { validMotionEvents } from "../runtime/motionEvents";
import { isEmphasis } from "../runtime/emphasis";
import { isFlowStyle, isPathTrace, supportsTrace } from "../runtime/pathEffects";
import { parseSignedFlow } from "../runtime/signedFlow";
import { hasStateOutput, styleProperties } from "../runtime/styleRules";
import { isBindableDeviceNode } from "../data-sources/bindings";
import { createEmptyDataSources } from "../data-sources/defaults";
import { hasControlChars, isUnsafeObjectKey } from "../data-sources/json";
import type {
  DataConnection,
  DataConnectionNameEntry,
  DataParameterValue,
  EditorDataSources,
  NodeDeviceBinding,
} from "../data-sources/types";
import { validateConnectionFields } from "../data-sources/validation";
import { UNDERLAY_MAX_WORLD_SIZE } from "../geometry/canvasUnderlay";
import {
  CanvasSizeMode,
  CanvasUnderlayKind,
  ConnectionPortRole,
  EditorSchemaVersion,
  fallbackReasons,
  motionInputs,
  hasExternalPivot,
  ROTATION_LIMITS,
  ROTATION_EASINGS,
  ROTATION_STOPS,
  ROTATION_FINISHES,
  ROTATION_RETRIGGERS,
  ROTATION_TIMING_LIMITS,
  DEFAULT_ROTATION_TIMING,
  transformBounds,
  transformModes,
  supportsDeviceStates,
  supportsStyleRules,
  type StyleRule,
  supportsBodyTransform,
  type BodyTransform,
  type RotationTiming,
} from "../types/schema";
import type {
  CanvasConfig,
  CanvasUnderlay,
  ConnectionPort,
  DataBindingItem,
  MotionEntry,
  EditorDocument,
  NodeInstance,
  PathStyle,
  PipeDataFieldBinding,
  RotationRule,
  RotationFeedback,
  RotationFallback,
  RotationParameter,
  PipeFlowSpeedMode,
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
  calculationFailure?: CalculationFailure;
  category: EditorDocumentValidationErrorCategory;
  path: string;
  message: string;
  firstPath?: string;
}

export type EditorDocumentValidationResult =
  | { ok: true; value: EditorDocument }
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

function requireControlValue(value: JsonValue, path: string): DataParameterValue {
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  invalidType(path, "string|number|boolean");
}

function requirePipeFlowSpeedMode(value: JsonValue, path: string): PipeFlowSpeedMode {
  const raw = requireString(value, path);
  if (raw === "fixed" || raw === "value" || raw === "signed") return raw;
  invalidValue(path, '"fixed"|"value"|"signed"');
}

const ALLOWED_PIPE_DATA_FIELD_BINDING_KEYS = new Set(["connectionId", "deviceId", "propertyId"]);

function parseDeviceIds(obj: JsonObject, path: string) {
  const connectionIdPath = pathKey(path, "connectionId");
  const connectionId = requireString(requireField(obj, "connectionId", path), connectionIdPath);
  if (
    connectionId.trim().length === 0 ||
    connectionId !== connectionId.trim() ||
    isUnsafeObjectKey(connectionId)
  ) {
    invalidValue(connectionIdPath, "non-empty connectionId");
  }

  const deviceIdPath = pathKey(path, "deviceId");
  const deviceId = requireString(requireField(obj, "deviceId", path), deviceIdPath);
  if (
    deviceId.trim().length === 0 ||
    deviceId !== deviceId.trim() ||
    hasControlChars(deviceId) ||
    deviceId.includes(":")
  ) {
    invalidValue(deviceIdPath, "valid non-empty deviceId without control characters or colons");
  }

  return { connectionId, deviceId };
}
function parsePipeDataFieldBinding(value: JsonValue, path: string): PipeDataFieldBinding {
  const obj = requireObject(value, path);
  for (const key of Object.keys(obj)) {
    if (!ALLOWED_PIPE_DATA_FIELD_BINDING_KEYS.has(key)) {
      invalidValue(pathKey(path, key), "only connectionId, deviceId, and propertyId");
    }
  }

  const { connectionId, deviceId } = parseDeviceIds(obj, path);
  const propertyIdPath = pathKey(path, "propertyId");
  const propertyId = requireString(requireField(obj, "propertyId", path), propertyIdPath);
  if (
    propertyId.trim().length === 0 ||
    propertyId !== propertyId.trim() ||
    hasControlChars(propertyId) ||
    propertyId.includes(":")
  ) {
    invalidValue(propertyIdPath, "valid non-empty propertyId without control characters or colons");
  }

  return { connectionId, deviceId, propertyId };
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

const ALLOWED_NODE_DEVICE_BINDING_KEYS = new Set(["nodeId", "connectionId", "deviceId"]);

function parseEditorDataSources(
  value: JsonValue | undefined,
  nodes: readonly NodeInstance[],
): EditorDataSources {
  if (value === undefined) return createEmptyDataSources();
  const root = requireObject(value, "dataSources");

  const legacyQueries = getField(root, "queries");
  if (legacyQueries !== undefined) {
    invalidValue("dataSources.queries", "unsupported legacy queries");
  }

  const connectionsValue = requireField(root, "connections", "dataSources");
  const bindingsValue = requireField(root, "bindings", "dataSources");
  const connectionsObj = requireObject(connectionsValue, "dataSources.connections");
  const bindingsObj = requireObject(bindingsValue, "dataSources.bindings");

  const connections: Record<string, DataConnection> = {};
  const existingNames: DataConnectionNameEntry[] = [];
  for (const connectionId of Object.keys(connectionsObj).sort((left, right) =>
    left.localeCompare(right),
  )) {
    const connPath = pathKey("dataSources.connections", connectionId);
    if (isUnsafeObjectKey(connectionId)) {
      invalidValue(connPath, "safe connection id");
    }
    const rawConn = requireObject(connectionsObj[connectionId]!, connPath);
    const idValue = requireField(rawConn, "id", connPath);
    const id = requireString(idValue, pathKey(connPath, "id"));
    if (id !== connectionId || id.trim().length === 0 || id !== id.trim()) {
      invalidValue(pathKey(connPath, "id"), `matching non-empty id "${connectionId}"`);
    }
    requireObject(requireField(rawConn, "auth", connPath), pathKey(connPath, "auth"));
    requireObject(requireField(rawConn, "headers", connPath), pathKey(connPath, "headers"));
    requireFiniteNumber(
      requireField(rawConn, "timeoutMs", connPath),
      pathKey(connPath, "timeoutMs"),
    );

    const validation = validateConnectionFields(rawConn, {
      existing: existingNames,
      connectionId,
    });
    if (!validation.ok || !validation.value) {
      const problem = validation.problems[0];
      const fieldPath = problem ? pathKey(connPath, problem.field) : connPath;
      const category =
        problem?.code === "name-duplicate"
          ? "duplicate-id"
          : problem?.code === "timeout-invalid"
            ? "out-of-range"
            : "invalid-value";
      const detail = problem?.message ?? `Invalid data connection ${connectionId}`;
      fail(category, fieldPath, `${fieldPath}: ${detail}`);
    }

    const sortedHeaders: Record<string, string> = {};
    for (const headerName of Object.keys(validation.value.headers).sort((left, right) =>
      left.localeCompare(right),
    )) {
      sortedHeaders[headerName] = validation.value.headers[headerName]!;
    }

    const connection: DataConnection = {
      id: connectionId,
      name: validation.value.name,
      baseUrl: validation.value.baseUrl,
      auth: validation.value.auth,
      headers: sortedHeaders,
      timeoutMs: validation.value.timeoutMs,
      ...(validation.value.deviceEndpoints
        ? { deviceEndpoints: validation.value.deviceEndpoints }
        : {}),
    };
    connections[connectionId] = connection;
    existingNames.push({ id: connectionId, name: connection.name });
  }

  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  const bindings: Record<string, NodeDeviceBinding> = {};
  for (const nodeId of Object.keys(bindingsObj).sort((left, right) => left.localeCompare(right))) {
    const bindingPath = pathKey("dataSources.bindings", nodeId);
    if (isUnsafeObjectKey(nodeId)) {
      invalidValue(bindingPath, "safe node id");
    }
    const rawBinding = requireObject(bindingsObj[nodeId]!, bindingPath);
    for (const key of Object.keys(rawBinding)) {
      if (!ALLOWED_NODE_DEVICE_BINDING_KEYS.has(key)) {
        invalidValue(pathKey(bindingPath, key), "only nodeId, connectionId, and deviceId");
      }
    }

    const bindingNodeId = requireString(
      requireField(rawBinding, "nodeId", bindingPath),
      pathKey(bindingPath, "nodeId"),
    );
    if (
      bindingNodeId !== nodeId ||
      bindingNodeId.trim().length === 0 ||
      bindingNodeId !== bindingNodeId.trim()
    ) {
      invalidValue(pathKey(bindingPath, "nodeId"), `matching non-empty nodeId "${nodeId}"`);
    }

    const node = nodesById.get(nodeId);
    if (!isBindableDeviceNode(node)) {
      invalidValue(pathKey(bindingPath, "nodeId"), "existing bindable node");
    }

    const connectionId = requireString(
      requireField(rawBinding, "connectionId", bindingPath),
      pathKey(bindingPath, "connectionId"),
    );
    if (
      connectionId.trim().length === 0 ||
      connectionId !== connectionId.trim() ||
      isUnsafeObjectKey(connectionId)
    ) {
      invalidValue(pathKey(bindingPath, "connectionId"), "non-empty connectionId");
    }

    const deviceId = requireString(
      requireField(rawBinding, "deviceId", bindingPath),
      pathKey(bindingPath, "deviceId"),
    );
    if (deviceId.trim().length === 0 || deviceId !== deviceId.trim() || hasControlChars(deviceId)) {
      invalidValue(pathKey(bindingPath, "deviceId"), "valid non-empty deviceId");
    }

    // Dangling connectionId refs are allowed non-fatally here so buildDataConfigProblems
    // surfaces repairable configuration issues without bricking document import.
    bindings[nodeId] = {
      nodeId,
      connectionId,
      deviceId,
    };
  }

  return { connections, bindings };
}

function parsePipeFlowValueList(
  obj: JsonObject,
  key: "flowActiveValues" | "flowReverseValues",
  path: string,
): DataParameterValue[] | undefined {
  const values = getField(obj, key);
  if (values === undefined) return undefined;
  const arrayPath = pathKey(path, key);
  const array = requireArray(values, arrayPath);
  return array.map((item, index) => requireControlValue(item, pathIndex(arrayPath, index)));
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
  const showLabelRaw = getField(formatObj, "showLabel");
  const prefix = prefixRaw === undefined ? undefined : requireString(prefixRaw, prefixPath);
  const suffix = suffixRaw === undefined ? undefined : requireString(suffixRaw, suffixPath);
  const showLabel =
    showLabelRaw === undefined
      ? undefined
      : requireBoolean(showLabelRaw, pathKey(formatPath, "showLabel"));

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
      ...(showLabel !== undefined ? { showLabel } : {}),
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

function parsePathStyle(geometryObj: JsonObject, geometryDataPath: string): PathStyle {
  const arrowStartPath = pathKey(geometryDataPath, "arrowStart");
  const arrowStartValue = getField(geometryObj, "arrowStart");
  const arrowStart =
    arrowStartValue === undefined ? undefined : requireBoolean(arrowStartValue, arrowStartPath);

  const arrowEndPath = pathKey(geometryDataPath, "arrowEnd");
  const arrowEndValue = getField(geometryObj, "arrowEnd");
  const arrowEnd =
    arrowEndValue === undefined ? undefined : requireBoolean(arrowEndValue, arrowEndPath);

  const flowEnabledPath = pathKey(geometryDataPath, "flowEnabled");
  const flowEnabledValue = getField(geometryObj, "flowEnabled");
  const flowEnabled =
    flowEnabledValue === undefined ? undefined : requireBoolean(flowEnabledValue, flowEnabledPath);

  const flowBindingPath = pathKey(geometryDataPath, "flowBinding");
  const flowBindingValue = getField(geometryObj, "flowBinding");
  const flowBinding =
    flowBindingValue === undefined
      ? undefined
      : parsePipeDataFieldBinding(flowBindingValue, flowBindingPath);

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

  const flowStyle = getField(geometryObj, "flowStyle");
  if (flowStyle !== undefined && !isFlowStyle(flowStyle))
    invalidValue(pathKey(geometryDataPath, "flowStyle"), "valid flow style");
  const rawSigned = getField(geometryObj, "signedFlow");
  const signedFlow = rawSigned === undefined ? undefined : parseSignedFlow(rawSigned);
  if (signedFlow === null)
    invalidValue(pathKey(geometryDataPath, "signedFlow"), "valid signed flow mapping");
  const flowSpeedPath = pathKey(geometryDataPath, "flowSpeed");
  const flowSpeedValue = getField(geometryObj, "flowSpeed");
  const flowSpeed =
    flowSpeedValue === undefined ? undefined : requireFiniteNumber(flowSpeedValue, flowSpeedPath);
  if (flowSpeed !== undefined && flowSpeed < 0) outOfRange(flowSpeedPath, ">= 0");

  const flowSpeedBindingPath = pathKey(geometryDataPath, "flowSpeedBinding");
  const flowSpeedBindingValue = getField(geometryObj, "flowSpeedBinding");
  const flowSpeedBinding =
    flowSpeedBindingValue === undefined
      ? undefined
      : parsePipeDataFieldBinding(flowSpeedBindingValue, flowSpeedBindingPath);

  return {
    arrowStart,
    arrowEnd,
    ...(getField(geometryObj, "flowPending") === true && flowEnabled === false && !flowBinding
      ? { flowPending: true as const }
      : {}),
    flowEnabled,
    ...(flowBinding ? { flowBinding } : {}),
    flowActiveValues,
    flowReverseValues,
    flowSpeedMode,
    ...(flowStyle ? { flowStyle: { ...flowStyle } } : {}),
    ...(signedFlow ? { signedFlow } : {}),
    flowSpeed,
    ...(flowSpeedBinding ? { flowSpeedBinding } : {}),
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

  return {
    ...parsePathStyle(geometry, path),
    kind: "connection_route",
    connectionId,
    mode,
    waypoints,
    points,
    clearance,
    leadLength,
  };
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

    const style = parsePathStyle(geometryObj, geometryDataPath);
    geometryData = {
      kind: "pipe_path",
      points,
      cornerRadius,
      dashed,
      ...style,
      arrowStart: style.arrowStart ?? false,
      arrowEnd: style.arrowEnd ?? false,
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

  let dataBindings: DataBindingItem[] = [];

  if (businessDataValue !== undefined) {
    const businessDataObj = requireObject(businessDataValue, businessDataPath);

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
    businessData: {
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

function validatePipeDataBindings(
  nodes: readonly NodeInstance[],
  dataSources: EditorDataSources,
): void {
  nodes.forEach((node, index) => {
    const geometry = node.geometryData;
    if (!geometry) return;
    const geometryPath = pathKey(pathIndex("nodes", index), "geometryData");
    if (
      geometry.flowBinding &&
      !Object.prototype.hasOwnProperty.call(
        dataSources.connections,
        geometry.flowBinding.connectionId,
      )
    ) {
      invalidValue(
        pathKey(pathKey(geometryPath, "flowBinding"), "connectionId"),
        "existing data connection",
      );
    }
    if (
      geometry.flowSpeedBinding &&
      !Object.prototype.hasOwnProperty.call(
        dataSources.connections,
        geometry.flowSpeedBinding.connectionId,
      )
    ) {
      invalidValue(
        pathKey(pathKey(geometryPath, "flowSpeedBinding"), "connectionId"),
        "existing data connection",
      );
    }
  });
}

// Refuse future motion fields instead of dropping them on the next save.
function motionObject(value: JsonValue, path: string, keys: string[]): JsonObject {
  const obj = requireObject(value, path);
  if (Object.keys(obj).some((key) => !keys.includes(key))) {
    fail("unsupported-schema", path, `Unsupported field: ${path}`);
  }
  return obj;
}

function parseMotionDevice(fields: JsonObject, path: string) {
  const raw = getField(fields, "device");
  if (raw === undefined) return {};
  const key = pathKey(path, "device");
  const obj = motionObject(raw, key, ["connectionId", "deviceId"]);
  return { device: parseDeviceIds(obj, key) };
}
function parseCalculation(value: JsonValue, path: string) {
  const fields = motionObject(value, path, ["expression", "unit", "inputs"]);
  function unitOf(obj: JsonObject, p: string) {
    const unit = requireString(requireField(obj, "unit", p), p + ".unit");
    if (unit.trim() !== unit || hasControlChars(unit) || unit.length > 64)
      invalidValue(p + ".unit", "valid unit");
    return unit;
  }
  const expression = requireString(requireField(fields, "expression", path), path + ".expression");
  const raw = requireArray(requireField(fields, "inputs", path), path + ".inputs");
  if (raw.length >= symbols.length) invalidValue(path + ".inputs", "too many fields");
  const inputs = raw.map((v, i) => {
    const p = path + ".inputs[" + i + "]";
    const x = motionObject(v, p, ["device", "propertyId", "unit"]);
    const device = parseMotionDevice(x, p).device;
    const propertyId = requireNonBlankId(requireField(x, "propertyId", p), p + ".propertyId");
    if (!device || propertyId.trim() !== propertyId || hasControlChars(propertyId))
      invalidValue(p, "device and field");
    return { device, propertyId, unit: unitOf(x, p) };
  });
  const calculation = { expression, inputs, unit: unitOf(fields, path) };
  const { error, failure } = calculate(calculation);
  if (error) {
    const expressionPath = path + ".expression";
    throw new EditorDocumentValidationException({
      category: "invalid-value",
      path: expressionPath,
      message: `Invalid value: ${expressionPath} (expected ${error})`,
      calculationFailure: failure,
    });
  }
  return calculation;
}
function parseConditions(
  value: JsonValue,
  path: string,
  budget = { remaining: MAX_NODES },
  depth = 1,
): MotionCondition {
  if (depth > MAX_DEPTH || --budget.remaining < 0) invalidValue(path, "bounded condition tree");
  const fields = requireObject(value, path);
  const field = (k: string) => requireField(fields, k, path);
  const op = field("op");
  if (op === "all" || op === "any" || op === "not") {
    motionObject(value, path, ["op", "children"]);
    const children = requireArray(field("children"), path + ".children");
    if (
      !children.length ||
      children.length > budget.remaining ||
      (op === "not" && children.length !== 1)
    )
      invalidValue(path + ".children", "valid group size");
    return {
      op,
      children: children.map((item, i) =>
        parseConditions(item, path + ".children[" + i + "]", budget, depth + 1),
      ),
    };
  }
  motionObject(value, path, [
    "device",
    "propertyId",
    "op",
    "type",
    "values",
    "openLeft",
    "openRight",
    "calculation",
  ]);
  const device = parseMotionDevice(fields, path).device;
  const propertyId = requireNonBlankId(field("propertyId"), path + ".propertyId");
  if (!device || propertyId.trim() !== propertyId || hasControlChars(propertyId))
    invalidValue(path, "device and field");
  const type = field("type");
  if (type !== "boolean" && type !== "number" && type !== "string")
    invalidValue(path + ".type", "scalar type");
  const operator = operatorList(type).find((x) => x === op);
  if (!operator) invalidValue(path + ".op", "compatible operator");
  const raw = requireArray(field("values"), path + ".values");
  if (raw.length > MAX_OPERANDS)
    invalidValue(path + ".values", "up to " + MAX_OPERANDS + " operands");
  const leaf: ConditionLeaf = {
    op: operator,
    device,
    propertyId,
    type,
    values: raw.map((v, i) => requireControlValue(v, path + ".values[" + i + "]")),
  };
  for (const key of ["openLeft", "openRight"] as const)
    if (getField(fields, key) !== undefined)
      leaf[key] = requireBoolean(field(key), path + "." + key);
  if (getField(fields, "calculation") !== undefined) {
    if (type !== "number" || operandKind(operator) === "none")
      invalidValue(path + ".calculation", "numeric comparison");
    leaf.calculation = parseCalculation(field("calculation"), path + ".calculation");
  }
  if (!validOperands(leaf)) invalidValue(path + ".values", "valid typed operands and interval");
  return leaf;
}
function parseFeedback(value: JsonValue, path: string): RotationFeedback {
  const fields = motionObject(value, path, ["device", "propertyId", "running", "offline"]);
  const feedback: RotationFeedback = parseMotionDevice(fields, path);
  const id = getField(fields, "propertyId");
  if (id !== undefined) {
    const key = pathKey(path, "propertyId");
    const propertyId = requireNonBlankId(id, key);
    if (propertyId !== propertyId.trim() || hasControlChars(propertyId))
      invalidValue(key, "valid propertyId");
    feedback.propertyId = propertyId;
  }
  for (const name of ["running", "offline"] as const) {
    const raw = getField(fields, name);
    if (raw !== undefined) feedback[name] = requireControlValue(raw, pathKey(path, name));
  }
  const { propertyId, running, offline } = feedback;
  if (running !== undefined && !propertyId) invalidValue(path, "field for running value");
  if (offline !== undefined && (typeof offline !== typeof running || offline === running))
    invalidValue(path, "distinct running and offline values of the same type");
  return feedback;
}

function parseParameter(
  value: JsonValue,
  path: string,
  allowPendingValve = false,
): RotationParameter {
  const obj = requireObject(value, path);
  const field = (key: string) => requireField(obj, key, path);
  const numeric = (key: string) => requireFiniteNumber(field(key), pathKey(path, key));
  const source = field("source");
  const target = field("target");
  if (target !== "angle" && target !== "rpm") invalidValue(pathKey(path, "target"), "angle|rpm");
  if (source === "constant") {
    motionObject(value, path, ["source", "target", "value"]);
    if (target !== "angle") invalidValue(pathKey(path, "target"), "angle");
    return { source, target, value: numeric("value") };
  }
  if (source !== "direct" && source !== "linear" && source !== "piecewise" && source !== "curve")
    invalidValue(pathKey(path, "source"), "direct|linear|constant|piecewise|curve");
  const keys = ["device", "source", "target", "propertyId", "followMs", "followEasing"];
  const easing = getField(obj, "followEasing");
  if (easing !== undefined && easing !== "easeInOut")
    invalidValue(pathKey(path, "followEasing"), "easeInOut");
  const options = {
    ...parseMotionDevice(obj, path),
    ...(easing ? { followEasing: "easeInOut" as const } : {}),
  };
  const propertyId =
    allowPendingValve && field("propertyId") === ""
      ? ""
      : requireNonBlankId(field("propertyId"), pathKey(path, "propertyId"));
  if (propertyId !== propertyId.trim() || hasControlChars(propertyId))
    invalidValue(pathKey(path, "propertyId"), "valid propertyId");
  const followMs = requireNumberInRange(
    field("followMs"),
    pathKey(path, "followMs"),
    0,
    Number.MAX_SAFE_INTEGER,
  );
  if (source === "direct") {
    motionObject(value, path, keys);
    return { ...options, source, target, propertyId, followMs };
  }
  if (source === "piecewise" || source === "curve") {
    motionObject(value, path, [...keys, "points"]);
    const points = requireString(field("points"), pathKey(path, "points"));
    if (points.length > 2048 || hasControlChars(points))
      invalidValue(pathKey(path, "points"), "mapping table up to 2048 characters");
    return { ...options, source, target, propertyId, followMs, points };
  }
  motionObject(value, path, [...keys, "inputStart", "inputEnd", "outputStart", "outputEnd"]);
  const inputStart = numeric("inputStart"),
    inputEnd = numeric("inputEnd");
  if (inputStart === inputEnd || !Number.isFinite(inputEnd - inputStart))
    invalidValue(pathKey(path, "inputEnd"), "finite non-zero input span (division by zero)");
  const outputStart = numeric("outputStart"),
    outputEnd = numeric("outputEnd");
  if (!Number.isFinite(outputEnd - outputStart))
    invalidValue(pathKey(path, "outputEnd"), "finite output span");
  return {
    ...options,
    source,
    target,
    propertyId,
    followMs,
    inputStart,
    inputEnd,
    outputStart,
    outputEnd,
  };
}

function parseTiming(value: JsonValue, path: string): RotationTiming {
  const fields = motionObject(value, path, Object.keys(DEFAULT_ROTATION_TIMING));
  const field = (key: keyof RotationTiming) => requireField(fields, key, path);
  function choice<const T extends string>(key: keyof RotationTiming, options: readonly T[]): T {
    const raw = field(key);
    return (
      options.find((item) => item === raw) ?? invalidValue(pathKey(path, key), options.join("|"))
    );
  }
  const number = (key: keyof typeof ROTATION_TIMING_LIMITS) => {
    const [min, max] = ROTATION_TIMING_LIMITS[key];
    return requireNumberInRange(field(key), pathKey(path, key), min, max);
  };
  const iterations = number("iterations");
  if (!Number.isSafeInteger(iterations)) invalidValue(pathKey(path, "iterations"), "integer");
  return {
    iterations,
    delayMs: number("delayMs"),
    intervalMs: number("intervalMs"),
    rate: number("rate"),
    initialPercent: number("initialPercent"),
    alternate: requireBoolean(field("alternate"), pathKey(path, "alternate")),
    easing: choice("easing", ROTATION_EASINGS),
    finish: choice("finish", ROTATION_FINISHES),
    stop: choice("stop", ROTATION_STOPS),
    stopPercent: number("stopPercent"),
    stopMs: number("stopMs"),
    retrigger: choice("retrigger", ROTATION_RETRIGGERS),
  };
}

function parseTransform(value: JsonValue, path: string): BodyTransform {
  if (!isJsonObject(value)) invalidType(path, "object");
  const { additional, ...first } = value;
  const rule = parseEffect(first, path);
  if (additional === undefined) return rule;
  const base = pathKey(path, "additional");
  return {
    ...rule,
    additional: requireArray(additional, base).map((item, i) =>
      parseEffect(item, pathIndex(base, i)),
    ),
  };
}
function parseEffect(value: JsonValue, path: string): BodyTransform {
  if (!isJsonObject(value)) invalidType(path, "object");
  const field = (key: string) => requireField(value, key, path);
  const number = (key: string, opacityMin?: number) =>
    requireNumberInRange(field(key), pathKey(path, key), ...transformBounds(key, opacityMin));
  const kind = field("kind");
  const target = field("target");
  if (target !== "whole" && target !== "body") invalidValue(pathKey(path, "target"), "body|whole");
  const common = {
    enabled: requireBoolean(field("enabled"), pathKey(path, "enabled")),
    target,
    periodMs: number("periodMs"),
    alternate: requireBoolean(field("alternate"), pathKey(path, "alternate")),
  } as const;
  const composition = getField(value, "composition");
  const priority = getField(value, "priority");
  if (priority !== undefined)
    Object.assign(common, {
      priority: requireNumberInRange(
        priority,
        pathKey(path, "priority"),
        -Number.MAX_SAFE_INTEGER,
        Number.MAX_SAFE_INTEGER,
      ),
    });
  if (composition !== undefined) {
    if (
      kind !== "turn" &&
      kind !== "move" &&
      kind !== "scale" &&
      kind !== "opacity" &&
      kind !== "breathe"
    )
      invalidValue(path, "transform kind");
    const modes = transformModes(
      kind,
      getField(value, "space") === "absolute" ? "absolute" : "relative",
    );
    if (!modes.some((mode) => mode === composition))
      invalidValue(pathKey(path, "composition"), modes.join("|"));
    Object.assign(common, { composition });
  }
  const keys = ["kind", ...Object.keys(common)];
  if (kind === "turn") {
    motionObject(value, path, [...keys, "degrees"]);
    return { ...common, kind, degrees: number("degrees") };
  }
  if (kind === "opacity") {
    motionObject(value, path, [...keys, "min", "max"]);
    const min = number("min");
    return { ...common, kind, min, max: number("max", min) };
  }
  if (kind === "scale") {
    motionObject(value, path, [...keys, "x", "y", "uniform", "pivotX", "pivotY"]);
    return {
      ...common,
      kind,
      x: number("x"),
      y: number("y"),
      uniform: requireBoolean(field("uniform"), pathKey(path, "uniform")),
      pivotX: number("pivotX"),
      pivotY: number("pivotY"),
    };
  }
  if (kind === "move") {
    motionObject(value, path, [...keys, "space", "fromX", "fromY", "toX", "toY"]);
    const space = field("space");
    if (space !== "relative" && space !== "absolute")
      invalidValue(pathKey(path, "space"), "relative|absolute");
    return {
      ...common,
      kind,
      space,
      fromX: number("fromX"),
      fromY: number("fromY"),
      toX: number("toX"),
      toY: number("toY"),
    };
  }
  if (kind !== "breathe") invalidValue(pathKey(path, "kind"), "scale|move|turn|opacity|breathe");
  motionObject(value, path, keys);
  return { ...common, kind };
}

function parseStyle(value: JsonValue, path: string, type: string): StyleRule {
  const obj = motionObject(value, path, [
    "id",
    "name",
    "enabled",
    "device",
    "fallback",
    "propertyId",
    "priority",
    "equals",
    "min",
    "max",
    ...(supportsDeviceStates(type)
      ? [
          "lamp",
          "signalText",
          "signalIcon",
          ...(type === "plate_heat_exchanger" || type === "group_control_cabinet"
            ? ["signalSlot"]
            : []),
          ...(type === "chiller" ? ["stateImage", "panelVisible", "loadPercent"] : []),
        ]
      : [...styleProperties, "gradientTo", "alternateWith", "periodMs"]),
  ]);
  const field = (key: string) => requireField(obj, key, path);
  const has = (key: string) => getField(obj, key) !== undefined;
  function label(key: string) {
    const text = requireNonBlankId(field(key), pathKey(path, key));
    if (text.trim() !== text || hasControlChars(text))
      invalidValue(pathKey(path, key), "trimmed text");
    return text;
  }
  const rule: StyleRule = {
    ...parseMotionDevice(obj, path),
    id: label("id"),
    name: label("name"),
    propertyId: field("enabled") === false && field("propertyId") === "" ? "" : label("propertyId"),
    enabled: requireBoolean(field("enabled"), pathKey(path, "enabled")),
    priority: requireIntInRange(
      field("priority"),
      pathKey(path, "priority"),
      Number.MIN_SAFE_INTEGER,
      Number.MAX_SAFE_INTEGER,
    ),
  };
  if (has("equals")) {
    if (has("min") || has("max") || has("gradientTo")) invalidValue(path, "one condition");
    rule.equals = requireControlValue(field("equals"), pathKey(path, "equals"));
  } else {
    rule.min = requireFiniteNumber(field("min"), pathKey(path, "min"));
    rule.max = requireFiniteNumber(field("max"), pathKey(path, "max"));
    if (rule.min >= rule.max || !Number.isFinite(rule.max - rule.min))
      invalidValue(path, "increasing range");
  }
  if (has("fallback"))
    rule.fallback = parseInputFallback(
      field("fallback"),
      pathKey(path, "fallback"),
      rule.equals ?? 0,
    );
  for (const key of ["fill", "stroke", "gradientTo", "alternateWith"] as const) {
    if (!has(key)) continue;
    const color = requireString(field(key), pathKey(path, key));
    if (!/^#[0-9a-f]{6}$/i.test(color)) invalidValue(pathKey(path, key), "#rrggbb");
    rule[key] = color;
  }
  if (
    has("alternateWith") !== has("periodMs") ||
    (rule.gradientTo && rule.alternateWith) ||
    ((rule.gradientTo || rule.alternateWith) && !rule.fill && !rule.stroke)
  )
    invalidValue(path, "one color mode and a color target");
  if (has("periodMs"))
    rule.periodMs = requireNumberInRange(
      field("periodMs"),
      pathKey(path, "periodMs"),
      1,
      Number.MAX_SAFE_INTEGER,
    );
  if (has("visible")) rule.visible = requireBoolean(field("visible"), pathKey(path, "visible"));
  if (has("opacity"))
    rule.opacity = requireNumberInRange(field("opacity"), pathKey(path, "opacity"), 0, 1);
  if (has("strokeWidth"))
    rule.strokeWidth = requireNumberInRange(
      field("strokeWidth"),
      pathKey(path, "strokeWidth"),
      0,
      Number.MAX_SAFE_INTEGER,
    );
  if (supportsDeviceStates(type)) {
    if (has("lamp")) {
      rule.lamp = label("lamp");
      if (!/^#[0-9a-f]{6}$/i.test(rule.lamp)) invalidValue(path, "#rrggbb");
    }
    if (has("signalText")) rule.signalText = label("signalText");
    if (has("signalSlot")) {
      const slot = field("signalSlot");
      if (
        (type === "plate_heat_exchanger" && (slot === "hot" || slot === "cold")) ||
        (type === "group_control_cabinet" && (slot === "running" || slot === "abnormal"))
      )
        rule.signalSlot = slot;
      else invalidValue(pathKey(path, "signalSlot"), "material signal slot");
    }
    if (has("signalIcon")) rule.signalIcon = label("signalIcon");
    if (has("stateImage")) rule.stateImage = label("stateImage");
    if (has("panelVisible")) rule.panelVisible = requireBoolean(field("panelVisible"), path);
    if (has("loadPercent")) {
      rule.loadPercent = requireBoolean(field("loadPercent"), path);
      if (!rule.loadPercent || rule.min === undefined) invalidValue(path, "numeric load range");
    }
    if (!hasStateOutput(rule)) invalidValue(path, "device state");
  } else if (!styleProperties.some(has)) invalidValue(path, "style property");
  return rule;
}

function parseRotationTarget(value: JsonValue, path: string): RotationRule["target"] {
  const obj = requireObject(value, path);
  const kind = requireField(obj, "kind", path);
  if (kind === "marker") {
    motionObject(value, path, ["kind"]);
    return { kind };
  }

  const id = (key: string) =>
    requireNonBlankVerbatimString(requireField(obj, key, path), pathKey(path, key));
  const keys = ["kind", "partId", "version"];
  if (kind === "valve") {
    const mode = requireField(obj, "mode", path);
    if (mode !== "limits" && mode !== "percent") invalidValue(path, "limits|percent");
    motionObject(value, path, [
      ...keys,
      "mode",
      ...(mode === "limits" ? ["closedPropertyId", "device"] : []),
    ]);
    const part = { partId: id("partId"), version: id("version") };
    if (getField(obj, "closedPropertyId") === undefined) return { kind, mode, ...part };
    const closedPropertyId = id("closedPropertyId");
    if (closedPropertyId.trim() !== closedPropertyId || hasControlChars(closedPropertyId))
      invalidValue(path, "valid closed field");
    return { kind, mode, ...part, closedPropertyId, ...parseMotionDevice(obj, path) };
  }
  if (kind !== "impeller") invalidValue(path, "impeller|marker|valve");
  motionObject(value, path, keys);
  return { kind, partId: id("partId"), version: id("version") };
}

const motionKeys = [
  "custom",
  "events",
  "rotation",
  "transform",
  "styles",
  "travel",
  "trace",
  "emphasis",
  "mechanical",
  "rangeFill",
];
function parseInputFallback(raw: JsonValue, base: string, sample?: DataParameterValue) {
  const entries = motionObject(raw, base, [...fallbackReasons]);
  const policies: NonNullable<RotationFallback["feedback"]> = {};
  for (const reason of fallbackReasons) {
    const action = getField(entries, reason);
    if (action === undefined) continue;
    if (action === "stop" || action === "restore" || action === "hold" || action === "alert")
      policies[reason] = action;
    else {
      const key = pathKey(base, reason);
      const obj = motionObject(action, key, ["substitute"]);
      const substitute = requireControlValue(requireField(obj, "substitute", key), key);
      if (sample !== undefined && typeof sample !== typeof substitute)
        invalidValue(key, "matching input type");
      policies[reason] = { substitute };
    }
  }
  return policies;
}
function parseFallback(value: JsonValue, path: string, feedback?: RotationFeedback) {
  const fields = motionObject(value, path, ["feedback", "parameter"]);
  const result: RotationFallback = {};
  for (const slot of ["feedback", "parameter"] as const) {
    const raw = getField(fields, slot);
    if (raw === undefined) continue;
    const base = pathKey(path, slot);
    result[slot] = parseInputFallback(raw, base, slot === "parameter" ? 0 : feedback?.running);
  }
  return result;
}
import {
  fields as triggerFields,
  modes as triggerModes,
  validTrigger,
  type TemporalTrigger,
} from "../runtime/temporal";
function parseTrigger(raw: JsonValue, path: string, conditions?: MotionCondition) {
  const obj = motionObject(raw, path, ["mode", ...triggerFields]);
  const mode = triggerModes.find((m) => m === getField(obj, "mode"));
  if (!mode || !conditions) invalidValue(path, "condition trigger");
  const trigger: TemporalTrigger = { mode };
  for (const key of triggerFields) {
    const n = getField(obj, key);
    if (n === undefined) continue;
    if (typeof n !== "number") invalidValue(pathKey(path, key), "number");
    trigger[key] = n;
  }
  if (!validTrigger(trigger, conditions)) invalidValue(path, "compatible trigger settings");
  return trigger;
}
function parseRotation(value: JsonValue, path: string): NonNullable<NodeInstance["motion"]> {
  const motion = motionObject(value, path, motionKeys);
  const base = pathKey(path, "rotation");
  const rule = motionObject(requireField(motion, "rotation", path), base, [
    "target",
    "fallback",
    "conditions",
    "trigger",
    "directionInput",
    "parameterPending",
    "timing",
    "feedback",
    "parameter",
    "enabled",
    "direction",
    "rpm",
    "pivotX",
    "pivotY",
  ]);
  const field = (key: string) => requireField(rule, key, base);
  const parameter = getField(rule, "parameter");
  const timing = getField(rule, "timing");
  if (timing !== undefined && parameter !== undefined)
    invalidValue(pathKey(base, "timing"), "fixed rpm only");
  const feedback = getField(rule, "feedback");
  const trigger = getField(rule, "trigger");
  const rawConditions = getField(rule, "conditions");
  const conditions =
    rawConditions === undefined ? undefined : parseConditions(rawConditions, base + ".conditions");
  if (conditions && feedback !== undefined) invalidValue(base, "one run condition");
  const rawTarget = getField(rule, "target");
  const target =
    rawTarget === undefined ? undefined : parseRotationTarget(rawTarget, pathKey(base, "target"));
  const mapping =
    parameter === undefined
      ? undefined
      : parseParameter(
          parameter,
          pathKey(base, "parameter"),
          target?.kind === "valve" && field("enabled") === false,
        );
  if (target?.kind === "valve") {
    if (
      conditions ||
      feedback !== undefined ||
      mapping?.source !== "linear" ||
      mapping.target !== "angle" ||
      mapping.inputStart !== 0 ||
      mapping.inputEnd !== 100 ||
      mapping.outputStart === mapping.outputEnd ||
      mapping.propertyId === target.closedPropertyId
    )
      invalidValue(base, "valve feedback and distinct travel endpoints");
  } else if (target !== undefined && !conditions && feedback === undefined)
    invalidValue(base, "run feedback");
  const condition =
    feedback === undefined ? undefined : parseFeedback(feedback, pathKey(base, "feedback"));
  const fallback = getField(rule, "fallback");
  const rawDirection = getField(rule, "directionInput");
  let directionInput: import("../types/schema").DirectionInput | undefined;
  if (rawDirection !== undefined) {
    const path = base + ".directionInput";
    const fields = motionObject(rawDirection, path, ["source", "points", "propertyId", "device"]);
    const { device } = parseMotionDevice(fields, path);
    const source = requireField(fields, "source", path);
    const points = requireString(requireField(fields, "points", path), path + ".points");
    const propertyId = requireNonBlankId(
      requireField(fields, "propertyId", path),
      path + ".propertyId",
    );
    if (
      !device ||
      propertyId.trim() !== propertyId ||
      hasControlChars(propertyId) ||
      points.length > 2048 ||
      hasControlChars(points) ||
      mapping?.target === "angle" ||
      target?.kind === "marker" ||
      (source !== "direct" && source !== "piecewise" && source !== "linear" && source !== "curve")
    )
      invalidValue(path, "numeric direction input for rpm");
    directionInput = { device, propertyId, source, points };
  }
  const pending = getField(rule, "parameterPending");
  if (
    pending !== undefined &&
    (pending !== true ||
      !mapping ||
      mapping.source === "constant" ||
      mapping.device ||
      !condition?.device)
  )
    invalidValue(base, "local parameter with independent feedback");
  const direction = field("direction");
  if (direction !== "clockwise" && direction !== "counterclockwise")
    invalidValue(pathKey(base, "direction"), "clockwise|counterclockwise");
  return {
    rotation: {
      ...(fallback === undefined
        ? {}
        : { fallback: parseFallback(fallback, pathKey(base, "fallback"), condition) }),
      ...(directionInput ? { directionInput } : {}),
      ...(pending ? { parameterPending: true as const } : {}),
      ...(target === undefined ? {} : { target }),
      ...(timing === undefined ? {} : { timing: parseTiming(timing, pathKey(base, "timing")) }),
      ...(mapping ? { parameter: mapping } : {}),
      ...(conditions ? { conditions } : {}),
      ...(trigger === undefined
        ? {}
        : { trigger: parseTrigger(trigger, base + ".trigger", conditions) }),
      ...(condition ? { feedback: condition } : {}),
      enabled: requireBoolean(field("enabled"), pathKey(base, "enabled")),
      direction,
      rpm: requireNumberInRange(field("rpm"), pathKey(base, "rpm"), 0, ROTATION_LIMITS.rpm),
      pivotX: requireNumberInRange(
        field("pivotX"),
        pathKey(base, "pivotX"),
        hasExternalPivot(target) ? -Number.MAX_SAFE_INTEGER : 0,
        hasExternalPivot(target) ? Number.MAX_SAFE_INTEGER : ROTATION_LIMITS.pivotX,
      ),
      pivotY: requireNumberInRange(
        field("pivotY"),
        pathKey(base, "pivotY"),
        hasExternalPivot(target) ? -Number.MAX_SAFE_INTEGER : 0,
        hasExternalPivot(target) ? Number.MAX_SAFE_INTEGER : ROTATION_LIMITS.pivotY,
      ),
    },
  };
}

function parseNodeMotion(motion: JsonValue | undefined, path: string, type: string) {
  const result: Pick<NodeInstance, "type" | "motion"> = { type };
  if (motion !== undefined) {
    const field = pathKey(path, "motion");
    const fields = motionObject(motion, field, motionKeys);
    const transform = getField(fields, "transform");
    const custom = getField(fields, "custom");
    const mechanical = getField(fields, "mechanical");
    const fill = getField(fields, "rangeFill");
    const emphasis = getField(fields, "emphasis");
    const trace = getField(fields, "trace");
    result.motion =
      (getField(fields, "events") === undefined &&
        custom === undefined &&
        mechanical === undefined &&
        fill === undefined &&
        emphasis === undefined &&
        getField(fields, "travel") === undefined &&
        trace === undefined &&
        transform === undefined &&
        getField(fields, "styles") === undefined) ||
      getField(fields, "rotation") !== undefined
        ? parseRotation(motion, field)
        : {};
    const events = getField(fields, "events");
    if (events !== undefined) {
      if (!validMotionEvents(events)) invalidValue(pathKey(field, "events"), "valid event rules");
      result.motion.events = events.map((rule) => ({ ...rule }));
    }
    if (custom !== undefined) {
      if (!validCustomEffect(custom)) invalidValue(pathKey(field, "custom"), "custom effect");
      result.motion.custom = copyCustom(custom);
    }
    if (mechanical !== undefined) {
      const obj = requireObject(mechanical, field);
      const local = { ...obj };
      delete local.device;
      if (!isMechanical(result.type, local))
        invalidValue(pathKey(field, "mechanical"), "compatible mechanical motion");
      result.motion.mechanical = { ...local, ...parseMotionDevice(obj, field) };
    }
    if (fill !== undefined) {
      const obj = requireObject(fill, pathKey(field, "rangeFill"));
      const rest = { ...obj };
      delete rest.device;
      delete rest.fallback;
      if (rest.parts !== undefined) {
        const error = liquidPartsError(rest.parts);
        if (error)
          invalidValue(
            pathKey(field, "rangeFill.parts"),
            error.join(" → ") || "wave, glass, ticks",
          );
      }
      if (!isRangeFill(result.type, rest))
        invalidValue(pathKey(field, "rangeFill"), "valid range and compatible shape");
      result.motion.rangeFill = {
        ...rest,
        ...parseMotionDevice(obj, pathKey(field, "rangeFill")),
        ...(obj.fallback === undefined
          ? {}
          : {
              fallback: parseInputFallback(obj.fallback, pathKey(field, "rangeFill.fallback"), 0),
            }),
      };
    }
    if (emphasis !== undefined) {
      if (!supportsBodyTransform(result.type) || !isEmphasis(emphasis))
        invalidValue(pathKey(field, "emphasis"), "valid local emphasis");
      result.motion.emphasis = { ...emphasis };
    }
    const travel = getField(fields, "travel");
    if (travel !== undefined) {
      const p = pathKey(field, "travel");
      const mode = getField(requireObject(travel, p), "mode");
      if (!supportsBodyTransform(result.type) || (mode !== "demo" && mode !== "measured"))
        invalidValue(p, "path travel mode and movable target");
      const obj = motionObject(travel, p, [
        "enabled",
        "pathId",
        "mode",
        "follow",
        "offset",
        "end",
        ...(mode === "demo" ? ["durationMs", "loop"] : ["device", "propertyId", "max"]),
      ]);
      const read = (key: string) => requireField(obj, key, p);
      const common = {
        enabled: requireBoolean(read("enabled"), p),
        pathId: requireNonBlankString(read("pathId"), p),
        follow: requireBoolean(read("follow"), p),
        offset: requireNumberInRange(read("offset"), p, -100000, 100000),
        end: requireNumberInRange(read("end"), p, 0, 100),
      };
      if (mode === "demo")
        result.motion.travel = {
          ...common,
          mode,
          loop: requireBoolean(read("loop"), p),
          durationMs: requireNumberInRange(read("durationMs"), p, 100, 86400000),
        };
      else {
        const { device } = parseMotionDevice(obj, p);
        const propertyId = requireString(read("propertyId"), p);
        const max = requireNumberInRange(read("max"), p, Number.MIN_VALUE, Number.MAX_VALUE);
        if (!common.enabled && !device && propertyId === "")
          result.motion.travel = { ...common, mode, enabled: false, propertyId, max };
        else {
          if (
            !device ||
            !propertyId ||
            propertyId.trim() !== propertyId ||
            hasControlChars(propertyId) ||
            propertyId.includes(":")
          )
            invalidValue(p, "mileage source");
          result.motion.travel = { ...common, mode, device, propertyId, max };
        }
      }
    }
    if (trace !== undefined) {
      if (!supportsTrace(result.type) || !isPathTrace(trace))
        invalidValue(pathKey(field, "trace"), "valid path trace on a shape or path");
      result.motion.trace = { ...trace };
    }
    const styles = getField(fields, "styles");
    if (styles !== undefined) {
      const base = pathKey(field, "styles");
      if (!supportsStyleRules(result.type)) invalidValue(base, "colorable shape or text");
      result.motion.styles = requireArray(styles, base).map((item, i) =>
        parseStyle(item, pathIndex(base, i), result.type),
      );
      assertUniqueIds(result.motion.styles, base);
    }
    const spin = result.motion.rotation;
    if (
      spin &&
      (spin.target
        ? !supportsBodyTransform(result.type) ||
          (spin.target.kind !== "valve" && spin.parameter?.target === "angle")
        : result.type !== "rect")
    )
      invalidValue(field, "rectangle rotation or feedback-driven part speed");
    if (transform !== undefined) {
      if (!supportsBodyTransform(result.type)) invalidValue(field, "shape, text or image");
      result.motion.transform = parseTransform(transform, pathKey(field, "transform"));
    }
  }

  return result;
}
function parseReference(obj: JsonObject, p: string) {
  return {
    id: requireNonBlankVerbatimString(requireField(obj, "id", p), p + ".id"),
    version: requireNonBlankVerbatimString(requireField(obj, "version", p), p + ".version"),
  };
}
function parseLibrary(raw: JsonValue): MotionEntry[] {
  const base = "canvas.motion.library";
  const entries = requireArray(raw, base).map((item, i): MotionEntry => {
    const p = pathIndex(base, i);
    const obj = motionObject(item, p, [
      "id",
      "version",
      "kind",
      "type",
      "name",
      "device",
      "motion",
      "flow",
    ]);
    const kind = requireField(obj, "kind", p);
    if (kind !== "template" && kind !== "preset") invalidValue(p + ".kind", "template|preset");
    const type = requireNonBlankVerbatimString(requireField(obj, "type", p), p + ".type");
    const entry: MotionEntry = {
      ...parseReference(obj, p),
      kind,
      name: requireNonBlankString(requireField(obj, "name", p), p + ".name"),
      ...parseMotionDevice(obj, p),
      ...parseNodeMotion(getField(obj, "motion"), p, type),
    };
    const flow = getField(obj, "flow");
    if (flow !== undefined) {
      const f = motionObject(flow, p + ".flow", [...flowKeys]);
      entry.flow = Object.fromEntries(
        Object.entries(parsePathStyle(f, p + ".flow")).filter(([, v]) => v !== undefined),
      );
    }
    if (!entry.motion && !entry.flow) invalidValue(p, "motion or flow");
    return entry;
  });
  assertUniqueIds(entries, base);
  return entries;
}
export function decodeEditorDocumentValue(value: unknown): EditorDocumentValidationResult {
  try {
    const root = value as JsonValue;
    if (!isJsonObject(root)) invalidType("(root)", "object");

    const schemaVersionValue = requireField(root, "schemaVersion", "");
    const schemaVersion = requireFiniteNumber(schemaVersionValue, "schemaVersion");
    if (
      schemaVersion !== 1 &&
      schemaVersion !== 2 &&
      schemaVersion !== 3 &&
      schemaVersion !== 4 &&
      schemaVersion !== 5 &&
      schemaVersion !== EditorSchemaVersion
    ) {
      fail("unsupported-schema", "schemaVersion", `Unsupported schemaVersion: ${schemaVersion}`);
    }
    const hasTopology = schemaVersion >= 2;
    const hasUnderlay = schemaVersion >= 3;
    const hasDataSources = schemaVersion >= 4;
    const hasMotion = schemaVersion >= 6;

    const canvasValue = requireField(root, "canvas", "");
    if (hasMotion && getField(root, "motion") !== undefined)
      fail("unsupported-schema", "motion", "Unsupported field: motion");
    const canvas = parseCanvas(canvasValue, "canvas", hasUnderlay);
    const canvasMotion =
      hasMotion && isJsonObject(canvasValue) ? getField(canvasValue, "motion") : undefined;
    if (canvasMotion !== undefined) {
      const obj = motionObject(canvasMotion, "canvas.motion", ["purpose", "scenarios", "library"]);
      const purpose = requireField(obj, "purpose", "canvas.motion");
      if (
        purpose !== "monitoring" &&
        purpose !== "process" &&
        purpose !== "training" &&
        purpose !== "mixed"
      )
        invalidValue("canvas.motion.purpose", "monitoring|process|training|mixed");
      canvas.motion = { purpose };
      const library = getField(obj, "library");
      if (library !== undefined) canvas.motion.library = parseLibrary(library);
      const scenarios = getField(obj, "scenarios");
      if (scenarios !== undefined) {
        if (!validScenarios(scenarios))
          invalidValue("canvas.motion.scenarios", "simulation scenarios");
        canvas.motion.scenarios = structuredClone(scenarios);
      }
    }
    const nodesValue = requireField(root, "nodes", "");
    const nodesArray = requireArray(nodesValue, "nodes");
    const groupParents = new Map<string, string | undefined>();
    const nodes = nodesArray.map((node, index) => {
      const path = pathIndex("nodes", index);
      const result = parseNodeInstance(node, path, hasTopology);
      const motion = hasMotion && isJsonObject(node) ? getField(node, "motion") : undefined;

      const asset = hasMotion && isJsonObject(node) ? getField(node, "frameAsset") : undefined;
      if (asset !== undefined) {
        if (!validFrameAsset(asset))
          invalidValue(pathKey(path, "frameAsset"), `frame sequence or grid (max ${MAX_FRAMES})`);
        result.frameAsset = asset;
      }
      const layers = hasMotion && isJsonObject(node) ? getField(node, "bitmapLayers") : undefined;
      if (layers !== undefined) {
        if (
          !Array.isArray(layers) ||
          layers.length !== 3 ||
          new Set(layers.map((layer) => (isJsonObject(layer) ? layer.role : null))).size !== 3 ||
          !layers.every(
            (layer): layer is import("../types/schema").BitmapLayer =>
              isJsonObject(layer) &&
              Object.keys(layer).length === 4 &&
              (layer.role === "base" || layer.role === "blade" || layer.role === "cover") &&
              typeof layer.type === "string" &&
              !!layer.type.trim() &&
              layer.type.length <= 256 &&
              typeof layer.visible === "boolean" &&
              typeof layer.opacity === "number" &&
              layer.opacity >= 0 &&
              layer.opacity <= 1,
          )
        )
          invalidValue(pathKey(path, "bitmapLayers"), "bitmap layers");
        if (
          new Set(layers.map((layer) => layer.type)).size !== 3 ||
          layers.some((layer) => layer.role === "blade" && layer.type === result.type)
        )
          invalidValue(pathKey(path, "bitmapLayers"), "distinct images and separate blades");
        result.bitmapLayers = layers;
      }
      const sequence = hasMotion && isJsonObject(node) ? getField(node, "sequence") : undefined;
      if (sequence !== undefined) {
        if (!validSequenceStep(sequence)) invalidValue(pathKey(path, "sequence"), "sequence step");
        let parent: string | undefined;
        for (const group of sequence.groups ?? []) {
          if (groupParents.has(group) && groupParents.get(group) !== parent)
            invalidValue(pathKey(path, "sequence.groups"), "consistent sequence group parent");
          groupParents.set(group, parent);
          parent = group;
        }
        result.sequence = cloneSequenceStep(sequence);
      }
      const part = hasMotion && isJsonObject(node) ? getField(node, "svgPart") : undefined;
      if (part !== undefined) {
        if (part !== null && !validSvgPart(part))
          invalidValue(pathKey(path, "svgPart"), "SVG part");
        result.svgPart = part;
      }
      if (hasMotion && isJsonObject(node) && getField(node, "motionTemplate") !== undefined) {
        const p = pathKey(path, "motionTemplate");
        result.motionTemplate = parseReference(
          motionObject(requireField(node, "motionTemplate", path), p, ["id", "version"]),
          p,
        );
      }
      Object.assign(result, parseNodeMotion(motion, path, result.type));
      return result;
    });
    assertUniqueIds(nodes, "nodes");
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
    const dataSources = hasDataSources
      ? parseEditorDataSources(getField(root, "dataSources"), nodes)
      : createEmptyDataSources();
    validatePipeDataBindings(nodes, dataSources);
    nodes.forEach((node, index) => {
      if (
        node.motion?.styles?.some((item) => item.enabled && !item.device) &&
        !Object.prototype.hasOwnProperty.call(dataSources.bindings, node.id)
      )
        invalidValue(`nodes[${index}].motion.styles`, "bound device");
      if (
        node.motion?.rangeFill?.enabled &&
        !node.motion.rangeFill.device &&
        !Object.prototype.hasOwnProperty.call(dataSources.bindings, node.id)
      )
        invalidValue(`nodes[${index}].motion.rangeFill`, "bound device");
      if (
        node.motion?.mechanical?.enabled &&
        !node.motion.mechanical.device &&
        !Object.prototype.hasOwnProperty.call(dataSources.bindings, node.id)
      )
        invalidValue(`nodes[${index}].motion.mechanical`, "bound device");
      const rule = node.motion?.rotation;
      for (const { device } of motionInputs(node.motion))
        if (
          device &&
          !Object.prototype.hasOwnProperty.call(dataSources.connections, device.connectionId)
        )
          invalidValue(`nodes[${index}].motion.rotation`, "existing connection");
      if (!rule?.enabled) return;
      if (
        rule.parameter &&
        rule.parameter.source !== "constant" &&
        !rule.parameter.device &&
        !rule.parameterPending &&
        !Object.prototype.hasOwnProperty.call(dataSources.bindings, node.id)
      )
        invalidValue(`nodes[${index}].motion.rotation.parameter.propertyId`, "bound device");
      if (!rule.feedback) return;
      if (
        rule.feedback.running === undefined ||
        (!rule.feedback.device &&
          !Object.prototype.hasOwnProperty.call(dataSources.bindings, node.id))
      )
        invalidValue(
          `nodes[${index}].motion.rotation.feedback`,
          "bound device, field and running value",
        );
    });

    // Only pre-v5 measurements relied on the retired deviceInfo ownership model.
    if (schemaVersion < 5) {
      for (const node of nodes) {
        if (
          node.businessData.dataBindings.length > 0 &&
          !Object.prototype.hasOwnProperty.call(dataSources.bindings, node.id)
        ) {
          node.businessData.dataBindings = [];
        }
      }
    }

    const document: EditorDocument = {
      schemaVersion: EditorSchemaVersion,
      canvas,
      nodes,
      topologicalConnections,
      dataSources,
    };

    return {
      ok: true,
      value: document,
    };
  } catch (error) {
    return validationFailure(error);
  }
}
