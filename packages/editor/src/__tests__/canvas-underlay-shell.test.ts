import { mockMotionEvents } from "../../../editor-core/src/__tests__/mockMotionEvents";
import { createUuid } from "@ek-aiot/uuid";
import { createApp, h, nextTick, reactive } from "vue";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  EditorMode,
  EditorSchemaVersion,
  UNDERLAY_DATA_URL_WARNING_BYTES,
  UnderlayRendererError,
  UnderlayRendererErrorCode,
  createDefaultCanvasConfig,
  type CreateStageOptions,
  type EditorDocument,
  type ResolveUnderlaySrc,
  type StageHandle,
  type UnderlayDocument,
  type UnderlayRenderer,
  type UploadUnderlay,
} from "@ek-aiot/2d-editor-core";

import EditorShell from "../app/EditorShell.vue";
import { createEditorStore } from "../stores/editor.store";
import { EditorLocale, type EditorLocale as EditorLocaleValue } from "../types/ui";

const createStageMock = vi.hoisted(() => vi.fn());

vi.mock("../canvas/createStage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../canvas/createStage")>()),
  createStage: createStageMock,
}));

function createStageHandle(): StageHandle {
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

function createFakeFile(name: string, content = "%PDF-1.4\n", sizeOverride?: number): File {
  const file = new File([content], name, { type: "application/pdf" });
  if (sizeOverride !== undefined) {
    Object.defineProperty(file, "size", { value: sizeOverride, configurable: true });
  }
  return file;
}

function createFakeDoc(options: {
  pageCount?: number;
  pageSizes?: Record<number, { width: number; height: number }>;
  onDispose?: () => void;
}): UnderlayDocument {
  return {
    pageCount: options.pageCount ?? 1,
    getPageSize: vi.fn(async (page: number) => {
      return options.pageSizes?.[page] ?? { width: 600, height: 300 };
    }),
    renderPage: vi.fn(async () => undefined),
    dispose: vi.fn(() => {
      options.onDispose?.();
    }),
  };
}

function createDocWithNode(x: number, y: number): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: createDefaultCanvasConfig(),
    topologicalConnections: [],
    dataSources: { connections: {}, bindings: {} },
    nodes: [
      {
        id: "node-out",
        type: "rect",
        name: "Far Device",
        visual: {
          x,
          y,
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
      },
    ],
  };
}

function selectFileOnInput(container: HTMLElement, file: File): void {
  const input = container.querySelector<HTMLInputElement>('[data-testid="underlay-file-input"]');
  if (!input) throw new Error("Missing underlay file input");
  Object.defineProperty(input, "files", {
    value: [file],
    configurable: true,
  });
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function setRangeValue(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
}

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    cleanups.pop()?.();
  }
  createStageMock.mockReset();
});

async function mountShell(options?: {
  underlayRenderer?: UnderlayRenderer | null;
  uploadUnderlay?: UploadUnderlay | null;
  resolveUnderlaySrc?: ResolveUnderlaySrc | null;
  mode?: (typeof EditorMode)[keyof typeof EditorMode];
  locale?: EditorLocaleValue;
  initialDoc?: EditorDocument;
}) {
  const pinia = createPinia();
  setActivePinia(pinia);
  const storeId = `underlay-vue-${createUuid()}`;
  const store = createEditorStore(storeId)(pinia);
  if (options?.initialDoc) {
    store.resetDocument(options.initialDoc, "test-init", "replace");
  }

  const stage = createStageHandle();
  let capturedStageOptions: CreateStageOptions | undefined;
  createStageMock.mockImplementation((_container: HTMLElement, stageOpts?: CreateStageOptions) => {
    capturedStageOptions = stageOpts;
    return stage;
  });

  const propsState = reactive({
    storeId,
    mode: options?.mode ?? EditorMode.EDIT,
    locale: options?.locale ?? EditorLocale.ZH_CN,
    underlayRenderer: options?.underlayRenderer ?? null,
    uploadUnderlay: options?.uploadUnderlay ?? null,
    resolveUnderlaySrc: options?.resolveUnderlaySrc ?? null,
  });

  const container = document.createElement("div");
  document.body.appendChild(container);
  const app = createApp({
    render: () => h(EditorShell, propsState),
  });
  app.use(pinia);
  app.mount(container);
  await nextTick();

  const unmount = () => {
    app.unmount();
    container.remove();
  };
  cleanups.push(unmount);

  return {
    container,
    store,
    stage,
    propsState,
    getStageOptions: () => capturedStageOptions,
    unmount,
  };
}

