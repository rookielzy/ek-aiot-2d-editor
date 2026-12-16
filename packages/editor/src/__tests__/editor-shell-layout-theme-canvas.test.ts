import { createUuid } from "@ek-aiot/uuid";
import { createV1VisualPipeFixtureJson } from "../../../editor-core/src/headless/manualTopologyFixtures";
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
  type DataCredentialDescriptor,
  type DataRequestExecutor,
  type EditorDocument,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";

import EditorShell from "../app/EditorShell.vue";
import type {
  EditorToolbarAction,
  EditorShellContext,
  EditorShellPanels,
} from "../app/hostExtensions";
import { createEditorStore } from "../stores/editor.store";

vi.mock("../app/utils/download", () => ({ downloadJson: vi.fn(), downloadBlob: vi.fn() }));
import { downloadJson, downloadBlob } from "../app/utils/download";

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
    dataSources: {
      connections: {},
      bindings: {},
    },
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

async function mountDatasetShell(
  ruleMessages?: { show: string; hide: string },
  feedbackMessages?: { exportJsonFailedFallback: string },
  toolbarActions?: readonly EditorToolbarAction[],
  extension?: (context: EditorShellContext) => ReturnType<typeof h>,
  panels?: EditorShellPanels,
  appearance?: { locale: "zh-CN" | "en-US"; theme: "light" | "dark" },
  dataOptions?: {
    dataRequestExecutor?: DataRequestExecutor | null;
    dataCredentials?: readonly DataCredentialDescriptor[];
  },
) {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = createEditorStore(`dataset-contract-${createUuid()}`)();
  createStageMock.mockReturnValue(createStageHandle());
  const container = document.createElement("div");
  document.body.append(container);
  const state = reactive<{ mode: EditorModeType; layout: EditorLayoutType }>({
    mode: EditorMode.EDIT,
    layout: EditorLayout.FULL,
  });
  const panelState = reactive({ panels });
  const panelsChanged = vi.fn();
  const app = createApp({
    render: () =>
      h(
        EditorShell,
        {
          storeId: store.$id,
          toolbarActions,
          panels: panelState.panels,
          "onUpdate:panels": panelsChanged,
          ...appearance,
          ...dataOptions,
          ...state,
          messages:
            ruleMessages || feedbackMessages
              ? { ruleCommon: ruleMessages, feedback: feedbackMessages }
              : undefined,
        },
        extension ? { propertiesExtension: extension } : undefined,
      ),
  });
  let disposed = false;
  app.use(pinia);
  app.mount(container);
  await nextTick();
  const dialog = () => container.querySelector<HTMLElement>('dialog[role="dialog"]')!;
  const button = (name: string) =>
    [...(dialog() ?? container).querySelectorAll<HTMLButtonElement>("button")].find(
      (element) => (element.getAttribute("aria-label") ?? element.textContent?.trim()) === name,
    )!;
  const field = (name: string) => {
    const named = (dialog() ?? container).querySelector<HTMLInputElement>(`[aria-label="${name}"]`);
    const labeled = [...(dialog() ?? container).querySelectorAll("label")]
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
    container,
    state,
    panelState,
    panelsChanged,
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
  it("通过左侧数据源视图创建、编辑、复制、删除连接并支持撤销重做", async () => {
    const ui = await mountDatasetShell(
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      {
        dataCredentials: [{ ref: "cred-north", label: "North API Key", available: true }],
      },
    );
    try {
      await ui.click("数据源");
      const panel = () => ui.container.querySelector<HTMLElement>('[data-panel-view="data"]');
      expect(panel()?.textContent).toContain("还没有连接");

      await ui.click("新建连接");
      expect(ui.dialog()).not.toBeNull();
      await ui.input("连接名称", "North");
      await ui.input("服务地址", "https://api.test/north");
      await ui.input("超时（秒）", "4.5");
      await ui.input("认证方式", "api-key");
      await ui.input("凭证", "cred-north");
      await ui.input("API Key 请求头名称", "X-North-Key");
      await ui.click("添加请求头");
      const headerInputs = ui
        .dialog()
        .querySelectorAll<HTMLInputElement>(".ek-ds-header-row input");
      headerInputs[0]!.value = "Accept";
      headerInputs[0]!.dispatchEvent(new Event("input", { bubbles: true }));
      headerInputs[1]!.value = "application/json";
      headerInputs[1]!.dispatchEvent(new Event("input", { bubbles: true }));
      await nextTick();
      await ui.click("保存连接");

      const created = Object.values(ui.store.exportDocument().dataSources.connections);
      expect(created).toHaveLength(1);
      expect(created[0]).toMatchObject({
        name: "North",
        baseUrl: "https://api.test/north",
        timeoutMs: 4500,
        auth: { kind: "api-key", credentialRef: "cred-north", headerName: "X-North-Key" },
        headers: { Accept: "application/json" },
      });
      expect(
        ui.container.querySelector('[data-testid="data-sources-count-badge"]')?.textContent,
      ).toBe("1");

      await ui.click("复制 North");
      expect(Object.values(ui.store.exportDocument().dataSources.connections)).toHaveLength(2);
      expect(
        Object.values(ui.store.exportDocument().dataSources.connections).map((item) => item.name),
      ).toContain("North 副本");

      const deleteButtons = [...panel()!.querySelectorAll<HTMLButtonElement>("button")].filter(
        (el) => el.textContent?.trim() === "删除",
      );
      deleteButtons[0]!.click();
      await nextTick();
      expect(Object.values(ui.store.exportDocument().dataSources.connections)).toHaveLength(1);

      ui.store.undo();
      await nextTick();
      expect(Object.values(ui.store.exportDocument().dataSources.connections)).toHaveLength(2);
      ui.store.redo();
      await nextTick();
      expect(Object.values(ui.store.exportDocument().dataSources.connections)).toHaveLength(1);
    } finally {
      ui.dispose();
    }
  });

  it("离开编辑模式或切换布局时关闭数据源弹窗且未保存草稿不污染文档", async () => {
    const ui = await mountDatasetShell();
    try {
      const before = ui.store.exportDocument();
      await ui.click("数据源");
      await ui.click("新建连接");
      await ui.input("连接名称", "Draft Only", "draft");
      expect(ui.dialog()).not.toBeNull();
      ui.state.mode = EditorMode.PREVIEW;
      await nextTick();
      expect(ui.dialog()).toBeNull();
      expect(ui.container.querySelector('[data-panel-view="data"]')).toBeNull();
      expect(ui.store.exportDocument()).toEqual(before);

      ui.state.mode = EditorMode.EDIT;
      ui.state.layout = EditorLayout.CANVAS_ONLY;
      await nextTick();
      await ui.click("数据源");
      expect(ui.container.querySelector('[data-panel-view="data"]')).not.toBeNull();
      await ui.click("新建连接");
      expect(ui.dialog()).not.toBeNull();

      ui.state.mode = EditorMode.DISPLAY;
      await nextTick();
      expect(ui.dialog()).toBeNull();
      expect(ui.container.querySelector('[data-panel-view="data"]')).toBeNull();
      expect(ui.store.exportDocument()).toEqual(before);
    } finally {
      ui.dispose();
    }
  });
});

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
    const storeId = `shell-layout-${createUuid()}`;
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
      const store = createEditorStore(`ownership-${createUuid()}`)();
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
    const dataSourcesButton = shell.querySelector<HTMLButtonElement>(
      'button[aria-label="数据源"]',
    )!;
    dataSourcesButton.click();
    await nextTick();
    const trigger = shell.querySelector<HTMLButtonElement>("[data-ds-new-button]")!;
    trigger.focus();
    trigger.click();
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 30));
    const dialog = shell.querySelector<HTMLElement>('dialog[role="dialog"][aria-modal="true"]');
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
    expect(shell.querySelector('dialog[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    trigger.click();
    await nextTick();
    mounts[1]!.state.mode = EditorMode.PREVIEW;
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(shell.querySelector('dialog[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(shell);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
    expect(stores.map((store) => store.exportDocument())).toEqual(before);
    mounts[1]!.state.mode = EditorMode.EDIT;
    await nextTick();
    shell.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    const layersTab = [...shell.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
      (element) => element.textContent?.trim() === "图层",
    )!;
    layersTab.click();
    await nextTick();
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

describe("公开壳层数据源接口测试会话", () => {
  it("支持标准接口测试、会话覆盖参数不写入文档、取消旧请求与错误诊断", async () => {
    let callCount = 0;
    const executor = vi.fn<DataRequestExecutor>(async (request) => {
      callCount++;
      if (callCount === 1) {
        return {
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([{ deviceId: "pump-1", deviceName: "1号泵" }]),
          headers: { "content-type": "application/json" },
        };
      }
      if (callCount === 2) {
        return {
          status: 503,
          contentType: "text/plain",
          body: "unavailable",
          headers: { "content-type": "text/plain" },
        };
      }
      throw new Error(`network failure for ${request.url}`);
    });
    const ui = await mountDatasetShell(
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { dataRequestExecutor: executor },
    );
    try {
      await ui.click("数据源");
      await ui.click("新建连接");
      await ui.input("连接名称", "Plant API");
      await ui.input("服务地址", "https://api.test/iot");
      await ui.click("保存连接");

      await ui.click("配置 Plant API 的设备列表接口");
      expect(ui.dialog()).not.toBeNull();
      await ui.input("请求路径", "/devices");
      await ui.click("添加参数");
      await ui.input("参数 1 名称", "site");
      await ui.click("保存接口");

      const canonical = ui.store.exportDocument();
      const sessionCheckbox = ui.field("覆盖参数 1");
      sessionCheckbox.checked = true;
      sessionCheckbox.dispatchEvent(new Event("change", { bubbles: true }));
      await nextTick();
      await ui.input("参数 1 测试值", "north");
      expect(ui.store.exportDocument()).toEqual(canonical);

      await ui.click("运行请求");
      await new Promise((resolve) => setTimeout(resolve, 0));
      await nextTick();
      expect(executor).toHaveBeenCalledTimes(1);
      expect(executor.mock.calls[0]![0].url).toBe("https://api.test/iot/devices?site=north");
      expect(ui.dialog().textContent).toContain("1 条记录");
      expect(ui.dialog().textContent).toContain("仅当前会话");
      expect(ui.dialog().textContent).toContain("pump-1");

      await ui.click("运行请求");
      await new Promise((resolve) => setTimeout(resolve, 0));
      await nextTick();
      expect(ui.dialog().textContent).toContain("服务返回 HTTP 503");

      await ui.click("运行请求");
      await new Promise((resolve) => setTimeout(resolve, 0));
      await nextTick();
      expect(ui.dialog().textContent).toContain("请求失败");
    } finally {
      ui.dispose();
    }
  });
});

it("searches localized materials without changing the document", async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = createEditorStore(`resources-${createUuid()}`)();
  const stage = createStageHandle();
  createStageMock.mockReturnValue(stage);
  const container = document.createElement("div");
  document.body.append(container);
  const app = createApp(EditorShell, { storeId: store.$id, locale: "en-US" });
  app.use(pinia);
  app.mount(container);
  await nextTick();
  try {
    const before = store.exportDocument();
    const search = container.querySelector<HTMLInputElement>(
      'input[aria-label="Search materials"]',
    );
    expect(search).not.toBeNull();
    search!.value = "  RECTANGLE  ";
    search!.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();
    expect(
      [...container.querySelectorAll('[draggable="true"]')].map((e) =>
        e.getAttribute("aria-label"),
      ),
    ).toEqual(["Rectangle"]);
    search!.value = "unmatched";
    search!.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();
    expect(container.textContent).toContain("No matching materials");
    expect(store.exportDocument()).toEqual(before);
  } finally {
    app.unmount();
    container.remove();
  }
});

it.each(["append", "replace"] as const)(
  "creates undoable host materials through the shell (%s)",
  async (materialMergeStrategy) => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = createEditorStore(`material-drop-${createUuid()}`)();
    store.resetDocument(createDocument(), "test");
    const stage = createStageHandle();
    vi.mocked(stage.clientToWorldPoint).mockReturnValue({ x: 300, y: 220 });
    createStageMock.mockReturnValue(stage);
    const container = document.createElement("div");
    document.body.append(container);
    const app = createApp(EditorShell, {
      storeId: store.$id,
      materialMergeStrategy,
      materials: [
        {
          type: "rect",
          name: "Host rectangle",
          category: "sensor",
          thumbnail: "",
          defaultVisual: { width: 80, height: 60, renderType: "rect" },
        },
        {
          type: "host_sensor",
          name: "Host sensor",
          category: "sensor",
          thumbnail: "",
          defaultVisual: { width: 40, height: 40, renderType: "rect" },
        },
      ],
    });
    app.use(pinia);
    app.mount(container);
    await nextTick();
    const settle = async (action: () => void) => {
      action();
      await nextTick();
    };
    const getDocument = () => store.exportDocument();
    const selection = () => [...store.selectedNodeIds];
    const history = () => store.getResolvedHistoryTargets();
    const undo = () => store.undo();
    const redo = () => store.redo();
    const canvas = createStageMock.mock.calls.slice(-1)[0]![0] as HTMLElement;
    try {
      const before = getDocument();
      const cards = () => [...container.querySelectorAll<HTMLElement>('[draggable="true"]')];
      expect(cards().filter((e) => e.getAttribute("aria-label") === "Host rectangle")).toHaveLength(
        1,
      );
      expect(cards().some((e) => e.getAttribute("aria-label") === "矩形")).toBe(false);
      expect(cards().some((e) => e.getAttribute("aria-label") === "圆形")).toBe(
        materialMergeStrategy === "append",
      );
      const data = new Map<string, string>();
      const dataTransfer = {
        setData: (key: string, value: string) => data.set(key, value),
        getData: (key: string) => data.get(key) ?? "",
        effectAllowed: "none",
      };
      const drag = (target: HTMLElement, type: string) => {
        const event = new MouseEvent(type, {
          bubbles: true,
          cancelable: true,
          clientX: 500,
          clientY: 400,
        });
        Object.defineProperty(event, "dataTransfer", { value: dataTransfer });
        target.dispatchEvent(event);
      };
      const drop = async () => {
        await settle(() =>
          drag(
            cards().find((e) => e.getAttribute("aria-label") === "Host rectangle")!,
            "dragstart",
          ),
        );
        await settle(() => drag(canvas, "drop"));
        await settle(() =>
          drag(cards().find((e) => e.getAttribute("aria-label") === "Host rectangle")!, "dragend"),
        );
      };
      await drop();
      const added = getDocument().nodes.slice(-1)[0]!;
      expect(getDocument().nodes).toHaveLength(before.nodes.length + 1);
      expect(added.type).toBe("rect");
      expect(added.visual).toMatchObject({ x: 260, y: 190, width: 80, height: 60 });
      expect(selection()).toEqual([added.id]);
      expect(history().undoTarget?.commandType).toBe("node.add-from-material");
      await settle(undo);
      expect(getDocument()).toEqual(before);
      await settle(redo);
      expect(getDocument().nodes.slice(-1)[0]?.id).toBe(added.id);
      const resourceButton = container.querySelector<HTMLButtonElement>(
        'button[aria-label="资源面板"]',
      )!;
      await settle(() => resourceButton.click());
      await settle(() => resourceButton.click());
      await drop();
      expect(getDocument().nodes).toHaveLength(before.nodes.length + 2);
      await settle(() =>
        [...container.querySelectorAll<HTMLElement>('[role="tab"]')]
          .find((e) => e.textContent?.trim() === "图层")!
          .click(),
      );
      const options = [...container.querySelectorAll<HTMLButtonElement>('[role="option"]')];
      await settle(() => options[0]!.click());
      await settle(() =>
        options[1]!.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true })),
      );
      expect(selection()).toHaveLength(2);
      expect(options.slice(0, 2).map((e) => e.getAttribute("aria-selected"))).toEqual([
        "true",
        "true",
      ]);
      await settle(() =>
        options[0]!.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true })),
      );
      expect(selection()).toHaveLength(1);
      const search = container.querySelector<HTMLInputElement>('input[aria-label="搜索画布对象"]')!;
      await settle(() => {
        search.value = "Host rectangle";
        search.dispatchEvent(new Event("input", { bubbles: true }));
      });
      expect(container.querySelectorAll('[role="option"]')).toHaveLength(2);
      await settle(() => {
        search.value = "unmatched";
        search.dispatchEvent(new Event("input", { bubbles: true }));
      });
      expect(container.textContent).toContain("没有匹配的画布对象");
    } finally {
      app.unmount();
      container.remove();
    }
  },
);

