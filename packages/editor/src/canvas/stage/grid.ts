import Konva from "konva";

import type { CanvasGridConfig } from "../../types/schema";

import type { StageSize } from "./types";

export function createGridShape(getSize: () => StageSize): {
  shape: Konva.Shape;
  setGrid: (grid: CanvasGridConfig) => void;
} {
  let gridConfig: CanvasGridConfig = {
    enabled: true,
    size: 24,
    color: "#e2e8f0",
    opacity: 1,
    strokeWidth: 1,
  };

  const shape = new Konva.Shape({
    listening: false,
    sceneFunc: (ctx, s) => {
      if (!gridConfig.enabled) return;

      const { width, height } = getSize();
      const step = Math.max(4, gridConfig.size);
      const strokeWidth = Math.max(1, gridConfig.strokeWidth);
      const offset = strokeWidth % 2 === 1 ? 0.5 : 0;

      ctx.beginPath();
      for (let x = 0; x <= width; x += step) {
        ctx.moveTo(x + offset, 0);
        ctx.lineTo(x + offset, height);
      }
      for (let y = 0; y <= height; y += step) {
        ctx.moveTo(0, y + offset);
        ctx.lineTo(width, y + offset);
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

  setGrid(gridConfig);

  return { shape, setGrid };
}
