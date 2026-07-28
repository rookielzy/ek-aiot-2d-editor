import { EditorSchemaVersion } from "../types/schema";
import type {
  CanvasConfig,
  DataBindingItem,
  EditorDocument,
  MaterialPortDefinition,
  NodeInstance,
  PendingDataBindingItem,
  PipeConnectionData,
  RuntimeHttpDataset,
  RuntimeHttpDatasetEntry,
  RuntimeHttpDatasetMapping,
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

  if (type === "pipe_path") {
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
    status: binding.status === "resolved" ? "resolved" : "legacy",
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

export function clonePendingDataBindingItem(
  binding: DeepReadonly<PendingDataBindingItem>,
): PendingDataBindingItem {
  const next: PendingDataBindingItem = {
    id: binding.id,
    status: "pending",
    propertyName: binding.propertyName,
    reason: binding.reason,
  };
  if (typeof binding.propertyIdHint === "string") {
    next.propertyIdHint = binding.propertyIdHint;
  }
  return next;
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

function cloneRuntimeHttpDatasetEntry(
  entry: DeepReadonly<RuntimeHttpDatasetEntry>,
): RuntimeHttpDatasetEntry {
  return {
    id: entry.id,
    key: entry.key,
    value: entry.value,
    enabled: entry.enabled,
  };
}

function cloneRuntimeHttpDatasetMapping(
  mapping: DeepReadonly<RuntimeHttpDatasetMapping>,
): RuntimeHttpDatasetMapping {
  if (mapping.mode === "object") {
    return {
      mode: "object",
      objectPath: mapping.objectPath,
    };
  }

  if (mapping.mode === "array") {
    return {
      mode: "array",
      arrayPath: mapping.arrayPath,
      keyField: mapping.keyField,
      valueField: mapping.valueField,
    };
  }

  return { mode: "v1" };
}

export function cloneRuntimeHttpDataset(
  dataset: DeepReadonly<RuntimeHttpDataset>,
): RuntimeHttpDataset {
  const request: RuntimeHttpDataset["request"] = {
    method: dataset.request.method,
    url: dataset.request.url,
    query: dataset.request.query.map((entry) => cloneRuntimeHttpDatasetEntry(entry)),
    headers: dataset.request.headers.map((entry) => cloneRuntimeHttpDatasetEntry(entry)),
    includeRequiredKeys: dataset.request.includeRequiredKeys,
    requiredKeysParamName: dataset.request.requiredKeysParamName,
    intervalMs: dataset.request.intervalMs,
    timeoutMs: dataset.request.timeoutMs,
  };
  if (typeof dataset.request.bodyJson === "string") request.bodyJson = dataset.request.bodyJson;

  return {
    id: dataset.id,
    name: dataset.name,
    enabled: dataset.enabled,
    request,
    mapping: cloneRuntimeHttpDatasetMapping(dataset.mapping),
  };
}

function normalizeRuntimeHttpDatasetEntry(entry: RuntimeHttpDatasetEntry): RuntimeHttpDatasetEntry {
  return {
    id: entry.id,
    key: entry.key.trim(),
    value: entry.value,
    enabled: entry.enabled,
  };
}

export function normalizeRuntimeHttpDataset(dataset: RuntimeHttpDataset): RuntimeHttpDataset {
  const url = dataset.request.url.trim();
  const requiredKeysParamName = dataset.request.requiredKeysParamName.trim();
  const request: RuntimeHttpDataset["request"] = {
    method: dataset.request.method,
    url,
    query: dataset.request.query.map((entry) => normalizeRuntimeHttpDatasetEntry(entry)),
    headers: dataset.request.headers.map((entry) => normalizeRuntimeHttpDatasetEntry(entry)),
    includeRequiredKeys: dataset.request.includeRequiredKeys,
    requiredKeysParamName,
    intervalMs: dataset.request.intervalMs,
    timeoutMs: dataset.request.timeoutMs,
  };
  if (typeof dataset.request.bodyJson === "string") request.bodyJson = dataset.request.bodyJson;

  return {
    id: dataset.id,
    name: dataset.name.trim(),
    enabled: dataset.enabled,
    request,
    mapping: cloneRuntimeHttpDatasetMapping(dataset.mapping),
  };
}

export function cloneRuntimeHttpDatasets(
  datasets: readonly DeepReadonly<RuntimeHttpDataset>[] | undefined,
): RuntimeHttpDataset[] {
  if (!Array.isArray(datasets)) return [];
  return datasets.map((dataset) => cloneRuntimeHttpDataset(dataset));
}

export function normalizeRuntimeHttpDatasets(
  datasets: readonly RuntimeHttpDataset[] | undefined,
): RuntimeHttpDataset[] {
  if (!Array.isArray(datasets)) return [];
  return datasets.map((dataset) => normalizeRuntimeHttpDataset(dataset));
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

function clonePipeGeometryData(
  geometry: DeepReadonly<NonNullable<NodeInstance["geometryData"]>>,
): NonNullable<NodeInstance["geometryData"]> {
  const next: NonNullable<NodeInstance["geometryData"]> = {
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
  return {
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
}

export function cloneMaterialPortDefinition(
  port: DeepReadonly<MaterialPortDefinition>,
): MaterialPortDefinition {
  return {
    id: port.id,
    direction: port.direction,
    medium: port.medium,
    role: port.role,
    anchor: { x: port.anchor.x, y: port.anchor.y },
  };
}

export function cloneMaterialPortDefinitions(
  ports: readonly DeepReadonly<MaterialPortDefinition>[] | undefined,
): MaterialPortDefinition[] {
  return ports?.map((port) => cloneMaterialPortDefinition(port)) ?? [];
}

export function clonePipeConnectionData(
  connection: DeepReadonly<PipeConnectionData>,
): PipeConnectionData {
  return {
    source: { nodeId: connection.source.nodeId, portId: connection.source.portId },
    target: { nodeId: connection.target.nodeId, portId: connection.target.portId },
  };
}

export function cloneNodeInstance(node: DeepReadonly<NodeInstance>): NodeInstance {
  const businessData: NodeInstance["businessData"] = {
    deviceInfo: cloneDeviceInfo(node.businessData.deviceInfo),
    dataBindings: node.businessData.dataBindings.map((binding) => cloneDataBindingItem(binding)),
  };
  if (node.businessData.pendingBindings && node.businessData.pendingBindings.length > 0) {
    businessData.pendingBindings = node.businessData.pendingBindings.map((binding) =>
      clonePendingDataBindingItem(binding),
    );
  }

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
    businessData,
  };

  if (node.geometryData?.kind === "pipe_path") {
    next.geometryData = clonePipeGeometryData(node.geometryData);
  }
  if (node.ports && node.ports.length > 0) {
    next.ports = cloneMaterialPortDefinitions(node.ports);
  }
  if (node.connectionData) {
    next.connectionData = clonePipeConnectionData(node.connectionData);
  }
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
    status: raw.status === "resolved" ? "resolved" : "legacy",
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

export function normalizePendingDataBindingItem(
  binding: PendingDataBindingItem | null | undefined,
): PendingDataBindingItem {
  const raw =
    binding && typeof binding === "object" ? (binding as Partial<PendingDataBindingItem>) : {};
  const item: PendingDataBindingItem = {
    id: typeof raw.id === "string" ? raw.id : "",
    status: "pending",
    propertyName: typeof raw.propertyName === "string" ? raw.propertyName.trim() : "",
    reason: raw.reason === "ambiguous-match" ? "ambiguous-match" : "no-match",
  };
  const propertyIdHint = typeof raw.propertyIdHint === "string" ? raw.propertyIdHint.trim() : "";
  if (propertyIdHint.length > 0) item.propertyIdHint = propertyIdHint;
  return item;
}

export function normalizeBusinessData(
  businessData: NodeInstance["businessData"] | null | undefined,
): NodeInstance["businessData"] {
  const deviceInfo = normalizeDeviceInfo(businessData?.deviceInfo);
  const rawBindings = Array.isArray(businessData?.dataBindings) ? businessData.dataBindings : [];
  const dataBindings: DataBindingItem[] = [];
  for (const binding of rawBindings) dataBindings.push(normalizeDataBindingItem(binding));
  const rawPendingBindings = Array.isArray(businessData?.pendingBindings)
    ? businessData.pendingBindings
    : [];
  const pendingBindings = rawPendingBindings.map((binding) =>
    normalizePendingDataBindingItem(binding),
  );
  const next: NodeInstance["businessData"] = { deviceInfo, dataBindings };
  if (pendingBindings.length > 0) next.pendingBindings = pendingBindings;
  return next;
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

  const next: NodeInstance = {
    ...cloned,
    visual: { ...cloned.visual, ...style },
    businessData,
  };
  if (runtimeStyle) next.runtimeStyle = runtimeStyle;
  return next;
}

export function cloneEditorDocument(document: DeepReadonly<EditorDocument>): EditorDocument {
  const runtimeDatasets = cloneRuntimeHttpDatasets(document.runtimeDatasets);
  const next: EditorDocument = {
    schemaVersion: EditorSchemaVersion,
    canvas: cloneCanvasConfig(document.canvas),
    nodes: document.nodes.map((node) => cloneNodeInstance(node)),
  };
  if (runtimeDatasets.length > 0) next.runtimeDatasets = runtimeDatasets;
  return next;
}

export function normalizeEditorDocument(document: EditorDocument): EditorDocument {
  const runtimeDatasets = normalizeRuntimeHttpDatasets(document.runtimeDatasets);
  const next: EditorDocument = {
    schemaVersion: EditorSchemaVersion,
    canvas: cloneCanvasConfig(document.canvas),
    nodes: document.nodes.map((node) => normalizeNodeForDocument(node)),
  };
  if (runtimeDatasets.length > 0) next.runtimeDatasets = runtimeDatasets;
  return next;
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

export function areRuntimeHttpDatasetsEqual(
  a: DeepReadonly<RuntimeHttpDataset>,
  b: DeepReadonly<RuntimeHttpDataset>,
): boolean {
  return areValueObjectsEqual(a, b);
}
