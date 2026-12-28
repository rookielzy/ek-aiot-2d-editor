import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EditorMode,
  EditorSchemaVersion,
  createAddNodeFromMaterialCommand,
  createDefaultCanvasConfig,
  createSetRotationRuleCommand,
  createStage,
  inspectSvg,
  type EditorDocument,
  type MaterialItem,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import { fanImages } from "../../../editor-core/src/__tests__/bitmapFixture";
import { mockMotionEvents } from "../../../editor-core/src/__tests__/mockMotionEvents";

import { ReactEditorShell } from "../ReactEditorShell";
import { createEditorController } from "../controller/editorController";
import { chooseShadcnSelectOption, setTextInput, settleUi } from "./shadcnTestHelpers";

vi.mock("@ek-aiot/2d-editor-core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@ek-aiot/2d-editor-core")>()),
  createStage: vi.fn(),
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

function buildEmptyDocument(): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: {
      ...createDefaultCanvasConfig(),
      motion: { purpose: "process" },
    },
    nodes: [],
    topologicalConnections: [],
    dataSources: { connections: {}, bindings: {} },
  };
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
    setMotionViewer: vi.fn(),
    setMotionPreview: vi.fn(),
    setMotionSimulation: vi.fn(),
    seekSimulation: vi.fn(),
    setMotionSources: vi.fn(),
    setProcessTrace: vi.fn(() => true),
    inspectMotion: vi.fn(),
    observeMotionMetrics: vi.fn(() => () => undefined),
    motionEvents: mockMotionEvents(),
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

const activeCleanups: Array<() => Promise<void>> = [];

async function mountShell(options: {
  doc?: EditorDocument;
  materials?: MaterialItem[];
  locale?: "zh-CN" | "en-US";
  readOnly?: boolean;
  canPublishMaterial?: (family: string) => boolean;
  onMaterialImport?: (item: MaterialItem) => void;
}) {
  installJsdomPolyfills();
  vi.mocked(createStage).mockReset();
  vi.mocked(createStage).mockReturnValue(createMockStageHandle());

  const controller = createEditorController({
    initialDocument: options.doc ?? buildEmptyDocument(),
    initialSession: { materials: options.materials ?? [] },
  });

  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  let currentReadOnly = options.readOnly ?? false;
  const currentLocale = options.locale ?? "zh-CN";
  const currentMaterials = options.materials ?? [];

  const renderShell = async () => {
    await act(async () => {
      root.render(
        <ReactEditorShell
          controller={controller}
          mode={EditorMode.EDIT}
          readOnly={currentReadOnly}
          locale={currentLocale}
          theme="light"
          materials={currentMaterials}
          canPublishMaterial={options.canPublishMaterial}
          onMaterialImport={options.onMaterialImport}
        />,
      );
    });
    await settleUi(15);
  };

  await renderShell();

  const dispose = async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  };
  activeCleanups.push(dispose);

  return {
    container,
    controller,
    async setReadOnly(next: boolean) {
      currentReadOnly = next;
      await renderShell();
    },
    dispose,
  };
}

function findTab(container: HTMLElement, label: string): HTMLButtonElement | undefined {
  return [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
    (el) => el.textContent?.trim() === label,
  );
}

