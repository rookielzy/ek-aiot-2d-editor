import { describe, expect, it } from "vitest";

import type { HeadlessHotkeyCapabilities, HeadlessHotkeyEvent } from "../hotkeys";
import { resolveHeadlessHotkey } from "../hotkeys";

function createEvent(overrides: Partial<HeadlessHotkeyEvent>): HeadlessHotkeyEvent {
  return {
    key: "",
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    cancelable: true,
    target: null,
    ...overrides,
  };
}

function createCapabilities(
  overrides: Partial<HeadlessHotkeyCapabilities> = {},
): HeadlessHotkeyCapabilities {
  return {
    canUndo: false,
    canRedo: false,
    canPaste: false,
    selectedCount: 0,
    ...overrides,
  };
}

describe("headless hotkeys guard rules", () => {
  it("enabled=false 时任何按键都不会命中编辑器动作", () => {
    const resolved = resolveHeadlessHotkey(createEvent({ key: "Delete" }), {
      enabled: false,
      capabilities: createCapabilities({ selectedCount: 2 }),
    });

    expect(resolved).toEqual({
      matched: false,
      preventDefault: false,
      action: null,
    });
  });

  it("editable target 与文本选区保护宿主输入/复制行为", () => {
    const editableResolved = resolveHeadlessHotkey(
      createEvent({
        key: "Delete",
        target: document.createElement("input"),
      }),
      {
        capabilities: createCapabilities({ selectedCount: 2 }),
        isEditableTarget: true,
      },
    );
    expect(editableResolved.matched).toBe(false);

    const textSelectionResolved = resolveHeadlessHotkey(
      createEvent({
        key: "c",
        ctrlKey: true,
      }),
      {
        capabilities: createCapabilities({ selectedCount: 1 }),
        hasTextSelection: true,
      },
    );
    expect(textSelectionResolved).toEqual({
      matched: false,
      preventDefault: false,
      action: null,
    });
  });

  it("无选中时 Arrow nudge 仅拦截默认行为，不执行动作", () => {
    const resolved = resolveHeadlessHotkey(createEvent({ key: "ArrowLeft" }), {
      capabilities: createCapabilities({ selectedCount: 0 }),
    });

    expect(resolved).toEqual({
      matched: true,
      preventDefault: true,
      action: null,
    });
  });

  it("带 ctrl/meta 的 Arrow 不触发 nudge，缺少能力时 undo/redo/paste 不命中", () => {
    const arrowResolved = resolveHeadlessHotkey(
      createEvent({ key: "ArrowUp", ctrlKey: true, shiftKey: true }),
      {
        capabilities: createCapabilities({ selectedCount: 2 }),
      },
    );
    expect(arrowResolved.matched).toBe(false);

    const undoResolved = resolveHeadlessHotkey(createEvent({ key: "z", ctrlKey: true }), {
      capabilities: createCapabilities({ canUndo: false }),
    });
    expect(undoResolved.matched).toBe(false);

    const redoResolved = resolveHeadlessHotkey(
      createEvent({ key: "z", ctrlKey: true, shiftKey: true }),
      {
        capabilities: createCapabilities({ canRedo: false }),
      },
    );
    expect(redoResolved.matched).toBe(false);

    const pasteResolved = resolveHeadlessHotkey(createEvent({ key: "v", metaKey: true }), {
      capabilities: createCapabilities({ canPaste: false }),
    });
    expect(pasteResolved.matched).toBe(false);
  });
});
