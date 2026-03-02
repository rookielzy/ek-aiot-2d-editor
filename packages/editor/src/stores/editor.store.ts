import { defineStore } from "pinia";

import { materials } from "../materials";
import {
  CanvasSizeMode,
  EditorSchemaVersion,
  type CanvasConfig,
  type CanvasSizeMode as CanvasSizeModeType,
  type DataBindingItem,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
} from "../types/schema";

export interface EditorState {
  materials: MaterialItem[];
  canvas: CanvasConfig;
  nodes: NodeInstance[];
  selectedNodeIds: string[];
}

const MIN_NODE_SIZE = 8;
const MAX_STROKE_WIDTH = 16;
const DEFAULT_STROKE_COLOR = "#000000";
const DEFAULT_STROKE_WIDTH = 0;
const DEFAULT_UNKNOWN_FILL = "#000000";
const DEFAULT_RECT_FILL = "#0ea5e9";
const DEFAULT_CIRCLE_FILL = "#22c55e";
const DEFAULT_POLYGON_FILL = "#f59e0b";
const DEFAULT_TEXT_FILL = "#0f172a";

function clampInt(value: number, min: number, max: number): number {
  return Math.min(Math.max(Math.trunc(value), min), max);
}

function clampFloat(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function isTextNodeType(type: string): boolean {
  return type === "text_single" || type === "text_multi";
}

function getDefaultTextContent(materialType: string, fallback: string): string {
  if (materialType === "text_single") return fallback;
  if (materialType === "text_multi") return "多行文本\n双击编辑";
  return fallback;
}

function getDefaultVisualStyleForType(type: string): {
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
  if (isTextNodeType(type))
    return { fill: DEFAULT_TEXT_FILL, stroke: DEFAULT_STROKE_COLOR, strokeWidth: 0 };
  return { fill: DEFAULT_UNKNOWN_FILL, stroke: DEFAULT_STROKE_COLOR, strokeWidth: 0 };
}

function normalizeVisualStyleForNode(params: {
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

function normalizeDeviceInfo(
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

function normalizeBusinessData(
  businessData: NodeInstance["businessData"] | null | undefined,
): NodeInstance["businessData"] {
  const deviceInfo = normalizeDeviceInfo(businessData?.deviceInfo);
  const dataBindings = Array.isArray(businessData?.dataBindings) ? businessData.dataBindings : [];
  return { deviceInfo, dataBindings };
}

function createDemoDataBindings(params: { type: string }): DataBindingItem[] {
  const yOffset = params.type === "circle" ? -18 : -20;
  return [
    {
      id: crypto.randomUUID(),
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
      id: crypto.randomUUID(),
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

function createDemoNode(params: { index: number }): NodeInstance {
  const id = crypto.randomUUID();
  const type = params.index % 2 === 0 ? "rect" : "circle";
  const size = type === "circle" ? 120 : 160;
  const x = 120 + params.index * 24;
  const y = 120 + params.index * 24;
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
      deviceInfo: { isBound: false },
      dataBindings: createDemoDataBindings({ type }),
    },
  };
}

function createNodeFromMaterial(params: {
  material: MaterialItem;
  dropWorld: { x: number; y: number };
  zIndex: number;
}): NodeInstance {
  const width = Number.isFinite(params.material.defaultVisual.width)
    ? Math.max(MIN_NODE_SIZE, params.material.defaultVisual.width)
    : MIN_NODE_SIZE;
  const height = Number.isFinite(params.material.defaultVisual.height)
    ? Math.max(MIN_NODE_SIZE, params.material.defaultVisual.height)
    : MIN_NODE_SIZE;
  const style = getDefaultVisualStyleForType(params.material.type);

  return {
    id: crypto.randomUUID(),
    type: params.material.type,
    name: getDefaultTextContent(params.material.type, params.material.name),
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

function createDefaultCanvas(): CanvasConfig {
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

export const useEditorStore = defineStore("editor", {
  state: (): EditorState => ({
    materials,
    canvas: createDefaultCanvas(),
    nodes: [],
    selectedNodeIds: [],
  }),
  actions: {
    addNodeFromMaterial(params: {
      materialType: string;
      dropWorld: { x: number; y: number };
    }): string | null {
      if (!Number.isFinite(params.dropWorld.x) || !Number.isFinite(params.dropWorld.y)) return null;

      const material = this.materials.find((item) => item.type === params.materialType);
      if (!material) return null;

      const maxZIndex = this.nodes.reduce(
        (currentMax, node) => Math.max(currentMax, node.visual.zIndex),
        -1,
      );
      const node = createNodeFromMaterial({
        material,
        dropWorld: params.dropWorld,
        zIndex: maxZIndex + 1,
      });

      this.nodes.push(node);
      return node.id;
    },
    addDemoNode(): void {
      this.nodes.push(createDemoNode({ index: this.nodes.length }));
    },
    setSelectedNodeIds(ids: string[]): void {
      const existingIds = new Set<string>();
      for (const node of this.nodes) existingIds.add(node.id);

      const seen = new Set<string>();
      const next: string[] = [];
      for (const id of ids) {
        if (seen.has(id)) continue;
        if (!existingIds.has(id)) continue;
        seen.add(id);
        next.push(id);
      }

      this.selectedNodeIds = next;
    },
    clearSelection(): void {
      if (this.selectedNodeIds.length === 0) return;
      this.selectedNodeIds = [];
    },
    patchNodeText(params: { id: string; text: string }): void {
      const index = this.nodes.findIndex((node) => node.id === params.id);
      if (index < 0) return;

      const node = this.nodes[index];
      if (!node || !isTextNodeType(node.type)) return;

      const nextText = params.text;
      if (nextText === node.name) return;

      const nextNode: NodeInstance = { ...node, name: nextText };
      this.nodes.splice(index, 1, nextNode);
    },
    patchNodeDeviceInfo(params: { id: string; deviceId: string; deviceName: string }): void {
      const index = this.nodes.findIndex((node) => node.id === params.id);
      if (index < 0) return;

      const node = this.nodes[index];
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
      )
        return;

      const nextNode: NodeInstance = {
        ...node,
        businessData: { ...node.businessData, deviceInfo: nextDeviceInfo },
      };
      this.nodes.splice(index, 1, nextNode);
    },
    patchNodesVisual(patches: Array<{ id: string; patch: Partial<NodeInstance["visual"]> }>): void {
      if (patches.length === 0) return;

      const merged = new Map<string, Partial<NodeInstance["visual"]>>();
      for (const item of patches) {
        const existing = merged.get(item.id);
        merged.set(item.id, existing ? { ...existing, ...item.patch } : item.patch);
      }
      if (merged.size === 0) return;

      let changed = false;
      const nextNodes = this.nodes.map((node) => {
        const patch = merged.get(node.id);
        if (!patch) return node;

        const nextVisual = { ...node.visual };
        let visualChanged = false;

        if (typeof patch.x === "number" && Number.isFinite(patch.x) && patch.x !== nextVisual.x) {
          nextVisual.x = patch.x;
          visualChanged = true;
        }

        if (typeof patch.y === "number" && Number.isFinite(patch.y) && patch.y !== nextVisual.y) {
          nextVisual.y = patch.y;
          visualChanged = true;
        }

        if (typeof patch.width === "number" && Number.isFinite(patch.width)) {
          const nextWidth = Math.max(MIN_NODE_SIZE, patch.width);
          if (nextWidth !== nextVisual.width) {
            nextVisual.width = nextWidth;
            visualChanged = true;
          }
        }

        if (typeof patch.height === "number" && Number.isFinite(patch.height)) {
          const nextHeight = Math.max(MIN_NODE_SIZE, patch.height);
          if (nextHeight !== nextVisual.height) {
            nextVisual.height = nextHeight;
            visualChanged = true;
          }
        }

        if (
          typeof patch.rotation === "number" &&
          Number.isFinite(patch.rotation) &&
          patch.rotation !== nextVisual.rotation
        ) {
          nextVisual.rotation = patch.rotation;
          visualChanged = true;
        }

        if (typeof patch.opacity === "number" && Number.isFinite(patch.opacity)) {
          const nextOpacity = clampFloat(patch.opacity, 0, 1);
          if (nextOpacity !== nextVisual.opacity) {
            nextVisual.opacity = nextOpacity;
            visualChanged = true;
          }
        }

        if (
          typeof patch.fill === "string" &&
          patch.fill.length > 0 &&
          patch.fill !== nextVisual.fill
        ) {
          nextVisual.fill = patch.fill;
          visualChanged = true;
        }

        if (
          typeof patch.stroke === "string" &&
          patch.stroke.length > 0 &&
          patch.stroke !== nextVisual.stroke
        ) {
          nextVisual.stroke = patch.stroke;
          visualChanged = true;
        }

        if (typeof patch.strokeWidth === "number" && Number.isFinite(patch.strokeWidth)) {
          const nextStrokeWidth = clampFloat(patch.strokeWidth, 0, MAX_STROKE_WIDTH);
          if (nextStrokeWidth !== nextVisual.strokeWidth) {
            nextVisual.strokeWidth = nextStrokeWidth;
            visualChanged = true;
          }
        }

        if (typeof patch.scaleX === "number" && nextVisual.scaleX !== 1) {
          nextVisual.scaleX = 1;
          visualChanged = true;
        }

        if (typeof patch.scaleY === "number" && nextVisual.scaleY !== 1) {
          nextVisual.scaleY = 1;
          visualChanged = true;
        }

        if (!visualChanged) return node;
        changed = true;
        return { ...node, visual: nextVisual };
      });

      if (!changed) return;
      this.nodes = nextNodes;
    },
    setCanvasSizeMode(mode: CanvasSizeModeType): void {
      this.canvas = { ...this.canvas, sizeMode: mode };
    },
    setCanvasFixedSize(width: number, height: number): void {
      if (!Number.isFinite(width) || !Number.isFinite(height)) return;
      const nextWidth = clampInt(width, 1, 16384);
      const nextHeight = clampInt(height, 1, 16384);
      this.canvas = { ...this.canvas, fixedSize: { width: nextWidth, height: nextHeight } };
    },
    setCanvasBackgroundColor(color: string): void {
      this.canvas = { ...this.canvas, backgroundColor: color };
    },
    setGridEnabled(enabled: boolean): void {
      this.canvas = { ...this.canvas, grid: { ...this.canvas.grid, enabled } };
    },
    setGridSize(size: number): void {
      if (!Number.isFinite(size)) return;
      const nextSize = clampInt(size, 4, 512);
      this.canvas = { ...this.canvas, grid: { ...this.canvas.grid, size: nextSize } };
    },
    setGridColor(color: string): void {
      this.canvas = { ...this.canvas, grid: { ...this.canvas.grid, color } };
    },
    setGridOpacity(opacity: number): void {
      if (!Number.isFinite(opacity)) return;
      const nextOpacity = clampFloat(opacity, 0, 1);
      this.canvas = { ...this.canvas, grid: { ...this.canvas.grid, opacity: nextOpacity } };
    },
    setGridStrokeWidth(strokeWidth: number): void {
      if (!Number.isFinite(strokeWidth)) return;
      const nextStrokeWidth = clampInt(strokeWidth, 1, 8);
      this.canvas = { ...this.canvas, grid: { ...this.canvas.grid, strokeWidth: nextStrokeWidth } };
    },
    exportDocument(): EditorDocument {
      return structuredClone({
        schemaVersion: EditorSchemaVersion,
        canvas: this.canvas,
        nodes: this.nodes,
      });
    },
    applyDocument(doc: EditorDocument): void {
      this.canvas = structuredClone(doc.canvas);
      const rawNodes = structuredClone(doc.nodes);
      this.nodes = rawNodes.map((node) => {
        const style = normalizeVisualStyleForNode({ type: node.type, visual: node.visual });
        const businessData = normalizeBusinessData(node.businessData);
        return { ...node, visual: { ...node.visual, ...style }, businessData };
      });
      this.selectedNodeIds = [];
    },
  },
});
