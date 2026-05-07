import { toRaw } from "vue";

import type {
  CanvasConfig,
  DataBindingItem,
  NodeInstance,
  RuntimeHttpDataset,
  RuntimeHttpDatasetEntry,
  RuntimeHttpDatasetMapping,
  RuntimeVisualRule,
} from "../../types/schema";

export function cloneCanvasConfig(canvas: CanvasConfig): CanvasConfig {
  const rawCanvas = toRaw(canvas);
  const rawFixed = toRaw(rawCanvas.fixedSize);
  const rawGrid = toRaw(rawCanvas.grid);

  return {
    sizeMode: rawCanvas.sizeMode,
    fixedSize: { width: rawFixed.width, height: rawFixed.height },
    backgroundColor: rawCanvas.backgroundColor,
    grid: {
      enabled: rawGrid.enabled,
      size: rawGrid.size,
      color: rawGrid.color,
      opacity: rawGrid.opacity,
      strokeWidth: rawGrid.strokeWidth,
    },
  };
}

function cloneDataBindingFormat(format: DataBindingItem["format"]): DataBindingItem["format"] {
  const raw = toRaw(format);
  const next: DataBindingItem["format"] = { unit: raw.unit, precision: raw.precision };
  if (typeof raw.prefix === "string") next.prefix = raw.prefix;
  if (typeof raw.suffix === "string") next.suffix = raw.suffix;
  return next;
}

function cloneDataBindingItem(binding: DataBindingItem): DataBindingItem {
  const raw = toRaw(binding);
  const relative = toRaw(raw.relativeVisual);
  return {
    id: raw.id,
    propertyId: raw.propertyId,
    propertyName: raw.propertyName,
    relativeVisual: {
      x: relative.x,
      y: relative.y,
      fontSize: relative.fontSize,
      fill: relative.fill,
      fontFamily: relative.fontFamily,
      align: relative.align,
      visible: relative.visible,
    },
    format: cloneDataBindingFormat(raw.format),
  };
}

function cloneDeviceInfo(
  deviceInfo: NodeInstance["businessData"]["deviceInfo"],
): NodeInstance["businessData"]["deviceInfo"] {
  const raw = toRaw(deviceInfo);
  const next: NodeInstance["businessData"]["deviceInfo"] = { isBound: raw.isBound };
  if (typeof raw.deviceId === "string") next.deviceId = raw.deviceId;
  if (typeof raw.deviceName === "string") next.deviceName = raw.deviceName;
  return next;
}

function cloneRuntimeHttpDatasetEntry(entry: RuntimeHttpDatasetEntry): RuntimeHttpDatasetEntry {
  const raw = toRaw(entry);
  return {
    id: raw.id,
    key: raw.key,
    value: raw.value,
    enabled: raw.enabled,
  };
}

function cloneRuntimeHttpDatasetMapping(
  mapping: RuntimeHttpDatasetMapping,
): RuntimeHttpDatasetMapping {
  const raw = toRaw(mapping);
  if (raw.mode === "object") return { mode: "object", objectPath: raw.objectPath };
  if (raw.mode === "array") {
    return {
      mode: "array",
      arrayPath: raw.arrayPath,
      keyField: raw.keyField,
      valueField: raw.valueField,
    };
  }
  return { mode: "v1" };
}

export function cloneRuntimeHttpDataset(dataset: RuntimeHttpDataset): RuntimeHttpDataset {
  const raw = toRaw(dataset);
  const request = toRaw(raw.request);
  return {
    id: raw.id,
    name: raw.name,
    enabled: raw.enabled,
    request: {
      method: request.method,
      url: request.url,
      query: toRaw(request.query).map((entry) => cloneRuntimeHttpDatasetEntry(entry)),
      headers: toRaw(request.headers).map((entry) => cloneRuntimeHttpDatasetEntry(entry)),
      bodyJson: request.bodyJson,
      includeRequiredKeys: request.includeRequiredKeys,
      requiredKeysParamName: request.requiredKeysParamName,
      intervalMs: request.intervalMs,
      timeoutMs: request.timeoutMs,
    },
    mapping: cloneRuntimeHttpDatasetMapping(raw.mapping),
  };
}

export function cloneRuntimeHttpDatasets(
  datasets: readonly RuntimeHttpDataset[] | undefined,
): RuntimeHttpDataset[] {
  if (!Array.isArray(datasets)) return [];
  return toRaw(datasets).map((dataset) => cloneRuntimeHttpDataset(dataset));
}

