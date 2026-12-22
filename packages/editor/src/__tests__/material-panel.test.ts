import { createUuid } from "@ek-aiot/uuid";
import { createPinia, setActivePinia } from "pinia";
import { createApp, defineComponent, h, nextTick } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  EditorSchemaVersion,
  type EditorDocument,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import MaterialPanel from "../app/components/MaterialPanel.vue";
import { provideEditorUiRuntime } from "../app/editorUiRuntimeContext";
import { resolveEditorUiThemeTokens, toEditorCssVars } from "../app/resolveEditorUiTheme";
import { resolveEditorMessages } from "../i18n/messages";
import { createEditorStore, type EditorStore } from "../stores/editor.store";
import { provideEditorStore } from "../stores/editorStoreContext";

function buildNode(
  id: string,
  name: string,
  zIndex: number,
  options: { type?: string; visible?: boolean } = {},
): NodeInstance {
  return {
    id,
    type: options.type ?? "rect",
    name,
    visual: {
      x: 0,
      y: 0,
      width: 100,
      height: 60,
      rotation: 0,
      zIndex,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: options.visible ?? true,
      fill: "#ffffff",
      stroke: "#0f172a",
      strokeWidth: 1,
    },
    businessData: { dataBindings: [] },
  };
}

function buildDocument(nodes: NodeInstance[]): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: {
      sizeMode: "fit",
      fixedSize: { width: 800, height: 600 },
      backgroundColor: "#ffffff",
      grid: {
        enabled: true,
        size: 24,
        color: "#e2e8f0",
        opacity: 1,
        strokeWidth: 1,
      },
    },
    nodes,
    topologicalConnections: [],
    dataSources: { connections: {}, bindings: {} },
  };
}

const mountedApps: Array<ReturnType<typeof createApp>> = [];

function mountPanel(options: { nodes: NodeInstance[]; editable?: boolean }): {
  container: HTMLElement;
  store: EditorStore;
} {
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = createEditorStore(`material-panel-${createUuid()}`)();
  expect(store.resetDocument(buildDocument(options.nodes), "test")).toMatchObject({
    status: "applied",
  });
  const messages = resolveEditorMessages("zh-CN", {});
  const themeTokens = resolveEditorUiThemeTokens("light");
  const root = defineComponent({
    setup() {
      provideEditorStore(store);
      provideEditorUiRuntime({
        themeMode: "light",
        resolvedTheme: "light",
        locale: "zh-CN",
        messages,
        themeTokens,
        cssVars: toEditorCssVars(themeTokens),
        connectionPortEditTarget: null,
        setConnectionPortEditTarget: () => undefined,
      });
      return () => h(MaterialPanel, { editable: options.editable ?? true });
    },
  });
  const container = document.createElement("div");
  document.body.append(container);
  const app = createApp(root);
  app.use(pinia);
  app.mount(container);
  mountedApps.push(app);
  return { container, store };
}

afterEach(() => {
  for (const app of mountedApps.splice(0)) app.unmount();
  document.body.replaceChildren();
});

