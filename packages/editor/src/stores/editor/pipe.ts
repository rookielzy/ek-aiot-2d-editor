import type { PipePoint } from "../../types/schema";
import { MIN_NODE_SIZE } from "../../utils/render";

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
