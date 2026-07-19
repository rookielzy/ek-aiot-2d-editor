import { describe, expect, it } from "vitest";

import { SPATIAL_COMMAND_FACTORY_NAMES } from "../../commands/__tests__/spatial-command.fixtures";
import * as core from "../../index";
import * as headless from "../index";

describe("headless H2 public api", () => {
  it("core 顶层导出 clipboard/hotkeys/selectors 能力", () => {
    expect(core.copySelectedNodes).toBeTypeOf("function");
    expect(core.pasteClipboard).toBeTypeOf("function");
    expect(core.deleteSelectedNodes).toBeTypeOf("function");
    expect(core.PASTE_OFFSET_STEP).toBe(24);

    expect(core.selectCanUndo).toBeTypeOf("function");
    expect(core.selectCanRedo).toBeTypeOf("function");
    expect(core.selectCanPaste).toBeTypeOf("function");
    expect(core.selectHeadlessCapabilities).toBeTypeOf("function");

    expect(core.resolveHeadlessHotkey).toBeTypeOf("function");
    expect(core.dispatchHeadlessHotkey).toBeTypeOf("function");
    expect(core.executeHeadlessHotkeyAction).toBeTypeOf("function");
    expect(core.createWindowHotkeysController).toBeTypeOf("function");
    expect(core.hasWindowTextSelection).toBeTypeOf("function");

    expect(core.nudgeSelectedNodes).toBeTypeOf("function");
    expect(core.setSelectedNodesVisible).toBeTypeOf("function");
    for (const name of [
      "copySelectedNodes",
      "pasteClipboard",
      "deleteSelectedNodes",
      "nudgeSelectedNodes",
      "setSelectedNodesVisible",
    ] as const) {
      expect(headless[name]).toBeTypeOf("function");
    }

    // Parent U5 removes the legacy surface after callers switch to CommandManager.
    expect(core).not.toHaveProperty("CommandManager");
    expect(headless).not.toHaveProperty("CommandManager");
    for (const name of SPATIAL_COMMAND_FACTORY_NAMES) {
      expect(core).not.toHaveProperty(name);
      expect(headless).not.toHaveProperty(name);
    }
  });
});
