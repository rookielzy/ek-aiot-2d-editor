import type { NodeInstance } from "../../../types/schema";
import type { EditorStore } from "../../editor.store";

import { fallbackRenderTypeForNodeType, MIN_NODE_SIZE, shouldKeepRatioForRenderType } from "../../../utils/render";

import { clampFloat } from "../clamp";
import { MAX_STROKE_WIDTH } from "../constants";
import {
  buildAlignPatches,
  buildDistributePatches,
  buildMatchSizePatches,
  type AlignKind,
  type DistributeKind,
  type MatchSizeKind,
} from "../geometryOps";

export function alignSelectedNodes(this: EditorStore, params: { kind: AlignKind }): void {
  if (this.selectedNodeIds.length < 2) return;

  const selectedIds = new Set(this.selectedNodeIds);
  const selectedNodes = this.nodes.filter((node) => selectedIds.has(node.id));
  if (selectedNodes.length < 2) return;

  const patches = buildAlignPatches({ nodes: selectedNodes, kind: params.kind });
  if (patches.length === 0) return;

  this.patchNodesVisual(patches);
}

export function distributeSelectedNodes(this: EditorStore, params: { kind: DistributeKind }): void {
  if (this.selectedNodeIds.length < 3) return;

  const selectedIds = new Set(this.selectedNodeIds);
  const selectedItems = this.nodes
    .map((node, sortIndex) => ({ node, sortIndex }))
    .filter((item) => selectedIds.has(item.node.id));
  if (selectedItems.length < 3) return;

  const patches = buildDistributePatches({
    items: selectedItems,
    kind: params.kind,
  });
  if (patches.length === 0) return;

  this.patchNodesVisual(patches);
}

export function matchSelectedSizes(this: EditorStore, params: { kind: MatchSizeKind }): void {
  if (this.selectedNodeIds.length < 2) return;

  const selectedIds = new Set(this.selectedNodeIds);
  const selectedItems = this.nodes
    .filter((node) => selectedIds.has(node.id))
    .map((node) => {
      const material = this.materials.find((item) => item.type === node.type);
      const renderType = material
        ? material.defaultVisual.renderType
        : fallbackRenderTypeForNodeType(node.type);

      return {
        node,
        keepRatio: shouldKeepRatioForRenderType(renderType),
      };
    });
  if (selectedItems.length < 2) return;

  const patches = buildMatchSizePatches({
    items: selectedItems,
    kind: params.kind,
  });
  if (patches.length === 0) return;

  this.patchNodesVisual(patches);
}

export function setSelectedNodesVisible(this: EditorStore, visible: boolean): void {
  if (this.selectedNodeIds.length < 2) return;

  const selectedIds = new Set(this.selectedNodeIds);
  const patches = this.nodes
    .filter((node) => selectedIds.has(node.id) && node.visual.visible !== visible)
    .map((node) => ({
      id: node.id,
      patch: { visible },
    }));

  if (patches.length === 0) return;
  this.patchNodesVisual(patches);
}

export function nudgeSelectedNodes(this: EditorStore, params: { dx: number; dy: number }): void {
  const { dx, dy } = params;
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
  if (dx === 0 && dy === 0) return;
  if (this.selectedNodeIds.length === 0) return;

  const selectedIds = new Set(this.selectedNodeIds);
  const patches = this.nodes
    .filter((node) => selectedIds.has(node.id))
    .map((node) => ({
      id: node.id,
      patch: {
        x: node.visual.x + dx,
        y: node.visual.y + dy,
      },
    }));

  if (patches.length === 0) return;
  this.patchNodesVisual(patches);
}

export function patchNodesVisual(
  this: EditorStore,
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
  const nextNodes = this.nodes.map((node) => {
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
    return { ...node, visual: nextVisual };
  });

  if (!changed) return;
  this.captureHistoryCheckpoint({ mergeKey: "nodesVisual" });
  this.nodes = nextNodes;
}
