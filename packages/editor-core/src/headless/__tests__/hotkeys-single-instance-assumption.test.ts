import { describe, expect, it, vi } from "vitest";

import { createWindowHotkeysController } from "../hotkeys";

describe("headless hotkeys single-instance assumption", () => {
  it("不做多实例仲裁：同一 window 上多个 controller 会各自响应", () => {
    const dispatchA = vi.fn();
    const dispatchB = vi.fn();
    const getCapabilities = () => ({
      canUndo: false,
      canRedo: false,
      canPaste: false,
      selectedCount: 1,
    });
    const controllerA = createWindowHotkeysController({ getCapabilities, dispatch: dispatchA });
    const controllerB = createWindowHotkeysController({ getCapabilities, dispatch: dispatchB });

    controllerA.start();
    controllerB.start();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", cancelable: true }));

    expect(dispatchA).toHaveBeenCalledOnce();
    expect(dispatchB).toHaveBeenCalledOnce();

    controllerA.stop();
    controllerB.stop();
  });
});
