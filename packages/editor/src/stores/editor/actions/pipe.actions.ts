import { ZH_CN_MESSAGES } from "../../../i18n/messages";
import type { NodeInstance, PipeGeometryData, PipePoint } from "../../../types/schema";
import type { EditorStore } from "../../editor.store";

import { patchPipeGeometryStyle as patchPipeGeometryStyleCore } from "@ek-aiot/2d-editor-core";

import { normalizePipeWorldPoints } from "../pipe";

export function addPipeFromWorldPoints(
  this: EditorStore,
  params: { points: PipePoint[]; name?: string },
): string | null {
  const normalized = normalizePipeWorldPoints(params.points);
  if (!normalized) return null;

  const maxZIndex = this.nodes.reduce(
    (currentMax, node) => Math.max(currentMax, node.visual.zIndex),
    -1,
  );
  const node: NodeInstance = {
    id: crypto.randomUUID(),
    type: "pipe_path",
    name: params.name ?? ZH_CN_MESSAGES.defaults.pipeName,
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

  this.captureHistoryCheckpoint({ mergeKey: null });
  this.nodes.push(node);
  return node.id;
}

export function patchPipeFromWorldPoints(
  this: EditorStore,
  params: { id: string; pointsWorld: PipePoint[] },
): void {
  const index = this.nodes.findIndex((node) => node.id === params.id);
  if (index < 0) return;

  const node = this.nodes[index];
  if (!node) return;
  if (node.type !== "pipe_path") return;

  const geometry = node.geometryData;
  if (!geometry || geometry.kind !== "pipe_path") return;

  const normalized = normalizePipeWorldPoints(params.pointsWorld);
  if (!normalized) return;

  const nextGeometryPoints = normalized.localPoints;

  let geometryChanged = geometry.points.length !== nextGeometryPoints.length;
  if (!geometryChanged) {
    for (const [i, prevPoint] of geometry.points.entries()) {
      const nextPoint = nextGeometryPoints[i];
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

  this.captureHistoryCheckpoint({ mergeKey: null });
  const nextNode: NodeInstance = {
    ...node,
    visual: { ...node.visual, ...normalized.visual },
    geometryData: { ...geometry, points: nextGeometryPoints },
  };
  this.nodes.splice(index, 1, nextNode);
}

export function patchPipeGeometryStyle(
  this: EditorStore,
  params: {
    id: string;
    patch: Partial<
      Pick<
        PipeGeometryData,
        | "dashed"
        | "cornerRadius"
        | "arrowStart"
        | "arrowEnd"
        | "flowEnabled"
        | "flowBindingKey"
        | "flowActiveValues"
        | "flowReverseValues"
        | "flowSpeedMode"
        | "flowSpeed"
        | "flowSpeedBindingKey"
      >
    >;
  },
): void {
  patchPipeGeometryStyleCore(this, params);
}