it.each(["edit", "preview", "display"] as const)(
  "explains empty/missing materials and protects creation (%s)",
  async (mode) => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = createEditorStore(`missing-material-${createUuid()}`)();
    const doc = createDocument();
    doc.nodes[0]!.type = "missing-material";
    store.resetDocument(doc, "test");
    const stage = createStageHandle();
    vi.mocked(stage.clientToWorldPoint).mockReturnValue({ x: 300, y: 220 });
    createStageMock.mockReturnValue(stage);
    const container = document.createElement("div");
    document.body.append(container);
    const app = createApp(EditorShell, {
      storeId: store.$id,
      materials: [],
      materialMergeStrategy: "replace",
      mode,
      layout: "full",
    });
    app.use(pinia);
    app.mount(container);
    await nextTick();
    const settle = async (action: () => void) => {
      action();
      await nextTick();
    };
    const getDocument = () => store.exportDocument();
    const selection = () => [...store.selectedNodeIds];
    const canvas = createStageMock.mock.calls.slice(-1)[0]![0] as HTMLElement;
    try {
      expect(container.textContent).toContain("暂无可用物料");
      await settle(() =>
        [...container.querySelectorAll<HTMLElement>('[role="tab"]')]
          .find((e) => e.textContent?.trim() === "图层")!
          .click(),
      );
      const missing = [...container.querySelectorAll<HTMLButtonElement>('[role="option"]')].find(
        (e) => e.textContent?.includes("未知类型"),
      )!;
      expect(missing).toBeDefined();
      expect(missing.disabled).toBe(mode !== "edit");
      await settle(() => missing.click());
      expect(selection()).toHaveLength(mode === "edit" ? 1 : 0);
      const before = getDocument();
      const event = new MouseEvent("drop", {
        bubbles: true,
        cancelable: true,
        clientX: 300,
        clientY: 220,
      });
      Object.defineProperty(event, "dataTransfer", { value: { getData: () => "rect" } });
      await settle(() => canvas.dispatchEvent(event));
      expect(getDocument()).toEqual(before);
      await settle(() =>
        store.resetDocument({ ...createDocument(), nodes: [], topologicalConnections: [] }, "test"),
      );
      expect(container.textContent).toContain("画布中暂无对象");
    } finally {
      app.unmount();
      container.remove();
    }
  },
);

