import type Konva from "konva";
import { describe, expect, it, vi } from "vitest";

import {
  EditorMode,
  EditorTool,
  type EditorTool as EditorToolValue,
} from "../../../types/interaction";
import type { PipePoint } from "../../../types/schema";
import type { InputHandle } from "../input";
import { createModeTool } from "../modeTool";
import { createPipeDraft, type PipeDraftHandle } from "../pipeDraft";
import type { PipeEditHandle } from "../pipeEdit";
import type { RuntimeDisplayHandle } from "../runtimeDisplay";
import type { SelectionHandle } from "../selection";

describe("pipe draft terminal protocol", () => {
  it("switches tool and clears every local preview before the auto-commit callback", () => {
    const points: PipePoint[] = [
      { x: 10, y: 20 },
      { x: 50, y: 60 },
    ];
    const modeToolRef: { current: ReturnType<typeof createModeTool> | null } = { current: null };
    const pipeDraft = {
      getPointsWorld: vi.fn(() => points.map((point) => ({ ...point }))),
      clear: vi.fn(() => {
        points.length = 0;
      }),
    } as unknown as PipeDraftHandle;
    const pipeEdit = {
      restoreDrag: vi.fn(),
      syncHandles: vi.fn(),
    } as unknown as PipeEditHandle;
    const input = {
      resetNodeDragGesture: vi.fn(),
      resetSelectionGesture: vi.fn(),
      updateCursor: vi.fn(),
    } as unknown as InputHandle;
    const selection = {
      detachTransformer: vi.fn(),
      applyTransformerForSelection: vi.fn(),
    } as unknown as SelectionHandle;
    const callback = vi.fn((payload: { pointsWorld: PipePoint[] }) => {
      const modeTool = modeToolRef.current;
      if (!modeTool) throw new Error("Mode tool was not initialized");
      expect(modeTool.getTool()).toBe(EditorTool.SELECT);
      expect(pipeDraft.clear).toHaveBeenCalledTimes(1);
      expect(pipeEdit.restoreDrag).toHaveBeenCalledTimes(1);
      expect(input.resetNodeDragGesture).toHaveBeenCalledTimes(1);
      expect(selection.applyTransformerForSelection).toHaveBeenCalledTimes(1);
      expect(input.updateCursor).toHaveBeenCalledTimes(1);
      expect(payload.pointsWorld).toEqual([
        { x: 10, y: 20 },
        { x: 50, y: 60 },
      ]);

      modeTool.setTool(EditorTool.SELECT);
      payload.pointsWorld[0] = { x: 999, y: 999 };
    });
    const modeTool = createModeTool({
      initialMode: EditorMode.EDIT,
      initialTool: EditorTool.DRAW_PIPE,
      onPipeDrawCommit: callback,
      isAlive: () => true,
      getLifecycleGeneration: () => 0,
    });
    modeToolRef.current = modeTool;
    modeTool.attach({
      selection,
      pipeDraft,
      getPipeEdit: () => pipeEdit,
      runtimeDisplay: {} as RuntimeDisplayHandle,
      worldLayerBatchDraw: vi.fn(),
      uiLayerBatchDraw: vi.fn(),
      getInput: () => input,
      restorePreviewsForContextChange: () => {
        pipeDraft.clear();
        pipeEdit.restoreDrag();
        input.resetNodeDragGesture();
        input.resetSelectionGesture();
      },
    });

    modeTool.setTool(EditorTool.SELECT);

    expect(callback).toHaveBeenCalledTimes(1);
    expect(modeTool.getTool()).toBe(EditorTool.SELECT);
    expect(points).toEqual([]);
  });

  it("keeps the switched tool and completed cleanup when the callback throws", () => {
    const pipeDraft = {
      getPointsWorld: vi.fn(() => [
        { x: 0, y: 0 },
        { x: 20, y: 20 },
      ]),
      clear: vi.fn(),
    } as unknown as PipeDraftHandle;
    const pipeEdit = {
      restoreDrag: vi.fn(),
      syncHandles: vi.fn(),
    } as unknown as PipeEditHandle;
    const input = {
      resetNodeDragGesture: vi.fn(),
      resetSelectionGesture: vi.fn(),
      updateCursor: vi.fn(),
    } as unknown as InputHandle;
    const selection = {
      applyTransformerForSelection: vi.fn(),
    } as unknown as SelectionHandle;
    const modeTool = createModeTool({
      initialMode: EditorMode.EDIT,
      initialTool: EditorTool.DRAW_PIPE,
      onPipeDrawCommit: () => {
        throw new Error("consumer failed");
      },
      isAlive: () => true,
      getLifecycleGeneration: () => 0,
    });
    modeTool.attach({
      selection,
      pipeDraft,
      getPipeEdit: () => pipeEdit,
      runtimeDisplay: {} as RuntimeDisplayHandle,
      worldLayerBatchDraw: vi.fn(),
      uiLayerBatchDraw: vi.fn(),
      getInput: () => input,
      restorePreviewsForContextChange: () => {
        pipeDraft.clear();
        pipeEdit.restoreDrag();
        input.resetNodeDragGesture();
        input.resetSelectionGesture();
      },
    });

    expect(() => modeTool.setTool(EditorTool.SELECT)).toThrow("consumer failed");
    expect(modeTool.getTool()).toBe(EditorTool.SELECT);
    expect(pipeDraft.clear).toHaveBeenCalledTimes(1);
    expect(pipeEdit.restoreDrag).toHaveBeenCalledTimes(1);
    expect(input.updateCursor).toHaveBeenCalledTimes(1);
  });

  it("finishes with detached finite points after requesting SELECT and calls back last", () => {
    let tool: EditorToolValue = EditorTool.DRAW_PIPE;
    const order: string[] = [];
    const committed: PipePoint[][] = [];
    let linePoints: number[] = [];
    let lineVisible = false;
    const draftLine = {
      points: vi.fn((next?: number[]) => {
        if (next) linePoints = [...next];
        return linePoints;
      }),
      visible: vi.fn((next?: boolean) => {
        if (typeof next === "boolean") lineVisible = next;
        return lineVisible;
      }),
    } as unknown as Konva.Line;
    const draft = createPipeDraft({
      pipeDraftLine: draftLine,
      snapGuides: { hide: vi.fn(), render: vi.fn(), sync: vi.fn() },
      pipeSnap: {
        resolvePointSnap: ({ point }) => ({
          point: { ...point },
          snap: { dx: 0, dy: 0, matchX: null, matchY: null },
        }),
        toAxisSnap: ({ snap }) => snap,
      },
      getMode: () => EditorMode.EDIT,
      getTool: () => tool,
      getSnappingEnabled: () => false,
      buildPipeAnchorReferenceRects: () => [],
      requestWorldDraw: vi.fn(),
      requestToolChange: (nextTool) => {
        order.push("tool");
        tool = nextTool;
        return true;
      },
      onCommit: (pointsWorld) => {
        order.push("commit");
        committed.push(pointsWorld);
      },
    });
    draft.onPointerDownWorld({ point: { x: 10, y: 20 }, shiftKey: true });
    draft.onPointerDownWorld({ point: { x: 50, y: 60 }, shiftKey: true });
    expect(draft.hasPoints()).toBe(true);

    draft.finish();

    expect(order).toEqual(["tool", "commit"]);
    expect(committed).toEqual([
      [
        { x: 10, y: 20 },
        { x: 50, y: 60 },
      ],
    ]);
    expect(draft.getPointsWorld()).toEqual([]);
    expect(draft.hasPoints()).toBe(false);
    committed[0]![0] = { x: 999, y: 999 };
    expect(draft.getPointsWorld()).toEqual([]);
  });

  it("does not commit a captured draft when the tool request is invalidated", () => {
    const onCommit = vi.fn();
    const draft = createPipeDraft({
      pipeDraftLine: {
        points: vi.fn(() => []),
        visible: vi.fn(() => false),
      } as unknown as Konva.Line,
      snapGuides: { hide: vi.fn(), render: vi.fn(), sync: vi.fn() },
      pipeSnap: {
        resolvePointSnap: ({ point }) => ({
          point: { ...point },
          snap: { dx: 0, dy: 0, matchX: null, matchY: null },
        }),
        toAxisSnap: ({ snap }) => snap,
      },
      getMode: () => EditorMode.EDIT,
      getTool: () => EditorTool.DRAW_PIPE,
      getSnappingEnabled: () => false,
      buildPipeAnchorReferenceRects: () => [],
      requestWorldDraw: vi.fn(),
      requestToolChange: () => false,
      onCommit,
    });
    draft.onPointerDownWorld({ point: { x: 10, y: 20 }, shiftKey: true });
    draft.onPointerDownWorld({ point: { x: 50, y: 60 }, shiftKey: true });

    draft.finish();

    expect(onCommit).not.toHaveBeenCalled();
    expect(draft.hasPoints()).toBe(false);
  });
});
