import { createApp, h, nextTick, reactive } from "vue";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EditorMode,
  EditorSchemaVersion,
  createAddNodeFromMaterialCommand,
  createDefaultCanvasConfig,
  createSetRotationRuleCommand,
  inspectSvg,
  type EditorDocument,
  type MaterialItem,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import { fanImages } from "../../../editor-core/src/__tests__/bitmapFixture";
import { mockMotionEvents } from "../../../editor-core/src/__tests__/mockMotionEvents";

import EditorShell from "../app/EditorShell.vue";
import { createEditorStore } from "../stores/editor.store";
import { EditorThemeMode } from "../types/ui";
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

const activeApps: Array<() => void> = [];

async function mountShell(options: {
  doc?: EditorDocument;
  materials?: MaterialItem[];
  locale?: "zh-CN" | "en-US";
  readOnly?: boolean;
  canPublishMaterial?: (family: string) => boolean;
  onMaterialImport?: (item: MaterialItem) => void;
}) {
  installJsdomPolyfills();
  createStageMock.mockReset();
  createStageMock.mockReturnValue(createMockStageHandle());

  const storeId = `motion-assets-vue-${Math.random().toString(36).slice(2)}`;
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = createEditorStore(storeId)();
  const initialDoc = options.doc ?? buildEmptyDocument();
  store.resetDocument(initialDoc, "test");

  const state = reactive({
    readOnly: options.readOnly ?? false,
    locale: options.locale ?? ("zh-CN" as const),
    materials: options.materials ?? ([] as MaterialItem[]),
  });

  const container = document.createElement("div");
  document.body.append(container);

  const app = createApp({
    render: () =>
      h(EditorShell, {
        storeId,
        mode: EditorMode.EDIT,
        readOnly: state.readOnly,
        locale: state.locale,
        theme: EditorThemeMode.LIGHT,
        materials: state.materials,
        materialsMode: "replace",
        canPublishMaterial: options.canPublishMaterial,
        onMaterialImport: options.onMaterialImport,
      }),
  });
  app.use(pinia);
  app.mount(container);
  await settleUi(15);

  const dispose = () => {
    app.unmount();
    container.remove();
  };
  activeApps.push(dispose);

  return { container, store, state, dispose };
}

function findTab(container: HTMLElement, label: string): HTMLButtonElement | undefined {
  return [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
    (el) => el.textContent?.trim() === label,
  );
}

