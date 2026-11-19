import { createUuid } from "@ek-aiot/uuid";
import type {
  DataBindingItem,
  NodeInstance,
  RuntimeHttpDataset,
  RuntimeHttpDatasetEntry,
  RuntimeHttpDatasetMapping,
  RuntimeVisualRule,
} from "../../types/schema";
import { isTextNodeType } from "../../utils/nodeTypes";

import { clampFloat, clampInt } from "./clamp";
import {
  DEFAULT_BINDING_FILL,
  DEFAULT_BINDING_FONT_FAMILY,
  DEFAULT_BINDING_FONT_SIZE,
  DEFAULT_CIRCLE_FILL,
  DEFAULT_POLYGON_FILL,
  DEFAULT_RECT_FILL,
  DEFAULT_STROKE_COLOR,
  DEFAULT_STROKE_WIDTH,
  DEFAULT_TEXT_FILL,
  DEFAULT_UNKNOWN_FILL,
  MAX_BINDING_PRECISION,
  MAX_STROKE_WIDTH,
  MIN_BINDING_FONT_SIZE,
} from "./constants";

export function getDefaultVisualStyleForType(type: string): {
  fill: string;
  stroke: string;
  strokeWidth: number;
} {
  if (type === "rect")
    return {
      fill: DEFAULT_RECT_FILL,
      stroke: DEFAULT_STROKE_COLOR,
      strokeWidth: DEFAULT_STROKE_WIDTH,
    };
  if (type === "circle")
    return {
      fill: DEFAULT_CIRCLE_FILL,
      stroke: DEFAULT_STROKE_COLOR,
      strokeWidth: DEFAULT_STROKE_WIDTH,
    };
  if (type === "polygon")
    return {
      fill: DEFAULT_POLYGON_FILL,
      stroke: DEFAULT_STROKE_COLOR,
      strokeWidth: DEFAULT_STROKE_WIDTH,
    };
  if (type === "pipe_path")
    return {
      fill: DEFAULT_UNKNOWN_FILL,
      stroke: DEFAULT_STROKE_COLOR,
      strokeWidth: 4,
    };
  if (isTextNodeType(type))
    return { fill: DEFAULT_TEXT_FILL, stroke: DEFAULT_STROKE_COLOR, strokeWidth: 0 };
  return { fill: DEFAULT_UNKNOWN_FILL, stroke: DEFAULT_STROKE_COLOR, strokeWidth: 0 };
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

function isHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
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

  const id = typeof raw.id === "string" && raw.id.length > 0 ? raw.id : createUuid();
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
    relativeVisual: { x, y, fontSize, fill, fontFamily, align, visible },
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
        const trimmed = when.trim();
        cases.push({ when: trimmed, value: item.value });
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

function normalizeRuntimeHttpDatasetEntry(entry: RuntimeHttpDatasetEntry): RuntimeHttpDatasetEntry {
  return {
    id: entry.id,
    key: entry.key.trim(),
    value: entry.value,
    enabled: entry.enabled,
  };
}

function cloneRuntimeHttpDatasetMapping(
  mapping: RuntimeHttpDatasetMapping,
): RuntimeHttpDatasetMapping {
  if (mapping.mode === "object") return { mode: "object", objectPath: mapping.objectPath };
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

export function normalizeRuntimeHttpDataset(dataset: RuntimeHttpDataset): RuntimeHttpDataset {
  return {
    id: dataset.id,
    name: dataset.name.trim(),
    enabled: dataset.enabled,
    request: {
      method: dataset.request.method,
      url: dataset.request.url.trim(),
      query: dataset.request.query.map((entry) => normalizeRuntimeHttpDatasetEntry(entry)),
      headers: dataset.request.headers.map((entry) => normalizeRuntimeHttpDatasetEntry(entry)),
      bodyJson: dataset.request.bodyJson,
      includeRequiredKeys: dataset.request.includeRequiredKeys,
      requiredKeysParamName: dataset.request.requiredKeysParamName.trim(),
      intervalMs: dataset.request.intervalMs,
      timeoutMs: dataset.request.timeoutMs,
    },
    mapping: cloneRuntimeHttpDatasetMapping(dataset.mapping),
  };
}

export function normalizeRuntimeHttpDatasets(
  datasets: readonly RuntimeHttpDataset[] | undefined,
): RuntimeHttpDataset[] {
  if (!Array.isArray(datasets)) return [];
  return datasets.map((dataset) => normalizeRuntimeHttpDataset(dataset));
}
