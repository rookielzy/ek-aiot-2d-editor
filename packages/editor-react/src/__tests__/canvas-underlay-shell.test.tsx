import { mockMotionEvents } from "../../../editor-core/src/__tests__/mockMotionEvents";
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@ek-aiot/2d-editor-core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@ek-aiot/2d-editor-core")>();
  return {
    ...actual,
    createStage: vi.fn(),
  };
});

import {
  EditorMode,
  EditorSchemaVersion,
  UNDERLAY_DATA_URL_WARNING_BYTES,
  UnderlayRendererError,
  UnderlayRendererErrorCode,
  createDefaultCanvasConfig,
  createEmptyDataSources,
  createStage,
  type CreateStageOptions,
  type EditorDocument,
  type ResolveUnderlaySrc,
  type StageHandle,
  type UnderlayDocument,
  type UnderlayRenderer,
  type UploadUnderlay,
} from "@ek-aiot/2d-editor-core";

import { ReactEditorShell } from "../ReactEditorShell";
import { createEditorController } from "../controller/editorController";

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
    dataSources: createEmptyDataSources(),
  };
}

function setNativeValue(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
}

async function selectFileOnInput(container: HTMLElement, file: File): Promise<void> {
  const input = container.querySelector<HTMLInputElement>('[data-testid="underlay-file-input"]');
  if (!input) throw new Error("Missing underlay file input");
  await act(async () => {
    Object.defineProperty(input, "files", {
      value: [file],
      configurable: true,
    });
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

const roots: Array<{ root: Root; container: HTMLDivElement }> = [];

beforeEach(() => {
  vi.mocked(createStage).mockReset();
});

afterEach(async () => {
  while (roots.length > 0) {
    const entry = roots.pop();
    if (entry) {
      await act(async () => entry.root.unmount());
      entry.container.remove();
    }
  }
});

async function renderShell(ui: ReactNode) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push({ root, container });
  await act(async () => {
    root.render(ui);
  });
  return {
    container,
    rerender: async (nextUi: ReactNode) => {
      await act(async () => {
        root.render(nextUi);
      });
    },
    unmount: async () => {
      const idx = roots.findIndex((item) => item.root === root);
      if (idx >= 0) roots.splice(idx, 1);
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

describe("ReactEditorShell canvas underlay management", () => {
  it("hides the underlay section when no underlayRenderer is provided", async () => {
    const stage = createStageHandle();
    let capturedOptions: CreateStageOptions | undefined;
    vi.mocked(createStage).mockImplementation((_container, options) => {
      capturedOptions = options;
      return stage;
    });

    const { container } = await renderShell(<ReactEditorShell />);
    expect(container.querySelector('[data-testid="canvas-underlay-section"]')).toBeNull();
    expect(capturedOptions?.underlayRenderer).toBeUndefined();
    expect(capturedOptions?.resolveUnderlaySrc).toBeUndefined();
  });

  it("passes renderer and resolveUnderlaySrc to createStage, imports multi-page PDF, supports cancel, and auto-fits after sync", async () => {
    const callOrder: string[] = [];
    const stage = createStageHandle();
    let capturedOptions: CreateStageOptions | undefined;
    vi.mocked(createStage).mockImplementation((_container, options) => {
      capturedOptions = options;
      return stage;
    });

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
    const controller = createEditorController();

    const { container } = await renderShell(
      <ReactEditorShell
        controller={controller}
        underlayRenderer={renderer}
        uploadUnderlay={uploadUnderlay}
        resolveUnderlaySrc={resolveUnderlaySrc}
      />,
    );

    vi.mocked(stage.setCanvasConfig).mockImplementation(() => {
      callOrder.push("setCanvasConfig");
    });
    vi.mocked(stage.fitToWorld).mockImplementation(() => {
      callOrder.push("fitToWorld");
    });

    expect(capturedOptions?.underlayRenderer).toBe(renderer);
    expect(await capturedOptions?.resolveUnderlaySrc?.("res://floor-2")).toBe(
      "https://cdn.local/res://floor-2",
    );
    expect(container.querySelector('[data-testid="canvas-underlay-section"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="underlay-import-button"]')).not.toBeNull();

    // Multi-page PDF opens page picker defaulting to page 1; cancel leaves doc untouched.
    const revBefore = controller.getSnapshot().documentRevision;
    await selectFileOnInput(container, createFakeFile("building.pdf"));
    await vi.waitFor(() => {
      expect(container.querySelector('[data-testid="underlay-page-dialog"]')).not.toBeNull();
    });
    const pageInput = container.querySelector<HTMLInputElement>(
      '[data-testid="underlay-page-input"]',
    )!;
    expect(pageInput.value).toBe("1");

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid="underlay-page-cancel"]')?.click();
    });
    expect(container.querySelector('[data-testid="underlay-page-dialog"]')).toBeNull();
    expect(controller.getSnapshot().documentRevision).toBe(revBefore);
    expect(controller.exportDocument().canvas.underlay).toBeUndefined();
    expect(uploadUnderlay).not.toHaveBeenCalled();
    expect(disposeSpy).toHaveBeenCalledTimes(1);

    // Choose page 2 and confirm -> calls uploadUnderlay, sets canvas fixed size, and fits after sync.
    callOrder.length = 0;
    await selectFileOnInput(container, createFakeFile("building.pdf"));
    await vi.waitFor(() => {
      expect(container.querySelector('[data-testid="underlay-page-dialog"]')).not.toBeNull();
    });
    const nextPageInput = container.querySelector<HTMLInputElement>(
      '[data-testid="underlay-page-input"]',
    )!;
    await act(async () => {
      setNativeValue(nextPageInput, "2");
      nextPageInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid="underlay-page-confirm"]')?.click();
    });

    await vi.waitFor(() => {
      expect(controller.exportDocument().canvas.underlay?.src).toBe("res://floor-2");
    });
    await vi.waitFor(() => {
      expect(callOrder).toContain("fitToWorld");
    });

    expect(uploadUnderlay).toHaveBeenCalledTimes(1);
    const canvas = controller.exportDocument().canvas;
    expect(canvas.sizeMode).toBe("fixed");
    expect(canvas.fixedSize).toEqual({ width: 200, height: 400 });
    expect(canvas.underlay).toMatchObject({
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
    vi.mocked(createStage).mockReturnValue(createStageHandle());
    const renderer: UnderlayRenderer = {
      open: vi.fn(async () =>
        createFakeDoc({ pageCount: 1, pageSizes: { 1: { width: 300, height: 150 } } }),
      ),
    };
    const controller = createEditorController();

    const { container } = await renderShell(
      <ReactEditorShell controller={controller} underlayRenderer={renderer} />,
    );

    await selectFileOnInput(
      container,
      createFakeFile("big-cad.pdf", "%PDF-1.4\nhello", UNDERLAY_DATA_URL_WARNING_BYTES + 1),
    );
    await vi.waitFor(() => {
      expect(controller.exportDocument().canvas.underlay?.fileName).toBe("big-cad.pdf");
    });

    expect(
      controller.exportDocument().canvas.underlay?.src.startsWith("data:application/pdf;base64,"),
    ).toBe(true);
    const notices = [...container.querySelectorAll('[data-testid="underlay-notice"]')].map(
      (el) => el.textContent ?? "",
    );
    expect(notices.some((text) => text.includes("10 MB"))).toBe(true);
  });

  it("shows explicit errors without side effects for password, corrupted, non-PDF, and upload failures", async () => {
    vi.mocked(createStage).mockReturnValue(createStageHandle());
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
    const controller = createEditorController();
    const revBefore = controller.getSnapshot().documentRevision;

    const { container } = await renderShell(
      <ReactEditorShell
        controller={controller}
        underlayRenderer={renderer}
        uploadUnderlay={uploadUnderlay}
      />,
    );

    await selectFileOnInput(container, createFakeFile("locked.pdf"));
    await vi.waitFor(() => {
      expect(container.querySelector('[data-testid="underlay-error"]')?.textContent).toContain(
        "密码",
      );
    });

    openError = new UnderlayRendererError(UnderlayRendererErrorCode.CORRUPTED);
    await selectFileOnInput(container, createFakeFile("bad.pdf"));
    await vi.waitFor(() => {
      expect(container.querySelector('[data-testid="underlay-error"]')?.textContent).toContain(
        "损坏",
      );
    });

    openError = new UnderlayRendererError(UnderlayRendererErrorCode.NOT_PDF);
    await selectFileOnInput(container, createFakeFile("readme.txt"));
    await vi.waitFor(() => {
      expect(container.querySelector('[data-testid="underlay-error"]')?.textContent).toContain(
        "不是有效的 PDF",
      );
    });

    openError = null;
    await selectFileOnInput(container, createFakeFile("ok.pdf"));
    await vi.waitFor(() => {
      const errorText = container.querySelector('[data-testid="underlay-error"]')?.textContent;
      expect(errorText).toContain("上传失败");
      expect(errorText).toContain("storage offline");
    });

    expect(controller.getSnapshot().documentRevision).toBe(revBefore);
    expect(controller.getSnapshot().capabilities.canUndo).toBe(false);
    expect(controller.exportDocument().canvas.underlay).toBeUndefined();
  });

  it("supports replace with out-of-bounds warning, remove keeping canvas size, opacity draft slider without per-frame history, visible toggle, undo/redo, and read-only guard", async () => {
    const stage = createStageHandle();
    vi.mocked(createStage).mockReturnValue(stage);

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
    const controller = createEditorController({
      initialDocument: createDocWithNode(500, 300),
    });

    const { container, rerender } = await renderShell(
      <ReactEditorShell
        controller={controller}
        mode={EditorMode.EDIT}
        underlayRenderer={renderer}
        uploadUnderlay={uploadUnderlay}
      />,
    );

    // Import first underlay (800 x 600 -> node in bounds).
    await selectFileOnInput(container, createFakeFile("first.pdf"));
    await vi.waitFor(() => {
      expect(controller.exportDocument().canvas.underlay?.src).toBe("res://plan-1");
    });
    expect(container.querySelectorAll('[data-testid="underlay-notice"]')).toHaveLength(0);

    // Drag opacity slider: intermediate inputs preview on stage without incrementing documentRevision.
    const slider = container.querySelector<HTMLInputElement>(
      '[data-testid="underlay-opacity-slider"]',
    )!;
    const revBeforeDrag = controller.getSnapshot().documentRevision;
    vi.mocked(stage.setCanvasConfig).mockClear();

    await act(async () => {
      setNativeValue(slider, "0.6");
      slider.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      setNativeValue(slider, "0.35");
      slider.dispatchEvent(new Event("input", { bubbles: true }));
    });

    expect(controller.getSnapshot().documentRevision).toBe(revBeforeDrag);
    expect(controller.exportDocument().canvas.underlay?.opacity).toBe(1);
    const previewCalls = vi.mocked(stage.setCanvasConfig).mock.calls;
    expect(previewCalls[previewCalls.length - 1]?.[0].underlay?.opacity).toBeCloseTo(0.35);

    // Escape cancels opacity drag without modifying document or history.
    await act(async () => {
      slider.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
    });
    expect(controller.getSnapshot().documentRevision).toBe(revBeforeDrag);
    expect(controller.exportDocument().canvas.underlay?.opacity).toBe(1);

    // Drag again and commit on change -> writes exactly one revision / history entry.
    await act(async () => {
      setNativeValue(slider, "0.35");
      slider.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      slider.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(controller.getSnapshot().documentRevision).toBe(revBeforeDrag + 1);
    expect(controller.exportDocument().canvas.underlay?.opacity).toBeCloseTo(0.35);

    // Undo restores opacity to 1; redo restores 0.35.
    await act(async () => {
      controller.actions.undo();
    });
    expect(controller.exportDocument().canvas.underlay?.opacity).toBe(1);
    await act(async () => {
      controller.actions.redo();
    });
    expect(controller.exportDocument().canvas.underlay?.opacity).toBeCloseTo(0.35);

    // Toggle visible checkbox and undo.
    const visibleCheckbox = container.querySelector<HTMLInputElement>(
      '[data-testid="underlay-visible-toggle"]',
    )!;
    await act(async () => {
      visibleCheckbox.click();
    });
    expect(controller.exportDocument().canvas.underlay?.visible).toBe(false);
    await act(async () => {
      controller.actions.undo();
    });
    expect(controller.exportDocument().canvas.underlay?.visible).toBe(true);

    // Replace with smaller PDF (300 x 225 pt -> 400 x 300 world) -> out-of-bounds warning, node coords preserved.
    currentSize = { width: 300, height: 225 };
    await selectFileOnInput(container, createFakeFile("small.pdf"));
    await vi.waitFor(() => {
      expect(controller.exportDocument().canvas.underlay?.src).toBe("res://plan-2");
    });
    expect(controller.exportDocument().canvas.fixedSize).toEqual({ width: 400, height: 300 });
    expect(controller.exportDocument().nodes[0]?.visual.x).toBe(500);
    expect(controller.exportDocument().nodes[0]?.visual.y).toBe(300);
    const notices = [...container.querySelectorAll('[data-testid="underlay-notice"]')].map(
      (el) => el.textContent ?? "",
    );
    expect(notices.some((text) => text.includes("1") && text.includes("范围外"))).toBe(true);

    // Undo clears stale underlay notices; redo keeps notice cleared.
    await act(async () => {
      controller.actions.undo();
    });
    expect(container.querySelectorAll('[data-testid="underlay-notice"]')).toHaveLength(0);
    await act(async () => {
      controller.actions.redo();
    });
    expect(controller.exportDocument().canvas.underlay?.src).toBe("res://plan-2");
    expect(container.querySelectorAll('[data-testid="underlay-notice"]')).toHaveLength(0);

    // Preview mode disables underlay controls.
    await rerender(
      <ReactEditorShell
        controller={controller}
        mode={EditorMode.PREVIEW}
        underlayRenderer={renderer}
        uploadUnderlay={uploadUnderlay}
      />,
    );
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
    await rerender(
      <ReactEditorShell
        controller={controller}
        mode={EditorMode.EDIT}
        underlayRenderer={renderer}
        uploadUnderlay={uploadUnderlay}
      />,
    );
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-testid="underlay-remove-button"]')?.click();
    });
    expect(controller.exportDocument().canvas.underlay).toBeUndefined();
    expect(controller.exportDocument().canvas.fixedSize).toEqual({ width: 400, height: 300 });

    await act(async () => {
      controller.actions.undo();
    });
    expect(controller.exportDocument().canvas.underlay?.src).toBe("res://plan-2");
    await act(async () => {
      controller.actions.undo();
    });
    expect(controller.exportDocument().canvas.underlay?.src).toBe("res://plan-1");
    expect(controller.exportDocument().canvas.fixedSize).toEqual({ width: 800, height: 600 });
  });

  it("ignores stale in-flight imports on re-trigger, document switch, and unmount", async () => {
    vi.mocked(createStage).mockReturnValue(createStageHandle());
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
    const controller = createEditorController();

    const { container, unmount } = await renderShell(
      <ReactEditorShell
        controller={controller}
        underlayRenderer={renderer}
        uploadUnderlay={uploadUnderlay}
      />,
    );

    // Race 1: second import supersedes first.
    await selectFileOnInput(container, createFakeFile("first.pdf"));
    await vi.waitFor(() => expect(pendingUploads).toHaveLength(1));
    await selectFileOnInput(container, createFakeFile("second.pdf"));
    await vi.waitFor(() => expect(pendingUploads).toHaveLength(2));

    await act(async () => {
      pendingUploads[1]!({ src: "res://second" });
    });
    await vi.waitFor(() => {
      expect(controller.exportDocument().canvas.underlay?.src).toBe("res://second");
    });
    await act(async () => {
      pendingUploads[0]!({ src: "res://first" });
    });
    expect(controller.exportDocument().canvas.underlay?.src).toBe("res://second");

    // Race 2: switching document cancels in-flight replace.
    await selectFileOnInput(container, createFakeFile("third.pdf"));
    await vi.waitFor(() => expect(pendingUploads).toHaveLength(3));
    await act(async () => {
      controller.resetDocument(
        {
          schemaVersion: EditorSchemaVersion,
          canvas: createDefaultCanvasConfig(),
          topologicalConnections: [],
          nodes: [],
          dataSources: createEmptyDataSources(),
        },
        { lifecycleType: "replace", reason: "switch-doc" },
      );
    });
    await act(async () => {
      pendingUploads[2]!({ src: "res://third" });
    });
    expect(controller.exportDocument().canvas.underlay).toBeUndefined();

    // Race 3: unmounting cancels in-flight import.
    await selectFileOnInput(container, createFakeFile("fourth.pdf"));
    await vi.waitFor(() => expect(pendingUploads).toHaveLength(4));
    await unmount();
    await act(async () => {
      pendingUploads[3]!({ src: "res://fourth" });
    });
    expect(controller.exportDocument().canvas.underlay).toBeUndefined();
  });

  it("supports English underlay copy via messages override and forwards stage underlay messages", async () => {
    const stage = createStageHandle();
    let capturedOptions: CreateStageOptions | undefined;
    vi.mocked(createStage).mockImplementation((_container, options) => {
      capturedOptions = options;
      return stage;
    });
    const renderer: UnderlayRenderer = {
      open: vi.fn(async () => createFakeDoc({ pageCount: 1 })),
    };

    const { container } = await renderShell(
      <ReactEditorShell
        underlayRenderer={renderer}
        messages={{
          canvasSettings: {
            underlayImport: "Import PDF",
            underlayStageLoading: "Loading underlay...",
          },
          feedback: {
            exportPngUnderlayRenderFailed: "Failed to render underlay",
            exportPngUnknownDetail: "Unknown export error",
          },
        }}
      />,
    );

    expect(
      container.querySelector('[data-testid="canvas-underlay-section"]')?.textContent,
    ).toContain("Import PDF");
    expect(capturedOptions?.uiMessages?.underlay?.loading).toBe("Loading underlay...");
    expect(capturedOptions?.uiMessages?.exportPng?.underlayRenderFailed).toBe(
      "Failed to render underlay",
    );
    expect(capturedOptions?.uiMessages?.exportPng?.unknownDetail).toBe("Unknown export error");
  });

  it("restores focus to trigger on Escape cancel and resets page input when dialog reopens", async () => {
    vi.mocked(createStage).mockReturnValue(createStageHandle());
    const renderer: UnderlayRenderer = {
      open: vi.fn(async () => createFakeDoc({ pageCount: 3 })),
    };

    const { container } = await renderShell(<ReactEditorShell underlayRenderer={renderer} />);
    const importButton = container.querySelector<HTMLButtonElement>(
      '[data-testid="underlay-import-button"]',
    )!;
    importButton.focus();
    await selectFileOnInput(container, createFakeFile("multi.pdf"));

    await vi.waitFor(() => {
      expect(container.querySelector('[data-testid="underlay-page-dialog"]')).not.toBeNull();
    });
    const pageInput = container.querySelector<HTMLInputElement>(
      '[data-testid="underlay-page-input"]',
    )!;
    await act(async () => {
      setNativeValue(pageInput, "9");
      pageInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(
      container.querySelector('[data-testid="underlay-page-dialog"] [role="alert"]'),
    ).not.toBeNull();

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(container.querySelector('[data-testid="underlay-page-dialog"]')).toBeNull();
    expect(document.activeElement).toBe(importButton);

    // Reopening starts cleanly at page 1 with no stale validation alert.
    await selectFileOnInput(container, createFakeFile("multi.pdf"));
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