describe("Vue EditorShell canvas underlay management", () => {
  it("hides the underlay section when no underlayRenderer is provided", async () => {
    const { container, getStageOptions } = await mountShell();
    expect(container.querySelector('[data-testid="canvas-underlay-section"]')).toBeNull();
    expect(getStageOptions()?.underlayRenderer).toBeUndefined();
    expect(getStageOptions()?.resolveUnderlaySrc).toBeUndefined();
  });

  it("passes renderer and resolveUnderlaySrc to createStage, imports multi-page PDF, supports cancel, and auto-fits after sync", async () => {
    const callOrder: string[] = [];
    const disposeSpy = vi.fn();
    const renderer: UnderlayRenderer = {
      open: vi.fn(async () =>
        createFakeDoc({
          pageCount: 3,
          pageSizes: {
            1: { width: 300, height: 200 },
            2: { width: 150, height: 300 },
          },
          onDispose: disposeSpy,
        }),
      ),
    };
    const uploadUnderlay: UploadUnderlay = vi.fn(async () => ({ src: "res://floor-2" }));
    const resolveUnderlaySrc: ResolveUnderlaySrc = vi.fn(async (src) => `https://cdn.local/${src}`);

    const { container, store, stage, getStageOptions } = await mountShell({
      underlayRenderer: renderer,
      uploadUnderlay,
      resolveUnderlaySrc,
    });

    vi.mocked(stage.setCanvasConfig).mockImplementation(() => {
      callOrder.push("setCanvasConfig");
    });
    vi.mocked(stage.fitToWorld).mockImplementation(() => {
      callOrder.push("fitToWorld");
    });

    expect(getStageOptions()?.underlayRenderer).toBe(renderer);
    expect(await getStageOptions()?.resolveUnderlaySrc?.("res://floor-2")).toBe(
      "https://cdn.local/res://floor-2",
    );
    expect(container.querySelector('[data-testid="canvas-underlay-section"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="underlay-import-button"]')).not.toBeNull();

    // Multi-page PDF opens page picker defaulting to page 1; cancelling leaves doc untouched.
    const revBefore = store.documentRevision;
    selectFileOnInput(container, createFakeFile("building.pdf"));
    await vi.waitFor(() => {
      expect(container.querySelector('[data-testid="underlay-page-dialog"]')).not.toBeNull();
    });
    const pageInput = container.querySelector<HTMLInputElement>(
      '[data-testid="underlay-page-input"]',
    )!;
    expect(pageInput.value).toBe("1");

    container.querySelector<HTMLButtonElement>('[data-testid="underlay-page-cancel"]')?.click();
    await nextTick();
    expect(container.querySelector('[data-testid="underlay-page-dialog"]')).toBeNull();
    expect(store.documentRevision).toBe(revBefore);
    expect(store.canvas.underlay).toBeUndefined();
    expect(uploadUnderlay).not.toHaveBeenCalled();
    expect(disposeSpy).toHaveBeenCalledTimes(1);

    // Choose page 2 and confirm -> calls uploadUnderlay, sets canvas fixed size, and fits after setCanvasConfig.
    callOrder.length = 0;
    selectFileOnInput(container, createFakeFile("building.pdf"));
    await vi.waitFor(() => {
      expect(container.querySelector('[data-testid="underlay-page-dialog"]')).not.toBeNull();
    });
    const nextPageInput = container.querySelector<HTMLInputElement>(
      '[data-testid="underlay-page-input"]',
    )!;
    nextPageInput.value = "2";
    nextPageInput.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();
    container.querySelector<HTMLButtonElement>('[data-testid="underlay-page-confirm"]')?.click();

    await vi.waitFor(() => {
      expect(store.canvas.underlay?.src).toBe("res://floor-2");
    });
    await nextTick();

    expect(uploadUnderlay).toHaveBeenCalledTimes(1);
    expect(store.canvas.sizeMode).toBe("fixed");
    expect(store.canvas.fixedSize).toEqual({ width: 200, height: 400 });
    expect(store.canvas.underlay).toMatchObject({
      src: "res://floor-2",
      page: 2,
      pageSize: { width: 150, height: 300 },
      width: 200,
      height: 400,
      fileName: "building.pdf",
      opacity: 1,
      visible: true,
    });
    expect(callOrder.indexOf("setCanvasConfig")).toBeGreaterThanOrEqual(0);
    expect(callOrder.indexOf("fitToWorld")).toBeGreaterThan(callOrder.indexOf("setCanvasConfig"));
    expect(container.textContent).toContain("building.pdf");
    expect(container.textContent).toContain("第 2 页");
  });

  it("falls back to dataURL and shows non-blocking 10 MB warning when uploadUnderlay is omitted", async () => {
    const renderer: UnderlayRenderer = {
      open: vi.fn(async () =>
        createFakeDoc({ pageCount: 1, pageSizes: { 1: { width: 300, height: 150 } } }),
      ),
    };
    const { container, store } = await mountShell({ underlayRenderer: renderer });

    selectFileOnInput(
      container,
      createFakeFile("big-cad.pdf", "%PDF-1.4\nhello", UNDERLAY_DATA_URL_WARNING_BYTES + 1),
    );
    await vi.waitFor(() => {
      expect(store.canvas.underlay?.fileName).toBe("big-cad.pdf");
    });
    await nextTick();

    expect(store.canvas.underlay?.src.startsWith("data:application/pdf;base64,")).toBe(true);
    const notices = [...container.querySelectorAll('[data-testid="underlay-notice"]')].map(
      (el) => el.textContent ?? "",
    );
    expect(notices.some((text) => text.includes("10 MB"))).toBe(true);
  });

  it("shows explicit errors without side effects for password, corrupted, non-PDF, and upload failures", async () => {
    let openError: Error | null = new UnderlayRendererError(
      UnderlayRendererErrorCode.PASSWORD_REQUIRED,
    );
    const renderer: UnderlayRenderer = {
      open: vi.fn(async () => {
        if (openError) throw openError;
        return createFakeDoc({ pageCount: 1 });
      }),
    };
    const uploadUnderlay: UploadUnderlay = vi.fn(async () => {
      throw new Error("storage offline");
    });

    const { container, store } = await mountShell({
      underlayRenderer: renderer,
      uploadUnderlay,
    });
    const revBefore = store.documentRevision;

    selectFileOnInput(container, createFakeFile("locked.pdf"));
    await vi.waitFor(() => {
      expect(container.querySelector('[data-testid="underlay-error"]')?.textContent).toContain(
        "密码",
      );
    });

    openError = new UnderlayRendererError(UnderlayRendererErrorCode.CORRUPTED);
    selectFileOnInput(container, createFakeFile("bad.pdf"));
    await vi.waitFor(() => {
      expect(container.querySelector('[data-testid="underlay-error"]')?.textContent).toContain(
        "损坏",
      );
    });

    openError = new UnderlayRendererError(UnderlayRendererErrorCode.NOT_PDF);
    selectFileOnInput(container, createFakeFile("readme.txt"));
    await vi.waitFor(() => {
      expect(container.querySelector('[data-testid="underlay-error"]')?.textContent).toContain(
        "不是有效的 PDF",
      );
    });

    openError = null;
    selectFileOnInput(container, createFakeFile("ok.pdf"));
    await vi.waitFor(() => {
      const errorText = container.querySelector('[data-testid="underlay-error"]')?.textContent;
      expect(errorText).toContain("上传失败");
      expect(errorText).toContain("storage offline");
    });

    expect(store.documentRevision).toBe(revBefore);
    expect(store.canUndo).toBe(false);
    expect(store.canvas.underlay).toBeUndefined();
  });

  it("supports replace with out-of-bounds warning, remove keeping canvas size, opacity draft slider without per-frame history, visible toggle, undo/redo, and read-only guard", async () => {
    let currentSize = { width: 600, height: 450 };
    const renderer: UnderlayRenderer = {
      open: vi.fn(async () =>
        createFakeDoc({ pageCount: 1, pageSizes: { 1: { ...currentSize } } }),
      ),
    };
    let uploadIndex = 0;
    const uploadUnderlay: UploadUnderlay = vi.fn(async () => ({
      src: `res://plan-${++uploadIndex}`,
    }));

    const { container, store, stage, propsState } = await mountShell({
      underlayRenderer: renderer,
      uploadUnderlay,
      initialDoc: createDocWithNode(500, 300),
    });

    // Import first underlay (800 x 600 -> node at 500,300 is in bounds).
    selectFileOnInput(container, createFakeFile("first.pdf"));
    await vi.waitFor(() => expect(store.canvas.underlay?.src).toBe("res://plan-1"));
    await nextTick();
    expect(container.querySelectorAll('[data-testid="underlay-notice"]')).toHaveLength(0);

    // Drag opacity slider: intermediate inputs preview on stage without incrementing documentRevision.
    const slider = container.querySelector<HTMLInputElement>(
      '[data-testid="underlay-opacity-slider"]',
    )!;
    const revBeforeDrag = store.documentRevision;
    vi.mocked(stage.setCanvasConfig).mockClear();

    setRangeValue(slider, "0.6");
    slider.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();
    setRangeValue(slider, "0.35");
    slider.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();

    expect(store.documentRevision).toBe(revBeforeDrag);
    expect(store.canvas.underlay?.opacity).toBe(1);
    const previewCalls = vi.mocked(stage.setCanvasConfig).mock.calls;
    expect(previewCalls[previewCalls.length - 1]?.[0].underlay?.opacity).toBeCloseTo(0.35);

    // Escape cancels opacity drag without modifying document or history.
    slider.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    await nextTick();
    expect(store.documentRevision).toBe(revBeforeDrag);
    expect(store.canvas.underlay?.opacity).toBe(1);

    // Drag again and commit on change -> writes exactly one revision / history entry.
    setRangeValue(slider, "0.35");
    slider.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();
    slider.dispatchEvent(new Event("change", { bubbles: true }));
    await nextTick();
    expect(store.documentRevision).toBe(revBeforeDrag + 1);
    expect(store.canvas.underlay?.opacity).toBeCloseTo(0.35);

    // Undo restores opacity to 1; redo restores 0.35.
    store.undo();
    await nextTick();
    expect(store.canvas.underlay?.opacity).toBe(1);
    store.redo();
    await nextTick();
    expect(store.canvas.underlay?.opacity).toBeCloseTo(0.35);

    // Toggle visible checkbox and undo/redo.
    const visibleCheckbox = container.querySelector<HTMLInputElement>(
      '[data-testid="underlay-visible-toggle"]',
    )!;
    visibleCheckbox.checked = false;
    visibleCheckbox.dispatchEvent(new Event("change", { bubbles: true }));
    await nextTick();
    expect(store.canvas.underlay?.visible).toBe(false);
    store.undo();
    await nextTick();
    expect(store.canvas.underlay?.visible).toBe(true);

    // Replace with smaller PDF (300 x 225 pt -> 400 x 300 world) -> out-of-bounds warning, node coords preserved.
    currentSize = { width: 300, height: 225 };
    selectFileOnInput(container, createFakeFile("small.pdf"));
    await vi.waitFor(() => expect(store.canvas.underlay?.src).toBe("res://plan-2"));
    await nextTick();
    expect(store.canvas.fixedSize).toEqual({ width: 400, height: 300 });
    expect(store.nodes[0]?.visual.x).toBe(500);
    expect(store.nodes[0]?.visual.y).toBe(300);
    const notices = [...container.querySelectorAll('[data-testid="underlay-notice"]')].map(
      (el) => el.textContent ?? "",
    );
    expect(notices.some((text) => text.includes("1") && text.includes("范围外"))).toBe(true);
    expect(container.querySelector('[data-testid="underlay-remove-button"]')?.className).toContain(
      "text-[var(--ek-danger)]",
    );

    // Undo clears stale underlay notices; redo keeps notice cleared.
    store.undo();
    await nextTick();
    expect(container.querySelectorAll('[data-testid="underlay-notice"]')).toHaveLength(0);
    store.redo();
    await nextTick();
    expect(store.canvas.underlay?.src).toBe("res://plan-2");
    expect(container.querySelectorAll('[data-testid="underlay-notice"]')).toHaveLength(0);

    // Preview mode disables underlay controls and prevents modification.
    propsState.mode = EditorMode.PREVIEW;
    await nextTick();
    expect(
      container.querySelector<HTMLButtonElement>('[data-testid="underlay-remove-button"]')
        ?.disabled,
    ).toBe(true);
    expect(
      container.querySelector<HTMLButtonElement>('[data-testid="underlay-replace-button"]')
        ?.disabled,
    ).toBe(true);
    expect(
      container.querySelector<HTMLInputElement>('[data-testid="underlay-opacity-slider"]')
        ?.disabled,
    ).toBe(true);
    expect(
      container.querySelector<HTMLInputElement>('[data-testid="underlay-visible-toggle"]')
        ?.disabled,
    ).toBe(true);

    // Back to edit mode: remove underlay keeps canvas size unchanged; undo restores underlay.
    propsState.mode = EditorMode.EDIT;
    await nextTick();
    container.querySelector<HTMLButtonElement>('[data-testid="underlay-remove-button"]')?.click();
    await nextTick();
    expect(store.canvas.underlay).toBeUndefined();
    expect(store.canvas.fixedSize).toEqual({ width: 400, height: 300 });

    store.undo();
    await nextTick();
    expect(store.canvas.underlay?.src).toBe("res://plan-2");
    store.undo();
    await nextTick();
    expect(store.canvas.underlay?.src).toBe("res://plan-1");
    expect(store.canvas.fixedSize).toEqual({ width: 800, height: 600 });
  });

  it("ignores stale in-flight imports on re-trigger, document switch, and unmount", async () => {
    const renderer: UnderlayRenderer = {
      open: vi.fn(async () => createFakeDoc({ pageCount: 1 })),
    };
    const pendingUploads: Array<(result: { src: string }) => void> = [];
    const uploadUnderlay: UploadUnderlay = vi.fn(
      () =>
        new Promise<{ src: string }>((resolve) => {
          pendingUploads.push(resolve);
        }),
    );

    const { container, store, unmount } = await mountShell({
      underlayRenderer: renderer,
      uploadUnderlay,
    });

    // Race 1: second import supersedes first.
    selectFileOnInput(container, createFakeFile("first.pdf"));
    await vi.waitFor(() => expect(pendingUploads).toHaveLength(1));
    selectFileOnInput(container, createFakeFile("second.pdf"));
    await vi.waitFor(() => expect(pendingUploads).toHaveLength(2));

    pendingUploads[1]!({ src: "res://second" });
    await vi.waitFor(() => expect(store.canvas.underlay?.src).toBe("res://second"));
    pendingUploads[0]!({ src: "res://first" });
    await nextTick();
    expect(store.canvas.underlay?.src).toBe("res://second");

    // Race 2: switching document cancels in-flight replace.
    selectFileOnInput(container, createFakeFile("third.pdf"));
    await vi.waitFor(() => expect(pendingUploads).toHaveLength(3));
    store.resetDocument(
      {
        schemaVersion: EditorSchemaVersion,
        canvas: createDefaultCanvasConfig(),
        topologicalConnections: [],
        dataSources: { connections: {}, bindings: {} },
        nodes: [],
      },
      "switch-doc",
      "replace",
    );
    await nextTick();
    pendingUploads[2]!({ src: "res://third" });
    await nextTick();
    expect(store.canvas.underlay).toBeUndefined();

    // Race 3: unmounting component cancels in-flight import.
    selectFileOnInput(container, createFakeFile("fourth.pdf"));
    await vi.waitFor(() => expect(pendingUploads).toHaveLength(4));
    unmount();
    pendingUploads[3]!({ src: "res://fourth" });
    await nextTick();
    expect(store.canvas.underlay).toBeUndefined();
  });

  it("renders English underlay labels when locale is en-US", async () => {
    const renderer: UnderlayRenderer = {
      open: vi.fn(async () => createFakeDoc({ pageCount: 1 })),
    };
    const { container, getStageOptions } = await mountShell({
      underlayRenderer: renderer,
      locale: EditorLocale.EN_US,
    });

    expect(
      container.querySelector('[data-testid="canvas-underlay-section"]')?.textContent,
    ).toContain("Import PDF");
    expect(getStageOptions()?.uiMessages?.underlay?.loading).toBe("Loading underlay...");
    expect(getStageOptions()?.uiMessages?.exportPng?.underlayRenderFailed).toBe(
      "Failed to render underlay",
    );
  });

  it("restores focus to trigger on Escape cancel and resets page input when dialog reopens", async () => {
    const renderer: UnderlayRenderer = {
      open: vi.fn(async () => createFakeDoc({ pageCount: 3 })),
    };
    const { container } = await mountShell({ underlayRenderer: renderer });

    const importButton = container.querySelector<HTMLButtonElement>(
      '[data-testid="underlay-import-button"]',
    )!;
    importButton.focus();
    selectFileOnInput(container, createFakeFile("multi.pdf"));

    await vi.waitFor(() => {
      expect(container.querySelector('[data-testid="underlay-page-dialog"]')).not.toBeNull();
    });
    const pageInput = container.querySelector<HTMLInputElement>(
      '[data-testid="underlay-page-input"]',
    )!;
    pageInput.value = "9";
    pageInput.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await nextTick();
    expect(container.querySelector('[data-testid="underlay-page-dialog"]')).toBeNull();
    expect(document.activeElement).toBe(importButton);

    // Reopening starts cleanly at page 1 with no stale validation alert.
    selectFileOnInput(container, createFakeFile("multi.pdf"));
    await vi.waitFor(() => {
      expect(container.querySelector('[data-testid="underlay-page-dialog"]')).not.toBeNull();
    });
    expect(
      container.querySelector<HTMLInputElement>('[data-testid="underlay-page-input"]')?.value,
    ).toBe("1");
    expect(
      container.querySelector('[data-testid="underlay-page-dialog"] [role="alert"]'),
    ).toBeNull();
  });
});
