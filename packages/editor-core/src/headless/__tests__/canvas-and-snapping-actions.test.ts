import { describe, expect, it } from "vitest";

import {
  createHeadlessState,
  exportHeadlessDocument,
  setCanvasBackgroundColor,
  setCanvasFixedSize,
  setCanvasSizeMode,
  setGridColor,
  setGridEnabled,
  setGridOpacity,
  setGridSize,
  setGridStrokeWidth,
  setSnappingEnabled,
  setSnappingThresholdPx,
} from "../index";

describe("canvas & snapping headless actions", () => {
  it("canvas fixed size clamps and checkpoints history (mergeKey=canvas)", () => {
    const state = createHeadlessState();

    setCanvasFixedSize(state, 99999.9, 0.2);
    expect(state.canvas.fixedSize).toEqual({ width: 16384, height: 1 });
    expect(state.history.past.length).toBe(1);
    expect(state.history.lastMergeKey).toBe("canvas");
  });

  it("grid opacity clamps and no-op does not clear redo history", () => {
    const state = createHeadlessState();
    state.history.future = [exportHeadlessDocument(state)];

    setGridOpacity(state, -10);
    expect(state.canvas.grid.opacity).toBe(0);
    expect(state.history.past.length).toBe(1);
    expect(state.history.future.length).toBe(0);

    state.history.future = [exportHeadlessDocument(state)];
    setGridOpacity(state, 0);
    expect(state.history.past.length).toBe(1);
    expect(state.history.future.length).toBe(1);
  });

  it("snapping updates do not checkpoint history and do not clear redo history", () => {
    const state = createHeadlessState();
    state.history.future = [exportHeadlessDocument(state)];

    setSnappingEnabled(state, true);
    setSnappingThresholdPx(state, 999);
    expect(state.snapping).toEqual({ enabled: true, thresholdPx: 32 });

    expect(state.history.past.length).toBe(0);
    expect(state.history.future.length).toBe(1);
  });

  it("invalid numbers are no-op", () => {
    const state = createHeadlessState();
    const before = JSON.stringify(state);

    setCanvasFixedSize(state, Number.NaN, 100);
    setGridOpacity(state, Number.NaN);
    setSnappingThresholdPx(state, Number.NaN);

    expect(JSON.stringify(state)).toBe(before);
  });

  it("characterizes all persistent canvas setters and their shared legacy merge anchor", () => {
    const state = createHeadlessState();

    setCanvasSizeMode(state, "fixed");
    setCanvasFixedSize(state, 640.9, 359.9);
    setCanvasBackgroundColor(state, "#0f172a");
    setGridEnabled(state, false);
    setGridSize(state, 33.9);
    setGridColor(state, "#334155");
    setGridOpacity(state, 0.25);
    setGridStrokeWidth(state, 7.9);

    expect(state.canvas).toEqual({
      sizeMode: "fixed",
      fixedSize: { width: 640, height: 359 },
      backgroundColor: "#0f172a",
      grid: {
        enabled: false,
        size: 33,
        color: "#334155",
        opacity: 0.25,
        strokeWidth: 7,
      },
    });
    expect(state.history.past).toHaveLength(1);
    expect(state.history.lastMergeKey).toBe("canvas");
  });

  it("characterizes numeric boundaries before extracting the shared primitive", () => {
    const state = createHeadlessState();

    setCanvasFixedSize(state, -100.9, 99999.9);
    setGridSize(state, 99999.9);
    setGridOpacity(state, 999);
    setGridStrokeWidth(state, -100.9);

    expect(state.canvas.fixedSize).toEqual({ width: 1, height: 16384 });
    expect(state.canvas.grid).toMatchObject({ size: 512, opacity: 1, strokeWidth: 1 });
  });
});
