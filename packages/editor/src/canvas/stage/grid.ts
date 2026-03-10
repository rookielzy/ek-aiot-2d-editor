import Konva from "konva";

import type { CanvasGridConfig } from "../../types/schema";

import type { StageSize } from "./types";

export function createGridShape(getSize: () => StageSize): {
  shape: Konva.Shape;
  setGrid: (grid: CanvasGridConfig) => void;
  setWorldSize: (size: StageSize) => void;
  setViewTransform: (params: { scale: number; position: { x: number; y: number } }) => void;
} {
  let gridConfig: CanvasGridConfig = {
    enabled: true,
    size: 24,
    color: "#e2e8f0",
    opacity: 1,
    strokeWidth: 1,
  };
  let worldSize: StageSize = getSize();
  let viewScale = 1;
  let viewPosition = { x: 0, y: 0 };

  function worldToViewportX(worldX: number): number {
    return viewPosition.x + worldX * viewScale;
  }

  function worldToViewportY(worldY: number): number {
    return viewPosition.y + worldY * viewScale;
  }

  const shape = new Konva.Shape({
    listening: false,
    sceneFunc: (ctx, s) => {
      if (!gridConfig.enabled) return;
      if (!Number.isFinite(viewScale) || viewScale <= 0) return;

      const { width, height } = getSize();
      const clampedWorldWidth = Math.max(0, worldSize.width);
      const clampedWorldHeight = Math.max(0, worldSize.height);
      if (clampedWorldWidth <= 0 || clampedWorldHeight <= 0) return;

      const baseStepWorld = Math.max(4, gridConfig.size);
      const densityFactor = Math.max(1, Math.ceil(4 / (baseStepWorld * viewScale)));
      const stepWorld = baseStepWorld * densityFactor;
      const strokeWidth = Math.max(1, gridConfig.strokeWidth);
      const offset = strokeWidth % 2 === 1 ? 0.5 : 0;

      const minWorldX = Math.max(0, -viewPosition.x / viewScale);
      const maxWorldX = Math.min(clampedWorldWidth, (width - viewPosition.x) / viewScale);
      const minWorldY = Math.max(0, -viewPosition.y / viewScale);
      const maxWorldY = Math.min(clampedWorldHeight, (height - viewPosition.y) / viewScale);

      if (maxWorldX < minWorldX || maxWorldY < minWorldY) return;

      const startViewportX = worldToViewportX(minWorldX);
      const endViewportX = worldToViewportX(maxWorldX);
      const startViewportY = worldToViewportY(minWorldY);
      const endViewportY = worldToViewportY(maxWorldY);

      ctx.beginPath();
      const firstWorldX = Math.ceil(minWorldX / stepWorld) * stepWorld;
      for (let worldX = firstWorldX; worldX <= maxWorldX; worldX += stepWorld) {
        const viewportX = worldToViewportX(worldX);
        ctx.moveTo(viewportX + offset, startViewportY);
        ctx.lineTo(viewportX + offset, endViewportY);
      }

      const firstWorldY = Math.ceil(minWorldY / stepWorld) * stepWorld;
      for (let worldY = firstWorldY; worldY <= maxWorldY; worldY += stepWorld) {
        const viewportY = worldToViewportY(worldY);
        ctx.moveTo(startViewportX, viewportY + offset);
        ctx.lineTo(endViewportX, viewportY + offset);
      }
      ctx.strokeShape(s);
    },
  });

  function setGrid(grid: CanvasGridConfig): void {
    gridConfig = grid;
    shape.visible(grid.enabled);
    shape.stroke(grid.color);
    shape.opacity(grid.opacity);
    shape.strokeWidth(grid.strokeWidth);
  }

  function setWorldSize(size: StageSize): void {
    worldSize = {
      width: Math.max(size.width, 0),
      height: Math.max(size.height, 0),
    };
  }

  function setViewTransform(params: { scale: number; position: { x: number; y: number } }): void {
    viewScale = Number.isFinite(params.scale) && params.scale > 0 ? params.scale : 1;
    viewPosition = {
      x: Number.isFinite(params.position.x) ? params.position.x : 0,
      y: Number.isFinite(params.position.y) ? params.position.y : 0,
    };
  }

  setGrid(gridConfig);
  setWorldSize(worldSize);
  setViewTransform({ scale: viewScale, position: viewPosition });

  return { shape, setGrid, setWorldSize, setViewTransform };
}
