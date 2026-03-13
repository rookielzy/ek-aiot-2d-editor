import type { PipePoint } from "../../types/schema";

export type SegmentKind = "h" | "v";

export function getSegmentKind(a: PipePoint, b: PipePoint): SegmentKind | null {
  if (a.x === b.x && a.y !== b.y) return "v";
  if (a.y === b.y && a.x !== b.x) return "h";
  return null;
}

export function isOrthogonalCorner(points: PipePoint[], index: number): boolean {
  if (index <= 0) return false;
  if (index >= points.length - 1) return false;

  const prev = points[index - 1];
  const cur = points[index];
  const next = points[index + 1];
  if (!prev || !cur || !next) return false;

  const prevSeg = getSegmentKind(prev, cur);
  const nextSeg = getSegmentKind(cur, next);
  return prevSeg !== null && nextSeg !== null && prevSeg !== nextSeg;
}

export function applyCornerDrag(params: {
  points: PipePoint[];
  index: number;
  dx: number;
  dy: number;
  prevSeg: SegmentKind;
  nextSeg: SegmentKind;
}): PipePoint[] {
  const next: PipePoint[] = params.points.map((point) => ({ x: point.x, y: point.y }));

  const target = next[params.index];
  if (!target) return next;

  const dx = Number.isFinite(params.dx) ? params.dx : 0;
  const dy = Number.isFinite(params.dy) ? params.dy : 0;

  target.x += dx;
  target.y += dy;

  const prev = next[params.index - 1];
  if (prev) {
    if (params.prevSeg === "h") prev.y = target.y;
    else prev.x = target.x;
  }

  const after = next[params.index + 1];
  if (after) {
    if (params.nextSeg === "h") after.y = target.y;
    else after.x = target.x;
  }

  return next;
}