afterEach(async () => {
  for (const dispose of activeCleanups.splice(0)) {
    await dispose();
  }
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("React material motion asset dialogs", () => {
  it("imports SVG with validation feedback, static/part preview comparison, canvas placement, and undo", async () => {
    const imported: MaterialItem[] = [];
    const ui = await mountShell({
      materials: [],
      onMaterialImport: (item) => imported.push(item),
    });

    const trigger = ui.container.querySelector<HTMLButtonElement>(
      '[data-testid="svg-import-trigger"]',
    )!;
    expect(trigger).not.toBeNull();
    await act(async () => trigger.click());
    await settleUi(10);

    const dialog = ui.container.querySelector<HTMLElement>('[data-testid="svg-import-dialog"]')!;
    expect(dialog).not.toBeNull();

    // Unsafe SVG triggers validation error alert
    const fileInput = dialog.querySelector<HTMLInputElement>('input[name="svgFile"]')!;
    const unsafeFile = new File(
      ['<svg viewBox="0 0 40 40"><script>alert(1)</script></svg>'],
      "bad.svg",
    );
    await act(async () => {
      Object.defineProperty(fileInput, "files", { configurable: true, value: [unsafeFile] });
      fileInput.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await vi.waitFor(() =>
      expect(dialog.querySelector('[data-testid="svg-import-error"]')?.textContent).toContain(
        "无法导入",
      ),
    );

    // Valid grouped SVG shows static + isolated part preview comparison
    const groupedFile = new File(
      [
        '<svg viewBox="0 0 80 80"><rect width="80" height="80"/><g id="wheel"><path d="M10 10H40V40Z"/></g></svg>',
      ],
      "blower.svg",
    );
    await act(async () => {
      Object.defineProperty(fileInput, "files", { configurable: true, value: [groupedFile] });
      fileInput.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await vi.waitFor(() =>
      expect(dialog.querySelector('[data-testid="svg-import-static-preview"]')).not.toBeNull(),
    );

    expect(dialog.querySelector<HTMLInputElement>('[data-testid="svg-import-name"]')?.value).toBe(
      "blower",
    );
    expect(dialog.querySelector('[data-testid="svg-import-part-preview"]')).toBeNull();

    await chooseShadcnSelectOption(
      dialog,
      dialog.querySelector<HTMLElement>('[data-testid="svg-import-candidate"]')!,
      "0",
    );
    await settleUi(5);
    expect(dialog.querySelector('[data-testid="svg-import-part-preview"]')).not.toBeNull();

    const partInput = dialog.querySelector<HTMLInputElement>(
      '[data-testid="svg-import-part-name"]',
    )!;
    expect(partInput.value).toBe("wheel");
    await setTextInput(partInput, "ImpellerRotor");

    await act(async () => {
      dialog.querySelector<HTMLButtonElement>('[data-testid="svg-import-confirm"]')!.click();
    });
    await settleUi(10);

    expect(imported).toHaveLength(1);
    expect(imported[0]?.impeller?.svg?.name).toBe("ImpellerRotor");
    expect(ui.controller.getSnapshot().materials[0]?.type).toBe(imported[0]?.type);

    // Place on canvas and undo placement
    await act(async () => {
      dialog.querySelector<HTMLButtonElement>('[data-testid="svg-import-place"]')!.click();
    });
    await settleUi(10);
    expect(ui.controller.getSnapshot().document.nodes).toHaveLength(1);
    expect(ui.controller.getSnapshot().document.nodes[0]?.type).toBe(imported[0]?.type);

    await act(async () => {
      ui.controller.actions.undo();
    });
    await settleUi(5);
    expect(ui.controller.getSnapshot().document.nodes).toHaveLength(0);

    // Read-only mode hides SVG import button
    await ui.setReadOnly(true);
    expect(ui.container.querySelector('[data-testid="svg-import-trigger"]')).toBeNull();
  });

  it("authors flat SVG part with occlusion stacks, test spin, repair preservation, and undo/redo", async () => {
    const flatMaterial = inspectSvg(
      '<svg viewBox="0 0 100 60"><rect width="100" height="60"/><path d="M50 30H70V40Z"/><path d="M50 30H30V20Z"/></svg>',
    ).confirm("Flat Pump");
    const ui = await mountShell({ materials: [flatMaterial] });

    await act(async () => {
      ui.controller.actions.addNodeFromMaterial({
        materialType: flatMaterial.type,
        dropWorld: { x: 100, y: 100 },
      });
    });
    const nodeId = ui.controller.getSnapshot().document.nodes[0]!.id;
    await act(async () => {
      ui.controller.actions.setSelectedNodeIds([nodeId]);
    });
    await settleUi(15);

    const panelTrigger = ui.container.querySelector<HTMLButtonElement>(
      '[data-testid="material-panel-assets-trigger"]',
    )!;
    expect(panelTrigger).not.toBeNull();
    await act(async () => panelTrigger.click());
    await settleUi(15);

    const dialog = ui.container.querySelector<HTMLElement>(
      '[data-testid="motion-material-assets-dialog"]',
    )!;
    expect(dialog).not.toBeNull();
    expect(dialog.querySelector('[data-testid="svg-part-editor-tab"]')).not.toBeNull();

    // Click shape directly in canvas & toggle layer checkbox in tree
    await act(async () => {
      dialog
        .querySelector('[data-testid="svg-part-canvas"] svg path')!
        .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await settleUi(5);
    await act(async () => {
      dialog.querySelector<HTMLElement>('[data-testid="svg-part-layer-2"]')!.click();
    });
    await settleUi(5);

    const stackRoles = [
      ...dialog.querySelectorAll<HTMLElement>('[data-testid="svg-part-stacks"] [data-stack-role]'),
    ].map((el) => el.dataset.stackRole);
    expect(stackRoles).toEqual(["before", "rotor", "after"]);

    await setTextInput(
      dialog.querySelector<HTMLInputElement>('[data-testid="svg-part-name"]')!,
      "Wheel",
    );
    await setTextInput(
      dialog.querySelector<HTMLInputElement>('[data-testid="svg-part-pivot-x"]')!,
      "-5",
    );
    await chooseShadcnSelectOption(
      dialog,
      dialog.querySelector<HTMLElement>('[data-testid="svg-part-initial"]')!,
      "pending",
    );
    await setTextInput(
      dialog.querySelector<HTMLInputElement>('[data-testid="svg-part-run-field"]')!,
      "run",
    );

    // Test spin renders stacked images without mutating document
    await act(async () => {
      dialog.querySelector<HTMLButtonElement>('[data-testid="svg-part-test-spin"]')!.click();
    });
    await settleUi(5);
    expect(dialog.querySelectorAll('[data-testid="svg-part-canvas"] img')).toHaveLength(3);
    expect(ui.controller.getSnapshot().document.nodes[0]?.svgPart).toBeUndefined();

    // Unsaved discard warning on tab switch and Escape -> keep editing preserves draft
    await act(async () => {
      dialog.querySelector<HTMLButtonElement>('[data-testid="asset-tab-version"]')!.click();
    });
    await settleUi(5);
    expect(dialog.querySelector('[data-testid="svg-part-unsaved-confirm"]')).not.toBeNull();
    expect(dialog.querySelector('[data-testid="svg-part-editor-tab"]')).not.toBeNull();
    await act(async () => {
      dialog.querySelector<HTMLButtonElement>('[data-testid="svg-part-keep-editing"]')!.click();
    });
    await settleUi(5);

    await act(async () => {
      dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await settleUi(5);
    expect(dialog.querySelector('[data-testid="svg-part-unsaved-confirm"]')).not.toBeNull();
    await act(async () => {
      dialog.querySelector<HTMLButtonElement>('[data-testid="svg-part-keep-editing"]')!.click();
    });
    await settleUi(5);
    expect(dialog.querySelector<HTMLInputElement>('[data-testid="svg-part-name"]')?.value).toBe(
      "Wheel",
    );

    // Apply saves part + pending rotation rule
    await act(async () => {
      dialog.querySelector<HTMLButtonElement>('[data-testid="svg-part-apply"]')!.click();
    });
    await settleUi(15);
    expect(ui.controller.getSnapshot().document.nodes[0]).toMatchObject({
      id: nodeId,
      svgPart: { name: "Wheel", layers: [1, 2], pivotX: -5 },
      motion: { rotation: { enabled: false, feedback: { propertyId: "run" } } },
    });

    const savedTarget = ui.controller.getSnapshot().document.nodes[0]!.motion!.rotation!.target;
    const savedPartJson = JSON.stringify({
      ...ui.controller.getSnapshot().document.nodes[0]!.svgPart,
      partId: "foreign-part",
      version: "9",
    });

    await act(async () => ui.controller.actions.undo());
    await settleUi(5);
    expect(ui.controller.getSnapshot().document.nodes[0]?.svgPart).toBeUndefined();
    await act(async () => ui.controller.actions.redo());
    await settleUi(5);
    expect(ui.controller.getSnapshot().document.nodes[0]?.svgPart?.name).toBe("Wheel");

    // Delete part then repair via JSON preserves original partId & version
    await act(async () => {
      ui.container
        .querySelector<HTMLButtonElement>('[data-testid="material-panel-assets-trigger"]')!
        .click();
    });
    await settleUi(15);
    await act(async () => {
      ui.container.querySelector<HTMLButtonElement>('[data-testid="svg-part-delete"]')!.click();
    });
    await settleUi(15);
    expect(ui.controller.getSnapshot().document.nodes[0]?.svgPart).toBeNull();

    await act(async () => {
      ui.container
        .querySelector<HTMLButtonElement>('[data-testid="material-panel-assets-trigger"]')!
        .click();
    });
    await settleUi(15);
    const repairDialog = ui.container.querySelector<HTMLElement>(
      '[data-testid="motion-material-assets-dialog"]',
    )!;
    expect(repairDialog.querySelector('[data-testid="svg-part-repair-banner"]')).not.toBeNull();
    await act(async () => {
      repairDialog.querySelector<HTMLElement>('[data-testid="svg-part-json-toggle"]')!.click();
    });
    await settleUi(5);
    const jsonInput = repairDialog.querySelector<HTMLTextAreaElement>(
      '[data-testid="svg-part-json-input"]',
    )!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(
        jsonInput,
        savedPartJson,
      );
      jsonInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await settleUi(5);
    await act(async () => {
      repairDialog.querySelector<HTMLButtonElement>('[data-testid="svg-part-json-load"]')!.click();
    });
    await settleUi(5);
    await act(async () => {
      repairDialog.querySelector<HTMLButtonElement>('[data-testid="svg-part-apply"]')!.click();
    });
    await settleUi(15);

    expect(ui.controller.getSnapshot().document.nodes[0]?.svgPart?.partId).toBe(
      savedTarget && "partId" in savedTarget ? savedTarget.partId : "",
    );
    expect(ui.controller.getSnapshot().document.nodes[0]?.svgPart?.version).toBe("1");
  });

  it("edits bitmap layers, visibility switch, reorder, and frame sequence from NodeMotionPanel with undo", async () => {
    const ui = await mountShell({ materials: fanImages });
    await act(async () => {
      ui.controller.actions.addNodeFromMaterial({
        materialType: "fan",
        dropWorld: { x: 100, y: 100 },
      });
    });
    await act(async () => {
      ui.controller.actions.setSelectedNodeIds([ui.controller.getSnapshot().document.nodes[0]!.id]);
    });
    await settleUi(15);

    await act(async () => findTab(ui.container, "动效")!.click());
    await settleUi(15);

    await act(async () => {
      ui.container
        .querySelector<HTMLButtonElement>('[data-testid="motion-material-assets-trigger"]')!
        .click();
    });
    await settleUi(15);

    const dialog = ui.container.querySelector<HTMLElement>(
      '[data-testid="motion-material-assets-dialog"]',
    )!;
    expect(
      dialog.querySelector('[data-testid="bitmap-compatibility-hint"]')?.textContent,
    ).toContain("GIF / 动态 WebP 仅显示静态封面");

    const applyBitmapBtn = dialog.querySelector<HTMLButtonElement>('[data-testid="bitmap-apply"]')!;
    expect(applyBitmapBtn.disabled).toBe(true);

    await chooseShadcnSelectOption(
      dialog,
      dialog.querySelector<HTMLElement>('[data-testid="bitmap-select-base"]')!,
      "back",
    );
    await chooseShadcnSelectOption(
      dialog,
      dialog.querySelector<HTMLElement>('[data-testid="bitmap-select-blade"]')!,
      "wheel",
    );
    await chooseShadcnSelectOption(
      dialog,
      dialog.querySelector<HTMLElement>('[data-testid="bitmap-select-cover"]')!,
      "front",
    );
    await settleUi(5);

    await act(async () => {
      dialog.querySelector<HTMLElement>('[data-testid="bitmap-visible-cover"]')!.click();
    });
    await settleUi(5);
    await act(async () => {
      dialog.querySelector<HTMLButtonElement>('[data-testid="bitmap-move-back-cover"]')!.click();
    });
    await settleUi(5);
    expect(applyBitmapBtn.disabled).toBe(false);
    await act(async () => applyBitmapBtn.click());
    await settleUi(10);
    expect(dialog.querySelector('[data-testid="bitmap-saved-notice"]')).not.toBeNull();

    expect(
      ui.controller
        .getSnapshot()
        .document.nodes[0]?.bitmapLayers?.map((l) => ({ type: l.type, visible: l.visible })),
    ).toEqual([
      { type: "back", visible: true },
      { type: "front", visible: false },
      { type: "wheel", visible: true },
    ]);

    const applyFrameBtn = dialog.querySelector<HTMLButtonElement>('[data-testid="frame-apply"]')!;
    expect(applyFrameBtn.disabled).toBe(true);
    await chooseShadcnSelectOption(
      dialog,
      dialog.querySelector<HTMLElement>('[data-testid="frame-source-select"]')!,
      "front",
    );
    await act(async () => {
      dialog.querySelector<HTMLButtonElement>('[data-testid="frame-add"]')!.click();
    });
    await settleUi(5);
    await chooseShadcnSelectOption(
      dialog,
      dialog.querySelector<HTMLElement>('[data-testid="frame-source-select"]')!,
      "back",
    );
    await act(async () => {
      dialog.querySelector<HTMLButtonElement>('[data-testid="frame-add"]')!.click();
    });
    await settleUi(5);
    expect(applyFrameBtn.disabled).toBe(false);
    await act(async () => applyFrameBtn.click());
    await settleUi(10);
    expect(dialog.querySelector('[data-testid="frame-saved-notice"]')).not.toBeNull();

    expect(ui.controller.getSnapshot().document.nodes[0]?.frameAsset).toMatchObject({
      types: ["front", "back"],
      end: 1,
    });

    await act(async () => ui.controller.actions.undo());
    await settleUi(5);
    expect(ui.controller.getSnapshot().document.nodes[0]?.frameAsset).toBeUndefined();
    await act(async () => ui.controller.actions.undo());
    await settleUi(5);
    expect(ui.controller.getSnapshot().document.nodes[0]?.bitmapLayers).toBeUndefined();
  });

  it("compares material versions, enforces explicit relink for batch upgrade with single undo, and rechecks publish permission", async () => {
    const fanV1: MaterialItem = {
      ...fanImages[0]!,
      impeller: { partId: "wheel", version: "1", pivotX: 50, pivotY: 50, radius: 30 },
    };
    const fanV2: MaterialItem = {
      ...fanV1,
      name: "Fan v2",
      type: "@release/fan/2",
      impeller: { partId: "rotor-v2", version: "2", pivotX: 50, pivotY: 50, radius: 30 },
    };

    let allowPublish = true;
    const importedMaterials: MaterialItem[] = [];
    const ui = await mountShell({
      materials: [fanV1, fanV2],
      locale: "en-US",
      canPublishMaterial: () => allowPublish,
      onMaterialImport: (item) => importedMaterials.push(item),
    });

    await act(async () => {
      ui.controller.actions.execute(
        createAddNodeFromMaterialCommand({ material: fanV1, dropWorld: { x: 40, y: 40 } }),
      );
      ui.controller.actions.execute(
        createAddNodeFromMaterialCommand({ material: fanV1, dropWorld: { x: 200, y: 40 } }),
      );
    });
    const [nodeA, nodeB] = ui.controller.getSnapshot().document.nodes;
    await act(async () => {
      ui.controller.actions.execute(
        createSetRotationRuleCommand(nodeA!.id, {
          target: { kind: "impeller", partId: "wheel", version: "1" },
          enabled: false,
          feedback: {},
          pivotX: 37,
          pivotY: 50,
          rpm: 30,
          direction: "clockwise",
        }),
      );
      ui.controller.actions.execute(
        createSetRotationRuleCommand(nodeB!.id, {
          target: { kind: "impeller", partId: "wheel", version: "1" },
          enabled: false,
          feedback: {},
          pivotX: 50,
          pivotY: 50,
          rpm: 30,
          direction: "clockwise",
        }),
      );
    });
    const docBeforeUpgrade = structuredClone(ui.controller.exportDocument());

    await act(async () => {
      ui.controller.actions.setSelectedNodeIds([nodeA!.id]);
    });
    await settleUi(15);

    await act(async () => findTab(ui.container, "Motion")!.click());
    await settleUi(15);
    await act(async () => {
      ui.container
        .querySelector<HTMLButtonElement>('[data-testid="motion-material-assets-trigger"]')!
        .click();
    });
    await settleUi(15);

    const dialog = ui.container.querySelector<HTMLElement>(
      '[data-testid="motion-material-assets-dialog"]',
    )!;
    await act(async () => {
      dialog.querySelector<HTMLButtonElement>('[data-testid="asset-tab-version"]')!.click();
    });
    await settleUi(10);

    // Publish preview + live permission recheck
    await setTextInput(
      dialog.querySelector<HTMLInputElement>('[data-testid="version-release-tag"]')!,
      "3",
    );
    await act(async () => {
      dialog.querySelector<HTMLButtonElement>('[data-testid="version-preview-publish"]')!.click();
    });
    await settleUi(5);
    expect(dialog.querySelector('[data-testid="version-release-preview"]')?.textContent).toContain(
      "Instances in document 2",
    );

    allowPublish = false;
    await act(async () => {
      dialog.querySelector<HTMLButtonElement>('[data-testid="version-confirm-release"]')!.click();
    });
    await settleUi(5);
    expect(importedMaterials).toHaveLength(0);
    expect(dialog.querySelector('[data-testid="version-release-error"]')).not.toBeNull();

    // Batch mode requires explicit relink confirmation for every affected instance
    await act(async () => {
      dialog.querySelector<HTMLButtonElement>('[data-testid="version-scope-batch"]')!.click();
    });
    await settleUi(5);
    await act(async () => {
      dialog.querySelector<HTMLButtonElement>('[data-testid="version-select-all"]')!.click();
    });
    await settleUi(5);

    const adoptBtn = dialog.querySelector<HTMLButtonElement>('[data-testid="version-adopt-btn"]')!;
    expect(adoptBtn.disabled).toBe(true);

    await act(async () => {
      dialog
        .querySelector<HTMLElement>(`[data-testid="version-relink-confirm-${nodeA!.id}"]`)!
        .click();
    });
    await settleUi(5);
    expect(adoptBtn.disabled).toBe(true);

    await act(async () => {
      dialog
        .querySelector<HTMLElement>(`[data-testid="version-relink-confirm-${nodeB!.id}"]`)!
        .click();
    });
    await settleUi(5);
    expect(adoptBtn.disabled).toBe(false);

    await act(async () => adoptBtn.click());
    await settleUi(15);

    expect(ui.controller.getSnapshot().document.nodes.map((n) => n.type)).toEqual([
      "@release/fan/2",
      "@release/fan/2",
    ]);
    expect(ui.controller.getSnapshot().document.nodes[0]?.motion?.rotation?.pivotX).toBe(37);
    expect(ui.controller.getSnapshot().document.nodes[0]?.motion?.rotation?.target).toEqual({
      kind: "impeller",
      partId: "rotor-v2",
      version: "2",
    });

    // Single undo restores BOTH instances atomically
    await act(async () => ui.controller.actions.undo());
    await settleUi(5);
    expect(ui.controller.exportDocument()).toEqual(docBeforeUpgrade);

    // Layers tab in MaterialPanel also exposes the selected node's asset trigger
    await act(async () => {
      dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await settleUi(10);
    await act(async () => {
      findTab(ui.container, "Layers")!.click();
    });
    await settleUi(10);
    expect(
      ui.container.querySelector('[data-testid="material-panel-assets-trigger"]'),
    ).not.toBeNull();
  });
});
