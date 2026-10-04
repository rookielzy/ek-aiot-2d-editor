import { createApp, nextTick, reactive, h } from "vue";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it, vi } from "vitest";

import {
  EditorSchemaVersion,
  EditorMode,
  EditorLayout,
  type EditorModeType,
  type EditorLayoutType,
  createDefaultCanvasConfig,
  type CreateStageOptions,
  type EditorDocument,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";

import EditorShell from "../app/EditorShell.vue";
import { createEditorStore } from "../stores/editor.store";

const createStageMock = vi.hoisted(() => vi.fn());

vi.mock("../canvas/createStage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../canvas/createStage")>()),
  createStage: createStageMock,
}));

function createDocument(): EditorDocument {
  const visual = {
    x: 10,
    y: 20,
    width: 40,
    height: 40,
    rotation: 0,
    zIndex: 0,
    scaleX: 1,
    scaleY: 1,
    opacity: 1,
    visible: true,
    fill: "#ffffff",
    stroke: "#0f172a",
    strokeWidth: 2,
  };
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: createDefaultCanvasConfig(),
    nodes: [
      {
        id: "device",
        type: "rect",
        name: "Device",
        visual,
        connectionPorts: [
          {
            id: "outlet",
            name: "Outlet",
            role: "outlet",
            category: "process-piping",
            position: { x: 1, y: 0.5 },
            outward: { x: 1, y: 0 },
          },
        ],
        businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
      },
      {
        id: "target",
        type: "rect",
        name: "Target",
        visual: { ...visual, x: 160 },
        connectionPorts: [
          {
            id: "inlet",
            name: "Inlet",
            role: "inlet",
            category: "process-piping",
            position: { x: 0, y: 0.5 },
            outward: { x: -1, y: 0 },
          },
        ],
        businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
      },
      {
        id: "route",
        type: "connection_route",
        name: "Route",
        visual: { ...visual, x: 50, width: 110, height: 8, strokeWidth: 4 },
        geometryData: {
          kind: "connection_route",
          connectionId: "connection",
          mode: "orthogonal",
          waypoints: [],
          points: [
            { x: 0, y: 4 },
            { x: 110, y: 4 },
          ],
          clearance: 8,
          leadLength: 16,
        },
        businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
      },
    ],
    topologicalConnections: [
      {
        id: "connection",
        source: { nodeId: "device", portId: "outlet" },
        target: { nodeId: "target", portId: "inlet" },
        routeNodeId: "route",
      },
    ],
  };
}

function createStageHandle(): StageHandle {
  return {
    stage: {} as StageHandle["stage"],
    setMode: vi.fn(),
    setTool: vi.fn(),
    setSize: vi.fn(),
    setCanvasConfig: vi.fn(),
    setSnappingConfig: vi.fn(),
    setNodes: vi.fn(),
    setTopologicalConnections: vi.fn(),
    setSelection: vi.fn(),
    setConnectionPortContext: vi.fn(),
    setConnectionPortClarification: vi.fn(),
    setConnectionPortEditTarget: vi.fn(),
    setAgentHighlights: vi.fn(),
    clearAgentHighlights: vi.fn(),
    setBindingValues: vi.fn(),
    setUiTheme: vi.fn(),
    setUiMessages: vi.fn(),
    refreshMaterialDependentNodes: vi.fn(),
    clientToWorldPoint: vi.fn(() => null),
    zoomBy: vi.fn(),
    resetView: vi.fn(),
    fitToWorld: vi.fn(),
    cancelActivePreview: vi.fn(),
    exportPng: vi.fn(async () => new Blob()),
    destroy: vi.fn(),
  };
}

