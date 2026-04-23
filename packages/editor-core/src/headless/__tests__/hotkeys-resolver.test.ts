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

describe("headless hotkeys resolver", () => {
  it("映射 copy/paste/delete/undo/redo 到预期动作", () => {
    expect(
      resolveHeadlessHotkey(createEvent({ key: "c", ctrlKey: true }), {
        capabilities: createCapabilities({ selectedCount: 1 }),
      }),
    ).toMatchObject({
      matched: true,
      preventDefault: true,
      action: { kind: "copy-selected" },
    });

    expect(
      resolveHeadlessHotkey(createEvent({ key: "v", ctrlKey: true }), {
        capabilities: createCapabilities({ canPaste: true }),
      }),
    ).toMatchObject({
      matched: true,
      preventDefault: true,
      action: { kind: "paste-clipboard" },
    });

    expect(
      resolveHeadlessHotkey(createEvent({ key: "Delete" }), {
        capabilities: createCapabilities({ selectedCount: 2 }),
      }),
    ).toMatchObject({
      matched: true,
      preventDefault: true,
      action: { kind: "delete-selected" },
    });

    expect(
      resolveHeadlessHotkey(createEvent({ key: "z", ctrlKey: true }), {
        capabilities: createCapabilities({ canUndo: true }),
      }),
    ).toMatchObject({
      matched: true,
      preventDefault: true,
      action: { kind: "undo" },
    });

    expect(
      resolveHeadlessHotkey(createEvent({ key: "z", metaKey: true, shiftKey: true }), {
        capabilities: createCapabilities({ canRedo: true }),
      }),
    ).toMatchObject({
      matched: true,
      preventDefault: true,
      action: { kind: "redo" },
    });

    expect(
      resolveHeadlessHotkey(createEvent({ key: "y", ctrlKey: true }), {
        capabilities: createCapabilities({ canRedo: true }),
      }),
    ).toMatchObject({
      matched: true,
      preventDefault: true,
      action: { kind: "redo" },
    });

    expect(
      resolveHeadlessHotkey(createEvent({ key: "z", ctrlKey: true, shiftKey: true }), {
        capabilities: createCapabilities({ canRedo: true }),
      }),
    ).toMatchObject({
      matched: true,
      preventDefault: true,
      action: { kind: "redo" },
    });
  });

  it("Arrow nudge 解析保留 alt 精细与 shift 加速语义", () => {
    expect(
      resolveHeadlessHotkey(createEvent({ key: "ArrowRight" }), {
        capabilities: createCapabilities({ selectedCount: 1 }),
      }),
    ).toMatchObject({
      matched: true,
      preventDefault: true,
      action: { kind: "nudge", dx: 2, dy: 0 },
    });

    expect(
      resolveHeadlessHotkey(createEvent({ key: "ArrowUp", altKey: true }), {
        capabilities: createCapabilities({ selectedCount: 1 }),
      }),
    ).toMatchObject({
      action: { kind: "nudge", dx: 0, dy: -0.5 },
    });

    expect(
      resolveHeadlessHotkey(createEvent({ key: "ArrowDown", shiftKey: true }), {
        capabilities: createCapabilities({ selectedCount: 1 }),
      }),
    ).toMatchObject({
      action: { kind: "nudge", dx: 0, dy: 20 },
    });
  });

  it("h / Shift+h 仅在多选时触发显隐切换", () => {
    expect(
      resolveHeadlessHotkey(createEvent({ key: "h" }), {
        capabilities: createCapabilities({ selectedCount: 1 }),
      }),
    ).toMatchObject({
      matched: false,
      action: null,
    });

    expect(
      resolveHeadlessHotkey(createEvent({ key: "h" }), {
        capabilities: createCapabilities({ selectedCount: 2 }),
      }),
    ).toMatchObject({
      matched: true,
      action: { kind: "set-selected-visible", visible: false },
    });

    expect(
      resolveHeadlessHotkey(createEvent({ key: "h", shiftKey: true }), {
        capabilities: createCapabilities({ selectedCount: 2 }),
      }),
    ).toMatchObject({
      matched: true,
      action: { kind: "set-selected-visible", visible: true },
    });
  });
});
