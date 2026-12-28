import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import {
  EditorMode,
  EditorSchemaVersion,
  createDefaultCanvasConfig,
  createStage,
  type EditorDocument,
  type EditorModeType,
  type MotionReport,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import { mockMotionEvents } from "../../../editor-core/src/__tests__/mockMotionEvents";
import { playbackDocument } from "../../../editor-core/src/__tests__/pipePlaybackFixture";

import { ReactEditorShell } from "../ReactEditorShell";
import { createEditorController } from "../controller/editorController";
import { chooseShadcnSelectOption, setTextInput, settleUi } from "./shadcnTestHelpers";

vi.mock("@ek-aiot/2d-editor-core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@ek-aiot/2d-editor-core")>();
  return {
    ...actual,
    createStage: vi.fn(),
  };
});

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

function createEmptyDoc(): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: createDefaultCanvasConfig(),
    nodes: [],
    topologicalConnections: [],
    dataSources: { connections: {}, bindings: {} },
  };
}

function createDebugDoc(): EditorDocument {
  const doc = playbackDocument(createEmptyDoc());
  doc.nodes[0]!.name = "主循环泵";
  doc.nodes[0]!.motion = {
    rotation: {
      enabled: true,
      direction: "clockwise",
      rpm: 30,
      pivotX: 50,
      pivotY: 50,
      feedback: { propertyId: "t", running: true },
      parameter: {
        source: "linear",
        propertyId: "t",
        target: "rpm",
        followMs: 200,
        inputStart: 0,
        inputEnd: 100,
        outputStart: 0,
        outputEnd: 60,
      },
    },
    styles: [
      {
        id: "s-run",
        name: "运行绿",
        enabled: true,
        priority: 50,
        propertyId: "t",
        equals: 1,
        fill: "#16a34a",
      },
      {
        id: "s-fault",
        name: "故障红",
        enabled: true,
        priority: 100,
        propertyId: "t",
        equals: 2,
        fill: "#dc2626",
      },
    ],
  };
  return doc;
}

function createSequenceDoc(): EditorDocument {
  const doc = createDebugDoc();
  doc.nodes[0]!.sequence = {
    duration: 1000,
    inputs: [
      {
        connectionId: "station",
        deviceId: "pump",
        propertyId: "t",
        kind: "number",
        value: 42,
      },
    ],
  };
  doc.nodes[1]!.sequence = {
    after: "device",
    relation: "start",
    delay: 400,
    duration: 800,
    inputs: [
      {
        connectionId: "station",
        deviceId: "pump",
        propertyId: "speed",
        kind: "number",
        value: 20,
      },
    ],
  };
  return doc;
}

function createSampleReport(id: string, degraded = true): MotionReport {
  return {
    id,
    source: "live",
    mode: "full",
    paused: false,
    activeEffects: ["rotation"],
    rotation: {
      status: degraded ? "degraded" : "playing",
      playback: "playing",
      feedback: "running",
      feedbackIssue: undefined,
      feedbackFallback: undefined,
      effectiveFeedback: undefined,
      target: "body",
      conditions: [
        { path: "1", op: "all", field: undefined, result: true },
        { path: "1.1", op: "gt", field: "station / pump / t", result: true },
      ],
      inputs: [
        {
          slot: "feedback",
          propertyId: "t",
          device: { connectionId: "station", deviceId: "pump" },
          origin: "live",
          sourceId: undefined,
          sampledAt: undefined,
          receivedAt: undefined,
          quality: "ok",
          visible: true,
          value: true,
        },
        {
          slot: "parameter",
          propertyId: "speed",
          device: { connectionId: "station", deviceId: "pump" },
          origin: "live",
          sourceId: undefined,
          sampledAt: undefined,
          receivedAt: undefined,
          quality: degraded ? "missingField" : "ok",
          visible: true,
          value: undefined,
        },
      ],
      parameterIssue: degraded ? "missingField" : undefined,
      fallback: degraded ? "hold" : undefined,
      parameter: { source: "linear", target: "rpm", value: 30, clamped: false },
      direction: undefined,
      elapsedMs: 1200,
      degrees: 45,
      current: 30,
    },
    styles: [
      {
        id: "s-run",
        name: "运行绿",
        priority: 50,
        status: degraded ? "degraded" : "overridden",
        field: {
          slot: "style",
          propertyId: "t",
          device: { connectionId: "station", deviceId: "pump" },
          origin: "live",
          sourceId: undefined,
          sampledAt: undefined,
          receivedAt: undefined,
          quality: degraded ? "expired" : "ok",
          visible: true,
          value: 1,
        },
        decisions: [
          {
            id: "s-run",
            property: "fill",
            reason: "priority",
            winner: "s-fault",
            final: "#dc2626",
          },
        ],
      },
      {
        id: "s-fault",
        name: "故障红",
        priority: 100,
        status: "active",
        field: {
          slot: "style",
          propertyId: "t",
          device: { connectionId: "station", deviceId: "pump" },
          origin: "live",
          sourceId: undefined,
          sampledAt: undefined,
          receivedAt: undefined,
          quality: "ok",
          visible: true,
          value: 2,
        },
        decisions: [
          {
            id: "s-fault",
            property: "fill",
            reason: "won",
            winner: "s-fault",
            final: "#dc2626",
          },
        ],
      },
    ],
  };
}

