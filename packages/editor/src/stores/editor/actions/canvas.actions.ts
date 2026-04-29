import type { CanvasSizeMode as CanvasSizeModeType } from "../../../types/schema";
import type { EditorStore } from "../../editor.store";

import {
  setCanvasBackgroundColor as setCanvasBackgroundColorCore,
  setCanvasFixedSize as setCanvasFixedSizeCore,
  setCanvasSizeMode as setCanvasSizeModeCore,
  setGridColor as setGridColorCore,
  setGridEnabled as setGridEnabledCore,
  setGridOpacity as setGridOpacityCore,
  setGridSize as setGridSizeCore,
  setGridStrokeWidth as setGridStrokeWidthCore,
  setSnappingEnabled as setSnappingEnabledCore,
  setSnappingThresholdPx as setSnappingThresholdPxCore,
} from "@ek-aiot/2d-editor-core";

export function setCanvasSizeMode(this: EditorStore, mode: CanvasSizeModeType): void {
  setCanvasSizeModeCore(this, mode);
}

export function setCanvasFixedSize(this: EditorStore, width: number, height: number): void {
  setCanvasFixedSizeCore(this, width, height);
}

export function setCanvasBackgroundColor(this: EditorStore, color: string): void {
  setCanvasBackgroundColorCore(this, color);
}

export function setGridEnabled(this: EditorStore, enabled: boolean): void {
  setGridEnabledCore(this, enabled);
}

export function setGridSize(this: EditorStore, size: number): void {
  setGridSizeCore(this, size);
}

export function setGridColor(this: EditorStore, color: string): void {
  setGridColorCore(this, color);
}

export function setGridOpacity(this: EditorStore, opacity: number): void {
  setGridOpacityCore(this, opacity);
}

export function setGridStrokeWidth(this: EditorStore, strokeWidth: number): void {
  setGridStrokeWidthCore(this, strokeWidth);
}

export function setSnappingEnabled(this: EditorStore, enabled: boolean): void {
  setSnappingEnabledCore(this, enabled);
}

export function setSnappingThresholdPx(this: EditorStore, thresholdPx: number): void {
  setSnappingThresholdPxCore(this, thresholdPx);
}
