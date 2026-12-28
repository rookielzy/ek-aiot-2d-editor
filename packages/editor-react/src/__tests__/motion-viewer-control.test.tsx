import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EMPTY_SELECT_VALUE,
  EditorMode,
  EditorSchemaVersion,
  createDefaultCanvasConfig,
  createStage,
  type EditorDocument,
  type EditorModeType,
  type MotionMetrics,
  type MotionViewer,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import { mockMotionEvents } from "../../../editor-core/src/__tests__/mockMotionEvents";
import { playbackDocument } from "../../../editor-core/src/__tests__/pipePlaybackFixture";

import { ReactEditorShell } from "../ReactEditorShell";
import { createEditorController } from "../controller/editorController";
import { chooseShadcnSelectOption, settleUi } from "./shadcnTestHelpers";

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

async function mountViewerShell(options?: {
  doc?: EditorDocument;
  mode?: EditorModeType;
  locale?: "zh-CN" | "en-US";
  theme?: "light" | "dark";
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
  vi.mocked(createStage).mockReset();
  vi.mocked(createStage).mockReturnValue(stage);

  const controller = createEditorController({
    initialDocument: options?.doc ?? createViewerDoc(false),
  });
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);

  let currentMode: EditorModeType = options?.mode ?? EditorMode.PREVIEW;
  let currentMotionViewer = options?.motionViewer;
  const currentLocale = options?.locale ?? "zh-CN";
  const currentTheme = options?.theme ?? "dark";
  const currentAllowSimulation = options?.allowSimulation ?? true;

  const renderShell = async () => {
    await act(async () => {
      root.render(
        <ReactEditorShell
          controller={controller}
          mode={currentMode}
          locale={currentLocale}
          theme={currentTheme}
          motionViewer={currentMotionViewer}
          allowSimulation={currentAllowSimulation}
          messages={options?.messages}
        />,
      );
    });
    await settleUi(15);
  };

  await renderShell();
  const shell = host.querySelector<HTMLElement>(".ek-editor-react")!;

  return {
    host,
    shell,
    controller,
    stage,
    setMotionViewer,
    motionEvents,
    async setMode(mode: EditorModeType) {
      currentMode = mode;
      await renderShell();
    },
    async setExternalMotionViewer(next: MotionViewer | undefined) {
      currentMotionViewer = next;
      await renderShell();
    },
    async emitMetrics(metrics: MotionMetrics) {
      await act(async () => {
        metricsListener?.(metrics);
      });
      await settleUi();
    },
    async dispose() {
      await act(async () => {
        root.unmount();
      });
      host.remove();
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("React MotionViewerControl (Ticket 10)", () => {
  it("respects visibility boundaries across EDIT/PREVIEW/DISPLAY, external motionViewer, and active simulation", async () => {
    createMatchMediaMock(false);
    const ui = await mountViewerShell({ mode: EditorMode.EDIT });
    try {
      expect(ui.shell.querySelector('[data-testid="motion-viewer-capsule"]')).toBeNull();
      expect(ui.shell.querySelector("details.ek-viewer")).toBeNull();

      await ui.setMode(EditorMode.PREVIEW);
      expect(ui.shell.querySelector('[data-testid="motion-viewer-capsule"]')).not.toBeNull();
      expect(ui.shell.querySelector("details.ek-viewer")).toBeNull();

      // External host taking over motionViewer hides the built-in capsule
      await ui.setExternalMotionViewer({ paused: false });
      expect(ui.shell.querySelector('[data-testid="motion-viewer-capsule"]')).toBeNull();

      await ui.setExternalMotionViewer(undefined);
      expect(ui.shell.querySelector('[data-testid="motion-viewer-capsule"]')).not.toBeNull();

      // Active simulation panel hides the viewer capsule
      const simCapsule = ui.shell.querySelector<HTMLButtonElement>(
        '[data-testid="debug-capsule-simulation"]',
      );
      expect(simCapsule).not.toBeNull();
      await act(async () => {
        simCapsule!.click();
      });
      await settleUi();
      await act(async () => {
        ui.shell.querySelector<HTMLButtonElement>('[name="simulateInputs"]')!.click();
      });
      await settleUi();
      expect(ui.shell.querySelector('[data-testid="motion-viewer-capsule"]')).toBeNull();

      // Exiting simulation restores the viewer capsule
      await act(async () => {
        ui.shell.querySelector<HTMLButtonElement>('[name="simulateInputs"]')!.click();
      });
      await settleUi();
      expect(ui.shell.querySelector('[data-testid="motion-viewer-capsule"]')).not.toBeNull();

      // DISPLAY mode renders the capsule with live status
      await ui.setMode(EditorMode.DISPLAY);
      expect(ui.shell.querySelector('[data-testid="motion-viewer-capsule"]')).not.toBeNull();
      expect(
        ui.shell.querySelector('[data-testid="motion-viewer-source-badge"]')?.textContent,
      ).toContain("实时");
    } finally {
      await ui.dispose();
    }
  });

  it("supports capsule play/pause, skip-entrance shortcut, keyboard Popover toggle, Escape close, and shell dark theme inheritance", async () => {
    createMatchMediaMock(false);
    const ui = await mountViewerShell({
      doc: createViewerDoc(true),
      mode: EditorMode.PREVIEW,
      theme: "dark",
    });
    const beforeDoc = JSON.stringify(ui.controller.getSnapshot().document);
    try {
      // Popover is collapsed by default
      expect(ui.shell.querySelector('[data-testid="motion-viewer-popover"]')).toBeNull();

      // Capsule play/pause button toggles aria-pressed and calls stage.setMotionViewer
      const pauseBtn = ui.shell.querySelector<HTMLButtonElement>(
        '[data-testid="motion-viewer-pause"]',
      )!;
      expect(pauseBtn.getAttribute("aria-pressed")).toBe("false");
      await act(async () => {
        pauseBtn.click();
      });
      await settleUi();
      expect(pauseBtn.getAttribute("aria-pressed")).toBe("true");
      expect(ui.setMotionViewer).toHaveBeenLastCalledWith(
        expect.objectContaining({ paused: true }),
        expect.anything(),
      );

      await act(async () => {
        pauseBtn.click();
      });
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
      await act(async () => {
        skipBtn.click();
      });
      await settleUi();
      expect(ui.motionEvents.skipEntrance).toHaveBeenCalledTimes(1);

      // Keyboard Enter on settings trigger opens Popover mounted inside .ek-editor-react
      const settingsTrigger = ui.shell.querySelector<HTMLButtonElement>(
        '[data-testid="motion-viewer-settings-trigger"]',
      )!;
      await act(async () => {
        settingsTrigger.focus();
        settingsTrigger.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
        );
      });
      await settleUi();

      const popover = ui.shell.querySelector<HTMLElement>('[data-testid="motion-viewer-popover"]');
      expect(popover).not.toBeNull();
      expect(ui.shell.contains(popover!)).toBe(true);
      expect(popover!.closest(".ek-editor-react")?.getAttribute("data-ek-theme")).toBe("dark");
      expect(popover!.querySelector("select")).toBeNull();

      // Escape closes Popover and restores focus to settings trigger
      await act(async () => {
        popover!.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
        );
      });
      await settleUi();
      expect(ui.shell.querySelector('[data-testid="motion-viewer-popover"]')).toBeNull();
      expect(document.activeElement).toBe(settingsTrigger);

      // Space also toggles Popover open
      await act(async () => {
        settingsTrigger.dispatchEvent(
          new KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }),
        );
      });
      await settleUi();
      expect(ui.shell.querySelector('[data-testid="motion-viewer-popover"]')).not.toBeNull();

      // Viewer preference changes never mutate the document or create undo entries
      expect(JSON.stringify(ui.controller.getSnapshot().document)).toBe(beforeDoc);
      expect(ui.controller.getSnapshot().capabilities.canUndo).toBe(false);
    } finally {
      await ui.dispose();
    }
  });

  it("switches data source, scope, motion mode, rate, quality, reacts to OS prefers-reduced-motion, and renders tabular-nums metrics in PREVIEW & DISPLAY", async () => {
    const media = createMatchMediaMock(false);
    const ui = await mountViewerShell({ mode: EditorMode.PREVIEW });
    const beforeDoc = JSON.stringify(ui.controller.getSnapshot().document);
    try {
      // Skip entrance button is hidden when document has no scene-enter events
      expect(ui.shell.querySelector('[data-testid="motion-viewer-skip-entrance"]')).toBeNull();
      expect(
        ui.shell.querySelector('[data-testid="motion-viewer-source-badge"]')?.textContent,
      ).toContain("仅动效");

      // Open Popover
      await act(async () => {
        ui.shell
          .querySelector<HTMLButtonElement>('[data-testid="motion-viewer-settings-trigger"]')!
          .click();
      });
      await settleUi();

      // Toggle PREVIEW read-only live data source via shadcn Switch
      const sourceSwitch = ui.shell.querySelector<HTMLButtonElement>(
        '[data-testid="motion-viewer-source-switch"]',
      )!;
      expect(sourceSwitch.getAttribute("aria-checked")).toBe("false");
      await act(async () => {
        sourceSwitch.click();
      });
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

      await act(async () => {
        media.setMatches(true);
      });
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

      await ui.emitMetrics({
        level: "balanced",
        reason: "slow",
        activeCount: 3,
        frameIntervalMs: 18,
        updateLatencyMs: 4.5,
        degradations: 1,
      });

      const metricsEl = ui.shell.querySelector<HTMLElement>("[data-motion-metrics]")!;
      expect(metricsEl.textContent).toContain("56 FPS");
      expect(metricsEl.textContent).toContain("18.0 ms");
      expect(metricsEl.textContent).toContain("4.5 ms");
      expect(metricsEl.textContent).toContain("3");
      expect(metricsEl.textContent).toContain("连续慢帧");

      // Switch to DISPLAY mode: Popover closes, viewer resets, live source is locked (no switch)
      await ui.setMode(EditorMode.DISPLAY);
      expect(ui.shell.querySelector('[data-testid="motion-viewer-popover"]')).toBeNull();

      await act(async () => {
        ui.shell
          .querySelector<HTMLButtonElement>('[data-testid="motion-viewer-settings-trigger"]')!
          .click();
      });
      await settleUi();
      expect(ui.shell.querySelector('[data-testid="motion-viewer-source-switch"]')).toBeNull();
      expect(ui.shell.querySelector('[name="viewerSource"]')).toBeNull();
      expect(ui.shell.querySelector('[data-testid="motion-viewer-source-locked"]')).not.toBeNull();

      expect(JSON.stringify(ui.controller.getSnapshot().document)).toBe(beforeDoc);
      expect(ui.controller.getSnapshot().capabilities.canUndo).toBe(false);
    } finally {
      await ui.dispose();
    }
  });

  it("renders en-US labels and closes a nested Select on Escape before closing the outer Popover", async () => {
    createMatchMediaMock(false);
    const ui = await mountViewerShell({
      doc: createViewerDoc(true),
      mode: EditorMode.PREVIEW,
      locale: "en-US",
    });
    try {
      expect(
        ui.shell.querySelector('[data-testid="motion-viewer-source-badge"]')?.textContent,
      ).toContain("Motion only");
      expect(
        ui.shell.querySelector('[data-testid="motion-viewer-skip-entrance"]')?.textContent,
      ).toContain("Skip entrance");

      const settingsTrigger = ui.shell.querySelector<HTMLButtonElement>(
        '[data-testid="motion-viewer-settings-trigger"]',
      )!;
      await act(async () => {
        settingsTrigger.click();
      });
      await settleUi();

      const qualityTrigger = ui.shell.querySelector<HTMLElement>(
        '[data-testid="motion-viewer-quality-select"]',
      )!;
      await act(async () => {
        qualityTrigger.focus();
        qualityTrigger.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
        );
      });
      await settleUi(15);

      const selectOverlay = ui.shell.querySelector<HTMLElement>('[data-ek-ui-overlay="select"]');
      expect(selectOverlay).not.toBeNull();

      // First Escape closes only the Select overlay, leaving the Popover open
      await act(async () => {
        selectOverlay!.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
        );
      });
      await settleUi();
      expect(ui.shell.querySelector('[data-ek-ui-overlay="select"]')).toBeNull();
      expect(ui.shell.querySelector('[data-testid="motion-viewer-popover"]')).not.toBeNull();

      // Second Escape closes the Popover itself
      const popover = ui.shell.querySelector<HTMLElement>('[data-testid="motion-viewer-popover"]')!;
      await act(async () => {
        popover.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
        );
      });
      await settleUi();
      expect(ui.shell.querySelector('[data-testid="motion-viewer-popover"]')).toBeNull();
    } finally {
      await ui.dispose();
    }
  });

  it("stops Space inside Popover from leaking to window, reflects auto-degraded static metrics, stays truthful across global/object scope, and honors host messages overrides", async () => {
    createMatchMediaMock(false);
    const ui = await mountViewerShell({
      mode: EditorMode.PREVIEW,
      messages: { motionViewer: { labels: { title: "自定义播放面板", pause: "临时停播" } } },
    });
    const windowKeydown = vi.fn();
    window.addEventListener("keydown", windowKeydown);
    try {
      // Host messages override applies to pause aria-label and Popover title
      const pauseBtn = ui.shell.querySelector<HTMLButtonElement>(
        '[data-testid="motion-viewer-pause"]',
      )!;
      expect(pauseBtn.getAttribute("aria-label")).toBe("临时停播");

      // Open Popover and verify Space on Switch does not leak to window
      await act(async () => {
        ui.shell
          .querySelector<HTMLButtonElement>('[data-testid="motion-viewer-settings-trigger"]')!
          .click();
      });
      await settleUi();
      expect(
        ui.shell.querySelector('[data-testid="motion-viewer-popover"]')?.textContent,
      ).toContain("自定义播放面板");

      const sourceSwitch = ui.shell.querySelector<HTMLButtonElement>(
        '[data-testid="motion-viewer-source-switch"]',
      )!;
      await act(async () => {
        sourceSwitch.focus();
        sourceSwitch.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: " ",
            code: "Space",
            bubbles: true,
            cancelable: true,
          }),
        );
      });
      await settleUi();
      expect(windowKeydown).not.toHaveBeenCalled();

      // Auto-degraded static metrics reflect on capsule badge
      await ui.emitMetrics({
        level: "static",
        reason: "slow",
        activeCount: 0,
        frameIntervalMs: 120,
        updateLatencyMs: null,
        degradations: 3,
      });
      expect(
        ui.shell.querySelector('[data-testid="motion-viewer-motion-status"]')?.textContent,
      ).toContain("静态");

      // Global pause + global reduced mode remain truthful after switching scope to a specific object
      await act(async () => {
        pauseBtn.click();
      });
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
      await act(async () => {
        pauseBtn.click();
      });
      await settleUi();
      expect(pauseBtn.getAttribute("aria-pressed")).toBe("false");
      expect(ui.setMotionViewer).toHaveBeenLastCalledWith(
        expect.objectContaining({ paused: false }),
        expect.anything(),
      );
    } finally {
      window.removeEventListener("keydown", windowKeydown);
      await ui.dispose();
    }
  });
});