function createMockStageHandle() {
  const seekSimulation = vi.fn<StageHandle["seekSimulation"]>();
  const setMotionSimulation = vi.fn<StageHandle["setMotionSimulation"]>();
  const inspectMotion = vi.fn<NonNullable<StageHandle["inspectMotion"]>>();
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
    seekSimulation,
    setMotionSimulation,
    setMotionViewer: vi.fn(),
    setMotionPreview: vi.fn(),
    inspectMotion,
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
  return { handle, seekSimulation, setMotionSimulation, inspectMotion };
}

async function mountShell(
  options: {
    doc?: EditorDocument;
    mode?: EditorModeType;
    readOnly?: boolean;
    locale?: "zh-CN" | "en-US";
    theme?: "light" | "dark";
    bindingValues?: Record<string, number | boolean | string | null>;
    report?: MotionReport;
  } = {},
) {
  installJsdomPolyfills();
  const stage = createMockStageHandle();
  if (options.report) {
    stage.inspectMotion.mockImplementation((id) =>
      id === options.report?.id ? options.report : undefined,
    );
  }
  vi.mocked(createStage).mockReset();
  vi.mocked(createStage).mockReturnValue(stage.handle);

  const controller = createEditorController({
    initialDocument: options.doc ?? createDebugDoc(),
  });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);

  let currentMode: EditorModeType = options.mode ?? EditorMode.EDIT;
  const currentTheme = options.theme ?? "light";
  const currentLocale = options.locale ?? "zh-CN";
  const currentBindingValues = options.bindingValues ?? { "pump:t": 25 };

  const renderShell = async () => {
    await act(async () => {
      root.render(
        <ReactEditorShell
          controller={controller}
          mode={currentMode}
          readOnly={options.readOnly ?? false}
          locale={currentLocale}
          theme={currentTheme}
          bindingValues={currentBindingValues}
        />,
      );
    });
    await settleUi(20);
  };

  await renderShell();
  const shell = host.querySelector<HTMLElement>(".ek-editor-react")!;
  const byTestId = <T extends HTMLElement = HTMLElement>(id: string) =>
    shell.querySelector<T>(`[data-testid="${id}"]`);

  return {
    shell,
    controller,
    stage,
    byTestId,
    async setMode(mode: EditorModeType) {
      currentMode = mode;
      await renderShell();
    },
    async dispose() {
      await act(async () => {
        root.unmount();
      });
      host.remove();
    },
  };
}

