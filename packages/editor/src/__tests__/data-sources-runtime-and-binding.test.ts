import { mockMotionEvents } from "../../../editor-core/src/__tests__/mockMotionEvents";
import { stationDocument, stationReadings } from "../../../../test-support/scopedReadingsFixture";
import { pipeResponse } from "../../../../test-support/pipeFixture";
import { measurementResponse } from "../../../../test-support/measurementFixture";
import { createUuid } from "@ek-aiot/uuid";
import { createApp, h, nextTick, reactive, ref } from "vue";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it, vi } from "vitest";
import {
  EditorLayout,
  EditorMode,
  EditorSchemaVersion,
  createDefaultCanvasConfig,
  type CreateStageOptions,
  type BindingValues,
  type AmbiguousBindingKey,
  type ScopedBindingValue,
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
    setSelectedBinding: vi.fn(),
    setEditBindingOverlays: vi.fn(),
    setMotionPaused: vi.fn(),
    motionEvents: mockMotionEvents(),
    seekSimulation: vi.fn(),
    setMotionSimulation: vi.fn(),
    setMotionViewer: vi.fn(),
    setMotionPreview: vi.fn(),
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
        businessData: { dataBindings: [] },
      },
      {
        id: "node-b",
        type: "rect",
        name: "Pump B",
        visual: createBaseVisual(140),
        businessData: { dataBindings: [] },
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
  scopedBindingValues?: readonly ScopedBindingValue[];
  onBindingAmbiguities?: (issues: readonly AmbiguousBindingKey[]) => void;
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
    scopedBindingValues: options.scopedBindingValues,
    bindingValues: options.bindingValues ?? ({} as BindingValues),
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
          scopedBindingValues: propsState.scopedBindingValues,
          onBindingAmbiguities: options.onBindingAmbiguities,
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

function button(container: HTMLElement, label: string) {
  const button = [...container.querySelectorAll("button")].find(
    (item) => item.textContent?.trim() === label,
  );
  if (!button) throw new Error(`Missing button ${label}`);
  return button;
}

describe("Device binding and realtime data", () => {
  it("adapts motion when changing pumps and warns before unbinding without points", async () => {
    const doc = createReadyDocument();
    doc.dataSources.bindings["node-a"] = {
      nodeId: "node-a",
      connectionId: "conn-a",
      deviceId: "pump",
    };
    doc.nodes[0]!.motion = {
      rotation: {
        enabled: true,
        direction: "clockwise",
        rpm: 15,
        pivotX: 50,
        pivotY: 50,
        feedback: { propertyId: "runningStatus", running: 42 },
      },
    };
    const executor: DataRequestExecutor = async (request) => ({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(
        ["pump", "other"].map((deviceId) =>
          request.url.includes("/devices")
            ? { deviceId, deviceName: deviceId }
            : {
                deviceId,
                runningStatus: 42,
                runningStatusEnum: [{ value: 42, desc: "Running" }],
                data: [],
              },
        ),
      ),
    });
    const ui = await mountRuntimeShell({ doc, dataRequestExecutor: executor });
    const { container } = ui;
    ui.store.setSelectedNodeIds(["node-a"]);
    await nextTick();
    const read = () => ui.store.exportDocument();
    const click = async (el: HTMLElement) => {
      el.click();
      await flushAsync();
    };
    try {
      await click(button(container, "Data"));
      await click(button(container, "Change device"));
      expect(container.textContent).toContain("runningStatus");
      container
        .querySelector<HTMLInputElement>('input[aria-label="Search by device name or ID"]')!
        .focus();
      await nextTick();
      const search = container.querySelector<HTMLInputElement>(
        'input[role="combobox"][aria-label="Search by device name or ID"]',
      )!;
      for (const key of ["End", "Enter"]) {
        search.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
        await nextTick();
      }
      await flushAsync();
      expect(read().dataSources.bindings["node-a"]?.deviceId).toBe("other");
      expect(read().nodes[0]?.motion?.rotation?.enabled).toBe(true);
      await click(button(container, "Unbind"));
      expect(container.querySelector('[role="alertdialog"]')?.textContent).toContain(
        "runningStatus",
      );
      await click(button(container, "Confirm unbind"));
      expect(read().nodes[0]?.motion?.rotation?.enabled).toBe(false);
      ui.propsState.locale = "zh-CN";
      await nextTick();
      expect(container.textContent).toContain("已停用动效引用 runningStatus");
    } finally {
      ui.dispose();
    }
  });

  it("defaults to Style on shapes and Data on equipment, preserving manual tab changes", async () => {
    const doc = createReadyDocument();
    doc.nodes[1]!.type = "pump";
    const ui = await mountRuntimeShell({ doc });
    try {
      const selected = () =>
        ui.container.querySelector('.ek-property-stack [role="tab"][aria-selected="true"]')
          ?.textContent;
      ui.store.setSelectedNodeIds(["node-a"]);
      await nextTick();
      expect(selected()).toBe("Style");
      ui.store.setSelectedNodeIds(["node-b"]);
      await nextTick();
      expect(selected()).toBe("Data");
      ui.container
        .querySelectorAll<HTMLButtonElement>('.ek-property-stack [role="tab"]')[1]!
        .click();
      ui.store.setNodesName({ targetIds: ["node-b"], name: "New pump" });
      await nextTick();
      expect(selected()).toBe("Style");
      for (const tab of ui.container.querySelectorAll(
        '.ek-properties-tabs > [role="tablist"] [role="tab"]',
      )) {
        tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
        await nextTick();
        expect(tab.getAttribute("aria-selected")).toBe("true");
      }
      expect(selected()).toBe("Style");
      ui.store.setSelectedNodeIds(["node-a", "node-b"]);
      await nextTick();
      expect(selected()).toBeUndefined();
    } finally {
      ui.dispose();
    }
  });

  it("keeps the chosen speed field across mode changes and accepts manual values after going offline", async () => {
    let offline = false;
    const executor: DataRequestExecutor = async (request) => ({
      status: offline && request.url.endsWith("/realtime") ? 503 : 200,
      contentType: "application/json",
      body: JSON.stringify(pipeResponse(request.url.endsWith("/devices"))),
    });
    const doc = createReadyDocument();
    delete doc.dataSources.connections["conn-b"];
    doc.nodes = [
      {
        ...doc.nodes[0]!,
        id: "pipe",
        name: "Pipe 1",
        type: "pipe_path",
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
        },
      },
    ];
    const pipe = doc.nodes[0]!.geometryData;
    if (pipe?.kind !== "pipe_path") throw new Error("Expected pipe");
    pipe.flowBinding = { connectionId: "conn-a", deviceId: "pump", propertyId: "on" };
    pipe.flowSpeedMode = "value";
    pipe.flowSpeedBinding = { connectionId: "conn-a", deviceId: "meter", propertyId: "flow" };
    const ui = await mountRuntimeShell({ doc, dataRequestExecutor: executor });
    const { container } = ui;
    try {
      ui.store.setSelectedNodeIds(["pipe"]);
      await flushAsync();
      container.querySelector<HTMLButtonElement>('[data-testid="motion-rule-open-flow"]')!.click();
      await flushAsync();

      const geometry = () => ui.store.exportDocument().nodes[0]!.geometryData;

      async function selectShadcnOption(scope: HTMLElement, ariaLabel: string, value: string) {
        const trigger = scope.querySelector<HTMLButtonElement>(
          `button[role="combobox"][aria-label="${ariaLabel}"]`,
        )!;
        trigger.focus();
        trigger.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
        );
        await flushAsync();
        const option = container.querySelector<HTMLElement>(
          `[data-ek-ui-overlay="select"] [role="option"][data-value="${value}"]`,
        )!;
        option.focus();
        option.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
        );
        await flushAsync();
      }

      for (const value of ["fixed", "value"]) {
        await selectShadcnOption(container, "Speed Mode", value);
        expect(geometry()).toMatchObject({
          flowSpeedBinding: { connectionId: "conn-a", deviceId: "meter", propertyId: "flow" },
        });
      }
      expect(container.textContent).toContain("Yes (true)");
      offline = true;
      button(container, "Style").click();
      await flushAsync();
      button(container, "Motion").click();
      await flushAsync();
      container.querySelector<HTMLButtonElement>('[data-testid="motion-rule-open-flow"]')!.click();
      await flushAsync();
      const manual = container.querySelector<HTMLInputElement>(
        '[role="group"][aria-label="Forward Values"] input',
      )!;
      expect(manual).not.toBeNull();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
        manual,
        "true",
      );
      manual.dispatchEvent(new Event("input", { bubbles: true }));
      manual.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      await flushAsync();
      expect(geometry()).toMatchObject({ flowActiveValues: [true] });
    } finally {
      ui.dispose();
    }
  });
  it("binds pipe direction and speed to separate devices with a single ready source", async () => {
    const executor: DataRequestExecutor = async (request) => ({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(pipeResponse(request.url.endsWith("/devices"))),
    });
    const doc = createReadyDocument();
    delete doc.dataSources.connections["conn-b"];
    doc.nodes = [
      {
        ...doc.nodes[0]!,
        id: "pipe",
        name: "Pipe 1",
        type: "pipe_path",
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
        },
      },
    ];
    const ui = await mountRuntimeShell({ doc, dataRequestExecutor: executor });
    const { container } = ui;
    try {
      ui.store.setSelectedNodeIds(["pipe"]);
      await flushAsync();
      container.querySelector<HTMLButtonElement>('[data-testid="motion-rule-open-flow"]')!.click();
      await flushAsync();

      const geometry = () => ui.store.exportDocument().nodes[0]!.geometryData;
      async function openSelect(scope: HTMLElement, ariaLabel: string) {
        const trigger = scope.querySelector<HTMLButtonElement>(
          `button[role="combobox"][aria-label="${ariaLabel}"]`,
        )!;
        trigger.focus();
        trigger.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
        );
        await flushAsync();
        return container.querySelector<HTMLElement>('[data-ek-ui-overlay="select"]')!;
      }
      async function chooseSelectOption(scope: HTMLElement, ariaLabel: string, value: string) {
        const overlay = await openSelect(scope, ariaLabel);
        const opt = overlay.querySelector<HTMLElement>(`[role="option"][data-value="${value}"]`)!;
        opt.focus();
        opt.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
        );
        await flushAsync();
      }
      async function pick(index: number, key: string) {
        expect(
          container.querySelector('button[role="combobox"][aria-label="Data source"]'),
        ).toBeNull();
        const picker = container.querySelector<HTMLElement>(
          '.ek-node-tabs [aria-label="Search by device name or ID"]',
        )!;
        picker.focus();
        await flushAsync();
        container.querySelectorAll<HTMLElement>('.ek-node-tabs [role="option"]')[index]!.click();
        await flushAsync();
        const overlay = await openSelect(container, "Data item");
        expect(overlay.textContent).toContain("Flow · 42 L/s · Number");
        const opt = overlay.querySelector<HTMLElement>(`[role="option"][data-value="${key}"]`)!;
        opt.focus();
        opt.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
        );
        await flushAsync();
      }
      await pick(0, "runningStatus");
      expect(geometry()).toMatchObject({
        flowBinding: { connectionId: "conn-a", deviceId: "pump", propertyId: "runningStatus" },
      });

      async function toggle(direction: string, label: string) {
        const row = container.querySelector<HTMLElement>(
          '[aria-label="' + direction + ' Values"]',
        )!;
        button(row, label).click();
        await flushAsync();
      }
      await toggle("Reverse", "Running");
      await toggle("Forward", "Running");
      expect(geometry()).toMatchObject({ flowActiveValues: [1] });
      expect(geometry()).not.toHaveProperty("flowReverseValues");
      ui.store.undo();
      await flushAsync();
      expect(geometry()).toMatchObject({ flowReverseValues: [1] });
      expect(geometry()).not.toHaveProperty("flowActiveValues");
      button(container, "Change").click();
      await flushAsync();
      await chooseSelectOption(container, "Data item", "on");
      await toggle("Forward", "Yes (true)");
      await toggle("Reverse", "Yes (true)");
      expect(geometry()).toMatchObject({ flowReverseValues: [true] });
      expect(geometry()).not.toHaveProperty("flowActiveValues");

      button(container, "Change").click();
      await flushAsync();
      await chooseSelectOption(container, "Data item", "on");
      expect(geometry()).toMatchObject({ flowReverseValues: [true] });
      button(container, "Data").click();
      await flushAsync();
      expect(
        container.querySelector('[data-testid="pipe-data-summary-card"]')?.textContent,
      ).toContain("Plant A / Pump");
      container.querySelector<HTMLButtonElement>('[data-testid="pipe-goto-motion"]')!.click();
      await flushAsync();
      container.querySelector<HTMLButtonElement>('[data-testid="motion-rule-open-flow"]')!.click();
      await flushAsync();
      const reverse = container.querySelectorAll<HTMLElement>('[aria-label="Reverse Values"]');
      expect(reverse).toHaveLength(1);
      expect(button(reverse[0]!, "Yes (true)").getAttribute("aria-pressed")).toBe("true");
      await chooseSelectOption(container, "Speed Mode", "value");
      const speedModeText = () =>
        container
          .querySelector<HTMLButtonElement>('button[role="combobox"][aria-label="Speed Mode"]')!
          .textContent?.trim();
      expect(speedModeText()).toContain("Follow data item");
      ui.store.undo();
      await flushAsync();
      expect(speedModeText()).toContain("Fixed speed");
      ui.store.redo();
      await flushAsync();
      expect(ui.store.exportDocument().nodes[0]!.motion).toBeUndefined();
      await pick(1, "flow");
      expect(geometry()).toMatchObject({
        flowBinding: { deviceId: "pump" },
        flowSpeedMode: "value",
        flowSpeedBinding: { connectionId: "conn-a", deviceId: "meter", propertyId: "flow" },
      });
      expect(container.textContent).toContain("Plant A / Meter / Flow");
      await chooseSelectOption(container, "Speed Mode", "signed");
      expect(geometry()).toMatchObject({
        flowSpeedMode: "signed",
        flowBinding: { deviceId: "pump" },
      });
      expect(container.querySelector<HTMLInputElement>('[aria-label="Full scale"]')?.value).toBe(
        "100",
      );
      const input = container.querySelector<HTMLInputElement>('[aria-label="Start threshold"]')!;
      const enterThreshold = () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "2");
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      };
      enterThreshold();
      await flushAsync();
      expect(geometry()).toMatchObject({ signedFlow: { start: 2, stop: 0, fullScale: 100 } });
      await chooseSelectOption(container, "Speed Mode", "value");
      button(container, "Data Sources").click();
      await flushAsync();
      const panel = container.querySelector<HTMLElement>('[data-panel-view="data"]')!;
      const remove = panel.querySelector<HTMLButtonElement>('button[aria-label="Delete Plant A"]')!;
      expect(remove.disabled).toBe(true);
      expect(remove.title).toContain("pipe bindings");
      expect(panel.textContent).toContain("0 device bindings · 2 pipe bindings");
      expect(panel.textContent).toContain("Applied to Pipe 1");
      expect(panel.textContent).toContain("Direction · pump · on");
      expect(panel.textContent).toContain("Speed · meter · flow");
      button(container, "Clear").click();
      await flushAsync();
      expect(panel.textContent).toContain("0 device bindings · 1 pipe binding");
      expect(panel.textContent).not.toContain("Direction · pump · on");
      expect(geometry()).not.toHaveProperty("flowBinding");
      expect(geometry()).toHaveProperty("flowSpeedBinding");
      button(container, "Clear").click();
      await flushAsync();
      expect(remove.disabled).toBe(false);
      ui.store.undo();
      await flushAsync();
      ui.store.createDataConnection({
        connection: {
          ...doc.dataSources.connections["conn-a"]!,
          id: "conn-b",
          name: "Plant B",
          baseUrl: "https://b.test",
        },
      });
      ui.store.saveDataDeviceEndpoint({
        connectionId: "conn-a",
        kind: "deviceList",
        request: null,
      });
      await flushAsync();
      const speed = container.querySelector<HTMLElement>('[aria-label="Speed Mapping"]')!;
      expect(speed.textContent).toContain("Source unavailable");
      button(speed, "Change").click();
      await flushAsync();
      expect(speed.querySelector('button[role="combobox"][aria-label="Data item"]')).toBeNull();
      expect(geometry()).toMatchObject({ flowSpeedBinding: { connectionId: "conn-a" } });
      const search = speed.querySelector<HTMLElement>(
        '[aria-label="Search by device name or ID"]',
      )!;
      search.focus();
      await flushAsync();
      speed.querySelector<HTMLElement>('[role="option"]')!.click();
      await flushAsync();
      await chooseSelectOption(speed, "Data item", "on");
      expect(geometry()).toMatchObject({
        flowSpeedBinding: { connectionId: "conn-b", deviceId: "pump", propertyId: "on" },
      });
      expect(speed.textContent).toContain("Only numeric fields can drive speed");
    } finally {
      ui.dispose();
    }
  });
  it("opens setup without sources and skips the source picker when just one is ready", async () => {
    const doc = createReadyDocument();
    const source = doc.dataSources.connections["conn-a"]!;
    doc.dataSources.connections = {};
    const ui = await mountRuntimeShell({
      doc,
      dataRequestExecutor: async () => ({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([{ deviceId: "1", deviceName: "Pump" }]),
      }),
    });
    try {
      ui.store.setSelectedNodeIds(["node-a"]);
      await nextTick();
      button(ui.container, "Data").click();
      await nextTick();
      expect(ui.container.textContent).toContain("No data sources yet");
      button(ui.container, "Configure data sources").click();
      await nextTick();
      expect(ui.container.querySelector('[data-panel-view="data"]')).not.toBeNull();
      ui.store.createDataConnection({
        connection: { ...source, id: "partial", name: "Partial", deviceEndpoints: {} },
      });
      await nextTick();
      expect(ui.container.textContent).toContain("Finish setting up");
      ui.store.createDataConnection({ connection: source });
      await flushAsync();
      expect(ui.container.querySelector('select[aria-label="Data source"]')).toBeNull();
      const picker = ui.container.querySelector<HTMLInputElement>(
        'input[aria-label="Search by device name or ID"]',
      )!;
      picker.focus();
      await nextTick();
      ui.container.querySelector<HTMLElement>('.ek-node-tabs [role="option"]')!.click();
      await nextTick();
      button(ui.container, "Change device").click();
      await nextTick();
      await nextTick();
      expect(document.activeElement?.getAttribute("role")).toBe("combobox");
      ui.store.saveDataDeviceEndpoint({
        connectionId: "conn-a",
        kind: "deviceRealtime",
        request: null,
      });
      await nextTick();
      expect(button(ui.container, "Cancel change").disabled).toBe(false);
      button(ui.container, "Cancel change").click();
      expect(ui.store.exportDocument().dataSources.bindings["node-a"]?.deviceId).toBe("1");
    } finally {
      ui.dispose();
    }
  });

  it("keeps matching points on rebind and repairs a missing field in one undo step", async () => {
    const doc = createReadyDocument();

    const binding = { nodeId: "node-a", connectionId: "conn-a", deviceId: "old" };
    doc.dataSources.bindings["node-a"] = binding;
    let fail = true;
    const executor: DataRequestExecutor = async (request) => {
      const list = request.url.endsWith("/devices");
      if (!list && fail) return { status: 503, contentType: "application/json", body: "{}" };
      const data = measurementResponse(list);
      return { status: 200, contentType: "application/json", body: JSON.stringify(data) };
    };
    const ui = await mountRuntimeShell({ doc, dataRequestExecutor: executor });
    const { container, store, stage } = ui;
    try {
      store.setSelectedNodeIds(["node-a"]);
      await flushAsync();
      const points = () => store.exportDocument().nodes[0]!.businessData.dataBindings;
      const checkbox = (name: string) =>
        container.querySelector<HTMLInputElement>(
          'input[type="checkbox"][aria-label="' + name + '"]',
        )!;
      fail = false;
      button(container, "Retry").click();
      await nextTick();
      await flushAsync();
      checkbox("Flow").click();
      await nextTick();
      checkbox("Temp").click();
      await nextTick();

      expect(checkbox("Temp").checked).toBe(true);
      const before = points();

      store.setNodeDeviceBinding({ ...binding, deviceId: "new" });
      await nextTick();
      await flushAsync();

      store.setSelectedNodeIds([]);
      await nextTick();
      store.setSelectedNodeIds(["node-a"]);
      await nextTick();
      await flushAsync();
      expect(checkbox("Flow").checked).toBe(true);
      expect(checkbox("Speed").parentElement?.textContent).toContain("-- rpm");
      store.setActiveTool("edit-pipe");
      await nextTick();

      expect(checkbox("Flow").parentElement?.textContent).toContain("11 L/s");
      expect(container.textContent).toContain("Measurements missing from the new device");
      expect(stage.setEditBindingOverlays).toHaveBeenLastCalledWith(
        expect.objectContaining({ missingBindingIdsByNode: { "node-a": [before[1]!.id] } }),
      );
      button(container, "Replace field").click();
      await nextTick();
      const picker = container.querySelector<HTMLSelectElement>(
        'select[aria-label="Select measurement"]',
      )!;
      expect(store.activeTool).toBe("select");
      expect(document.activeElement).toBe(picker);
      expect(picker.querySelector<HTMLOptionElement>('option[value="flow"]')?.disabled).toBe(true);
      picker.value = "speed";
      picker.dispatchEvent(new Event("change", { bubbles: true }));
      await nextTick();
      expect(points()[1]).toMatchObject({
        id: before[1]!.id,
        propertyId: "speed",
        propertyName: "Speed",
        format: { unit: "rpm" },
        relativeVisual: before[1]!.relativeVisual,
      });
      expect(stage.setEditBindingOverlays).toHaveBeenLastCalledWith(
        expect.objectContaining({ missingBindingIdsByNode: {} }),
      );
      store.undo();
      await nextTick();
      expect(points()).toEqual(before);
      button(container, "← Back to component").click();
      await nextTick();
      button(container, "Remove").click();
      await nextTick();
      expect(points()).toEqual([before[0]]);
    } finally {
      ui.dispose();
    }
  });
  it.each(["Delete", "Backspace"])(
    "moves a point and removes only that point on %s, with independent undo",
    async (key) => {
      const doc = createReadyDocument();
      doc.dataSources.bindings["node-a"] = {
        nodeId: "node-a",
        connectionId: "conn-a",
        deviceId: "pump-01",
      };
      doc.nodes[0]!.businessData.dataBindings.push({
        id: "point",
        propertyId: "temp",
        propertyName: "Temp",
        format: { unit: "°C", precision: 1 },
        relativeVisual: {
          x: 0,
          y: -20,
          fontSize: 14,
          fontFamily: "Arial",
          fill: "#123456",
          align: "left",
          visible: true,
        },
      });
      const target = { nodeId: "node-a", bindingId: "point" };
      const ui = await mountRuntimeShell({ doc });
      try {
        const callbacks: CreateStageOptions = createStageMock.mock.lastCall![1];
        callbacks.onSelectionChange?.([target.nodeId]);
        await nextTick();
        button(ui.container, "Style").click();
        await nextTick();
        callbacks.onBindingSelectionChange?.(target);
        await nextTick();
        expect(button(ui.container, "Data").getAttribute("aria-selected")).toBe("true");
        await nextTick();
        expect(ui.stage.setSelectedBinding).toHaveBeenLastCalledWith(target);
        expect(button(ui.container, "← Back to component")).toBeTruthy();
        callbacks.onBindingPositionCommit?.({ ...target, x: 21, y: 12 });
        await nextTick();
        const points = () => ui.store.exportDocument().nodes[0]!.businessData.dataBindings;
        expect(points()[0]?.relativeVisual.x).toBe(21);
        window.dispatchEvent(new KeyboardEvent("keydown", { key, cancelable: true }));
        await nextTick();
        const held = new KeyboardEvent("keydown", { key, repeat: true, cancelable: true });
        window.dispatchEvent(held);
        expect(held.defaultPrevented).toBe(true);
        expect(points()).toEqual([]);
        const otherKey = new KeyboardEvent("keydown", {
          key: "Escape",
          repeat: true,
          cancelable: true,
        });
        window.dispatchEvent(otherKey);
        expect(otherKey.defaultPrevented).toBe(false);
        ui.store.undo();
        expect(points()[0]?.relativeVisual.x).toBe(21);
        ui.store.undo();
        expect(points()[0]?.relativeVisual.x).toBe(0);
      } finally {
        ui.dispose();
      }
    },
  );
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

    const ui = await mountRuntimeShell({
      doc,
      dataRequestExecutor: executor,
    });
    try {
      ui.store.setSelectedNodeIds(["node-a"]);
      await nextTick();

      button(ui.container, "Data").click();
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

      await flushAsync();
      expect(realtimeCalls).toBe(1);
      // Verify closed 3-key persisted binding (deviceName is NEVER persisted!)
      const exportedBinding = ui.store.exportDocument().dataSources.bindings["node-a"];
      expect(exportedBinding).toEqual({
        nodeId: "node-a",
        connectionId: "conn-a",
        deviceId: "pump-01",
      });
      expect(Object.keys(exportedBinding!).sort()).toEqual(["connectionId", "deviceId", "nodeId"]);
      // Runtime summary card displays cached deviceName + deviceId
      expect(ui.stage.setEditBindingOverlays).toHaveBeenLastCalledWith(
        expect.objectContaining({ nodeDeviceLabels: { "node-a": "Chilled Pump #1" } }),
      );
      expect(ui.container.textContent).toContain("Chilled Pump #1");
      expect(ui.container.textContent).toContain("pump-01");
      button(ui.container, "Layers").click();
      await nextTick();
      const badge = () => ui.container.querySelector('[data-node-id="node-a"] .ek-layer-device');
      expect(badge()?.textContent).toContain("Chilled Pump #1");

      // Switching source locally to Plant B preserves saved binding until device picked + shows switchHint
      expect(ui.container.querySelector('select[aria-label="Data source"]')).toBeNull();
      button(ui.container, "Change device").click();
      await nextTick();
      button(ui.container, "Cancel change").click();
      await nextTick();
      expect(ui.store.exportDocument().dataSources.bindings["node-a"]).toEqual(exportedBinding);
      button(ui.container, "Change device").click();
      await nextTick();
      const changeSource = ui.container.querySelector<HTMLSelectElement>(
        'select[aria-label="Data source"]',
      )!;
      changeSource.value = "conn-b";
      changeSource.dispatchEvent(new Event("change", { bubbles: true }));
      await flushAsync();
      expect(ui.store.exportDocument().dataSources.bindings["node-a"]?.connectionId).toBe("conn-a");
      expect(ui.container.textContent).toContain(
        "Existing binding is kept until you pick a device from Plant B.",
      );

      const picker = ui.container.querySelector<HTMLInputElement>(
        'input[aria-label="Search by device name or ID"]',
      )!;
      picker.focus();
      await nextTick();
      ui.container.querySelector<HTMLElement>('.ek-ds-device-select [role="option"]')!.click();
      await flushAsync();
      expect(ui.store.exportDocument().dataSources.bindings["node-a"]?.deviceId).toBe("chiller-9");
      expect(badge()?.textContent).toContain("Secondary Chiller");
      ui.store.undo();
      await flushAsync();
      expect(ui.store.exportDocument().dataSources.bindings["node-a"]).toEqual(exportedBinding);
      button(ui.container, "Unbind").click();
      await nextTick();
      expect(ui.store.exportDocument().dataSources.bindings["node-a"]).toBeUndefined();
      ui.store.undo();
      await nextTick();

      await flushAsync();
      const checkbox = (label: string) =>
        ui.container.querySelector<HTMLInputElement>(
          'input[type="checkbox"][aria-label="' + label + '"]',
        );
      const pointList = () => ui.store.exportDocument().nodes[0]!.businessData.dataBindings;
      expect(checkbox("Running status")?.parentElement?.textContent).toContain("Running");
      expect(checkbox("Outlet Temperature")?.parentElement?.textContent).toContain("12.4 °C");
      expect(ui.stage.setEditBindingOverlays).toHaveBeenLastCalledWith(
        expect.objectContaining({
          editPreviewValues: expect.objectContaining({
            "node-a": expect.objectContaining({ outlet_temp: 12.4 }),
          }),
          editPreviewEnumLabels: expect.objectContaining({
            "node-a": expect.objectContaining({ runningStatus: "Running" }),
          }),
        }),
      );
      const search = ui.container.querySelector<HTMLInputElement>(
        '.ek-node-tabs input[type="search"]',
      )!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
        search,
        "OUTLET_TEMP",
      );
      search.dispatchEvent(new Event("input", { bubbles: true }));
      await nextTick();
      expect(checkbox("Running status")).toBeNull();
      checkbox("Outlet Temperature")!.click();
      await nextTick();
      expect(pointList()[0]).toMatchObject({
        propertyId: "outlet_temp",
        propertyName: "Outlet Temperature",
        format: { unit: "°C", showLabel: true },
      });
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(search, "");
      search.dispatchEvent(new Event("input", { bubbles: true }));
      await nextTick();
      checkbox("Running status")!.click();
      await nextTick();
      expect(pointList()).toHaveLength(2);
      ui.container
        .querySelector<HTMLButtonElement>('button[aria-label="Settings · Outlet Temperature"]')!
        .click();
      await nextTick();
      expect(ui.stage.setSelectedBinding).toHaveBeenLastCalledWith({
        nodeId: "node-a",
        bindingId: pointList()[0]!.id,
      });
      expect(
        ui.container.querySelector<HTMLOptionElement>('option[value="runningStatus"]')?.disabled,
      ).toBe(true);
      expect(ui.container.querySelector(".ek-node-tabs details")?.hasAttribute("open")).toBe(false);
      const editInput = async (label: string, value: string) => {
        const input = ui.container.querySelector<HTMLInputElement>(
          '.ek-node-tabs input[aria-label="' + label + '"]',
        )!;
        input.focus();
        await nextTick();
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          input,
          value,
        );
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await nextTick();
        input.dispatchEvent(new Event("change", { bubbles: true }));
        input.blur();
        await nextTick();
      };
      await editInput("Display name", "Custom");
      checkbox("Show name")!.click();
      await nextTick();
      await editInput("Font size", "18");
      await editInput("Color", "#654321");
      checkbox("Show on canvas")!.click();
      await nextTick();
      ui.container.querySelector<HTMLElement>(".ek-node-tabs details summary")!.click();
      await nextTick();
      await editInput("Decimal places", "2");
      await editInput("Unit", "custom unit");
      await editInput("X", "15");
      expect(pointList()[0]).toMatchObject({
        propertyName: "Custom",
        format: { showLabel: false, precision: 2 },
        relativeVisual: { visible: false, fontSize: 18, fill: "#654321", x: 15 },
      });
      button(ui.container, "← Back to component").click();
      await nextTick();
      expect(ui.stage.setSelectedBinding).toHaveBeenLastCalledWith(null);

      expect(pointList()[0]!.relativeVisual.y).not.toBe(pointList()[1]!.relativeVisual.y);
      checkbox("Running status")!.click();
      await nextTick();
      expect(pointList()).toHaveLength(1);
      ui.store.undo();
      await nextTick();
      expect(checkbox("Running status")?.checked).toBe(true);
      ui.store.redo();
      await nextTick();

      ui.container
        .querySelector<HTMLButtonElement>('button[aria-label="Settings · Outlet Temperature"]')!
        .click();
      await nextTick();
      const field = ui.container.querySelector<HTMLSelectElement>(
        'select[aria-label="Select measurement"]',
      )!;
      field.value = "runningStatus";
      field.dispatchEvent(new Event("change", { bubbles: true }));
      await nextTick();
      expect(pointList()[0]).toMatchObject({
        propertyId: "runningStatus",
        propertyName: "Custom",
        format: { unit: "custom unit" },
      });
      button(ui.container, "Delete measurement point").click();
      await nextTick();
      expect(pointList()).toEqual([]);
      expect(ui.stage.setSelectedBinding).toHaveBeenLastCalledWith(null);
      ui.store.undo();
      await nextTick();
      expect(checkbox("Running status")?.checked).toBe(true);
      const points = ui.store.exportDocument().nodes[0]!.businessData.dataBindings;
      expect(points).toHaveLength(1);
      button(ui.container, "Unbind").click();
      await nextTick();
      expect(ui.container.querySelector('[role="alertdialog"]')?.textContent).toContain("1");
      button(ui.container, "Cancel").click();
      await nextTick();
      expect(ui.store.exportDocument().dataSources.bindings["node-a"]).toEqual(exportedBinding);
      button(ui.container, "Unbind").click();
      await nextTick();
      button(ui.container, "Confirm unbind").click();
      await nextTick();
      expect(ui.store.exportDocument().dataSources.bindings["node-a"]).toBeUndefined();
      expect(ui.store.exportDocument().nodes[0]?.businessData.dataBindings).toHaveLength(0);
      ui.store.undo();
      await nextTick();
      expect(ui.store.exportDocument().dataSources.bindings["node-a"]).toEqual(exportedBinding);
      expect(ui.store.exportDocument().nodes[0]?.businessData.dataBindings).toEqual(points);
      ui.propsState.mode = EditorMode.PREVIEW;
      await nextTick();
      expect(button(ui.container, "Unbind").disabled).toBe(true);
      expect(button(ui.container, "Change device").disabled).toBe(true);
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
      // Clicking Configure data sources CTA switches left panel to Data sources view
      const openDsBtn = [...ui.container.querySelectorAll<HTMLButtonElement>("button")].find(
        (el) => el.textContent?.trim() === "Configure data sources",
      )!;
      openDsBtn.click();
      await nextTick();
      expect(ui.container.querySelector('[data-panel-view="data"]')).not.toBeNull();
    } finally {
      ui.dispose();
    }
  });
});

