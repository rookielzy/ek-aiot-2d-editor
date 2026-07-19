import { describe, expect, it, vi } from "vitest";

import type { HeadlessHotkeyCapabilities } from "../hotkeys";
import { createWindowHotkeysController } from "../hotkeys";

function capabilities(
  overrides: Partial<HeadlessHotkeyCapabilities> = {},
): HeadlessHotkeyCapabilities {
  return {
    canUndo: false,
    canRedo: false,
    canPaste: false,
    selectedCount: 1,
    ...overrides,
  };
}

describe("headless hotkeys window lifecycle", () => {
  it("start 后响应且 stop 后停止，重复 start/stop 不重复监听", () => {
    const dispatch = vi.fn();
    const controller = createWindowHotkeysController({
      getCapabilities: () => capabilities(),
      dispatch,
    });

    controller.start();
    controller.start();
    expect(controller.isActive()).toBe(true);

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", cancelable: true }));
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenLastCalledWith({ kind: "delete-selected" });

    controller.stop();
    controller.stop();
    expect(controller.isActive()).toBe(false);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", cancelable: true }));
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it("每次 keydown 都实时读取 capability 与 enabled guard", () => {
    let enabled = false;
    let currentCapabilities = capabilities({ selectedCount: 0 });
    const getCapabilities = vi.fn(() => currentCapabilities);
    const dispatch = vi.fn();
    const controller = createWindowHotkeysController({
      enabled: () => enabled,
      getCapabilities,
      dispatch,
    });
    controller.start();

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", cancelable: true }));
    enabled = true;
    currentCapabilities = capabilities({ selectedCount: 1 });
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", cancelable: true }));

    expect(getCapabilities).toHaveBeenCalledTimes(2);
    expect(dispatch).toHaveBeenCalledTimes(1);
    controller.stop();
  });

  it("无 window 场景安全退化", () => {
    const controller = createWindowHotkeysController({
      getCapabilities: () => capabilities(),
      dispatch: vi.fn(),
      window: null,
    });

    expect(controller.isActive()).toBe(false);
    controller.start();
    expect(controller.isActive()).toBe(false);
    controller.stop();
    expect(controller.isActive()).toBe(false);
  });
});
