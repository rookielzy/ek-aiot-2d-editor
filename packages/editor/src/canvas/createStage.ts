import Konva from "konva";

import type { CanvasConfig, CanvasGridConfig } from "../types/schema";

export interface StageSize {
  width: number;
  height: number;
}

export interface StageHandle {
  stage: Konva.Stage;
  setSize: (size: StageSize) => void;
  setCanvasConfig: (canvas: CanvasConfig) => void;
  destroy: () => void;
}

function createGridShape(getSize: () => StageSize): {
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

export function createStage(container: HTMLDivElement): StageHandle {
  let stageSize: StageSize = {
    width: Math.max(container.clientWidth, 1),
    height: Math.max(container.clientHeight, 1),
  };

  const stage = new Konva.Stage({
    container,
    width: stageSize.width,
    height: stageSize.height,
  });

  const gridLayer = new Konva.Layer({ listening: false });
  const nodesLayer = new Konva.Layer();
  stage.add(gridLayer);
  stage.add(nodesLayer);

  const background = new Konva.Rect({
    x: 0,
    y: 0,
    width: stageSize.width,
    height: stageSize.height,
    fill: "#ffffff",
    listening: false,
  });

  const grid = createGridShape(() => stageSize);
  gridLayer.add(background);
  gridLayer.add(grid.shape);

  nodesLayer.add(
    new Konva.Rect({
      x: 24,
      y: 24,
      width: 160,
      height: 96,
      fill: "#0ea5e9",
      opacity: 0.25,
    }),
  );

  function setSize(size: StageSize): void {
    stageSize = {
      width: Math.max(size.width, 1),
      height: Math.max(size.height, 1),
    };

    stage.size(stageSize);
    background.size(stageSize);
    stage.batchDraw();
  }

  function setCanvasConfig(canvas: CanvasConfig): void {
    background.fill(canvas.backgroundColor);
    grid.setGrid(canvas.grid);
    gridLayer.batchDraw();
  }

  stage.batchDraw();

  return { stage, setSize, setCanvasConfig, destroy: () => stage.destroy() };
}
