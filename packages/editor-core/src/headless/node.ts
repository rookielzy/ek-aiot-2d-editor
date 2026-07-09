import type { DataBindingItem, MaterialItem, NodeInstance } from "../types/schema";
import { MULTI_LINE_TEXT_TYPE } from "../utils/nodeTypes";
import { MIN_NODE_SIZE } from "../utils/render";

import {
  normalizeDataBindingItem,
  normalizeDeviceInfo,
  normalizeVisualStyleForNode,
} from "./document";
import { captureHistoryCheckpoint } from "./history";
import type { HeadlessState } from "./state";

const DEFAULT_DATA_BINDING_NAME_FALLBACK = "New Binding";
const DEFAULT_TEXT_MULTI_FALLBACK = "Multiline Text";

function resolveDefaultTextContent(params: {
  materialType: string;
  materialName: string;
  textMultiFallback: string;
}): string {
  if (params.materialType === MULTI_LINE_TEXT_TYPE) return params.textMultiFallback;
  return params.materialName;
}

export function createDefaultDataBindingItem(
  params: { propertyName?: string; fallbackPropertyName?: string } = {},
): DataBindingItem {
  const resolvedPropertyName =
    typeof params.propertyName === "string"
      ? params.propertyName
      : typeof params.fallbackPropertyName === "string"
        ? params.fallbackPropertyName
        : DEFAULT_DATA_BINDING_NAME_FALLBACK;

  return normalizeDataBindingItem({
    id: crypto.randomUUID(),
    propertyId: "",
    propertyName: resolvedPropertyName,
    relativeVisual: {
      x: 0,
      y: -20,
      fontSize: 13,
      fill: "#0f172a",
      fontFamily: "Arial",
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

export function createNodeFromMaterial(params: {
  material: MaterialItem;
  dropWorld: { x: number; y: number };
  zIndex: number;
  textMultiFallback?: string;
  fallbackTextMultiFallback?: string;
}): NodeInstance {
  const width = Number.isFinite(params.material.defaultVisual.width)
    ? Math.max(MIN_NODE_SIZE, params.material.defaultVisual.width)
    : MIN_NODE_SIZE;
  const height = Number.isFinite(params.material.defaultVisual.height)
    ? Math.max(MIN_NODE_SIZE, params.material.defaultVisual.height)
    : MIN_NODE_SIZE;

  const resolvedTextMultiFallback =
    typeof params.textMultiFallback === "string"
      ? params.textMultiFallback
      : typeof params.fallbackTextMultiFallback === "string"
        ? params.fallbackTextMultiFallback
        : DEFAULT_TEXT_MULTI_FALLBACK;

  const baseVisual: NodeInstance["visual"] = {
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
    fill: "",
    stroke: "",
    strokeWidth: Number.NaN,
  };

  const style = normalizeVisualStyleForNode({ type: params.material.type, visual: baseVisual });

  return {
    id: crypto.randomUUID(),
    type: params.material.type,
    name: resolveDefaultTextContent({
      materialType: params.material.type,
      materialName: params.material.name,
      textMultiFallback: resolvedTextMultiFallback,
    }),
    visual: { ...baseVisual, ...style },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
  };
}

export function addNodeFromMaterial(
  state: HeadlessState,
  params: {
    materialType: string;
    dropWorld: { x: number; y: number };
    textMultiFallback?: string;
    fallbackTextMultiFallback?: string;
  },
): string | null {
  if (!Number.isFinite(params.dropWorld.x) || !Number.isFinite(params.dropWorld.y)) return null;

  const material = state.materials.find((item) => item.type === params.materialType);
  if (!material) return null;

  const maxZIndex = state.nodes.reduce(
    (currentMax, node) => Math.max(currentMax, node.visual.zIndex),
    -1,
  );

  const node = createNodeFromMaterial({
    material,
    dropWorld: params.dropWorld,
    zIndex: maxZIndex + 1,
    textMultiFallback: params.textMultiFallback,
    fallbackTextMultiFallback: params.fallbackTextMultiFallback,
  });

  captureHistoryCheckpoint(state, { mergeKey: null });
  state.nodes.push(node);
  return node.id;
}

export function patchNodeDeviceInfo(
  state: HeadlessState,
  params: { id: string; deviceId: string; deviceName: string },
): void {
  const index = state.nodes.findIndex((node) => node.id === params.id);
  if (index < 0) return;

  const node = state.nodes[index];
  if (!node) return;

  const nextDeviceInfo = normalizeDeviceInfo({
    isBound: true,
    deviceId: params.deviceId,
    deviceName: params.deviceName,
  });

  const prev = node.businessData.deviceInfo;
  if (
    prev.isBound === nextDeviceInfo.isBound &&
    prev.deviceId === nextDeviceInfo.deviceId &&
    prev.deviceName === nextDeviceInfo.deviceName
  ) {
    return;
  }

  captureHistoryCheckpoint(state, { mergeKey: null });
  const nextNode: NodeInstance = {
    ...node,
    businessData: { ...node.businessData, deviceInfo: nextDeviceInfo },
  };
  state.nodes.splice(index, 1, nextNode);
}

export function patchNodeName(state: HeadlessState, params: { id: string; name: string }): void {
  const index = state.nodes.findIndex((node) => node.id === params.id);
  if (index < 0) return;

  const node = state.nodes[index];
  if (!node) return;

  const nextName = params.name.trim();
  if (nextName === node.name) return;

  captureHistoryCheckpoint(state, { mergeKey: null });
  const nextNode: NodeInstance = { ...node, name: nextName };
  state.nodes.splice(index, 1, nextNode);
}
