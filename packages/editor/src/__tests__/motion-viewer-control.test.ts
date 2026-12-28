import { createApp, h, reactive } from "vue";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EMPTY_SELECT_VALUE,
  EditorMode,
  EditorSchemaVersion,
  createDefaultCanvasConfig,
  type EditorDocument,
  type EditorModeType,
  type MotionMetrics,
  type MotionViewer,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import { mockMotionEvents } from "../../../editor-core/src/__tests__/mockMotionEvents";
import { playbackDocument } from "../../../editor-core/src/__tests__/pipePlaybackFixture";

import EditorShell from "../app/EditorShell.vue";
import { createEditorStore } from "../stores/editor.store";
import { EditorThemeMode } from "../types/ui";
import { chooseShadcnSelectOption, settleUi } from "./shadcnTestHelpers";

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

function createMatchMediaMock(initialMatches = false) {
  let matches = initialMatches;
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const mql = {
    get matches() {
      return matches;
    },
    media: "(prefers-reduced-motion: reduce)",
    onchange: null,
    addEventListener: vi.fn((type: string, cb: EventListenerOrEventListenerObject) => {
      if (type === "change" && typeof cb === "function") {
        listeners.add(cb as (event: MediaQueryListEvent) => void);
      }
    }),
    removeEventListener: vi.fn((type: string, cb: EventListenerOrEventListenerObject) => {
      if (type === "change" && typeof cb === "function") {
        listeners.delete(cb as (event: MediaQueryListEvent) => void);
      }
    }),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(() => true),
  } as unknown as MediaQueryList;

  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => mql),
  );

  return {
    setMatches(next: boolean) {
      matches = next;
      const event = { matches: next, media: mql.media } as MediaQueryListEvent;
      for (const listener of listeners) listener(event);
    },
    mql,
  };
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

function createViewerDoc(withEntrance = false): EditorDocument {
  const doc = playbackDocument(createEmptyDoc());
  doc.nodes[0]!.name = "主循环泵";
  if (withEntrance) {
    doc.canvas.motion = { ...doc.canvas.motion, purpose: "process" };
    doc.nodes[0]!.motion = {
      ...doc.nodes[0]!.motion,
      events: [
        {
          id: "scene-enter-1",
          event: "scene-enter",
          effect: "transition",
          color: "#0f766e",
          enabled: true,
          durationMs: 600,
          fade: true,
        },
      ],
    };
  }
  return doc;
}