it("edits appearance through the public shell with undo and rejects empty opacity", async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = createEditorStore(`properties-${createUuid()}`)();
  store.resetDocument(createDocument(), "test");
  createStageMock.mockReturnValue(createStageHandle());
  const container = document.createElement("div");
  document.body.append(container);
  const app = createApp(EditorShell, { storeId: store.$id });
  app.use(pinia);
  app.mount(container);
  await nextTick();
  const field = (name: string) =>
    [...container.querySelectorAll("label")]
      .filter((e) => e.firstElementChild?.textContent?.trim() === name)[0]!
      .querySelector<HTMLInputElement>("input")!;
  const edit = async (input: HTMLInputElement, value: string) => {
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();
    input.dispatchEvent(new Event("blur"));
    await nextTick();
  };
  try {
    store.setSelectedNodeIds(["device"]);
    await nextTick();
    await edit(field("透明度"), "0.45");
    expect(store.exportDocument().nodes[0]!.visual.opacity).toBe(0.45);
    store.undo();
    await nextTick();
    expect(store.exportDocument().nodes[0]!.visual.opacity).toBe(1);
    store.redo();
    await nextTick();
    await edit(field("透明度"), "");
    expect(store.exportDocument().nodes[0]!.visual.opacity).toBe(0.45);
    expect(field("透明度").value).toBe("0.45");
    const fill = field("填充");
    fill.value = "#225588";
    fill.dispatchEvent(new Event("input", { bubbles: true }));
    expect(store.exportDocument().nodes[0]!.visual.fill).toBe("#ffffff");
    fill.dispatchEvent(new Event("change", { bubbles: true }));
    await nextTick();
    expect(store.exportDocument().nodes[0]!.visual.fill).toBe("#225588");
    field("边框").click();
    await nextTick();
    expect(store.exportDocument().nodes[0]!.visual.strokeWidth).toBe(0);
    const stroke = field("边框色");
    stroke.value = "#224466";
    stroke.dispatchEvent(new Event("input", { bubbles: true }));
    expect(store.exportDocument().nodes[0]!.visual.strokeWidth).toBe(0);
    stroke.dispatchEvent(new Event("change", { bubbles: true }));
    await nextTick();
    expect(store.exportDocument().nodes[0]!.visual).toMatchObject({
      stroke: "#224466",
      strokeWidth: 2,
    });
    const visible = field("显示");
    visible.click();
    await nextTick();
    expect(store.exportDocument().nodes[0]!.visual.visible).toBe(false);
  } finally {
    app.unmount();
    container.remove();
  }
});

