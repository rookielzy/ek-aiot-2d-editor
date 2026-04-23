import type { PipePoint } from "../types/schema";
import { MIN_NODE_SIZE } from "../utils/render";

export type SegmentKind = "h" | "v";

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function distancePointToSegmentSq(params: {
  pointer: PipePoint;
  a: PipePoint;
  b: PipePoint;
  kind: SegmentKind;
}): number {
  const { pointer, a, b, kind } = params;
  if (kind === "h") {
    const minX = Math.min(a.x, b.x);
    const maxX = Math.max(a.x, b.x);
    const cx = clampNumber(pointer.x, minX, maxX);
    const dx = pointer.x - cx;
    const dy = pointer.y - a.y;
    return dx * dx + dy * dy;
  }

  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  const cy = clampNumber(pointer.y, minY, maxY);
  const dx = pointer.x - a.x;
  const dy = pointer.y - cy;
  return dx * dx + dy * dy;
}

export function getSegmentKind(a: PipePoint, b: PipePoint): SegmentKind | null {
  if (a.x === b.x && a.y !== b.y) return "v";
  if (a.y === b.y && a.x !== b.x) return "h";
  return null;
}

export function getNearestOrthogonalSegment(params: {
  points: PipePoint[];
  pointer: PipePoint;
  thresholdWorld: number;
}): { index: number; kind: SegmentKind } | null {
  const thresholdWorld = Number.isFinite(params.thresholdWorld) ? params.thresholdWorld : 0;
  if (thresholdWorld <= 0) return null;

  const pointer = params.pointer;
  if (!Number.isFinite(pointer.x) || !Number.isFinite(pointer.y)) return null;

  const points = params.points;
  if (points.length < 2) return null;

  const thresholdSq = thresholdWorld * thresholdWorld;

  let bestIndex = -1;
  let bestKind: SegmentKind | null = null;
  let bestDistanceSq = thresholdSq;

  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    if (!a || !b) continue;

    const kind = getSegmentKind(a, b);
    if (!kind) continue;

    const distanceSq = distancePointToSegmentSq({ pointer, a, b, kind });
    if (distanceSq > bestDistanceSq) continue;

    bestIndex = i;
    bestKind = kind;
    bestDistanceSq = distanceSq;
  }

  if (bestIndex < 0 || !bestKind) return null;
  return { index: bestIndex, kind: bestKind };
}

export function getNearestPolylineSegment(params: {
  points: PipePoint[];
  pointer: PipePoint;
  thresholdWorld: number;
}): { index: number; projected: PipePoint } | null {
  const thresholdWorld = Number.isFinite(params.thresholdWorld) ? params.thresholdWorld : 0;
  if (thresholdWorld <= 0) return null;

  const pointer = params.pointer;
  if (!Number.isFinite(pointer.x) || !Number.isFinite(pointer.y)) return null;

  const points = params.points;
  if (points.length < 2) return null;

  const thresholdSq = thresholdWorld * thresholdWorld;

  let bestIndex = -1;
  let bestDistanceSq = thresholdSq;
  let bestProjected: PipePoint | null = null;

  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    if (!a || !b) continue;
    if (
      !Number.isFinite(a.x) ||
      !Number.isFinite(a.y) ||
      !Number.isFinite(b.x) ||
      !Number.isFinite(b.y)
    ) {
      continue;
    }

    const abX = b.x - a.x;
    const abY = b.y - a.y;
    const lenSq = abX * abX + abY * abY;
    if (lenSq === 0) continue;

    const apX = pointer.x - a.x;
    const apY = pointer.y - a.y;
    const t = clampNumber((apX * abX + apY * abY) / lenSq, 0, 1);

    const projectedX = a.x + abX * t;
    const projectedY = a.y + abY * t;

    const dx = pointer.x - projectedX;
    const dy = pointer.y - projectedY;
    const distanceSq = dx * dx + dy * dy;
    if (distanceSq > bestDistanceSq) continue;

    bestIndex = i;
    bestDistanceSq = distanceSq;
    bestProjected = { x: projectedX, y: projectedY };
  }

  if (bestIndex < 0 || !bestProjected) return null;
  return { index: bestIndex, projected: bestProjected };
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

