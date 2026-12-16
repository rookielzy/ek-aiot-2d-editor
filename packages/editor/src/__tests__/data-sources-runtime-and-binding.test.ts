import { createUuid } from "@ek-aiot/uuid";
import { createApp, h, nextTick, reactive, ref } from "vue";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it, vi } from "vitest";
import {
  EditorLayout,
  EditorMode,
  EditorSchemaVersion,
  createDefaultCanvasConfig,
  createStaticBindingCatalog,
  type BindingValues,
  type DataRequestExecutor,
  type EditorDocument,
  type EditorModeType,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";

import EditorShell from "../app/EditorShell.vue";
import type { EditorShellContext, EditorShellDataService } from "../app/hostExtensions";
import { createEditorStore } from "../stores/editor.store";

const createStageMock = vi.hoisted(() => vi.fn());

vi.mock("../canvas/createStage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../canvas/createStage")>()),
  createStage: createStageMock,
}));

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

function createBaseVisual(x = 20) {
  return {
    x,
    y: 20,
    width: 80,
    height: 50,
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
}

function createReadyDocument(): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: createDefaultCanvasConfig(),
    nodes: [
      {
        id: "node-a",
        type: "rect",
        name: "Pump A",
        visual: createBaseVisual(20),
        businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
      },
      {
        id: "node-b",
        type: "rect",
        name: "Pump B",
        visual: createBaseVisual(140),
        businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
      },
    ],
    topologicalConnections: [],
    dataSources: {
      connections: {
        "conn-a": {
          id: "conn-a",
          name: "Plant A",
          baseUrl: "https://a.test/api",
          auth: { kind: "none" },
          timeoutMs: 5000,
          headers: {},
          deviceEndpoints: {
            deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
            deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] },
          },
        },
        "conn-b": {
          id: "conn-b",
          name: "Plant B",
          baseUrl: "https://b.test/api",
          auth: { kind: "none" },
          timeoutMs: 5000,
          headers: {},
          deviceEndpoints: {
            deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
            deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] },
          },
        },
      },
      bindings: {},
    },
  };
}

async function flushAsync(): Promise<void> {
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await nextTick();
}

async function mountRuntimeShell(options: {
  doc: EditorDocument;
  locale?: "zh-CN" | "en-US";
  mode?: EditorModeType;
  bindingValues?: BindingValues;
  bindingCatalog?: ReturnType<typeof createStaticBindingCatalog>;
  dataRequestExecutor?: DataRequestExecutor | null;
  dataAuthRevision?: number | string;
}) {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = createEditorStore(`ds-rt-${createUuid()}`)();
  store.resetDocument(options.doc, "test");
  const stage = createStageHandle();
  createStageMock.mockReturnValue(stage);

  const container = document.createElement("div");
  document.body.append(container);
  let capturedContext: EditorShellContext | null = null;
  const shellComponentRef = ref<{ dataService: EditorShellDataService } | null>(null);

  const propsState = reactive({
    locale: options.locale ?? ("en-US" as const),
    mode: options.mode ?? EditorMode.EDIT,
    layout: EditorLayout.FULL,
    bindingValues: options.bindingValues ?? ({} as BindingValues),
    bindingCatalog: options.bindingCatalog,
    dataRequestExecutor: options.dataRequestExecutor ?? null,
    dataAuthRevision: options.dataAuthRevision as number | string | undefined,
  });

  const app = createApp({
    render: () =>
      h(
        EditorShell,
        {
          ref: shellComponentRef,
          storeId: store.$id,
          locale: propsState.locale,
          mode: propsState.mode,
          layout: propsState.layout,
          bindingValues: propsState.bindingValues,
          bindingCatalog: propsState.bindingCatalog,
          dataRequestExecutor: propsState.dataRequestExecutor,
          dataAuthRevision: propsState.dataAuthRevision,
        },
        {
          propertiesExtension: (ctx: EditorShellContext) => {
            capturedContext = ctx;
            return h("div", { "data-testid": "ext-probe" });
          },
        },
      ),
  });
  app.use(pinia);
  app.mount(container);
  await nextTick();

  return {
    store,
    stage,
    container,
    propsState,
    getContext: () => capturedContext,
    getExposedDataService: () => shellComponentRef.value?.dataService ?? null,
    dispose: () => {
      app.unmount();
      container.remove();
    },
  };
}

