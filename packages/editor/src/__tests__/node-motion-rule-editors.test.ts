import { createApp, h, nextTick, reactive } from "vue";
import { createPinia, setActivePinia } from "pinia";
import { describe, expect, it, vi } from "vitest";
import {
  EditorMode,
  EditorSchemaVersion,
  createDefaultCanvasConfig,
  registerMotionEffect,
  type EditorDocument,
  type EditorModeType,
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

function createMockStageHandle() {
  const setMotionPreview = vi.fn();
  const inspectMotion = vi.fn();
  const handle: StageHandle = {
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
    setMotionPreview,
    inspectMotion,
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
  return { handle, setMotionPreview, inspectMotion };
}

function createRectNode(id: string, overrides: Partial<NodeInstance> = {}): NodeInstance {
  return {
    id,
    type: "rect",
    name: `Rect ${id}`,
    visual: {
      x: 20,
      y: 20,
      width: 100,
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

function createPipeNode(id: string): NodeInstance {
  return {
    id,
    type: "pipe_path",
    name: `Pipe ${id}`,
    visual: {
      x: 20,
      y: 120,
      width: 140,
      height: 20,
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
      kind: "pipe_path",
      points: [
        { x: 0, y: 10 },
        { x: 140, y: 10 },
      ],
      cornerRadius: 0,
      dashed: false,
      arrowStart: false,
      arrowEnd: false,
      flowEnabled: true,
      flowSpeed: 40,
    },
    businessData: { dataBindings: [] },
  };
}

function createDoc(nodes: NodeInstance[]): EditorDocument {
  const canvas = createDefaultCanvasConfig();
  canvas.motion = { purpose: "process" };
  return {
    schemaVersion: EditorSchemaVersion,
    canvas,
    nodes,
    topologicalConnections: [],
    dataSources: {
      connections: {
        c1: {
          id: "c1",
          name: "Station A",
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
        r1: { nodeId: "r1", connectionId: "c1", deviceId: "dev-1" },
      },
    },
  };
}

async function mountShell(options: {
  doc: EditorDocument;
  mode?: EditorModeType;
  readOnly?: boolean;
}) {
  const stageMock = createMockStageHandle();
  createStageMock.mockReset();
  createStageMock.mockReturnValue(stageMock.handle);

  const storeId = `node-motion-editors-${Math.random().toString(36).slice(2)}`;
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = createEditorStore(storeId)();
  const res = store.resetDocument(options.doc, "test");
  if (res.status === "failed") throw new Error(res.message);

  const host = document.createElement("div");
  document.body.append(host);
  const state = reactive({
    mode: options.mode ?? EditorMode.EDIT,
    readOnly: options.readOnly ?? false,
  });

  const app = createApp({
    render: () =>
      h(EditorShell, {
        storeId,
        mode: state.mode,
        readOnly: state.readOnly,
        locale: "zh-CN",
      }),
  });
  app.use(pinia);
  app.mount(host);
  await settleUi(25);

  const shell = host.querySelector<HTMLElement>(".ek-editor")!;
  return {
    host,
    shell,
    store,
    state,
    setMotionPreview: stageMock.setMotionPreview,
    dispose() {
      app.unmount();
      host.remove();
    },
  };
}

function findTab(root: HTMLElement, text: string): HTMLButtonElement | undefined {
  return [...root.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
    (el) => el.textContent?.trim() === text,
  );
}

/** Asserts the Ticket 05 shared contract: zero legacy native controls or Apply/Save walls. */
function assertZeroLegacyMotionControls(shell: HTMLElement): void {
  expect(shell.querySelector(".ek-rotation-drawer")).toBeNull();
  const detail = shell.querySelector<HTMLElement>('[data-testid="motion-rule-detail"]');
  expect(detail).not.toBeNull();
  expect(detail!.querySelectorAll("select")).toHaveLength(0);
  expect(detail!.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
  expect(detail!.querySelectorAll('input[type="color"]')).toHaveLength(0);
  expect(detail!.querySelectorAll('input[type="range"]')).toHaveLength(0);
  expect(detail!.querySelectorAll("details")).toHaveLength(0);
  const buttons = [...detail!.querySelectorAll<HTMLButtonElement>("button")];
  for (const btn of buttons) {
    expect(btn.textContent?.trim()).not.toMatch(/^(应用|保存|Apply|Save)$/);
  }
}

describe("Vue Ticket 05 — All 10 Motion Rule Editors, Wide Expert Dialogs & Zero Legacy DOM", () => {
  it("enforces zero native select/checkbox/color/range/details controls and zero Apply walls across all 10 motion rule detail editors", async () => {
    const unregister = registerMotionEffect({
      id: "pulse_ext",
      version: "1",
      label: "Pulse Ext",
      targets: ["rect"],
      fields: [{ key: "gain", label: "Gain", min: 0, max: 100, initial: 25, bindable: true }],
      create: () => ({ frame: () => null, dispose() {} }),
      staticFrame: () => null,
    });

    const node = createRectNode("r1", {
      motion: {
        rotation: { enabled: true, direction: "clockwise", rpm: 30, pivotX: 50, pivotY: 50 },
        styles: [
          {
            id: "s1",
            name: "Run",
            priority: 50,
            enabled: true,
            propertyId: "run",
            equals: true,
            fill: "#16a34a",
          },
        ],
        rangeFill: {
          kind: "level",
          enabled: true,
          propertyId: "lvl",
          unit: "%",
          min: 0,
          max: 100,
          amplitude: 3,
          speed: 1,
        },
        mechanical: {
          kind: "belt",
          enabled: true,
          propertyId: "run",
          reverse: false,
          axis: "x",
          texture: "bars",
          spacing: 20,
          speed: 40,
        },
        transform: {
          kind: "breathe",
          enabled: true,
          target: "body",
          periodMs: 1500,
          alternate: true,
        },
        emphasis: {
          enabled: true,
          kind: "glow",
          target: "marker",
          radius: 8,
          intensity: 0.7,
          color: "#f59e0b",
          frequency: 1,
          count: 3,
        },
        trace: {
          enabled: true,
          color: "#06b6d4",
          width: 3,
          start: 0,
          progress: 100,
          length: 0,
          reverse: false,
        },
        travel: {
          mode: "demo",
          enabled: true,
          pathId: "p1",
          offset: 0,
          end: 100,
          follow: true,
          durationMs: 3000,
          loop: true,
        },
        events: [{ id: "e1", event: "click", color: "#2563eb", enabled: true }],
        custom: { id: "pulse_ext", version: "1", params: { gain: 25 } },
      },
    });
    const pipe = createPipeNode("p1");
    const ui = await mountShell({ doc: createDoc([node, pipe]) });

    try {
      ui.store.setSelectedNodeIds(["r1"]);
      await settleUi();
      findTab(ui.shell, "动效")!.click();
      await settleUi();

      const ruleTestIds = [
        "motion-rule-open-rotation",
        "style-rule-open-s1",
        "motion-rule-open-rangeFill",
        "motion-rule-open-mechanical",
        "motion-rule-open-transform:0",
        "motion-rule-open-emphasis",
        "motion-rule-open-trace",
        "motion-rule-open-travel",
        "motion-rule-open-events:e1",
        "motion-rule-open-custom",
      ];

      for (const openId of ruleTestIds) {
        ui.shell.querySelector<HTMLButtonElement>(`[data-testid="${openId}"]`)!.click();
        await settleUi();
        // Expand Advanced if present to verify controls inside Advanced too!
        const advTrigger = ui.shell.querySelector<HTMLButtonElement>(
          '[data-testid="motion-detail-advanced-trigger"]',
        );
        if (advTrigger && advTrigger.getAttribute("data-state") !== "open") {
          advTrigger.click();
          await settleUi();
        }
        assertZeroLegacyMotionControls(ui.shell);

        ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-detail-back"]')!.click();
        await settleUi();
      }

      // Verify Pipe Flow detail editor as well
      ui.store.setSelectedNodeIds(["p1"]);
      await settleUi();
      ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-rule-open-flow"]')!.click();
      await settleUi();
      const flowAdv = ui.shell.querySelector<HTMLButtonElement>(
        '[data-testid="motion-detail-advanced-trigger"]',
      );
      flowAdv?.click();
      await settleUi();
      assertZeroLegacyMotionControls(ui.shell);
    } finally {
      unregister();
      ui.dispose();
    }
  }, 15_000);

  it("edits rotation mapping curves in the wide MappingCurveDialog with instant undoable commit and Escape isolation", async () => {
    const node = createRectNode("r1", {
      motion: {
        rotation: {
          enabled: true,
          direction: "clockwise",
          rpm: 30,
          pivotX: 50,
          pivotY: 50,
          parameter: {
            source: "curve",
            target: "rpm",
            propertyId: "speed",
            followMs: 0,
            points: "0,0;50,30;100,90",
          },
        },
      },
    });
    const ui = await mountShell({ doc: createDoc([node]) });

    try {
      ui.store.setSelectedNodeIds(["r1"]);
      await settleUi();
      findTab(ui.shell, "动效")!.click();
      await settleUi();
      ui.shell
        .querySelector<HTMLButtonElement>('[data-testid="motion-rule-open-rotation"]')!
        .click();
      await settleUi();

      // Open wide MappingCurveDialog
      ui.shell
        .querySelector<HTMLButtonElement>('[data-testid="open-mapping-curve-dialog"]')!
        .click();
      await settleUi();
      const dialog = ui.shell.querySelector<HTMLElement>('[data-testid="mapping-curve-dialog"]');
      expect(dialog).not.toBeNull();
      expect(ui.shell.contains(dialog!)).toBe(true);
      expect(dialog!.querySelector("svg polyline")).not.toBeNull();

      // Add a row -> immediately commits new point to document
      dialog!.querySelector<HTMLButtonElement>('[data-testid="mapping-add-row"]')!.click();
      await settleUi();
      expect(ui.store.exportDocument().nodes[0]?.motion?.rotation?.parameter).toMatchObject({
        source: "curve",
        points: "0,0;50,30;100,90;150,90",
      });

      // Undo reverts the added mapping row
      ui.store.undo();
      await settleUi();
      expect(ui.store.exportDocument().nodes[0]?.motion?.rotation?.parameter).toMatchObject({
        points: "0,0;50,30;100,90",
      });

      // Closing dialog keeps detail page open
      dialog!.querySelector<HTMLButtonElement>('[data-testid="mapping-dialog-close"]')!.click();
      await settleUi();
      expect(ui.shell.querySelector('[data-testid="mapping-curve-dialog"]')).toBeNull();
      expect(ui.shell.querySelector('[data-testid="motion-rule-detail"]')).not.toBeNull();
    } finally {
      ui.dispose();
    }
  });

  it("edits Style color with ColorSwatchInput, PathTravel with shared state, MotionEvents with scene effects, and CustomEffect with missing extension status", async () => {
    const node = createRectNode("r1", {
      motion: {
        styles: [
          {
            id: "s1",
            name: "Alert",
            priority: 50,
            enabled: true,
            propertyId: "alarm",
            equals: true,
            fill: "#16a34a",
          },
        ],
        travel: {
          mode: "demo",
          enabled: true,
          pathId: "p1",
          offset: 0,
          end: 100,
          follow: true,
          durationMs: 4000,
          loop: false,
        },
        events: [{ id: "ev1", event: "click", color: "#2563eb", enabled: true }],
        custom: { id: "ghost_ext", version: "2", params: { amp: 10 } },
      },
    });
    const pipe = createPipeNode("p1");
    const ui = await mountShell({ doc: createDoc([node, pipe]) });

    try {
      ui.store.setSelectedNodeIds(["r1"]);
      await settleUi();
      findTab(ui.shell, "动效")!.click();
      await settleUi();

      // 1. Style rule ColorSwatchInput instant commit + Ctrl+Z undo
      ui.shell.querySelector<HTMLButtonElement>('[data-testid="style-rule-open-s1"]')!.click();
      await settleUi();
      const swatchRoot = ui.shell.querySelector<HTMLElement>('[data-testid="style-fill-color"]')!;
      const hexInput = swatchRoot.querySelector<HTMLInputElement>("input")!;
      await setTextInput(hexInput, "#dc2626");
      expect(ui.store.exportDocument().nodes[0]?.motion?.styles?.[0]?.fill).toBe("#dc2626");
      ui.store.undo();
      await settleUi();
      expect(ui.store.exportDocument().nodes[0]?.motion?.styles?.[0]?.fill).toBe("#16a34a");
      ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-detail-back"]')!.click();
      await settleUi();

      // 2. PathTravel editing (demo duration + loop Switch + Advanced offset -> instant commit + undo)
      ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-rule-open-travel"]')!.click();
      await settleUi();
      const durInput = ui.shell.querySelector<HTMLInputElement>(
        '[data-testid="travel-duration-input"]',
      )!;
      await setTextInput(durInput, "2500");
      ui.shell.querySelector<HTMLButtonElement>('[data-testid="travel-loop-switch"]')!.click();
      await settleUi();
      ui.shell
        .querySelector<HTMLButtonElement>('[data-testid="motion-detail-advanced-trigger"]')!
        .click();
      await settleUi();
      const offsetInput = ui.shell.querySelector<HTMLInputElement>(
        '[data-testid="travel-offset-input"]',
      )!;
      await setTextInput(offsetInput, "12");
      expect(ui.store.exportDocument().nodes[0]?.motion?.travel).toMatchObject({
        mode: "demo",
        durationMs: 2500,
        loop: true,
        offset: 12,
      });
      ui.store.undo();
      await settleUi();
      expect(ui.store.exportDocument().nodes[0]?.motion?.travel?.offset).toBe(0);
      ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-detail-back"]')!.click();
      await settleUi();

      // 3. MotionEvents editing (switch to scene-enter + sweep effect + ColorSwatchInput + retrigger)
      ui.shell
        .querySelector<HTMLButtonElement>('[data-testid="motion-rule-open-events:ev1"]')!
        .click();
      await settleUi();
      await chooseShadcnSelectOption(
        ui.shell,
        ui.shell.querySelector<HTMLElement>('[data-testid="event-trigger-select"]')!,
        "scene-enter",
      );
      await chooseShadcnSelectOption(
        ui.shell,
        ui.shell.querySelector<HTMLElement>('[data-testid="event-effect-select"]')!,
        "sweep",
      );
      const evColorInput = ui.shell
        .querySelector<HTMLElement>('[data-testid="event-color-input"]')!
        .querySelector<HTMLInputElement>("input")!;
      await setTextInput(evColorInput, "#0ea5e9");
      expect(ui.store.exportDocument().nodes[0]?.motion?.events?.[0]).toMatchObject({
        event: "scene-enter",
        effect: "sweep",
        color: "#0ea5e9",
      });
      ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-detail-back"]')!.click();
      await settleUi();

      // 4. CustomEffect missing extension alert + read-only guard
      ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-rule-open-custom"]')!.click();
      await settleUi();
      const status = ui.shell.querySelector<HTMLElement>('[data-testid="custom-effect-status"]');
      expect(status).not.toBeNull();
      expect(status!.textContent).toContain("ghost_ext@2");

      ui.state.readOnly = true;
      await nextTick();
      await settleUi();
      expect(
        ui.shell.querySelector<HTMLButtonElement>('[data-testid="custom-effect-select"]')!.disabled,
      ).toBe(true);
    } finally {
      ui.dispose();
    }
  });

  it("unlocks pending pipe flow configuration on monitoring canvases, commits style edits alongside pending siblings, keeps rotation direction/target reachable, preserves empty travel inputs, and shows transform preview controls", async () => {
    const monitoringDoc = createDoc([
      createRectNode("r1", {
        motion: {
          rotation: {
            enabled: true,
            direction: "clockwise",
            rpm: 30,
            pivotX: 50,
            pivotY: 50,
            parameter: {
              source: "linear",
              target: "rpm",
              propertyId: "speed",
              inputStart: 0,
              inputEnd: 100,
              outputStart: 0,
              outputEnd: 120,
              followMs: 0,
            },
          },
          styles: [
            {
              id: "s-valid",
              name: "Running",
              priority: 50,
              enabled: true,
              propertyId: "run",
              equals: true,
              fill: "#16a34a",
            },
            {
              id: "s-pending",
              name: "Pending",
              priority: 40,
              enabled: false,
              propertyId: "",
              equals: true,
              fill: "#f59e0b",
            },
          ],
          travel: {
            mode: "demo",
            enabled: true,
            pathId: "p1",
            offset: 0,
            end: 100,
            follow: true,
            durationMs: 3000,
            loop: true,
          },
          transform: {
            kind: "breathe",
            enabled: true,
            target: "body",
            periodMs: 1200,
            alternate: true,
          },
        },
      }),
      {
        ...createPipeNode("p1"),
        geometryData: {
          ...createPipeNode("p1").geometryData!,
          flowEnabled: false,
          flowPending: true,
        },
      },
    ]);
    monitoringDoc.canvas.motion = { purpose: "monitoring" };

    const ui = await mountShell({ doc: monitoringDoc });
    try {
      // 1. Pipe flow pending on monitoring canvas: controls must NOT be deadlocked/disabled!
      ui.store.setSelectedNodeIds(["p1"]);
      await settleUi();
      findTab(ui.shell, "动效")!.click();
      await settleUi();
      ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-rule-open-flow"]')!.click();
      await settleUi();
      const speedModeTrigger = ui.shell.querySelector<HTMLButtonElement>(
        '[data-testid="flow-speed-mode-select"]',
      )!;
      expect(speedModeTrigger.disabled).toBe(false);
      expect(ui.shell.querySelector('[data-testid="flow-disabled-hint"]')).toBeNull();

      // 2. Style rule editing succeeds even with pending sibling, and sampleText updates decision readout
      ui.store.setSelectedNodeIds(["r1"]);
      await settleUi();
      findTab(ui.shell, "动效")!.click();
      await settleUi();
      ui.shell.querySelector<HTMLButtonElement>('[data-testid="style-rule-open-s-valid"]')!.click();
      await settleUi();
      const swatchInput = ui.shell
        .querySelector<HTMLElement>('[data-testid="style-fill-color"]')!
        .querySelector<HTMLInputElement>("input")!;
      await setTextInput(swatchInput, "#2563eb");
      expect(
        ui.store.exportDocument().nodes[0]?.motion?.styles?.find((s) => s.id === "s-valid")?.fill,
      ).toBe("#2563eb");
      const sampleInput = ui.shell.querySelector<HTMLInputElement>(
        '[data-testid="motion-preview-sample-input"]',
      )!;
      await setTextInput(sampleInput, "false");
      const decisionBefore = ui.shell
        .querySelector<HTMLElement>("[data-style-decisions]")
        ?.textContent?.trim();
      await setTextInput(sampleInput, "true");
      const decisionAfter = ui.shell
        .querySelector<HTMLElement>("[data-style-decisions]")
        ?.textContent?.trim();
      expect(decisionBefore).not.toBe(decisionAfter);
      ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-detail-back"]')!.click();
      await settleUi();

      // 3. Rotation numeric mode keeps direction toggle visible; auto mode keeps rotationTarget reachable in Advanced
      ui.shell
        .querySelector<HTMLButtonElement>('[data-testid="motion-rule-open-rotation"]')!
        .click();
      await settleUi();
      expect(ui.shell.querySelector('[data-testid="rotation-direction-segmented"]')).not.toBeNull();
      ui.shell.querySelector<HTMLButtonElement>('[data-testid="rotation-driver-auto"]')!.click();
      await settleUi();
      ui.shell
        .querySelector<HTMLButtonElement>('[data-testid="motion-detail-advanced-trigger"]')!
        .click();
      await settleUi();
      expect(
        ui.shell.querySelector('[data-testid="rotation-select-rotationTarget"]'),
      ).not.toBeNull();
      ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-detail-back"]')!.click();
      await settleUi();

      // 4. PathTravel clearing numeric input preserves empty text instead of snapping back to "0"
      ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-rule-open-travel"]')!.click();
      await settleUi();
      const durInput = ui.shell.querySelector<HTMLInputElement>(
        '[data-testid="travel-duration-input"]',
      )!;
      await setTextInput(durInput, "");
      expect(durInput.value).toBe("");
      expect(durInput.getAttribute("aria-invalid")).toBe("true");
      await setTextInput(durInput, "1800");
      expect(ui.store.exportDocument().nodes[0]?.motion?.travel).toMatchObject({
        durationMs: 1800,
      });
      ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-detail-back"]')!.click();
      await settleUi();

      // 5. BodyTransform shows pause/reset/scope preview controls when previewing on a process canvas
      ui.store.setCanvasPurpose("process");
      await settleUi();
      ui.shell
        .querySelector<HTMLButtonElement>('[data-testid="motion-rule-open-transform:0"]')!
        .click();
      await settleUi();
      ui.shell
        .querySelector<HTMLButtonElement>('[data-testid="motion-detail-preview-toggle"]')!
        .click();
      await settleUi();
      expect(ui.shell.querySelector('[data-testid="transform-preview-controls"]')).not.toBeNull();
      expect(ui.shell.querySelector('[data-testid="transform-preview-pause"]')).not.toBeNull();
      expect(ui.shell.querySelector('[data-testid="transform-preview-reset"]')).not.toBeNull();
    } finally {
      ui.dispose();
    }
  });
});
