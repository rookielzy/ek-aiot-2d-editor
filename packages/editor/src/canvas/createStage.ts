import Konva from "konva";

import { CanvasSizeMode, type CanvasConfig, type CanvasGridConfig } from "../types/schema";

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

const MIN_ZOOM_SCALE = 0.1;
const MAX_ZOOM_SCALE = 5;
const ZOOM_SCALE_BY = 1.05;

function clampInt(value: number, min: number): number {
  return Math.max(min, Math.trunc(value));
}

function clampZoomScale(value: number): number {
  return Math.min(MAX_ZOOM_SCALE, Math.max(MIN_ZOOM_SCALE, value));
}

function getWorldSize(canvas: CanvasConfig, viewport: StageSize): StageSize {
  if (canvas.sizeMode === CanvasSizeMode.FIT) return viewport;

  return {
    width: clampInt(canvas.fixedSize.width, 1),
    height: clampInt(canvas.fixedSize.height, 1),
  };
}

function clampWorldPosition(params: {
  viewport: StageSize;
  world: StageSize;
  scale: number;
  position: { x: number; y: number };
}): { x: number; y: number } {
  const scaledWorldWidth = params.world.width * params.scale;
  const scaledWorldHeight = params.world.height * params.scale;

  const x =
    scaledWorldWidth <= params.viewport.width
      ? (params.viewport.width - scaledWorldWidth) / 2
      : Math.min(0, Math.max(params.position.x, params.viewport.width - scaledWorldWidth));

  const y =
    scaledWorldHeight <= params.viewport.height
      ? (params.viewport.height - scaledWorldHeight) / 2
      : Math.min(0, Math.max(params.position.y, params.viewport.height - scaledWorldHeight));

  return { x, y };
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;

  const tagName = target.tagName;
  if (tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT") return true;
  return target.isContentEditable;
}

export function createStage(container: HTMLDivElement): StageHandle {
  let stageSize: StageSize = {
    width: Math.max(container.clientWidth, 1),
    height: Math.max(container.clientHeight, 1),
  };

  let canvasConfig: CanvasConfig = {
    sizeMode: CanvasSizeMode.FIT,
    fixedSize: { width: stageSize.width, height: stageSize.height },
    backgroundColor: "#ffffff",
    grid: {
      enabled: true,
      size: 24,
      color: "#e2e8f0",
      opacity: 1,
      strokeWidth: 1,
    },
  };

  let worldSize: StageSize = getWorldSize(canvasConfig, stageSize);

  const stage = new Konva.Stage({
    container,
    width: stageSize.width,
    height: stageSize.height,
  });

  const gridLayer = new Konva.Layer({ listening: false });
  const worldLayer = new Konva.Layer();
  stage.add(gridLayer);
  stage.add(worldLayer);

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

  const worldGroup = new Konva.Group({
    x: 0,
    y: 0,
    scaleX: 1,
    scaleY: 1,
  });

  const worldBoundsRect = new Konva.Rect({
    x: 0,
    y: 0,
    width: worldSize.width,
    height: worldSize.height,
    listening: false,
    fillEnabled: false,
    stroke: "#94a3b8",
    strokeWidth: 1,
    strokeScaleEnabled: false,
    dash: [6, 4],
    opacity: 0.9,
  });

  worldGroup.add(worldBoundsRect);

  worldGroup.add(
    new Konva.Rect({
      x: 24,
      y: 24,
      width: 160,
      height: 96,
      fill: "#0ea5e9",
      opacity: 0.25,
    }),
  );

  worldLayer.add(worldGroup);

  let isMouseOver = false;
  let spacePressed = false;
  let panning = false;
  let lastPointerPosition: { x: number; y: number } | null = null;

  const content = stage.getContent();

  function updateCursor(): void {
    if (!isMouseOver) {
      content.style.cursor = "default";
      return;
    }

    if (panning) {
      content.style.cursor = "grabbing";
      return;
    }

    if (spacePressed) {
      content.style.cursor = "grab";
      return;
    }

    content.style.cursor = "default";
  }

  function applyWorldSize(nextWorldSize: StageSize): void {
    worldSize = nextWorldSize;
    worldBoundsRect.size(worldSize);
  }

  function clampWorldGroupPosition(): void {
    const scale = worldGroup.scaleX();
    const next = clampWorldPosition({
      viewport: stageSize,
      world: worldSize,
      scale,
      position: worldGroup.position(),
    });

    worldGroup.position(next);
  }

  function stopPanning(): void {
    if (!panning) return;
    panning = false;
    lastPointerPosition = null;
    updateCursor();
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.code !== "Space") return;
    if (isEditableTarget(event.target)) return;

    if (!spacePressed) {
      spacePressed = true;
      updateCursor();
    }

    if (isMouseOver && event.cancelable) event.preventDefault();
  }

  function onKeyUp(event: KeyboardEvent): void {
    if (event.code !== "Space") return;
    if (!spacePressed) return;

    spacePressed = false;
    stopPanning();

    if (isMouseOver && event.cancelable) event.preventDefault();
  }

  function onContextMenu(event: MouseEvent): void {
    if (event.cancelable) event.preventDefault();
  }

  function onMouseEnter(): void {
    isMouseOver = true;
    updateCursor();
  }

  function onMouseLeave(): void {
    isMouseOver = false;
    stopPanning();
    updateCursor();
  }

  function onMouseDown(event: MouseEvent): void {
    if (panning) return;

    const shouldStartPan =
      event.button === 2 || (event.button === 0 && spacePressed && !isEditableTarget(event.target));

    if (!shouldStartPan) return;

    if (event.cancelable) event.preventDefault();

    stage.setPointersPositions(event);
    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    panning = true;
    lastPointerPosition = { x: pointer.x, y: pointer.y };
    updateCursor();
  }

  function onMouseMove(event: MouseEvent): void {
    if (!panning || !lastPointerPosition) return;
    if (event.cancelable) event.preventDefault();

    stage.setPointersPositions(event);
    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    const deltaX = pointer.x - lastPointerPosition.x;
    const deltaY = pointer.y - lastPointerPosition.y;
    lastPointerPosition = { x: pointer.x, y: pointer.y };

    const current = worldGroup.position();
    const rawNext = { x: current.x + deltaX, y: current.y + deltaY };

    const next = clampWorldPosition({
      viewport: stageSize,
      world: worldSize,
      scale: worldGroup.scaleX(),
      position: rawNext,
    });

    worldGroup.position(next);
    worldLayer.batchDraw();
  }

  function onMouseUp(event: MouseEvent): void {
    if (!panning) return;
    if (event.cancelable) event.preventDefault();
    stopPanning();
  }

  function onWheel(event: WheelEvent): void {
    if (event.ctrlKey) return;
    if (event.cancelable) event.preventDefault();

    stage.setPointersPositions(event);
    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    const oldScale = worldGroup.scaleX();
    const scaleMultiplier = event.deltaY < 0 ? ZOOM_SCALE_BY : 1 / ZOOM_SCALE_BY;
    const nextScale = clampZoomScale(oldScale * scaleMultiplier);
    if (nextScale === oldScale) return;

    const mousePointTo = {
      x: (pointer.x - worldGroup.x()) / oldScale,
      y: (pointer.y - worldGroup.y()) / oldScale,
    };

    const rawNextPos = {
      x: pointer.x - mousePointTo.x * nextScale,
      y: pointer.y - mousePointTo.y * nextScale,
    };

    const nextPos = clampWorldPosition({
      viewport: stageSize,
      world: worldSize,
      scale: nextScale,
      position: rawNextPos,
    });

    worldGroup.scale({ x: nextScale, y: nextScale });
    worldGroup.position(nextPos);
    worldLayer.batchDraw();
  }

  content.addEventListener("mouseenter", onMouseEnter);
  content.addEventListener("mouseleave", onMouseLeave);
  content.addEventListener("contextmenu", onContextMenu);
  content.addEventListener("mousedown", onMouseDown);
  content.addEventListener("mousemove", onMouseMove);
  content.addEventListener("mouseup", onMouseUp);
  content.addEventListener("wheel", onWheel, { passive: false });

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("mouseup", onMouseUp);

  function setSize(size: StageSize): void {
    stageSize = {
      width: Math.max(size.width, 1),
      height: Math.max(size.height, 1),
    };

    stage.size(stageSize);
    background.size(stageSize);

    if (canvasConfig.sizeMode === CanvasSizeMode.FIT) {
      applyWorldSize(getWorldSize(canvasConfig, stageSize));
    }

    clampWorldGroupPosition();
    stage.batchDraw();
  }

  function setCanvasConfig(canvas: CanvasConfig): void {
    canvasConfig = canvas;
    background.fill(canvas.backgroundColor);
    grid.setGrid(canvas.grid);

    applyWorldSize(getWorldSize(canvas, stageSize));
    clampWorldGroupPosition();
    gridLayer.batchDraw();
    worldLayer.batchDraw();
  }

  stage.batchDraw();

  return {
    stage,
    setSize,
    setCanvasConfig,
    destroy: () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("mouseup", onMouseUp);

      content.removeEventListener("mouseenter", onMouseEnter);
      content.removeEventListener("mouseleave", onMouseLeave);
      content.removeEventListener("contextmenu", onContextMenu);
      content.removeEventListener("mousedown", onMouseDown);
      content.removeEventListener("mousemove", onMouseMove);
      content.removeEventListener("mouseup", onMouseUp);
      content.removeEventListener("wheel", onWheel);

      stage.destroy();
    },
  };
}
