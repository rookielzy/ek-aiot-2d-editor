import { createPinia } from "pinia";
import { createApp, nextTick } from "vue";
import { describe, expect, it, vi } from "vitest";

const mocked = vi.hoisted(() => {
  return {
    storeMap: new Map<
      string,
      {
        addDemoNode: ReturnType<typeof vi.fn>;
        exportDocument: ReturnType<typeof vi.fn>;
        selectedNodeIds: string[];
        runtimeDatasets: unknown[];
      }
    >(),
  };
});

vi.mock("@ek-aiot/2d-editor", async () => {
  const { defineComponent, h } = await import("vue");

  const EditorShell = defineComponent({
    name: "MockEditorShell",
    props: {
      mode: { type: String, required: true },
      layout: { type: String, default: null },
      hotkeys: { type: Boolean, default: true },
      bindingValues: { type: Object, default: () => ({}) },
      theme: { type: String, default: "system" },
      locale: { type: String, default: "zh-CN" },
      materials: { type: Array, default: () => [] },
      materialMergeStrategy: { type: String, default: "append" },
      storeId: { type: String, required: true },
      agentRuntime: { type: Object, default: null },
    },
    setup(props) {
      return () =>
        h("div", {
          "data-testid": "editor-shell",
          "data-mode": props.mode,
          "data-layout": props.layout ?? "auto",
          "data-store-id": props.storeId,
          "data-agent-enabled": props.agentRuntime ? "true" : "false",
        });
    },
  });

  const createEditorStore = (storeId: string) => {
    return () => {
      const existing = mocked.storeMap.get(storeId);
      if (existing) return existing;

      const store = {
        addDemoNode: vi.fn(),
        exportDocument: vi.fn(() => ({
          schemaVersion: 1,
          canvas: {
            sizeMode: "fixed",
            fixedSize: { width: 1024, height: 768 },
            backgroundColor: "#ffffff",
            grid: { enabled: true, size: 20, color: "#e2e8f0", opacity: 0.5, strokeWidth: 1 },
          },
          nodes: [],
        })),
        selectedNodeIds: [],
        runtimeDatasets: [],
      };
      mocked.storeMap.set(storeId, store);
      return store;
    };
  };

  return {
    createEditorStore,
    EditorShell,
    EditorLayout: { FULL: "full", CANVAS_ONLY: "canvas-only" },
    EditorLocale: { ZH_CN: "zh-CN", EN_US: "en-US" },
    EditorMode: { EDIT: "edit", PREVIEW: "preview", DISPLAY: "display" },
    EditorThemeMode: { SYSTEM: "system", LIGHT: "light", DARK: "dark" },
    MaterialCategory: { HVAC: "hvac", SENSOR: "sensor", BASIC_SHAPE: "basic_shape" },
    MaterialMergeStrategy: { APPEND: "append", REPLACE: "replace" },
  };
});

import App from "../App.vue";

function getEditorShells(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('[data-testid="editor-shell"]'));
}

function findButtonByText(root: HTMLElement, text: string): HTMLButtonElement {
  const button = Array.from(root.querySelectorAll("button")).find((node) =>
    node.textContent?.trim().includes(text),
  );
  if (!button) throw new Error(`Button not found: ${text}`);
  return button as HTMLButtonElement;
}

describe("playground core migration smoke", () => {
  it("无需改 playground 业务代码即可保持 edit/preview/display 与多实例主链路", async () => {
    mocked.storeMap.clear();

    const root = document.createElement("div");
    document.body.appendChild(root);

    const app = createApp(App);
    app.use(createPinia());
    app.mount(root);

    try {
      await nextTick();

      let shells = getEditorShells(root);
      expect(shells).toHaveLength(1);
      expect(shells[0]?.dataset.mode).toBe("edit");
      expect(shells[0]?.dataset.storeId).toBe("playground-main");
      expect(shells[0]?.dataset.agentEnabled).toBe("true");

      findButtonByText(root, "Playground 控制").click();
      await nextTick();

      findButtonByText(root, "Add demo node").click();
      expect(mocked.storeMap.get("playground-main")?.addDemoNode).toHaveBeenCalledTimes(1);

      const modeSelect = root.querySelectorAll<HTMLSelectElement>("select")[0];
      if (!modeSelect) throw new Error("Mode select not found");
      modeSelect.value = "display";
      modeSelect.dispatchEvent(new Event("change"));
      await nextTick();
      expect(getEditorShells(root)[0]?.dataset.mode).toBe("display");

      const checkboxes = root.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
      const multiToggle = checkboxes[2];
      if (!multiToggle) throw new Error("Multi-instance toggle not found");
      multiToggle.checked = true;
      multiToggle.dispatchEvent(new Event("change"));
      await nextTick();

      shells = getEditorShells(root);
      expect(shells).toHaveLength(2);
      expect(shells.map((node) => node.dataset.storeId)).toEqual(["playground-a", "playground-b"]);
      expect(shells.map((node) => node.dataset.agentEnabled)).toEqual(["false", "false"]);

      findButtonByText(root, "Add demo node A").click();
      findButtonByText(root, "Add demo node B").click();
      expect(mocked.storeMap.get("playground-a")?.addDemoNode).toHaveBeenCalledTimes(1);
      expect(mocked.storeMap.get("playground-b")?.addDemoNode).toHaveBeenCalledTimes(1);
    } finally {
      app.unmount();
    }
  });
});
