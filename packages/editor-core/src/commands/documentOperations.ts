import {
  DATA_DEVICE_ENDPOINT_KINDS,
  type DataConnection,
  type DataConnectionAuth,
  type DataDeviceEndpointRequest,
  type DataQueryParameterDraft,
  type EditorDataSources,
  type NodeDeviceBinding,
} from "../data-sources/types";
import { EditorSchemaVersion } from "../types/schema";
import type {
  CanvasConfig,
  CanvasUnderlay,
  ConnectionPort,
  ConnectionRouteGeometryData,
  DataBindingItem,
  EditorDocument,
  NodeInstance,
  PipeGeometryData,
  RuntimeVisualRule,
} from "../types/schema";
import { isTextNodeType } from "../utils/nodeTypes";
import type { DeepReadonly } from "./types";

const DEFAULT_STROKE_COLOR = "#000000";
const DEFAULT_STROKE_WIDTH = 0;
const DEFAULT_UNKNOWN_FILL = "#000000";
const DEFAULT_RECT_FILL = "#0ea5e9";
const DEFAULT_CIRCLE_FILL = "#22c55e";
const DEFAULT_POLYGON_FILL = "#f59e0b";
const DEFAULT_TEXT_FILL = "#0f172a";
const DEFAULT_BINDING_FONT_SIZE = 13;
const MIN_BINDING_FONT_SIZE = 8;
const MAX_BINDING_PRECISION = 6;
const DEFAULT_BINDING_FILL = "#0f172a";
const DEFAULT_BINDING_FONT_FAMILY = "Arial";
const MAX_STROKE_WIDTH = 16;

