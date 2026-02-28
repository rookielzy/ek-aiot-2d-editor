import Konva from "konva";

import {
  CanvasSizeMode,
  type CanvasConfig,
  type CanvasGridConfig,
  type DataBindingItem,
  type NodeInstance,
} from "../types/schema";

export interface StageSize {
  width: number;
  height: number;
}

export interface CreateStageOptions {
  onSelectionChange?: (selectedNodeIds: string[]) => void;
  onNodesVisualPatch?: (patches: Array<{ id: string; patch: Partial<NodeInstance["visual"]> }>) => void;
}

export interface StageHandle {
  stage: Konva.Stage;
  setSize: (size: StageSize) => void;
  setCanvasConfig: (canvas: CanvasConfig) => void;
  setNodes: (nodes: NodeInstance[]) => void;
  setSelection: (selectedNodeIds: string[]) => void;
  clientToWorldPoint: (client: { x: number; y: number }) => { x: number; y: number } | null;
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
const DEFAULT_POLYGON_SIDES = 6;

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

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function normalizeRect(a: { x: number; y: number }, b: { x: number; y: number }): Rect {
  const x1 = Math.min(a.x, b.x);
  const y1 = Math.min(a.y, b.y);
  const x2 = Math.max(a.x, b.x);
  const y2 = Math.max(a.y, b.y);
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y;
}

interface NodeRenderRef {
  group: Konva.Group;
  primaryShape: Konva.Shape;
}

function buildRegularPolygonPoints(width: number, height: number, sides: number): number[] {
  const safeSides = Math.max(3, Math.trunc(sides));
  const radius = Math.min(width, height) / 2;
  const centerX = width / 2;
  const centerY = height / 2;
  const points: number[] = [];

  for (let index = 0; index < safeSides; index += 1) {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / safeSides;
    points.push(centerX + radius * Math.cos(angle));
    points.push(centerY + radius * Math.sin(angle));
  }

  return points;
}

function formatBindingPreviewText(binding: DataBindingItem): string {
  const prefix = binding.format.prefix ?? `${binding.propertyName}: `;
  const unit = binding.format.unit ? ` ${binding.format.unit}` : "";
  const suffix = binding.format.suffix ?? "";
  return `${prefix}--${unit}${suffix}`;
}

function createBindingTextNode(binding: DataBindingItem): Konva.Text {
  const relativeVisual = binding.relativeVisual;
  const x = Number.isFinite(relativeVisual.x) ? relativeVisual.x : 0;
  const y = Number.isFinite(relativeVisual.y) ? relativeVisual.y : 0;
  const fontSize = Number.isFinite(relativeVisual.fontSize) ? Math.max(8, relativeVisual.fontSize) : 12;

  return new Konva.Text({
    x,
    y,
    text: formatBindingPreviewText(binding),
    fontSize,
    fill: relativeVisual.fill || "#0f172a",
    fontFamily: relativeVisual.fontFamily || "Arial",
    align: relativeVisual.align,
    visible: relativeVisual.visible,
    listening: true,
  });
}

export function createStage(container: HTMLDivElement, options: CreateStageOptions = {}): StageHandle {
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
  const uiLayer = new Konva.Layer();
  stage.add(gridLayer);
  stage.add(worldLayer);
  stage.add(uiLayer);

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

  const nodesGroup = new Konva.Group();
  worldGroup.add(nodesGroup);

  worldLayer.add(worldGroup);

  const MIN_NODE_SIZE = 8;

  const selectionRect = new Konva.Rect({
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    listening: false,
    visible: false,
    stroke: "#2563eb",
    strokeWidth: 1,
    strokeScaleEnabled: false,
    dash: [6, 4],
    fill: "rgba(37, 99, 235, 0.12)",
  });
  uiLayer.add(selectionRect);

  const transformer = new Konva.Transformer({
    rotateEnabled: true,
    resizeEnabled: true,
    flipEnabled: false,
    keepRatio: false,
    borderStroke: "#2563eb",
    borderStrokeWidth: 1,
    anchorFill: "#ffffff",
    anchorStroke: "#2563eb",
    anchorSize: 10,
    boundBoxFunc: (_oldBox, newBox) => {
      const width = Math.max(MIN_NODE_SIZE, newBox.width);
      const height = Math.max(MIN_NODE_SIZE, newBox.height);
      return { ...newBox, width, height };
    },
  });
  transformer.visible(false);
  uiLayer.add(transformer);

  let isMouseOver = false;
  let spacePressed = false;
  let panning = false;
  let lastPointerPosition: { x: number; y: number } | null = null;

  const DRAG_THRESHOLD = 3;

  let selectedNodeIds: string[] = [];

  const nodeIdToRender = new Map<string, NodeRenderRef>();
  const nodeIdToNode = new Map<string, NodeInstance>();

  let selectionPointerStart: { x: number; y: number } | null = null;
  let selectionPointerLatest: { x: number; y: number } | null = null;
  let selectionOnEmpty = false;
  let selectionDragActive = false;
  let selectionHitNodeId: string | null = null;
  let selectionBaseIds: string[] = [];
  let selectionBaseSet = new Set<string>();

  let nodeDragPointerStart: { x: number; y: number } | null = null;
  let nodeDragPointerLatest: { x: number; y: number } | null = null;
  let nodeDragActive = false;
  let nodeDragHitNodeId: string | null = null;
  let nodeDragTargetIds: string[] = [];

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

  function applySelection(nextSelectedNodeIds: string[]): void {
    const set = new Set(nextSelectedNodeIds);
    for (const [id, render] of nodeIdToRender) {
      const shape = render.primaryShape;
      const selected = set.has(id);
      shape.strokeEnabled(selected);
      if (selected) {
        shape.stroke("#2563eb");
        shape.strokeWidth(2);
        shape.strokeScaleEnabled(false);
      }
    }
    worldLayer.batchDraw();
  }

  function detachTransformer(): void {
    if (transformer.nodes().length === 0 && !transformer.visible()) return;
    transformer.nodes([]);
    transformer.visible(false);
    uiLayer.batchDraw();
  }

  function applyTransformerForSelection(): void {
    if (selectedNodeIds.length !== 1) {
      detachTransformer();
      return;
    }

    const id = selectedNodeIds[0];
    if (!id) {
      detachTransformer();
      return;
    }
    const render = nodeIdToRender.get(id);
    const model = nodeIdToNode.get(id);
    if (!render || !model) {
      detachTransformer();
      return;
    }

    transformer.keepRatio(model.type === "circle" || model.type === "polygon");
    transformer.nodes([render.group]);
    transformer.visible(true);
    transformer.forceUpdate();
    uiLayer.batchDraw();
  }

  function setSelection(nextSelectedNodeIds: string[]): void {
    selectedNodeIds = [...nextSelectedNodeIds];
    applySelection(selectedNodeIds);
    applyTransformerForSelection();
  }

  function requestSelectionChange(nextSelectedNodeIds: string[]): void {
    options.onSelectionChange?.(nextSelectedNodeIds);
    setSelection(nextSelectedNodeIds);
  }

  function createNodeRenderForNode(node: NodeInstance): NodeRenderRef | null {
    const width = node.visual.width;
    const height = node.visual.height;
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;

    const group = new Konva.Group({
      x: node.visual.x,
      y: node.visual.y,
      rotation: node.visual.rotation,
      scaleX: node.visual.scaleX,
      scaleY: node.visual.scaleY,
      opacity: node.visual.opacity,
      visible: node.visual.visible,
    });

    if (node.type === "rect") {
      const rect = new Konva.Rect({
        x: 0,
        y: 0,
        width,
        height,
        fill: "#0ea5e9",
      });
      group.add(rect);
      for (const binding of node.businessData.dataBindings) {
        group.add(createBindingTextNode(binding));
      }
      return { group, primaryShape: rect };
    }

    if (node.type === "circle") {
      const radius = Math.min(width, height) / 2;
      const circle = new Konva.Circle({
        x: width / 2,
        y: height / 2,
        radius,
        fill: "#22c55e",
      });
      group.add(circle);
      for (const binding of node.businessData.dataBindings) {
        group.add(createBindingTextNode(binding));
      }
      return { group, primaryShape: circle };
    }

    if (node.type === "polygon") {
      const polygon = new Konva.Line({
        x: 0,
        y: 0,
        points: buildRegularPolygonPoints(width, height, DEFAULT_POLYGON_SIDES),
        closed: true,
        fill: "#f59e0b",
        lineJoin: "round",
      });
      group.add(polygon);
      for (const binding of node.businessData.dataBindings) {
        group.add(createBindingTextNode(binding));
      }
      return { group, primaryShape: polygon };
    }

    return null;
  }

  function setNodes(nodes: NodeInstance[]): void {
    detachTransformer();
    nodesGroup.destroyChildren();
    nodeIdToRender.clear();
    nodeIdToNode.clear();

    const withIndex = nodes.map((node, index) => ({ node, index }));
    withIndex.sort((a, b) => {
      const diff = a.node.visual.zIndex - b.node.visual.zIndex;
      if (diff !== 0) return diff;
      return a.index - b.index;
    });

    for (const { node } of withIndex) {
      const render = createNodeRenderForNode(node);
      if (!render) continue;
      render.group.id(node.id);
      nodesGroup.add(render.group);
      nodeIdToRender.set(node.id, render);
      nodeIdToNode.set(node.id, node);
    }

    applySelection(selectedNodeIds);
    applyTransformerForSelection();
    worldLayer.batchDraw();
  }

  transformer.on("transformend", () => {
    const nodes = transformer.nodes();
    if (nodes.length !== 1) return;

    const node = nodes[0];
    if (!node) return;
    if (!(node instanceof Konva.Group)) return;

    const id = node.id();
    if (!id) return;

    const render = nodeIdToRender.get(id);
    const model = nodeIdToNode.get(id);
    if (!render || !model) return;

    const group = render.group;

    if (model.type === "rect") {
      const shape = render.primaryShape;
      if (!(shape instanceof Konva.Rect)) return;

      const scaleX = group.scaleX();
      const scaleY = group.scaleY();
      if (!Number.isFinite(scaleX) || !Number.isFinite(scaleY)) return;

      const width = Math.max(MIN_NODE_SIZE, shape.width() * Math.abs(scaleX));
      const height = Math.max(MIN_NODE_SIZE, shape.height() * Math.abs(scaleY));
      const x = group.x();
      const y = group.y();
      const rotation = group.rotation();

      group.scaleX(1);
      group.scaleY(1);
      shape.width(width);
      shape.height(height);

      options.onNodesVisualPatch?.([
        {
          id,
          patch: { x, y, width, height, rotation, scaleX: 1, scaleY: 1 },
        },
      ]);

      transformer.forceUpdate();
      worldLayer.batchDraw();
      uiLayer.batchDraw();
      return;
    }

    if (model.type === "circle") {
      const shape = render.primaryShape;
      if (!(shape instanceof Konva.Circle)) return;

      const scale = group.scaleX();
      if (!Number.isFinite(scale)) return;

      const radius = Math.max(MIN_NODE_SIZE / 2, shape.radius() * Math.abs(scale));
      const diameter = radius * 2;
      const x = group.x();
      const y = group.y();
      const rotation = group.rotation();

      group.scaleX(1);
      group.scaleY(1);
      shape.radius(radius);
      shape.position({ x: diameter / 2, y: diameter / 2 });

      options.onNodesVisualPatch?.([
        {
          id,
          patch: { x, y, width: diameter, height: diameter, rotation, scaleX: 1, scaleY: 1 },
        },
      ]);

      transformer.forceUpdate();
      worldLayer.batchDraw();
      uiLayer.batchDraw();
      return;
    }

    if (model.type === "polygon") {
      const shape = render.primaryShape;
      if (!(shape instanceof Konva.Line)) return;

      const scaleX = group.scaleX();
      const scaleY = group.scaleY();
      if (!Number.isFinite(scaleX) || !Number.isFinite(scaleY)) return;

      const width = Math.max(MIN_NODE_SIZE, model.visual.width * Math.abs(scaleX));
      const height = Math.max(MIN_NODE_SIZE, model.visual.height * Math.abs(scaleY));
      const x = group.x();
      const y = group.y();
      const rotation = group.rotation();

      group.scaleX(1);
      group.scaleY(1);
      shape.points(buildRegularPolygonPoints(width, height, DEFAULT_POLYGON_SIDES));

      options.onNodesVisualPatch?.([
        {
          id,
          patch: { x, y, width, height, rotation, scaleX: 1, scaleY: 1 },
        },
      ]);

      transformer.forceUpdate();
      worldLayer.batchDraw();
      uiLayer.batchDraw();
    }
  });

  function viewportToWorld(point: { x: number; y: number }): { x: number; y: number } {
    const scale = worldGroup.scaleX();
    return {
      x: (point.x - worldGroup.x()) / scale,
      y: (point.y - worldGroup.y()) / scale,
    };
  }

  function clientToWorldPoint(client: { x: number; y: number }): { x: number; y: number } | null {
    if (!Number.isFinite(client.x) || !Number.isFinite(client.y)) return null;
    const rect = content.getBoundingClientRect();
    const viewportPoint = {
      x: client.x - rect.left,
      y: client.y - rect.top,
    };

    if (viewportPoint.x < 0 || viewportPoint.y < 0) return null;
    if (viewportPoint.x > stageSize.width || viewportPoint.y > stageSize.height) return null;

    const worldPoint = viewportToWorld(viewportPoint);
    if (!Number.isFinite(worldPoint.x) || !Number.isFinite(worldPoint.y)) return null;
    return worldPoint;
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

  function resetSelectionGesture(): void {
    selectionPointerStart = null;
    selectionPointerLatest = null;
    selectionOnEmpty = false;
    selectionDragActive = false;
    selectionHitNodeId = null;
    selectionBaseIds = [];
    selectionBaseSet = new Set<string>();

    if (selectionRect.visible()) {
      selectionRect.visible(false);
      uiLayer.batchDraw();
    }
  }

  function resetNodeDragGesture(): void {
    nodeDragPointerStart = null;
    nodeDragPointerLatest = null;
    nodeDragActive = false;
    nodeDragHitNodeId = null;
    nodeDragTargetIds = [];
  }

  function isTransformerHit(hit: Konva.Node | null): boolean {
    let node: Konva.Node | null = hit;
    while (node) {
      if (node === transformer) return true;
      node = node.getParent();
    }
    return false;
  }

  function resolveNodeIdFromHit(hit: Konva.Node | null): string | null {
    let node: Konva.Node | null = hit;
    while (node) {
      const id = node.id();
      if (id && nodeIdToRender.has(id)) return id;
      node = node.getParent();
    }
    return null;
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

    if (shouldStartPan) {
      if (event.cancelable) event.preventDefault();

      stage.setPointersPositions(event);
      const pointer = stage.getPointerPosition();
      if (!pointer) return;

      panning = true;
      lastPointerPosition = { x: pointer.x, y: pointer.y };
      updateCursor();
      return;
    }

    if (event.button !== 0) return;
    if (spacePressed) return;

    resetSelectionGesture();
    resetNodeDragGesture();

    stage.setPointersPositions(event);
    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    const hit = stage.getIntersection(pointer);
    if (isTransformerHit(hit)) return;

    if (event.cancelable) event.preventDefault();

    selectionPointerStart = { x: pointer.x, y: pointer.y };
    selectionPointerLatest = selectionPointerStart;

    const hitId = resolveNodeIdFromHit(hit);
    selectionHitNodeId = hitId;
    selectionOnEmpty = selectionHitNodeId === null;

    if (selectionHitNodeId) {
      nodeDragPointerStart = { x: pointer.x, y: pointer.y };
      nodeDragPointerLatest = nodeDragPointerStart;
      nodeDragHitNodeId = selectionHitNodeId;
      nodeDragActive = false;
    }

    if (selectionOnEmpty) {
      selectionBaseIds = event.shiftKey ? [...selectedNodeIds] : [];
      selectionBaseSet = new Set(selectionBaseIds);

      if (!event.shiftKey) {
        requestSelectionChange([]);
      }
    }
  }

  function onMouseMove(event: MouseEvent): void {
    if (panning && lastPointerPosition) {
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
      return;
    }

    if (!nodeDragPointerStart || !nodeDragPointerLatest || !nodeDragHitNodeId) return;
    if (event.cancelable) event.preventDefault();

    stage.setPointersPositions(event);
    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    const deltaViewportX = pointer.x - nodeDragPointerLatest.x;
    const deltaViewportY = pointer.y - nodeDragPointerLatest.y;
    nodeDragPointerLatest = { x: pointer.x, y: pointer.y };

    const movedX = pointer.x - nodeDragPointerStart.x;
    const movedY = pointer.y - nodeDragPointerStart.y;
    const movedDistance = Math.hypot(movedX, movedY);

    if (!nodeDragActive) {
      if (movedDistance < DRAG_THRESHOLD) return;
      nodeDragActive = true;

      if (selectedNodeIds.includes(nodeDragHitNodeId)) {
        nodeDragTargetIds = [...selectedNodeIds];
      } else {
        nodeDragTargetIds = [nodeDragHitNodeId];
        requestSelectionChange([nodeDragHitNodeId]);
      }
    }

    if (nodeDragTargetIds.length === 0) return;

    const scale = worldGroup.scaleX();
    if (!Number.isFinite(scale) || scale === 0) return;

    const deltaWorldX = deltaViewportX / scale;
    const deltaWorldY = deltaViewportY / scale;

    for (const id of nodeDragTargetIds) {
      const render = nodeIdToRender.get(id);
      if (!render) continue;
      const group = render.group;
      group.x(group.x() + deltaWorldX);
      group.y(group.y() + deltaWorldY);
    }

    if (nodeDragTargetIds.length === 1 && transformer.visible()) {
      transformer.forceUpdate();
    }

    worldLayer.batchDraw();
    uiLayer.batchDraw();
  }

  function onMouseUp(event: MouseEvent): void {
    if (panning) {
      if (event.cancelable) event.preventDefault();
      stopPanning();
      return;
    }

    if (nodeDragActive) {
      if (event.cancelable) event.preventDefault();

      const patches: Array<{ id: string; patch: Partial<NodeInstance["visual"]> }> = [];
      for (const id of nodeDragTargetIds) {
        const render = nodeIdToRender.get(id);
        if (!render) continue;

        const x = render.group.x();
        const y = render.group.y();
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        patches.push({ id, patch: { x, y } });
      }

      if (patches.length > 0) options.onNodesVisualPatch?.(patches);

      resetNodeDragGesture();
      resetSelectionGesture();
      return;
    }

    resetNodeDragGesture();

    if (!selectionPointerStart) return;

    if (event.cancelable) event.preventDefault();

    stage.setPointersPositions(event);
    const pointer = stage.getPointerPosition();
    if (pointer) selectionPointerLatest = { x: pointer.x, y: pointer.y };

    if (selectionOnEmpty && selectionPointerLatest) {
      const movedX = selectionPointerLatest.x - selectionPointerStart.x;
      const movedY = selectionPointerLatest.y - selectionPointerStart.y;
      const movedDistance = Math.hypot(movedX, movedY);
      const isDrag = movedDistance >= DRAG_THRESHOLD;

      if (isDrag) {
        const viewportRect = normalizeRect(selectionPointerStart, selectionPointerLatest);
        const worldA = viewportToWorld({ x: viewportRect.x, y: viewportRect.y });
        const worldB = viewportToWorld({
          x: viewportRect.x + viewportRect.width,
          y: viewportRect.y + viewportRect.height,
        });
        const worldRect = normalizeRect(worldA, worldB);

        const hitIds: string[] = [];
        for (const [id, render] of nodeIdToRender) {
          const box = render.group.getClientRect({ relativeTo: worldGroup });
          if (rectsIntersect(box, worldRect)) hitIds.push(id);
        }

        if (event.shiftKey) {
          const next: string[] = [...selectionBaseIds];
          for (const id of hitIds) {
            if (selectionBaseSet.has(id)) continue;
            selectionBaseSet.add(id);
            next.push(id);
          }
          requestSelectionChange(next);
        } else {
          requestSelectionChange(hitIds);
        }
      } else if (!event.shiftKey) {
        requestSelectionChange([]);
      }
    } else if (selectionHitNodeId) {
      if (event.shiftKey) {
        const next = [...selectedNodeIds];
        const index = next.indexOf(selectionHitNodeId);
        if (index >= 0) next.splice(index, 1);
        else next.push(selectionHitNodeId);
        requestSelectionChange(next);
      } else {
        requestSelectionChange([selectionHitNodeId]);
      }
    } else if (!event.shiftKey) {
      requestSelectionChange([]);
    }

    resetSelectionGesture();
  }

  function onSelectionMouseMove(event: MouseEvent): void {
    if (!selectionPointerStart || !selectionOnEmpty) return;
    if (panning) return;

    if (event.cancelable) event.preventDefault();
    stage.setPointersPositions(event);
    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    selectionPointerLatest = { x: pointer.x, y: pointer.y };

    const movedX = selectionPointerLatest.x - selectionPointerStart.x;
    const movedY = selectionPointerLatest.y - selectionPointerStart.y;
    const movedDistance = Math.hypot(movedX, movedY);

    if (!selectionDragActive && movedDistance < DRAG_THRESHOLD) return;

    if (!selectionDragActive) {
      selectionDragActive = true;
      selectionRect.visible(true);
    }

    const rect = normalizeRect(selectionPointerStart, selectionPointerLatest);
    selectionRect.position({ x: rect.x, y: rect.y });
    selectionRect.size({ width: rect.width, height: rect.height });
    uiLayer.batchDraw();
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
  content.addEventListener("mousemove", onSelectionMouseMove);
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
    setNodes,
    setSelection,
    clientToWorldPoint,
    destroy: () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("mouseup", onMouseUp);

      content.removeEventListener("mouseenter", onMouseEnter);
      content.removeEventListener("mouseleave", onMouseLeave);
      content.removeEventListener("contextmenu", onContextMenu);
      content.removeEventListener("mousedown", onMouseDown);
      content.removeEventListener("mousemove", onMouseMove);
      content.removeEventListener("mousemove", onSelectionMouseMove);
      content.removeEventListener("mouseup", onMouseUp);
      content.removeEventListener("wheel", onWheel);

      stage.destroy();
    },
  };
}