describe("Display-mode realtime sync, Stage bridge, dataService facet, and copy toast", () => {
  it("isolates scoped readings across display instances and connection changes without extra requests", async () => {
    function documentForStations(reverse = false) {
      const doc = createReadyDocument();
      doc.dataSources.connections = {
        a: { ...doc.dataSources.connections["conn-a"]!, id: "a" },
        b: { ...doc.dataSources.connections["conn-b"]!, id: "b" },
      };
      return stationDocument(doc, doc.nodes[0]!, reverse);
    }
    const executor = vi.fn<DataRequestExecutor>(async () => ({
      status: 200,
      contentType: "application/json",
      body: "[]",
    }));
    const onBindingAmbiguities = vi.fn();
    const ui = await mountRuntimeShell({
      doc: documentForStations(),
      mode: EditorMode.DISPLAY,
      scopedBindingValues: stationReadings,
      bindingValues: { "P-01:temp": 50 },
      onBindingAmbiguities,
      dataRequestExecutor: executor,
    });
    const peer = await mountRuntimeShell({
      doc: documentForStations(),
      mode: EditorMode.DISPLAY,
      scopedBindingValues: [{ ...stationReadings[0]!, value: 7 }],
    });
    const latest = (stage: StageHandle) => {
      const calls = vi.mocked(stage.setBindingValues).mock.calls;
      return calls[calls.length - 1]!;
    };
    try {
      await flushAsync();
      expect(latest(ui.stage)[1]).toEqual({ "pump-0": { temp: 35 }, "pump-1": { temp: 85 } });
      expect(latest(ui.stage)[3]).toEqual({ pipe: { flow: 35, speed: 85 } });
      expect(onBindingAmbiguities).toHaveBeenLastCalledWith([
        { key: "P-01:temp", connectionIds: ["a", "b"] },
      ]);
      ui.propsState.scopedBindingValues = [stationReadings[1]!];
      await flushAsync();
      expect(latest(ui.stage)[1]?.["pump-0"]).toEqual({});
      expect(latest(ui.stage)[3]).toEqual({ pipe: { speed: 85 } });
      expect(executor).toHaveBeenCalledTimes(2);
      ui.store.resetDocument(documentForStations(true), "test");
      await flushAsync();
      expect(latest(ui.stage)[1]).toEqual({ "pump-0": { temp: 85 }, "pump-1": {} });
      expect(latest(ui.stage)[3]).toEqual({ pipe: { flow: 85 } });
      expect(latest(peer.stage)[1]).toEqual({ "pump-0": { temp: 7 }, "pump-1": {} });
      expect(latest(peer.stage)[3]).toEqual({ pipe: { flow: 7 } });
      vi.useFakeTimers({ now: 100 });
      try {
        ui.propsState.scopedBindingValues = [
          {
            ...stationReadings[0]!,
            sequence: 9,
            receivedAt: 100,
            reporting: "periodic" as const,
            maxAgeMs: 100,
          },
        ];
        await nextTick();
        await vi.advanceTimersByTimeAsync(99);
        expect(latest(ui.stage)[3]).toEqual({ pipe: { speed: 35 } });
        await vi.advanceTimersByTimeAsync(1);
        expect(latest(ui.stage)[1]?.["pump-1"]).toEqual({});
        expect(latest(ui.stage)[3]).toEqual({ pipe: {} });
        expect(latest(peer.stage)[3]).toEqual({ pipe: { flow: 7 } });
        ui.store.resetDocument(documentForStations(), "test");
        await nextTick();
        ui.propsState.scopedBindingValues = [{ ...stationReadings[0]!, value: 17, sequence: 1 }];
        await nextTick();
        expect(latest(ui.stage)[3]).toEqual({ pipe: { flow: 17 } });
      } finally {
        vi.useRealTimers();
      }
    } finally {
      ui.dispose();
      peer.dispose();
    }
  });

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

      ui.store.setSelectedNodeIds(["node-a"]);
      await nextTick();
      expect(ui.getContext()?.dataService).toBe(exposedService);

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

  it("isolates same-device pipe direction and speed in DISPLAY, skipping unused sources and resetting on replace", async () => {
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
        flowSpeedMode: "value",
        flowSpeedBinding: { connectionId: "conn-b", deviceId: "pump-9", propertyId: "flow" },
        flowBinding: {
          connectionId: "conn-a",
          deviceId: "pump-9",
          propertyId: "flow",
        },
      },
      businessData: { dataBindings: [] },
    });
    doc.dataSources.connections.unused = {
      ...doc.dataSources.connections["conn-a"]!,
      id: "unused",
      name: "Unused",
      baseUrl: "https://unused.test",
    };
    const executor = vi.fn<DataRequestExecutor>(async (request) => ({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([
        {
          deviceId: "pump-9",
          runningStatus: 1,
          runningStatusEnum: [{ value: 1, desc: "Running" }],
          data: [
            {
              key: "flow",
              desc: "Flow",
              valueType: "number",
              value: request.url.startsWith("https://a.test/") ? 42 : 88,
              unit: "m3/h",
            },
          ],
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
      expect(latest[3]).toEqual({ "pipe-1": { flow: 42, speed: 88 } });
      expect(executor.mock.calls.map(([request]) => new URL(request.url).host).sort()).toEqual([
        "a.test",
        "b.test",
      ]);

      // Replace document (keeping conn-a in EDIT mode) -> resetDeviceReads clears cached realtime state back to idle
      ui.propsState.mode = EditorMode.EDIT;
      await flushAsync();
      expect(ui.getExposedDataService()!.getDeviceRealtime("conn-a", "pump-9").status).toBe(
        "ready",
      );
      ui.store.setSelectedNodeIds(["pipe-1"]);
      await nextTick();
      expect(
        ui.container
          .querySelector('.ek-node-tabs [role="tab"][aria-selected="true"]')
          ?.textContent?.trim(),
      ).toBe("Motion");
      expect(ui.container.querySelector(".ek-device-card")).toBeNull();
      const replacementDoc = createReadyDocument();
      ui.store.resetDocument(replacementDoc, "test");
      await flushAsync();
      expect(ui.getExposedDataService()!.getDeviceRealtime("conn-a", "pump-9").status).toBe("idle");
    } finally {
      ui.dispose();
    }
  });
});
