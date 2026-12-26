import { createApp, h, nextTick, reactive } from "vue";
import { mockMotionEvents } from "../../../editor-core/src/__tests__/mockMotionEvents";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it, vi } from "vitest";
import {
  EditorMode,
  EditorSchemaVersion,
  createDefaultCanvasConfig,
  type DataRequestExecutor,
  type EditorDocument,
  type EditorModeType,
  type NodeInstance,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";

import EditorShell from "../app/EditorShell.vue";
import { createEditorStore } from "../stores/editor.store";

const createStageMock = vi.hoisted(() => vi.fn());

vi.mock("../canvas/createStage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../canvas/createStage")>()),
  createStage: createStageMock,
}));

function installJsdomUiPolyfills() {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  if (!HTMLElement.prototype.scrollIntoView) {
    HTMLElement.prototype.scrollIntoView = () => {};
  }
  if (!HTMLElement.prototype.hasPointerCapture) {
    HTMLElement.prototype.hasPointerCapture = () => false;
  }
  if (!HTMLElement.prototype.releasePointerCapture) {
    HTMLElement.prototype.releasePointerCapture = () => {};
  }
  if (!HTMLElement.prototype.setPointerCapture) {
    HTMLElement.prototype.setPointerCapture = () => {};
  }
}

async function flushUi() {
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve, 25));
  await nextTick();
}

function createMockStageHandle(): StageHandle {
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

function createRectNode(id: string, overrides: Partial<NodeInstance> = {}): NodeInstance {
  return {
    id,
    type: "rect",
    name: `Rect ${id}`,
    visual: {
      x: 20,
      y: 20,
      width: 80,
      height: 60,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#0f172a",
      strokeWidth: 2,
    },
    businessData: { dataBindings: [] },
    ...overrides,
  };
}

function createPumpNode(id: string, overrides: Partial<NodeInstance> = {}): NodeInstance {
  return {
    id,
    type: "pump",
    name: `Pump ${id}`,
    visual: {
      x: 140,
      y: 20,
      width: 80,
      height: 80,
      rotation: 0,
      zIndex: 1,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#0f172a",
      strokeWidth: 2,
    },
    businessData: { dataBindings: [] },
    ...overrides,
  };
}

function createTestDocument(nodes: NodeInstance[]): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: createDefaultCanvasConfig(),
    nodes,
    topologicalConnections: [],
    dataSources: {
      connections: {},
      bindings: {},
    },
  };
}

async function mountShell(options: {
  doc?: EditorDocument;
  mode?: EditorModeType;
  readOnly?: boolean;
  locale?: "zh-CN" | "en-US";
  dataRequestExecutor?: DataRequestExecutor;
}) {
  installJsdomUiPolyfills();
  createStageMock.mockReset();
  createStageMock.mockReturnValue(createMockStageHandle());

  const storeId = `motion-rehoming-${Math.random().toString(36).slice(2)}`;
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = createEditorStore(storeId)();
  if (options.doc) {
    const result = store.resetDocument(options.doc, "test");
    if (result.status === "failed") {
      throw new Error(`Invalid test fixture document: ${result.message}`);
    }
  }

  const host = document.createElement("div");
  document.body.append(host);
  const state = reactive({
    mode: options.mode ?? EditorMode.EDIT,
    readOnly: options.readOnly ?? false,
    locale: options.locale ?? ("zh-CN" as const),
  });

  const app = createApp({
    render() {
      return h(EditorShell, {
        storeId,
        mode: state.mode,
        readOnly: state.readOnly,
        locale: state.locale,
        dataRequestExecutor: options.dataRequestExecutor ?? null,
      });
    },
  });
  app.use(pinia);
  app.mount(host);
  await flushUi();

  return {
    host,
    shell: host.querySelector<HTMLElement>(".ek-editor")!,
    store,
    state,
    dispose: () => {
      app.unmount();
      host.remove();
    },
  };
}

function findTab(container: HTMLElement, label: string): HTMLButtonElement | undefined {
  return [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
    (tab) => tab.textContent?.trim() === label,
  );
}

