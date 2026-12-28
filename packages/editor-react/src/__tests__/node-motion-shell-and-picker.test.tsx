import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import {
  EditorMode,
  EditorSchemaVersion,
  MaterialCategory,
  createDefaultCanvasConfig,
  type DataRequestExecutor,
  type EditorDocument,
  type EditorModeType,
  type MaterialItem,
  type MotionPreview,
  type NodeInstance,
  type StageHandle,
  type StyleRule,
} from "@ek-aiot/2d-editor-core";
import { mockMotionEvents } from "../../../editor-core/src/__tests__/mockMotionEvents";

const createStageMock = vi.hoisted(() => vi.fn());

vi.mock("@ek-aiot/2d-editor-core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@ek-aiot/2d-editor-core")>()),
  createStage: createStageMock,
}));

import { ReactEditorShell } from "../ReactEditorShell";
import {
  applyIndependentSourceBinding,
  buildIsolatedRulePreview,
  reorderStyleRules,
  ruleSupportsSampleInput,
} from "../components/panels/motion/motionUiHelpers";
import { createEditorController } from "../controller/editorController";
import { chooseShadcnSelectOption, settleUi } from "./shadcnTestHelpers";

async function flushUi() {
  await settleUi(20);
}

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

function createDoc(
  nodes: NodeInstance[],
  options?: { purpose?: "monitoring" | "process" },
): EditorDocument {
  const canvas = createDefaultCanvasConfig();
  if (options?.purpose) {
    canvas.motion = { purpose: options.purpose };
  }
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
      bindings: {},
    },
  };
}