it("groups canvas and selected properties and disables unavailable batch actions", async () => {
  const ui = await mountDatasetShell();
  const button = (name: string) =>
    [...ui.container.querySelectorAll<HTMLButtonElement>("button")].find(
      (e) => e.textContent?.trim() === name,
    )!;
  try {
    const doc = createDocument();
    doc.nodes = doc.nodes.slice(0, 2);
    doc.topologicalConnections = [];
    doc.nodes[1]!.visual.zIndex = 1;
    ui.store.resetDocument(doc, "test");
    await nextTick();
    expect(ui.container.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe(
      "物料",
    );
    expect(
      [...ui.container.querySelectorAll('[role="tab"]')].some((e) => e.textContent === "画布设置"),
    ).toBe(true);
    ui.store.setSelectedNodeIds(["device", "target"]);
    await nextTick();
    expect(button("水平间距").disabled).toBe(true);
    expect(button("置顶").disabled).toBe(true);
    expect(button("置底").disabled).toBe(true);
    button("左").click();
    await nextTick();
    expect(ui.store.exportDocument().nodes.map((n) => n.visual.x)).toEqual([10, 10]);
    ui.store.undo();
    await nextTick();
    expect(ui.store.exportDocument().nodes.map((n) => n.visual.x)).toEqual([10, 160]);
    button("隐藏").click();
    await nextTick();
    expect(ui.store.exportDocument().nodes.every((n) => !n.visual.visible)).toBe(true);
    expect(button("隐藏").disabled).toBe(true);
  } finally {
    ui.dispose();
  }
});

it("keeps geometry and identity drafts on their original selection", async () => {
  const ui = await mountDatasetShell();
  try {
    const doc = createDocument();
    doc.nodes = doc.nodes.slice(0, 2);
    doc.topologicalConnections = [];
    ui.store.resetDocument(doc, "test");
    ui.store.setSelectedNodeIds(["device"]);
    await nextTick();
    await ui.input("名称", "Renamed", "Enter");
    expect(ui.store.exportDocument().nodes[0]!.name).toBe("Renamed");
    await ui.input("X", "75", "Enter");
    await ui.input("W", "100", "Enter");
    await ui.input("角度", "30", "Enter");
    expect(ui.store.exportDocument().nodes[0]!.visual).toMatchObject({
      x: 75,
      width: 100,
      height: 40,
      rotation: 30,
    });
    ui.store.undo();
    await nextTick();
    expect(ui.store.exportDocument().nodes[0]!.visual.rotation).toBe(0);
    ui.store.redo();
    await nextTick();
    const x = await ui.input("X", "999", "draft");
    ui.store.setSelectedNodeIds(["target"]);
    await nextTick();
    x.dispatchEvent(new Event("blur"));
    await nextTick();
    expect(ui.store.exportDocument().nodes.map((n) => n.visual.x)).toEqual([75, 160]);
    expect(ui.field("X").value).toBe("160");
    await ui.input("名称", "Discarded", "Escape");
    expect(ui.store.exportDocument().nodes[1]!.name).toBe("Target");
    ui.state.mode = "preview";
    await nextTick();
    expect(ui.field("X").disabled).toBe(true);
    expect(ui.field("名称").disabled).toBe(true);
  } finally {
    ui.dispose();
  }
});

it("matches sizes, distributes rotated objects and preserves internal layer order", async () => {
  const ui = await mountDatasetShell();
  try {
    const doc = createDocument();
    doc.topologicalConnections = [];
    doc.nodes = [0, 1, 2, 3].map((i) => ({
      ...structuredClone(doc.nodes[0]!),
      id: `n${i}`,
      visual: {
        ...doc.nodes[0]!.visual,
        x: [10, 160, 400, 600][i]!,
        width: i === 1 ? 80 : 40,
        rotation: i === 1 ? 30 : 0,
        zIndex: i,
      },
    }));
    ui.store.resetDocument(doc, "test");
    ui.store.setSelectedNodeIds(["n0", "n1", "n2"]);
    await nextTick();
    await ui.click("水平间距");
    expect(ui.store.exportDocument().nodes.map((n) => n.visual.x)).toEqual([10, 185, 400, 600]);
    ui.store.undo();
    await nextTick();
    await ui.click("等宽");
    expect(ui.store.exportDocument().nodes.map((n) => n.visual.width)).toEqual([80, 80, 80, 40]);
    ui.store.undo();
    await nextTick();
    ui.store.setSelectedNodeIds(["n0", "n1"]);
    await nextTick();
    await ui.click("置顶");
    expect(ui.store.exportDocument().nodes.map((n) => n.visual.zIndex)).toEqual([2, 3, 0, 1]);
    expect(ui.button("置顶").disabled).toBe(true);
    ui.store.undo();
    await nextTick();
    expect(ui.store.exportDocument().nodes.map((n) => n.visual.zIndex)).toEqual([0, 1, 2, 3]);
  } finally {
    ui.dispose();
  }
});

it("shows only applicable fields and preserves the circle ratio", async () => {
  const ui = await mountDatasetShell();
  try {
    const doc = createDocument();
    doc.nodes[0]!.type = "circle";
    ui.store.resetDocument(doc, "test");
    ui.store.setSelectedNodeIds(["device"]);
    await nextTick();
    expect(ui.container.textContent).toContain("保持比例：锁定");
    await ui.input("W", "96", "Enter");
    expect(ui.store.exportDocument().nodes[0]!.visual).toMatchObject({ width: 96, height: 96 });
    ui.store.undo();
    await nextTick();
    expect(ui.store.exportDocument().nodes[0]!.visual).toMatchObject({ width: 40, height: 40 });
    ui.store.setSelectedNodeIds(["route"]);
    await nextTick();
    expect(ui.container.textContent).toContain("连接路径");
    expect(ui.container.querySelector('section[aria-label="几何"]')).toBeNull();
    expect(ui.container.querySelector('section[aria-label="外观"]')).toBeNull();
    const missing = createDocument();
    missing.nodes[0]!.type = "missing-material";
    ui.store.resetDocument(missing, "test");
    ui.store.setSelectedNodeIds(["device"]);
    await nextTick();
    expect(ui.container.textContent).toContain("missing-material");
    expect(ui.container.querySelector('input[type="color"]')).toBeNull();
    expect(ui.field("名称").value).toBe("Device");
    ui.store.setSelectedNodeIds([]);
    await nextTick();
    const tab = [...ui.container.querySelectorAll('[role="tab"]')].find(
      (e) => e.textContent === "属性",
    )!;
    tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    await nextTick();
    expect(ui.container.textContent).toContain("请选择一个图元");
  } finally {
    ui.dispose();
  }
});

it("commits device points through the public shell and cancels point drafts on undo", async () => {
  const { store, container, dispose, state } = await mountDatasetShell();
  const field = (name: string) =>
    [
      ...(name.startsWith("设备")
        ? container
        : container.querySelector('[aria-label="动态测点挂载"]')!
      ).querySelectorAll("label"),
    ]
      .find((e) => e.firstElementChild?.textContent?.trim() === name)!
      .querySelector<HTMLInputElement>("input")!;
  const button = (name: string) =>
    [
      ...(name === "删除"
        ? container.querySelector('[aria-label="动态测点挂载"]')!
        : container
      ).querySelectorAll<HTMLButtonElement>("button"),
    ].find((e) => e.textContent?.trim() === name)!;
  const edit = async (name: string, value: string, terminal = "Enter") => {
    const input = field(name);
    input.focus();
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();
    if (terminal !== "draft")
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: terminal, bubbles: true, cancelable: true }),
      );
    await nextTick();
    return input;
  };
  try {
    store.resetDocument(createDocument(), "test");
    store.setSelectedNodeIds(["device"]);
    await nextTick();
    expect(button("新增测点").disabled).toBe(true);
    await edit("设备 ID", " probe ");
    await edit("设备名称", " Probe ");
    expect(store.exportDocument().nodes[0]!.businessData.deviceInfo).toEqual({
      isBound: true,
      deviceId: "probe",
      deviceName: "Probe",
    });
    button("新增测点").click();
    await nextTick();
    const manualAddition = container.querySelector<HTMLInputElement>(
      '[aria-label="动态测点挂载"] details input',
    )!;
    manualAddition.value = "temperature";
    manualAddition.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();
    button("确认新增").click();
    await nextTick();
    await edit("测点名称", "Temperature");
    await edit("单位", "°C");
    await edit("前缀", "T=");
    await edit("精度", "2");
    const point = () => store.exportDocument().nodes[0]!.businessData.dataBindings[0]!;
    expect(point().format).toMatchObject({ unit: "°C", precision: 2, prefix: "T=" });
    const old = await edit("测点名称", "Discarded", "draft");
    store.undo();
    await nextTick();
    old.dispatchEvent(new Event("blur"));
    await nextTick();
    expect(point().propertyName).toBe("Temperature");
    expect(point().format.precision).toBe(1);
    await edit("精度", "");
    expect(point().format.precision).toBe(1);
    button("删除").click();
    await nextTick();
    expect(store.exportDocument().nodes[0]!.businessData.dataBindings).toHaveLength(0);
    store.undo();
    await nextTick();
    expect(point().propertyId).toBe("temperature");
    for (const [name, value] of [
      ["X", "12"],
      ["Y", "-30"],
      ["字号", "18"],
      ["字体", "Verdana"],
      ["后缀", "!"],
    ])
      await edit(name!, value!);
    const align = container.querySelector<HTMLSelectElement>('[aria-label="动态测点挂载"] select')!;
    align.value = "right";
    align.dispatchEvent(new Event("change", { bubbles: true }));
    await nextTick();
    expect(point().relativeVisual).toMatchObject({
      x: 12,
      y: -30,
      fontSize: 18,
      fontFamily: "Verdana",
      align: "right",
      visible: true,
    });
    expect(point().format.suffix).toBe("!");
    const color = await edit("颜色", "#224466", "draft");
    expect(point().relativeVisual.fill).toBe("#0f172a");
    color.dispatchEvent(new Event("change", { bubbles: true }));
    await nextTick();
    expect(point().relativeVisual.fill).toBe("#224466");
    const oldName = await edit("测点名称", "Wrong target", "draft");
    store.setSelectedNodeIds(["target"]);
    await nextTick();
    oldName.dispatchEvent(new Event("blur"));
    await nextTick();
    expect(point().propertyName).toBe("Temperature");
    expect(store.exportDocument().nodes[1]!.businessData.dataBindings).toHaveLength(0);
    store.setSelectedNodeIds(["device"]);
    await nextTick();
    await edit("设备 ID", "");
    expect(button("新增测点").disabled).toBe(true);
    expect(field("测点名称").disabled).toBe(true);
    expect(point().propertyId).toBe("temperature");
    store.undo();
    await nextTick();
    state.mode = EditorMode.PREVIEW;
    await nextTick();
    expect(field("设备 ID").disabled).toBe(true);
    expect(button("新增测点").disabled).toBe(true);
  } finally {
    dispose();
  }
});