describe("EditorShell layout, theme and real canvas bridge", () => {
  it("selects the loaded document and keeps shell state out of it", async () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    const pinia = createPinia();
    setActivePinia(pinia);
    const storeId = `shell-layout-${crypto.randomUUID()}`;
    const store = createEditorStore(storeId)();
    store.resetDocument(createDocument(), "test");
    const documentBefore = store.exportDocument();
    const stage = createStageHandle();
    createStageMock.mockReturnValue(stage);
    const container = document.createElement("div");
    document.body.append(container);
    const app = createApp(EditorShell, { storeId, theme: "dark", accentColor: "#087e72" });
    app.use(pinia);
    app.mount(container);
    await nextTick();
    const options = createStageMock.mock.calls[
      createStageMock.mock.calls.length - 1
    ]?.[1] as CreateStageOptions;
    options.onSelectionChange?.(["device"]);
    await nextTick();
    expect(store.selectedNodeIds).toEqual(["device"]);
    expect([...container.querySelectorAll("input")].some((input) => input.value === "Device")).toBe(
      true,
    );
    const button = (label: string) => {
      const found = container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
      if (!found) throw new Error(`Missing button ${label}`);
      return found;
    };
    button("放大").click();
    button("缩小").click();
    button("适配画布").click();
    button("重置视角").click();
    expect(stage.zoomBy).toHaveBeenCalledWith(1.05);
    expect(stage.zoomBy).toHaveBeenCalledWith(1 / 1.05);
    expect(stage.fitToWorld).toHaveBeenCalledOnce();
    expect(stage.resetView).toHaveBeenCalledOnce();
    button("资源面板").click();
    await nextTick();
    expect(button("资源面板").getAttribute("aria-expanded")).toBe("false");
    button("资源面板").click();
    await nextTick();
    expect(button("资源面板").getAttribute("aria-expanded")).toBe("true");
    const shell = container.firstElementChild as HTMLElement;
    expect(shell.dataset.ekTheme).toBe("dark");
    expect(shell.style.getPropertyValue("--ek-accent")).toBe("#087e72");
    expect(store.exportDocument()).toEqual(documentBefore);
    app.unmount();
    expect(stage.destroy).toHaveBeenCalledOnce();
  });
  it("only the active shell changes its document and restores focus after its modal", async () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    const pinia = createPinia();
    setActivePinia(pinia);
    const stores = [0, 1].map(() => {
      const store = createEditorStore(`ownership-${crypto.randomUUID()}`)();
      store.resetDocument(createDocument(), "test");
      return store;
    });
    createStageMock.mockImplementation(() => createStageHandle());
    const mounts = stores.map((store, index) => {
      const container = document.createElement("div");
      document.body.append(container);
      const state = reactive<{ mode: EditorModeType; layout: EditorLayoutType }>({
        mode: EditorMode.EDIT,
        layout: EditorLayout.FULL,
      });
      const app = createApp({
        render: () =>
          h(EditorShell, {
            storeId: store.$id,
            messages: { shell: { brand: `Editor ${index + 1}` } },
            ...state,
          }),
      });
      app.use(pinia);
      app.mount(container);
      return { app, container, state };
    });
    await nextTick();
    for (const { container } of mounts) {
      const tab = [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
        (element) => element.textContent?.trim() === "图层",
      )!;
      tab.click();
      await nextTick();
      const layer = [...container.querySelectorAll<HTMLButtonElement>('[role="option"]')].find(
        (element) => element.textContent?.includes("Device"),
      )!;
      layer.focus();
      layer.click();
      await nextTick();
    }
    const shell = document.querySelector<HTMLElement>('[role="region"][aria-label="Editor 2"]')!;
    shell.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
    await nextTick();
    expect(stores[0]!.exportDocument().nodes.map((node) => node.id)).toContain("device");
    expect(stores[1]!.exportDocument().nodes.map((node) => node.id)).not.toContain("device");
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
    await nextTick();
    expect(stores[1]!.exportDocument().nodes.map((node) => node.id)).toContain("device");
    const host = document.createElement("input");
    document.body.append(host);
    host.focus();
    const before = stores.map((store) => store.exportDocument());
    host.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
    host.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
    expect(stores.map((store) => store.exportDocument())).toEqual(before);
    const trigger = shell.querySelector<HTMLButtonElement>('button[aria-label="数据源"]')!;
    trigger.focus();
    trigger.click();
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 30));
    const dialog = document.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]');
    expect(dialog).not.toBeNull();
    expect(dialog!.contains(document.activeElement)).toBe(true);
    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Delete", bubbles: true }),
    );
    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }),
    );
    expect(stores.map((store) => store.exportDocument())).toEqual(before);
    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    trigger.click();
    await nextTick();
    mounts[1]!.state.mode = EditorMode.PREVIEW;
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(shell);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
    expect(stores.map((store) => store.exportDocument())).toEqual(before);
    mounts[1]!.state.mode = EditorMode.EDIT;
    await nextTick();
    shell.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    [...shell.querySelectorAll<HTMLButtonElement>('[role="option"]')]
      .find((element) => element.textContent?.includes("Device"))!
      .click();
    await nextTick();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await nextTick();
    expect(stores[1]!.exportDocument().nodes.find((node) => node.id === "device")!.visual.x).toBe(
      12,
    );
    mounts[1]!.app.unmount();
    mounts[1]!.container.remove();
    const firstShell = document.querySelector<HTMLElement>(
      '[role="region"][aria-label="Editor 1"]',
    )!;
    firstShell.focus();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await nextTick();
    expect(stores[0]!.exportDocument().nodes.find((node) => node.id === "device")!.visual.x).toBe(
      12,
    );
    const afterUnmount = stores.map((store) => store.exportDocument());
    host.remove();
    mounts.slice(0, 1).forEach(({ app, container }) => {
      app.unmount();
      container.remove();
    });
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
    expect(stores.map((store) => store.exportDocument())).toEqual(afterUnmount);
  });
});
