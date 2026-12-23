import { describe, expect, it, vi } from "vitest";
import type Konva from "konva";

vi.mock("konva", () => ({
  default: {
    autoDrawEnabled: true,
  },
}));

import { createPngExporter } from "../exportPng";
import type { TextEditOverlayHandle } from "../textEditOverlay";

function createVisibleFlag(initial: boolean) {
  let current = initial;
  return {
    visible: (next?: boolean) => {
      if (typeof next === "boolean") current = next;
      return current;
    },
  };
}

function createWorldGroup() {
  let position = { x: 10, y: 20 };
  let scale = { x: 2, y: 2 };
  return {
    position: (next?: { x: number; y: number }) => {
      if (next) position = { ...next };
      return { ...position };
    },
    scale: (next?: { x: number; y: number }) => {
      if (next) scale = { ...next };
      return { ...scale };
    },
    scaleX: () => scale.x,
    scaleY: () => scale.y,
  };
}

describe("createPngExporter text terminal", () => {
  it("does not touch text or canvas on a destroyed Stage", async () => {
    const finish = vi.fn();
    const toCanvas = vi.fn();
    const exporter = createPngExporter({
      stage: { toCanvas } as unknown as Konva.Stage,
      background: {} as Konva.Rect,
      worldGroup: {} as Konva.Group,
      worldBoundsRect: {} as Konva.Rect,
      selectionRect: {} as Konva.Rect,
      verticalGuideLine: {} as Konva.Line,
      horizontalGuideLine: {} as Konva.Line,
      transformer: {} as Konva.Transformer,
      nodeIdToRender: new Map(),
      getStageSize: vi.fn(),
      setStageSize: vi.fn(),
      getWorldSize: vi.fn(),
      getSelectedNodeIds: vi.fn(),
      applySelection: vi.fn(),
      applyTransformerForSelection: vi.fn(),
      getUiMessages: () => ({
        textSingleFallback: "Single",
        textMultiFallback: "Multi",
        materialWarning: { title: "Missing", typePrefix: "type" },
        exportPng: {
          blobFailed: "blob failed",
          invalidCanvasSize: "invalid size",
          canvasTooLarge: "too large",
          corsRequired: "cors required",
          unknownDetail: "destroyed during export",
        },
      }),
      textEditOverlay: {
        isActive: () => true,
        finish,
      } as unknown as TextEditOverlayHandle,
      isStageDestroyed: () => true,
    });

    await expect(exporter.exportPng({ pixelRatio: 1 })).rejects.toThrow("destroyed during export");
    expect(finish).not.toHaveBeenCalled();
    expect(toCanvas).not.toHaveBeenCalled();
  });

  it("preserves draft text and restores Stage before the detached canvas Promise resolves", async () => {
    let settleBlob: ((blob: Blob | null) => void) | undefined;
    const canvas = document.createElement("canvas");
    canvas.toBlob = (callback) => {
      settleBlob = callback;
    };

    let stageSize = { width: 800, height: 600 };
    const worldGroup = createWorldGroup();
    const selectionRect = createVisibleFlag(true);
    const transformerVisible = createVisibleFlag(true);
    const pipeHandle = createVisibleFlag(true);
    const transientOverlay = createVisibleFlag(true);
    let pipeHandleVisibleDuringCapture: boolean | undefined;
    let transientOverlayVisibleDuringCapture: boolean | undefined;
    const text = createVisibleFlag(false);
    let textActive = true;
    const onNodeTextPatch = vi.fn();
    const finish = vi.fn(() => {
      textActive = false;
      onNodeTextPatch({ id: "text-1", text: "Committed before export" });
    });
    const applySelection = vi.fn();
    const applyTransformerForSelection = vi.fn(() => {
      transformerVisible.visible(true);
    });
    const batchDraw = vi.fn();

    const exporter = createPngExporter({
      stage: {
        toCanvas: vi.fn(() => {
          expect(text.visible()).toBe(true);
          pipeHandleVisibleDuringCapture = pipeHandle.visible();
          transientOverlayVisibleDuringCapture = transientOverlay.visible();
          return canvas;
        }),
        batchDraw,
      } as unknown as Konva.Stage,
      background: { size: vi.fn() } as unknown as Konva.Rect,
      worldGroup: worldGroup as unknown as Konva.Group,
      worldBoundsRect: createVisibleFlag(true) as unknown as Konva.Rect,
      selectionRect: selectionRect as unknown as Konva.Rect,
      verticalGuideLine: createVisibleFlag(false) as unknown as Konva.Line,
      horizontalGuideLine: createVisibleFlag(false) as unknown as Konva.Line,
      transformer: {
        nodes: vi.fn(),
        visible: transformerVisible.visible,
      } as unknown as Konva.Transformer,
      nodeIdToRender: new Map([
        [
          "text-1",
          {
            primaryShape: text as unknown as Konva.Text,
            group: { isVisible: () => true, findOne: () => undefined } as unknown as Konva.Group,
            selectionOutline: createVisibleFlag(true) as unknown as Konva.Rect,
            bindingTextRefs: [],
          },
        ],
      ]),
      getStageSize: () => ({ ...stageSize }),
      setStageSize: (size) => {
        stageSize = { ...size };
      },
      getWorldSize: () => ({ width: 1200, height: 900 }),
      getSelectedNodeIds: () => ["text-1"],
      applySelection,
      applyTransformerForSelection,
      getTransientHiddenNodes: () => [
        pipeHandle as unknown as Konva.Node,
        transientOverlay as unknown as Konva.Node,
      ],
      getUiMessages: () => ({
        textSingleFallback: "Single",
        textMultiFallback: "Multi",
        materialWarning: { title: "Missing", typePrefix: "type" },
        exportPng: {
          blobFailed: "blob failed",
          invalidCanvasSize: "invalid size",
          canvasTooLarge: "too large",
          corsRequired: "cors required",
          unknownDetail: "unknown",
        },
      }),
      textEditOverlay: {
        isActive: () => textActive,
        getActiveNodeId: () => "text-1",
        finish,
      } as unknown as TextEditOverlayHandle,
      isStageDestroyed: () => false,
    });

    const exported = exporter.exportPng({ pixelRatio: 2 });

    expect(finish).not.toHaveBeenCalled();
    expect(text.visible()).toBe(false);
    expect(onNodeTextPatch).not.toHaveBeenCalled();
    expect(stageSize).toEqual({ width: 800, height: 600 });
    expect(worldGroup.position()).toEqual({ x: 10, y: 20 });
    expect(worldGroup.scale()).toEqual({ x: 2, y: 2 });
    expect(selectionRect.visible()).toBe(true);
    expect(transformerVisible.visible()).toBe(true);
    expect(pipeHandleVisibleDuringCapture).toBe(false);
    expect(transientOverlayVisibleDuringCapture).toBe(false);
    expect(pipeHandle.visible()).toBe(true);
    expect(transientOverlay.visible()).toBe(true);
    expect(applySelection).toHaveBeenCalledWith(["text-1"]);
    expect(applyTransformerForSelection).toHaveBeenCalledTimes(1);
    expect(batchDraw).toHaveBeenCalledTimes(1);

    settleBlob?.(new Blob(["png"], { type: "image/png" }));
    await expect(exported).resolves.toBeInstanceOf(Blob);

    expect(onNodeTextPatch).not.toHaveBeenCalled();
    expect(batchDraw).toHaveBeenCalledTimes(1);
  });

  it("does not touch Stage or replay text when detached canvas encoding rejects", async () => {
    let settleBlob: ((blob: Blob | null) => void) | undefined;
    const canvas = document.createElement("canvas");
    canvas.toBlob = (callback) => {
      settleBlob = callback;
    };

    const finish = vi.fn();
    const batchDraw = vi.fn();
    const worldGroup = createWorldGroup();
    let stageSize = { width: 800, height: 600 };
    const exporter = createPngExporter({
      stage: { toCanvas: () => canvas, batchDraw } as unknown as Konva.Stage,
      background: { size: vi.fn() } as unknown as Konva.Rect,
      worldGroup: worldGroup as unknown as Konva.Group,
      worldBoundsRect: createVisibleFlag(true) as unknown as Konva.Rect,
      selectionRect: createVisibleFlag(true) as unknown as Konva.Rect,
      verticalGuideLine: createVisibleFlag(false) as unknown as Konva.Line,
      horizontalGuideLine: createVisibleFlag(false) as unknown as Konva.Line,
      transformer: { nodes: vi.fn(), visible: vi.fn() } as unknown as Konva.Transformer,
      nodeIdToRender: new Map(),
      getStageSize: () => ({ ...stageSize }),
      setStageSize: (size) => {
        stageSize = { ...size };
      },
      getWorldSize: () => ({ width: 1200, height: 900 }),
      getSelectedNodeIds: () => [],
      applySelection: vi.fn(),
      applyTransformerForSelection: vi.fn(),
      getUiMessages: () => ({
        textSingleFallback: "Single",
        textMultiFallback: "Multi",
        materialWarning: { title: "Missing", typePrefix: "type" },
        exportPng: {
          blobFailed: "blob failed",
          invalidCanvasSize: "invalid size",
          canvasTooLarge: "too large",
          corsRequired: "cors required",
          unknownDetail: "unknown",
        },
      }),
      textEditOverlay: {
        isActive: () => true,
        getActiveNodeId: () => "text-1",
        finish,
      } as unknown as TextEditOverlayHandle,
      isStageDestroyed: () => false,
    });

    const exported = exporter.exportPng({ pixelRatio: 1 });
    const drawCountAfterSnapshot = batchDraw.mock.calls.length;
    settleBlob?.(null);

    await expect(exported).rejects.toThrow("blob failed");
    expect(batchDraw).toHaveBeenCalledTimes(drawCountAfterSnapshot);
    expect(finish).not.toHaveBeenCalled();
  });
});
