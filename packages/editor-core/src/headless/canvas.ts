import type { SnappingConfig } from "../types/interaction";
import type { CanvasSizeMode } from "../types/schema";

import { captureHistoryCheckpoint } from "./history";
import type { HeadlessState } from "./state";

function clampFloat(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clampInt(value: number, min: number, max: number): number {
  const intValue = Math.trunc(value);
  return Math.max(min, Math.min(max, intValue));
}

export function setCanvasSizeMode(state: HeadlessState, mode: CanvasSizeMode): void {
  if (mode === state.canvas.sizeMode) return;
  captureHistoryCheckpoint(state, { mergeKey: "canvas" });
  state.canvas = { ...state.canvas, sizeMode: mode };
}

export function setCanvasFixedSize(state: HeadlessState, width: number, height: number): void {
  if (!Number.isFinite(width) || !Number.isFinite(height)) return;
  const nextWidth = clampInt(width, 1, 16384);
  const nextHeight = clampInt(height, 1, 16384);
  if (nextWidth === state.canvas.fixedSize.width && nextHeight === state.canvas.fixedSize.height)
    return;
  captureHistoryCheckpoint(state, { mergeKey: "canvas" });
  state.canvas = { ...state.canvas, fixedSize: { width: nextWidth, height: nextHeight } };
}

export function setCanvasBackgroundColor(state: HeadlessState, color: string): void {
  if (color === state.canvas.backgroundColor) return;
  captureHistoryCheckpoint(state, { mergeKey: "canvas" });
  state.canvas = { ...state.canvas, backgroundColor: color };
}

export function setGridEnabled(state: HeadlessState, enabled: boolean): void {
  if (enabled === state.canvas.grid.enabled) return;
  captureHistoryCheckpoint(state, { mergeKey: "canvas" });
  state.canvas = { ...state.canvas, grid: { ...state.canvas.grid, enabled } };
}

export function setGridSize(state: HeadlessState, size: number): void {
  if (!Number.isFinite(size)) return;
  const nextSize = clampInt(size, 4, 512);
  if (nextSize === state.canvas.grid.size) return;
  captureHistoryCheckpoint(state, { mergeKey: "canvas" });
  state.canvas = { ...state.canvas, grid: { ...state.canvas.grid, size: nextSize } };
}

export function setGridColor(state: HeadlessState, color: string): void {
  if (color === state.canvas.grid.color) return;
  captureHistoryCheckpoint(state, { mergeKey: "canvas" });
  state.canvas = { ...state.canvas, grid: { ...state.canvas.grid, color } };
}

export function setGridOpacity(state: HeadlessState, opacity: number): void {
  if (!Number.isFinite(opacity)) return;
  const nextOpacity = clampFloat(opacity, 0, 1);
  if (nextOpacity === state.canvas.grid.opacity) return;
  captureHistoryCheckpoint(state, { mergeKey: "canvas" });
  state.canvas = { ...state.canvas, grid: { ...state.canvas.grid, opacity: nextOpacity } };
}

export function setGridStrokeWidth(state: HeadlessState, strokeWidth: number): void {
  if (!Number.isFinite(strokeWidth)) return;
  const nextStrokeWidth = clampInt(strokeWidth, 1, 8);
  if (nextStrokeWidth === state.canvas.grid.strokeWidth) return;
  captureHistoryCheckpoint(state, { mergeKey: "canvas" });
  state.canvas = {
    ...state.canvas,
    grid: { ...state.canvas.grid, strokeWidth: nextStrokeWidth },
  };
}

export function setSnappingEnabled(state: { snapping: SnappingConfig }, enabled: boolean): void {
  if (enabled === state.snapping.enabled) return;
  state.snapping = { ...state.snapping, enabled };
}

export function setSnappingThresholdPx(
  state: { snapping: SnappingConfig },
  thresholdPx: number,
): void {
  if (!Number.isFinite(thresholdPx)) return;
  const nextThresholdPx = clampInt(thresholdPx, 1, 32);
  if (nextThresholdPx === state.snapping.thresholdPx) return;
  state.snapping = { ...state.snapping, thresholdPx: nextThresholdPx };
}