describe("Vue Ticket 03 — Canvas Purpose Rehoming & Toolbar Badge", () => {
  it("configures canvas purpose via shadcn Select in CanvasSettingsPanel with policy descriptions and undo", async () => {
    const doc = createTestDocument([createRectNode("n1")]);
    const ui = await mountShell({ doc });
    try {
      const section = ui.shell.querySelector<HTMLElement>('[data-testid="canvas-purpose-section"]');
      expect(section).not.toBeNull();
      expect(section!.textContent).toContain("画布用途");
      expect(section!.textContent).toContain("禁止无绑定示意动效");

      const trigger = section!.querySelector<HTMLButtonElement>(
        '[data-testid="canvas-purpose-select"]',
      )!;
      expect(trigger).not.toBeNull();
      expect(trigger.getAttribute("role")).toBe("combobox");
      expect(trigger.textContent).toContain("生产监控");

      // Open Select and pick "工艺展示"
      trigger.focus();
      trigger.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
      await flushUi();

      const options = [
        ...ui.shell.querySelectorAll<HTMLElement>('[data-ek-ui-overlay="select"] [role="option"]'),
      ];
      expect(options.map((el) => el.textContent?.trim())).toEqual([
        "生产监控",
        "工艺展示",
        "培训演示",
        "混合场景",
      ]);

      // Keyboard ArrowDown + Enter selects "工艺展示"
      (document.activeElement as HTMLElement).dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
      );
      await flushUi();
      (document.activeElement as HTMLElement).dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
      await flushUi();

      expect(ui.store.exportDocument().canvas.motion?.purpose).toBe("process");
      expect(trigger.textContent).toContain("工艺展示");
      expect(section!.textContent).toContain("允许明确标注的示意与自主播放");

      // Undo reverts to default (monitoring)
      ui.store.undo();
      await flushUi();
      expect(ui.store.exportDocument().canvas.motion?.purpose ?? "monitoring").toBe("monitoring");
      expect(trigger.textContent).toContain("生产监控");

      // Read-only disables the select trigger
      ui.state.readOnly = true;
      await flushUi();
      expect(trigger.disabled).toBe(true);
    } finally {
      ui.dispose();
    }
  });

  it("removes purpose select from RotationPanel, shows blocked-illustration notice only on illustrative motion, and jumps to Canvas Settings", async () => {
    const rect = createRectNode("r1");
    const pumpWithFeedback = createPumpNode("p1", {
      motion: {
        rotation: {
          enabled: true,
          direction: "clockwise",
          rpm: 60,
          pivotX: 50,
          pivotY: 50,
          target: { kind: "marker" },
          feedback: { propertyId: "running", running: true },
        },
      },
    });
    const doc = createTestDocument([rect, pumpWithFeedback]);
    doc.dataSources.connections["c1"] = {
      id: "c1",
      name: "Conn 1",
      baseUrl: "https://example.test",
      auth: { kind: "none" },
      headers: {},
      timeoutMs: 5000,
      deviceEndpoints: {
        deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
        deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] },
      },
    };
    doc.dataSources.bindings["p1"] = { nodeId: "p1", connectionId: "c1", deviceId: "d1" };

    const ui = await mountShell({ doc });
    try {
      // Select rect -> switch to Motion tab (empty state: no legacy purpose select or form wall)
      ui.store.setSelectedNodeIds(["r1"]);
      await flushUi();
      findTab(ui.shell, "动效")!.click();
      await flushUi();

      // Purpose select must NOT exist in Motion tab
      expect(ui.shell.querySelector('select[name="purpose"]')).toBeNull();

      // Add illustrative rotation via Command Picker -> drills into rotation detail
      ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-add-trigger"]')!.click();
      await flushUi();
      ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-choice-rotation"]')!.click();
      await flushUi();

      // Under default "monitoring" purpose, blocked-illustration notice + shortcut button is shown
      const notice = ui.shell.querySelector<HTMLElement>(
        '[data-testid="illustration-blocked-notice"]',
      );
      expect(notice).not.toBeNull();
      const jumpBtn = notice!.querySelector<HTMLButtonElement>(
        '[data-testid="goto-canvas-purpose"]',
      )!;
      expect(jumpBtn).not.toBeNull();

      // Clicking shortcut switches RightSidebar to Canvas Settings tab and focuses Canvas Purpose select
      jumpBtn.click();
      await flushUi();
      expect(findTab(ui.shell, "画布设置")?.getAttribute("aria-selected")).toBe("true");
      const purposeSelect = ui.shell.querySelector<HTMLButtonElement>(
        '[data-testid="canvas-purpose-select"]',
      )!;
      expect(document.activeElement).toBe(purposeSelect);

      // Switching purpose to "process" hides blocked-illustration notice on the node
      ui.store.setCanvasPurpose("process");
      await flushUi();
      findTab(ui.shell, "属性")!.click();
      await flushUi();
      expect(ui.shell.querySelector('[data-testid="illustration-blocked-notice"]')).toBeNull();

      // Switch back to "monitoring" and select data-driven pump (no transform) -> zero blocked-illustration notices
      ui.store.setCanvasPurpose("monitoring");
      ui.store.setSelectedNodeIds(["p1"]);
      await flushUi();
      findTab(ui.shell, "动效")!.click();
      await flushUi();
      expect(ui.shell.querySelector('select[name="purpose"]')).toBeNull();
      expect(ui.shell.querySelector('[data-testid="illustration-blocked-notice"]')).toBeNull();

      // Adding local emphasis via Command Picker triggers the blocked-illustration notice on emphasis detail
      ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-add-trigger"]')!.click();
      await flushUi();
      ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-choice-emphasis"]')!.click();
      await flushUi();
      expect(ui.shell.querySelector('[data-notice-scope="emphasis"]')).not.toBeNull();
    } finally {
      ui.dispose();
    }
  });

  it("shows semantic Canvas Purpose Badge in top toolbar with Popover quick-switch in edit mode and read-only badge otherwise", async () => {
    const doc = createTestDocument([createRectNode("n1")]);
    const ui = await mountShell({ doc });
    try {
      const trigger = ui.shell.querySelector<HTMLButtonElement>(
        '[data-testid="toolbar-canvas-purpose-trigger"]',
      )!;
      expect(trigger).not.toBeNull();
      expect(trigger.textContent).toContain("生产监控");
      expect(trigger.querySelector(".ek-ui-badge--live")).not.toBeNull();

      // Click opens Popover inside shell DOM
      trigger.click();
      await flushUi();
      const popover = ui.shell.querySelector<HTMLElement>(
        '[data-testid="toolbar-canvas-purpose-popover"]',
      );
      expect(popover).not.toBeNull();
      expect(ui.shell.contains(popover!)).toBe(true);
      // Localized policy tags instead of raw enum literals
      expect(popover!.textContent).toContain("实测驱动");
      expect(popover!.textContent).toContain("允许示意");
      expect(popover!.textContent).not.toContain("monitoring");

      // Roving tabindex & ArrowDown keyboard navigation inside radiogroup
      const monitoringOption = popover!.querySelector<HTMLButtonElement>(
        '[data-purpose="monitoring"]',
      )!;
      const processOption = popover!.querySelector<HTMLButtonElement>('[data-purpose="process"]')!;
      expect(monitoringOption.tabIndex).toBe(0);
      expect(processOption.tabIndex).toBe(-1);
      monitoringOption.focus();
      monitoringOption.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
      );
      await flushUi();
      expect(ui.store.exportDocument().canvas.motion?.purpose).toBe("process");
      expect(document.activeElement).toBe(processOption);
      expect(processOption.tabIndex).toBe(0);

      // Pick "mixed"
      const mixedBtn = popover!.querySelector<HTMLButtonElement>('[data-purpose="mixed"]')!;
      mixedBtn.click();
      await flushUi();
      expect(ui.store.exportDocument().canvas.motion?.purpose).toBe("mixed");
      expect(trigger.textContent).toContain("混合场景");
      expect(trigger.querySelector(".ek-ui-badge--secondary")).not.toBeNull();

      // Undo reverts back to process, second undo back to monitoring
      ui.store.undo();
      ui.store.undo();
      await flushUi();
      expect(ui.store.exportDocument().canvas.motion?.purpose ?? "monitoring").toBe("monitoring");
      expect(trigger.textContent).toContain("生产监控");

      // Pick "process" shows simulated badge variant
      trigger.click();
      await flushUi();
      ui.shell
        .querySelector<HTMLButtonElement>(
          '[data-testid="toolbar-canvas-purpose-popover"] [data-purpose="process"]',
        )!
        .click();
      await flushUi();
      expect(trigger.querySelector(".ek-ui-badge--simulated")).not.toBeNull();

      // Reopen popover and click "Open in Canvas Settings" while a node is selected -> focuses select (not trigger!)
      ui.store.setSelectedNodeIds(["n1"]);
      await flushUi();
      expect(findTab(ui.shell, "属性")?.getAttribute("aria-selected")).toBe("true");
      trigger.click();
      await flushUi();
      ui.shell
        .querySelector<HTMLButtonElement>('[data-testid="toolbar-canvas-purpose-open-settings"]')!
        .click();
      await flushUi();
      expect(findTab(ui.shell, "画布设置")?.getAttribute("aria-selected")).toBe("true");
      const purposeSelect = ui.shell.querySelector<HTMLButtonElement>(
        '[data-testid="canvas-purpose-select"]',
      )!;
      expect(document.activeElement).toBe(purposeSelect);

      // Preview / readOnly mode renders read-only Badge (not editable trigger)
      ui.state.mode = EditorMode.PREVIEW;
      await flushUi();
      expect(ui.shell.querySelector('[data-testid="toolbar-canvas-purpose-trigger"]')).toBeNull();
      const readonlyBadge = ui.shell.querySelector<HTMLElement>(
        '[data-testid="toolbar-canvas-purpose-badge"]',
      );
      expect(readonlyBadge).not.toBeNull();
      expect(readonlyBadge!.textContent).toContain("工艺展示");
    } finally {
      ui.dispose();
    }
  });
});

