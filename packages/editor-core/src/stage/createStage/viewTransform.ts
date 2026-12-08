import Konva from "konva";

import { clampWorldPosition } from "../math";
import type { StageSize } from "../types";

import { clampZoomScale } from "./helpers";

export interface GridShapeHandle {
  setWorldSize: (size: StageSize) => void;
  setViewTransform: (params: { scale: number; position: { x: number; y: number } }) => void;
}

export interface ViewTransformHandle {
  setStageSize: (size: StageSize) => StageSize;
  setWorldSize: (size: StageSize) => StageSize;

  syncGridLayerViewTransform: () => void;

  zoomAroundViewportPoint: (params: {
    anchor: { x: number; y: number };
    multiplier: number;
  }) => void;

  viewportToWorld: (point: { x: number; y: number }) => { x: number; y: number };
  worldToViewportX: (worldX: number) => number;
  worldToViewportY: (worldY: number) => number;
  clientToWorldPoint: (client: { x: number; y: number }) => { x: number; y: number } | null;

  resolveViewTransform: (params: {
    scale: number;
    position: { x: number; y: number };
  }) => { scale: number; position: { x: number; y: number } } | null;

  applyViewTransform: (params: { scale: number; position: { x: number; y: number } }) => void;
  clampWorldGroupPosition: () => void;

  zoomBy: (multiplier: number) => void;
  resetView: () => void;
  fitToWorld: () => void;
}

