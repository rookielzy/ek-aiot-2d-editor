import { createApp, defineComponent } from "vue";
import { describe, expect, it, vi } from "vitest";

import type { HeadlessHotkeyAction } from "@ek-aiot/2d-editor-core";

import type { EditorStore } from "../stores/editor.store";
import { useGlobalHotkeys } from "../app/composables/useGlobalHotkeys";

interface StoreOverrides {
  selectedNodeIds?: string[];
  canUndo?: boolean;
  canRedo?: boolean;
  canPaste?: boolean;
}

function createStore(overrides: StoreOverrides = {}): EditorStore {
  const store = {
    selectedNodeIds: overrides.selectedNodeIds ?? ["n-1"],
    canUndo: overrides.canUndo ?? false,
    canRedo: overrides.canRedo ?? false,
    canPaste: overrides.canPaste ?? false,
    dispatchHotkeyAction: vi.fn<(action: HeadlessHotkeyAction) => void>(),
  };

  return store as unknown as EditorStore;
}

function mountHotkeys(store: EditorStore, enabled: () => boolean): { unmount: () => void } {
  const container = document.createElement("div");
  document.body.appendChild(container);

  const app = createApp(
    defineComponent({
      setup() {
        useGlobalHotkeys({ store, enabled });
        return () => null;
      },
    }),
  );

  app.mount(container);
  return {
    unmount: () => app.unmount(),
  };
}

describe("useGlobalHotkeys thin wrapper", () => {
  it("复用 core resolver，并保持 enabled 开关语义", () => {
    const store = createStore({ selectedNodeIds: ["n-1"] });
    let enabled = false;
    const mounted = mountHotkeys(store, () => enabled);

    const disabledEvent = new KeyboardEvent("keydown", {
      key: "c",
      ctrlKey: true,
      cancelable: true,
    });
    window.dispatchEvent(disabledEvent);
    expect(store.dispatchHotkeyAction).not.toHaveBeenCalled();
    expect(disabledEvent.defaultPrevented).toBe(false);

    enabled = true;
    const enabledEvent = new KeyboardEvent("keydown", {
      key: "c",
      ctrlKey: true,
      cancelable: true,
    });
    window.dispatchEvent(enabledEvent);
    expect(store.dispatchHotkeyAction).toHaveBeenCalledOnce();
    expect(store.dispatchHotkeyAction).toHaveBeenCalledWith({ kind: "copy-selected" });
    expect(enabledEvent.defaultPrevented).toBe(true);

    mounted.unmount();
  });

  it("卸载后会移除全局监听，不再响应按键", () => {
    const store = createStore({ selectedNodeIds: ["n-1"] });
    const mounted = mountHotkeys(store, () => true);

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", cancelable: true }));
    expect(store.dispatchHotkeyAction).toHaveBeenCalledWith({ kind: "delete-selected" });

    mounted.unmount();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", cancelable: true }));
    expect(store.dispatchHotkeyAction).toHaveBeenCalledOnce();
  });

  it("输入框目标与文本选区场景不会误触发 copy", () => {
    const store = createStore({ selectedNodeIds: ["n-1"] });
    const mounted = mountHotkeys(store, () => true);

    const input = document.createElement("input");
    document.body.appendChild(input);
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "c",
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(store.dispatchHotkeyAction).not.toHaveBeenCalled();

    vi.spyOn(window, "getSelection").mockReturnValue({
      toString: () => "selected-text",
    } as Selection);

    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "c",
        ctrlKey: true,
        cancelable: true,
      }),
    );
    expect(store.dispatchHotkeyAction).not.toHaveBeenCalled();

    mounted.unmount();
  });
});
