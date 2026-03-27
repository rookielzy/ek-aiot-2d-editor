import Konva from "konva";

import type { NodeInstance, PipePoint } from "../../../types/schema";
import { normalizePipeWorldPoints } from "../../../stores/editor/pipe";

import type { NodeRenderRef } from "../types";

export function computePipeEditPointsWorld(node: NodeInstance): PipePoint[] | null {
  const geometry = node.geometryData;
  if (!geometry || geometry.kind !== "pipe_path") return null;

  const originX = node.visual.x;
  const originY = node.visual.y;
  if (!Number.isFinite(originX) || !Number.isFinite(originY)) return null;

  const pointsWorld: PipePoint[] = [];
  for (const point of geometry.points) {
    const x = originX + point.x;
    const y = originY + point.y;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    pointsWorld.push({ x, y });
  }
  return pointsWorld;
}

export function applyPipeEditPreviewFromWorldPoints(input: {
  nodeId: string;
  pointsWorld: PipePoint[];
  nodeIdToRender: Map<string, NodeRenderRef>;
  nodeIdToNode: Map<string, NodeInstance>;
  worldLayer: Konva.Layer;
  onSyncHandlePositions: (pointsWorld: PipePoint[]) => void;
}): boolean {
  const node = input.nodeIdToNode.get(input.nodeId);
  const render = input.nodeIdToRender.get(input.nodeId);
  if (!node || !render) return false;
  if (node.type !== "pipe_path") return false;
  if (!(render.primaryShape instanceof Konva.Line)) return false;

  const normalized = normalizePipeWorldPoints(input.pointsWorld);
  if (!normalized) return false;

  render.group.position({ x: normalized.visual.x, y: normalized.visual.y });
  render.selectionOutline.size({
    width: normalized.visual.width,
    height: normalized.visual.height,
  });

  const flat: number[] = [];
  for (const point of input.pointsWorld) {
    flat.push(point.x - normalized.visual.x, point.y - normalized.visual.y);
  }
  render.primaryShape.points(flat);

  input.onSyncHandlePositions(input.pointsWorld);
  input.worldLayer.batchDraw();
  return true;
}