it("configures all runtime targets through the public shell with matching draft and history semantics", async () => {
  const { store, container, state, dispose, input } = await mountDatasetShell({
    show: "Shown",
    hide: "Hidden",
  });
  store.resetDocument(createDocument(), "test");
  const run = async (action: () => void) => {
    action();
    await nextTick();
  };
  const select = async (ids: string[]) => run(() => store.setSelectedNodeIds(ids));
  const bind = async () => {
    await input("设备 ID", "probe", "Enter");
  };
  const undo = async () => run(() => store.undo());
  const preview = async () =>
    run(() => {
      state.mode = EditorMode.PREVIEW;
    });
  const replaceWithText = async () =>
    run(() => {
      const document = createDocument();
      document.nodes[0]!.type = "text_single";
      store.resetDocument(document, "test");
      store.setSelectedNodeIds(["device"]);
    });
  const disposeShell = async () => dispose();
  const edit = async (target: string, name: string, value: string, terminal = "Enter") => {
    const element = field(target, name);
    element.focus();
    element.value = value;
    element.dispatchEvent(
      new Event(element instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }),
    );
    await nextTick();
    if (terminal !== "draft")
      element.dispatchEvent(
        new KeyboardEvent("keydown", { key: terminal, bubbles: true, cancelable: true }),
      );
    await nextTick();
    return element;
  };

  const region = (name: string) => {
    const found = container.querySelector<HTMLElement>(`[role="region"][aria-label="${name}"]`);
    if (!found) throw new Error(`Missing rule region ${name}`);
    return found;
  };
  const field = (target: string, name: string) => {
    const found = region(target).querySelector<HTMLInputElement | HTMLSelectElement>(
      `[aria-label="${name}"]`,
    );
    if (!found) throw new Error(`Missing ${target} field ${name}`);
    return found;
  };
  const rule = (target: string) =>
    store
      .exportDocument()
      .nodes[0]!.runtimeStyle?.visualRules?.find((item) => item.target === target);
  const addCase = async (target: string) => {
    const button = [...region(target).querySelectorAll("button")].find(
      (e) => e.textContent?.trim() === "新增",
    )!;
    await run(() => button.click());
  };
  try {
    await select(["device"]);
    expect(field("填充", "填充").disabled).toBe(true);
    await bind();
    for (const target of ["填充", "描边", "透明度", "显示", "闪烁"]) {
      await run(() => field(target, target).click());
      expect(region(target).textContent).toContain("暂无条件");
      await edit(target, "测点标识", target === "透明度" ? "temperature" : "alarm");
    }
    expect(field("显示", "测点标识").value).toBe("alarm");
    await edit("填充", "模式", "boolean");
    expect(rule("fill")?.cases).toEqual([
      { when: true, value: "#22c55e" },
      { when: false, value: "#ef4444" },
    ]);
    await edit("显示", "模式", "boolean");
    expect([...field("显示", "假").querySelectorAll("option")].map((e) => e.textContent)).toEqual([
      "Shown",
      "Hidden",
    ]);
    await edit("显示", "假", "show");
    expect(rule("visible")?.cases[1]?.value).toBe(true);
    await edit("描边", "模式", "enum");
    await addCase("描边");
    await edit("描边", "条件 1", "running");
    expect(rule("stroke")?.cases).toEqual([{ when: "running", value: "#22c55e" }]);
    await edit("透明度", "模式", "threshold");
    await addCase("透明度");
    await edit("透明度", "最小值 1", "10");
    await edit("透明度", "最大值 1", "20");
    await edit("透明度", "映射值 1", "0.4");
    expect(rule("opacity")?.cases).toEqual([{ when: { min: 10, max: 20 }, value: 0.4 }]);
    await edit("透明度", "映射值 1", "");
    expect(rule("opacity")?.cases[0]?.value).toBe(1);
    await undo();
    expect(rule("opacity")?.cases[0]?.value).toBe(0.4);
    await edit("闪烁", "模式", "boolean");
    await edit("闪烁", "真值暗相", "0.3");
    await edit("闪烁", "假值暗相", "");
    expect(rule("blink")?.cases).toEqual([
      { when: true, value: 0.3 },
      { when: false, value: 1 },
    ]);
    await edit("描边", "测点标识", "");
    expect(region("描边").textContent).toContain("测点标识为空则不会命中运行态值");
    await edit("描边", "测点标识", "alarm");
    await edit("描边", "模式", "boolean");
    await edit("描边", "模式", "enum");
    expect(rule("stroke")?.cases).toEqual([]);
    expect(rule("stroke")?.propertyId).toBe("alarm");
    const staleNumber = await edit("透明度", "映射值 1", "0.9", "draft");
    await undo();
    await run(() => staleNumber.dispatchEvent(new Event("blur")));
    expect(rule("opacity")?.cases[0]?.value).toBe(0.4);
    const old = await edit("填充", "测点标识", "discarded", "draft");
    await select(["target"]);
    await run(() => old.dispatchEvent(new Event("blur")));
    expect(rule("fill")?.propertyId).toBe("alarm");
    await select(["device"]);
    await preview();
    for (const target of ["填充", "描边", "透明度", "显示", "闪烁"]) {
      expect(field(target, target).disabled).toBe(true);
      expect(field(target, "测点标识").disabled).toBe(true);
    }
    await replaceWithText();
    expect(container.querySelector('[role="region"][aria-label="描边"]')).toBeNull();
    expect(field("填充", "填充").disabled).toBe(true);
  } finally {
    await disposeShell();
  }
});

it("shows routing diagnostics without changing the route or adding history", async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = createEditorStore(`route-diagnostics-${createUuid()}`)();
  const document = createDocument();
  const route = document.nodes.find((n) => n.id === "route")!;
  if (route.geometryData?.kind !== "connection_route") throw new Error("Missing route");
  route.geometryData.waypoints = [{ id: "blocked", position: { x: 30, y: 40 } }];
  store.resetDocument(document, "test");
  store.setSelectedNodeIds(["route"]);
  createStageMock.mockReturnValue(createStageHandle());
  const container = window.document.createElement("div");
  window.document.body.append(container);
  const app = createApp(EditorShell, { storeId: store.$id });
  app.use(pinia);
  app.mount(container);
  await nextTick();
  try {
    const before = store.exportDocument();
    const button = [...container.querySelectorAll("button")].find(
      (e) => e.textContent?.trim() === "重新布线",
    )!;
    button.click();
    await nextTick();
    expect(container.querySelector('[role="alert"]')?.textContent).toBeTruthy();
    expect(store.exportDocument()).toEqual(before);
    expect(store.undo().status).toBe("no-op");
  } finally {
    app.unmount();
    container.remove();
  }
});