function clampFloat(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clampInt(value: number, min: number, max: number): number {
  const intValue = Math.trunc(value);
  return Math.max(min, Math.min(max, intValue));
}

function isHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

function getDefaultVisualStyleForType(type: string): {
  fill: string;
  stroke: string;
  strokeWidth: number;
} {
  if (type === "rect") {
    return {
      fill: DEFAULT_RECT_FILL,
      stroke: DEFAULT_STROKE_COLOR,
      strokeWidth: DEFAULT_STROKE_WIDTH,
    };
  }

  if (type === "circle") {
    return {
      fill: DEFAULT_CIRCLE_FILL,
      stroke: DEFAULT_STROKE_COLOR,
      strokeWidth: DEFAULT_STROKE_WIDTH,
    };
  }

  if (type === "polygon") {
    return {
      fill: DEFAULT_POLYGON_FILL,
      stroke: DEFAULT_STROKE_COLOR,
      strokeWidth: DEFAULT_STROKE_WIDTH,
    };
  }

  if (type === "pipe_path" || type === "connection_route") {
    return {
      fill: DEFAULT_UNKNOWN_FILL,
      stroke: DEFAULT_STROKE_COLOR,
      strokeWidth: 4,
    };
  }

  if (isTextNodeType(type)) {
    return {
      fill: DEFAULT_TEXT_FILL,
      stroke: DEFAULT_STROKE_COLOR,
      strokeWidth: 0,
    };
  }

  return {
    fill: DEFAULT_UNKNOWN_FILL,
    stroke: DEFAULT_STROKE_COLOR,
    strokeWidth: 0,
  };
}

function cloneDataBindingFormat(
  format: DeepReadonly<DataBindingItem["format"]>,
): DataBindingItem["format"] {
  const next: DataBindingItem["format"] = {
    unit: format.unit,
    precision: format.precision,
  };

  if (typeof format.prefix === "string") next.prefix = format.prefix;
  if (typeof format.suffix === "string") next.suffix = format.suffix;

  return next;
}

export function cloneDataBindingItem(binding: DeepReadonly<DataBindingItem>): DataBindingItem {
  return {
    id: binding.id,
    propertyId: binding.propertyId,
    propertyName: binding.propertyName,
    relativeVisual: {
      x: binding.relativeVisual.x,
      y: binding.relativeVisual.y,
      fontSize: binding.relativeVisual.fontSize,
      fill: binding.relativeVisual.fill,
      fontFamily: binding.relativeVisual.fontFamily,
      align: binding.relativeVisual.align,
      visible: binding.relativeVisual.visible,
    },
    format: cloneDataBindingFormat(binding.format),
  };
}

function cloneDeviceInfo(
  deviceInfo: DeepReadonly<NodeInstance["businessData"]["deviceInfo"]>,
): NodeInstance["businessData"]["deviceInfo"] {
  const next: NodeInstance["businessData"]["deviceInfo"] = {
    isBound: deviceInfo.isBound,
  };

  if (typeof deviceInfo.deviceId === "string") next.deviceId = deviceInfo.deviceId;
  if (typeof deviceInfo.deviceName === "string") next.deviceName = deviceInfo.deviceName;

  return next;
}

function cloneDataConnectionAuth(auth: DeepReadonly<DataConnectionAuth>): DataConnectionAuth {
  if (auth.kind === "bearer") {
    return { kind: "bearer", credentialRef: auth.credentialRef };
  }
  if (auth.kind === "api-key") {
    return { kind: "api-key", credentialRef: auth.credentialRef, headerName: auth.headerName };
  }
  return { kind: "none" };
}

function cloneDataQueryParameterDraft(
  parameter: DeepReadonly<DataQueryParameterDraft>,
): DataQueryParameterDraft {
  const next: DataQueryParameterDraft = {
    name: parameter.name,
    type: parameter.type,
  };
  if (parameter.location !== undefined) next.location = parameter.location;
  if (
    Object.prototype.hasOwnProperty.call(parameter, "defaultValue") &&
    parameter.defaultValue !== undefined
  ) {
    next.defaultValue = parameter.defaultValue;
  }
  return next;
}

function cloneDataDeviceEndpointRequest(
  request: DeepReadonly<DataDeviceEndpointRequest>,
): DataDeviceEndpointRequest {
  return {
    method: request.method,
    readOnly: request.readOnly,
    path: request.path,
    parameters: request.parameters.map((parameter) => cloneDataQueryParameterDraft(parameter)),
  };
}

export function cloneDataConnection(connection: DeepReadonly<DataConnection>): DataConnection {
  const headers: Record<string, string> = {};
  for (const key of Object.keys(connection.headers).sort((left, right) =>
    left.localeCompare(right),
  )) {
    const value = connection.headers[key];
    if (typeof value === "string") headers[key] = value;
  }

  const next: DataConnection = {
    id: connection.id,
    name: connection.name,
    baseUrl: connection.baseUrl,
    auth: cloneDataConnectionAuth(connection.auth),
    headers,
    timeoutMs: connection.timeoutMs,
  };

  if (connection.deviceEndpoints) {
    const deviceEndpoints: NonNullable<DataConnection["deviceEndpoints"]> = {};
    for (const kind of DATA_DEVICE_ENDPOINT_KINDS) {
      const endpoint = connection.deviceEndpoints[kind];
      if (endpoint) {
        deviceEndpoints[kind] = cloneDataDeviceEndpointRequest(endpoint);
      }
    }
    if (Object.keys(deviceEndpoints).length > 0) {
      next.deviceEndpoints = deviceEndpoints;
    }
  }

  return next;
}

export function cloneNodeDeviceBinding(
  binding: DeepReadonly<NodeDeviceBinding>,
): NodeDeviceBinding {
  return {
    nodeId: binding.nodeId,
    connectionId: binding.connectionId,
    deviceId: binding.deviceId,
  };
}

export function cloneEditorDataSources(
  dataSources: DeepReadonly<EditorDataSources> | undefined,
): EditorDataSources {
  const connections: Record<string, DataConnection> = {};
  const bindings: Record<string, NodeDeviceBinding> = {};
  if (!dataSources) {
    return { connections, bindings };
  }

  for (const key of Object.keys(dataSources.connections).sort((left, right) =>
    left.localeCompare(right),
  )) {
    const connection = dataSources.connections[key];
    if (connection) {
      connections[key] = cloneDataConnection(connection);
    }
  }

  for (const key of Object.keys(dataSources.bindings).sort((left, right) =>
    left.localeCompare(right),
  )) {
    const binding = dataSources.bindings[key];
    if (binding) {
      bindings[key] = cloneNodeDeviceBinding(binding);
    }
  }

  return { connections, bindings };
}

function normalizeDataConnectionAuth(auth: DataConnectionAuth): DataConnectionAuth {
  if (auth.kind === "bearer") {
    return { kind: "bearer", credentialRef: auth.credentialRef.trim() };
  }
  if (auth.kind === "api-key") {
    return {
      kind: "api-key",
      credentialRef: auth.credentialRef.trim(),
      headerName: auth.headerName.trim(),
    };
  }
  return { kind: "none" };
}

function normalizeDataDeviceEndpointRequest(
  request: DataDeviceEndpointRequest,
): DataDeviceEndpointRequest {
  return {
    method: request.method,
    readOnly: request.readOnly,
    path: request.path.trim(),
    parameters: request.parameters.map((parameter) => {
      const next: DataQueryParameterDraft = {
        name: parameter.name.trim(),
        type: parameter.type,
      };
      if (parameter.location !== undefined) next.location = parameter.location;
      if (
        Object.prototype.hasOwnProperty.call(parameter, "defaultValue") &&
        parameter.defaultValue !== undefined
      ) {
        next.defaultValue = parameter.defaultValue;
      }
      return next;
    }),
  };
}

export function normalizeEditorDataSources(
  dataSources: EditorDataSources | undefined,
): EditorDataSources {
  const cloned = cloneEditorDataSources(dataSources);
  const connections: Record<string, DataConnection> = {};
  const bindings: Record<string, NodeDeviceBinding> = {};

  for (const key of Object.keys(cloned.connections).sort((left, right) =>
    left.localeCompare(right),
  )) {
    const connection = cloned.connections[key];
    if (!connection) continue;
    const normalized: DataConnection = {
      id: connection.id.trim(),
      name: connection.name.trim(),
      baseUrl: connection.baseUrl.trim().replace(/\/+$/, ""),
      auth: normalizeDataConnectionAuth(connection.auth),
      headers: connection.headers,
      timeoutMs: connection.timeoutMs,
    };
    if (connection.deviceEndpoints) {
      const endpoints: NonNullable<DataConnection["deviceEndpoints"]> = {};
      for (const kind of DATA_DEVICE_ENDPOINT_KINDS) {
        const endpoint = connection.deviceEndpoints[kind];
        if (endpoint) {
          endpoints[kind] = normalizeDataDeviceEndpointRequest(endpoint);
        }
      }
      if (Object.keys(endpoints).length > 0) {
        normalized.deviceEndpoints = endpoints;
      }
    }
    connections[key] = normalized;
  }

  for (const key of Object.keys(cloned.bindings).sort((left, right) => left.localeCompare(right))) {
    const binding = cloned.bindings[key];
    if (!binding) continue;
    bindings[key] = {
      nodeId: binding.nodeId.trim(),
      connectionId: binding.connectionId.trim(),
      deviceId: binding.deviceId.trim(),
    };
  }

  return { connections, bindings };
}

function cloneThresholdWhen(when: { readonly min?: number; readonly max?: number }): {
  min?: number;
  max?: number;
} {
  const next: { min?: number; max?: number } = {};
  if (typeof when.min === "number") next.min = when.min;
  if (typeof when.max === "number") next.max = when.max;
  return next;
}

export function cloneRuntimeVisualRule(rule: DeepReadonly<RuntimeVisualRule>): RuntimeVisualRule {
  if (rule.target === "fill") {
    if (rule.mode === "boolean") {
      return {
        id: rule.id,
        propertyId: rule.propertyId,
        target: "fill",
        mode: "boolean",
        cases: rule.cases.map((item) => ({ when: item.when, value: item.value })),
      };
    }

    if (rule.mode === "enum") {
      return {
        id: rule.id,
        propertyId: rule.propertyId,
        target: "fill",
        mode: "enum",
        cases: rule.cases.map((item) => ({ when: item.when, value: item.value })),
      };
    }

    return {
      id: rule.id,
      propertyId: rule.propertyId,
      target: "fill",
      mode: "threshold",
      cases: rule.cases.map((item) => ({
        when: cloneThresholdWhen(item.when),
        value: item.value,
      })),
    };
  }

  if (rule.target === "stroke") {
    if (rule.mode === "boolean") {
      return {
        id: rule.id,
        propertyId: rule.propertyId,
        target: "stroke",
        mode: "boolean",
        cases: rule.cases.map((item) => ({ when: item.when, value: item.value })),
      };
    }

    if (rule.mode === "enum") {
      return {
        id: rule.id,
        propertyId: rule.propertyId,
        target: "stroke",
        mode: "enum",
        cases: rule.cases.map((item) => ({ when: item.when, value: item.value })),
      };
    }

    return {
      id: rule.id,
      propertyId: rule.propertyId,
      target: "stroke",
      mode: "threshold",
      cases: rule.cases.map((item) => ({
        when: cloneThresholdWhen(item.when),
        value: item.value,
      })),
    };
  }

  if (rule.target === "opacity") {
    if (rule.mode === "boolean") {
      return {
        id: rule.id,
        propertyId: rule.propertyId,
        target: "opacity",
        mode: "boolean",
        cases: rule.cases.map((item) => ({ when: item.when, value: item.value })),
      };
    }

    if (rule.mode === "enum") {
      return {
        id: rule.id,
        propertyId: rule.propertyId,
        target: "opacity",
        mode: "enum",
        cases: rule.cases.map((item) => ({ when: item.when, value: item.value })),
      };
    }

    return {
      id: rule.id,
      propertyId: rule.propertyId,
      target: "opacity",
      mode: "threshold",
      cases: rule.cases.map((item) => ({
        when: cloneThresholdWhen(item.when),
        value: item.value,
      })),
    };
  }

  if (rule.target === "blink") {
    if (rule.mode === "boolean") {
      return {
        id: rule.id,
        propertyId: rule.propertyId,
        target: "blink",
        mode: "boolean",
        cases: rule.cases.map((item) => ({ when: item.when, value: item.value })),
      };
    }

    if (rule.mode === "enum") {
      return {
        id: rule.id,
        propertyId: rule.propertyId,
        target: "blink",
        mode: "enum",
        cases: rule.cases.map((item) => ({ when: item.when, value: item.value })),
      };
    }

    return {
      id: rule.id,
      propertyId: rule.propertyId,
      target: "blink",
      mode: "threshold",
      cases: rule.cases.map((item) => ({
        when: cloneThresholdWhen(item.when),
        value: item.value,
      })),
    };
  }

  if (rule.mode === "boolean") {
    return {
      id: rule.id,
      propertyId: rule.propertyId,
      target: "visible",
      mode: "boolean",
      cases: rule.cases.map((item) => ({ when: item.when, value: item.value })),
    };
  }

  if (rule.mode === "enum") {
    return {
      id: rule.id,
      propertyId: rule.propertyId,
      target: "visible",
      mode: "enum",
      cases: rule.cases.map((item) => ({ when: item.when, value: item.value })),
    };
  }

  return {
    id: rule.id,
    propertyId: rule.propertyId,
    target: "visible",
    mode: "threshold",
    cases: rule.cases.map((item) => ({
      when: cloneThresholdWhen(item.when),
      value: item.value,
    })),
  };
}

function clonePipeGeometryData(geometry: DeepReadonly<PipeGeometryData>): PipeGeometryData {
  const next: PipeGeometryData = {
    kind: "pipe_path",
    points: geometry.points.map((point) => ({ x: point.x, y: point.y })),
    cornerRadius: geometry.cornerRadius,
    dashed: geometry.dashed,
    arrowStart: geometry.arrowStart,
    arrowEnd: geometry.arrowEnd,
  };

  if (typeof geometry.flowEnabled === "boolean") next.flowEnabled = geometry.flowEnabled;
  if (typeof geometry.flowBindingKey === "string") next.flowBindingKey = geometry.flowBindingKey;
  if (Array.isArray(geometry.flowActiveValues)) {
    next.flowActiveValues = [...geometry.flowActiveValues];
  }
  if (Array.isArray(geometry.flowReverseValues)) {
    next.flowReverseValues = [...geometry.flowReverseValues];
  }
  if (geometry.flowSpeedMode === "fixed" || geometry.flowSpeedMode === "value") {
    next.flowSpeedMode = geometry.flowSpeedMode;
  }
  if (typeof geometry.flowSpeed === "number") next.flowSpeed = geometry.flowSpeed;
  if (typeof geometry.flowSpeedBindingKey === "string") {
    next.flowSpeedBindingKey = geometry.flowSpeedBindingKey;
  }

  return next;
}

export function cloneCanvasConfig(canvas: DeepReadonly<CanvasConfig>): CanvasConfig {
  const next: CanvasConfig = {
    sizeMode: canvas.sizeMode,
    fixedSize: {
      width: canvas.fixedSize.width,
      height: canvas.fixedSize.height,
    },
    backgroundColor: canvas.backgroundColor,
    grid: {
      enabled: canvas.grid.enabled,
      size: canvas.grid.size,
      color: canvas.grid.color,
      opacity: canvas.grid.opacity,
      strokeWidth: canvas.grid.strokeWidth,
    },
  };
  if (canvas.snapping) next.snapping = { enabled: canvas.snapping.enabled };
  if (canvas.underlay) next.underlay = cloneCanvasUnderlay(canvas.underlay);
  return next;
}

export function cloneCanvasUnderlay(underlay: DeepReadonly<CanvasUnderlay>): CanvasUnderlay {
  const next: CanvasUnderlay = {
    kind: underlay.kind,
    src: underlay.src,
    page: underlay.page,
    pageSize: { width: underlay.pageSize.width, height: underlay.pageSize.height },
    width: underlay.width,
    height: underlay.height,
    opacity: underlay.opacity,
    visible: underlay.visible,
  };
  if (underlay.fileName !== undefined) next.fileName = underlay.fileName;
  return next;
}

export function cloneConnectionPort(port: DeepReadonly<ConnectionPort>): ConnectionPort {
  const next: ConnectionPort = {
    id: port.id,
    name: port.name,
    role: port.role,
    category: port.category,
    position: { x: port.position.x, y: port.position.y },
    outward: { x: port.outward.x, y: port.outward.y },
  };
  if (typeof port.description === "string") next.description = port.description;
  if (typeof port.medium === "string") next.medium = port.medium;
  return next;
}

export function cloneConnectionPorts(
  ports: readonly DeepReadonly<ConnectionPort>[] | undefined,
): ConnectionPort[] {
  if (!Array.isArray(ports)) return [];
  return ports.map((port) => cloneConnectionPort(port));
}

function normalizeConnectionPort(port: DeepReadonly<ConnectionPort>): ConnectionPort {
  const outwardLength = Math.hypot(port.outward.x, port.outward.y);
  const outward =
    Number.isFinite(outwardLength) && outwardLength > 0
      ? { x: port.outward.x / outwardLength, y: port.outward.y / outwardLength }
      : { x: port.outward.x, y: port.outward.y };
  const next: ConnectionPort = {
    id: port.id,
    name: port.name.trim(),
    role: port.role,
    category: port.category.trim(),
    position: { x: port.position.x, y: port.position.y },
    outward,
  };
  const description = port.description?.trim();
  const medium = port.medium?.trim();
  if (description) next.description = description;
  if (medium) next.medium = medium;
  return next;
}

export function normalizeConnectionPorts(
  ports: readonly DeepReadonly<ConnectionPort>[] | undefined,
): ConnectionPort[] {
  if (!Array.isArray(ports)) return [];
  return ports.map((port) => normalizeConnectionPort(port));
}

export function cloneTopologicalConnections(
  connections: DeepReadonly<EditorDocument["topologicalConnections"]>,
): EditorDocument["topologicalConnections"] {
  return connections.map((connection) => ({
    id: connection.id,
    source: { nodeId: connection.source.nodeId, portId: connection.source.portId },
    target: { nodeId: connection.target.nodeId, portId: connection.target.portId },
    routeNodeId: connection.routeNodeId,
  }));
}

function cloneConnectionRouteGeometryData(
  geometry: DeepReadonly<ConnectionRouteGeometryData>,
): ConnectionRouteGeometryData {
  return {
    kind: "connection_route",
    connectionId: geometry.connectionId,
    mode: geometry.mode,
    waypoints: geometry.waypoints.map((waypoint) => ({
      id: waypoint.id,
      position: { x: waypoint.position.x, y: waypoint.position.y },
    })),
    points: geometry.points.map((point) => ({ x: point.x, y: point.y })),
    clearance: geometry.clearance,
    leadLength: geometry.leadLength,
  };
}

export function cloneNodeInstance(node: DeepReadonly<NodeInstance>): NodeInstance {
  const next: NodeInstance = {
    id: node.id,
    type: node.type,
    name: node.name,
    visual: {
      x: node.visual.x,
      y: node.visual.y,
      width: node.visual.width,
      height: node.visual.height,
      rotation: node.visual.rotation,
      zIndex: node.visual.zIndex,
      scaleX: node.visual.scaleX,
      scaleY: node.visual.scaleY,
      opacity: node.visual.opacity,
      visible: node.visual.visible,
      fill: node.visual.fill,
      stroke: node.visual.stroke,
      strokeWidth: node.visual.strokeWidth,
    },
    businessData: {
      deviceInfo: cloneDeviceInfo(node.businessData.deviceInfo),
      dataBindings: node.businessData.dataBindings.map((binding) => cloneDataBindingItem(binding)),
    },
  };

  if (node.geometryData?.kind === "pipe_path") {
    next.geometryData = clonePipeGeometryData(node.geometryData);
  } else if (node.geometryData?.kind === "connection_route") {
    next.geometryData = cloneConnectionRouteGeometryData(node.geometryData);
  }
  const connectionPorts = cloneConnectionPorts(node.connectionPorts);
  if (connectionPorts.length > 0) next.connectionPorts = connectionPorts;
  if (node.runtimeStyle?.visualRules && node.runtimeStyle.visualRules.length > 0) {
    next.runtimeStyle = {
      visualRules: node.runtimeStyle.visualRules.map((rule) => cloneRuntimeVisualRule(rule)),
    };
  }

  return next;
}

export function normalizeVisualStyleForNode(params: {
  type: string;
  visual: NodeInstance["visual"];
}): Pick<NodeInstance["visual"], "fill" | "stroke" | "strokeWidth" | "opacity"> {
  const fallback = getDefaultVisualStyleForType(params.type);

  const opacity = Number.isFinite(params.visual.opacity)
    ? clampFloat(params.visual.opacity, 0, 1)
    : 1;
  const fill = params.visual.fill ? params.visual.fill : fallback.fill;
  const stroke = params.visual.stroke ? params.visual.stroke : fallback.stroke;
  const strokeWidth = Number.isFinite(params.visual.strokeWidth)
    ? clampFloat(params.visual.strokeWidth, 0, MAX_STROKE_WIDTH)
    : fallback.strokeWidth;

  return { opacity, fill, stroke, strokeWidth };
}

export function normalizeDeviceInfo(
  deviceInfo: NodeInstance["businessData"]["deviceInfo"] | null | undefined,
): NodeInstance["businessData"]["deviceInfo"] {
  const raw = deviceInfo ?? { isBound: false };
  const deviceId = typeof raw.deviceId === "string" ? raw.deviceId.trim() : "";
  const deviceName = typeof raw.deviceName === "string" ? raw.deviceName.trim() : "";

  if (deviceId.length === 0) return { isBound: false };

  const next: NodeInstance["businessData"]["deviceInfo"] = {
    isBound: true,
    deviceId,
  };
  if (deviceName.length > 0) next.deviceName = deviceName;
  return next;
}

export function normalizeDataBindingItem(
  binding: DataBindingItem | null | undefined,
): DataBindingItem {
  const raw = binding && typeof binding === "object" ? (binding as Partial<DataBindingItem>) : {};
  const rawRelative =
    raw.relativeVisual && typeof raw.relativeVisual === "object"
      ? (raw.relativeVisual as Partial<DataBindingItem["relativeVisual"]>)
      : {};
  const rawFormat =
    raw.format && typeof raw.format === "object"
      ? (raw.format as Partial<DataBindingItem["format"]>)
      : {};

  const id = typeof raw.id === "string" ? raw.id : "";
  const propertyId = typeof raw.propertyId === "string" ? raw.propertyId.trim() : "";
  const propertyName = typeof raw.propertyName === "string" ? raw.propertyName.trim() : "";

  const x = typeof rawRelative.x === "number" && Number.isFinite(rawRelative.x) ? rawRelative.x : 0;
  const y = typeof rawRelative.y === "number" && Number.isFinite(rawRelative.y) ? rawRelative.y : 0;
  const fontSize =
    typeof rawRelative.fontSize === "number" && Number.isFinite(rawRelative.fontSize)
      ? Math.max(MIN_BINDING_FONT_SIZE, rawRelative.fontSize)
      : DEFAULT_BINDING_FONT_SIZE;
  const fill =
    typeof rawRelative.fill === "string" && isHexColor(rawRelative.fill)
      ? rawRelative.fill
      : DEFAULT_BINDING_FILL;
  const fontFamily =
    typeof rawRelative.fontFamily === "string" && rawRelative.fontFamily.trim().length > 0
      ? rawRelative.fontFamily.trim()
      : DEFAULT_BINDING_FONT_FAMILY;
  const align =
    rawRelative.align === "left" || rawRelative.align === "center" || rawRelative.align === "right"
      ? rawRelative.align
      : "left";
  const visible = typeof rawRelative.visible === "boolean" ? rawRelative.visible : true;

  const unit = typeof rawFormat.unit === "string" ? rawFormat.unit.trim() : "";
  const precisionRaw =
    typeof rawFormat.precision === "number" && Number.isFinite(rawFormat.precision)
      ? Math.trunc(rawFormat.precision)
      : 0;
  const precision = clampInt(precisionRaw, 0, MAX_BINDING_PRECISION);
  const prefixRaw = typeof rawFormat.prefix === "string" ? rawFormat.prefix.trim() : "";
  const suffixRaw = typeof rawFormat.suffix === "string" ? rawFormat.suffix.trim() : "";

  const format: DataBindingItem["format"] = {
    unit,
    precision,
  };
  if (prefixRaw.length > 0) format.prefix = prefixRaw;
  if (suffixRaw.length > 0) format.suffix = suffixRaw;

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
    format,
  };
}