afterEach(() => {
  for (const dispose of activeApps.splice(0)) dispose();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("Vue material motion asset dialogs", () => {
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
    trigger.click();
    await settleUi(10);

    const dialog = ui.container.querySelector<HTMLElement>('[data-testid="svg-import-dialog"]')!;
    expect(dialog).not.toBeNull();

    // Unsafe SVG triggers validation error alert
    const fileInput = dialog.querySelector<HTMLInputElement>('input[name="svgFile"]')!;
    const unsafeFile = new File(
      ['<svg viewBox="0 0 40 40"><script>alert(1)</script></svg>'],
      "bad.svg",
    );
    Object.defineProperty(fileInput, "files", { configurable: true, value: [unsafeFile] });
    fileInput.dispatchEvent(new Event("change", { bubbles: true }));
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
    Object.defineProperty(fileInput, "files", { configurable: true, value: [groupedFile] });
    fileInput.dispatchEvent(new Event("change", { bubbles: true }));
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

    dialog.querySelector<HTMLButtonElement>('[data-testid="svg-import-confirm"]')!.click();
    await settleUi(10);

    expect(imported).toHaveLength(1);
    expect(imported[0]?.impeller?.svg?.name).toBe("ImpellerRotor");
    expect(ui.store.materials[0]?.type).toBe(imported[0]?.type);

    // Place on canvas and undo placement
    dialog.querySelector<HTMLButtonElement>('[data-testid="svg-import-place"]')!.click();
    await settleUi(10);
    expect(ui.store.nodes).toHaveLength(1);
    expect(ui.store.nodes[0]?.type).toBe(imported[0]?.type);

    ui.store.undo();
    await settleUi(5);
    expect(ui.store.nodes).toHaveLength(0);

    // Read-only mode hides SVG import button
    ui.state.readOnly = true;
    await settleUi(5);
    expect(ui.container.querySelector('[data-testid="svg-import-trigger"]')).toBeNull();
  });

  it("authors flat SVG part with occlusion stacks, test spin, repair preservation, and undo/redo", async () => {
    const flatMaterial = inspectSvg(
      '<svg viewBox="0 0 100 60"><rect width="100" height="60"/><path d="M50 30H70V40Z"/><path d="M50 30H30V20Z"/></svg>',
    ).confirm("Flat Pump");
    const ui = await mountShell({ materials: [flatMaterial] });

    ui.store.addNodeFromMaterial({
      materialType: flatMaterial.type,
      dropWorld: { x: 100, y: 100 },
    });
    const nodeId = ui.store.nodes[0]!.id;
    ui.store.setSelectedNodeIds([nodeId]);
    await settleUi(15);

    // Open unified dialog from left MaterialPanel selected item entry
    const panelTrigger = ui.container.querySelector<HTMLButtonElement>(
      '[data-testid="material-panel-assets-trigger"]',
    )!;
    expect(panelTrigger).not.toBeNull();
    panelTrigger.click();
    await settleUi(15);

    const dialog = ui.container.querySelector<HTMLElement>(
      '[data-testid="motion-material-assets-dialog"]',
    )!;
    expect(dialog).not.toBeNull();
    expect(dialog.querySelector('[data-testid="svg-part-editor-tab"]')).not.toBeNull();

    // Click shape directly in canvas & toggle layer checkbox in tree
    dialog
      .querySelector('[data-testid="svg-part-canvas"] svg path')!
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await settleUi(5);
    dialog.querySelector<HTMLElement>('[data-testid="svg-part-layer-2"]')!.click();
    await settleUi(5);

    // Verify occlusion stack badges (before / rotor / after)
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
    dialog.querySelector<HTMLButtonElement>('[data-testid="svg-part-test-spin"]')!.click();
    await settleUi(5);
    expect(dialog.querySelectorAll('[data-testid="svg-part-canvas"] img')).toHaveLength(3);
    expect(ui.store.nodes[0]?.svgPart).toBeUndefined();

    // Unsaved discard warning on tab switch and Escape -> keep editing preserves draft
    dialog.querySelector<HTMLButtonElement>('[data-testid="asset-tab-version"]')!.click();
    await settleUi(5);
    expect(dialog.querySelector('[data-testid="svg-part-unsaved-confirm"]')).not.toBeNull();
    expect(dialog.querySelector('[data-testid="svg-part-editor-tab"]')).not.toBeNull();
    dialog.querySelector<HTMLButtonElement>('[data-testid="svg-part-keep-editing"]')!.click();
    await settleUi(5);

    dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await settleUi(5);
    expect(dialog.querySelector('[data-testid="svg-part-unsaved-confirm"]')).not.toBeNull();
    dialog.querySelector<HTMLButtonElement>('[data-testid="svg-part-keep-editing"]')!.click();
    await settleUi(5);
    expect(dialog.querySelector<HTMLInputElement>('[data-testid="svg-part-name"]')?.value).toBe(
      "Wheel",
    );

    // Apply saves part + pending rotation rule
    dialog.querySelector<HTMLButtonElement>('[data-testid="svg-part-apply"]')!.click();
    await settleUi(15);
    expect(ui.store.nodes[0]).toMatchObject({
      id: nodeId,
      svgPart: { name: "Wheel", layers: [1, 2], pivotX: -5 },
      motion: { rotation: { enabled: false, feedback: { propertyId: "run" } } },
    });

    // Undo and redo restore cleanly
    const savedTarget = ui.store.nodes[0]!.motion!.rotation!.target;
    const savedPartJson = JSON.stringify({
      ...ui.store.nodes[0]!.svgPart,
      partId: "foreign-part",
      version: "9",
    });
    ui.store.undo();
    await settleUi(5);
    expect(ui.store.nodes[0]?.svgPart).toBeUndefined();
    ui.store.redo();
    await settleUi(5);
    expect(ui.store.nodes[0]?.svgPart?.name).toBe("Wheel");

    // Delete part then repair via JSON preserves original partId & version
    ui.container
      .querySelector<HTMLButtonElement>('[data-testid="material-panel-assets-trigger"]')!
      .click();
    await settleUi(15);
    ui.container.querySelector<HTMLButtonElement>('[data-testid="svg-part-delete"]')!.click();
    await settleUi(15);
    expect(ui.store.nodes[0]?.svgPart).toBeNull();

    ui.container
      .querySelector<HTMLButtonElement>('[data-testid="material-panel-assets-trigger"]')!
      .click();
    await settleUi(15);
    const repairDialog = ui.container.querySelector<HTMLElement>(
      '[data-testid="motion-material-assets-dialog"]',
    )!;
    expect(repairDialog.querySelector('[data-testid="svg-part-repair-banner"]')).not.toBeNull();
    repairDialog.querySelector<HTMLElement>('[data-testid="svg-part-json-toggle"]')!.click();
    await settleUi(5);
    const jsonInput = repairDialog.querySelector<HTMLTextAreaElement>(
      '[data-testid="svg-part-json-input"]',
    )!;
    jsonInput.value = savedPartJson;
    jsonInput.dispatchEvent(new Event("input", { bubbles: true }));
    await settleUi(5);
    repairDialog.querySelector<HTMLButtonElement>('[data-testid="svg-part-json-load"]')!.click();
    await settleUi(5);
    repairDialog.querySelector<HTMLButtonElement>('[data-testid="svg-part-apply"]')!.click();
    await settleUi(15);

    expect(ui.store.nodes[0]?.svgPart?.partId).toBe(
      savedTarget && "partId" in savedTarget ? savedTarget.partId : "",
    );
    expect(ui.store.nodes[0]?.svgPart?.version).toBe("1");
  });

  it("edits bitmap layers, visibility switch, reorder, and frame sequence from NodeMotionPanel with undo", async () => {
    const ui = await mountShell({ materials: fanImages });
    ui.store.addNodeFromMaterial({ materialType: "fan", dropWorld: { x: 100, y: 100 } });
    ui.store.setSelectedNodeIds([ui.store.nodes[0]!.id]);
    await settleUi(15);

    findTab(ui.container, "动效")!.click();
    await settleUi(15);

    ui.container
      .querySelector<HTMLButtonElement>('[data-testid="motion-material-assets-trigger"]')!
      .click();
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

    // Toggle cover visibility switch off then back on, and move cover behind blade
    dialog.querySelector<HTMLElement>('[data-testid="bitmap-visible-cover"]')!.click();
    await settleUi(5);
    dialog.querySelector<HTMLButtonElement>('[data-testid="bitmap-move-back-cover"]')!.click();
    await settleUi(5);
    expect(applyBitmapBtn.disabled).toBe(false);
    applyBitmapBtn.click();
    await settleUi(10);
    expect(dialog.querySelector('[data-testid="bitmap-saved-notice"]')).not.toBeNull();

    expect(
      ui.store.nodes[0]?.bitmapLayers?.map((l) => ({ type: l.type, visible: l.visible })),
    ).toEqual([
      { type: "back", visible: true },
      { type: "front", visible: false },
      { type: "wheel", visible: true },
    ]);

    // Configure frame sequence
    const applyFrameBtn = dialog.querySelector<HTMLButtonElement>('[data-testid="frame-apply"]')!;
    expect(applyFrameBtn.disabled).toBe(true);
    await chooseShadcnSelectOption(
      dialog,
      dialog.querySelector<HTMLElement>('[data-testid="frame-source-select"]')!,
      "front",
    );
    dialog.querySelector<HTMLButtonElement>('[data-testid="frame-add"]')!.click();
    await settleUi(5);
    await chooseShadcnSelectOption(
      dialog,
      dialog.querySelector<HTMLElement>('[data-testid="frame-source-select"]')!,
      "back",
    );
    dialog.querySelector<HTMLButtonElement>('[data-testid="frame-add"]')!.click();
    await settleUi(5);
    expect(applyFrameBtn.disabled).toBe(false);
    applyFrameBtn.click();
    await settleUi(10);
    expect(dialog.querySelector('[data-testid="frame-saved-notice"]')).not.toBeNull();

    expect(ui.store.nodes[0]?.frameAsset).toMatchObject({ types: ["front", "back"], end: 1 });

    // Undo frame asset & bitmap layers
    ui.store.undo();
    await settleUi(5);
    expect(ui.store.nodes[0]?.frameAsset).toBeUndefined();
    ui.store.undo();
    await settleUi(5);
    expect(ui.store.nodes[0]?.bitmapLayers).toBeUndefined();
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

    // Add 2 instances of fanV1 with rotation targeting "wheel"
    ui.store.copyMotion(
      createAddNodeFromMaterialCommand({ material: fanV1, dropWorld: { x: 40, y: 40 } }),
    );
    ui.store.copyMotion(
      createAddNodeFromMaterialCommand({ material: fanV1, dropWorld: { x: 200, y: 40 } }),
    );
    const [nodeA, nodeB] = ui.store.nodes;
    ui.store.copyMotion(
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
    ui.store.copyMotion(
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
    const docBeforeUpgrade = structuredClone(ui.store.exportDocument());

    ui.store.setSelectedNodeIds([nodeA!.id]);
    await settleUi(15);

    findTab(ui.container, "Motion")!.click();
    await settleUi(15);
    ui.container
      .querySelector<HTMLButtonElement>('[data-testid="motion-material-assets-trigger"]')!
      .click();
    await settleUi(15);

    const dialog = ui.container.querySelector<HTMLElement>(
      '[data-testid="motion-material-assets-dialog"]',
    )!;
    dialog.querySelector<HTMLButtonElement>('[data-testid="asset-tab-version"]')!.click();
    await settleUi(10);

    // Verify publish preview + live permission recheck
    await setTextInput(
      dialog.querySelector<HTMLInputElement>('[data-testid="version-release-tag"]')!,
      "3",
    );
    dialog.querySelector<HTMLButtonElement>('[data-testid="version-preview-publish"]')!.click();
    await settleUi(5);
    expect(dialog.querySelector('[data-testid="version-release-preview"]')?.textContent).toContain(
      "Instances in document 2",
    );

    allowPublish = false;
    dialog.querySelector<HTMLButtonElement>('[data-testid="version-confirm-release"]')!.click();
    await settleUi(5);
    expect(importedMaterials).toHaveLength(0);
    expect(dialog.querySelector('[data-testid="version-release-error"]')).not.toBeNull();

    // Switch to batch mode and select all family instances -> adopt button blocked until explicit relink confirmed
    dialog.querySelector<HTMLButtonElement>('[data-testid="version-scope-batch"]')!.click();
    await settleUi(5);
    dialog.querySelector<HTMLButtonElement>('[data-testid="version-select-all"]')!.click();
    await settleUi(5);

    const adoptBtn = dialog.querySelector<HTMLButtonElement>('[data-testid="version-adopt-btn"]')!;
    expect(adoptBtn.disabled).toBe(true);

    dialog
      .querySelector<HTMLElement>(`[data-testid="version-relink-confirm-${nodeA!.id}"]`)!
      .click();
    await settleUi(5);
    expect(adoptBtn.disabled).toBe(true);

    dialog
      .querySelector<HTMLElement>(`[data-testid="version-relink-confirm-${nodeB!.id}"]`)!
      .click();
    await settleUi(5);
    expect(adoptBtn.disabled).toBe(false);

    adoptBtn.click();
    await settleUi(15);

    expect(ui.store.nodes.map((n) => n.type)).toEqual(["@release/fan/2", "@release/fan/2"]);
    expect(ui.store.nodes[0]?.motion?.rotation?.pivotX).toBe(37);
    expect(ui.store.nodes[0]?.motion?.rotation?.target).toEqual({
      kind: "impeller",
      partId: "rotor-v2",
      version: "2",
    });

    // Single undo restores BOTH instances atomically
    ui.store.undo();
    await nextTick();
    expect(ui.store.exportDocument()).toEqual(docBeforeUpgrade);

    // Layers tab in MaterialPanel also exposes the selected node's asset trigger
    dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await settleUi(10);
    ui.container.querySelector<HTMLButtonElement>('[data-testid="left-panel-tab-layers"]')!.click();
    await settleUi(10);
    expect(
      ui.container.querySelector('[data-testid="material-panel-assets-trigger"]'),
    ).not.toBeNull();
  });
});
