import { describe, expect, it } from "vitest";

import * as core from "../../index";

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
  });
});
