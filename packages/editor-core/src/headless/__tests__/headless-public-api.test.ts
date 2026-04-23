import { describe, expect, it } from "vitest";

import * as core from "../../index";

describe("headless public api", () => {
  it("core 顶层导出 Headless H1 能力", () => {
    expect(core.createHeadlessState).toBeTypeOf("function");
    expect(core.applyHeadlessDocument).toBeTypeOf("function");
    expect(core.exportHeadlessDocument).toBeTypeOf("function");

    expect(core.captureHistoryCheckpoint).toBeTypeOf("function");
    expect(core.undoHistory).toBeTypeOf("function");
    expect(core.redoHistory).toBeTypeOf("function");
    expect(core.HISTORY_MAX).toBe(50);
    expect(core.MERGE_WINDOW_MS).toBe(800);

    expect(core.setSelectedNodeIds).toBeTypeOf("function");
    expect(core.setActiveTool).toBeTypeOf("function");
    expect(core.patchNodesVisual).toBeTypeOf("function");
    expect(core.patchNodeText).toBeTypeOf("function");
    expect(core.addPipeFromWorldPoints).toBeTypeOf("function");
    expect(core.patchPipeFromWorldPoints).toBeTypeOf("function");
  });
});
