import type { EditorTool, SnappingConfig } from "../../types/interaction";
import type { NodeInstance, PipePoint } from "../../types/schema";

import type { SegmentKind } from "../pipeVertexEdit";
import type { SnapReferenceRect } from "../snapping";
import type { NodeRenderRef, Rect } from "../types";

export interface DragStartPosition {
  x: number;
  y: number;
}

export interface DragSession {
  generation: number;
  startTool: EditorTool;
  startPointer: { x: number; y: number };
  targetIds: string[];
  startPositionsById: Map<string, DragStartPosition>;
  startRendersById: Map<string, NodeRenderRef>;
  startRectsById: Map<string, Rect>;
  combinedStartRect: Rect;
  referenceRects: SnapReferenceRect[];
}

export type PipeVertexDragState =
  | {
      kind: "orthogonal-corner";
      nodeId: string;
      pointIndex: number;
      startPointerWorld: PipePoint;
      pointerWorldLatest: PipePoint;
      startPointsWorld: PipePoint[];
      prevSeg: SegmentKind;
      nextSeg: SegmentKind;
      referenceRects: SnapReferenceRect[];
    }
  | {
      kind: "polyline-point";
      nodeId: string;
      pointIndex: number;
      startPointerWorld: PipePoint;
      pointerWorldLatest: PipePoint;
      startPointsWorld: PipePoint[];
      referenceRects: SnapReferenceRect[];
    };

export interface OrderedNodeItem {
  node: NodeInstance;
  index: number;
}

export function buildOrderedNodeItems(nodes: NodeInstance[]): OrderedNodeItem[] {
  const withIndex = nodes.map((node, index) => ({ node, index }));
  withIndex.sort((a, b) => {
    const diff = a.node.visual.zIndex - b.node.visual.zIndex;
    if (diff !== 0) return diff;
    return a.index - b.index;
  });
  return withIndex;
}

export function clampZoomScale(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function normalizeSnappingConfig(
  config: SnappingConfig,
  fallbackThresholdPx: number,
): SnappingConfig {
  const nextThresholdPx = Number.isFinite(config.thresholdPx)
    ? Math.min(Math.max(Math.trunc(config.thresholdPx), 1), 32)
    : fallbackThresholdPx;

  return {
    enabled: config.enabled === true,
    thresholdPx: nextThresholdPx,
  };
}

export function isValidRect(rect: Rect | null): rect is Rect {
  return (
    rect !== null &&
    Number.isFinite(rect.x) &&
    Number.isFinite(rect.y) &&
    Number.isFinite(rect.width) &&
    Number.isFinite(rect.height) &&
    rect.width >= 0 &&
    rect.height >= 0
  );
}

export function unionRects(rects: Rect[]): Rect | null {
  const first = rects[0];
  if (!first) return null;

  let minX = first.x;
  let minY = first.y;
  let maxX = first.x + first.width;
  let maxY = first.y + first.height;

  for (const rect of rects.slice(1)) {
    minX = Math.min(minX, rect.x);
    minY = Math.min(minY, rect.y);
    maxX = Math.max(maxX, rect.x + rect.width);
    maxY = Math.max(maxY, rect.y + rect.height);
  }

  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}
