import Konva from "konva";

import type { CanvasConfig, NodeInstance, PipePoint } from "../../../types/schema";
import {
  EditorMode,
  EditorTool,
  type EditorMode as EditorModeValue,
  type EditorTool as EditorToolValue,
} from "../../../types/interaction";

import type { NodeRenderRef } from "../types";
import {
  canRemoveDoglegAtSegment,
  getNearestOrthogonalSegment,
  getNearestPolylineSegment,
  insertDoglegAtSegment,
  isOrthogonalPolyline,
  removeDoglegAtSegment,
} from "../pipeVertexEdit";

import { applyPipeEditPreviewFromWorldPoints, computePipeEditPointsWorld } from "./pipeEditPreview";

const DEFAULT_DOGLEG_OFFSET = 24;

function resolveNodeIdFromHit(input: {
  hit: Konva.Node | null;
  nodeIdToRender: Map<string, NodeRenderRef>;
}): string | null {
  let node: Konva.Node | null = input.hit;
  while (node) {
    const id = node.id();
    if (id && input.nodeIdToRender.has(id)) return id;
    node = node.getParent();
  }
  return null;
}

function resolveDoglegOffset(input: { canvasConfig: CanvasConfig }): number {
  const grid = input.canvasConfig.grid;
  if (grid.enabled && Number.isFinite(grid.size) && grid.size > 0) return grid.size;
  return DEFAULT_DOGLEG_OFFSET;
}

export function handlePipeEditDoubleClickWorld(input: {
  hit: Konva.Node | null;
  pointerWorld: PipePoint;

  nodeIdToRender: Map<string, NodeRenderRef>;
  nodeIdToNode: Map<string, NodeInstance>;
  worldGroup: Konva.Group;
  worldLayer: Konva.Layer;

  getMode: () => EditorModeValue;
  getTool: () => EditorToolValue;
  getSelectedNodeIds: () => string[];
  getCanvasConfig: () => CanvasConfig;
  onCommit?: (payload: { id: string; pointsWorld: PipePoint[] }) => void;

  resolveHandleHit: (hit: Konva.Node | null) => { nodeId: string; pointIndex: number } | null;
  onSyncHandlePositions: (pointsWorld: PipePoint[]) => void;
}): boolean {
  if (input.getMode() !== EditorMode.EDIT) return false;
  if (input.getTool() !== EditorTool.EDIT_PIPE) return false;
  if (!input.onCommit) return false;

  const selectedNodeIds = input.getSelectedNodeIds();
  if (selectedNodeIds.length !== 1) return false;
  const selectedId = selectedNodeIds[0];
  if (!selectedId) return false;

  function applyPreview(nodeId: string, pointsWorld: PipePoint[]): boolean {
    return applyPipeEditPreviewFromWorldPoints({
      nodeId,
      pointsWorld,
      nodeIdToRender: input.nodeIdToRender,
      nodeIdToNode: input.nodeIdToNode,
      worldLayer: input.worldLayer,
      onSyncHandlePositions: input.onSyncHandlePositions,
    });
  }

  const handleHit = input.resolveHandleHit(input.hit);
  if (handleHit) {
    if (selectedId !== handleHit.nodeId) return false;
    const node = input.nodeIdToNode.get(selectedId);
    if (!node || node.type !== "pipe_path") return false;

    const pointsWorld = computePipeEditPointsWorld(node);
    if (!pointsWorld) return false;
    if (isOrthogonalPolyline(pointsWorld)) return false;
    if (pointsWorld.length <= 2) return false;

    const pointIndex = handleHit.pointIndex;
    if (pointIndex < 0 || pointIndex >= pointsWorld.length) return false;

    const nextPointsWorld: PipePoint[] = [];
    for (const [index, point] of pointsWorld.entries()) {
      if (index !== pointIndex) nextPointsWorld.push(point);
    }
    if (nextPointsWorld.length < 2) return false;

    if (!applyPreview(selectedId, nextPointsWorld)) return false;
    input.onCommit({ id: selectedId, pointsWorld: nextPointsWorld });
    return true;
  }

  const nodeId = resolveNodeIdFromHit({ hit: input.hit, nodeIdToRender: input.nodeIdToRender });
  if (!nodeId || nodeId !== selectedId) return false;

  const node = input.nodeIdToNode.get(nodeId);
  if (!node || node.type !== "pipe_path") return false;

  const pointsWorld = computePipeEditPointsWorld(node);
  if (!pointsWorld) return false;

  const scale = input.worldGroup.scaleX();
  if (!Number.isFinite(scale) || scale <= 0) return false;
  const thresholdWorld = 10 / scale;

  if (isOrthogonalPolyline(pointsWorld)) {
    const segment = getNearestOrthogonalSegment({
      points: pointsWorld,
      pointer: { x: input.pointerWorld.x, y: input.pointerWorld.y },
      thresholdWorld,
    });
    if (!segment) return false;

    let nextPointsWorld: PipePoint[] | null = null;
    if (canRemoveDoglegAtSegment({ points: pointsWorld, segmentIndex: segment.index })) {
      nextPointsWorld = removeDoglegAtSegment({ points: pointsWorld, segmentIndex: segment.index });
    } else {
      const baseOffset = resolveDoglegOffset({ canvasConfig: input.getCanvasConfig() });
      const a = pointsWorld[segment.index];
      if (!a) return false;
      const deltaPerp =
        segment.kind === "h"
          ? input.pointerWorld.y >= a.y
            ? baseOffset
            : -baseOffset
          : input.pointerWorld.x >= a.x
            ? baseOffset
            : -baseOffset;
      nextPointsWorld = insertDoglegAtSegment({
        points: pointsWorld,
        segmentIndex: segment.index,
        deltaPerp,
      });
    }

    if (!nextPointsWorld) return false;
    if (!applyPreview(nodeId, nextPointsWorld)) return false;
    input.onCommit({ id: nodeId, pointsWorld: nextPointsWorld });
    return true;
  }

  const segment = getNearestPolylineSegment({
    points: pointsWorld,
    pointer: { x: input.pointerWorld.x, y: input.pointerWorld.y },
    thresholdWorld,
  });
  if (!segment) return false;

  const nextPointsWorld: PipePoint[] = [
    ...pointsWorld.slice(0, segment.index + 1),
    segment.projected,
    ...pointsWorld.slice(segment.index + 1),
  ];

  if (!applyPreview(nodeId, nextPointsWorld)) return false;
  input.onCommit({ id: nodeId, pointsWorld: nextPointsWorld });
  return true;
}

