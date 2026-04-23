import type { NodeInstance } from "../types/schema";
import { isTextNodeType } from "../utils/nodeTypes";
import { MIN_NODE_SIZE } from "../utils/render";

import { captureHistoryCheckpoint } from "./history";
import type { HeadlessState } from "./state";

const MAX_STROKE_WIDTH = 16;

function clampFloat(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function setSelectedNodesVisible(state: HeadlessState, visible: boolean): void {
  if (state.selectedNodeIds.length < 2) return;

  const selectedIds = new Set(state.selectedNodeIds);
  const patches = state.nodes
    .filter((node) => selectedIds.has(node.id) && node.visual.visible !== visible)
    .map((node) => ({
      id: node.id,
      patch: { visible },
    }));

  if (patches.length === 0) return;
  patchNodesVisual(state, patches);
}

export function nudgeSelectedNodes(state: HeadlessState, params: { dx: number; dy: number }): void {
  const { dx, dy } = params;
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
  if (dx === 0 && dy === 0) return;
  if (state.selectedNodeIds.length === 0) return;

  const selectedIds = new Set(state.selectedNodeIds);
  const patches = state.nodes
    .filter((node) => selectedIds.has(node.id))
    .map((node) => ({
      id: node.id,
      patch: {
        x: node.visual.x + dx,
        y: node.visual.y + dy,
      },
    }));

  if (patches.length === 0) return;
  patchNodesVisual(state, patches);
}

export function patchNodesVisual(
  state: HeadlessState,
  patches: Array<{ id: string; patch: Partial<NodeInstance["visual"]> }>,
): void {
  if (patches.length === 0) return;

  const merged = new Map<string, Partial<NodeInstance["visual"]>>();
  for (const item of patches) {
    const existing = merged.get(item.id);
    merged.set(item.id, existing ? { ...existing, ...item.patch } : item.patch);
  }

  if (merged.size === 0) return;

  let changed = false;
  const nextNodes = state.nodes.map((node) => {
    const patch = merged.get(node.id);
    if (!patch) return node;

    const isPipe = node.type === "pipe_path" || node.geometryData?.kind === "pipe_path";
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

    if (!isPipe && typeof patch.width === "number" && Number.isFinite(patch.width)) {
      const nextWidth = Math.max(MIN_NODE_SIZE, patch.width);
      if (nextWidth !== nextVisual.width) {
        nextVisual.width = nextWidth;
        visualChanged = true;
      }
    }

    if (!isPipe && typeof patch.height === "number" && Number.isFinite(patch.height)) {
      const nextHeight = Math.max(MIN_NODE_SIZE, patch.height);
      if (nextHeight !== nextVisual.height) {
        nextVisual.height = nextHeight;
        visualChanged = true;
      }
    }

    if (
      !isPipe &&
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

    if (typeof patch.visible === "boolean" && patch.visible !== nextVisual.visible) {
      nextVisual.visible = patch.visible;
      visualChanged = true;
    }

    if (typeof patch.fill === "string" && patch.fill.length > 0 && patch.fill !== nextVisual.fill) {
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

    if (!isPipe && typeof patch.scaleX === "number" && nextVisual.scaleX !== 1) {
      nextVisual.scaleX = 1;
      visualChanged = true;
    }

    if (!isPipe && typeof patch.scaleY === "number" && nextVisual.scaleY !== 1) {
      nextVisual.scaleY = 1;
      visualChanged = true;
    }

    if (!visualChanged) return node;

    changed = true;
    return {
      ...node,
      visual: nextVisual,
    };
  });

  if (!changed) return;

  captureHistoryCheckpoint(state, { mergeKey: "nodesVisual" });
  state.nodes = nextNodes;
}

export function patchNodeText(state: HeadlessState, params: { id: string; text: string }): void {
  const index = state.nodes.findIndex((node) => node.id === params.id);
  if (index < 0) return;

  const node = state.nodes[index];
  if (!node || !isTextNodeType(node.type)) return;

  if (params.text === node.name) return;

  captureHistoryCheckpoint(state, { mergeKey: null });
  const nextNode: NodeInstance = { ...node, name: params.text };
  state.nodes.splice(index, 1, nextNode);
}