function mountViewerShell(options?: {
  doc?: EditorDocument;
  mode?: EditorModeType;
  locale?: "zh-CN" | "en-US";
  theme?: EditorThemeMode;
  motionViewer?: MotionViewer;
  allowSimulation?: boolean;
  messages?: { motionViewer?: { labels?: { title?: string; pause?: string } } };
}) {
  installJsdomPolyfills();
  let metricsListener: ((metrics: MotionMetrics) => void) | null = null;
  const setMotionViewer = vi.fn();
  const motionEvents = mockMotionEvents();

  const stage: StageHandle = {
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
    setMotionViewer,
    setMotionPreview: vi.fn(),
    setMotionSimulation: vi.fn(),
    seekSimulation: vi.fn(),
    setMotionSources: vi.fn(),
    setProcessTrace: vi.fn(() => true),
    inspectMotion: vi.fn(),
    observeMotionMetrics: vi.fn((listener) => {
      metricsListener = listener;
      return () => {
        if (metricsListener === listener) metricsListener = null;
      };
    }),
    motionEvents,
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
  createStageMock.mockReset();
  createStageMock.mockReturnValue(stage);

  const storeId = `viewer-control-vue-${Math.random().toString(36).slice(2)}`;
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = createEditorStore(storeId)();
  const res = store.resetDocument(options?.doc ?? createViewerDoc(false), "test");
  if (res.status === "failed") throw new Error(res.message);

  const state = reactive<{
    mode: EditorModeType;
    locale: "zh-CN" | "en-US";
    theme: EditorThemeMode;
    motionViewer?: MotionViewer;
    allowSimulation: boolean;
  }>({
    mode: options?.mode ?? EditorMode.PREVIEW,
    locale: options?.locale ?? "zh-CN",
    theme: options?.theme ?? EditorThemeMode.DARK,
    motionViewer: options?.motionViewer,
    allowSimulation: options?.allowSimulation ?? true,
  });

  const host = document.createElement("div");
  document.body.appendChild(host);
  const app = createApp({
    render: () =>
      h(EditorShell, {
        storeId,
        mode: state.mode,
        locale: state.locale,
        theme: state.theme,
        motionViewer: state.motionViewer,
        allowSimulation: state.allowSimulation,
        messages: options?.messages,
      }),
  });
  app.use(pinia);
  app.mount(host);

  const shell = host.querySelector<HTMLElement>(".ek-editor")!;

  return {
    host,
    shell,
    store,
    state,
    stage,
    setMotionViewer,
    motionEvents,
    emitMetrics(metrics: MotionMetrics) {
      metricsListener?.(metrics);
    },
    dispose() {
      app.unmount();
      host.remove();
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Vue MotionViewerControl (Ticket 10)", () => {
  it("respects visibility boundaries across EDIT/PREVIEW/DISPLAY, external motionViewer, and active simulation", async () => {
    createMatchMediaMock(false);
    const ui = mountViewerShell({ mode: EditorMode.EDIT });
    try {
      await settleUi();
      expect(ui.shell.querySelector('[data-testid="motion-viewer-capsule"]')).toBeNull();
      expect(ui.shell.querySelector("details.ek-viewer")).toBeNull();

      ui.state.mode = EditorMode.PREVIEW;
      await settleUi();
      expect(ui.shell.querySelector('[data-testid="motion-viewer-capsule"]')).not.toBeNull();
      expect(ui.shell.querySelector("details.ek-viewer")).toBeNull();

      // External host taking over motionViewer hides the built-in capsule
      ui.state.motionViewer = { paused: false };
      await settleUi();
      expect(ui.shell.querySelector('[data-testid="motion-viewer-capsule"]')).toBeNull();

      ui.state.motionViewer = undefined;
      await settleUi();
      expect(ui.shell.querySelector('[data-testid="motion-viewer-capsule"]')).not.toBeNull();

      // Active simulation panel hides the viewer capsule
      const simCapsule = ui.shell.querySelector<HTMLButtonElement>(
        '[data-testid="debug-capsule-simulation"]',
      );
      expect(simCapsule).not.toBeNull();
      simCapsule!.click();
      await settleUi();
      const simToggle = ui.shell.querySelector<HTMLButtonElement>('[name="simulateInputs"]')!;
      simToggle.click();
      await settleUi();
      expect(ui.shell.querySelector('[data-testid="motion-viewer-capsule"]')).toBeNull();

      // Exiting simulation restores the viewer capsule
      ui.shell.querySelector<HTMLButtonElement>('[name="simulateInputs"]')!.click();
      await settleUi();
      expect(ui.shell.querySelector('[data-testid="motion-viewer-capsule"]')).not.toBeNull();

      // DISPLAY mode renders the capsule with live status
      ui.state.mode = EditorMode.DISPLAY;
      await settleUi();
      expect(ui.shell.querySelector('[data-testid="motion-viewer-capsule"]')).not.toBeNull();
      expect(
        ui.shell.querySelector('[data-testid="motion-viewer-source-badge"]')?.textContent,
      ).toContain("实时");
    } finally {
      ui.dispose();
    }
  });

  it("supports capsule play/pause, skip-entrance shortcut, keyboard Popover toggle, Escape close, and shell dark theme inheritance", async () => {
    createMatchMediaMock(false);
    const ui = mountViewerShell({
      doc: createViewerDoc(true),
      mode: EditorMode.PREVIEW,
      theme: EditorThemeMode.DARK,
    });
    const beforeDoc = JSON.stringify(ui.store.exportDocument());
    try {
      await settleUi();

      // Popover is collapsed by default
      expect(ui.shell.querySelector('[data-testid="motion-viewer-popover"]')).toBeNull();

      // Capsule play/pause button toggles aria-pressed and calls stage.setMotionViewer
      const pauseBtn = ui.shell.querySelector<HTMLButtonElement>(
        '[data-testid="motion-viewer-pause"]',
      )!;
      expect(pauseBtn.getAttribute("aria-pressed")).toBe("false");
      pauseBtn.click();
      await settleUi();
      expect(pauseBtn.getAttribute("aria-pressed")).toBe("true");
      expect(ui.setMotionViewer).toHaveBeenLastCalledWith(
        expect.objectContaining({ paused: true }),
        expect.anything(),
      );

      pauseBtn.click();
      await settleUi();
      expect(pauseBtn.getAttribute("aria-pressed")).toBe("false");
      expect(ui.setMotionViewer).toHaveBeenLastCalledWith(
        expect.objectContaining({ paused: false }),
        expect.anything(),
      );

      // Skip entrance button is visible when scene-enter exists and triggers stage API
      const skipBtn = ui.shell.querySelector<HTMLButtonElement>(
        '[data-testid="motion-viewer-skip-entrance"]',
      )!;
      expect(skipBtn).not.toBeNull();
      skipBtn.click();
      await settleUi();
      expect(ui.motionEvents.skipEntrance).toHaveBeenCalledTimes(1);

      // Keyboard Enter on settings trigger opens Popover mounted inside .ek-editor
      const settingsTrigger = ui.shell.querySelector<HTMLButtonElement>(
        '[data-testid="motion-viewer-settings-trigger"]',
      )!;
      settingsTrigger.focus();
      settingsTrigger.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
      await settleUi();

      const popover = ui.shell.querySelector<HTMLElement>('[data-testid="motion-viewer-popover"]');
      expect(popover).not.toBeNull();
      expect(ui.shell.contains(popover!)).toBe(true);
      expect(popover!.closest(".ek-editor")?.getAttribute("data-ek-theme")).toBe("dark");
      expect(popover!.querySelector("select")).toBeNull();

      // Escape closes Popover and restores focus to settings trigger
      popover!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
      await settleUi();
      expect(ui.shell.querySelector('[data-testid="motion-viewer-popover"]')).toBeNull();
      expect(document.activeElement).toBe(settingsTrigger);

      // Space also toggles Popover open
      settingsTrigger.dispatchEvent(
        new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }),
      );
      await settleUi();
      expect(ui.shell.querySelector('[data-testid="motion-viewer-popover"]')).not.toBeNull();

      // Viewer preference changes never mutate the document or create undo entries
      expect(JSON.stringify(ui.store.exportDocument())).toBe(beforeDoc);
      expect(ui.store.canUndo).toBe(false);
    } finally {
      ui.dispose();
    }
  });

  it("switches data source, scope, motion mode, rate, quality, reacts to OS prefers-reduced-motion, and renders tabular-nums metrics in PREVIEW & DISPLAY", async () => {
    const media = createMatchMediaMock(false);
    const ui = mountViewerShell({ mode: EditorMode.PREVIEW });
    const beforeDoc = JSON.stringify(ui.store.exportDocument());
    try {
      await settleUi();
      // Skip entrance button is hidden when document has no scene-enter events
      expect(ui.shell.querySelector('[data-testid="motion-viewer-skip-entrance"]')).toBeNull();
      expect(
        ui.shell.querySelector('[data-testid="motion-viewer-source-badge"]')?.textContent,
      ).toContain("仅动效");

      // Open Popover
      ui.shell
        .querySelector<HTMLButtonElement>('[data-testid="motion-viewer-settings-trigger"]')!
        .click();
      await settleUi();

      // Toggle PREVIEW read-only live data source via shadcn Switch
      const sourceSwitch = ui.shell.querySelector<HTMLButtonElement>(
        '[data-testid="motion-viewer-source-switch"]',
      )!;
      expect(sourceSwitch.getAttribute("aria-checked")).toBe("false");
      sourceSwitch.click();
      await settleUi();
      expect(sourceSwitch.getAttribute("aria-checked")).toBe("true");
      expect(
        ui.shell.querySelector('[data-testid="motion-viewer-source-badge"]')?.textContent,
      ).toContain("实时");
      expect(ui.setMotionViewer).toHaveBeenLastCalledWith(
        expect.objectContaining({ previewSource: "live" }),
        expect.anything(),
      );

      // Scope select targets specific object and isolates preference to that object
      const targetTrigger = ui.shell.querySelector<HTMLElement>(
        '[data-testid="motion-viewer-target-select"]',
      )!;
      await chooseShadcnSelectOption(ui.shell, targetTrigger, "device");

      // Rate select
      const rateTrigger = ui.shell.querySelector<HTMLElement>(
        '[data-testid="motion-viewer-rate-select"]',
      )!;
      await chooseShadcnSelectOption(ui.shell, rateTrigger, "2");
      expect(
        ui.shell.querySelector('[data-testid="motion-viewer-rate-badge"]')?.textContent,
      ).toContain("2×");
      expect(ui.setMotionViewer).toHaveBeenLastCalledWith(
        expect.objectContaining({
          objects: expect.objectContaining({ device: expect.objectContaining({ rate: 2 }) }),
        }),
        expect.anything(),
      );

      // Motion mode select -> reduced -> static
      const modeTrigger = ui.shell.querySelector<HTMLElement>(
        '[data-testid="motion-viewer-mode-select"]',
      )!;
      await chooseShadcnSelectOption(ui.shell, modeTrigger, "reduced");
      expect(
        ui.shell.querySelector('[data-testid="motion-viewer-motion-status"]')?.textContent,
      ).toContain("已减弱");

      await chooseShadcnSelectOption(ui.shell, modeTrigger, "static");
      expect(
        ui.shell.querySelector('[data-testid="motion-viewer-motion-status"]')?.textContent,
      ).toContain("静态");

      // Restore scope to all objects & mode to full, then toggle OS prefers-reduced-motion
      await chooseShadcnSelectOption(ui.shell, modeTrigger, "full");
      await chooseShadcnSelectOption(ui.shell, targetTrigger, EMPTY_SELECT_VALUE);
      expect(ui.shell.querySelector('[data-testid="motion-viewer-motion-status"]')).toBeNull();
      expect(
        ui.shell.querySelector('[data-testid="motion-viewer-system-reduced-notice"]'),
      ).toBeNull();

      media.setMatches(true);
      await settleUi();
      expect(
        ui.shell.querySelector('[data-testid="motion-viewer-motion-status"]')?.textContent,
      ).toContain("已减弱");
      expect(
        ui.shell.querySelector('[data-testid="motion-viewer-system-reduced-notice"]'),
      ).not.toBeNull();

      // Quality select & performance metrics
      const qualityTrigger = ui.shell.querySelector<HTMLElement>(
        '[data-testid="motion-viewer-quality-select"]',
      )!;
      await chooseShadcnSelectOption(ui.shell, qualityTrigger, "balanced");
      expect(ui.setMotionViewer).toHaveBeenLastCalledWith(
        expect.objectContaining({ quality: "balanced" }),
        expect.anything(),
      );

      ui.emitMetrics({
        level: "balanced",
        reason: "slow",
        activeCount: 3,
        frameIntervalMs: 18,
        updateLatencyMs: 4.5,
        degradations: 1,
      });
      await settleUi();

      const metricsEl = ui.shell.querySelector<HTMLElement>("[data-motion-metrics]")!;
      expect(metricsEl.textContent).toContain("56 FPS");
      expect(metricsEl.textContent).toContain("18.0 ms");
      expect(metricsEl.textContent).toContain("4.5 ms");
      expect(metricsEl.textContent).toContain("3");
      expect(metricsEl.textContent).toContain("连续慢帧");

      // Switch to DISPLAY mode: Popover closes, viewer resets, live source is locked (no switch)
      ui.state.mode = EditorMode.DISPLAY;
      await settleUi();
      expect(ui.shell.querySelector('[data-testid="motion-viewer-popover"]')).toBeNull();

      ui.shell
        .querySelector<HTMLButtonElement>('[data-testid="motion-viewer-settings-trigger"]')!
        .click();
      await settleUi();
      expect(ui.shell.querySelector('[data-testid="motion-viewer-source-switch"]')).toBeNull();
      expect(ui.shell.querySelector('[name="viewerSource"]')).toBeNull();
      expect(ui.shell.querySelector('[data-testid="motion-viewer-source-locked"]')).not.toBeNull();

      expect(JSON.stringify(ui.store.exportDocument())).toBe(beforeDoc);
      expect(ui.store.canUndo).toBe(false);
    } finally {
      ui.dispose();
    }
  });

  it("renders en-US labels and closes a nested Select on Escape before closing the outer Popover", async () => {
    createMatchMediaMock(false);
    const ui = mountViewerShell({
      doc: createViewerDoc(true),
      mode: EditorMode.PREVIEW,
      locale: "en-US",
    });
    try {
      await settleUi();
      expect(
        ui.shell.querySelector('[data-testid="motion-viewer-source-badge"]')?.textContent,
      ).toContain("Motion only");
      expect(
        ui.shell.querySelector('[data-testid="motion-viewer-skip-entrance"]')?.textContent,
      ).toContain("Skip entrance");

      const settingsTrigger = ui.shell.querySelector<HTMLButtonElement>(
        '[data-testid="motion-viewer-settings-trigger"]',
      )!;
      settingsTrigger.click();
      await settleUi();

      const qualityTrigger = ui.shell.querySelector<HTMLElement>(
        '[data-testid="motion-viewer-quality-select"]',
      )!;
      qualityTrigger.focus();
      qualityTrigger.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
      await settleUi(15);

      const selectOverlay = ui.shell.querySelector<HTMLElement>('[data-ek-ui-overlay="select"]');
      expect(selectOverlay).not.toBeNull();

      // First Escape closes only the Select overlay, leaving the Popover open
      selectOverlay!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
      await settleUi();
      expect(ui.shell.querySelector('[data-ek-ui-overlay="select"]')).toBeNull();
      expect(ui.shell.querySelector('[data-testid="motion-viewer-popover"]')).not.toBeNull();

      // Second Escape closes the Popover itself
      const popover = ui.shell.querySelector<HTMLElement>('[data-testid="motion-viewer-popover"]')!;
      popover.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
      await settleUi();
      expect(ui.shell.querySelector('[data-testid="motion-viewer-popover"]')).toBeNull();
    } finally {
      ui.dispose();
    }
  });

  it("stops Space inside Popover from leaking to window, reflects auto-degraded static metrics, stays truthful across global/object scope, and honors host messages overrides", async () => {
    createMatchMediaMock(false);
    const ui = mountViewerShell({
      mode: EditorMode.PREVIEW,
      messages: { motionViewer: { labels: { title: "自定义播放面板", pause: "临时停播" } } },
    });
    const windowKeydown = vi.fn();
    window.addEventListener("keydown", windowKeydown);
    try {
      await settleUi();

      // Host messages override applies to pause aria-label and Popover title
      const pauseBtn = ui.shell.querySelector<HTMLButtonElement>(
        '[data-testid="motion-viewer-pause"]',
      )!;
      expect(pauseBtn.getAttribute("aria-label")).toBe("临时停播");

      // Open Popover and verify Space on Switch does not leak to window
      ui.shell
        .querySelector<HTMLButtonElement>('[data-testid="motion-viewer-settings-trigger"]')!
        .click();
      await settleUi();
      expect(
        ui.shell.querySelector('[data-testid="motion-viewer-popover"]')?.textContent,
      ).toContain("自定义播放面板");

      const sourceSwitch = ui.shell.querySelector<HTMLButtonElement>(
        '[data-testid="motion-viewer-source-switch"]',
      )!;
      sourceSwitch.focus();
      sourceSwitch.dispatchEvent(
        new KeyboardEvent("keydown", { key: " ", code: "Space", bubbles: true, cancelable: true }),
      );
      await settleUi();
      expect(windowKeydown).not.toHaveBeenCalled();

      // Auto-degraded static metrics reflect on capsule badge
      ui.emitMetrics({
        level: "static",
        reason: "slow",
        activeCount: 0,
        frameIntervalMs: 120,
        updateLatencyMs: null,
        degradations: 3,
      });
      await settleUi();
      expect(
        ui.shell.querySelector('[data-testid="motion-viewer-motion-status"]')?.textContent,
      ).toContain("静态");

      // Global pause + global reduced mode remain truthful after switching scope to a specific object
      pauseBtn.click();
      await settleUi();
      expect(pauseBtn.getAttribute("aria-pressed")).toBe("true");
      const modeTrigger = ui.shell.querySelector<HTMLElement>(
        '[data-testid="motion-viewer-mode-select"]',
      )!;
      await chooseShadcnSelectOption(ui.shell, modeTrigger, "reduced");
      const targetTrigger = ui.shell.querySelector<HTMLElement>(
        '[data-testid="motion-viewer-target-select"]',
      )!;
      await chooseShadcnSelectOption(ui.shell, targetTrigger, "device");
      expect(pauseBtn.getAttribute("aria-pressed")).toBe("true");
      expect(modeTrigger.textContent).toContain("减少动效");

      // Clicking resume from object scope clears global pause so playback actually resumes
      pauseBtn.click();
      await settleUi();
      expect(pauseBtn.getAttribute("aria-pressed")).toBe("false");
      expect(ui.setMotionViewer).toHaveBeenLastCalledWith(
        expect.objectContaining({ paused: false }),
        expect.anything(),
      );
    } finally {
      window.removeEventListener("keydown", windowKeydown);
      ui.dispose();
    }
  });
});
