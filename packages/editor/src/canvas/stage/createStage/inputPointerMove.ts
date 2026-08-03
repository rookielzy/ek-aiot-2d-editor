import Konva from "konva";

import type { NodeInstance, PipePoint } from "../../../types/schema";
import {
  EditorTool,
  type EditorTool as EditorToolValue,
  type SnappingConfig,
} from "../../../types/interaction";

import { clampWorldPosition, normalizeRect, rectsIntersect } from "../math";
import { resolveSnapOffset, type SnapReferenceRect } from "../snapping";
import type { NodeRenderRef, Rect } from "../types";

import { isValidRect, unionRects, type DragSession, type DragStartPosition } from "./helpers";
import type { PipeDraftHandle } from "./pipeDraft";
import type { PipeEditHandle } from "./pipeEdit";
import type { SnapGuidesHandle } from "./snapGuides";
import type { ViewTransformHandle } from "./viewTransform";

export interface InputPointerState {
  panning: boolean;
  lastPointerPosition: { x: number; y: number } | null;

  selectionPointerStart: { x: number; y: number } | null;
  selectionPointerLatest: { x: number; y: number } | null;
  selectionOnEmpty: boolean;
  selectionHitNodeId: string | null;
  selectionBaseIds: string[];
  selectionBaseSet: Set<string>;

  nodeDragPointerStart: { x: number; y: number } | null;
  nodeDragPointerLatest: { x: number; y: number } | null;
  nodeDragActive: boolean;
  nodeDragHitNodeId: string | null;
  nodeDragTargetIds: string[];
  nodeDragSession: DragSession | null;
}

