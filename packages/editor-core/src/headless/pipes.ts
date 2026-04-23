import type { NodeInstance, PipePoint } from "../types/schema";
import { MIN_NODE_SIZE } from "../utils/render";

import { captureHistoryCheckpoint } from "./history";
import type { HeadlessState } from "./state";

const DEFAULT_PIPE_NAME = "Pipe";

export function normalizePipeWorldPoints(pointsWorld: PipePoint[]): {
  visual: { x: number; y: number; width: number; height: number };
  localPoints: PipePoint[];
} | null {
  const cleaned: PipePoint[] = [];

  for (const point of pointsWorld) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;

    const prev = cleaned.length > 0 ? cleaned[cleaned.length - 1] : undefined;
    if (prev && prev.x === point.x && prev.y === point.y) continue;
    cleaned.push({ x: point.x, y: point.y });
  }

  if (cleaned.length < 2) return null;

  const first = cleaned[0];
  if (!first) return null;

  let minX = first.x;
  let maxX = first.x;
  let minY = first.y;
  let maxY = first.y;

  for (const point of cleaned.slice(1)) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }

  const rawWidth = maxX - minX;
  const rawHeight = maxY - minY;

  const width = Math.max(rawWidth, MIN_NODE_SIZE);
  const height = Math.max(rawHeight, MIN_NODE_SIZE);

  const padX = (width - rawWidth) / 2;
  const padY = (height - rawHeight) / 2;

  const x = minX - padX;
  const y = minY - padY;

  return {
    visual: { x, y, width, height },
    localPoints: cleaned.map((point) => ({ x: point.x - x, y: point.y - y })),
  };
}

export function addPipeFromWorldPoints(
  state: HeadlessState,
  params: { points: PipePoint[]; name?: string; fallbackName?: string },
): string | null {
  const normalized = normalizePipeWorldPoints(params.points);
  if (!normalized) return null;

  const maxZIndex = state.nodes.reduce((currentMax, node) => Math.max(currentMax, node.visual.zIndex), -1);
  const resolvedName =
    typeof params.name === "string" && params.name.trim().length > 0
      ? params.name
      : typeof params.fallbackName === "string" && params.fallbackName.trim().length > 0
        ? params.fallbackName
        : DEFAULT_PIPE_NAME;

  const node: NodeInstance = {
    id: crypto.randomUUID(),
    type: "pipe_path",
    name: resolvedName,
    visual: {
      x: normalized.visual.x,
      y: normalized.visual.y,
      width: normalized.visual.width,
      height: normalized.visual.height,
      rotation: 0,
      zIndex: maxZIndex + 1,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#000000",
      stroke: "#0f172a",
      strokeWidth: 4,
    },
    geometryData: {
      kind: "pipe_path",
      points: normalized.localPoints,
      cornerRadius: 0,
      dashed: false,
      arrowStart: false,
      arrowEnd: false,
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
  };

  captureHistoryCheckpoint(state, { mergeKey: null });
  state.nodes.push(node);
  return node.id;
}

export function patchPipeFromWorldPoints(
  state: HeadlessState,
  params: { id: string; pointsWorld: PipePoint[] },
): void {
  const index = state.nodes.findIndex((node) => node.id === params.id);
  if (index < 0) return;

  const node = state.nodes[index];
  if (!node) return;
  if (node.type !== "pipe_path") return;

  const geometry = node.geometryData;
  if (!geometry || geometry.kind !== "pipe_path") return;

  const normalized = normalizePipeWorldPoints(params.pointsWorld);
  if (!normalized) return;

  const nextGeometryPoints = normalized.localPoints;

  let geometryChanged = geometry.points.length !== nextGeometryPoints.length;
  if (!geometryChanged) {
    for (const [pointIndex, prevPoint] of geometry.points.entries()) {
      const nextPoint = nextGeometryPoints[pointIndex];
      if (!nextPoint) {
        geometryChanged = true;
        break;
      }
      if (prevPoint.x !== nextPoint.x || prevPoint.y !== nextPoint.y) {
        geometryChanged = true;
        break;
      }
    }
  }

  const prevVisual = node.visual;
  const nextVisualBase = normalized.visual;
  const visualChanged =
    prevVisual.x !== nextVisualBase.x ||
    prevVisual.y !== nextVisualBase.y ||
    prevVisual.width !== nextVisualBase.width ||
    prevVisual.height !== nextVisualBase.height;

  if (!geometryChanged && !visualChanged) return;

  captureHistoryCheckpoint(state, { mergeKey: null });
  const nextNode: NodeInstance = {
    ...node,
    visual: { ...node.visual, ...normalized.visual },
    geometryData: { ...geometry, points: nextGeometryPoints },
  };

  state.nodes.splice(index, 1, nextNode);
}
