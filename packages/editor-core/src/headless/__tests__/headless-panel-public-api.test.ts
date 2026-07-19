import { describe, expect, it } from "vitest";

import { SPATIAL_COMMAND_FACTORY_NAMES } from "../../commands/__tests__/spatial-command.fixtures";
import * as core from "../../index";
import * as headless from "../index";

describe("headless panel public api", () => {
  it("core 顶层导出 panel actions（materials/node primitives）", () => {
    expect(core.setMaterials).toBeTypeOf("function");
    expect(core.addNodeFromMaterial).toBeTypeOf("function");
    expect(core.createNodeFromMaterial).toBeTypeOf("function");
    expect(core.createDefaultDataBindingItem).toBeTypeOf("function");
    expect(core.patchNodeDeviceInfo).toBeTypeOf("function");
    expect(core.addNodeDataBinding).toBeTypeOf("function");
    expect(core.patchNodeDataBinding).toBeTypeOf("function");
    expect(core.removeNodeDataBinding).toBeTypeOf("function");
    expect(core.addNodeVisualRule).toBeTypeOf("function");
    expect(core.patchNodeVisualRule).toBeTypeOf("function");
    expect(core.removeNodeVisualRule).toBeTypeOf("function");

    expect(core.setCanvasSizeMode).toBeTypeOf("function");
    expect(core.setCanvasFixedSize).toBeTypeOf("function");
    expect(core.setCanvasBackgroundColor).toBeTypeOf("function");
    expect(core.setGridEnabled).toBeTypeOf("function");
    expect(core.setGridSize).toBeTypeOf("function");
    expect(core.setGridColor).toBeTypeOf("function");
    expect(core.setGridOpacity).toBeTypeOf("function");
    expect(core.setGridStrokeWidth).toBeTypeOf("function");

    expect(core.setSnappingEnabled).toBeTypeOf("function");
    expect(core.setSnappingThresholdPx).toBeTypeOf("function");

    expect(core.alignSelectedNodes).toBeTypeOf("function");
    expect(core.distributeSelectedNodes).toBeTypeOf("function");
    expect(core.matchSelectedSizes).toBeTypeOf("function");

    expect(core.bringSelectedToFront).toBeTypeOf("function");
    expect(core.sendSelectedToBack).toBeTypeOf("function");
    expect(core.bringSelectedForward).toBeTypeOf("function");
    expect(core.sendSelectedBackward).toBeTypeOf("function");

    expect(core.patchPipeGeometryStyle).toBeTypeOf("function");
    for (const name of [
      "alignSelectedNodes",
      "distributeSelectedNodes",
      "matchSelectedSizes",
      "bringSelectedToFront",
      "sendSelectedToBack",
      "bringSelectedForward",
      "sendSelectedBackward",
      "patchPipeGeometryStyle",
    ] as const) {
      expect(headless[name]).toBeTypeOf("function");
    }

    // Transitional contract: U4 factories remain commands-layer-only until parent U5.
    expect(core).not.toHaveProperty("CommandManager");
    expect(headless).not.toHaveProperty("CommandManager");
    for (const name of SPATIAL_COMMAND_FACTORY_NAMES) {
      expect(core).not.toHaveProperty(name);
      expect(headless).not.toHaveProperty(name);
    }
  });
});