async function mountShell(options: {
  doc: EditorDocument;
  mode?: EditorModeType;
  readOnly?: boolean;
  locale?: "zh-CN" | "en-US";
  materials?: MaterialItem[];
  dataRequestExecutor?: DataRequestExecutor;
}) {
  const stageMock = createMockStageHandle();
  createStageMock.mockReset();
  createStageMock.mockReturnValue(stageMock.handle);

  const controller = createEditorController({ initialDocument: options.doc });
  const host = document.createElement("div");
  document.body.append(host);
  const root: Root = createRoot(host);

  let mode: EditorModeType = options.mode ?? EditorMode.EDIT;
  let readOnly = options.readOnly ?? false;
  const locale = options.locale ?? "zh-CN";
  const materials = options.materials ?? [];

  const renderShell = async () => {
    await act(async () => {
      root.render(
        <ReactEditorShell
          controller={controller}
          mode={mode}
          readOnly={readOnly}
          locale={locale}
          materials={materials}
          dataRequestExecutor={options.dataRequestExecutor ?? null}
        />,
      );
    });
    await flushUi();
  };

  await renderShell();
  const shell = host.querySelector<HTMLElement>(".ek-editor-react")!;

  return {
    host,
    shell,
    controller,
    setMotionPreview: stageMock.setMotionPreview,
    inspectMotion: stageMock.inspectMotion,
    async setMode(next: EditorModeType) {
      mode = next;
      await renderShell();
    },
    async setReadOnly(next: boolean) {
      readOnly = next;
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

function findTab(root: HTMLElement, text: string): HTMLButtonElement | undefined {
  return [...root.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
    (el) => el.textContent?.trim() === text,
  );
}

describe("Pure motion UI helpers (React)", () => {
  it("reorders style rules respecting top-wins priority semantics for equal and unequal priorities", () => {
    const base: StyleRule[] = [
      {
        id: "a",
        name: "A",
        priority: 80,
        enabled: true,
        propertyId: "run",
        equals: true,
        fill: "#111111",
      },
      {
        id: "b",
        name: "B",
        priority: 60,
        enabled: true,
        propertyId: "run",
        equals: false,
        fill: "#222222",
      },
      {
        id: "c",
        name: "C",
        priority: 40,
        enabled: true,
        propertyId: "fault",
        equals: true,
        fill: "#333333",
      },
    ];
    const movedUp = reorderStyleRules(base, ["a", "b", "c"], 2, 1)!;
    expect(movedUp.map((r) => [r.id, r.priority])).toEqual([
      ["a", 80],
      ["c", 60],
      ["b", 60],
    ]);

    const movedDown = reorderStyleRules(movedUp, ["a", "c", "b"], 0, 1)!;
    expect(movedDown.map((r) => [r.id, r.priority])).toEqual([
      ["c", 60],
      ["a", 60],
      ["b", 60],
    ]);
  });

  it("builds isolated solo style preview stripping device key so synthetic sample always evaluates", () => {
    const node = createRectNode("r1", {
      motion: {
        styles: [
          {
            id: "s1",
            name: "Run",
            priority: 50,
            enabled: false,
            device: { connectionId: "c1", deviceId: "d1" },
            propertyId: "run",
            equals: true,
            fill: "#16a34a",
          },
        ],
      },
    });
    const preview = buildIsolatedRulePreview(node, "styles:s1", {
      rate: 2,
      sampleText: "false",
    }) as Extract<MotionPreview, { styles: readonly StyleRule[] }> | null;
    expect(preview).not.toBeNull();
    expect(preview!.rate).toBe(2);
    expect(preview!.styles).toHaveLength(1);
    expect(preview!.styles[0]!.enabled).toBe(true);
    expect(preview!.styles[0]!.device).toBeUndefined();
    expect(preview!.styleValues).toEqual({ run: false });
  });

  it("enables mechanical belt rules when assigning an independent source and hides unsupported sample input", () => {
    const node = createRectNode("r1", {
      motion: {
        mechanical: {
          kind: "belt",
          enabled: false,
          propertyId: "",
          reverse: false,
          axis: "x",
          texture: "bars",
          spacing: 20,
          speed: 40,
        },
      },
    });
    expect(ruleSupportsSampleInput(node, "mechanical")).toBe(false);
    const setMechanical = vi.fn();
    applyIndependentSourceBinding(
      {
        setRotationRule: vi.fn(),
        setStyleRules: vi.fn(),
        setBodyTransform: vi.fn(),
        setRangeFill: vi.fn(),
        setMechanical,
        setEmphasis: vi.fn(),
        setTrace: vi.fn(),
        setMotionEvents: vi.fn(),
        setCustomEffect: vi.fn(),
        patchPipeGeometryStyle: vi.fn(),
        manageMotion: vi.fn(),
        executeMotionCommand: vi.fn(),
      },
      node,
      "mechanical",
      { connectionId: "c1", deviceId: "d1", propertyId: "running" },
    );
    expect(setMechanical).toHaveBeenCalledWith(
      "r1",
      expect.objectContaining({
        kind: "belt",
        device: { connectionId: "c1", deviceId: "d1" },
        propertyId: "running",
        enabled: true,
      }),
    );
  });
});

describe("React Ticket 06 — Node Motion Main List, Command Picker, Detail Shell & Context Menu", () => {
  it("renders a clean empty state without legacy flat forms, adds rules via Command Popover with bilingual search + keyboard nav + Ctrl+Z undo, and drills into configured singletons", async () => {
    const doc = createDoc([createRectNode("r1")], { purpose: "process" });
    const ui = await mountShell({ doc });
    try {
      await act(async () => {
        ui.controller.actions.setSelectedNodeIds(["r1"]);
      });
      await flushUi();
      await act(async () => {
        findTab(ui.shell, "动效")!.click();
      });
      await flushUi();

      // Empty state only — zero legacy flat forms
      expect(ui.shell.querySelector('[data-testid="motion-empty-state"]')).not.toBeNull();
      expect(ui.shell.querySelector('[data-testid="motion-rules-list"]')).toBeNull();
      expect(ui.shell.querySelector('select[name="emphasis"]')).toBeNull();
      expect(ui.shell.querySelector('input[name="pathTrace"]')).toBeNull();
      expect(ui.shell.querySelector('select[name="transformKind"]')).toBeNull();
      expect(ui.shell.querySelector('[data-testid="motion-material-assets-trigger"]')).toBeNull();

      // Open Command Popover
      await act(async () => {
        ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-add-trigger"]')!.click();
      });
      await flushUi();

      const popover = ui.shell.querySelector<HTMLElement>('[data-testid="motion-picker-popover"]');
      expect(popover).not.toBeNull();
      expect(ui.shell.contains(popover!)).toBe(true);
      expect(popover!.querySelector('[data-picker-group="recommended"]')).not.toBeNull();
      expect(popover!.querySelector('[data-picker-group="effects"]')).not.toBeNull();

      // No material editors leaked inside MotionPicker
      expect(popover!.querySelector('[name="versionOpen"]')).toBeNull();
      expect(popover!.querySelector('[name="bitmapOpen"]')).toBeNull();
      expect(popover!.querySelector('[name="editSvgPart"]')).toBeNull();

      // Search with English keyword "emphasis"
      const search = popover!.querySelector<HTMLInputElement>(
        '[data-testid="motion-picker-search"]',
      )!;
      expect(document.activeElement).toBe(search);
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          search,
          "emphasis",
        );
        search.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await flushUi();
      expect(popover!.querySelector('[data-testid="motion-choice-pulse"]')).not.toBeNull();
      expect(popover!.querySelector('[data-testid="motion-choice-emphasis"]')).not.toBeNull();
      expect(popover!.querySelector('[data-testid="motion-choice-move"]')).toBeNull();

      // ArrowDown moves highlight from "pulse" to "emphasis", then Enter writes document & drills into detail
      await act(async () => {
        search.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
        );
      });
      await flushUi();
      await act(async () => {
        search.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
        );
      });
      await flushUi();
      expect(ui.controller.exportDocument().nodes[0]?.motion?.emphasis).toBeDefined();
      expect(ui.shell.querySelector('[data-testid="motion-rule-detail"]')).not.toBeNull();
      expect(
        ui.shell
          .querySelector('[data-testid="motion-rule-detail"]')
          ?.getAttribute("data-detail-rule-id"),
      ).toBe("emphasis");

      // Escape must NOT exit detail while a child overlay is open inside the shell
      const childOverlay = document.createElement("div");
      childOverlay.setAttribute("data-ek-ui-overlay", "popover");
      childOverlay.setAttribute("data-state", "open");
      ui.shell.append(childOverlay);
      const detail = ui.shell.querySelector<HTMLElement>('[data-testid="motion-rule-detail"]')!;
      await act(async () => {
        detail.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
        );
      });
      await flushUi();
      expect(ui.shell.querySelector('[data-testid="motion-rule-detail"]')).not.toBeNull();
      childOverlay.remove();

      // Return to list via Escape key once no child overlay is open
      await act(async () => {
        detail.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
        );
      });
      await flushUi();
      expect(ui.shell.querySelector('[data-testid="motion-rule-detail"]')).toBeNull();
      expect(ui.shell.querySelector('[data-testid="motion-rule-card-emphasis"]')).not.toBeNull();

      // Reopen Command Picker -> singleton "emphasis" shows "已配置" badge and drills straight in
      await act(async () => {
        ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-add-trigger"]')!.click();
      });
      await flushUi();
      const emphasisChoice = ui.shell.querySelector<HTMLElement>(
        '[data-testid="motion-choice-emphasis"]',
      )!;
      expect(
        emphasisChoice.querySelector('[data-testid="motion-picker-configured-badge"]')?.textContent,
      ).toContain("已配置");

      const revBefore = ui.controller.getSnapshot().documentRevision;
      await act(async () => {
        emphasisChoice.click();
      });
      await flushUi();
      expect(ui.controller.getSnapshot().documentRevision).toBe(revBefore);
      expect(
        ui.shell
          .querySelector('[data-testid="motion-rule-detail"]')
          ?.getAttribute("data-detail-rule-id"),
      ).toBe("emphasis");

      // Ctrl+Z undo removes the created rule and returns cleanly to empty state
      await act(async () => {
        ui.controller.actions.undo();
      });
      await flushUi();
      expect(ui.controller.exportDocument().nodes[0]?.motion).toBeUndefined();
      expect(ui.shell.querySelector('[data-testid="motion-rule-detail"]')).toBeNull();
      expect(ui.shell.querySelector('[data-testid="motion-empty-state"]')).not.toBeNull();
    } finally {
      await ui.dispose();
    }
  });

  it("aggregates style rules into a priority group card with drag/button reorder, solo preview, add rule, and detail drill-down", async () => {
    const doc = createDoc([
      createRectNode("r1", {
        motion: {
          styles: [
            {
              id: "run",
              name: "Running",
              priority: 50,
              enabled: true,
              propertyId: "run",
              equals: true,
              fill: "#16a34a",
            },
            {
              id: "fault",
              name: "Fault",
              priority: 50,
              enabled: true,
              propertyId: "fault",
              equals: true,
              fill: "#dc2626",
            },
          ],
        },
      }),
    ]);
    doc.dataSources.bindings["r1"] = { nodeId: "r1", connectionId: "c1", deviceId: "d1" };

    const ui = await mountShell({ doc });
    try {
      await act(async () => {
        ui.controller.actions.setSelectedNodeIds(["r1"]);
      });
      await flushUi();
      await act(async () => {
        findTab(ui.shell, "动效")!.click();
      });
      await flushUi();

      const group = ui.shell.querySelector<HTMLElement>('[data-testid="style-rules-group-card"]')!;
      expect(group).not.toBeNull();
      expect(group.textContent).toContain("状态样式 · 2");
      expect(group.querySelector('[data-testid="style-priority-hint"]')?.textContent).toContain(
        "上方优先",
      );

      // Move "fault" up via quick button -> commits undoable reorder
      await act(async () => {
        group.querySelector<HTMLButtonElement>('[data-testid="style-move-up-fault"]')!.click();
      });
      await flushUi();
      expect(ui.controller.exportDocument().nodes[0]?.motion?.styles?.map((s) => s.id)).toEqual([
        "fault",
        "run",
      ]);

      // Drag "run" (index 1) onto "fault" (index 0)
      const runHandle = group.querySelector<HTMLElement>('[data-testid="style-drag-handle-run"]')!;
      const faultRow = group.querySelector<HTMLElement>('[data-testid="style-rule-row-fault"]')!;
      const dragStart = new Event("dragstart", { bubbles: true });
      Object.defineProperty(dragStart, "dataTransfer", {
        value: { setData: () => {}, effectAllowed: "move" },
      });
      await act(async () => {
        runHandle.dispatchEvent(dragStart);
      });
      await act(async () => {
        faultRow.dispatchEvent(new Event("drop", { bubbles: true, cancelable: true }));
      });
      await flushUi();
      expect(ui.controller.exportDocument().nodes[0]?.motion?.styles?.map((s) => s.id)).toEqual([
        "run",
        "fault",
      ]);

      // Undo reverts drag reorder
      await act(async () => {
        ui.controller.actions.undo();
      });
      await flushUi();
      expect(ui.controller.exportDocument().nodes[0]?.motion?.styles?.map((s) => s.id)).toEqual([
        "fault",
        "run",
      ]);

      // Solo preview sends isolated single-style MotionPreview without modifying document
      const beforeSnapshot = JSON.stringify(ui.controller.exportDocument());
      await act(async () => {
        group.querySelector<HTMLButtonElement>('[data-testid="style-solo-preview-fault"]')!.click();
      });
      await flushUi();
      const lastPreview = ui.setMotionPreview.mock.lastCall?.[0] as Extract<
        MotionPreview,
        { styles: readonly StyleRule[] }
      >;
      expect(lastPreview).toBeTruthy();
      expect(lastPreview.styles.map((s) => s.id)).toEqual(["fault"]);
      expect(JSON.stringify(ui.controller.exportDocument())).toBe(beforeSnapshot);

      // Clicking "+ 新增状态规则" adds a rule and drills directly into its detail page
      await act(async () => {
        group.querySelector<HTMLButtonElement>('[data-testid="style-group-add-rule"]')!.click();
      });
      await flushUi();
      expect(ui.controller.exportDocument().nodes[0]?.motion?.styles).toHaveLength(3);
      expect(ui.shell.querySelector('[data-testid="motion-rule-detail"]')).not.toBeNull();
      expect(ui.setMotionPreview.mock.lastCall?.[0]).toBeNull();
    } finally {
      await ui.dispose();
    }
  });

  it("shows unbound device guidance in detail shell, jumps to Data tab, expands Advanced collapsible, and runs/cleans up isolated preview per ADR-0084", async () => {
    const doc = createDoc([createPumpNode("p1"), createRectNode("r2")], { purpose: "process" });
    const ui = await mountShell({ doc });
    try {
      await act(async () => {
        ui.controller.actions.setSelectedNodeIds(["p1"]);
      });
      await flushUi();
      await act(async () => {
        findTab(ui.shell, "动效")!.click();
      });
      await flushUi();

      // Add pump preset on unbound pump -> creates pending rotation and drills into detail
      await act(async () => {
        ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-add-trigger"]')!.click();
      });
      await flushUi();
      await act(async () => {
        ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-choice-pump"]')!.click();
      });
      await flushUi();

      expect(ui.shell.querySelector('[data-testid="motion-detail-status"]')?.textContent).toContain(
        "待配置",
      );
      const guidance = ui.shell.querySelector<HTMLElement>(
        '[data-testid="motion-unbound-guidance"]',
      );
      expect(guidance).not.toBeNull();

      // Advanced section is collapsed by default
      const advContent = ui.shell.querySelector<HTMLElement>(
        '[data-testid="motion-detail-advanced-content"]',
      )!;
      expect(advContent.hidden).toBe(true);

      // Clicking "改用独立数据源" expands Advanced section
      await act(async () => {
        guidance!
          .querySelector<HTMLButtonElement>('[data-testid="motion-guidance-independent-source"]')!
          .click();
      });
      await flushUi();
      expect(advContent.hidden).toBe(false);

      // Isolated preview bar: start preview, change rate to 2x, change sample -> never modifies document
      const docBeforePreview = JSON.stringify(ui.controller.exportDocument());
      await act(async () => {
        ui.shell
          .querySelector<HTMLButtonElement>('[data-testid="motion-detail-preview-toggle"]')!
          .click();
      });
      await flushUi();
      expect(
        ui.shell.querySelector('[data-testid="motion-preview-active-banner"]')?.textContent,
      ).toContain("孤立试播中，不修改文档");
      expect(ui.setMotionPreview.mock.lastCall?.[0]).toMatchObject({
        nodeId: "p1",
        rate: 1,
      });

      await act(async () => {
        ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-preview-rate-2"]')!.click();
      });
      await flushUi();
      expect(ui.setMotionPreview.mock.lastCall?.[0]).toMatchObject({
        nodeId: "p1",
        rate: 2,
      });

      const sampleTrigger = ui.shell.querySelector<HTMLButtonElement>(
        '[data-testid="rotation-preview-feedback-sample"]',
      )!;
      await chooseShadcnSelectOption(ui.shell, sampleTrigger, "false");
      await flushUi();
      expect(ui.setMotionPreview.mock.lastCall?.[0]).toMatchObject({
        nodeId: "p1",
        sample: false,
      });
      expect(JSON.stringify(ui.controller.exportDocument())).toBe(docBeforePreview);

      // Switching selected node automatically cleans up isolated preview (ADR-0084)
      await act(async () => {
        ui.controller.actions.setSelectedNodeIds(["r2"]);
      });
      await flushUi();
      expect(ui.setMotionPreview.mock.lastCall?.[0]).toBeNull();

      // Select p1 again -> open rotation detail -> start preview -> exit edit mode -> preview cleaned up
      await act(async () => {
        ui.controller.actions.setSelectedNodeIds(["p1"]);
      });
      await flushUi();
      await act(async () => {
        findTab(ui.shell, "动效")!.click();
      });
      await flushUi();
      expect(ui.shell.querySelector('[data-testid="motion-diagnostics-bar"]')).not.toBeNull();
      expect(ui.shell.querySelector('button[name="inspectRule"].text-blue-700')).toBeNull();

      // Returning to list via Back button clears isolated preview (ADR-0084)
      await act(async () => {
        ui.shell
          .querySelector<HTMLButtonElement>('[data-testid="motion-rule-open-rotation"]')!
          .click();
      });
      await flushUi();
      await act(async () => {
        ui.shell
          .querySelector<HTMLButtonElement>('[data-testid="motion-detail-preview-toggle"]')!
          .click();
      });
      await flushUi();
      expect(ui.setMotionPreview.mock.lastCall?.[0]).toMatchObject({ nodeId: "p1" });
      await act(async () => {
        ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-detail-back"]')!.click();
      });
      await flushUi();
      expect(ui.setMotionPreview.mock.lastCall?.[0]).toBeNull();

      // Exiting edit mode (EDIT -> PREVIEW) clears isolated preview (ADR-0084)
      await act(async () => {
        ui.shell
          .querySelector<HTMLButtonElement>('[data-testid="motion-rule-open-rotation"]')!
          .click();
      });
      await flushUi();
      await act(async () => {
        ui.shell
          .querySelector<HTMLButtonElement>('[data-testid="motion-detail-preview-toggle"]')!
          .click();
      });
      await flushUi();
      expect(ui.setMotionPreview.mock.lastCall?.[0]).toMatchObject({ nodeId: "p1" });
      await ui.setMode(EditorMode.PREVIEW);
      expect(ui.setMotionPreview.mock.lastCall?.[0]).toBeNull();
      await ui.setMode(EditorMode.EDIT);

      // Entering read-only mode clears isolated preview (ADR-0084)
      await act(async () => {
        ui.shell
          .querySelector<HTMLButtonElement>('[data-testid="motion-detail-preview-toggle"]')!
          .click();
      });
      await flushUi();
      expect(ui.setMotionPreview.mock.lastCall?.[0]).toMatchObject({ nodeId: "p1" });
      await ui.setReadOnly(true);
      expect(ui.setMotionPreview.mock.lastCall?.[0]).toBeNull();
      await ui.setReadOnly(false);

      // Clicking "去绑定设备" jumps to Data tab and clears isolated preview
      await act(async () => {
        ui.shell
          .querySelector<HTMLButtonElement>('[data-testid="motion-detail-preview-toggle"]')!
          .click();
      });
      await flushUi();
      await act(async () => {
        ui.shell
          .querySelector<HTMLButtonElement>('[data-testid="motion-guidance-bind-device"]')!
          .click();
      });
      await flushUi();
      expect(findTab(ui.shell, "数据")?.getAttribute("aria-selected")).toBe("true");
      expect(ui.setMotionPreview.mock.lastCall?.[0]).toBeNull();
    } finally {
      await ui.dispose();
    }
  });

  it("supports Esc back-to-list inside styles/transform details, clears illustrative preview when purpose switches to monitoring, and reflects runtime-only degraded diagnostics", async () => {
    const doc = createDoc(
      [
        createRectNode("r1", {
          motion: {
            transform: {
              kind: "breathe",
              enabled: true,
              target: "body",
              periodMs: 1200,
              alternate: true,
            },
            styles: [
              {
                id: "s1",
                name: "Running",
                priority: 50,
                enabled: true,
                propertyId: "run",
                equals: true,
                fill: "#16a34a",
              },
            ],
          },
        }),
      ],
      { purpose: "process" },
    );
    doc.dataSources.bindings["r1"] = { nodeId: "r1", connectionId: "c1", deviceId: "d1" };
    const ui = await mountShell({ doc });
    try {
      await act(async () => {
        ui.controller.actions.setSelectedNodeIds(["r1"]);
      });
      await flushUi();
      await act(async () => {
        findTab(ui.shell, "动效")!.click();
      });
      await flushUi();

      // Esc inside styles detail form returns cleanly to motion list
      await act(async () => {
        ui.shell.querySelector<HTMLButtonElement>('[data-testid="style-rule-open-s1"]')!.click();
      });
      await flushUi();
      const styleInput = ui.shell.querySelector<HTMLInputElement>('input[name="style-name-0"]')!;
      expect(styleInput).not.toBeNull();
      await act(async () => {
        styleInput.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
        );
      });
      await flushUi();
      expect(ui.shell.querySelector('[data-testid="motion-rule-detail"]')).toBeNull();

      // Open transform detail, start illustrative preview, switch purpose to "monitoring" -> preview clears (ADR-0084/0087)
      await act(async () => {
        ui.shell
          .querySelector<HTMLButtonElement>('[data-testid="motion-rule-open-transform:0"]')!
          .click();
      });
      await flushUi();
      await act(async () => {
        ui.shell
          .querySelector<HTMLButtonElement>('[data-testid="motion-detail-preview-toggle"]')!
          .click();
      });
      await flushUi();
      expect(ui.setMotionPreview.mock.lastCall?.[0]).toMatchObject({ nodeId: "r1" });

      await act(async () => {
        ui.controller.actions.setCanvasPurpose("monitoring");
      });
      await flushUi();
      expect(ui.setMotionPreview.mock.lastCall?.[0]).toBeNull();
      expect(ui.shell.querySelector('[data-testid="motion-preview-active-banner"]')).toBeNull();

      // Esc inside transform detail returns to list
      const transformControl = ui.shell.querySelector<HTMLElement>(
        '[data-testid="transform-kind-select"]',
      )!;
      await act(async () => {
        transformControl.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
        );
      });
      await flushUi();
      expect(ui.shell.querySelector('[data-testid="motion-rule-detail"]')).toBeNull();

      // Runtime-only degraded report updates diagnostics bar without document edits
      ui.inspectMotion.mockReturnValue({
        nodeId: "r1",
        source: "live",
        styles: [{ id: "s1", name: "Running", status: "degraded", reason: "expired" }],
        activeEffects: [],
      });
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 300));
      });
      await flushUi();
      const diagBar = ui.shell.querySelector<HTMLElement>('[data-testid="motion-diagnostics-bar"]');
      expect(diagBar).not.toBeNull();
      expect(diagBar!.className).toContain("ek-motion-diag-bar--error");
      expect(diagBar!.textContent).toContain("1 项动效异常");
    } finally {
      await ui.dispose();
    }
  });

  it("replaces native popover canvas context menu with a shell-scoped shadcn overlay supporting keyboard and opening Command Picker", async () => {
    const doc = createDoc([createRectNode("r1")]);
    const ui = await mountShell({ doc });
    try {
      // Must NOT render legacy native popover="auto" button
      expect(ui.shell.querySelector('button[popover="auto"].ek-motion-menu')).toBeNull();

      const canvasMain = ui.shell.querySelector<HTMLElement>("main.ek-shell-canvas")!;
      await act(async () => {
        canvasMain.dispatchEvent(
          new CustomEvent("ek-node-context", {
            bubbles: true,
            detail: { nodeId: "r1", x: 120, y: 90 },
          }),
        );
      });
      await flushUi();

      const menu = ui.shell.querySelector<HTMLElement>(
        '[data-testid="canvas-motion-context-menu"]',
      );
      expect(menu).not.toBeNull();
      expect(ui.shell.contains(menu!)).toBe(true);
      expect(menu!.querySelector('[role="menu"]')).not.toBeNull();

      const addItem = menu!.querySelector<HTMLButtonElement>(
        '[data-testid="canvas-context-add-motion"]',
      )!;
      expect(document.activeElement).toBe(addItem);

      // Escape dismisses menu
      await act(async () => {
        addItem.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
        );
      });
      await flushUi();
      expect(ui.shell.querySelector('[data-testid="canvas-motion-context-menu"]')).toBeNull();

      // Re-open and click "添加动效…" -> selects node, activates Motion tab, opens Command Picker
      await act(async () => {
        canvasMain.dispatchEvent(
          new CustomEvent("ek-node-context", {
            bubbles: true,
            detail: { nodeId: "r1", x: 120, y: 90 },
          }),
        );
      });
      await flushUi();
      await act(async () => {
        ui.shell
          .querySelector<HTMLButtonElement>('[data-testid="canvas-context-add-motion"]')!
          .click();
      });
      await flushUi();

      expect(ui.controller.getSnapshot().selectedNodeIds).toEqual(["r1"]);
      expect(findTab(ui.shell, "动效")?.getAttribute("aria-selected")).toBe("true");
      expect(ui.shell.querySelector('[data-testid="motion-picker-popover"]')).not.toBeNull();
    } finally {
      await ui.dispose();
    }
  });

  it("enforces read-only guards while keeping rule list and detail pages fully inspectable, and isolates material assets in a secondary dialog", async () => {
    const bitmapMaterial: MaterialItem = {
      type: "custom_fan",
      name: "Custom Fan",
      category: MaterialCategory.HVAC,
      thumbnail: "fan.png",
      defaultVisual: {
        renderType: "image",
        width: 80,
        height: 80,
        src: "fan.png",
      },
    };
    const doc = createDoc(
      [
        createRectNode("r1", {
          type: "custom_fan",
          motion: {
            emphasis: {
              enabled: true,
              kind: "glow",
              target: "marker",
              radius: 8,
              intensity: 0.7,
              color: "#ff9900",
              frequency: 1,
              count: 3,
            },
          },
        }),
      ],
      { purpose: "process" },
    );
    const ui = await mountShell({ doc, materials: [bitmapMaterial] });
    try {
      await act(async () => {
        ui.controller.actions.setSelectedNodeIds(["r1"]);
      });
      await flushUi();
      await act(async () => {
        findTab(ui.shell, "动效")!.click();
      });
      await flushUi();

      // Secondary material resources trigger is present at bottom of main list
      const assetsTrigger = ui.shell.querySelector<HTMLButtonElement>(
        '[data-testid="motion-material-assets-trigger"]',
      )!;
      expect(assetsTrigger).not.toBeNull();
      await act(async () => {
        assetsTrigger.click();
      });
      await flushUi();
      expect(
        ui.shell.querySelector('[data-testid="motion-material-assets-dialog"]'),
      ).not.toBeNull();
      expect(ui.shell.querySelector('[data-testid="bitmap-frame-editor-tab"]')).not.toBeNull();
      expect(ui.shell.querySelector('[data-testid="asset-tab-version"]')).not.toBeNull();

      // Close dialog via Escape
      await act(async () => {
        ui.shell
          .querySelector<HTMLElement>('[data-testid="motion-material-assets-dialog"]')!
          .dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      });
      await flushUi();

      // Switch to read-only mode
      await ui.setReadOnly(true);

      expect(
        ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-add-trigger"]')!.disabled,
      ).toBe(true);
      expect(
        ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-rule-delete-emphasis"]')!
          .disabled,
      ).toBe(true);
      expect(
        ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-rule-toggle-emphasis"]')!
          .disabled,
      ).toBe(true);
      expect(
        ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-material-assets-trigger"]')!
          .disabled,
      ).toBe(true);

      // Still readable: can drill into rule detail in read-only mode
      await act(async () => {
        ui.shell
          .querySelector<HTMLButtonElement>('[data-testid="motion-rule-open-emphasis"]')!
          .click();
      });
      await flushUi();
      expect(ui.shell.querySelector('[data-testid="motion-rule-detail"]')).not.toBeNull();
      expect(
        ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-detail-delete"]')!.disabled,
      ).toBe(true);
      expect(
        ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-detail-preview-toggle"]')!
          .disabled,
      ).toBe(true);

      // Clicking card delete in edit mode works and is undoable
      await ui.setReadOnly(false);
      await act(async () => {
        ui.shell.querySelector<HTMLButtonElement>('[data-testid="motion-detail-back"]')!.click();
      });
      await flushUi();
      await act(async () => {
        ui.shell
          .querySelector<HTMLButtonElement>('[data-testid="motion-rule-delete-emphasis"]')!
          .click();
      });
      await flushUi();
      expect(ui.controller.exportDocument().nodes[0]?.motion?.emphasis).toBeUndefined();
      await act(async () => {
        ui.controller.actions.undo();
      });
      await flushUi();
      expect(ui.controller.exportDocument().nodes[0]?.motion?.emphasis).toBeDefined();
    } finally {
      await ui.dispose();
    }
  });

  it("clears isolated preview when starting simulation or jumping rules via diagnostics", async () => {
    const doc = createDoc(
      [
        createRectNode("r1", {
          motion: {
            rotation: {
              enabled: true,
              direction: "clockwise",
              rpm: 30,
              pivotX: 50,
              pivotY: 50,
              feedback: { propertyId: "running", running: true },
            },
            styles: [
              {
                id: "s1",
                name: "Running",
                priority: 50,
                enabled: true,
                propertyId: "running",
                equals: true,
                fill: "#16a34a",
              },
            ],
          },
        }),
      ],
      { purpose: "process" },
    );
    doc.dataSources.bindings["r1"] = { nodeId: "r1", connectionId: "c1", deviceId: "d1" };
    const ui = await mountShell({ doc });
    try {
      await act(async () => {
        ui.controller.actions.setSelectedNodeIds(["r1"]);
      });
      await flushUi();
      await act(async () => {
        findTab(ui.shell, "动效")!.click();
      });
      await flushUi();

      // Open style rule, start isolated preview, then click simulateInputs -> isolated preview must clear
      await act(async () => {
        ui.shell.querySelector<HTMLButtonElement>('[data-testid="style-rule-open-s1"]')!.click();
      });
      await flushUi();
      await act(async () => {
        ui.shell
          .querySelector<HTMLButtonElement>('[data-testid="motion-detail-preview-toggle"]')!
          .click();
      });
      await flushUi();
      expect(ui.setMotionPreview.mock.lastCall?.[0]).toMatchObject({ nodeId: "r1" });

      await act(async () => {
        ui.shell
          .querySelector<HTMLButtonElement>('[data-testid="debug-capsule-simulation"]')!
          .click();
      });
      await flushUi();
      const simBtn = ui.shell.querySelector<HTMLButtonElement>('button[name="simulateInputs"]')!;
      await act(async () => {
        simBtn.click();
      });
      await flushUi();
      expect(ui.setMotionPreview.mock.lastCall?.[0]).toBeNull();
      expect(ui.shell.querySelector('[data-testid="motion-preview-active-banner"]')).toBeNull();

      // Close simulation & collapse dock, restart style preview with sampleText, then deep-link to rotation via diagnostics -> clears preview & sampleText
      await act(async () => {
        simBtn.click();
      });
      await flushUi();
      await act(async () => {
        ui.shell.querySelector<HTMLButtonElement>('[data-testid="debug-dock-close"]')!.click();
      });
      await flushUi();
      const sampleInput = ui.shell.querySelector<HTMLInputElement>(
        '[data-testid="motion-preview-sample-input"]',
      )!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
          sampleInput,
          "false",
        );
        sampleInput.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await act(async () => {
        ui.shell
          .querySelector<HTMLButtonElement>('[data-testid="motion-detail-preview-toggle"]')!
          .click();
      });
      await flushUi();
      expect(ui.setMotionPreview.mock.lastCall?.[0]).toMatchObject({ nodeId: "r1" });

      // Trigger diagnostics inspector and locateRotation deep-link while inside styles:s1 detail
      ui.inspectMotion.mockReturnValue({
        id: "r1",
        source: "live",
        mode: "full",
        paused: false,
        activeEffects: [],
        rotation: {
          target: "body",
          status: "playing",
          playback: "playing",
          inputs: [],
        },
        styles: [],
      });
      await act(async () => {
        ui.shell
          .querySelector<HTMLButtonElement>('[data-testid="debug-capsule-diagnostics"]')
          ?.click();
      });
      await flushUi();
      const locateRotation = ui.shell.querySelector<HTMLButtonElement>(
        'button[name="locateRotation"]',
      )!;
      expect(locateRotation).not.toBeNull();
      await act(async () => {
        locateRotation.click();
      });
      await flushUi();
      expect(ui.setMotionPreview.mock.lastCall?.[0]).toBeNull();
      expect(
        ui.shell
          .querySelector('[data-testid="motion-rule-detail"]')
          ?.getAttribute("data-detail-rule-id"),
      ).toBe("rotation");
    } finally {
      await ui.dispose();
    }
  });
});
