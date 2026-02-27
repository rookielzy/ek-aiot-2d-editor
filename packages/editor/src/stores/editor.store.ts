import { defineStore } from "pinia";

import { materials } from "../materials";
import {
  CanvasSizeMode,
  EditorSchemaVersion,
  type CanvasConfig,
  type CanvasSizeMode as CanvasSizeModeType,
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

function clampInt(value: number, min: number, max: number): number {
  return Math.min(Math.max(Math.trunc(value), min), max);
}

function clampFloat(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function createDemoNode(params: { index: number }): NodeInstance {
  const id = crypto.randomUUID();
  const type = params.index % 2 === 0 ? "rect" : "circle";
  const size = type === "circle" ? 120 : 160;
  const x = 120 + params.index * 24;
  const y = 120 + params.index * 24;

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
      this.nodes = structuredClone(doc.nodes);
      this.selectedNodeIds = [];
    },
  },
});