function cloneRuntimeVisualRule(rule: RuntimeVisualRule): RuntimeVisualRule {
  const raw = toRaw(rule);

  if (raw.target === "fill") {
    if (raw.mode === "boolean") {
      return {
        id: raw.id,
        propertyId: raw.propertyId,
        target: "fill",
        mode: "boolean",
        cases: toRaw(raw.cases).map((item) => ({ when: item.when, value: item.value })),
      };
    }

    if (raw.mode === "enum") {
      return {
        id: raw.id,
        propertyId: raw.propertyId,
        target: "fill",
        mode: "enum",
        cases: toRaw(raw.cases).map((item) => ({ when: item.when, value: item.value })),
      };
    }

    return {
      id: raw.id,
      propertyId: raw.propertyId,
      target: "fill",
      mode: "threshold",
      cases: toRaw(raw.cases).map((item) => ({
        when: { min: item.when.min, max: item.when.max },
        value: item.value,
      })),
    };
  }

  if (raw.target === "stroke") {
    if (raw.mode === "boolean") {
      return {
        id: raw.id,
        propertyId: raw.propertyId,
        target: "stroke",
        mode: "boolean",
        cases: toRaw(raw.cases).map((item) => ({ when: item.when, value: item.value })),
      };
    }

    if (raw.mode === "enum") {
      return {
        id: raw.id,
        propertyId: raw.propertyId,
        target: "stroke",
        mode: "enum",
        cases: toRaw(raw.cases).map((item) => ({ when: item.when, value: item.value })),
      };
    }

    return {
      id: raw.id,
      propertyId: raw.propertyId,
      target: "stroke",
      mode: "threshold",
      cases: toRaw(raw.cases).map((item) => ({
        when: { min: item.when.min, max: item.when.max },
        value: item.value,
      })),
    };
  }

  if (raw.target === "opacity") {
    if (raw.mode === "boolean") {
      return {
        id: raw.id,
        propertyId: raw.propertyId,
        target: "opacity",
        mode: "boolean",
        cases: toRaw(raw.cases).map((item) => ({ when: item.when, value: item.value })),
      };
    }

    if (raw.mode === "enum") {
      return {
        id: raw.id,
        propertyId: raw.propertyId,
        target: "opacity",
        mode: "enum",
        cases: toRaw(raw.cases).map((item) => ({ when: item.when, value: item.value })),
      };
    }

    return {
      id: raw.id,
      propertyId: raw.propertyId,
      target: "opacity",
      mode: "threshold",
      cases: toRaw(raw.cases).map((item) => ({
        when: { min: item.when.min, max: item.when.max },
        value: item.value,
      })),
    };
  }

  if (raw.target === "blink") {
    if (raw.mode === "boolean") {
      return {
        id: raw.id,
        propertyId: raw.propertyId,
        target: "blink",
        mode: "boolean",
        cases: toRaw(raw.cases).map((item) => ({ when: item.when, value: item.value })),
      };
    }

    if (raw.mode === "enum") {
      return {
        id: raw.id,
        propertyId: raw.propertyId,
        target: "blink",
        mode: "enum",
        cases: toRaw(raw.cases).map((item) => ({ when: item.when, value: item.value })),
      };
    }

    return {
      id: raw.id,
      propertyId: raw.propertyId,
      target: "blink",
      mode: "threshold",
      cases: toRaw(raw.cases).map((item) => ({
        when: { min: item.when.min, max: item.when.max },
        value: item.value,
      })),
    };
  }

  if (raw.mode === "boolean") {
    return {
      id: raw.id,
      propertyId: raw.propertyId,
      target: "visible",
      mode: "boolean",
      cases: toRaw(raw.cases).map((item) => ({ when: item.when, value: item.value })),
    };
  }

  if (raw.mode === "enum") {
    return {
      id: raw.id,
      propertyId: raw.propertyId,
      target: "visible",
      mode: "enum",
      cases: toRaw(raw.cases).map((item) => ({ when: item.when, value: item.value })),
    };
  }

  return {
    id: raw.id,
    propertyId: raw.propertyId,
    target: "visible",
    mode: "threshold",
    cases: toRaw(raw.cases).map((item) => ({
      when: { min: item.when.min, max: item.when.max },
      value: item.value,
    })),
  };
}

export function cloneNodeInstance(node: NodeInstance): NodeInstance {
  const raw = toRaw(node);
  const visual = toRaw(raw.visual);
  const business = toRaw(raw.businessData);
  const geometry = raw.geometryData ? toRaw(raw.geometryData) : undefined;
  const runtimeStyle = raw.runtimeStyle ? toRaw(raw.runtimeStyle) : undefined;

  return {
    id: raw.id,
    type: raw.type,
    name: raw.name,
    visual: {
      x: visual.x,
      y: visual.y,
      width: visual.width,
      height: visual.height,
      rotation: visual.rotation,
      zIndex: visual.zIndex,
      scaleX: visual.scaleX,
      scaleY: visual.scaleY,
      opacity: visual.opacity,
      visible: visual.visible,
      fill: visual.fill,
      stroke: visual.stroke,
      strokeWidth: visual.strokeWidth,
    },
    geometryData:
      geometry && geometry.kind === "pipe_path"
        ? {
            kind: "pipe_path",
            points: toRaw(geometry.points).map((point) => ({ x: point.x, y: point.y })),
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
      runtimeStyle && Array.isArray(runtimeStyle.visualRules)
        ? { visualRules: runtimeStyle.visualRules.map((rule) => cloneRuntimeVisualRule(rule)) }
        : undefined,
    businessData: {
      deviceInfo: cloneDeviceInfo(business.deviceInfo),
      dataBindings: toRaw(business.dataBindings).map((binding) => cloneDataBindingItem(binding)),
    },
  };
}
