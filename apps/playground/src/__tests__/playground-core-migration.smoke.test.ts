import { createPinia } from "pinia";
import { createApp, nextTick } from "vue";
import { describe, expect, it, vi } from "vitest";

const mocked = vi.hoisted(() => {
  return {
    storeMap: new Map<
      string,
      {
        dataSources: { connections: Record<string, unknown>; bindings: Record<string, unknown> };
        addNodeFromMaterial: ReturnType<typeof vi.fn>;
        resetDocument: ReturnType<typeof vi.fn>;
        createDataConnection: ReturnType<typeof vi.fn>;
        updateDataConnection: ReturnType<typeof vi.fn>;
        saveDataDeviceEndpoint: ReturnType<typeof vi.fn>;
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
      dataRequestExecutor: { type: Function, default: null },
      dataCredentials: { type: Array, default: () => [] },
      dataAuthRevision: { type: [Number, String], default: 0 },
      theme: { type: String, default: "system" },
      locale: { type: String, default: "zh-CN" },
      materials: { type: Array, default: () => [] },
      connectionPortCatalog: { type: Object, default: null },
      materialMergeStrategy: { type: String, default: "append" },
      storeId: { type: String, required: true },
      agent: { type: Object, default: null },
      underlayRenderer: { type: Object, default: null },
      uploadUnderlay: { type: Function, default: null },
      resolveUnderlaySrc: { type: Function, default: null },
    },
    setup(props) {
      return () =>
        h("div", {
          "data-testid": "editor-shell",
          "data-mode": props.mode,
          "data-layout": props.layout ?? "auto",
          "data-store-id": props.storeId,
          "data-agent-document-ref": props.agent?.documentRef ?? "none",
          "data-has-underlay-renderer": String(Boolean(props.underlayRenderer)),
          "data-has-data-executor": String(typeof props.dataRequestExecutor === "function"),
          "data-auth-revision": String(props.dataAuthRevision),
          "data-connection-port-media": props.connectionPortCatalog?.media
            ?.map(({ id }: { id: string }) => id)
            .join(","),
        });
    },
  });

  const createEditorStore = (storeId: string) => {
    return () => {
      const existing = mocked.storeMap.get(storeId);
      if (existing) return existing;

      const store = {
        dataSources: { connections: {}, bindings: {} },
        addNodeFromMaterial: vi.fn(() => ({ status: "changed", changed: true, nodeId: "demo" })),
        resetDocument: vi.fn(() => ({ status: "applied", documentChanged: true })),
        createDataConnection: vi.fn(() => ({
          status: "changed",
          output: { connectionId: "conn-demo" },
        })),
        updateDataConnection: vi.fn(() => ({ status: "changed" })),
        saveDataDeviceEndpoint: vi.fn(() => ({ status: "changed" })),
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
    EditorSchemaVersion: 4,
    EditorThemeMode: { SYSTEM: "system", LIGHT: "light", DARK: "dark" },
    MaterialCategory: { HVAC: "hvac", SENSOR: "sensor", BASIC_SHAPE: "basic_shape" },
    MaterialMergeStrategy: { APPEND: "append", REPLACE: "replace" },
    createEmptyDataSources: () => ({ connections: {}, bindings: {} }),
    createBuiltinMaterials: () =>
      ["pump", "air_receiver_tank", "valve"].map((type) => ({
        type,
        name: type,
        category: "hvac",
        thumbnail: "",
        defaultVisual: { width: 160, height: 120, renderType: "rect" },
      })),
    parseEditorDocumentJson: (raw: string) => {
      const value = JSON.parse(raw);
      return {
        ok: true,
        value: {
          ...value,
          schemaVersion: 4,
          topologicalConnections: [],
          dataSources: { connections: {}, bindings: {} },
        },
      };
    },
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
      expect(shells[0]?.dataset.agentDocumentRef).toBe("playground-document-main");
      expect(shells[0]?.dataset.hasUnderlayRenderer).toBe("true");
      expect(shells[0]?.dataset.hasDataExecutor).toBe("true");
      expect(shells[0]?.dataset.authRevision).toBe("0");
      expect(shells[0]?.dataset.connectionPortMedia).toBe("water,steam");

      findButtonByText(root, "Playground 控制").click();
      await nextTick();
      findButtonByText(root, "Add demo node").click();
      expect(mocked.storeMap.get("playground-main")?.addNodeFromMaterial).toHaveBeenCalledWith({
        materialType: "rect",
        dropWorld: { x: 160, y: 120 },
      });

      findButtonByText(root, "Add demo data source").click();
      expect(mocked.storeMap.get("playground-main")?.createDataConnection).toHaveBeenCalledOnce();
      expect(mocked.storeMap.get("playground-main")?.saveDataDeviceEndpoint).toHaveBeenCalledTimes(
        2,
      );

      findButtonByText(root, "Bump authRevision").click();
      await nextTick();
      expect(getEditorShells(root)[0]?.dataset.authRevision).toBe("1");

      findButtonByText(root, "Load topology fixture").click();
      expect(mocked.storeMap.get("playground-main")?.resetDocument).toHaveBeenCalledWith(
        expect.objectContaining({
          schemaVersion: 4,
          nodes: expect.arrayContaining([
            expect.objectContaining({ id: "pump", connectionPorts: expect.any(Array) }),
            expect.objectContaining({ id: "tank", connectionPorts: expect.any(Array) }),
          ]),
          topologicalConnections: [],
          dataSources: { connections: {}, bindings: {} },
        }),
        "playground-topology-fixture:pump-tank",
        "replace",
      );

      const modeSelect = root.querySelector<HTMLSelectElement>('select[aria-label="mode"]');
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
      expect(shells.map((node) => node.dataset.agentDocumentRef)).toEqual([
        "playground-document-a",
        "playground-document-b",
      ]);
      expect(shells.map((node) => node.dataset.connectionPortMedia)).toEqual([
        "water,steam",
        "water,steam",
      ]);

      findButtonByText(root, "Add demo node A").click();
      findButtonByText(root, "Add demo node B").click();
      expect(mocked.storeMap.get("playground-a")?.addNodeFromMaterial).toHaveBeenCalledOnce();
      expect(mocked.storeMap.get("playground-b")?.addNodeFromMaterial).toHaveBeenCalledOnce();
    } finally {
      app.unmount();
    }
  });
});