export function normalizeBusinessData(
  businessData: NodeInstance["businessData"] | null | undefined,
): NodeInstance["businessData"] {
  const deviceInfo = normalizeDeviceInfo(businessData?.deviceInfo);
  const rawBindings = Array.isArray(businessData?.dataBindings) ? businessData.dataBindings : [];
  const dataBindings: DataBindingItem[] = [];
  for (const binding of rawBindings) dataBindings.push(normalizeDataBindingItem(binding));
  return { deviceInfo, dataBindings };
}

function normalizeRuntimeVisualRule(rule: RuntimeVisualRule): RuntimeVisualRule {
  const propertyId = rule.propertyId.trim();

  if (rule.target === "opacity" || rule.target === "blink") {
    if (rule.mode === "boolean") {
      const cases: typeof rule.cases = [];
      for (const item of rule.cases) {
        if (typeof item.when !== "boolean") continue;
        if (typeof item.value !== "number" || !Number.isFinite(item.value)) continue;
        cases.push({ when: item.when, value: clampFloat(item.value, 0, 1) });
      }
      return { ...rule, propertyId, cases };
    }

    if (rule.mode === "enum") {
      const cases: typeof rule.cases = [];
      for (const item of rule.cases) {
        if (typeof item.value !== "number" || !Number.isFinite(item.value)) continue;
        const value = clampFloat(item.value, 0, 1);
        const when = item.when;
        if (typeof when === "string") {
          cases.push({ when: when.trim(), value });
          continue;
        }
        if (typeof when === "number") {
          if (!Number.isFinite(when)) continue;
          cases.push({ when, value });
          continue;
        }
        cases.push({ when, value });
      }
      return { ...rule, propertyId, cases };
    }

    const cases: typeof rule.cases = [];
    for (const item of rule.cases) {
      if (typeof item.value !== "number" || !Number.isFinite(item.value)) continue;
      const value = clampFloat(item.value, 0, 1);
      const minRaw = item.when.min;
      const maxRaw = item.when.max;
      const min = typeof minRaw === "number" && Number.isFinite(minRaw) ? minRaw : undefined;
      const max = typeof maxRaw === "number" && Number.isFinite(maxRaw) ? maxRaw : undefined;
      cases.push({ when: cloneThresholdWhen({ min, max }), value });
    }
    return { ...rule, propertyId, cases };
  }

  if (rule.target === "visible") {
    if (rule.mode === "boolean") {
      const cases: typeof rule.cases = [];
      for (const item of rule.cases) {
        if (typeof item.when !== "boolean") continue;
        if (typeof item.value !== "boolean") continue;
        cases.push({ when: item.when, value: item.value });
      }
      return { ...rule, propertyId, cases };
    }

    if (rule.mode === "enum") {
      const cases: typeof rule.cases = [];
      for (const item of rule.cases) {
        if (typeof item.value !== "boolean") continue;
        const when = item.when;
        if (typeof when === "string") {
          cases.push({ when: when.trim(), value: item.value });
          continue;
        }
        if (typeof when === "number") {
          if (!Number.isFinite(when)) continue;
          cases.push({ when, value: item.value });
          continue;
        }
        cases.push({ when, value: item.value });
      }
      return { ...rule, propertyId, cases };
    }

    const cases: typeof rule.cases = [];
    for (const item of rule.cases) {
      if (typeof item.value !== "boolean") continue;
      const minRaw = item.when.min;
      const maxRaw = item.when.max;
      const min = typeof minRaw === "number" && Number.isFinite(minRaw) ? minRaw : undefined;
      const max = typeof maxRaw === "number" && Number.isFinite(maxRaw) ? maxRaw : undefined;
      cases.push({ when: cloneThresholdWhen({ min, max }), value: item.value });
    }
    return { ...rule, propertyId, cases };
  }

  if (rule.mode === "boolean") {
    return {
      ...rule,
      propertyId,
      cases: rule.cases.filter((item) => typeof item.when === "boolean" && isHexColor(item.value)),
    };
  }

  if (rule.mode === "enum") {
    const cases: typeof rule.cases = [];
    for (const item of rule.cases) {
      if (!isHexColor(item.value)) continue;
      const when = item.when;
      if (typeof when === "string") {
        cases.push({ when: when.trim(), value: item.value });
        continue;
      }
      if (typeof when === "number") {
        if (!Number.isFinite(when)) continue;
        cases.push({ when, value: item.value });
        continue;
      }
      cases.push({ when, value: item.value });
    }

    return { ...rule, propertyId, cases };
  }

  const cases: typeof rule.cases = [];
  for (const item of rule.cases) {
    if (!isHexColor(item.value)) continue;
    const minRaw = item.when.min;
    const maxRaw = item.when.max;
    const min = typeof minRaw === "number" && Number.isFinite(minRaw) ? minRaw : undefined;
    const max = typeof maxRaw === "number" && Number.isFinite(maxRaw) ? maxRaw : undefined;
    cases.push({ when: cloneThresholdWhen({ min, max }), value: item.value });
  }

  return { ...rule, propertyId, cases };
}

