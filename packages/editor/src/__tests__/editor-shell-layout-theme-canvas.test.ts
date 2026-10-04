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

async function mountDatasetShell() {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = createEditorStore(`dataset-contract-${crypto.randomUUID()}`)();
  createStageMock.mockReturnValue(createStageHandle());
  const container = document.createElement("div");
  document.body.append(container);
  const state = reactive<{ mode: EditorModeType; layout: EditorLayoutType }>({
    mode: EditorMode.EDIT,
    layout: EditorLayout.FULL,
  });
  const app = createApp({ render: () => h(EditorShell, { storeId: store.$id, ...state }) });
  let disposed = false;
  app.use(pinia);
  app.mount(container);
  await nextTick();
  const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!;
  const button = (name: string) =>
    [...(dialog() ?? container).querySelectorAll<HTMLButtonElement>("button")].find(
      (element) => (element.getAttribute("aria-label") ?? element.textContent?.trim()) === name,
    )!;
  const field = (name: string) => {
    const named = dialog().querySelector<HTMLInputElement>(`[aria-label="${name}"]`);
    const labeled = [...dialog().querySelectorAll("label")]
      .find(
        (element) =>
          element.textContent?.trim() === name ||
          element.firstElementChild?.textContent?.trim() === name,
      )
      ?.querySelector<HTMLInputElement>("input, select, textarea");
    if (!named && !labeled) throw new Error(`Missing field ${name}`);
    return (named ?? labeled)!;
  };
  const click = async (name: string) => {
    button(name).click();
    await nextTick();
  };
  const input = async (name: string, value: string, terminal = "blur") => {
    const element = field(name);
    element.focus();
    element.value = value;
    element.dispatchEvent(
      new Event(element instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }),
    );
    await nextTick();
    if (terminal === "blur") element.blur();
    else if (terminal !== "draft")
      element.dispatchEvent(
        new KeyboardEvent("keydown", { key: terminal, bubbles: true, cancelable: true }),
      );
    await nextTick();
    return element;
  };
  return {
    store,
    state,
    dialog,
    button,
    field,
    click,
    input,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      app.unmount();
      container.remove();
    },
  };
}