export function isOrthogonalPolyline(points: PipePoint[]): boolean {
  if (points.length < 2) return false;

  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    if (!a || !b) return false;
    if (!getSegmentKind(a, b)) return false;
  }

  return true;
}

export function insertDoglegAtSegment(params: {
  points: PipePoint[];
  segmentIndex: number;
  deltaPerp: number;
}): PipePoint[] | null {
  const segmentIndex = params.segmentIndex;
  if (!Number.isFinite(segmentIndex)) return null;
  const i = Math.trunc(segmentIndex);
  if (i < 0 || i >= params.points.length - 1) return null;

  const deltaPerp = Number.isFinite(params.deltaPerp) ? params.deltaPerp : 0;
  if (deltaPerp === 0) return null;

  const points = params.points;
  const a = points[i];
  const b = points[i + 1];
  if (!a || !b) return null;

  const kind = getSegmentKind(a, b);
  if (!kind) return null;

  const insertedA: PipePoint =
    kind === "h" ? { x: a.x, y: a.y + deltaPerp } : { x: a.x + deltaPerp, y: a.y };
  const insertedB: PipePoint =
    kind === "h" ? { x: b.x, y: b.y + deltaPerp } : { x: b.x + deltaPerp, y: b.y };

  const next: PipePoint[] = [];
  for (let index = 0; index <= i; index += 1) {
    const point = points[index];
    if (!point) continue;
    next.push({ x: point.x, y: point.y });
  }
  next.push(insertedA, insertedB);
  for (let index = i + 1; index < points.length; index += 1) {
    const point = points[index];
    if (!point) continue;
    next.push({ x: point.x, y: point.y });
  }

  return next.length >= 2 ? next : null;
}

export function canRemoveDoglegAtSegment(params: {
  points: PipePoint[];
  segmentIndex: number;
}): boolean {
  const segmentIndex = params.segmentIndex;
  if (!Number.isFinite(segmentIndex)) return false;
  const i = Math.trunc(segmentIndex);
  if (i <= 0) return false;
  if (i + 2 >= params.points.length) return false;

  const before = params.points[i - 1];
  const after = params.points[i + 2];
  if (!before || !after) return false;

  return before.x === after.x || before.y === after.y;
}

export function removeDoglegAtSegment(params: {
  points: PipePoint[];
  segmentIndex: number;
}): PipePoint[] | null {
  const segmentIndex = params.segmentIndex;
  if (!Number.isFinite(segmentIndex)) return null;
  const i = Math.trunc(segmentIndex);
  if (!canRemoveDoglegAtSegment({ points: params.points, segmentIndex: i })) return null;

  const next: PipePoint[] = [];
  for (let index = 0; index < params.points.length; index += 1) {
    if (index === i || index === i + 1) continue;
    const point = params.points[index];
    if (!point) continue;
    next.push({ x: point.x, y: point.y });
  }

  return next.length >= 2 ? next : null;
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

export function normalizePipeWorldPoints(pointsWorld: PipePoint[]): {
  visual: { x: number; y: number; width: number; height: number };
  localPoints: PipePoint[];
} | null {
  const cleaned: PipePoint[] = [];

  for (const point of pointsWorld) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;

    const prev = cleaned.length > 0 ? cleaned[cleaned.length - 1] : undefined;
    if (prev && prev.x === point.x && prev.y === point.y) continue;
    cleaned.push({ x: point.x, y: point.y });
  }

  if (cleaned.length < 2) return null;

  const first = cleaned[0];
  if (!first) return null;

  let minX = first.x;
  let maxX = first.x;
  let minY = first.y;
  let maxY = first.y;

  for (const point of cleaned.slice(1)) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }

  const rawWidth = maxX - minX;
  const rawHeight = maxY - minY;

  const width = Math.max(rawWidth, MIN_NODE_SIZE);
  const height = Math.max(rawHeight, MIN_NODE_SIZE);

  const padX = (width - rawWidth) / 2;
  const padY = (height - rawHeight) / 2;

  const x = minX - padX;
  const y = minY - padY;

  return {
    visual: { x, y, width, height },
    localPoints: cleaned.map((point) => ({ x: point.x - x, y: point.y - y })),
  };
}