export function createViewTransform(params: {
  stage: Konva.Stage;
  content: HTMLDivElement;
  background: Konva.Rect;
  underlayGroup: Konva.Group;
  grid: GridShapeHandle;
  gridLayer: Konva.Layer;
  worldLayer: Konva.Layer;
  worldGroup: Konva.Group;
  worldBoundsRect: Konva.Rect;
  getStageSize: () => StageSize;
  getWorldSize: () => StageSize;
  minZoomScale: number;
  maxZoomScale: number;
  zoomScaleBy: number;
  onScaleChange?: () => void;
  onViewportChange?: () => void;
}): ViewTransformHandle {
  function setStageSize(size: StageSize): StageSize {
    const nextStageSize: StageSize = {
      width: Math.max(size.width, 1),
      height: Math.max(size.height, 1),
    };
    params.stage.size(nextStageSize);
    params.background.size(nextStageSize);
    return nextStageSize;
  }

  function setWorldSize(size: StageSize): StageSize {
    const nextWorldSize: StageSize = {
      width: Math.max(size.width, 0),
      height: Math.max(size.height, 0),
    };
    params.worldBoundsRect.size(nextWorldSize);
    params.grid.setWorldSize(nextWorldSize);
    return nextWorldSize;
  }

  function syncGridLayerViewTransform(): void {
    const scale = params.worldGroup.scaleX();
    const position = params.worldGroup.position();
    params.underlayGroup.scale({ x: scale, y: scale });
    params.underlayGroup.position(position);
    params.grid.setViewTransform({ scale, position });
    params.onViewportChange?.();
  }

  function viewportToWorld(point: { x: number; y: number }): { x: number; y: number } {
    const scale = params.worldGroup.scaleX();
    return {
      x: (point.x - params.worldGroup.x()) / scale,
      y: (point.y - params.worldGroup.y()) / scale,
    };
  }

  function worldToViewportX(worldX: number): number {
    return params.worldGroup.x() + worldX * params.worldGroup.scaleX();
  }

  function worldToViewportY(worldY: number): number {
    return params.worldGroup.y() + worldY * params.worldGroup.scaleY();
  }

  function clientToWorldPoint(client: { x: number; y: number }): { x: number; y: number } | null {
    if (!Number.isFinite(client.x) || !Number.isFinite(client.y)) return null;
    const rect = params.content.getBoundingClientRect();
    const viewportPoint = {
      x: client.x - rect.left,
      y: client.y - rect.top,
    };

    const stageSize = params.getStageSize();
    if (viewportPoint.x < 0 || viewportPoint.y < 0) return null;
    if (viewportPoint.x > stageSize.width || viewportPoint.y > stageSize.height) return null;

    const worldPoint = viewportToWorld(viewportPoint);
    if (!Number.isFinite(worldPoint.x) || !Number.isFinite(worldPoint.y)) return null;
    return worldPoint;
  }

  function resolveViewTransform(input: {
    scale: number;
    position: { x: number; y: number };
  }): { scale: number; position: { x: number; y: number } } | null {
    if (!Number.isFinite(input.scale) || input.scale <= 0) return null;
    if (!Number.isFinite(input.position.x) || !Number.isFinite(input.position.y)) return null;

    const nextScale = clampZoomScale(input.scale, params.minZoomScale, params.maxZoomScale);
    const stageSize = params.getStageSize();
    const worldSize = params.getWorldSize();
    const nextPosition = clampWorldPosition({
      viewport: stageSize,
      world: worldSize,
      scale: nextScale,
      position: input.position,
    });

    return { scale: nextScale, position: nextPosition };
  }

  function applyViewTransform(input: { scale: number; position: { x: number; y: number } }): void {
    const next = resolveViewTransform(input);
    if (!next) return;

    params.worldGroup.scale({ x: next.scale, y: next.scale });
    params.worldGroup.position(next.position);
    params.onScaleChange?.();
    syncGridLayerViewTransform();
    params.gridLayer.batchDraw();
    params.worldLayer.batchDraw();
  }

  function clampWorldGroupPosition(): void {
    const next = resolveViewTransform({
      scale: params.worldGroup.scaleX(),
      position: params.worldGroup.position(),
    });
    if (!next) return;

    params.worldGroup.scale({ x: next.scale, y: next.scale });
    params.worldGroup.position(next.position);
    params.onScaleChange?.();
    syncGridLayerViewTransform();
  }

  function zoomAroundViewportPoint(input: {
    anchor: { x: number; y: number };
    multiplier: number;
  }): void {
    const { anchor, multiplier } = input;
    if (!Number.isFinite(multiplier) || multiplier <= 0) return;
    if (!Number.isFinite(anchor.x) || !Number.isFinite(anchor.y)) return;

    const oldScale = params.worldGroup.scaleX();
    if (!Number.isFinite(oldScale) || oldScale <= 0) return;

    const nextScale = clampZoomScale(
      oldScale * multiplier,
      params.minZoomScale,
      params.maxZoomScale,
    );
    if (nextScale === oldScale) return;

    const worldPoint = {
      x: (anchor.x - params.worldGroup.x()) / oldScale,
      y: (anchor.y - params.worldGroup.y()) / oldScale,
    };

    const rawNextPos = {
      x: anchor.x - worldPoint.x * nextScale,
      y: anchor.y - worldPoint.y * nextScale,
    };

    applyViewTransform({ scale: nextScale, position: rawNextPos });
  }

  function zoomBy(multiplier: number): void {
    const stageSize = params.getStageSize();
    zoomAroundViewportPoint({
      anchor: { x: stageSize.width / 2, y: stageSize.height / 2 },
      multiplier,
    });
  }

  function resetView(): void {
    applyViewTransform({
      scale: 1,
      position: { x: 0, y: 0 },
    });
  }

  function fitToWorld(): void {
    const stageSize = params.getStageSize();
    const worldSize = params.getWorldSize();
    if (worldSize.width <= 0 || worldSize.height <= 0) return;

    const targetScale = Math.min(
      stageSize.width / worldSize.width,
      stageSize.height / worldSize.height,
    );
    if (!Number.isFinite(targetScale) || targetScale <= 0) return;

    applyViewTransform({
      scale: targetScale,
      position: { x: 0, y: 0 },
    });
  }

  return {
    setStageSize,
    setWorldSize,
    syncGridLayerViewTransform,
    zoomAroundViewportPoint,
    viewportToWorld,
    worldToViewportX,
    worldToViewportY,
    clientToWorldPoint,
    resolveViewTransform,
    applyViewTransform,
    clampWorldGroupPosition,
    zoomBy,
    resetView,
    fitToWorld,
  };
}
