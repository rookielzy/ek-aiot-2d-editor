import type { Rect } from "./types";

export interface SnapReferenceRect {
  id: string;
  rect: Rect;
}

export interface SnapAxisMatch {
  orientation: "vertical" | "horizontal";
  source: "node" | "grid";
  edge: number;
  guide: number;
  diff: number;
}

export interface SnapResult {
  dx: number;
  dy: number;
  matchX: SnapAxisMatch | null;
  matchY: SnapAxisMatch | null;
}

type SnapSource = "node" | "grid";
type AxisOrientation = "vertical" | "horizontal";

type AxisCandidate = SnapAxisMatch;

function isValidRect(rect: Rect): boolean {
  return (
    Number.isFinite(rect.x) &&
    Number.isFinite(rect.y) &&
    Number.isFinite(rect.width) &&
    Number.isFinite(rect.height) &&
    rect.width >= 0 &&
    rect.height >= 0
  );
}

function buildVerticalEdges(rect: Rect): number[] {
  return [rect.x, rect.x + rect.width / 2, rect.x + rect.width];
}

function buildHorizontalEdges(rect: Rect): number[] {
  return [rect.y, rect.y + rect.height / 2, rect.y + rect.height];
}

function buildGuidesForRect(rect: Rect, orientation: AxisOrientation): number[] {
  return orientation === "vertical" ? buildVerticalEdges(rect) : buildHorizontalEdges(rect);
}

function buildEdgesForDragRect(rect: Rect, orientation: AxisOrientation): number[] {
  return orientation === "vertical" ? buildVerticalEdges(rect) : buildHorizontalEdges(rect);
}

function getSourcePriority(source: SnapSource): number {
  return source === "node" ? 0 : 1;
}

function selectBetterCandidate(current: AxisCandidate | null, next: AxisCandidate): AxisCandidate {
  if (!current) return next;
  if (next.diff < current.diff) return next;
  if (next.diff > current.diff) return current;
  if (getSourcePriority(next.source) < getSourcePriority(current.source)) return next;
  return current;
}

function buildGridCandidate(params: {
  edge: number;
  gridSize: number;
  orientation: AxisOrientation;
}): AxisCandidate | null {
  if (!Number.isFinite(params.edge)) return null;
  if (!Number.isFinite(params.gridSize) || params.gridSize <= 0) return null;

  const guide = Math.round(params.edge / params.gridSize) * params.gridSize;
  if (!Number.isFinite(guide)) return null;

  return {
    orientation: params.orientation,
    edge: params.edge,
    guide,
    diff: Math.abs(guide - params.edge),
    source: "grid",
  };
}

function resolveAxisSnap(params: {
  dragRect: Rect;
  referenceRects: SnapReferenceRect[];
  gridSize: number | null;
  thresholdWorld: number;
  orientation: AxisOrientation;
}): AxisCandidate | null {
  if (!isValidRect(params.dragRect)) return null;
  if (!Number.isFinite(params.thresholdWorld) || params.thresholdWorld < 0) return null;

  const edges = buildEdgesForDragRect(params.dragRect, params.orientation);
  let best: AxisCandidate | null = null;

  for (const edge of edges) {
    if (!Number.isFinite(edge)) continue;

    for (const reference of params.referenceRects) {
      if (!isValidRect(reference.rect)) continue;

      const guides = buildGuidesForRect(reference.rect, params.orientation);
      for (const guide of guides) {
        if (!Number.isFinite(guide)) continue;
        const diff = Math.abs(guide - edge);
        if (diff > params.thresholdWorld) continue;
        best = selectBetterCandidate(best, {
          orientation: params.orientation,
          edge,
          guide,
          diff,
          source: "node",
        });
      }
    }

    if (params.gridSize !== null) {
      const gridCandidate = buildGridCandidate({
        edge,
        gridSize: params.gridSize,
        orientation: params.orientation,
      });
      if (gridCandidate && gridCandidate.diff <= params.thresholdWorld) {
        best = selectBetterCandidate(best, gridCandidate);
      }
    }
  }

  return best;
}

export function resolveSnapOffset(params: {
  dragRect: Rect;
  referenceRects: SnapReferenceRect[];
  gridSize: number | null;
  thresholdWorld: number;
}): SnapResult {
  if (!isValidRect(params.dragRect)) return { dx: 0, dy: 0, matchX: null, matchY: null };
  if (!Number.isFinite(params.thresholdWorld) || params.thresholdWorld < 0) {
    return { dx: 0, dy: 0, matchX: null, matchY: null };
  }

  const matchX = resolveAxisSnap({
    dragRect: params.dragRect,
    referenceRects: params.referenceRects,
    gridSize: params.gridSize,
    thresholdWorld: params.thresholdWorld,
    orientation: "vertical",
  });

  const matchY = resolveAxisSnap({
    dragRect: params.dragRect,
    referenceRects: params.referenceRects,
    gridSize: params.gridSize,
    thresholdWorld: params.thresholdWorld,
    orientation: "horizontal",
  });

  return {
    dx: matchX ? matchX.guide - matchX.edge : 0,
    dy: matchY ? matchY.guide - matchY.edge : 0,
    matchX,
    matchY,
  };
}
