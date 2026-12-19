import { designRect } from "./motionLayer";
import Konva from "konva";

import type { NodeInstance, PipePoint } from "../../types/schema";
import {
  EditorTool,
  type EditorTool as EditorToolValue,
  type SnappingConfig,
} from "../../types/interaction";

import { clampWorldPosition, normalizeRect, rectsIntersect } from "../math";
import { resolveSnapOffset, type SnapReferenceRect } from "../snapping";
import type { NodeRenderRef, Rect } from "../types";

import { isValidRect, unionRects, type DragSession, type DragStartPosition } from "./helpers";
import type { ConnectionRouteEditHandle } from "./connectionRouteEdit";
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
  nodeDragSession: DragSession | null;
  nodeDragGeneration: number;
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
  isAlive: () => boolean;

  snapGuides: SnapGuidesHandle;
  pipeDraft: PipeDraftHandle;
  pipeEdit: PipeEditHandle | null;
  connectionRouteEdit?: ConnectionRouteEditHandle | null;

  requestSelectionChange: (selectedNodeIds: string[]) => boolean;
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
  restoreNodeDragGesture: () => void;
}): {
  onMouseMove: (event: MouseEvent) => void;
  onMouseUp: (event: MouseEvent) => void;
} {
  function getPrimaryShapeRect(render: NodeRenderRef): Rect | null {
    const rect = designRect(render.primaryShape, params.worldGroup);
    return isValidRect(rect) ? rect : null;
  }

  function createDragSession(
    startPointer: { x: number; y: number },
    targetIds: string[],
    generation: number,
    startTool: EditorToolValue,
  ): DragSession | null {
    const startPositionsById = new Map<string, DragStartPosition>();
    const startRendersById = new Map<string, NodeRenderRef>();
    const startRectsById = new Map<string, Rect>();
    const referenceRects: SnapReferenceRect[] = [];
    const visibleTargetRects: Rect[] = [];
    const targetIdSet = new Set(targetIds);

    for (const id of targetIds) {
      const render = params.nodeIdToRender.get(id);
      const model = params.nodeIdToNode.get(id);
      if (!render || !model) return null;

      const x = model.visual.x;
      const y = model.visual.y;
      const renderX = render.group.x();
      const renderY = render.group.y();
      if (
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        !Number.isFinite(renderX) ||
        !Number.isFinite(renderY)
      ) {
        return null;
      }
      startPositionsById.set(id, { x, y });
      startRendersById.set(id, render);

      if (!model.visual.visible) continue;

      const rect = getPrimaryShapeRect(render);
      if (!rect) return null;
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
      generation,
      startTool,
      startPointer,
      targetIds,
      startPositionsById,
      startRendersById,
      startRectsById,
      combinedStartRect,
      referenceRects,
    };
  }

  function normalizeTargetIds(ids: string[]): string[] {
    return [...new Set(ids)];
  }

  function hasSameTargetSet(actualIds: string[], expectedIds: string[]): boolean {
    const actual = normalizeTargetIds(actualIds);
    if (actual.length !== expectedIds.length) return false;
    const expected = new Set(expectedIds);
    return actual.every((id) => expected.has(id));
  }

  function hasTargetIntegrity(session: DragSession, requireBaselineProjection: boolean): boolean {
    for (const id of session.targetIds) {
      const render = params.nodeIdToRender.get(id);
      const model = params.nodeIdToNode.get(id);
      const startRender = session.startRendersById.get(id);
      const startPosition = session.startPositionsById.get(id);
      if (!render || !model || !startRender || render !== startRender || !startPosition)
        return false;
      if (model.visual.x !== startPosition.x || model.visual.y !== startPosition.y) return false;
      if (
        requireBaselineProjection &&
        (render.group.x() !== startPosition.x || render.group.y() !== startPosition.y)
      ) {
        return false;
      }
    }
    return true;
  }

  function hasCurrentContext(session: DragSession): boolean {
    return (
      params.isAlive() &&
      params.isEditMode() &&
      params.getTool() === session.startTool &&
      params.state.nodeDragActive &&
      params.state.nodeDragSession === session &&
      params.state.nodeDragGeneration === session.generation &&
      hasSameTargetSet(params.getSelectedNodeIds(), session.targetIds)
    );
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
      params.viewTransform.syncGridLayerViewTransform();
      params.gridLayer.batchDraw();
      params.worldLayer.batchDraw();
      return;
    }

    if (!params.isEditMode()) return;

    const tool = params.getTool();
    if (tool === EditorTool.DRAW_PIPE) {
      if (!params.pipeDraft.hasPoints()) return;
      params.preventDefault(event);

      const pointer = params.setPointerPositions(event);
      if (!pointer) return;

      const pointerWorld = params.viewportPointerToWorld(pointer);
      if (!pointerWorld) return;

      params.pipeDraft.onPointerMoveWorld({ point: pointerWorld, shiftKey: event.shiftKey });
      return;
    }

    const edit = params.connectionRouteEdit?.hasDrag()
      ? params.connectionRouteEdit
      : params.pipeEdit;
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
      let targetIds: string[];
      if (params.getSelectedNodeIds().includes(state.nodeDragHitNodeId)) {
        targetIds = normalizeTargetIds(params.getSelectedNodeIds());
      } else {
        targetIds = [state.nodeDragHitNodeId];
      }

      const generation = state.nodeDragGeneration + 1;
      const session = createDragSession(
        { x: state.nodeDragPointerStart.x, y: state.nodeDragPointerStart.y },
        targetIds,
        generation,
        tool,
      );
      if (!session) {
        params.resetNodeDragGesture();
        return;
      }

      state.nodeDragGeneration = generation;
      state.nodeDragActive = true;
      state.nodeDragSession = session;

      if (!params.getSelectedNodeIds().includes(state.nodeDragHitNodeId)) {
        params.requestSelectionChange(targetIds);
      }

      if (!hasCurrentContext(session) || !hasTargetIntegrity(session, true)) {
        if (state.nodeDragSession === session) {
          if (hasTargetIntegrity(session, false)) params.restoreNodeDragGesture();
          else params.resetNodeDragGesture();
        }
        return;
      }
    }

    const session = state.nodeDragSession;
    if (!session || session.targetIds.length === 0) return;
    if (!hasCurrentContext(session) || !hasTargetIntegrity(session, false)) {
      params.restoreNodeDragGesture();
      return;
    }

    const scale = params.worldGroup.scaleX();
    if (!Number.isFinite(scale) || scale === 0) {
      params.restoreNodeDragGesture();
      return;
    }

    const rawDx = (pointer.x - session.startPointer.x) / scale;
    const rawDy = (pointer.y - session.startPointer.y) / scale;
    if (!Number.isFinite(rawDx) || !Number.isFinite(rawDy)) {
      params.restoreNodeDragGesture();
      return;
    }

    const dragRect: Rect = {
      x: session.combinedStartRect.x + rawDx,
      y: session.combinedStartRect.y + rawDy,
      width: session.combinedStartRect.width,
      height: session.combinedStartRect.height,
    };

    const snappingConfig = params.getSnappingConfig();
    const thresholdWorld = snappingConfig.thresholdPx / scale;
    const snap = snappingConfig.enabled
      ? resolveSnapOffset({
          dragRect,
          referenceRects: session.referenceRects,
          gridSize: params.getCanvasConfig().grid.enabled
            ? params.getCanvasConfig().grid.size
            : null,
          thresholdWorld,
        })
      : { dx: 0, dy: 0, matchX: null, matchY: null };

    const nextDx = rawDx + snap.dx;
    const nextDy = rawDy + snap.dy;

    const nextPositions = new Map<string, DragStartPosition>();
    for (const id of session.targetIds) {
      const render = params.nodeIdToRender.get(id);
      const startPosition = session.startPositionsById.get(id);
      if (!render || render !== session.startRendersById.get(id) || !startPosition) {
        params.restoreNodeDragGesture();
        return;
      }

      const nextPosition = {
        x: startPosition.x + nextDx,
        y: startPosition.y + nextDy,
      };
      if (!Number.isFinite(nextPosition.x) || !Number.isFinite(nextPosition.y)) {
        params.restoreNodeDragGesture();
        return;
      }
      nextPositions.set(id, nextPosition);
    }

    for (const [id, nextPosition] of nextPositions) {
      session.startRendersById.get(id)?.group.position(nextPosition);
    }

    if (session.targetIds.length === 1 && params.transformer.visible()) {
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

    if (
      !state.nodeDragPointerStart &&
      !state.nodeDragSession &&
      !state.selectionPointerStart &&
      !params.pipeEdit?.hasDrag() &&
      !params.connectionRouteEdit?.hasDrag()
    ) {
      return;
    }

    if (!params.isEditMode()) {
      params.restoreNodeDragGesture();
      params.resetSelectionGesture();
      return;
    }

    if (params.getTool() === EditorTool.DRAW_PIPE) {
      params.restoreNodeDragGesture();
      params.resetSelectionGesture();
      return;
    }

    const edit = params.connectionRouteEdit?.hasDrag()
      ? params.connectionRouteEdit
      : params.pipeEdit;
    if (edit && edit.hasDrag()) {
      params.preventDefault(event);

      const pointer = params.setPointerPositions(event);
      const pointerWorld = pointer ? params.viewportPointerToWorld(pointer) : null;
      params.resetNodeDragGesture();
      params.resetSelectionGesture();
      edit.commitDrag({ pointerWorld, shiftKey: event.shiftKey });
      return;
    }

    if (state.nodeDragActive) {
      params.preventDefault(event);

      const session = state.nodeDragSession;
      const patches: Array<{ id: string; patch: Partial<NodeInstance["visual"]> }> = [];
      let changed = false;
      if (
        !session ||
        !params.onNodesVisualPatch ||
        !hasCurrentContext(session) ||
        !hasTargetIntegrity(session, false)
      ) {
        params.restoreNodeDragGesture();
        params.resetSelectionGesture();
        return;
      }

      for (const id of session.targetIds) {
        const render = params.nodeIdToRender.get(id);
        const startPosition = session.startPositionsById.get(id);
        if (!render || render !== session.startRendersById.get(id) || !startPosition) {
          params.restoreNodeDragGesture();
          params.resetSelectionGesture();
          return;
        }

        const x = render.group.x();
        const y = render.group.y();
        if (!Number.isFinite(x) || !Number.isFinite(y)) {
          params.restoreNodeDragGesture();
          params.resetSelectionGesture();
          return;
        }
        if (x !== startPosition.x || y !== startPosition.y) changed = true;
        patches.push({ id, patch: { x, y } });
      }

      if (!changed) {
        params.restoreNodeDragGesture();
        params.resetSelectionGesture();
        return;
      }

      params.resetNodeDragGesture();
      params.resetSelectionGesture();
      if (session.targetIds.length === 1 && params.transformer.visible()) {
        params.transformer.forceUpdate();
      }
      params.worldLayer.batchDraw();
      params.uiLayer.batchDraw();
      params.onNodesVisualPatch(patches);
      return;
    }

    params.resetNodeDragGesture();

    if (!state.selectionPointerStart) return;
    params.preventDefault(event);

    const pointer = params.setPointerPositions(event);
    if (pointer) state.selectionPointerLatest = { x: pointer.x, y: pointer.y };

    let requestedSelection: string[] | null = null;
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
          requestedSelection = next;
        } else {
          requestedSelection = hitIds;
        }
      } else if (!event.shiftKey) {
        requestedSelection = [];
      }
    } else if (state.selectionHitNodeId) {
      if (event.shiftKey) {
        const next = [...params.getSelectedNodeIds()];
        const index = next.indexOf(state.selectionHitNodeId);
        if (index >= 0) next.splice(index, 1);
        else next.push(state.selectionHitNodeId);
        requestedSelection = next;
      } else {
        requestedSelection = [state.selectionHitNodeId];
      }
    } else if (!event.shiftKey) {
      requestedSelection = [];
    }

    params.resetSelectionGesture();
    if (requestedSelection) params.requestSelectionChange(requestedSelection);
  }

  return { onMouseMove, onMouseUp };
}
