import { describe, expect, it } from "vitest";

import { CONTENT_COMMAND_FACTORY_NAMES } from "../../commands/__tests__/content-command.fixtures";
import { SPATIAL_COMMAND_FACTORY_NAMES } from "../../commands/__tests__/spatial-command.fixtures";
import * as core from "../../index";
import * as headless from "../index";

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
    for (const name of [
      "setSelectedNodesVisible",
      "nudgeSelectedNodes",
      "alignSelectedNodes",
      "distributeSelectedNodes",
      "matchSelectedSizes",
      "applyLayerPatches",
      "applyLayerReorder",
      "applyLayerStepMove",
      "patchPipeGeometryStyle",
      "pasteClipboard",
      "deleteSelectedNodes",
    ] as const) {
      expect(core[name]).toBeTypeOf("function");
      expect(headless[name]).toBeTypeOf("function");
    }
  });

  it("在 parent U5 cutover 前保留 legacy content mutators 并隐藏 commands layer", () => {
    const legacyContentMutators = [
      "setCanvasSizeMode",
      "setCanvasFixedSize",
      "setCanvasBackgroundColor",
      "setGridEnabled",
      "setGridSize",
      "setGridColor",
      "setGridOpacity",
      "setGridStrokeWidth",
      "addNodeFromMaterial",
      "patchNodeText",
      "patchNodeDeviceInfo",
      "addNodeDataBinding",
      "patchNodeDataBinding",
      "removeNodeDataBinding",
      "addNodeVisualRule",
      "patchNodeVisualRule",
      "removeNodeVisualRule",
      "addRuntimeHttpDataset",
      "patchRuntimeHttpDataset",
      "duplicateRuntimeHttpDataset",
      "removeRuntimeHttpDataset",
      "setRuntimeHttpDatasetEnabled",
      "reorderRuntimeHttpDataset",
      "applyHeadlessDocument",
    ] as const;

    for (const name of legacyContentMutators) {
      expect(core[name]).toBeTypeOf("function");
      expect(headless[name]).toBeTypeOf("function");
    }
    expect(core).not.toHaveProperty("CommandManager");
    expect(headless).not.toHaveProperty("CommandManager");
    for (const name of [...CONTENT_COMMAND_FACTORY_NAMES, ...SPATIAL_COMMAND_FACTORY_NAMES]) {
      expect(core).not.toHaveProperty(name);
      expect(headless).not.toHaveProperty(name);
    }
  });
});