describe("DeviceBindingForm and PropertyCatalogPicker realtime discovery", () => {
  it("binds a device via one-shot deviceList without persisting deviceName, preserves binding when switching source locally, supports undoable unbind, and discovers realtime properties", async () => {
    const doc = createReadyDocument();
    let deviceListCalls = 0;
    let realtimeCalls = 0;
    const executor = vi.fn<DataRequestExecutor>(async (request) => {
      if (request.url.startsWith("https://a.test/api/devices")) {
        deviceListCalls++;
        return {
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            { deviceId: "pump-01", deviceName: "Chilled Pump #1" },
            { deviceId: "pump-02", deviceName: "Chilled Pump #2" },
          ]),
        };
      }
      if (request.url.startsWith("https://b.test/api/devices")) {
        deviceListCalls++;
        return {
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([{ deviceId: "chiller-9", deviceName: "Secondary Chiller" }]),
        };
      }
      if (request.url.startsWith("https://a.test/api/realtime")) {
        realtimeCalls++;
        return {
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            {
              deviceId: "pump-01",
              runningStatus: 1,
              runningStatusEnum: [
                { value: 0, desc: "Stopped" },
                { value: 1, desc: "Running" },
              ],
              data: [
                {
                  key: "outlet_temp",
                  desc: "Outlet Temperature",
                  valueType: "number",
                  value: 12.4,
                  unit: "°C",
                },
                {
                  key: "flow_rate",
                  desc: "Flow Rate",
                  valueType: "number",
                  value: 85.2,
                  unit: "m3/h",
                },
              ],
            },
          ]),
        };
      }
      return { status: 404, contentType: "application/json", body: "{}" };
    });

    const hostCatalog = createStaticBindingCatalog({
      devices: [{ deviceId: "pump-01", name: "Host Pump" }],
      properties: {
        "pump-01": [
          { propertyId: "outlet_temp", name: "Host Temp Duplicate", unit: "C" },
          { propertyId: "host_only_metric", name: "Host Only Metric" },
        ],
      },
    });

    const ui = await mountRuntimeShell({
      doc,
      dataRequestExecutor: executor,
      bindingCatalog: hostCatalog,
    });
    try {
      ui.store.setSelectedNodeIds(["node-a"]);
      await nextTick();

      // Zero automatic network requests before choosing a source
      expect(deviceListCalls).toBe(0);
      expect(realtimeCalls).toBe(0);

      // Select ready data source Plant A -> triggers one-shot deviceList read
      const sourceSelect = ui.container.querySelector<HTMLSelectElement>(
        'select[aria-label="Data source"]',
      )!;
      sourceSelect.value = "conn-a";
      sourceSelect.dispatchEvent(new Event("change", { bubbles: true }));
      await flushAsync();
      expect(deviceListCalls).toBe(1);

      // Pick pump-01 from DeviceSelect
      const deviceCombobox = ui.container.querySelector<HTMLInputElement>(
        'input[role="combobox"][aria-label="Search by device name or ID"]',
      )!;
      deviceCombobox.focus();
      deviceCombobox.dispatchEvent(new FocusEvent("focus"));
      await nextTick();
      const firstOption = ui.container.querySelector<HTMLElement>(
        '.ek-ds-device-select [role="option"]',
      )!;
      expect(firstOption.textContent).toContain("Chilled Pump #1");
      firstOption.click();
      await nextTick();

      // Verify closed 3-key persisted binding (deviceName is NEVER persisted!)
      const exportedBinding = ui.store.exportDocument().dataSources.bindings["node-a"];
      expect(exportedBinding).toEqual({
        nodeId: "node-a",
        connectionId: "conn-a",
        deviceId: "pump-01",
      });
      expect(Object.keys(exportedBinding!).sort()).toEqual(["connectionId", "deviceId", "nodeId"]);
      // Runtime summary card displays cached deviceName + deviceId
      expect(ui.container.textContent).toContain("Chilled Pump #1");
      expect(ui.container.textContent).toContain("pump-01");

      // Switching source locally to Plant B preserves saved binding until device picked + shows switchHint
      sourceSelect.value = "conn-b";
      sourceSelect.dispatchEvent(new Event("change", { bubbles: true }));
      await flushAsync();
      expect(ui.store.exportDocument().dataSources.bindings["node-a"]?.connectionId).toBe("conn-a");
      expect(ui.container.textContent).toContain(
        "Existing binding is kept until you pick a device from Plant B.",
      );

      // Open Data Bindings section -> enabled via nodeDataSourceBinding! Clicking Add Binding auto-opens PropertyCatalogPicker and triggers one-shot deviceRealtime read
      const addBindingBtn = [...ui.container.querySelectorAll<HTMLButtonElement>("button")].find(
        (el) => el.textContent?.trim() === "Add Binding",
      )!;
      expect(addBindingBtn.disabled).toBe(false);
      addBindingBtn.click();
      await flushAsync();
      expect(realtimeCalls).toBe(1);
      const propOptions = [
        ...ui.container.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]'),
      ].map((el) => el.textContent ?? "");
      // Realtime properties appear first (with unit/desc and runningStatus), deduplicated against host catalog
      expect(
        propOptions.some((text) => text.includes("Outlet Temperature") && text.includes("°C")),
      ).toBe(true);
      expect(propOptions.some((text) => text.includes("runningStatus"))).toBe(true);
      expect(propOptions.some((text) => text.includes("Host Only Metric"))).toBe(true);
      expect(propOptions.filter((text) => text.includes("outlet_temp"))).toHaveLength(1);

      // Unbind clears binding atomically and supports undo
      const unbindBtn = [...ui.container.querySelectorAll<HTMLButtonElement>("button")].find(
        (el) => el.textContent?.trim() === "Unbind",
      )!;
      unbindBtn.click();
      await nextTick();
      expect(ui.store.exportDocument().dataSources.bindings["node-a"]).toBeUndefined();

      ui.store.undo();
      await nextTick();
      expect(ui.store.exportDocument().dataSources.bindings["node-a"]).toEqual({
        nodeId: "node-a",
        connectionId: "conn-a",
        deviceId: "pump-01",
      });
    } finally {
      ui.dispose();
    }
  });

  it("shows degraded notice and preserves saved binding when device is missing or connection endpoints are incomplete", async () => {
    const doc = createReadyDocument();
    doc.dataSources.connections["conn-a"]!.deviceEndpoints = {
      deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
    };
    doc.dataSources.bindings["node-a"] = {
      nodeId: "node-a",
      connectionId: "conn-a",
      deviceId: "ghost-device",
    };

    const ui = await mountRuntimeShell({ doc });
    try {
      ui.store.setSelectedNodeIds(["node-a"]);
      await nextTick();

      expect(ui.container.textContent).toContain("ghost-device");
      expect(ui.container.textContent).toContain("Device list");
      // Clicking Open Data sources CTA switches left panel to Data sources view
      const openDsBtn = [...ui.container.querySelectorAll<HTMLButtonElement>("button")].find(
        (el) => el.textContent?.trim() === "Open Data sources",
      )!;
      openDsBtn.click();
      await nextTick();
      expect(ui.container.querySelector('[data-panel-view="data"]')).not.toBeNull();
    } finally {
      ui.dispose();
    }
  });

  it("preserves saved propertyId with non-blocking degraded notice when realtime endpoint omits the device or fails", async () => {
    const doc = createReadyDocument();
    doc.dataSources.bindings["node-a"] = {
      nodeId: "node-a",
      connectionId: "conn-a",
      deviceId: "pump-01",
    };
    doc.nodes[0]!.businessData.dataBindings = [
      {
        id: "binding-1",
        propertyId: "saved_pressure",
        propertyName: "Saved Pressure",
        relativeVisual: {
          x: 0,
          y: 0,
          fontSize: 12,
          fill: "#0f172a",
          fontFamily: "sans-serif",
          align: "left",
          visible: true,
        },
        format: { unit: "bar", precision: 1 },
      },
    ];
    let failFirstRealtime = true;
    const executor = vi.fn<DataRequestExecutor>(async (request) => {
      if (request.url.includes("/devices")) {
        return {
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([{ deviceId: "pump-01", deviceName: "Pump 01" }]),
        };
      }
      if (failFirstRealtime) {
        failFirstRealtime = false;
        throw new Error("offline");
      }
      return {
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            deviceId: "other-device",
            runningStatus: 1,
            runningStatusEnum: [{ value: 1, desc: "Running" }],
            data: [],
          },
        ]),
      };
    });

    const ui = await mountRuntimeShell({ doc, dataRequestExecutor: executor });
    try {
      ui.store.setSelectedNodeIds(["node-a"]);
      await flushAsync();

      const propTrigger = [...ui.container.querySelectorAll<HTMLButtonElement>("button")].find(
        (el) =>
          el.getAttribute("aria-haspopup") === "listbox" &&
          el.textContent?.includes("Saved Pressure"),
      )!;
      propTrigger.click();
      await flushAsync();
      expect(document.body.textContent).toContain("Could not load live fields: offline");
      expect(ui.store.exportDocument().nodes[0]?.businessData.dataBindings[0]?.propertyId).toBe(
        "saved_pressure",
      );

      // Refresh loads response missing pump-01 -> shows missing-device notice while preserving saved_pressure
      const refreshBtn = [...document.body.querySelectorAll<HTMLButtonElement>("button")].find(
        (el) => el.textContent?.trim() === "Refresh catalog",
      )!;
      refreshBtn.click();
      await flushAsync();
      expect(document.body.textContent).toContain("Device pump-01 was not returned");
      expect(ui.store.exportDocument().nodes[0]?.businessData.dataBindings[0]?.propertyId).toBe(
        "saved_pressure",
      );
    } finally {
      ui.dispose();
    }
  });
});

