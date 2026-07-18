import type { SnappingConfig } from "../types/interaction";
import type { CanvasSizeMode } from "../types/schema";
import { projectCanvasCommandIntent, resolveNextCanvasConfig } from "../commands/canvasCommands";
import type { CanvasCommandInput } from "../commands/canvasCommands";

import { captureHistoryCheckpoint } from "./history";
import type { HeadlessState } from "./state";

function clampInt(value: number, min: number, max: number): number {
  const intValue = Math.trunc(value);
  return Math.max(min, Math.min(max, intValue));
}

function applyLegacyCanvasInput(state: HeadlessState, input: CanvasCommandInput): void {
  const nextCanvas = resolveNextCanvasConfig(state.canvas, projectCanvasCommandIntent(input));
  if (!nextCanvas) return;
  captureHistoryCheckpoint(state, { mergeKey: "canvas" });
  state.canvas = nextCanvas;
}

export function setCanvasSizeMode(state: HeadlessState, mode: CanvasSizeMode): void {
  applyLegacyCanvasInput(state, { kind: "set-size-mode", mode });
}

export function setCanvasFixedSize(state: HeadlessState, width: number, height: number): void {
  applyLegacyCanvasInput(state, { kind: "set-fixed-size", width, height });
}

export function setCanvasBackgroundColor(state: HeadlessState, color: string): void {
  applyLegacyCanvasInput(state, { kind: "set-background", color });
}

export function setGridEnabled(state: HeadlessState, enabled: boolean): void {
  applyLegacyCanvasInput(state, { kind: "set-grid-enabled", enabled });
}

export function setGridSize(state: HeadlessState, size: number): void {
  applyLegacyCanvasInput(state, { kind: "set-grid-size", size });
}

export function setGridColor(state: HeadlessState, color: string): void {
  applyLegacyCanvasInput(state, { kind: "set-grid-color", color });
}

export function setGridOpacity(state: HeadlessState, opacity: number): void {
  applyLegacyCanvasInput(state, { kind: "set-grid-opacity", opacity });
}

export function setGridStrokeWidth(state: HeadlessState, strokeWidth: number): void {
  applyLegacyCanvasInput(state, { kind: "set-grid-stroke-width", strokeWidth });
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
