import type { PipePoint } from "../../../types/schema";

import type { SnapReferenceRect, SnapResult } from "../snapping";
import { applyCornerDrag, type SegmentKind } from "../pipeVertexEdit";

import type { PipeSnapHandle } from "./pipeSnap";
import type { PipeVertexDragState } from "./helpers";

const EMPTY_SNAP: SnapResult = { dx: 0, dy: 0, matchX: null, matchY: null };

function applySnapToCorner(input: {
  pipeSnap: PipeSnapHandle;
  pointsWorld: PipePoint[];
  pointIndex: number;
  prevSeg: SegmentKind;
  nextSeg: SegmentKind;
  referenceRects: SnapReferenceRect[];
}): { pointsWorld: PipePoint[]; snap: SnapResult } {
  const target = input.pointsWorld[input.pointIndex];
  if (!target) return { pointsWorld: input.pointsWorld, snap: EMPTY_SNAP };

  const resolved = input.pipeSnap.resolvePointSnap({
    point: target,
    referenceRects: input.referenceRects,
  });
  const snap = resolved.snap;
  if (!snap.matchX && !snap.matchY) return { pointsWorld: input.pointsWorld, snap: EMPTY_SNAP };

  target.x = resolved.point.x;
  target.y = resolved.point.y;

  const prev = input.pointsWorld[input.pointIndex - 1];
  if (prev) {
    if (input.prevSeg === "h") prev.y = target.y;
    else prev.x = target.x;
  }

  const next = input.pointsWorld[input.pointIndex + 1];
  if (next) {
    if (input.nextSeg === "h") next.y = target.y;
    else next.x = target.x;
  }

  return { pointsWorld: input.pointsWorld, snap };
}

function applyPolylinePointDrag(input: {
  pipeSnap: PipeSnapHandle;
  startPointsWorld: PipePoint[];
  pointIndex: number;
  dx: number;
  dy: number;
  referenceRects: SnapReferenceRect[];
}): { pointsWorld: PipePoint[]; snap: SnapResult } {
  const next: PipePoint[] = input.startPointsWorld.map((point) => ({ x: point.x, y: point.y }));

  const target = next[input.pointIndex];
  if (!target) return { pointsWorld: next, snap: EMPTY_SNAP };

  const raw: PipePoint = { x: target.x + input.dx, y: target.y + input.dy };
  const resolved = input.pipeSnap.resolvePointSnap({
    point: raw,
    referenceRects: input.referenceRects,
  });
  target.x = resolved.point.x;
  target.y = resolved.point.y;
  return { pointsWorld: next, snap: resolved.snap };
}

export function computePipeEditDragPreview(input: {
  drag: PipeVertexDragState;
  dx: number;
  dy: number;
  shiftKey: boolean;
  pipeSnap: PipeSnapHandle;
}): { pointsWorld: PipePoint[]; snap: SnapResult } {
  const drag = input.drag;

  if (drag.kind === "polyline-point") {
    return applyPolylinePointDrag({
      pipeSnap: input.pipeSnap,
      startPointsWorld: drag.startPointsWorld,
      pointIndex: drag.pointIndex,
      dx: input.dx,
      dy: input.dy,
      referenceRects: drag.referenceRects,
    });
  }

  if (input.shiftKey) {
    return applyPolylinePointDrag({
      pipeSnap: input.pipeSnap,
      startPointsWorld: drag.startPointsWorld,
      pointIndex: drag.pointIndex,
      dx: input.dx,
      dy: input.dy,
      referenceRects: drag.referenceRects,
    });
  }

  const nextPointsWorld = applyCornerDrag({
    points: drag.startPointsWorld,
    index: drag.pointIndex,
    dx: input.dx,
    dy: input.dy,
    prevSeg: drag.prevSeg,
    nextSeg: drag.nextSeg,
  });

  return applySnapToCorner({
    pipeSnap: input.pipeSnap,
    pointsWorld: nextPointsWorld,
    pointIndex: drag.pointIndex,
    prevSeg: drag.prevSeg,
    nextSeg: drag.nextSeg,
    referenceRects: drag.referenceRects,
  });
}