export function normalizeRuntimeStyle(
  runtimeStyle: NodeInstance["runtimeStyle"] | null | undefined,
): NodeInstance["runtimeStyle"] {
  const rawRules = Array.isArray(runtimeStyle?.visualRules) ? runtimeStyle.visualRules : [];
  const visualRules: RuntimeVisualRule[] = [];
  for (const rule of rawRules) visualRules.push(normalizeRuntimeVisualRule(rule));
  return visualRules.length > 0 ? { visualRules } : undefined;
}

function normalizeNodeForDocument(node: NodeInstance): NodeInstance {
  const cloned = cloneNodeInstance(node);
  const style = normalizeVisualStyleForNode({ type: cloned.type, visual: cloned.visual });
  const businessData = normalizeBusinessData(cloned.businessData);
  const runtimeStyle = normalizeRuntimeStyle(cloned.runtimeStyle);
  const connectionPorts = normalizeConnectionPorts(cloned.connectionPorts);

  const next: NodeInstance = {
    ...cloned,
    visual: { ...cloned.visual, ...style },
    businessData,
  };
  if (runtimeStyle) next.runtimeStyle = runtimeStyle;
  if (connectionPorts.length > 0) next.connectionPorts = connectionPorts;
  return next;
}

export function cloneEditorDocument(document: DeepReadonly<EditorDocument>): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: cloneCanvasConfig(document.canvas),
    nodes: document.nodes.map((node) => cloneNodeInstance(node)),
    topologicalConnections: cloneTopologicalConnections(document.topologicalConnections),
    dataSources: cloneEditorDataSources(document.dataSources),
  };
}

