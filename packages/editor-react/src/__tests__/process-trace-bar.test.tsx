import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import {
  EditorMode,
  EditorSchemaVersion,
  createDefaultCanvasConfig,
  traceLimits,
  type EditorDocument,
  type EditorModeType,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import { mockMotionEvents } from "../../../editor-core/src/__tests__/mockMotionEvents";
import { processDocument } from "../../../editor-core/src/__tests__/pipePlaybackFixture";

import { ReactEditorShell } from "../ReactEditorShell";
import { ProcessTraceBar } from "../components/motion/ProcessTraceBar";
import { createEditorController } from "../controller/editorController";
import { resolveReactEditorMessages } from "../i18n/messages";
import {
  chooseShadcnSelectOption,
  openShadcnSelect,
  setTextInput,
  settleUi,
} from "./shadcnTestHelpers";

vi.mock("@ek-aiot/2d-editor-core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@ek-aiot/2d-editor-core")>();
  return {
    ...actual,
    createStage: vi.fn(),
  };
});

import { createStage } from "@ek-aiot/2d-editor-core";

function createEmptyDoc(): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: createDefaultCanvasConfig(),
    nodes: [],
    topologicalConnections: [],
    dataSources: { connections: {}, bindings: {} },
  };
}

function createTraceDoc(): EditorDocument {
  const doc = processDocument(createEmptyDoc());
  doc.nodes[0]!.name = "一号泵";
  doc.nodes[0]!.connectionPorts![1]!.name = "出水口";
  doc.nodes[1]!.name = "分水器";
  doc.nodes[1]!.connectionPorts![0]!.name = "进水口";
  return doc;
}

function createMockStageHandle() {
  const setProcessTrace = vi.fn<NonNullable<StageHandle["setProcessTrace"]>>(() => true);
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
    setMotionPreview: vi.fn(),
    inspectMotion: vi.fn(),
    setProcessTrace,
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
  return { handle, setProcessTrace };
}

async function mountShell(
  options: {
    doc?: EditorDocument;
    mode?: EditorModeType;
    readOnly?: boolean;
    locale?: "zh-CN" | "en-US";
  } = {},
) {
  const stage = createMockStageHandle();
  vi.mocked(createStage).mockReset();
  vi.mocked(createStage).mockReturnValue(stage.handle);

  const controller = createEditorController({
    initialDocument: options.doc ?? createTraceDoc(),
  });
  const host = document.createElement("div");
  document.body.append(host);
  const root: Root = createRoot(host);

  await act(async () => {
    root.render(
      <ReactEditorShell
        controller={controller}
        mode={options.mode ?? EditorMode.EDIT}
        readOnly={options.readOnly ?? false}
        locale={options.locale ?? "zh-CN"}
      />,
    );
  });
  await settleUi(25);

  const shell = host.querySelector<HTMLElement>(".ek-editor-react")!;
  const byTestId = <T extends HTMLElement = HTMLElement>(id: string) =>
    shell.querySelector<T>(`[data-testid="${id}"]`);

  return {
    shell,
    controller,
    setProcessTrace: stage.setProcessTrace,
    byTestId,
    async dispose() {
      await act(async () => {
        root.unmount();
      });
      host.remove();
    },
  };
}

