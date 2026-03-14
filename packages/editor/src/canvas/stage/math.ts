import { CanvasSizeMode, type CanvasConfig } from "../../types/schema";

import type { Rect, StageSize } from "./types";

export function clampInt(value: number, min: number): number {
  return Math.max(min, Math.trunc(value));
}

export function getWorldSize(canvas: CanvasConfig, viewport: StageSize): StageSize {
  if (canvas.sizeMode === CanvasSizeMode.FIT) return viewport;

  return {
    width: clampInt(canvas.fixedSize.width, 1),
    height: clampInt(canvas.fixedSize.height, 1),
  };
}

export function clampWorldPosition(params: {
  viewport: StageSize;
  world: StageSize;
  scale: number;
  position: { x: number; y: number };
}): { x: number; y: number } {
  const scaledWorldWidth = params.world.width * params.scale;
  const scaledWorldHeight = params.world.height * params.scale;

  const x =
    scaledWorldWidth <= params.viewport.width
      ? (params.viewport.width - scaledWorldWidth) / 2
      : Math.min(0, Math.max(params.position.x, params.viewport.width - scaledWorldWidth));

  const y =
    scaledWorldHeight <= params.viewport.height
      ? (params.viewport.height - scaledWorldHeight) / 2
      : Math.min(0, Math.max(params.position.y, params.viewport.height - scaledWorldHeight));

  return { x, y };
}

export function normalizeRect(a: { x: number; y: number }, b: { x: number; y: number }): Rect {
  const x1 = Math.min(a.x, b.x);
  const y1 = Math.min(a.y, b.y);
  const x2 = Math.max(a.x, b.x);
  const y2 = Math.max(a.y, b.y);
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return (
    a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y
  );
}

export function buildRegularPolygonPoints(width: number, height: number, sides: number): number[] {
  const safeSides = Math.max(3, Math.trunc(sides));
  const radius = Math.min(width, height) / 2;
  const centerX = width / 2;
  const centerY = height / 2;
  const points: number[] = [];

  for (let index = 0; index < safeSides; index += 1) {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / safeSides;
    points.push(centerX + radius * Math.cos(angle));
    points.push(centerY + radius * Math.sin(angle));
  }

  return points;
}

export function resolvePipeArrowSize(strokeWidth: number): {
  pointerLength: number;
  pointerWidth: number;
} {
  const w = Number.isFinite(strokeWidth) ? strokeWidth : 0;
  if (w <= 0) return { pointerLength: 0, pointerWidth: 0 };

  const pointerWidth = Math.max(8, Math.min(64, w * 2.5));
  const pointerLength = Math.max(10, Math.min(80, w * 3));
  return { pointerLength, pointerWidth };
}