describe("React Canvas MotionDebugDock (Ticket 09)", () => {
  it("starts collapsed by default, links corner status capsules and toolbar trigger, supports compact/standard toggle + drag resize, and uses zero hardcoded white classes in dark mode", async () => {
    const ui = await mountShell({
      doc: createSequenceDoc(),
      theme: "dark",
      report: createSampleReport("device", true),
    });
    try {
      expect(ui.shell.getAttribute("data-ek-theme")).toBe("dark");
      expect(ui.byTestId("motion-debug-dock")).toBeNull();
      expect(ui.byTestId("motion-debug-dock-trigger")).not.toBeNull();

      const simCapsule = ui.byTestId("debug-capsule-simulation")!;
      const tlCapsule = ui.byTestId("debug-capsule-timeline")!;
      const diagCapsule = ui.byTestId("debug-capsule-diagnostics")!;
      expect(simCapsule).not.toBeNull();
      expect(tlCapsule.textContent).toContain("2");
      expect(diagCapsule.textContent).toContain("2 条动效异常");
      expect(diagCapsule.className).toContain("ek-debug-capsule--error");

      await act(async () => {
        diagCapsule.click();
      });
      await settleUi(25);
      const dock = ui.byTestId("motion-debug-dock")!;
      expect(dock).not.toBeNull();
      expect(ui.byTestId("debug-diagnostics-tab")).not.toBeNull();
      expect(dock.innerHTML).not.toContain("bg-white");
      expect(dock.innerHTML).not.toContain("text-slate-900");
      expect(dock.innerHTML).not.toContain("text-blue-700");

      expect(dock.getAttribute("data-dock-density")).toBe("compact");
      await act(async () => {
        ui.byTestId("debug-dock-height-toggle")!.click();
      });
      await settleUi(10);
      expect(dock.getAttribute("data-dock-density")).toBe("standard");

      const handle = ui.byTestId("debug-dock-resize-handle")!;
      await act(async () => {
        handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
      });
      await settleUi(10);
      expect(dock.style.height).toMatch(/^\d+px$/);

      await act(async () => {
        dock.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      });
      await settleUi(15);
      expect(ui.byTestId("motion-debug-dock")).toBeNull();
    } finally {
      await ui.dispose();
    }
  });

  it("handles Tab 1 simulation, sample exclusion, scenario recording/replay, active collapsed capsule clock, and ADR-0084 cleanup on mode/doc/unmount", async () => {
    const ui = await mountShell({
      doc: createDebugDoc(),
      bindingValues: { "pump:t": 33 },
    });
    try {
      await act(async () => {
        ui.byTestId("debug-capsule-simulation")!.click();
      });
      await settleUi(20);
      expect(ui.byTestId("debug-sim-context-badge")).not.toBeNull();

      await act(async () => {
        ui.byTestId("debug-sim-toggle")!.click();
      });
      await settleUi(15);
      expect(ui.stage.setMotionSimulation).toHaveBeenCalled();

      await act(async () => {
        ui.byTestId("sim-row-sample-0")!.click();
      });
      await settleUi(10);
      expect(ui.byTestId("sim-sample-excluded")).not.toBeNull();
      expect(ui.byTestId("sim-row-sampled-0")).not.toBeNull();

      await setTextInput(ui.byTestId<HTMLInputElement>("sim-row-value-0")!, "48");
      await setTextInput(ui.byTestId<HTMLInputElement>("sim-scenario-name")!, "PeakLoad");
      await setTextInput(ui.byTestId<HTMLInputElement>("sim-scenario-time")!, "1500");
      await act(async () => {
        ui.byTestId("sim-record-frame")!.click();
      });
      await settleUi(10);
      await act(async () => {
        ui.byTestId("sim-save-scenario")!.click();
      });
      await settleUi(15);
      expect(ui.controller.exportDocument().canvas.motion?.scenarios?.[0]?.name).toBe("PeakLoad");

      await act(async () => {
        ui.byTestId("debug-sim-toggle")!.click();
      });
      await settleUi(15);
      await chooseShadcnSelectOption(ui.shell, ui.byTestId("sim-load-scenario")!, "PeakLoad");
      await settleUi(15);
      await setTextInput(ui.byTestId<HTMLInputElement>("sim-scenario-seek")!, "1500");
      await act(async () => {
        ui.byTestId("debug-dock-close")!.click();
      });
      await settleUi(15);

      const activeCapsule = ui.byTestId("debug-capsule-simulation")!;
      expect(activeCapsule.className).toContain("ek-debug-capsule--sim");
      expect(activeCapsule.textContent).toContain("模拟中");
      expect(activeCapsule.textContent).toContain("1.5s");

      // Exiting edit mode clears simulation context automatically (ADR-0084)
      ui.stage.setMotionSimulation.mockClear();
      await ui.setMode(EditorMode.DISPLAY);
      expect(ui.stage.setMotionSimulation).toHaveBeenCalledWith(null);
      expect(ui.byTestId("debug-capsule-simulation")).toBeNull();

      // Returning to edit mode and replacing document clears active simulation & dock
      await ui.setMode(EditorMode.EDIT);
      await act(async () => {
        ui.byTestId("debug-capsule-simulation")!.click();
      });
      await settleUi(15);
      await act(async () => {
        ui.byTestId("debug-sim-toggle")!.click();
      });
      await settleUi(15);
      ui.stage.setMotionSimulation.mockClear();
      await act(async () => {
        ui.controller.resetDocument(createEmptyDoc(), {
          lifecycleType: "replace",
          reason: "switch-doc",
        });
      });
      await settleUi(20);
      expect(ui.stage.setMotionSimulation).toHaveBeenCalledWith(null);
      expect(ui.byTestId("motion-debug-dock")).toBeNull();
    } finally {
      await ui.dispose();
    }
  });

  it("handles Tab 2 timeline track retiming, Escape drag cancel, inline step editing, keyframes, and undo", async () => {
    const ui = await mountShell({ doc: createSequenceDoc() });
    try {
      await act(async () => {
        ui.byTestId("debug-capsule-timeline")!.click();
      });
      await settleUi(25);
      expect(ui.byTestId("debug-timeline-tab")).not.toBeNull();
      expect(ui.stage.seekSimulation).toHaveBeenCalled();

      // Pointer drag move with Escape cancels cleanly without mutating document
      const moveBtn = ui.shell.querySelector<HTMLButtonElement>('button[name="move-device"]')!;
      await act(async () => {
        moveBtn.dispatchEvent(
          new MouseEvent("pointerdown", { button: 0, clientX: 0, bubbles: true }),
        );
        moveBtn.dispatchEvent(
          new MouseEvent("pointermove", { button: 0, clientX: 30, bubbles: true }),
        );
        ui.byTestId("motion-debug-dock")!.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        );
        moveBtn.dispatchEvent(
          new MouseEvent("pointerup", { button: 0, clientX: 30, bubbles: true }),
        );
      });
      await settleUi(15);
      expect(ui.byTestId("motion-debug-dock")).not.toBeNull();
      expect(ui.controller.exportDocument().nodes[0]?.sequence?.delay).toBeUndefined();

      // Keyboard ArrowLeft trims end handle and supports undo
      const endBtn = ui.shell.querySelector<HTMLButtonElement>('button[name="end-device"]')!;
      await act(async () => {
        endBtn.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
      });
      await settleUi(15);
      expect(ui.controller.exportDocument().nodes[0]?.sequence?.duration).toBe(900);
      await act(async () => {
        ui.controller.actions.undo();
      });
      await settleUi(15);
      expect(ui.controller.exportDocument().nodes[0]?.sequence?.duration).toBe(1000);

      // Open keyframe editor, add keyframe, save, undo
      await act(async () => {
        ui.shell.querySelector<HTMLButtonElement>('button[name="keys-device"]')!.click();
      });
      await settleUi(15);
      await setTextInput(ui.byTestId<HTMLInputElement>("timeline-key-time")!, "500");
      await setTextInput(ui.byTestId<HTMLInputElement>("timeline-key-value")!, "80");
      await act(async () => {
        ui.byTestId("timeline-save-key-btn")!.click();
      });
      await settleUi(15);
      expect(ui.controller.exportDocument().nodes[0]?.sequence?.inputs[0]?.keyframes).toEqual([
        { at: 500, value: 80, easing: "linear" },
      ]);
      await act(async () => {
        ui.controller.actions.undo();
      });
      await settleUi(15);
      expect(
        ui.controller.exportDocument().nodes[0]?.sequence?.inputs[0]?.keyframes,
      ).toBeUndefined();

      // Inline step editor from left track tree updates step duration cleanly
      await act(async () => {
        ui.byTestId("timeline-edit-step-device")!.click();
      });
      await settleUi(15);
      await setTextInput(ui.byTestId<HTMLInputElement>("tl-step-duration")!, "1200");
      await act(async () => {
        ui.byTestId("tl-step-save-btn")!.click();
      });
      await settleUi(15);
      expect(ui.controller.exportDocument().nodes[0]?.sequence?.duration).toBe(1200);
    } finally {
      await ui.dispose();
    }
  });

  it("renders Tab 3 structured diagnostics cards without <pre>, syncs selection, and drills into rule settings & field binding", async () => {
    const ui = await mountShell({
      doc: createDebugDoc(),
      report: createSampleReport("device", true),
    });
    try {
      await act(async () => {
        ui.byTestId("debug-capsule-diagnostics")!.click();
      });
      await settleUi(25);

      const reportPanel = ui.byTestId("diag-report-panel")!;
      expect(reportPanel).not.toBeNull();
      expect(reportPanel.querySelector("pre")).toBeNull();
      expect(ui.byTestId("diag-rotation-card")?.textContent).toContain("station / pump / speed");
      expect(ui.byTestId("diag-style-card-s-run")?.textContent).toContain("s-fault");
      expect(ui.byTestId("diag-style-card-s-fault")?.textContent).toContain("#dc2626");

      await act(async () => {
        ui.byTestId("diag-locate-rotation")!.click();
      });
      await settleUi(25);
      expect(ui.controller.getSnapshot().selectedNodeIds).toEqual(["device"]);
      expect(
        ui.shell
          .querySelector('[data-testid="motion-rule-detail"]')
          ?.getAttribute("data-detail-rule-id"),
      ).toBe("rotation");

      await act(async () => {
        ui.byTestId("diag-locate-style-field-s-run")!.click();
      });
      await settleUi(25);
      expect(
        ui.shell
          .querySelector('[data-testid="motion-rule-detail"]')
          ?.getAttribute("data-detail-rule-id"),
      ).toBe("styles:s-run");
    } finally {
      await ui.dispose();
    }
  });

  it("clears simulation context on shell unmount and stays operable in narrow viewports", async () => {
    const ui = await mountShell({
      doc: createSequenceDoc(),
      report: createSampleReport("device", false),
    });
    Object.defineProperty(ui.shell, "clientWidth", { value: 480, configurable: true });
    await act(async () => {
      ui.byTestId("debug-capsule-simulation")!.click();
    });
    await settleUi(20);
    await act(async () => {
      ui.byTestId("debug-sim-toggle")!.click();
    });
    await settleUi(15);
    expect(ui.byTestId("motion-debug-dock")).not.toBeNull();
    expect(ui.byTestId("debug-dock-tab-timeline")).not.toBeNull();
    expect(ui.byTestId("debug-dock-tab-diagnostics")).not.toBeNull();

    // Unmounting shell automatically stops simulation and clears stage simulation context (ADR-0084)
    ui.stage.setMotionSimulation.mockClear();
    await ui.dispose();
    expect(ui.stage.setMotionSimulation).toHaveBeenCalledWith(null);
  });

  it("isolates canvas hotkeys while allowing Ctrl+Z undo, renders localized labels, supports idle sequence controls and timeline signal fields", async () => {
    const ui = await mountShell({
      doc: createSequenceDoc(),
      report: createSampleReport("device", false),
    });
    try {
      // 1. Diagnostics tab renders localized Elapsed/Angle labels in zh-CN
      await act(async () => {
        ui.byTestId("debug-capsule-diagnostics")!.click();
      });
      await settleUi(20);
      const rotCardText = ui.byTestId("diag-rotation-card")?.textContent ?? "";
      expect(rotCardText).toContain("已运行");
      expect(rotCardText).toContain("当前角度");
      expect(rotCardText).not.toContain("Elapsed");
      expect(rotCardText).not.toContain("Angle");

      // 2. Idle sequence playback exposes pause/stop controls and hands off cleanly to Timeline tab
      await act(async () => {
        ui.byTestId("debug-dock-tab-simulation")!.click();
      });
      await settleUi(15);
      await act(async () => {
        ui.byTestId("sim-idle-play-sequence")!.click();
      });
      await settleUi(15);
      expect(ui.byTestId("sim-pause-sequence")).not.toBeNull();
      expect(ui.byTestId("sim-stop-sequence")).not.toBeNull();
      expect(ui.byTestId("debug-sim-toggle")?.textContent).toContain("开启模拟");

      ui.stage.setMotionSimulation.mockClear();
      await act(async () => {
        ui.byTestId("debug-dock-tab-timeline")!.click();
      });
      await settleUi(20);
      expect(ui.stage.setMotionSimulation).toHaveBeenCalledWith(null);

      // 3. Timeline zoom buttons have localized zh-CN aria-labels
      expect(
        ui.shell
          .querySelector<HTMLButtonElement>('button[name="zoomOut"]')
          ?.getAttribute("aria-label"),
      ).toBe("缩小时间轴");
      expect(
        ui.shell
          .querySelector<HTMLButtonElement>('button[name="zoomIn"]')
          ?.getAttribute("aria-label"),
      ).toBe("放大时间轴");

      // 4. Keyboard isolation: ArrowLeft/Delete inside dock do NOT nudge/delete selected canvas node,
      // while Ctrl+Z inside dock DOES undo the timeline edit
      await act(async () => {
        ui.controller.actions.setSelectedNodeIds(["device"]);
      });
      await settleUi(10);
      const originalX = ui.controller.exportDocument().nodes[0]!.visual.x;
      const endBtn = ui.shell.querySelector<HTMLButtonElement>('button[name="end-device"]')!;
      await act(async () => {
        endBtn.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true }),
        );
      });
      await settleUi(15);
      expect(ui.controller.exportDocument().nodes[0]?.visual.x).toBe(originalX);
      expect(ui.controller.exportDocument().nodes[0]?.sequence?.duration).toBe(900);

      await act(async () => {
        endBtn.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true }),
        );
      });
      await settleUi(15);
      expect(ui.controller.exportDocument().nodes.some((n) => n.id === "device")).toBe(true);

      await act(async () => {
        endBtn.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "z",
            ctrlKey: true,
            bubbles: true,
            cancelable: true,
          }),
        );
      });
      await settleUi(15);
      expect(ui.controller.exportDocument().nodes[0]?.sequence?.duration).toBe(1000);

      // 5. Timeline inline step editor exposes conditional signal/timeout fields and reports missing_signal accurately
      const secondId = ui.controller.exportDocument().nodes[1]!.id;
      await act(async () => {
        ui.byTestId(`timeline-edit-step-${secondId}`)!.click();
      });
      await settleUi(15);
      await chooseShadcnSelectOption(document.body, ui.byTestId("tl-step-relation")!, "event");
      await settleUi(15);
      expect(ui.byTestId("tl-step-signal")).not.toBeNull();
      expect(ui.byTestId("tl-step-timeout")).not.toBeNull();
      await act(async () => {
        ui.byTestId("tl-step-save-btn")!.click();
      });
      await settleUi(10);
      expect(
        ui.byTestId("timeline-step-editor")?.querySelector('[role="alert"]')?.textContent,
      ).toContain("信号名");
      await setTextInput(ui.byTestId<HTMLInputElement>("tl-step-signal")!, "valveReady");
      await act(async () => {
        ui.byTestId("tl-step-save-btn")!.click();
      });
      await settleUi(15);
      const updatedSecond = ui.controller.exportDocument().nodes.find((n) => n.id === secondId);
      expect(updatedSecond?.sequence?.relation).toBe("event");
      expect(updatedSecond?.sequence?.signal).toBe("valveReady");
    } finally {
      await ui.dispose();
    }
  });
});