export function normalizeEditorDocument(document: EditorDocument): EditorDocument {
  const dataSources = normalizeEditorDataSources(document.dataSources);
  const nodes = document.nodes.map((node) => {
    const normalizedNode = normalizeNodeForDocument(node);
    const binding = Object.prototype.hasOwnProperty.call(dataSources.bindings, normalizedNode.id)
      ? dataSources.bindings[normalizedNode.id]
      : undefined;
    if (binding) {
      normalizedNode.businessData.deviceInfo = {
        isBound: true,
        deviceId: binding.deviceId,
      };
    }
    return normalizedNode;
  });
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: cloneCanvasConfig(document.canvas),
    nodes,
    topologicalConnections: cloneTopologicalConnections(document.topologicalConnections),
    dataSources,
  };
}

function areValueObjectsEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;

  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((value, index) => areValueObjectsEqual(value, b[index]));
  }

  if (typeof a !== "object" || a === null || typeof b !== "object" || b === null) {
    return false;
  }

  const aRecord = a as Record<string, unknown>;
  const bRecord = b as Record<string, unknown>;
  const aKeys = Object.keys(aRecord).filter((key) => aRecord[key] !== undefined);
  const bKeys = Object.keys(bRecord).filter((key) => bRecord[key] !== undefined);
  if (aKeys.length !== bKeys.length) return false;

  return aKeys.every(
    (key) =>
      Object.prototype.hasOwnProperty.call(bRecord, key) &&
      areValueObjectsEqual(aRecord[key], bRecord[key]),
  );
}

export function areEditorDocumentsEqual(
  a: DeepReadonly<EditorDocument>,
  b: DeepReadonly<EditorDocument>,
): boolean {
  return areValueObjectsEqual(a, b);
}

export function areDataBindingItemsEqual(
  a: DeepReadonly<DataBindingItem>,
  b: DeepReadonly<DataBindingItem>,
): boolean {
  return areValueObjectsEqual(a, b);
}

export function areRuntimeVisualRulesEqual(
  a: DeepReadonly<RuntimeVisualRule>,
  b: DeepReadonly<RuntimeVisualRule>,
): boolean {
  return areValueObjectsEqual(a, b);
}

export function areDataConnectionsEqual(
  a: DeepReadonly<DataConnection>,
  b: DeepReadonly<DataConnection>,
): boolean {
  return areValueObjectsEqual(a, b);
}

export function areEditorDataSourcesEqual(
  a: DeepReadonly<EditorDataSources>,
  b: DeepReadonly<EditorDataSources>,
): boolean {
  return areValueObjectsEqual(a, b);
}