describe("material panel", () => {
  it("starts with materials and shows canvas objects from front to back on the layers tab", async () => {
    const { container } = mountPanel({
      nodes: [buildNode("back", "背景设备", 1), buildNode("front", "前景设备", 9)],
    });

    const materialsTab = container.querySelector<HTMLButtonElement>(
      '[data-testid="left-panel-tab-materials"]',
    );
    const layersTab = container.querySelector<HTMLButtonElement>(
      '[data-testid="left-panel-tab-layers"]',
    );
    expect(materialsTab?.getAttribute("aria-selected")).toBe("true");
    expect(layersTab?.getAttribute("aria-selected")).toBe("false");

    layersTab?.click();
    await nextTick();

    expect(layersTab?.getAttribute("aria-selected")).toBe("true");
    expect(
      [...container.querySelectorAll<HTMLElement>('[data-testid="layer-item"]')].map(
        (item) => item.dataset.nodeId,
      ),
    ).toEqual(["front", "back"]);
  });

  it("filters layers by name and identifies unnamed and hidden canvas objects", async () => {
    const { container } = mountPanel({
      nodes: [
        buildNode("pump", "PUMP Alpha", 3),
        buildNode("hidden", "备用设备", 2, { visible: false }),
        buildNode("unnamed", "", 1),
      ],
    });

    container.querySelector<HTMLButtonElement>('[data-testid="left-panel-tab-layers"]')?.click();
    await nextTick();

    const search = container.querySelector<HTMLInputElement>('[data-testid="layer-search"]');
    expect(search).toBeInstanceOf(HTMLInputElement);
    if (!search) throw new Error("Missing layer search");
    search.value = "  pump  ";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();
    expect(
      [...container.querySelectorAll<HTMLElement>('[data-testid="layer-item"]')].map(
        (item) => item.dataset.nodeId,
      ),
    ).toEqual(["pump"]);

    search.value = "";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();
    expect(container.querySelector<HTMLElement>('[data-node-id="unnamed"]')?.textContent).toContain(
      "未命名对象",
    );
    expect(
      container
        .querySelector<HTMLElement>('[data-node-id="hidden"] [data-testid="layer-hidden"]')
        ?.getAttribute("aria-label"),
    ).toBe("已隐藏");

    search.value = "does-not-exist";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();
    expect(container.querySelectorAll('[data-testid="layer-item"]')).toHaveLength(0);
    expect(container.textContent).toContain("没有匹配的画布对象");
  });

  it("keeps list clicks and editor selection changes in sync", async () => {
    const { container, store } = mountPanel({
      nodes: [buildNode("first", "设备一", 2), buildNode("second", "设备二", 1)],
    });
    container.querySelector<HTMLButtonElement>('[data-testid="left-panel-tab-layers"]')?.click();
    await nextTick();

    const first = container.querySelector<HTMLElement>('[data-node-id="first"]');
    const second = container.querySelector<HTMLElement>('[data-node-id="second"]');
    first?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await nextTick();
    expect(store.selectedNodeIds).toEqual(["first"]);
    expect(first?.getAttribute("aria-selected")).toBe("true");

    second?.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
    await nextTick();
    expect(store.selectedNodeIds).toEqual(["first", "second"]);
    expect(second?.getAttribute("aria-selected")).toBe("true");

    first?.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
    await nextTick();
    expect(store.selectedNodeIds).toEqual(["second"]);
    expect(first?.getAttribute("aria-selected")).toBe("false");

    store.setSelectedNodeIds(["first", "second"]);
    await nextTick();
    expect(first?.getAttribute("aria-selected")).toBe("true");
    expect(second?.getAttribute("aria-selected")).toBe("true");
  });

  it("keeps layer browsing available without changing selection in readonly mode", async () => {
    const { container, store } = mountPanel({
      editable: false,
      nodes: [buildNode("readonly", "只读设备", 1)],
    });
    container.querySelector<HTMLButtonElement>('[data-testid="left-panel-tab-layers"]')?.click();
    await nextTick();

    const item = container.querySelector<HTMLButtonElement>('[data-node-id="readonly"]');
    expect(item?.disabled).toBe(true);
    item?.click();
    await nextTick();
    expect(store.selectedNodeIds).toEqual([]);

    const search = container.querySelector<HTMLInputElement>('[data-testid="layer-search"]');
    if (!search) throw new Error("Missing layer search");
    search.value = "只读";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();
    expect(container.querySelectorAll('[data-testid="layer-item"]')).toHaveLength(1);
  });

  it("scrolls a single selected layer into view only while the layers tab is visible", async () => {
    const scrollIntoView = vi.fn();
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    try {
      const { container, store } = mountPanel({
        nodes: [buildNode("first", "设备一", 2), buildNode("second", "设备二", 1)],
      });

      store.setSelectedNodeIds(["first"]);
      await nextTick();
      await nextTick();
      expect(scrollIntoView).not.toHaveBeenCalled();

      container.querySelector<HTMLButtonElement>('[data-testid="left-panel-tab-layers"]')?.click();
      await nextTick();
      await nextTick();
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });

      scrollIntoView.mockClear();
      store.setSelectedNodeIds(["second"]);
      await nextTick();
      await nextTick();
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });

      scrollIntoView.mockClear();
      store.setSelectedNodeIds(["first", "second"]);
      await nextTick();
      await nextTick();
      expect(scrollIntoView).not.toHaveBeenCalled();
    } finally {
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
    }
  });
});

import {
  verifySvgImport,
  verifySvgAuthoring,
} from "../../../editor-core/src/__tests__/svgImportFixture";
it("confirms SVG materials in edit mode only and undoes placement", async () => {
  expect(
    mountPanel({ nodes: [], editable: false }).container.querySelector("[name=svgFile]"),
  ).toBeNull();
  const { container, store } = mountPanel({ nodes: [] });
  await nextTick();
  await verifySvgImport(
    container,
    () => store.materials,
    async (action) => {
      action();
      await nextTick();
    },
  );
  expect(store.nodes[0]?.type).toBe(store.materials[0]?.type);
  store.undo();
  expect(store.nodes).toHaveLength(0);
});

it("authors a flat pump and repairs the referenced rotor on the selected instance", async () => {
  const { container, store } = mountPanel({ nodes: [] });
  await nextTick();
  await verifySvgAuthoring(
    container,
    async (action) => {
      action();
      await nextTick();
    },
    () => store.nodes[0]!,
  );
});