describe("Display-mode realtime sync, Stage bridge, dataService facet, and copy toast", () => {
  it("subscribes strictly in DISPLAY mode with multi-connection same-deviceId isolation, resumes on authRevision, restores host values on exit, and never feeds ObservedBindingIndex", async () => {
    const doc = createReadyDocument();
    // Both node-a and node-b share the SAME deviceId "shared-pump" on different connections!
    doc.dataSources.bindings = {
      "node-a": { nodeId: "node-a", connectionId: "conn-a", deviceId: "shared-pump" },
      "node-b": { nodeId: "node-b", connectionId: "conn-b", deviceId: "shared-pump" },
    };

    let authFailB = true;
    const executor = vi.fn<DataRequestExecutor>(async (request) => {
      if (request.url.startsWith("https://a.test/api/realtime")) {
        return {
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            {
              deviceId: "shared-pump",
              runningStatus: 1,
              runningStatusEnum: [
                { value: 0, desc: "Off" },
                { value: 1, desc: "Running" },
              ],
              data: [{ key: "temp", desc: "Temp", valueType: "number", value: 88, unit: "°C" }],
            },
          ]),
        };
      }
      if (request.url.startsWith("https://b.test/api/realtime")) {
        if (authFailB) {
          return { status: 401, contentType: "application/json", body: '{"error":"expired"}' };
        }
        return {
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            {
              deviceId: "shared-pump",
              runningStatus: 0,
              runningStatusEnum: [
                { value: 0, desc: "Stopped" },
                { value: 1, desc: "Active" },
              ],
              data: [{ key: "temp", desc: "Temp", valueType: "number", value: 19, unit: "°C" }],
            },
          ]),
        };
      }
      return { status: 404, contentType: "application/json", body: "{}" };
    });

    const ui = await mountRuntimeShell({
      doc,
      mode: EditorMode.EDIT,
      bindingValues: { "host-dev:pressure": 101 },
      dataRequestExecutor: executor,
      dataAuthRevision: 1,
    });
    try {
      // Zero polling in EDIT and PREVIEW modes
      await flushAsync();
      expect(executor).not.toHaveBeenCalled();

      ui.propsState.mode = EditorMode.PREVIEW;
      await flushAsync();
      expect(executor).not.toHaveBeenCalled();

      // Read-only dataService facet is exposed on both shell expose and slot context
      const exposedService = ui.getExposedDataService();
      expect(exposedService).not.toBeNull();
      expect(Object.isFrozen(exposedService)).toBe(true);
      expect(exposedService!.listNodeDeviceBindings()).toHaveLength(2);
      expect(exposedService!.findBoundNodeIdsByDevice("conn-a", "shared-pump")).toEqual(["node-a"]);

      const nodeUpdates: string[] = [];
      const unsubscribeNode = exposedService!.subscribeNodeDeviceRealtime("node-a", (snap) => {
        nodeUpdates.push(snap.status);
      });

      // Enter DISPLAY mode -> subscribes both conn-a and conn-b
      ui.propsState.mode = EditorMode.DISPLAY;
      await flushAsync();
      expect(executor).toHaveBeenCalledTimes(2);
      expect(nodeUpdates).toContain("ready");

      // Multi-connection isolation: node-a gets temp=88 & Running; node-b (401 paused) does NOT leak node-a's 88!
      const callsAfterEnter = vi.mocked(ui.stage.setBindingValues).mock.calls;
      const latestAfterEnter = callsAfterEnter[callsAfterEnter.length - 1]!;
      expect(latestAfterEnter[0]).toMatchObject({ "host-dev:pressure": 101 });
      expect(latestAfterEnter[1]?.["node-a"]).toMatchObject({ temp: 88, runningStatus: 1 });
      expect(latestAfterEnter[1]?.["node-b"]?.temp).toBeUndefined();
      expect(latestAfterEnter[2]?.["node-a"]).toMatchObject({ runningStatus: "Running" });

      // Bump dataAuthRevision -> resumes paused conn-b and populates node-b cleanly
      authFailB = false;
      ui.propsState.dataAuthRevision = "rev-2";
      await flushAsync();
      const callsAfterResume = vi.mocked(ui.stage.setBindingValues).mock.calls;
      const latestAfterResume = callsAfterResume[callsAfterResume.length - 1]!;
      expect(latestAfterResume[1]?.["node-a"]).toMatchObject({ temp: 88, runningStatus: 1 });
      expect(latestAfterResume[1]?.["node-b"]).toMatchObject({ temp: 19, runningStatus: 0 });
      expect(latestAfterResume[2]?.["node-b"]).toMatchObject({ runningStatus: "Stopped" });

      // Leaving DISPLAY restores host bindingValues and stops polling
      ui.propsState.mode = EditorMode.EDIT;
      await flushAsync();
      const callsAfterExit = vi.mocked(ui.stage.setBindingValues).mock.calls;
      const latestAfterExit = callsAfterExit[callsAfterExit.length - 1]!;
      expect(latestAfterExit[0]).toEqual({ "host-dev:pressure": 101 });
      expect(latestAfterExit[1]).toBeUndefined();

      // ADR-0071: Display-mode polled keys ("shared-pump:temp") must NOT appear in ObservedBindingIndex in EDIT mode!
      ui.store.setSelectedNodeIds(["node-a"]);
      await nextTick();
      expect(ui.getContext()?.dataService).toBe(exposedService);
      // Clear node-a data source binding and check manual device catalog observed candidates
      ui.store.clearNodeDeviceBinding({ nodeId: "node-a" });
      await nextTick();
      const manualDetails = ui.container.querySelector<HTMLDetailsElement>("details")!;
      manualDetails.open = true;
      await nextTick();
      const catalogTrigger = [...manualDetails.querySelectorAll<HTMLButtonElement>("button")].find(
        (el) => el.getAttribute("aria-haspopup") === "listbox",
      )!;
      catalogTrigger.click();
      await flushAsync();
      expect(document.body.textContent).toContain("host-dev");
      expect(document.body.textContent).not.toContain("shared-pump");

      unsubscribeNode();
    } finally {
      ui.dispose();
    }
  });

  it("shows a non-blocking role=status toast when duplicating or pasting a bound node", async () => {
    const doc = createReadyDocument();
    doc.dataSources.bindings = {
      "node-a": { nodeId: "node-a", connectionId: "conn-a", deviceId: "pump-77" },
    };

    const ui = await mountRuntimeShell({ doc });
    try {
      ui.store.setSelectedNodeIds(["node-a"]);
      await nextTick();
      ui.store.duplicateNodes({ targetIds: ["node-a"] });
      await nextTick();

      const toast = ui.container.querySelector<HTMLElement>(
        '[data-testid="copied-bound-devices-toast"][role="status"]',
      );
      expect(toast).not.toBeNull();
      expect(toast!.textContent).toContain("pump-77");

      // Dismiss toast cleanly
      toast!.querySelector<HTMLButtonElement>("button")!.click();
      await nextTick();
      expect(ui.container.querySelector('[data-testid="copied-bound-devices-toast"]')).toBeNull();
    } finally {
      ui.dispose();
    }
  });

  it("subscribes ready connections with deviceRealtime in DISPLAY mode when a pipe_path uses flowBindingKey and resets reads on document replace", async () => {
    const doc = createReadyDocument();
    doc.nodes.push({
      id: "pipe-1",
      type: "pipe_path",
      name: "Supply Pipe",
      visual: createBaseVisual(40),
      geometryData: {
        kind: "pipe_path",
        points: [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
        ],
        cornerRadius: 0,
        dashed: false,
        arrowStart: false,
        arrowEnd: false,
        flowEnabled: true,
        flowBindingKey: "pump-9:flow",
      },
      businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
    });
    // Note: doc.dataSources.bindings is empty! Only pipe_path flowBindingKey references pump-9:flow.
    const executor = vi.fn<DataRequestExecutor>(async () => ({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([
        {
          deviceId: "pump-9",
          runningStatus: 1,
          runningStatusEnum: [{ value: 1, desc: "Running" }],
          data: [{ key: "flow", desc: "Flow", valueType: "number", value: 42, unit: "m3/h" }],
        },
      ]),
    }));

    const ui = await mountRuntimeShell({
      doc,
      mode: EditorMode.DISPLAY,
      dataRequestExecutor: executor,
    });
    try {
      await flushAsync();
      expect(executor).toHaveBeenCalled();
      const calls = vi.mocked(ui.stage.setBindingValues).mock.calls;
      const latest = calls[calls.length - 1]!;
      expect(latest[0]).toMatchObject({ "pump-9:flow": 42 });

      // Replace document (keeping conn-a in EDIT mode) -> resetDeviceReads clears cached realtime state back to idle
      ui.propsState.mode = EditorMode.EDIT;
      await flushAsync();
      expect(ui.getExposedDataService()!.getDeviceRealtime("conn-a", "pump-9").status).toBe(
        "ready",
      );
      const replacementDoc = createReadyDocument();
      ui.store.resetDocument(replacementDoc, "test");
      await flushAsync();
      expect(ui.getExposedDataService()!.getDeviceRealtime("conn-a", "pump-9").status).toBe("idle");
    } finally {
      ui.dispose();
    }
  });
});