describe("React Canvas ProcessTraceBar (Ticket 08)", () => {
  it("hides trigger without topologicalConnections, launches from Motion Manager, and restores focus to toolbar trigger on close", async () => {
    const emptyUi = await mountShell({ doc: createEmptyDoc() });
    try {
      expect(emptyUi.byTestId("process-trace-trigger")).toBeNull();
      expect(emptyUi.byTestId("process-trace-bar")).toBeNull();
    } finally {
      await emptyUi.dispose();
    }

    const ui = await mountShell();
    try {
      const trigger = ui.byTestId<HTMLButtonElement>("process-trace-trigger")!;
      expect(trigger).not.toBeNull();

      // Launch from Motion Manager -> Orchestration (without ever clicking toolbar trigger)
      await act(async () => {
        ui.byTestId("motion-manager-trigger")!.click();
      });
      await settleUi(20);
      expect(ui.byTestId("motion-manager-dialog")).not.toBeNull();
      const orchTab = ui.byTestId("motion-manager-tab-orchestration")!;
      await act(async () => {
        orchTab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
        orchTab.click();
      });
      await settleUi(15);
      expect(ui.byTestId("trace-connection-select")).toBeNull();
      const launchBtn = ui.byTestId<HTMLButtonElement>("launch-process-trace-btn")!;
      expect(launchBtn).not.toBeNull();
      await act(async () => {
        launchBtn.click();
      });
      await settleUi(25);

      expect(ui.byTestId("motion-manager-dialog")).toBeNull();
      const bar = ui.byTestId("process-trace-bar")!;
      expect(bar).not.toBeNull();
      expect(ui.shell.querySelector(".ek-shell-canvas")?.contains(bar)).toBe(true);

      // Closing restores focus directly to the toolbar trigger
      await act(async () => {
        ui.byTestId("trace-close-btn")!.click();
      });
      await settleUi(15);
      expect(ui.byTestId("process-trace-bar")).toBeNull();
      expect(document.activeElement).toBe(trigger);
    } finally {
      await ui.dispose();
    }
  });

  it("builds connected paths, flags broken step N in red, validates dwell ms, scopes Esc to owning shell/overlays, and keeps doc immutable", async () => {
    const ui = await mountShell();
    const hostInput = document.createElement("input");
    document.body.append(hostInput);
    try {
      const beforeJson = JSON.stringify(ui.controller.exportDocument());
      const trigger = ui.byTestId<HTMLButtonElement>("process-trace-trigger")!;
      await act(async () => {
        trigger.click();
      });
      await settleUi(15);

      const bar = ui.byTestId("process-trace-bar")!;
      expect(bar).not.toBeNull();
      expect(ui.byTestId<HTMLButtonElement>("trace-play-btn")!.disabled).toBe(true);
      expect(ui.byTestId<HTMLButtonElement>("trace-undo-btn")!.disabled).toBe(true);
      expect(ui.byTestId<HTMLButtonElement>("trace-clear-btn")!.disabled).toBe(true);

      // Add step 1: ab
      await chooseShadcnSelectOption(ui.shell, ui.byTestId("trace-connection-select")!, "ab");
      await act(async () => {
        ui.byTestId("trace-append-btn")!.click();
      });
      await settleUi(10);
      expect(ui.byTestId("trace-step-chip-0")?.textContent).toContain("一号泵");
      expect(ui.byTestId("trace-step-chip-0")?.textContent).toContain("出水口");
      expect(ui.byTestId("trace-step-chip-0")?.textContent).toContain("分水器");

      // Add disconnected step 2: xy -> flags step 2 red & disables Play
      await chooseShadcnSelectOption(ui.shell, ui.byTestId("trace-connection-select")!, "xy");
      await act(async () => {
        ui.byTestId("trace-append-btn")!.click();
      });
      await settleUi(10);
      expect(ui.byTestId("trace-step-chip-1")?.getAttribute("data-broken")).toBe("true");
      expect(ui.byTestId("trace-status")?.textContent).toContain("2");
      expect(ui.byTestId<HTMLButtonElement>("trace-play-btn")!.disabled).toBe(true);

      // Remove last step and add connected step bd
      await act(async () => {
        ui.byTestId("trace-undo-btn")!.click();
      });
      await settleUi(10);
      expect(ui.byTestId("trace-step-chip-1")).toBeNull();

      await chooseShadcnSelectOption(ui.shell, ui.byTestId("trace-connection-select")!, "bd");
      await act(async () => {
        ui.byTestId("trace-append-btn")!.click();
      });
      await settleUi(10);
      expect(ui.byTestId("trace-step-chip-1")?.getAttribute("data-broken")).toBeNull();
      expect(ui.byTestId<HTMLButtonElement>("trace-play-btn")!.disabled).toBe(false);

      // Dwell validation (range + integer check)
      const dwellInput = ui.byTestId<HTMLInputElement>("trace-dwell-input")!;
      await setTextInput(dwellInput, "50");
      expect(dwellInput.getAttribute("aria-invalid")).toBe("true");
      expect(ui.byTestId<HTMLButtonElement>("trace-play-btn")!.disabled).toBe(true);

      await setTextInput(dwellInput, "500.5");
      expect(dwellInput.getAttribute("aria-invalid")).toBe("true");
      expect(ui.byTestId<HTMLButtonElement>("trace-play-btn")!.disabled).toBe(true);

      await setTextInput(dwellInput, "500");
      expect(dwellInput.getAttribute("aria-invalid")).toBeNull();
      expect(ui.byTestId<HTMLButtonElement>("trace-play-btn")!.disabled).toBe(false);

      // Play trace
      await act(async () => {
        ui.byTestId("trace-play-btn")!.click();
      });
      await settleUi(10);
      expect(ui.setProcessTrace).toHaveBeenCalledTimes(1);
      expect(ui.setProcessTrace.mock.calls[0]?.[0]).toEqual(["ab", "bd"]);
      expect(ui.setProcessTrace.mock.calls[0]?.[1]).toBe(500);
      expect(bar.getAttribute("data-playing")).toBe("true");
      expect(ui.byTestId("trace-stop-btn")).not.toBeNull();

      // Esc dispatched inside an external host input must NOT stop trace or steal focus
      await act(async () => {
        hostInput.focus();
        hostInput.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
        );
      });
      await settleUi(10);
      expect(bar.getAttribute("data-playing")).toBe("true");
      expect(document.activeElement).toBe(hostInput);

      // Esc while Select overlay is open dismisses Select without stopping trace
      await openShadcnSelect(ui.shell, ui.byTestId("trace-connection-select")!);
      await settleUi(10);
      expect(ui.shell.querySelector('[data-ek-ui-overlay="select"]')).not.toBeNull();
      await act(async () => {
        (document.activeElement as HTMLElement).dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
        );
      });
      await settleUi(15);
      expect(ui.shell.querySelector('[data-ek-ui-overlay="select"]')).toBeNull();
      expect(bar.getAttribute("data-playing")).toBe("true");

      // Esc inside this shell with no overlay open immediately stops playback & focuses Play
      await act(async () => {
        ui.byTestId("trace-stop-btn")!.focus();
        ui.byTestId("trace-stop-btn")!.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
        );
      });
      await settleUi(10);
      expect(ui.setProcessTrace).toHaveBeenLastCalledWith(null);
      expect(bar.getAttribute("data-playing")).toBe("false");
      expect(document.activeElement).toBe(ui.byTestId("trace-play-btn"));
      expect(ui.byTestId("process-trace-bar")).not.toBeNull();

      // Clear empties steps
      await act(async () => {
        ui.byTestId("trace-clear-btn")!.click();
      });
      await settleUi(10);
      expect(ui.byTestId("trace-steps-list")).toBeNull();

      // Closing bar restores focus to trigger
      await act(async () => {
        ui.byTestId("trace-close-btn")!.click();
      });
      await settleUi(15);
      expect(ui.byTestId("process-trace-bar")).toBeNull();
      expect(document.activeElement).toBe(trigger);

      // Document & undo history untouched
      expect(JSON.stringify(ui.controller.exportDocument())).toBe(beforeJson);
      expect(ui.controller.getSnapshot().capabilities.canUndo).toBe(false);
    } finally {
      hostInput.remove();
      await ui.dispose();
    }
  });

  it("enforces the 256-step limit and blocks playback beyond limit via controlled steps", async () => {
    const doc = createTraceDoc();
    doc.topologicalConnections[1]!.target.nodeId = "a";
    const circuit = Array.from({ length: 128 }, () => ["ab", "bc"]).flat();
    expect(circuit).toHaveLength(traceLimits.steps);

    const setProcessTrace = vi.fn<NonNullable<StageHandle["setProcessTrace"]>>(() => true);
    const messages = resolveReactEditorMessages(undefined, "zh-CN");
    const host = document.createElement("div");
    document.body.append(host);
    const root: Root = createRoot(host);

    const renderBar = async (steps: string[]) => {
      await act(async () => {
        root.render(
          <div className="ek-editor-react" data-ek-theme="dark">
            <ProcessTraceBar
              doc={doc}
              steps={steps}
              onStepsChange={() => {}}
              messages={messages}
              setProcessTrace={setProcessTrace}
              onClose={() => {}}
            />
          </div>,
        );
      });
      await settleUi(10);
    };

    try {
      await renderBar(circuit);
      const status = host.querySelector('[data-testid="trace-status"]');
      expect(status?.textContent).toContain(String(traceLimits.steps));
      expect(status?.classList.contains("ek-trace-bar-status--error")).toBe(false);
      const appendBtn = host.querySelector<HTMLButtonElement>('[data-testid="trace-append-btn"]')!;
      expect(appendBtn.disabled).toBe(true);
      const playBtn = host.querySelector<HTMLButtonElement>('[data-testid="trace-play-btn"]')!;
      expect(playBtn.disabled).toBe(false);

      // Exceeding 256 steps escalates status to error, flags step 257 red, and disables Play
      await renderBar([...circuit, "ab"]);
      expect(
        host
          .querySelector('[data-testid="trace-status"]')
          ?.classList.contains("ek-trace-bar-status--error"),
      ).toBe(true);
      expect(
        host.querySelector('[data-testid="trace-step-chip-256"]')?.getAttribute("data-broken"),
      ).toBe("true");
      expect(playBtn.disabled).toBe(true);
    } finally {
      await act(async () => {
        root.unmount();
      });
      host.remove();
    }
  });

  it("supports safe trace preview in read-only / preview mode without mutating document", async () => {
    const ui = await mountShell({ mode: EditorMode.PREVIEW, readOnly: true });
    try {
      const beforeJson = JSON.stringify(ui.controller.exportDocument());
      const trigger = ui.byTestId<HTMLButtonElement>("process-trace-trigger")!;
      expect(trigger).not.toBeNull();
      expect(trigger.disabled).toBe(false);

      await act(async () => {
        trigger.click();
      });
      await settleUi(15);
      await chooseShadcnSelectOption(ui.shell, ui.byTestId("trace-connection-select")!, "ab");
      await act(async () => {
        ui.byTestId("trace-append-btn")!.click();
      });
      await settleUi(10);
      await chooseShadcnSelectOption(ui.shell, ui.byTestId("trace-connection-select")!, "bd");
      await act(async () => {
        ui.byTestId("trace-append-btn")!.click();
      });
      await settleUi(10);

      await act(async () => {
        ui.byTestId("trace-play-btn")!.click();
      });
      await settleUi(10);
      expect(ui.setProcessTrace).toHaveBeenCalledWith(["ab", "bd"], 1000, expect.any(Function));

      await act(async () => {
        ui.byTestId("trace-stop-btn")!.click();
      });
      await settleUi(10);
      expect(ui.setProcessTrace).toHaveBeenLastCalledWith(null);
      expect(JSON.stringify(ui.controller.exportDocument())).toBe(beforeJson);
    } finally {
      await ui.dispose();
    }
  });
});