export function createPointerMoveHandlers(params: {
  stage: Konva.Stage;
  worldGroup: Konva.Group;
  gridLayer: Konva.Layer;
  worldLayer: Konva.Layer;
  uiLayer: Konva.Layer;
  transformer: Konva.Transformer;
  viewTransform: ViewTransformHandle;

  nodeIdToRender: Map<string, NodeRenderRef>;
  nodeIdToNode: Map<string, NodeInstance>;

  getStageSize: () => { width: number; height: number };
  getWorldSize: () => { width: number; height: number };
  getTool: () => EditorToolValue;
  getSelectedNodeIds: () => string[];
  getCanvasConfig: () => { grid: { enabled: boolean; size: number } };
  getSnappingConfig: () => SnappingConfig;
  isEditMode: () => boolean;

  snapGuides: SnapGuidesHandle;
  pipeDraft: PipeDraftHandle;
  pipeEdit: PipeEditHandle | null;

  requestSelectionChange: (selectedNodeIds: string[]) => void;
  onNodesVisualPatch?: (
    patches: Array<{ id: string; patch: Partial<NodeInstance["visual"]> }>,
  ) => void;

  dragThreshold: number;

  state: InputPointerState;

  preventDefault: (event: { cancelable: boolean; preventDefault: () => void }) => void;
  setPointerPositions: (event: MouseEvent) => { x: number; y: number } | null;
  viewportPointerToWorld: (pointer: { x: number; y: number }) => PipePoint | null;
  stopPanning: () => void;
  resetSelectionGesture: () => void;
  resetNodeDragGesture: () => void;
}): {
  onMouseMove: (event: MouseEvent) => void;
  onMouseUp: (event: MouseEvent) => void;
} {
  function getPrimaryShapeRect(render: NodeRenderRef): Rect | null {
    const rect = render.primaryShape.getClientRect({ relativeTo: params.worldGroup });
    return isValidRect(rect) ? rect : null;
  }

  function createDragSession(
    startPointer: { x: number; y: number },
    targetIds: string[],
  ): DragSession | null {
    const startPositionsById = new Map<string, DragStartPosition>();
    const startRectsById = new Map<string, Rect>();
    const referenceRects: SnapReferenceRect[] = [];
    const visibleTargetRects: Rect[] = [];
    const targetIdSet = new Set(targetIds);

    for (const id of targetIds) {
      const render = params.nodeIdToRender.get(id);
      if (!render) continue;

      const x = render.group.x();
      const y = render.group.y();
      if (Number.isFinite(x) && Number.isFinite(y)) startPositionsById.set(id, { x, y });

      const model = params.nodeIdToNode.get(id);
      if (!model || !model.visual.visible) continue;

      const rect = getPrimaryShapeRect(render);
      if (!rect) continue;
      startRectsById.set(id, rect);
      visibleTargetRects.push(rect);
    }

    const combinedStartRect = unionRects(visibleTargetRects);
    if (!combinedStartRect) return null;

    for (const [id, render] of params.nodeIdToRender) {
      if (targetIdSet.has(id)) continue;

      const model = params.nodeIdToNode.get(id);
      if (!model || !model.visual.visible) continue;

      const rect = getPrimaryShapeRect(render);
      if (!rect) continue;
      referenceRects.push({ id, rect });
    }

    return {
      startPointer,
      targetIds,
      startPositionsById,
      startRectsById,
      combinedStartRect,
      referenceRects,
    };
  }

  function onMouseMove(event: MouseEvent): void {
    const state = params.state;

    if (state.panning && state.lastPointerPosition) {
      params.preventDefault(event);

      const pointer = params.setPointerPositions(event);
      if (!pointer) return;

      const deltaX = pointer.x - state.lastPointerPosition.x;
      const deltaY = pointer.y - state.lastPointerPosition.y;
      state.lastPointerPosition = { x: pointer.x, y: pointer.y };

      const current = params.worldGroup.position();
      const rawNext = { x: current.x + deltaX, y: current.y + deltaY };

      const next = clampWorldPosition({
        viewport: params.getStageSize(),
        world: params.getWorldSize(),
        scale: params.worldGroup.scaleX(),
        position: rawNext,
      });

      params.worldGroup.position(next);
      params.viewTransform.syncGridViewTransform();
      params.gridLayer.batchDraw();
      params.worldLayer.batchDraw();
      return;
    }

    if (!params.isEditMode()) return;

    const tool = params.getTool();
    if (tool === EditorTool.DRAW_PIPE) {
      if (params.pipeDraft.getPointsWorld().length === 0) return;
      params.preventDefault(event);

      const pointer = params.setPointerPositions(event);
      if (!pointer) return;

      const pointerWorld = params.viewportPointerToWorld(pointer);
      if (!pointerWorld) return;

      params.pipeDraft.onPointerMoveWorld({ point: pointerWorld, shiftKey: event.shiftKey });
      return;
    }

    const edit = params.pipeEdit;
    if (edit && edit.hasDrag()) {
      params.preventDefault(event);

      const pointer = params.setPointerPositions(event);
      if (!pointer) return;

      const pointerWorld = params.viewportPointerToWorld(pointer);
      if (!pointerWorld) return;

      edit.updateDrag({ pointerWorld, shiftKey: event.shiftKey });
      return;
    }

    if (!state.nodeDragPointerStart || !state.nodeDragPointerLatest || !state.nodeDragHitNodeId)
      return;
    params.preventDefault(event);

    const pointer = params.setPointerPositions(event);
    if (!pointer) return;

    state.nodeDragPointerLatest = { x: pointer.x, y: pointer.y };

    const movedX = pointer.x - state.nodeDragPointerStart.x;
    const movedY = pointer.y - state.nodeDragPointerStart.y;
    const movedDistance = Math.hypot(movedX, movedY);

    if (!state.nodeDragActive) {
      if (movedDistance < params.dragThreshold) return;
      state.nodeDragActive = true;

      if (params.getSelectedNodeIds().includes(state.nodeDragHitNodeId)) {
        state.nodeDragTargetIds = [...params.getSelectedNodeIds()];
      } else {
        state.nodeDragTargetIds = [state.nodeDragHitNodeId];
        params.requestSelectionChange([state.nodeDragHitNodeId]);
      }

      state.nodeDragSession = createDragSession(
        { x: state.nodeDragPointerStart.x, y: state.nodeDragPointerStart.y },
        state.nodeDragTargetIds,
      );
    }

    if (state.nodeDragTargetIds.length === 0) return;
    if (!state.nodeDragSession) return;

    const scale = params.worldGroup.scaleX();
    if (!Number.isFinite(scale) || scale === 0) return;

    const rawDx = (pointer.x - state.nodeDragSession.startPointer.x) / scale;
    const rawDy = (pointer.y - state.nodeDragSession.startPointer.y) / scale;

    const dragRect: Rect = {
      x: state.nodeDragSession.combinedStartRect.x + rawDx,
      y: state.nodeDragSession.combinedStartRect.y + rawDy,
      width: state.nodeDragSession.combinedStartRect.width,
      height: state.nodeDragSession.combinedStartRect.height,
    };

    const snappingConfig = params.getSnappingConfig();
    const thresholdWorld = snappingConfig.thresholdPx / scale;
    const snap = snappingConfig.enabled
      ? resolveSnapOffset({
          dragRect,
          referenceRects: state.nodeDragSession.referenceRects,
          gridSize: params.getCanvasConfig().grid.enabled
            ? params.getCanvasConfig().grid.size
            : null,
          thresholdWorld,
        })
      : { dx: 0, dy: 0, matchX: null, matchY: null };

    const nextDx = rawDx + snap.dx;
    const nextDy = rawDy + snap.dy;

    for (const id of state.nodeDragTargetIds) {
      const render = params.nodeIdToRender.get(id);
      if (!render) continue;

      const startPosition = state.nodeDragSession.startPositionsById.get(id);
      if (!startPosition) continue;

      render.group.position({
        x: startPosition.x + nextDx,
        y: startPosition.y + nextDy,
      });
    }

    if (state.nodeDragTargetIds.length === 1 && params.transformer.visible()) {
      params.transformer.forceUpdate();
    }

    if (snappingConfig.enabled) params.snapGuides.render(snap);
    else params.snapGuides.hide();

    params.worldLayer.batchDraw();
    if (!snappingConfig.enabled) params.uiLayer.batchDraw();
  }

  function onMouseUp(event: MouseEvent): void {
    const state = params.state;

    if (state.panning) {
      params.preventDefault(event);
      params.stopPanning();
      return;
    }

    if (!params.isEditMode()) {
      params.resetNodeDragGesture();
      params.resetSelectionGesture();
      return;
    }

    if (params.getTool() === EditorTool.DRAW_PIPE) {
      params.resetNodeDragGesture();
      params.resetSelectionGesture();
      return;
    }

    const edit = params.pipeEdit;
    if (edit && edit.hasDrag()) {
      params.preventDefault(event);

      const pointer = params.setPointerPositions(event);
      const pointerWorld = pointer ? params.viewportPointerToWorld(pointer) : null;
      edit.commitDrag({ pointerWorld, shiftKey: event.shiftKey });

      params.resetNodeDragGesture();
      params.resetSelectionGesture();
      return;
    }

    if (state.nodeDragActive) {
      params.preventDefault(event);

      const patches: Array<{ id: string; patch: Partial<NodeInstance["visual"]> }> = [];
      for (const id of state.nodeDragTargetIds) {
        const render = params.nodeIdToRender.get(id);
        if (!render) continue;

        const x = render.group.x();
        const y = render.group.y();
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        patches.push({ id, patch: { x, y } });
      }

      if (patches.length > 0) params.onNodesVisualPatch?.(patches);

      params.resetNodeDragGesture();
      params.resetSelectionGesture();
      return;
    }

    params.resetNodeDragGesture();

    if (!state.selectionPointerStart) return;
    params.preventDefault(event);

    const pointer = params.setPointerPositions(event);
    if (pointer) state.selectionPointerLatest = { x: pointer.x, y: pointer.y };

    if (state.selectionOnEmpty && state.selectionPointerLatest) {
      const movedX = state.selectionPointerLatest.x - state.selectionPointerStart.x;
      const movedY = state.selectionPointerLatest.y - state.selectionPointerStart.y;
      const movedDistance = Math.hypot(movedX, movedY);
      const isDrag = movedDistance >= params.dragThreshold;

      if (isDrag) {
        const viewportRect = normalizeRect(
          state.selectionPointerStart,
          state.selectionPointerLatest,
        );
        const worldA = params.viewTransform.viewportToWorld({
          x: viewportRect.x,
          y: viewportRect.y,
        });
        const worldB = params.viewTransform.viewportToWorld({
          x: viewportRect.x + viewportRect.width,
          y: viewportRect.y + viewportRect.height,
        });
        const worldRect = normalizeRect(worldA, worldB);

        const hitIds: string[] = [];
        for (const [id, render] of params.nodeIdToRender) {
          const box = render.group.getClientRect({ relativeTo: params.worldGroup });
          if (rectsIntersect(box, worldRect)) hitIds.push(id);
        }

        if (event.shiftKey) {
          const next: string[] = [...state.selectionBaseIds];
          for (const id of hitIds) {
            if (state.selectionBaseSet.has(id)) continue;
            state.selectionBaseSet.add(id);
            next.push(id);
          }
          params.requestSelectionChange(next);
        } else {
          params.requestSelectionChange(hitIds);
        }
      } else if (!event.shiftKey) {
        params.requestSelectionChange([]);
      }
    } else if (state.selectionHitNodeId) {
      if (event.shiftKey) {
        const next = [...params.getSelectedNodeIds()];
        const index = next.indexOf(state.selectionHitNodeId);
        if (index >= 0) next.splice(index, 1);
        else next.push(state.selectionHitNodeId);
        params.requestSelectionChange(next);
      } else {
        params.requestSelectionChange([state.selectionHitNodeId]);
      }
    } else if (!event.shiftKey) {
      params.requestSelectionChange([]);
    }

    params.resetSelectionGesture();
  }

  return { onMouseMove, onMouseUp };
}
