import Konva from "konva";

import type { CanvasConfig, NodeInstance, PipePoint } from "../../types/schema";
import {
  EditorMode,
  EditorTool,
  type EditorMode as EditorModeValue,
  type EditorTool as EditorToolValue,
} from "../../types/interaction";

import type { NodeRenderRef, StageUiTheme } from "../types";
import type { SnapReferenceRect } from "../snapping";
import { getSegmentKind, isOrthogonalCorner, isOrthogonalPolyline } from "../pipeVertexEdit";

import type { SnapGuidesHandle } from "./snapGuides";
import type { PipeSnapHandle } from "./pipeSnap";
import type { NodeRenderUpdateHandle } from "./nodeRenderUpdate";
import type { PipeVertexDragState } from "./helpers";
import { computePipeEditDragPreview } from "./pipeEditDrag";
import { handlePipeEditDoubleClickWorld } from "./pipeEditDoubleClick";
import { applyPipeEditPreviewFromWorldPoints, computePipeEditPointsWorld } from "./pipeEditPreview";

export interface PipeEditHandle {
  getHandles: () => readonly Konva.Circle[];
  applyHandleScale: () => void;
  applyHandleTheme: () => void;
  syncHandles: () => void;

  hasDrag: () => boolean;
  restoreDrag: () => void;
  discardDrag: () => void;
  abortDrag: () => void;
  cancelDrag: (params: { revert: boolean }) => void;
  refreshDragPreviewFromLatestPointer: (params: { shiftKey: boolean }) => void;

  startDragFromHit: (params: { hit: Konva.Node | null; pointerWorld: PipePoint }) => boolean;
  updateDrag: (params: { pointerWorld: PipePoint; shiftKey: boolean }) => void;
  commitDrag: (params: { pointerWorld: PipePoint | null; shiftKey: boolean }) => void;

  onDoubleClickWorld: (params: { hit: Konva.Node | null; pointerWorld: PipePoint }) => boolean;
}