it.each([false, true])(
  "promotes explicitly selected endpoints and preserves the pipe on routing failure (blocked=%s)",
  async (blocked) => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    const pinia = createPinia();
    setActivePinia(pinia);
    const store = createEditorStore(`promotion-${createUuid()}`)();
    const doc = createDocument();
    doc.topologicalConnections = [];
    doc.nodes = doc.nodes.filter((n) => n.id !== "route");
    doc.nodes.push({
      ...structuredClone(doc.nodes[0]!),
      id: "pipe",
      type: "pipe_path",
      name: "Visual pipe",
      connectionPorts: undefined,
      visual: { ...doc.nodes[0]!.visual, x: 50, width: 110, height: 8 },
      geometryData: {
        kind: "pipe_path",
        points: [
          { x: 0, y: 4 },
          { x: 110, y: 4 },
        ],
        cornerRadius: 8,
        dashed: true,
        arrowStart: false,
        arrowEnd: true,
      },
    });
    if (blocked)
      doc.nodes.push({
        ...structuredClone(doc.nodes[0]!),
        id: "blocker",
        connectionPorts: undefined,
        visual: { ...doc.nodes[0]!.visual, x: 54, y: -20, width: 8, height: 120 },
      });
    store.resetDocument(doc, "test");
    store.setSelectedNodeIds(["pipe"]);
    createStageMock.mockReturnValue(createStageHandle());
    const container = document.createElement("div");
    document.body.append(container);
    const app = createApp(EditorShell, { storeId: store.$id });
    app.use(pinia);
    app.mount(container);
    await nextTick();
    const button = (name: string) =>
      [...container.querySelectorAll<HTMLButtonElement>("button")].find(
        (e) => e.textContent?.trim() === name,
      )!;
    const select = async (name: string, value: string) => {
      const input = container.querySelector<HTMLSelectElement>(`select[name="promotion-${name}"]`)!;
      input.value = value;
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await nextTick();
    };
    try {
      const before = store.exportDocument();
      expect(button("升级连接").disabled).toBe(true);
      await select("source-node", "device");
      await select("source-port", "outlet");
      await select("target-node", "target");
      expect(button("升级连接").disabled).toBe(true);
      await select("target-port", "inlet");
      button("升级连接").click();
      await nextTick();
      if (blocked) {
        expect(container.querySelector('[role="alert"]')?.textContent).toBeTruthy();
        expect(store.exportDocument()).toEqual(before);
        expect(store.undo().status).toBe("no-op");
      } else {
        const promoted = store.exportDocument();
        expect(promoted.nodes.some((n) => n.id === "pipe")).toBe(false);
        expect(promoted.topologicalConnections).toMatchObject([
          {
            source: { nodeId: "device", portId: "outlet" },
            target: { nodeId: "target", portId: "inlet" },
          },
        ]);
        expect(container.textContent).not.toContain("透明度");
        button("自由").click();
        await nextTick();
        const route = store.exportDocument().nodes.find((n) => n.type === "connection_route")!;
        expect(route.geometryData).toMatchObject({ mode: "free", waypoints: [] });
        store.undo();
        await nextTick();
        expect(store.exportDocument()).toEqual(promoted);
        store.undo();
        await nextTick();
        expect(store.exportDocument()).toEqual(before);
        expect(store.undo().status).toBe("no-op");
      }
    } finally {
      app.unmount();
      container.remove();
    }
  },
);

it("edits stable port facts through the shell and retains unavailable historical values", async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = createEditorStore(`ports-${createUuid()}`)();
  const doc = createDocument();
  doc.nodes = doc.nodes.filter((n) => n.id !== "route");
  doc.topologicalConnections = [];
  const node = doc.nodes[0]!;
  node.connectionPorts![0]!.category = "legacy-category";
  node.connectionPorts![0]!.medium = "legacy-medium";
  store.resetDocument(doc, "test");
  store.setSelectedNodeIds([node.id]);
  createStageMock.mockReturnValue(createStageHandle());
  const container = document.createElement("div");
  document.body.append(container);
  const app = createApp(EditorShell, { storeId: store.$id });
  app.use(pinia);
  app.mount(container);
  await nextTick();
  const settle = async (action: () => void) => {
    action();
    await nextTick();
  };
  const exportDoc = () => store.exportDocument();
  const button = (name: string) =>
    [...container.querySelectorAll<HTMLButtonElement>("button")].find(
      (e) => e.textContent?.trim() === name,
    )!;
  try {
    await settle(() => button("编辑端口").click());
    const category = container.querySelector<HTMLSelectElement>('select[aria-label="连接类别"]')!;
    const medium = container.querySelector<HTMLSelectElement>('select[aria-label="介质"]')!;
    expect(category.selectedOptions[0]?.textContent).toContain("不可用历史值");
    expect(medium.selectedOptions[0]?.textContent).toContain("不可用历史值");
    expect(category.selectedOptions[0]?.disabled).toBe(true);
    expect(medium.selectedOptions[0]?.disabled).toBe(true);
    const id = exportDoc().nodes[0]!.connectionPorts![0]!.id;
    const input = container.querySelector<HTMLInputElement>(
      '[data-testid="connection-port-name"]',
    )!;
    const value = "Renamed port";
    await settle(() => {
      input.focus();
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });

    expect(exportDoc().nodes[0]!.connectionPorts![0]).toMatchObject({
      id,
      name: "Renamed port",
      category: "legacy-category",
      medium: "legacy-medium",
    });
    await settle(() => {
      category.value = "process-piping";
      category.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(exportDoc().nodes[0]!.connectionPorts![0]).toMatchObject({
      id,
      category: "process-piping",
      medium: "legacy-medium",
    });
  } finally {
    app.unmount();
    container.remove();
  }
});

it("commits pipe color and width through appearance commands and cancels invalid drafts", async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = createEditorStore(`pipe-style-${createUuid()}`)();
  const doc = createDocument();
  const node = {
    ...doc.nodes[2]!,
    id: "pipe",
    type: "pipe_path",
    geometryData: {
      kind: "pipe_path" as const,
      points: [
        { x: 0, y: 4 },
        { x: 110, y: 4 },
      ],
      cornerRadius: 8,
      dashed: false,
      arrowStart: false,
      arrowEnd: false,
    },
  };
  store.resetDocument({ ...doc, nodes: [node], topologicalConnections: [] }, "test");
  store.setSelectedNodeIds(["pipe"]);
  createStageMock.mockReturnValue(createStageHandle());
  const container = document.createElement("div");
  document.body.append(container);
  const app = createApp(EditorShell, { storeId: store.$id });
  app.use(pinia);
  app.mount(container);
  await nextTick();
  const field = (name: string) =>
    [...container.querySelectorAll("label")]
      .find((e) => e.firstElementChild?.textContent?.trim() === name)!
      .querySelector<HTMLInputElement>("input")!;
  try {
    const color = field("颜色");
    color.focus();
    color.value = "#225588";
    color.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();
    expect(store.exportDocument().nodes[0]!.visual.stroke).toBe("#0f172a");
    color.dispatchEvent(new Event("change", { bubbles: true }));
    await nextTick();
    expect(store.exportDocument().nodes[0]!.visual.stroke).toBe("#225588");
    const width = field("线宽");
    width.focus();
    width.value = "7";
    width.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();
    width.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await nextTick();
    expect(store.exportDocument().nodes[0]!.visual.strokeWidth).toBe(7);
    width.value = "";
    width.dispatchEvent(new Event("input", { bubbles: true }));
    width.dispatchEvent(new Event("blur"));
    await nextTick();
    expect(store.exportDocument().nodes[0]!.visual.strokeWidth).toBe(7);
    store.undo();
    await nextTick();
    expect(store.exportDocument().nodes[0]!.visual.strokeWidth).toBe(4);
    store.undo();
    await nextTick();
    expect(store.exportDocument().nodes[0]!.visual.stroke).toBe("#0f172a");
  } finally {
    app.unmount();
    container.remove();
  }
});