describe("EditorShell 数据源配置契约", () => {
  it("所有请求和映射字段进入真实文档，复制、排序和删除保持明确选择", async () => {
    const ui = await mountDatasetShell();
    try {
      await ui.click("数据源");
      expect(ui.dialog().textContent).toContain("暂无数据源");
      await ui.click("新增数据源");
      await ui.input("名称", "North", "Enter");
      await ui.input("URL", "https://api.test/north");
      await ui.input("keys 参数名", "points");
      await ui.input("轮询间隔（ms）", "7000");
      await ui.input("超时（ms）", "4500");
      await ui.input("JSON Body", '{"site":"north"}', "Enter");
      await ui.click("新增 Query");
      await ui.input("Query Key 1", "site");
      await ui.input("Query Value 1", "north");
      await ui.click("新增 Header");
      await ui.input("Headers Key 1", "Accept");
      await ui.input("Headers Value 1", "application/json");
      await ui.input("模式", "array");
      await ui.input("数组路径", "data.rows");
      await ui.input("键字段", "point");
      await ui.input("值字段", "reading");
      expect(ui.store.exportDocument().runtimeDatasets?.[0]).toMatchObject({
        name: "North",
        request: {
          method: "POST",
          url: "https://api.test/north",
          requiredKeysParamName: "points",
          intervalMs: 7000,
          timeoutMs: 4500,
          bodyJson: '{"site":"north"}',
          query: [{ key: "site", value: "north", enabled: true }],
          headers: [{ key: "Accept", value: "application/json", enabled: true }],
        },
        mapping: {
          mode: "array",
          arrayPath: "data.rows",
          keyField: "point",
          valueField: "reading",
        },
      });
      await ui.input("模式", "object");
      await ui.input("对象路径", "data.values");
      expect(ui.store.exportDocument().runtimeDatasets?.[0]?.mapping).toEqual({
        mode: "object",
        objectPath: "data.values",
      });
      await ui.input("方法", "GET");
      expect(ui.store.exportDocument().runtimeDatasets?.[0]?.request.method).toBe("GET");
      expect(ui.store.exportDocument().runtimeDatasets?.[0]?.request.bodyJson).toBeUndefined();
      await ui.click("复制");
      expect(ui.field("名称").value).toBe("North Copy");
      expect(ui.button("下移").disabled).toBe(true);
      await ui.click("上移");
      expect(ui.store.exportDocument().runtimeDatasets?.map((item) => item.name)).toEqual([
        "North Copy",
        "North",
      ]);
      expect(ui.button("North Copy").getAttribute("aria-pressed")).toBe("true");
      await ui.click("删除");
      expect(ui.field("名称").value).toBe("North");
      await ui.click("删除");
      expect(ui.dialog().textContent).toContain("暂无数据源");
      ui.store.undo();
      await nextTick();
      expect(ui.field("名称").value).toBe("North");
    } finally {
      ui.dispose();
    }
  });

  it("输入取消、非法值、启停及撤销重做不产生迟到的字段提交", async () => {
    const ui = await mountDatasetShell();
    try {
      await ui.click("数据源");
      await ui.click("新增数据源");
      await ui.input("名称", "Canonical");
      await ui.input("名称", "Canceled", "Escape");
      ui.field("名称").blur();
      await nextTick();
      expect(ui.field("名称").value).toBe("Canonical");
      await ui.input("名称", "   ");
      expect(ui.field("名称").value).toBe("Canonical");
      await ui.input("轮询间隔（ms）", "");
      expect(ui.field("轮询间隔（ms）").value).toBe("5000");
      const before = ui.store.exportDocument();
      const late = await ui.input("名称", "Canceled by toggle", "draft");
      const toggle = ui.field("Canonical 启用");
      toggle.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      late.blur();
      toggle.click();
      await nextTick();
      expect(ui.store.exportDocument().runtimeDatasets?.[0]).toMatchObject({
        name: "Canonical",
        enabled: false,
      });
      ui.store.undo();
      await nextTick();
      expect(ui.store.exportDocument()).toEqual(before);
      ui.store.redo();
      await nextTick();
      const undoLate = await ui.input("名称", "Undo-canceled", "draft");
      ui.store.undo();
      await nextTick();
      undoLate.blur();
      expect(ui.store.exportDocument()).toEqual(before);
      const permissionLate = await ui.input("URL", "https://never.test", "draft");
      ui.state.mode = EditorMode.PREVIEW;
      await nextTick();
      permissionLate.blur();
      expect(ui.dialog()).toBeNull();
      expect(ui.store.exportDocument()).toEqual(before);
      ui.state.mode = EditorMode.EDIT;
      ui.state.layout = EditorLayout.CANVAS_ONLY;
      await nextTick();
      await ui.click("数据源");
      expect(ui.dialog()).not.toBeNull();
      ui.state.mode = EditorMode.DISPLAY;
      await nextTick();
      expect(ui.dialog()).toBeNull();
      expect(ui.store.exportDocument()).toEqual(before);
    } finally {
      ui.dispose();
    }
  });

  it("切换目标、关闭、替换文档和卸载后，旧控件的 blur 不修改文档", async () => {
    const ui = await mountDatasetShell();
    try {
      await ui.click("数据源");
      await ui.click("新增数据源");
      await ui.input("名称", "One");
      await ui.click("新增数据源");
      await ui.input("名称", "Two");
      const switched = await ui.input("名称", "Discarded", "draft");
      await ui.click("One");
      switched.blur();
      await nextTick();
      expect(ui.field("名称").value).toBe("One");
      const before = ui.store.exportDocument();
      const closed = await ui.input("URL", "https://discarded.test", "draft");
      ui.button("关闭").dispatchEvent(new Event("pointerdown", { bubbles: true }));
      closed.blur();
      await ui.click("关闭");
      expect(ui.store.exportDocument()).toEqual(before);
      await ui.click("数据源");
      const replaced = await ui.input("名称", "Replace-canceled", "draft");
      ui.store.resetDocument(before, "test");
      await nextTick();
      replaced.blur();
      expect(ui.store.exportDocument()).toEqual(before);
      const detached = await ui.input("名称", "Unmount-canceled", "draft");
      ui.dispose();
      detached.blur();
      expect(ui.store.exportDocument()).toEqual(before);
    } finally {
      ui.dispose();
    }
  });
});

describe("EditorShell layout, theme and real canvas bridge", () => {
  it("离散操作取消名称草稿后仍修改所选数据源，且只产生一次历史项", async () => {
    const ui = await mountDatasetShell();
    try {
      await ui.click("数据源");
      await ui.click("新增数据源");
      const original = ui.store.exportDocument();
      const name = await ui.input("名称", "Canceled", "draft");
      ui.field("携带画布所需 keys").click();
      await nextTick();
      expect(ui.store.exportDocument().runtimeDatasets?.[0]).toMatchObject({
        name: "HTTP Dataset",
        request: { includeRequiredKeys: false },
      });
      name.blur();
      ui.store.undo();
      expect(ui.store.exportDocument()).toEqual(original);
    } finally {
      ui.dispose();
    }
  });
  it("通过公开壳层提交 JSON body，Enter 只产生一次可撤销修改", async () => {
    const ui = await mountDatasetShell();
    try {
      await ui.click("数据源");
      await ui.click("新增数据源");
      const body = await ui.input("JSON Body", '{"site":"north"}', "Enter");
      expect(ui.store.exportDocument().runtimeDatasets?.[0]?.request.bodyJson).toBe(
        '{"site":"north"}',
      );
      body.blur();
      ui.store.undo();
      expect(ui.store.exportDocument().runtimeDatasets?.[0]?.request.bodyJson).toBe("{}");
      ui.store.redo();
      expect(ui.store.exportDocument().runtimeDatasets?.[0]?.request.bodyJson).toBe(
        '{"site":"north"}',
      );
    } finally {
      ui.dispose();
    }
  });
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