export function createPipeEdit(params: {
  worldGroup: Konva.Group;
  worldLayer: Konva.Layer;
  nodeIdToRender: Map<string, NodeRenderRef>;
  nodeIdToNode: Map<string, NodeInstance>;
  snapGuides: SnapGuidesHandle;
  pipeSnap: PipeSnapHandle;
  renderUpdate: NodeRenderUpdateHandle;
  buildPipeAnchorReferenceRects: (params?: { excludeNodeIds?: Set<string> }) => SnapReferenceRect[];
  getMode: () => EditorModeValue;
  getTool: () => EditorToolValue;
  getCanvasConfig: () => CanvasConfig;
  getSelectedNodeIds: () => string[];
  getSnappingEnabled: () => boolean;
  getUiTheme: () => StageUiTheme;
  pipeVertexHandleRadius: number;
  onCommit?: (payload: { id: string; pointsWorld: PipePoint[] }) => void;
}): PipeEditHandle {
  let handleNodeId: string | null = null;
  const handles: Konva.Circle[] = [];
  const handlePointIndices: number[] = [];

  let drag: PipeVertexDragState | null = null;

  function getHandles(): readonly Konva.Circle[] {
    return handles;
  }

  function applyHandleScale(): void {
    const scale = params.worldGroup.scaleX();
    if (!Number.isFinite(scale) || scale <= 0) return;
    const inv = 1 / scale;
    for (const handle of handles) handle.scale({ x: inv, y: inv });
  }

  function applyHandleTheme(): void {
    const theme = params.getUiTheme();
    for (const handle of handles) {
      handle.fill(theme.overlaySurface);
      handle.stroke(theme.accent);
    }
  }

  function clearHandles(): void {
    for (const handle of handles) handle.destroy();
    handles.length = 0;
    handlePointIndices.length = 0;
    handleNodeId = null;
  }

  function resolveHandleHit(hit: Konva.Node | null): { nodeId: string; pointIndex: number } | null {
    if (!hit) return null;

    let node: Konva.Node | null = hit;
    while (node) {
      if (node instanceof Konva.Circle) {
        const handleIndex = handles.indexOf(node);
        if (handleIndex >= 0) {
          const nodeId = handleNodeId;
          if (!nodeId) return null;
          const pointIndex = handlePointIndices[handleIndex];
          if (typeof pointIndex !== "number") return null;
          return { nodeId, pointIndex };
        }
      }
      node = node.getParent();
    }

    return null;
  }

  function syncHandlePositions(pointsWorld: PipePoint[]): void {
    for (const [index, handle] of handles.entries()) {
      const pointIndex = handlePointIndices[index];
      if (typeof pointIndex !== "number") continue;
      const point = pointsWorld[pointIndex];
      if (!point) continue;
      handle.position(point);
    }
    applyHandleScale();
  }

  function applyPreviewFromWorldPoints(input: {
    nodeId: string;
    pointsWorld: PipePoint[];
  }): boolean {
    return applyPipeEditPreviewFromWorldPoints({
      nodeId: input.nodeId,
      pointsWorld: input.pointsWorld,
      nodeIdToRender: params.nodeIdToRender,
      nodeIdToNode: params.nodeIdToNode,
      worldLayer: params.worldLayer,
      onSyncHandlePositions: syncHandlePositions,
    });
  }

  function syncHandles(): void {
    const selectedNodeIds = params.getSelectedNodeIds();
    const enabled =
      params.getMode() === EditorMode.EDIT &&
      params.getTool() === EditorTool.EDIT_PIPE &&
      selectedNodeIds.length === 1;

    if (!enabled) {
      if (handles.length > 0) {
        clearHandles();
        params.worldLayer.batchDraw();
      }
      return;
    }

    const selectedId = selectedNodeIds[0];
    if (!selectedId) return;

    const node = params.nodeIdToNode.get(selectedId);
    if (!node || node.type !== "pipe_path") {
      if (handles.length > 0) {
        clearHandles();
        params.worldLayer.batchDraw();
      }
      return;
    }

    const geometry = node.geometryData;
    if (!node.visual.visible || !geometry || geometry.kind !== "pipe_path") {
      if (handles.length > 0) {
        clearHandles();
        params.worldLayer.batchDraw();
      }
      return;
    }

    const pointsWorld = computePipeEditPointsWorld(node);
    if (!pointsWorld || pointsWorld.length < 2) {
      if (handles.length > 0) {
        clearHandles();
        params.worldLayer.batchDraw();
      }
      return;
    }

    const isOrthogonal = isOrthogonalPolyline(pointsWorld);

    const nextHandleIndices: number[] = [];
    if (isOrthogonal) {
      for (let i = 1; i < pointsWorld.length - 1; i += 1) {
        if (isOrthogonalCorner(pointsWorld, i)) nextHandleIndices.push(i);
      }
    } else {
      for (let i = 0; i < pointsWorld.length; i += 1) nextHandleIndices.push(i);
    }

    if (nextHandleIndices.length === 0) {
      if (handles.length > 0) {
        clearHandles();
        params.worldLayer.batchDraw();
      }
      return;
    }

    const shouldRebuild =
      handleNodeId !== selectedId ||
      handles.length !== nextHandleIndices.length ||
      !nextHandleIndices.every((index, i) => handlePointIndices[i] === index);

    if (shouldRebuild) {
      clearHandles();
      handleNodeId = selectedId;
      const theme = params.getUiTheme();

      for (const pointIndex of nextHandleIndices) {
        const point = pointsWorld[pointIndex];
        if (!point) continue;

        const handle = new Konva.Circle({
          x: point.x,
          y: point.y,
          radius: params.pipeVertexHandleRadius,
          fill: theme.overlaySurface,
          stroke: theme.accent,
          strokeWidth: 2,
          listening: true,
        });

        handles.push(handle);
        handlePointIndices.push(pointIndex);
        params.worldGroup.add(handle);
      }
    } else {
      handleNodeId = selectedId;
    }

    syncHandlePositions(pointsWorld);
    params.worldLayer.batchDraw();
  }

  function hasDrag(): boolean {
    return drag !== null;
  }

  function discardDrag(): void {
    if (!drag) return;
    drag = null;
    params.snapGuides.hide();
  }

  function restoreDrag(): void {
    const active = drag;
    if (!active) return;
    drag = null;
    params.snapGuides.hide();
    applyPreviewFromWorldPoints({
      nodeId: active.nodeId,
      pointsWorld: active.startPointsWorld.map((point) => ({ ...point })),
    });
  }

  function abortDrag(): void {
    discardDrag();
  }

  function cancelDrag(input: { revert: boolean }): void {
    if (input.revert) restoreDrag();
    else discardDrag();
  }

  function refreshDragPreviewFromLatestPointer(input: { shiftKey: boolean }): void {
    if (!drag) return;

    const dx = drag.pointerWorldLatest.x - drag.startPointerWorld.x;
    const dy = drag.pointerWorldLatest.y - drag.startPointerWorld.y;

    const preview = computePipeEditDragPreview({
      drag,
      dx,
      dy,
      shiftKey: input.shiftKey,
      pipeSnap: params.pipeSnap,
    });
    params.snapGuides.sync(preview.snap);
    applyPreviewFromWorldPoints({ nodeId: drag.nodeId, pointsWorld: preview.pointsWorld });
  }

  function startDragFromHit(input: { hit: Konva.Node | null; pointerWorld: PipePoint }): boolean {
    if (params.getMode() !== EditorMode.EDIT) return false;
    if (params.getTool() !== EditorTool.EDIT_PIPE) return false;

    const handleHit = resolveHandleHit(input.hit);
    if (!handleHit) return false;

    const node = params.nodeIdToNode.get(handleHit.nodeId);
    const pointsWorld = node ? computePipeEditPointsWorld(node) : null;
    if (!pointsWorld) return false;

    const pointIndex = handleHit.pointIndex;
    const cur = pointsWorld[pointIndex];
    if (!cur) return false;

    const referenceRects = params.getSnappingEnabled()
      ? params.buildPipeAnchorReferenceRects({ excludeNodeIds: new Set([handleHit.nodeId]) })
      : [];

    if (isOrthogonalPolyline(pointsWorld)) {
      const prev = pointsWorld[pointIndex - 1];
      const next = pointsWorld[pointIndex + 1];
      if (!prev || !next) return false;

      const prevSeg = getSegmentKind(prev, cur);
      const nextSeg = getSegmentKind(cur, next);
      if (!prevSeg || !nextSeg || prevSeg === nextSeg) return false;

      drag = {
        kind: "orthogonal-corner",
        nodeId: handleHit.nodeId,
        pointIndex,
        startPointerWorld: { x: input.pointerWorld.x, y: input.pointerWorld.y },
        pointerWorldLatest: { x: input.pointerWorld.x, y: input.pointerWorld.y },
        startPointsWorld: pointsWorld.map((point) => ({ ...point })),
        prevSeg,
        nextSeg,
        referenceRects,
      };
      return true;
    }

    drag = {
      kind: "polyline-point",
      nodeId: handleHit.nodeId,
      pointIndex,
      startPointerWorld: { x: input.pointerWorld.x, y: input.pointerWorld.y },
      pointerWorldLatest: { x: input.pointerWorld.x, y: input.pointerWorld.y },
      startPointsWorld: pointsWorld.map((point) => ({ ...point })),
      referenceRects,
    };
    return true;
  }

  function updateDrag(input: { pointerWorld: PipePoint; shiftKey: boolean }): void {
    if (!drag) return;

    drag.pointerWorldLatest = { x: input.pointerWorld.x, y: input.pointerWorld.y };

    const dx = drag.pointerWorldLatest.x - drag.startPointerWorld.x;
    const dy = drag.pointerWorldLatest.y - drag.startPointerWorld.y;
    const preview = computePipeEditDragPreview({
      drag,
      dx,
      dy,
      shiftKey: input.shiftKey,
      pipeSnap: params.pipeSnap,
    });

    params.snapGuides.sync(preview.snap);
    applyPreviewFromWorldPoints({ nodeId: drag.nodeId, pointsWorld: preview.pointsWorld });
  }

  function commitDrag(input: { pointerWorld: PipePoint | null; shiftKey: boolean }): void {
    const active = drag;
    if (!active) return;

    if (input.pointerWorld) {
      active.pointerWorldLatest = { x: input.pointerWorld.x, y: input.pointerWorld.y };
    }

    const dx = active.pointerWorldLatest.x - active.startPointerWorld.x;
    const dy = active.pointerWorldLatest.y - active.startPointerWorld.y;
    const nextPointsWorld = computePipeEditDragPreview({
      drag: active,
      dx,
      dy,
      shiftKey: input.shiftKey,
      pipeSnap: params.pipeSnap,
    }).pointsWorld.map((point) => ({ ...point }));

    const valid =
      nextPointsWorld.length >= 2 &&
      nextPointsWorld.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
    const changed =
      valid &&
      (nextPointsWorld.length !== active.startPointsWorld.length ||
        nextPointsWorld.some((point, index) => {
          const baseline = active.startPointsWorld[index];
          return !baseline || point.x !== baseline.x || point.y !== baseline.y;
        }));

    if (!valid || !changed || !params.onCommit) {
      restoreDrag();
      return;
    }

    drag = null;
    params.snapGuides.hide();

    const applied = applyPreviewFromWorldPoints({
      nodeId: active.nodeId,
      pointsWorld: nextPointsWorld,
    });
    if (!applied) {
      applyPreviewFromWorldPoints({
        nodeId: active.nodeId,
        pointsWorld: active.startPointsWorld.map((point) => ({ ...point })),
      });
      return;
    }

    params.onCommit({
      id: active.nodeId,
      pointsWorld: nextPointsWorld.map((point) => ({ ...point })),
    });
  }

  function onDoubleClickWorld(input: { hit: Konva.Node | null; pointerWorld: PipePoint }): boolean {
    return handlePipeEditDoubleClickWorld({
      hit: input.hit,
      pointerWorld: input.pointerWorld,
      nodeIdToRender: params.nodeIdToRender,
      nodeIdToNode: params.nodeIdToNode,
      worldGroup: params.worldGroup,
      worldLayer: params.worldLayer,
      getMode: params.getMode,
      getTool: params.getTool,
      getSelectedNodeIds: params.getSelectedNodeIds,
      getCanvasConfig: params.getCanvasConfig,
      onCommit: params.onCommit,
      resolveHandleHit,
      onSyncHandlePositions: syncHandlePositions,
    });
  }

  return {
    getHandles,
    applyHandleScale,
    applyHandleTheme,
    syncHandles,
    hasDrag,
    restoreDrag,
    discardDrag,
    abortDrag,
    cancelDrag,
    refreshDragPreviewFromLatestPointer,
    startDragFromHit,
    updateDrag,
    commitDrag,
    onDoubleClickWorld,
  };
}
