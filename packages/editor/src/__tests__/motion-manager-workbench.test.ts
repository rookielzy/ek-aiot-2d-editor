import { createApp, h, nextTick, reactive } from "vue";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it, vi } from "vitest";
import {
  EditorMode,
  EditorSchemaVersion,
  createDefaultCanvasConfig,
  createSetRotationRuleCommand,
  saveMotionEntry,
  type DataRequestExecutor,
  type EditorDocument,
  type EditorModeType,
  type MaterialItem,
  type NodeInstance,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import { mockMotionEvents } from "../../../editor-core/src/__tests__/mockMotionEvents";

import EditorShell from "../app/EditorShell.vue";
import { createEditorStore } from "../stores/editor.store";
import { chooseShadcnSelectOption, setTextInput, settleUi } from "./shadcnTestHelpers";

const createStageMock = vi.hoisted(() => vi.fn());

vi.mock("../canvas/createStage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../canvas/createStage")>()),
  createStage: createStageMock,
}));

function installJsdomPolyfills() {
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
    inspectMotion: vi.fn(),
    setProcessTrace: vi.fn(() => true),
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

function makeNode(id: string, name: string, overrides: Partial<NodeInstance> = {}): NodeInstance {
  return {
    id,
    type: "rect",
    name,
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

function createWorkbenchDoc(): EditorDocument {
  const canvas = createDefaultCanvasConfig();
  canvas.motion = { purpose: "process" };
  const pumpA = makeNode("pump-a", "循环泵 A", {
    motion: {
      rotation: {
        enabled: true,
        direction: "clockwise",
        rpm: 24,
        pivotX: 50,
        pivotY: 50,
        feedback: { propertyId: "runningStatus", running: 1 },
      },
      events: [{ id: "ev-1", event: "focus", sourceId: "removed-node", color: "#38bdf8" }],
    },
    sequence: {
      after: "ghost-step",
      relation: "finish",
      duration: 1000,
      inputs: [
        {
          connectionId: "station",
          deviceId: "pump-old",
          propertyId: "runningStatus",
          kind: "number",
          value: 1,
        },
      ],
    },
  });
  const pumpB = makeNode("pump-b", "循环泵 B", {
    visual: {
      x: 160,
      y: 20,
      width: 80,
      height: 60,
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
  });
  const cart = makeNode("cart-1", "巡检车", {
    motion: {
      travel: {
        enabled: true,
        mode: "demo",
        pathId: "gone-path",
        offset: 0,
        end: 100,
        follow: false,
        durationMs: 2000,
        loop: true,
      },
    },
  });
  const pipe = makeNode("pipe-1", "主管道", {
    type: "pipe_path",
    geometryData: {
      kind: "pipe_path",
      points: [
        { x: 0, y: 120 },
        { x: 240, y: 120 },
      ],
      cornerRadius: 0,
      dashed: false,
      arrowStart: false,
      arrowEnd: false,
    },
  });

  return {
    schemaVersion: EditorSchemaVersion,
    canvas,
    nodes: [pumpA, pumpB, cart, pipe],
    topologicalConnections: [],
    dataSources: {
      connections: {
        station: {
          id: "station",
          name: "一号泵站",
          baseUrl: "https://station.test",
          auth: { kind: "none" },
          headers: {},
          timeoutMs: 5000,
          deviceEndpoints: {
            deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
            deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] },
          },
        },
      },
      bindings: {
        "pump-a": { nodeId: "pump-a", connectionId: "station", deviceId: "pump-old" },
        "pump-b": { nodeId: "pump-b", connectionId: "station", deviceId: "pump-new" },
      },
    },
  };
}

function createExecutor(options?: {
  deviceListGate?: () => Promise<void>;
  realtimeGate?: () => Promise<void>;
}): DataRequestExecutor {
  return async (request) => {
    if (request.url.endsWith("/devices")) {
      if (options?.deviceListGate) {
        await options.deviceListGate();
      }
      return {
        status: 200,
        contentType: "application/json",
        headers: { "content-type": "application/json" },
        body: JSON.stringify([
          { deviceId: "pump-old", deviceName: "旧泵" },
          { deviceId: "pump-new", deviceName: "新泵" },
        ]),
      };
    }
    if (options?.realtimeGate) {
      await options.realtimeGate();
    }
    return {
      status: 200,
      contentType: "application/json",
      headers: { "content-type": "application/json" },
      body: JSON.stringify([
        {
          deviceId: "pump-old",
          runningStatus: 1,
          runningStatusEnum: [
            { value: 1, desc: "运行" },
            { value: 0, desc: "停机" },
          ],
          data: [{ key: "flow", desc: "流量", value: 42, valueType: "number", unit: "m³/h" }],
        },
        {
          deviceId: "pump-new",
          runningStatus: 1,
          runningStatusEnum: [
            { value: 1, desc: "运行" },
            { value: 0, desc: "停机" },
          ],
          data: [{ key: "flow", desc: "流量", value: 42, valueType: "number", unit: "m³/h" }],
        },
      ]),
    };
  };
}

async function mountWorkbenchShell(
  options: {
    doc?: EditorDocument;
    mode?: EditorModeType;
    readOnly?: boolean;
    locale?: "zh-CN" | "en-US";
    executor?: DataRequestExecutor;
    materials?: MaterialItem[];
  } = {},
) {
  installJsdomPolyfills();
  const handle = createMockStageHandle();
  createStageMock.mockReset();
  createStageMock.mockReturnValue(handle);

  const storeId = `motion-manager-wb-${Math.random().toString(36).slice(2)}`;
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = createEditorStore(storeId)();
  const res = store.resetDocument(options.doc ?? createWorkbenchDoc(), "test");
  if (res.status === "failed") throw new Error(res.message);

  const host = document.createElement("div");
  document.body.append(host);
  const state = reactive({
    mode: options.mode ?? EditorMode.EDIT,
    readOnly: options.readOnly ?? false,
    locale: options.locale ?? ("zh-CN" as const),
  });

  const app = createApp({
    render: () =>
      h(EditorShell, {
        storeId,
        mode: state.mode,
        readOnly: state.readOnly,
        locale: state.locale,
        materials: options.materials ?? [],
        dataRequestExecutor: options.executor ?? createExecutor(),
      }),
  });
  app.use(pinia);
  app.mount(host);
  await settleUi(25);

  const shell = host.querySelector<HTMLElement>(".ek-editor")!;
  const byTestId = <T extends HTMLElement = HTMLElement>(id: string) =>
    shell.querySelector<T>(`[data-testid="${id}"]`);

  return {
    shell,
    store,
    state,
    byTestId,
    dispose() {
      app.unmount();
      host.remove();
    },
  };
}

describe("Vue 4-Tab Global Motion Manager Workbench (Ticket 07)", () => {
  it("renders compact toolbar badge, switches all 4 tabs, filters rules, runs undoable batch actions and rebind, and restores focus on Esc", async () => {
    let releaseDevices: () => void = () => {};
    const deviceGate = new Promise<void>((resolve) => {
      releaseDevices = resolve;
    });
    const ui = await mountWorkbenchShell({
      executor: createExecutor({ deviceListGate: () => deviceGate }),
    });
    try {
      ui.store.setSelectedNodeIds(["pump-a"]);
      await settleUi(15);

      const trigger = ui.byTestId<HTMLButtonElement>("motion-manager-trigger")!;
      expect(trigger).not.toBeNull();
      // Compact badge instead of long truncated inline text
      expect(ui.byTestId("motion-manager-toolbar-badge")?.textContent?.trim()).toMatch(/^\d+$/);
      expect(trigger.getAttribute("title")).toContain("removed-node");
      expect(ui.shell.querySelector("dialog")).toBeNull();

      trigger.click();
      await settleUi(20);

      const dialog = ui.byTestId("motion-manager-dialog")!;
      expect(dialog).not.toBeNull();
      expect(ui.byTestId("motion-manager-selection-notice")?.textContent).toContain("removed-node");
      // Audit tab displays live error badge on open
      expect(
        Number(ui.byTestId("motion-manager-audit-error-badge")?.textContent?.trim()),
      ).toBeGreaterThan(0);

      // Search filters visible rules
      const search = ui.byTestId<HTMLInputElement>("motion-manager-search")!;
      await setTextInput(search, "巡检车");
      expect(ui.byTestId("motion-rule-row-cart-1-travel")).not.toBeNull();
      expect(ui.byTestId("motion-rule-row-pump-a-rotation")).toBeNull();
      await setTextInput(search, "");

      // Filter by status = error
      await chooseShadcnSelectOption(
        ui.shell,
        ui.byTestId("motion-manager-filter-status")!,
        "error",
      );
      expect(ui.byTestId("motion-rule-row-pump-a-events")).not.toBeNull();
      expect(ui.byTestId("motion-rule-row-pump-a-rotation")).toBeNull();
      await chooseShadcnSelectOption(
        ui.shell,
        ui.byTestId("motion-manager-filter-status")!,
        "__empty__",
      );

      // Multi-select checkboxes + Batch Disable + Batch Enable + Batch Delete + Undo
      ui.byTestId("motion-row-checkbox-pump-a-rotation")!.click();
      await settleUi(10);
      expect(ui.byTestId("motion-manager-batch-bar")).not.toBeNull();
      ui.byTestId("motion-batch-disable")!.click();
      await settleUi(10);
      expect(ui.byTestId("motion-batch-confirm-panel")).not.toBeNull();
      ui.byTestId("motion-batch-confirm")!.click();
      await settleUi(15);
      expect(ui.store.exportDocument().nodes[0]?.motion?.rotation?.enabled).toBe(false);

      // Re-select disabled row and run Batch Enable
      ui.byTestId("motion-row-checkbox-pump-a-rotation")!.click();
      await settleUi(10);
      ui.byTestId("motion-batch-enable")!.click();
      await settleUi(10);
      ui.byTestId("motion-batch-confirm")!.click();
      await settleUi(15);
      expect(ui.store.exportDocument().nodes[0]?.motion?.rotation?.enabled).toBe(true);

      // Undo restores disabled, another undo restores original enabled
      ui.store.undo();
      await settleUi(10);
      expect(ui.store.exportDocument().nodes[0]?.motion?.rotation?.enabled).toBe(false);
      ui.store.undo();
      await settleUi(15);
      expect(ui.store.exportDocument().nodes[0]?.motion?.rotation?.enabled).toBe(true);

      // Batch Delete + Undo
      ui.byTestId("motion-row-checkbox-pump-a-rotation")!.click();
      await settleUi(10);
      ui.byTestId("motion-batch-delete")!.click();
      await settleUi(10);
      ui.byTestId("motion-batch-confirm")!.click();
      await settleUi(15);
      expect(ui.store.exportDocument().nodes[0]?.motion?.rotation).toBeUndefined();
      ui.store.undo();
      await settleUi(15);
      expect(ui.store.exportDocument().nodes[0]?.motion?.rotation?.enabled).toBe(true);

      // Group by devices/fields with multi-field row produces zero duplicate-key warnings
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        await chooseShadcnSelectOption(
          ui.shell,
          ui.byTestId("motion-manager-filter-group")!,
          "fields",
        );
        await chooseShadcnSelectOption(
          ui.shell,
          ui.byTestId("motion-manager-filter-group")!,
          "devices",
        );
        await chooseShadcnSelectOption(
          ui.shell,
          ui.byTestId("motion-manager-filter-group")!,
          "__empty__",
        );
        expect(warnSpy.mock.calls.some((args) => String(args[0]).includes("Duplicate keys"))).toBe(
          false,
        );
      } finally {
        warnSpy.mockRestore();
      }

      // Batch rebind with async device loading state & caution banner
      ui.byTestId("motion-manager-rebind-trigger")!.click();
      await nextTick();
      expect(ui.byTestId("motion-rebind-panel")).not.toBeNull();
      expect(ui.byTestId("motion-rebind-caution")).not.toBeNull();
      expect(ui.byTestId("motion-rebind-loading")).not.toBeNull();
      expect(ui.byTestId<HTMLButtonElement>("motion-rebind-confirm")!.disabled).toBe(true);
      releaseDevices();
      await vi.waitFor(() => {
        expect(ui.byTestId("motion-rebind-loading")).toBeNull();
        expect(ui.byTestId("motion-rebind-device-select")).not.toBeNull();
      });
      await chooseShadcnSelectOption(
        ui.shell,
        ui.byTestId("motion-rebind-device-select")!,
        "pump-new",
      );
      ui.byTestId("motion-rebind-confirm")!.click();
      await settleUi(15);
      expect(ui.store.exportDocument().dataSources.bindings["pump-a"]?.deviceId).toBe("pump-new");

      // Esc closes dialog and restores focus to toolbar trigger
      dialog.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
      await settleUi(25);
      expect(ui.byTestId("motion-manager-dialog")).toBeNull();
      expect(document.activeElement).toBe(trigger);
    } finally {
      ui.dispose();
    }
  });

  it("supports copy preflight wizard, shared template publish/detach/delete with undo, orchestration editors, and audit locate-fix drill-down", async () => {
    const doc = createWorkbenchDoc();
    // Fix event source upfront so pump-a can save & copy cleanly, leaving travel & sequence errors for audit/orchestration
    delete doc.nodes[0]!.motion!.events;
    const ui = await mountWorkbenchShell({ doc });
    try {
      // Select pump-a so edit-mode realtime sample loads into dataService cache
      ui.store.setSelectedNodeIds(["pump-a"]);
      await settleUi(25);
      // Save shared template & preset for Tab 2
      ui.store.executeMotionCommand(saveMotionEntry("pump-a", "标准循环泵模板", "template"));
      ui.store.executeMotionCommand(saveMotionEntry("pump-a", "水泵独立预设", "preset"));
      await settleUi(15);

      ui.byTestId("motion-manager-trigger")!.click();
      await settleUi(20);

      // Copy preflight wizard from Tab 1 row menu:
      // Edit remap input (dirtying mapping in adapt mode), then switch to visual mode -> confirm must NOT stay locked
      ui.byTestId("motion-row-menu-pump-a-rotation")!.click();
      await settleUi(15);
      ui.byTestId("motion-row-copy-pump-a")!.click();
      await settleUi(15);
      expect(ui.byTestId("motion-copy-preflight-panel")).not.toBeNull();
      const remapInput = ui.byTestId<HTMLInputElement>("motion-copy-remap-runningStatus");
      expect(remapInput).not.toBeNull();
      await setTextInput(remapInput!, "otherField");
      expect(ui.byTestId<HTMLButtonElement>("motion-copy-confirm")!.disabled).toBe(true);
      await chooseShadcnSelectOption(ui.shell, ui.byTestId("motion-copy-mode-select")!, "visual");
      ui.byTestId("motion-copy-select-compatible")!.click();
      await settleUi(10);
      expect(ui.byTestId<HTMLButtonElement>("motion-copy-confirm")!.disabled).toBe(false);
      ui.byTestId("motion-copy-confirm")!.click();
      await settleUi(15);
      expect(ui.store.exportDocument().nodes[1]?.motion?.rotation?.enabled).toBe(false);

      // Tab 2: Templates & Presets
      ui.byTestId("motion-manager-tab-library")!.click();
      await settleUi(15);
      expect(ui.byTestId("motion-library-templates-section")).not.toBeNull();
      expect(ui.byTestId("motion-library-presets-section")).not.toBeNull();
      const templateEntry = ui.store
        .exportDocument()
        .canvas.motion!.library!.find((e) => e.kind === "template")!;
      const presetEntry = ui.store
        .exportDocument()
        .canvas.motion!.library!.find((e) => e.kind === "preset")!;

      // Apply template to pump-b via applyEntry preflight wizard
      ui.byTestId(`motion-library-apply-${templateEntry.id}`)!.click();
      await settleUi(15);
      ui.byTestId("motion-copy-target-pump-b")!.click();
      await settleUi(10);
      ui.byTestId("motion-copy-confirm")!.click();
      await settleUi(15);
      expect(ui.store.exportDocument().nodes[1]?.motionTemplate?.id).toBe(templateEntry.id);
      expect(ui.store.exportDocument().nodes[1]?.motion?.rotation?.rpm).toBe(24);

      // Mutate pump-a rotation rpm and publish shared template update to all subscribers
      const pumpARot = ui.store.exportDocument().nodes[0]!.motion!.rotation!;
      ui.store.executeMotionCommand(
        createSetRotationRuleCommand("pump-a", { ...pumpARot, rpm: 48 }),
      );
      await settleUi(15);
      ui.byTestId(`motion-library-publish-${templateEntry.id}`)!.click();
      await settleUi(15);
      expect(ui.byTestId("motion-copy-preflight-panel")).not.toBeNull();
      expect(ui.byTestId("motion-publish-keep-previous")).not.toBeNull();
      ui.byTestId("motion-copy-confirm")!.click();
      await settleUi(15);
      expect(ui.store.exportDocument().nodes[1]?.motion?.rotation?.rpm).toBe(48);
      expect(ui.store.exportDocument().nodes[1]?.motionTemplate?.version).toBe(
        ui.store.exportDocument().nodes[0]?.motionTemplate?.version,
      );

      // Delete preset entry with confirmation + undo
      ui.byTestId(`motion-library-delete-${presetEntry.id}`)!.click();
      await settleUi(10);
      expect(ui.byTestId("motion-library-delete-confirm-panel")).not.toBeNull();
      ui.byTestId("motion-library-delete-confirm")!.click();
      await settleUi(15);
      expect(ui.store.exportDocument().canvas.motion?.library).toHaveLength(1);
      ui.store.undo();
      await settleUi(15);
      expect(ui.store.exportDocument().canvas.motion?.library).toHaveLength(2);

      // Detach template reference
      ui.byTestId("motion-library-ref-detach-pump-a")!.click();
      await settleUi(15);
      expect(ui.store.exportDocument().nodes[0]?.motionTemplate).toBeUndefined();

      // Tab 3: Orchestration (Scene + Travel repair + Sequence quick-fix)
      ui.byTestId("motion-manager-tab-orchestration")!.click();
      await settleUi(15);
      expect(ui.byTestId("motion-orchestration-scene-section")).not.toBeNull();
      expect(ui.byTestId("motion-orchestration-travel-section")).not.toBeNull();
      expect(ui.byTestId("motion-orchestration-sequence-section")).not.toBeNull();

      // Save scene transition
      await setTextInput(ui.byTestId<HTMLInputElement>("scene-delay-input")!, "300");
      ui.byTestId("scene-save-btn")!.click();
      await settleUi(15);
      expect(ui.store.exportDocument().nodes[0]?.motion?.events?.[0]).toMatchObject({
        event: "scene-enter",
        effect: "transition",
        delayMs: 300,
      });

      // Sequence quick-fix clears broken predecessor ("ghost-step")
      expect(ui.byTestId("sequence-quick-fix-pump-a")).not.toBeNull();
      ui.byTestId("sequence-quick-fix-pump-a")!.click();
      await settleUi(15);
      expect(ui.store.exportDocument().nodes[0]?.sequence?.after).toBeUndefined();

      // Tab 4: Publish Audit -> Locate & Fix drills directly into cart-1 travel rule detail
      ui.byTestId("motion-manager-tab-audit")!.click();
      await settleUi(15);
      expect(ui.byTestId("motion-audit-errors-section")).not.toBeNull();
      const travelErrorCard = [...ui.shell.querySelectorAll('[data-severity="error"]')].find((el) =>
        el.textContent?.includes("cart-1"),
      );
      expect(travelErrorCard).toBeDefined();
      travelErrorCard!.querySelector<HTMLButtonElement>("button")!.click();
      await settleUi(25);

      // Dialog closed, cart-1 selected, NodeMotionPanel drilled straight into Path Travel detail,
      // and focus was NOT stolen back to motion-manager-trigger
      expect(ui.byTestId("motion-manager-dialog")).toBeNull();
      expect(ui.store.selectedNodeIds).toEqual(["cart-1"]);
      expect(ui.byTestId("motion-rule-detail")).not.toBeNull();
      await settleUi(40);
      expect(document.activeElement).not.toBe(ui.byTestId("motion-manager-trigger"));
    } finally {
      ui.dispose();
    }
  });

  it("auto-refreshes publish audit when switching to the Audit tab after realtime data arrives", async () => {
    let releaseRealtime: () => void = () => {};
    const realtimeGate = new Promise<void>((resolve) => {
      releaseRealtime = resolve;
    });
    const ui = await mountWorkbenchShell({
      executor: createExecutor({ realtimeGate: () => realtimeGate }),
    });
    try {
      // Select pump-a so DataBindingsPanel starts the gated /realtime request
      ui.store.setSelectedNodeIds(["pump-a"]);
      await settleUi(15);
      ui.byTestId("motion-manager-trigger")!.click();
      await settleUi(20);
      // Realtime not yet resolved -> unverified device warning counted in Audit tab badge
      const initialWarnings = Number(
        ui.byTestId("motion-manager-audit-warning-badge")?.textContent?.trim() ?? "0",
      );
      expect(initialWarnings).toBeGreaterThan(0);

      // Realtime resolves while user stays on Tab 1 (no document revision bump)
      releaseRealtime();
      await settleUi(35);

      // Switching directly to Audit tab automatically re-evaluates checkMotionPublish
      ui.byTestId("motion-manager-tab-audit")!.click();
      await settleUi(20);
      const refreshedWarnings = Number(
        ui.byTestId("motion-manager-audit-warning-badge")?.textContent?.trim() ?? "0",
      );
      expect(refreshedWarnings).toBeLessThan(initialWarnings);
    } finally {
      ui.dispose();
    }
  });

  it("hides and disables write operations in read-only/preview mode and returns focus on Esc", async () => {
    const ui = await mountWorkbenchShell({ mode: EditorMode.PREVIEW, readOnly: true });
    try {
      const trigger = ui.byTestId<HTMLButtonElement>("motion-manager-trigger")!;
      trigger.click();
      await settleUi(20);

      const dialog = ui.byTestId("motion-manager-dialog")!;
      expect(dialog).not.toBeNull();
      expect(ui.byTestId("motion-manager-readonly-badge")).not.toBeNull();
      expect(ui.byTestId("motion-manager-select-all")).toBeNull();
      expect(ui.byTestId("motion-manager-batch-bar")).toBeNull();
      expect(ui.byTestId("motion-manager-rebind-trigger")).toBeNull();
      expect(ui.byTestId("motion-row-menu-pump-a-rotation")).toBeNull();

      ui.byTestId("motion-manager-tab-orchestration")!.click();
      await settleUi(15);
      expect(ui.byTestId("scene-save-btn")).toBeNull();
      expect(ui.byTestId("travel-save-btn")).toBeNull();
      expect(ui.byTestId("sequence-retime-btn")).toBeNull();

      ui.byTestId("motion-manager-tab-audit")!.click();
      await settleUi(15);
      expect(ui.byTestId("motion-audit-fix-error-0")).toBeNull();

      dialog.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
      await settleUi(25);
      expect(ui.byTestId("motion-manager-dialog")).toBeNull();
      expect(document.activeElement).toBe(trigger);
    } finally {
      ui.dispose();
    }
  });
});
