import { EditorSchemaVersion } from "../types/schema";
import type {
  CanvasConfig,
  DataBindingItem,
  EditorDocument,
  NodeInstance,
  RuntimeHttpDataset,
  RuntimeHttpDatasetEntry,
  RuntimeHttpDatasetMapping,
  RuntimeVisualRule,
} from "../types/schema";
import { isTextNodeType } from "../utils/nodeTypes";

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

export interface HeadlessDocumentReadableState {
  canvas: CanvasConfig;
  nodes: NodeInstance[];
  runtimeDatasets: RuntimeHttpDataset[];
}

export interface HeadlessDocumentWritableState extends HeadlessDocumentReadableState {
  selectedNodeIds: string[];
}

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

function cloneDataBindingFormat(format: DataBindingItem["format"]): DataBindingItem["format"] {
  const next: DataBindingItem["format"] = {
    unit: format.unit,
    precision: format.precision,
  };

  if (typeof format.prefix === "string") next.prefix = format.prefix;
  if (typeof format.suffix === "string") next.suffix = format.suffix;

  return next;
}

function cloneDataBindingItem(binding: DataBindingItem): DataBindingItem {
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
  deviceInfo: NodeInstance["businessData"]["deviceInfo"],
): NodeInstance["businessData"]["deviceInfo"] {
  const next: NodeInstance["businessData"]["deviceInfo"] = {
    isBound: deviceInfo.isBound,
  };

  if (typeof deviceInfo.deviceId === "string") next.deviceId = deviceInfo.deviceId;
  if (typeof deviceInfo.deviceName === "string") next.deviceName = deviceInfo.deviceName;

  return next;
}

function cloneRuntimeHttpDatasetEntry(entry: RuntimeHttpDatasetEntry): RuntimeHttpDatasetEntry {
  return {
    id: entry.id,
    key: entry.key,
    value: entry.value,
    enabled: entry.enabled,
  };
}

function cloneRuntimeHttpDatasetMapping(
  mapping: RuntimeHttpDatasetMapping,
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

export function cloneRuntimeHttpDataset(dataset: RuntimeHttpDataset): RuntimeHttpDataset {
  return {
    id: dataset.id,
    name: dataset.name,
    enabled: dataset.enabled,
    request: {
      method: dataset.request.method,
      url: dataset.request.url,
      query: dataset.request.query.map((entry) => cloneRuntimeHttpDatasetEntry(entry)),
      headers: dataset.request.headers.map((entry) => cloneRuntimeHttpDatasetEntry(entry)),
      bodyJson: dataset.request.bodyJson,
      includeRequiredKeys: dataset.request.includeRequiredKeys,
      requiredKeysParamName: dataset.request.requiredKeysParamName,
      intervalMs: dataset.request.intervalMs,
      timeoutMs: dataset.request.timeoutMs,
    },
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
  return {
    id: dataset.id,
    name: dataset.name.trim(),
    enabled: dataset.enabled,
    request: {
      method: dataset.request.method,
      url,
      query: dataset.request.query.map((entry) => normalizeRuntimeHttpDatasetEntry(entry)),
      headers: dataset.request.headers.map((entry) => normalizeRuntimeHttpDatasetEntry(entry)),
      bodyJson: dataset.request.bodyJson,
      includeRequiredKeys: dataset.request.includeRequiredKeys,
      requiredKeysParamName,
      intervalMs: dataset.request.intervalMs,
      timeoutMs: dataset.request.timeoutMs,
    },
    mapping: cloneRuntimeHttpDatasetMapping(dataset.mapping),
  };
}

export function cloneRuntimeHttpDatasets(
  datasets: readonly RuntimeHttpDataset[] | undefined,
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

function cloneRuntimeVisualRule(rule: RuntimeVisualRule): RuntimeVisualRule {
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
        when: { min: item.when.min, max: item.when.max },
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
        when: { min: item.when.min, max: item.when.max },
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
        when: { min: item.when.min, max: item.when.max },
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
        when: { min: item.when.min, max: item.when.max },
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
      when: { min: item.when.min, max: item.when.max },
      value: item.value,
    })),
  };
}

export function cloneCanvasConfig(canvas: CanvasConfig): CanvasConfig {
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

export function cloneNodeInstance(node: NodeInstance): NodeInstance {
  const geometry = node.geometryData;

  return {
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
    geometryData:
      geometry && geometry.kind === "pipe_path"
        ? {
            kind: "pipe_path",
            points: geometry.points.map((point) => ({ x: point.x, y: point.y })),
            cornerRadius: geometry.cornerRadius,
            dashed: geometry.dashed,
            arrowStart: geometry.arrowStart,
            arrowEnd: geometry.arrowEnd,
            flowEnabled: geometry.flowEnabled,
            flowBindingKey: geometry.flowBindingKey,
            flowActiveValues: geometry.flowActiveValues
              ? [...geometry.flowActiveValues]
              : undefined,
            flowReverseValues: geometry.flowReverseValues
              ? [...geometry.flowReverseValues]
              : undefined,
            flowSpeedMode: geometry.flowSpeedMode,
            flowSpeed: geometry.flowSpeed,
            flowSpeedBindingKey: geometry.flowSpeedBindingKey,
          }
        : undefined,
    runtimeStyle:
      node.runtimeStyle && Array.isArray(node.runtimeStyle.visualRules)
        ? {
            visualRules: node.runtimeStyle.visualRules.map((rule) => cloneRuntimeVisualRule(rule)),
          }
        : undefined,
    businessData: {
      deviceInfo: cloneDeviceInfo(node.businessData.deviceInfo),
      dataBindings: node.businessData.dataBindings.map((binding) => cloneDataBindingItem(binding)),
    },
  };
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

  return {
    isBound: true,
    deviceId,
    deviceName: deviceName.length > 0 ? deviceName : undefined,
  };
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

  const id = typeof raw.id === "string" && raw.id.length > 0 ? raw.id : crypto.randomUUID();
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
      prefix: prefixRaw.length > 0 ? prefixRaw : undefined,
      suffix: suffixRaw.length > 0 ? suffixRaw : undefined,
    },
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
      cases.push({ when: { min, max }, value });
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
      cases.push({ when: { min, max }, value: item.value });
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
    cases.push({ when: { min, max }, value: item.value });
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

  return {
    ...cloned,
    visual: { ...cloned.visual, ...style },
    businessData,
    runtimeStyle,
  };
}

export function exportHeadlessDocument(state: HeadlessDocumentReadableState): EditorDocument {
  const runtimeDatasets = cloneRuntimeHttpDatasets(state.runtimeDatasets);
  const document: EditorDocument = {
    schemaVersion: EditorSchemaVersion,
    canvas: cloneCanvasConfig(state.canvas),
    nodes: state.nodes.map((node) => cloneNodeInstance(node)),
  };
  if (runtimeDatasets.length > 0) document.runtimeDatasets = runtimeDatasets;
  return document;
}

export function applyHeadlessDocument(
  state: HeadlessDocumentWritableState,
  doc: EditorDocument,
): void {
  state.canvas = cloneCanvasConfig(doc.canvas);
  state.nodes = doc.nodes.map((node) => normalizeNodeForDocument(node));
  state.runtimeDatasets = normalizeRuntimeHttpDatasets(doc.runtimeDatasets);
  state.selectedNodeIds = [];
}