it.each([1, 2, 3, 4])(
  "imports v%s, edits with clipboard/history and exports through the public shell",
  async (version) => {
    const ui = await mountDatasetShell(undefined, {
      exportJsonFailedFallback: "JSON download failed",
    });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const doc = createDocument();
    doc.nodes = [doc.nodes[0]!];
    doc.topologicalConnections = [];
    const v3Doc: Record<string, unknown> = {
      schemaVersion: doc.schemaVersion,
      canvas: doc.canvas,
      nodes: doc.nodes,
      topologicalConnections: doc.topologicalConnections,
    };
    const source: Record<string, unknown> =
      version === 1
        ? JSON.parse(createV1VisualPipeFixtureJson())
        : version === 2
          ? { ...v3Doc, schemaVersion: 2 }
          : version === 3
            ? { ...v3Doc, schemaVersion: 3 }
            : { ...doc };
    const selectedId = (source.nodes as EditorDocument["nodes"])[0]!.id;
    const input = ui.container.querySelector<HTMLInputElement>('input[type="file"]')!;
    const load = async (text: string) => {
      Object.defineProperty(input, "files", {
        configurable: true,
        value: [{ text: async () => text }],
      });
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
      await nextTick();
    };
    try {
      await load(JSON.stringify(source));
      expect(ui.store.exportDocument().nodes).toHaveLength(1);
      expect(ui.store.exportDocument().schemaVersion).toBe(EditorSchemaVersion);
      expect(ui.store.exportDocument().topologicalConnections).toEqual([]);
      await load(JSON.stringify(source));
      expect(ui.container.querySelector('[role="status"]')?.textContent).toContain("导入成功");
      expect(ui.button("复制").disabled).toBe(true);
      const unavailable = ui.container.querySelector<HTMLElement>(
        '[role="note"][aria-label="请先选择图元"]',
      )!;
      unavailable.focus();
      expect(document.activeElement).toBe(unavailable);
      ui.store.setSelectedNodeIds([selectedId]);
      await nextTick();
      await ui.click("复制");
      expect(ui.button("粘贴").disabled).toBe(false);
      await ui.click("粘贴");
      expect(ui.store.exportDocument().nodes).toHaveLength(2);
      await ui.click("撤销");
      expect(ui.store.exportDocument().nodes).toHaveLength(1);
      await ui.click("重做");
      expect(ui.store.exportDocument().nodes).toHaveLength(2);
      ui.store.setSelectedNodeIds([selectedId]);
      await nextTick();
      await ui.click("删除");
      expect(ui.store.exportDocument().nodes).toHaveLength(1);
      await ui.click("撤销");
      const edited = ui.store.exportDocument();
      await ui.click("文档");
      await nextTick();
      const item = [...ui.container.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
        (element) => element.textContent?.trim() === "导出 JSON",
      )!;
      item.click();
      await nextTick();
      expect(JSON.parse(vi.mocked(downloadJson).mock.lastCall![1])).toEqual(edited);
      vi.mocked(downloadJson).mockImplementationOnce(() => {
        throw new Error("Download unavailable");
      });
      await ui.click("文档");
      await nextTick();
      [...ui.container.querySelectorAll<HTMLElement>('[role="menuitem"]')]
        .find((element) => element.textContent?.trim() === "导出 JSON")!
        .click();
      await nextTick();
      expect(ui.container.querySelector('[role="alert"]')?.textContent).toContain(
        "JSON download failed: Download unavailable",
      );
      await load("invalid json");
      expect(ui.store.exportDocument()).toEqual(edited);
      expect(ui.container.querySelector('[role="alert"]')?.textContent).toContain("导入失败");
    } finally {
      ui.dispose();
      vi.restoreAllMocks();
    }
  },
);

it("keeps tool state, display permissions and PNG pending/error feedback at the shell boundary", async () => {
  const ui = await mountDatasetShell();
  const stage = createStageMock.mock.results[createStageMock.mock.results.length - 1]!
    .value as StageHandle;
  try {
    await ui.click("管道");
    expect(ui.button("管道").getAttribute("aria-pressed")).toBe("true");
    await ui.click("编辑");
    expect(ui.button("编辑").getAttribute("aria-pressed")).toBe("true");
    await ui.click("拓扑连接");
    expect(ui.button("拓扑连接").getAttribute("aria-pressed")).toBe("true");
    ui.state.mode = EditorMode.DISPLAY;
    ui.state.layout = EditorLayout.CANVAS_ONLY;
    await nextTick();
    expect(ui.button("文档")).toBeUndefined();
    expect(ui.button("删除")).toBeUndefined();
    await ui.click("放大");
    expect(stage.zoomBy).toHaveBeenCalledWith(1.05);
    const ratio = ui.container.querySelector<HTMLSelectElement>('[aria-label="PNG 倍率"]')!;
    ratio.value = "3";
    ratio.dispatchEvent(new Event("change", { bubbles: true }));
    await nextTick();
    let resolve!: (value: Blob) => void;
    vi.mocked(stage.exportPng).mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    await ui.click("导出 PNG");
    expect(ui.button("导出 PNG").disabled).toBe(true);
    expect(ratio.disabled).toBe(true);
    const blob = new Blob(["png"], { type: "image/png" });
    resolve(blob);
    await new Promise((r) => setTimeout(r, 0));
    await nextTick();
    expect(stage.exportPng).toHaveBeenCalledWith({ pixelRatio: 3 });
    expect(downloadBlob).toHaveBeenLastCalledWith(
      expect.stringMatching(/ek-aiot-2d-editor.*\.png$/),
      blob,
    );
    expect(ui.container.querySelector('[role="status"]')?.textContent).toContain("已导出 PNG");
    vi.mocked(stage.exportPng).mockRejectedValueOnce(new Error("CORS required"));
    await ui.click("导出 PNG");
    await new Promise((r) => setTimeout(r, 0));
    await nextTick();
    expect(ui.button("导出 PNG").disabled).toBe(false);
    expect(ui.container.querySelector('[role="alert"]')?.textContent).toContain("CORS required");
  } finally {
    ui.dispose();
  }
});

describe("host toolbar contract", () => {
  it("calls the host with current selection, disables unavailable actions and respects mode", async () => {
    const invoke = vi.fn();
    const shell = await mountDatasetShell(undefined, undefined, [
      {
        id: "publish",
        label: "Host publish",
        disabled: (context) => !context.selectedNodes.length,
        onInvoke: invoke,
      },
    ]);
    try {
      expect(shell.button("Host publish").disabled).toBe(true);
      await shell.click("Host publish");
      expect(invoke).not.toHaveBeenCalled();
      shell.store.resetDocument(createDocument(), "test");
      shell.store.setSelectedNodeIds(["device"]);
      await nextTick();
      await shell.click("Host publish");
      expect(invoke).toHaveBeenCalledOnce();
      expect(invoke.mock.calls[0]![0].selectedNodes[0].id).toBe("device");
      expect(invoke.mock.calls[0]![0].editable).toBe(true);
      shell.state.mode = "preview";
      await nextTick();
      expect(shell.button("Host publish")).toBeUndefined();
    } finally {
      shell.dispose();
    }
  });
});

describe("host properties and panels contract", () => {
  it("extends default properties using real history and restores focus on a controlled hide", async () => {
    const shell = await mountDatasetShell(
      undefined,
      undefined,
      undefined,
      (context) =>
        h(
          "button",
          {
            disabled: !context.editable || !context.selectedNodes.length,
            onClick: () =>
              context.edit((store) =>
                store.setNodesName({ targetIds: context.selectedNodeIds, name: "Host name" }),
              ),
          },
          `Rename ${context.selectedNodes[0]?.name ?? "selection"}`,
        ),
      { resources: false, properties: true },
    );
    try {
      shell.store.resetDocument(createDocument(), "test");
      shell.store.setSelectedNodeIds(["device"]);
      await nextTick();
      expect(shell.button("资源面板").getAttribute("aria-expanded")).toBe("false");
      await shell.click("资源面板");
      expect(shell.panelsChanged).toHaveBeenLastCalledWith({ resources: true, properties: true });
      expect(shell.button("资源面板").getAttribute("aria-expanded")).toBe("false");
      const rename = shell.button("Rename Device");
      rename.focus();
      rename.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
      await nextTick();
      expect(shell.store.exportDocument().nodes).toHaveLength(3);
      await shell.click("Rename Device");
      expect(shell.store.exportDocument().nodes[0]!.name).toBe("Host name");
      shell.store.undo();
      await nextTick();
      expect(shell.store.exportDocument().nodes[0]!.name).toBe("Device");
      shell.button("Rename Device").focus();
      shell.panelState.panels = { resources: false, properties: false };
      await nextTick();
      expect(document.activeElement).toBe(shell.button("属性面板"));
      shell.panelState.panels = { resources: false, properties: true };
      await nextTick();
      expect(shell.button("属性面板").getAttribute("aria-expanded")).toBe("true");
      shell.state.mode = "preview";
      await nextTick();
      expect(shell.button("Rename Device").disabled).toBe(true);
    } finally {
      shell.dispose();
    }
  });
});