function createPipeNode(
  id: string,
  geometryOverrides: Partial<
    Extract<NonNullable<NodeInstance["geometryData"]>, { kind: "pipe_path" }>
  > = {},
): NodeInstance {
  return {
    id,
    type: "pipe_path",
    name: `Pipe ${id}`,
    visual: {
      x: 20,
      y: 120,
      width: 120,
      height: 20,
      rotation: 0,
      zIndex: 2,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "transparent",
      stroke: "#0284c7",
      strokeWidth: 4,
    },
    geometryData: {
      kind: "pipe_path",
      points: [
        { x: 0, y: 10 },
        { x: 120, y: 10 },
      ],
      cornerRadius: 0,
      dashed: false,
      arrowStart: false,
      arrowEnd: false,
      flowEnabled: false,
      ...geometryOverrides,
    },
    businessData: { dataBindings: [] },
  };
}

function createRouteDocument(flowEnabled = false): EditorDocument {
  const source = createRectNode("src", {
    connectionPorts: [
      {
        id: "out",
        name: "Out",
        role: "outlet",
        category: "process-piping",
        position: { x: 1, y: 0.5 },
        outward: { x: 1, y: 0 },
      },
    ],
  });
  const target = createRectNode("dst", {
    visual: { ...createRectNode("dst").visual, x: 240 },
    connectionPorts: [
      {
        id: "in",
        name: "In",
        role: "inlet",
        category: "process-piping",
        position: { x: 0, y: 0.5 },
        outward: { x: -1, y: 0 },
      },
    ],
  });
  const route: NodeInstance = {
    id: "route-1",
    type: "connection_route",
    name: "Route 1",
    visual: {
      x: 100,
      y: 50,
      width: 140,
      height: 8,
      rotation: 0,
      zIndex: 1,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "transparent",
      stroke: "#0284c7",
      strokeWidth: 4,
    },
    geometryData: {
      kind: "connection_route",
      connectionId: "conn-topo-1",
      mode: "orthogonal",
      waypoints: [],
      points: [
        { x: 0, y: 4 },
        { x: 140, y: 4 },
      ],
      clearance: 8,
      leadLength: 16,
      ...(flowEnabled ? { flowEnabled: true } : {}),
    },
    businessData: { dataBindings: [] },
  };
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: createDefaultCanvasConfig(),
    nodes: [source, target, route],
    topologicalConnections: [
      {
        id: "conn-topo-1",
        source: { nodeId: "src", portId: "out" },
        target: { nodeId: "dst", portId: "in" },
        routeNodeId: "route-1",
      },
    ],
    dataSources: {
      connections: {},
      bindings: {},
    },
  };
}

