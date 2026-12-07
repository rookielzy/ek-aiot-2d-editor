import { createUuid } from "@ek-aiot/uuid";
import { ZH_CN_MESSAGES } from "../../i18n/messages";
import {
  CanvasSizeMode,
  type CanvasConfig,
  type DataBindingItem,
  type MaterialItem,
  type NodeInstance,
} from "../../types/schema";
import type { SnappingConfig } from "../../types/interaction";
import { MULTI_LINE_TEXT_TYPE, SINGLE_LINE_TEXT_TYPE } from "../../utils/nodeTypes";
import { MIN_NODE_SIZE } from "../../utils/render";

import {
  DEFAULT_BINDING_FILL,
  DEFAULT_BINDING_FONT_FAMILY,
  DEFAULT_BINDING_FONT_SIZE,
} from "./constants";
import { getDefaultVisualStyleForType, normalizeDataBindingItem } from "./normalize";

function getDefaultTextContent(params: {
  materialType: string;
  fallback: string;
  textMultiFallback: string;
}): string {
  if (params.materialType === SINGLE_LINE_TEXT_TYPE) return params.fallback;
  if (params.materialType === MULTI_LINE_TEXT_TYPE) return params.textMultiFallback;
  return params.fallback;
}

export function createDefaultDataBindingItem(
  params: {
    propertyName?: string;
  } = {},
): DataBindingItem {
  return normalizeDataBindingItem({
    id: createUuid(),
    propertyId: "",
    propertyName: params.propertyName ?? ZH_CN_MESSAGES.defaults.newBindingName,
    relativeVisual: {
      x: 0,
      y: -20,
      fontSize: DEFAULT_BINDING_FONT_SIZE,
      fill: DEFAULT_BINDING_FILL,
      fontFamily: DEFAULT_BINDING_FONT_FAMILY,
      align: "left",
      visible: true,
    },
    format: {
      unit: "",
      precision: 1,
      prefix: undefined,
      suffix: undefined,
    },
  });
}

function createDemoDataBindings(params: { type: string }): DataBindingItem[] {
  const yOffset = params.type === "circle" ? -18 : -20;
  return [
    {
      id: createUuid(),
      propertyId: "temp_in",
      propertyName: "Temp In",
      relativeVisual: {
        x: -18,
        y: yOffset,
        fontSize: 13,
        fill: "#dc2626",
        fontFamily: "Arial",
        align: "left",
        visible: true,
      },
      format: {
        unit: "C",
        precision: 1,
        prefix: "In: ",
      },
    },
    {
      id: createUuid(),
      propertyId: "temp_out",
      propertyName: "Temp Out",
      relativeVisual: {
        x: 72,
        y: yOffset,
        fontSize: 13,
        fill: "#2563eb",
        fontFamily: "Arial",
        align: "left",
        visible: true,
      },
      format: {
        unit: "C",
        precision: 1,
        prefix: "Out: ",
      },
    },
  ];
}

export function createDemoNode(params: { index: number }): NodeInstance {
  const id = createUuid();
  const type = params.index % 2 === 0 ? "rect" : "circle";
  const size = type === "circle" ? 120 : 160;
  const x = 120 + params.index * 24;
  const y = 120 + params.index * 24;
  const demoIndex = params.index + 1;
  const style = getDefaultVisualStyleForType(type);

  return {
    id,
    type,
    name: "Demo",
    visual: {
      x,
      y,
      width: size,
      height: type === "circle" ? size : 96,
      rotation: 0,
      zIndex: params.index,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: style.fill,
      stroke: style.stroke,
      strokeWidth: style.strokeWidth,
    },
    businessData: {
      deviceInfo: {
        isBound: true,
        deviceId: `DEMO_${demoIndex}`,
        deviceName: `Demo ${demoIndex}`,
      },
      dataBindings: createDemoDataBindings({ type }),
    },
  };
}

export function createNodeFromMaterial(params: {
  material: MaterialItem;
  dropWorld: { x: number; y: number };
  zIndex: number;
  textMultiFallback?: string;
}): NodeInstance {
  const width = Number.isFinite(params.material.defaultVisual.width)
    ? Math.max(MIN_NODE_SIZE, params.material.defaultVisual.width)
    : MIN_NODE_SIZE;
  const height = Number.isFinite(params.material.defaultVisual.height)
    ? Math.max(MIN_NODE_SIZE, params.material.defaultVisual.height)
    : MIN_NODE_SIZE;
  const style = getDefaultVisualStyleForType(params.material.type);
  const textMultiFallback = params.textMultiFallback ?? ZH_CN_MESSAGES.defaults.textMultiFallback;

  return {
    id: createUuid(),
    type: params.material.type,
    name: getDefaultTextContent({
      materialType: params.material.type,
      fallback: params.material.name,
      textMultiFallback,
    }),
    visual: {
      x: params.dropWorld.x - width / 2,
      y: params.dropWorld.y - height / 2,
      width,
      height,
      rotation: 0,
      zIndex: params.zIndex,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: style.fill,
      stroke: style.stroke,
      strokeWidth: style.strokeWidth,
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
  };
}

export function createDefaultCanvas(): CanvasConfig {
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

export function createDefaultSnappingConfig(): SnappingConfig {
  return {
    enabled: false,
    thresholdPx: 6,
  };
}

export function createDefaultHistory() {
  return { past: [], future: [], lastMergeKey: null, lastRecordedAt: 0 };
}

export function createDefaultClipboard() {
  return { nodes: [], pasteCount: 0 };
}
