import type { CanvasSizeMode as CanvasSizeModeType } from "../../../types/schema";
import type { EditorStore } from "../../editor.store";

import { clampFloat, clampInt } from "../clamp";

export function setCanvasSizeMode(this: EditorStore, mode: CanvasSizeModeType): void {
  if (mode === this.canvas.sizeMode) return;
  this.captureHistoryCheckpoint({ mergeKey: "canvas" });
  this.canvas = { ...this.canvas, sizeMode: mode };
}

export function setCanvasFixedSize(this: EditorStore, width: number, height: number): void {
  if (!Number.isFinite(width) || !Number.isFinite(height)) return;
  const nextWidth = clampInt(width, 1, 16384);
  const nextHeight = clampInt(height, 1, 16384);
  if (nextWidth === this.canvas.fixedSize.width && nextHeight === this.canvas.fixedSize.height)
    return;
  this.captureHistoryCheckpoint({ mergeKey: "canvas" });
  this.canvas = { ...this.canvas, fixedSize: { width: nextWidth, height: nextHeight } };
}

export function setCanvasBackgroundColor(this: EditorStore, color: string): void {
  if (color === this.canvas.backgroundColor) return;
  this.captureHistoryCheckpoint({ mergeKey: "canvas" });
  this.canvas = { ...this.canvas, backgroundColor: color };
}

export function setGridEnabled(this: EditorStore, enabled: boolean): void {
  if (enabled === this.canvas.grid.enabled) return;
  this.captureHistoryCheckpoint({ mergeKey: "canvas" });
  this.canvas = { ...this.canvas, grid: { ...this.canvas.grid, enabled } };
}

export function setGridSize(this: EditorStore, size: number): void {
  if (!Number.isFinite(size)) return;
  const nextSize = clampInt(size, 4, 512);
  if (nextSize === this.canvas.grid.size) return;
  this.captureHistoryCheckpoint({ mergeKey: "canvas" });
  this.canvas = { ...this.canvas, grid: { ...this.canvas.grid, size: nextSize } };
}

export function setGridColor(this: EditorStore, color: string): void {
  if (color === this.canvas.grid.color) return;
  this.captureHistoryCheckpoint({ mergeKey: "canvas" });
  this.canvas = { ...this.canvas, grid: { ...this.canvas.grid, color } };
}

export function setGridOpacity(this: EditorStore, opacity: number): void {
  if (!Number.isFinite(opacity)) return;
  const nextOpacity = clampFloat(opacity, 0, 1);
  if (nextOpacity === this.canvas.grid.opacity) return;
  this.captureHistoryCheckpoint({ mergeKey: "canvas" });
  this.canvas = { ...this.canvas, grid: { ...this.canvas.grid, opacity: nextOpacity } };
}

export function setGridStrokeWidth(this: EditorStore, strokeWidth: number): void {
  if (!Number.isFinite(strokeWidth)) return;
  const nextStrokeWidth = clampInt(strokeWidth, 1, 8);
  if (nextStrokeWidth === this.canvas.grid.strokeWidth) return;
  this.captureHistoryCheckpoint({ mergeKey: "canvas" });
  this.canvas = {
    ...this.canvas,
    grid: { ...this.canvas.grid, strokeWidth: nextStrokeWidth },
  };
}

export function setSnappingEnabled(this: EditorStore, enabled: boolean): void {
  if (enabled === this.snapping.enabled) return;
  this.snapping = { ...this.snapping, enabled };
}

export function setSnappingThresholdPx(this: EditorStore, thresholdPx: number): void {
  if (!Number.isFinite(thresholdPx)) return;
  const nextThresholdPx = clampInt(thresholdPx, 1, 32);
  if (nextThresholdPx === this.snapping.thresholdPx) return;
  this.snapping = { ...this.snapping, thresholdPx: nextThresholdPx };
}