describe("Vue Ticket 03 — Pipe & Connection Route Data vs Motion Tab Division", () => {
  it("selects smart default tab (Style when unconfigured, Motion when flow configured) and renders compact summary card in Data tab without duplicating PipeDataPanel", async () => {
    const plainPipe = createPipeNode("pipe-plain");
    const activePipe = createPipeNode("pipe-flow", {
      flowEnabled: true,
      flowBinding: { connectionId: "conn-a", deviceId: "pump-1", propertyId: "runningStatus" },
      flowSpeedMode: "value",
      flowSpeedBinding: {
        connectionId: "conn-incomplete",
        deviceId: "meter-1",
        propertyId: "flow",
      },
    });
    const doc = createTestDocument([plainPipe, activePipe]);
    doc.dataSources.connections["conn-a"] = {
      id: "conn-a",
      name: "Plant A",
      baseUrl: "https://a.test",
      auth: { kind: "none" },
      headers: {},
      timeoutMs: 5000,
      deviceEndpoints: {
        deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
        deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] },
      },
    };
    doc.dataSources.connections["conn-incomplete"] = {
      id: "conn-incomplete",
      name: "Incomplete Source",
      baseUrl: "https://incomplete.test",
      auth: { kind: "none" },
      headers: {},
      timeoutMs: 5000,
    };

    const ui = await mountShell({ doc });
    try {
      // Unconfigured pipe defaults to Style tab
      ui.store.setSelectedNodeIds(["pipe-plain"]);
      await flushUi();
      expect(findTab(ui.shell, "样式")?.getAttribute("aria-selected")).toBe("true");

      // Configured pipe defaults to Motion tab with flow rule card; drilling in opens PipeFlowRuleEditor
      ui.store.setSelectedNodeIds(["pipe-flow"]);
      await flushUi();
      expect(findTab(ui.shell, "动效")?.getAttribute("aria-selected")).toBe("true");
      expect(ui.shell.querySelector('[data-testid="motion-rule-card-flow"]')).not.toBeNull();
      ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-rule-open-flow"]')!.click();
      await flushUi();
      expect(ui.shell.querySelector('[data-testid="pipe-flow-style-section"]')).not.toBeNull();
      expect(
        ui.shell
          .querySelector<HTMLButtonElement>('[data-testid="motion-detail-toggle"]')
          ?.getAttribute("aria-checked"),
      ).toBe("true");

      // Switch to Data tab: must NOT render PipeFlowRuleEditor, must render compact summary card
      findTab(ui.shell, "数据")!.click();
      await flushUi();
      const visibleTabPanel = ui.shell.querySelector<HTMLElement>(
        '.ek-node-tabs [role="tabpanel"]:not([hidden])',
      )!;
      expect(visibleTabPanel.querySelector('[data-testid="pipe-flow-style-section"]')).toBeNull();

      const summary = visibleTabPanel.querySelector<HTMLElement>(
        '[data-testid="pipe-data-summary-card"]',
      );
      expect(summary).not.toBeNull();
      expect(summary!.textContent).toContain("Plant A");
      expect(summary!.textContent).toContain("pump-1");
      expect(summary!.textContent).toContain("runningStatus");
      expect(summary!.textContent).toContain("Incomplete Source");
      expect(summary!.textContent).toContain("数据源缺失");
      expect(summary!.textContent).toContain("来源异常");

      // Clicking "前往动效配置流动 →" jumps to Motion tab
      const goMotion = summary!.querySelector<HTMLButtonElement>(
        '[data-testid="pipe-goto-motion"]',
      )!;
      expect(goMotion.textContent).toContain("前往动效配置流动");
      goMotion.click();
      await flushUi();
      expect(findTab(ui.shell, "动效")?.getAttribute("aria-selected")).toBe("true");
      expect(ui.shell.querySelector('[data-testid="motion-rule-card-flow"]')).not.toBeNull();

      // Jump button still navigates in read-only mode, while flow controls stay disabled in Motion tab
      ui.state.readOnly = true;
      await flushUi();
      findTab(ui.shell, "数据")!.click();
      await flushUi();
      const roGoMotion = ui.shell.querySelector<HTMLButtonElement>(
        '[data-testid="pipe-goto-motion"]',
      )!;
      expect(roGoMotion.disabled).toBe(false);
      roGoMotion.click();
      await flushUi();
      expect(findTab(ui.shell, "动效")?.getAttribute("aria-selected")).toBe("true");
      ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-rule-open-flow"]')!.click();
      await flushUi();
      expect(
        ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-detail-toggle"]')!.disabled,
      ).toBe(true);
    } finally {
      ui.dispose();
    }
  });

  it("applies the same smart default tab and Data summary card division to connection_route", async () => {
    const uiPlain = await mountShell({ doc: createRouteDocument(false) });
    try {
      uiPlain.store.setSelectedNodeIds(["route-1"]);
      await flushUi();
      expect(findTab(uiPlain.shell, "样式")?.getAttribute("aria-selected")).toBe("true");

      findTab(uiPlain.shell, "数据")!.click();
      await flushUi();
      const summary = uiPlain.shell.querySelector<HTMLElement>(
        '[data-testid="pipe-data-summary-card"]',
      );
      expect(summary).not.toBeNull();
      expect(summary!.textContent).toContain("未启用流动");
      expect(
        uiPlain.shell.querySelector(
          '.ek-node-tabs [role="tabpanel"]:not([hidden]) [data-testid="pipe-flow-style-section"]',
        ),
      ).toBeNull();

      summary!.querySelector<HTMLButtonElement>('[data-testid="pipe-goto-motion"]')!.click();
      await flushUi();
      expect(findTab(uiPlain.shell, "动效")?.getAttribute("aria-selected")).toBe("true");

      // Add flow via Command Picker, then enable flow via detail header Switch -> writes geometryData.flowEnabled (ADR-0086)
      uiPlain.shell.querySelector<HTMLButtonElement>('[data-testid="motion-add-trigger"]')!.click();
      await flushUi();
      uiPlain.shell.querySelector<HTMLButtonElement>('[data-testid="motion-choice-flow"]')!.click();
      await flushUi();
      const toggle = uiPlain.shell.querySelector<HTMLButtonElement>(
        '[data-testid="motion-detail-toggle"]',
      )!;
      if (toggle.getAttribute("aria-checked") !== "true") {
        toggle.click();
        await flushUi();
      }
      expect(
        uiPlain.store.exportDocument().nodes.find((n) => n.id === "route-1")?.geometryData
          ?.flowEnabled,
      ).toBe(true);
    } finally {
      uiPlain.dispose();
    }

    const uiActive = await mountShell({ doc: createRouteDocument(true) });
    try {
      uiActive.store.setSelectedNodeIds(["route-1"]);
      await flushUi();
      expect(findTab(uiActive.shell, "动效")?.getAttribute("aria-selected")).toBe("true");
    } finally {
      uiActive.dispose();
    }
  });
});
