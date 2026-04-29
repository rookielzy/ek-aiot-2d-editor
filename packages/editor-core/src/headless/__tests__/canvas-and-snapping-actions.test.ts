import { describe, expect, it } from "vitest";

import {
  createHeadlessState,
  exportHeadlessDocument,
  setCanvasFixedSize,
  setGridOpacity,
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
});