describe("host extension instance isolation", () => {
  it("keeps language, theme, callbacks and real edits scoped to the owning shell", async () => {
    const invoked = vi.fn();
    const actions: EditorToolbarAction[] = [
      {
        id: "inspect",
        modes: ["edit", "preview"],
        label: (context) => `${context.messages.toolbar.exportPng} ${context.theme}`,
        onInvoke: invoked,
      },
    ];
    const extension = (context: EditorShellContext) =>
      h(
        "button",
        {
          onClick: () =>
            context.edit((store) =>
              store.setNodesName({ targetIds: context.selectedNodeIds, name: "Only first" }),
            ),
        },
        `Host ${context.locale} ${context.selectedNodes.length}`,
      );
    const first = await mountDatasetShell(undefined, undefined, actions, extension, undefined, {
      locale: "zh-CN",
      theme: "light",
    });
    const second = await mountDatasetShell(undefined, undefined, actions, extension, undefined, {
      locale: "en-US",
      theme: "dark",
    });
    try {
      for (const shell of [first, second]) {
        shell.store.resetDocument(createDocument(), "test");
      }
      first.store.setSelectedNodeIds(["device", "target"]);
      await nextTick();
      const hostAction = first.button("导出 PNG light");
      expect(second.button("Export PNG dark")).toBeDefined();
      await first.click("Host zh-CN 2");
      expect(
        first.store
          .exportDocument()
          .nodes.slice(0, 2)
          .map((node) => node.name),
      ).toEqual(["Only first", "Only first"]);
      expect(second.store.exportDocument().nodes[0]!.name).toBe("Device");
      hostAction.click();
      await nextTick();
      expect(invoked.mock.calls[0]![0].selectedNodeIds).toEqual(["device", "target"]);
      first.state.mode = "preview";
      await nextTick();
      await first.click("导出 PNG light");
      expect(invoked.mock.calls[1]![0].editable).toBe(false);
      expect(second.button("Host en-US 0")).toBeDefined();
    } finally {
      first.dispose();
      second.dispose();
    }
  });
});

it("guards host edits using the live shell mode even when an extension forgets to disable its button", async () => {
  let savedEdit: EditorShellContext["edit"] | undefined;
  const shell = await mountDatasetShell(
    undefined,
    undefined,
    [
      {
        id: "readonly",
        label: "Read-only host action",
        modes: ["edit", "preview", "display"],
        onInvoke: (context) =>
          context.edit((store) =>
            store.setNodesName({ targetIds: ["device"], name: "Unexpected" }),
          ),
      },
    ],
    (context) => {
      savedEdit ??= context.edit;
      return h(
        "button",
        {
          onClick: () =>
            savedEdit!((store) => store.setNodesName({ targetIds: ["device"], name: "Guarded" })),
        },
        "Unguarded host button",
      );
    },
  );
  try {
    shell.store.resetDocument(createDocument(), "test");
    shell.state.mode = "preview";
    await nextTick();
    await shell.click("Unguarded host button");
    await shell.click("Read-only host action");
    expect(shell.store.exportDocument().nodes[0]!.name).toBe("Device");
    expect(shell.store.canUndo).toBe(false);
    shell.state.mode = "edit";
    await nextTick();
    await shell.click("Unguarded host button");
    expect(shell.store.exportDocument().nodes[0]!.name).toBe("Guarded");
    shell.state.mode = "display";
    shell.state.layout = "full";
    await nextTick();
    expect(savedEdit!((store) => store.deleteSelectedNodes())).toBeUndefined();
  } finally {
    shell.dispose();
  }
});

it("guards canvas underlay mutations through the live shell mode and supports undo/redo in edit mode", async () => {
  let savedEdit: EditorShellContext["edit"] | undefined;
  const sampleUnderlay = {
    src: "asset://floor-1.pdf",
    page: 1,
    pageSize: { width: 1190.55, height: 841.89 },
    fileName: "floor-1.pdf",
  };
  const replacementUnderlay = {
    src: "asset://floor-2.pdf",
    page: 2,
    pageSize: { width: 595.28, height: 841.89 },
  };
  const shell = await mountDatasetShell(undefined, undefined, undefined, (context) => {
    savedEdit ??= context.edit;
    return h("span", "Underlay host extension");
  });
  try {
    shell.store.resetDocument(createDocument(), "test");
    const initial = shell.store.exportDocument();
    const initialRevision = shell.store.documentRevision;

    shell.state.mode = EditorMode.PREVIEW;
    await nextTick();
    expect(savedEdit!((store) => store.setCanvasUnderlay(sampleUnderlay))).toBeUndefined();
    expect(shell.store.exportDocument()).toEqual(initial);
    expect(shell.store.documentRevision).toBe(initialRevision);
    expect(shell.store.canUndo).toBe(false);

    shell.state.mode = EditorMode.EDIT;
    await nextTick();
    expect(savedEdit!((store) => store.setCanvasUnderlay(sampleUnderlay))).toEqual({
      status: "changed",
      output: { outOfBoundsNodeIds: [] },
    });
    expect(shell.store.exportDocument().canvas).toMatchObject({
      sizeMode: "fixed",
      fixedSize: { width: 1587, height: 1123 },
      underlay: {
        kind: "pdf",
        src: "asset://floor-1.pdf",
        page: 1,
        width: 1587,
        height: 1123,
        opacity: 1,
        visible: true,
        fileName: "floor-1.pdf",
      },
    });
    expect(
      savedEdit!((store) => store.updateCanvasUnderlay({ opacity: 0.4, visible: false })),
    ).toEqual({ status: "changed" });
    const afterUpdate = shell.store.exportDocument();
    const revisionAfterUpdate = shell.store.documentRevision;

    shell.state.mode = EditorMode.DISPLAY;
    shell.state.layout = EditorLayout.FULL;
    await nextTick();
    expect(savedEdit!((store) => store.setCanvasUnderlay(replacementUnderlay))).toBeUndefined();
    expect(savedEdit!((store) => store.updateCanvasUnderlay({ opacity: 1 }))).toBeUndefined();
    expect(savedEdit!((store) => store.removeCanvasUnderlay())).toBeUndefined();
    expect(shell.store.exportDocument()).toEqual(afterUpdate);
    expect(shell.store.documentRevision).toBe(revisionAfterUpdate);

    shell.state.mode = EditorMode.EDIT;
    await nextTick();
    expect(savedEdit!((store) => store.removeCanvasUnderlay())).toEqual({ status: "changed" });
    expect(shell.store.exportDocument().canvas).not.toHaveProperty("underlay");
    expect(shell.store.exportDocument().canvas.fixedSize).toEqual({ width: 1587, height: 1123 });

    expect(shell.store.undo()).toEqual({ status: "changed" });
    expect(shell.store.exportDocument()).toEqual(afterUpdate);
    expect(shell.store.undo()).toEqual({ status: "changed" });
    expect(shell.store.undo()).toEqual({ status: "changed" });
    expect(shell.store.exportDocument()).toEqual(initial);
  } finally {
    shell.dispose();
  }
});
