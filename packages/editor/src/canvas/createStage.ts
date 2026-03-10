import Konva from "konva";

import {
  CanvasSizeMode,
  type CanvasConfig,
  type MaterialItem,
  type MaterialRenderType,
  type NodeInstance,
} from "../types/schema";
import {
  EditorMode,
  type EditorMode as EditorModeValue,
  type SnappingConfig,
} from "../types/interaction";
import type { BindingValues } from "../types/runtime";
import { isEditableTarget } from "../utils/dom";
import { isTextNodeType } from "../utils/nodeTypes";
import {
  MIN_NODE_SIZE,
  fallbackRenderTypeForNodeType,
  shouldKeepRatioForRenderType,
} from "../utils/render";

import type { NodeRenderRef, Rect, StageSize } from "./stage/types";
import { clampWorldPosition, getWorldSize, normalizeRect, rectsIntersect } from "./stage/math";
import { createGridShape } from "./stage/grid";
import { createPngExporter } from "./stage/exportPng";
import { createImageCache } from "./stage/imageCache";
import { formatBindingRuntimeText } from "./stage/bindingText";
import { createNodeRenderer } from "./stage/nodeRenderer";
import { resolveSnapOffset, type SnapReferenceRect, type SnapResult } from "./stage/snapping";
import { createTextEditOverlay } from "./stage/textEditOverlay";
import { attachTransformerHandlers } from "./stage/transformerController";

export type { StageSize } from "./stage/types";

export interface CreateStageOptions {
  mode?: EditorModeValue;
  onSelectionChange?: (selectedNodeIds: string[]) => void;
  onNodesVisualPatch?: (
    patches: Array<{ id: string; patch: Partial<NodeInstance["visual"]> }>,
  ) => void;
  onNodeTextPatch?: (payload: { id: string; text: string }) => void;
  resolveMaterialByType?: (type: string) => MaterialItem | null;
}

export interface ExportPngOptions {
  pixelRatio: number;
}

export interface StageHandle {
  stage: Konva.Stage;
  setMode: (mode: EditorModeValue) => void;
  setSize: (size: StageSize) => void;
  setCanvasConfig: (canvas: CanvasConfig) => void;
  setSnappingConfig: (config: SnappingConfig) => void;
  setNodes: (nodes: NodeInstance[]) => void;
  setSelection: (selectedNodeIds: string[]) => void;
  setBindingValues: (bindingValues: BindingValues) => void;
  clientToWorldPoint: (client: { x: number; y: number }) => { x: number; y: number } | null;
  zoomBy: (multiplier: number) => void;
  resetView: () => void;
  fitToWorld: () => void;
  exportPng: (options: ExportPngOptions) => Promise<Blob>;
  destroy: () => void;
}

const MIN_ZOOM_SCALE = 0.1;
const MAX_ZOOM_SCALE = 5;
const ZOOM_SCALE_BY = 1.05;
const DEFAULT_POLYGON_SIDES = 6;
const DEFAULT_TEXT_FONT_SIZE = 22;
const DEFAULT_TEXT_FILL = "#0f172a";
const MIN_TEXT_BOX_SIZE = 24;
const DEFAULT_SNAPPING_THRESHOLD_PX = 6;

interface DragStartPosition {
  x: number;
  y: number;
}

interface DragSession {
  startPointer: { x: number; y: number };
  targetIds: string[];
  startPositionsById: Map<string, DragStartPosition>;
  startRectsById: Map<string, Rect>;
  combinedStartRect: Rect;
  referenceRects: SnapReferenceRect[];
}

function clampZoomScale(value: number): number {
  return Math.min(MAX_ZOOM_SCALE, Math.max(MIN_ZOOM_SCALE, value));
}

function normalizeSnappingConfig(config: SnappingConfig): SnappingConfig {
  const nextThresholdPx = Number.isFinite(config.thresholdPx)
    ? Math.min(Math.max(Math.trunc(config.thresholdPx), 1), 32)
    : DEFAULT_SNAPPING_THRESHOLD_PX;

  return {
    enabled: config.enabled === true,
    thresholdPx: nextThresholdPx,
  };
}

function isValidRect(rect: Rect | null): rect is Rect {
  return (
    rect !== null &&
    Number.isFinite(rect.x) &&
    Number.isFinite(rect.y) &&
    Number.isFinite(rect.width) &&
    Number.isFinite(rect.height) &&
    rect.width >= 0 &&
    rect.height >= 0
  );
}

function unionRects(rects: Rect[]): Rect | null {
  const first = rects[0];
  if (!first) return null;

  let minX = first.x;
  let minY = first.y;
  let maxX = first.x + first.width;
  let maxY = first.y + first.height;

  for (const rect of rects.slice(1)) {
    minX = Math.min(minX, rect.x);
    minY = Math.min(minY, rect.y);
    maxX = Math.max(maxX, rect.x + rect.width);
    maxY = Math.max(maxY, rect.y + rect.height);
  }

  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

export function createStage(
  container: HTMLDivElement,
  options: CreateStageOptions = {},
): StageHandle {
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
  let snappingConfig: SnappingConfig = {
    enabled: false,
    thresholdPx: DEFAULT_SNAPPING_THRESHOLD_PX,
  };

  let worldSize: StageSize = getWorldSize(canvasConfig, stageSize);
  let mode: EditorModeValue = options.mode ?? EditorMode.EDIT;
  let bindingValues: BindingValues = {};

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

  const verticalGuideLine = new Konva.Line({
    points: [0, 0, 0, 0],
    visible: false,
    listening: false,
    stroke: "#2563eb",
    strokeWidth: 1,
    opacity: 0.9,
  });
  uiLayer.add(verticalGuideLine);

  const horizontalGuideLine = new Konva.Line({
    points: [0, 0, 0, 0],
    visible: false,
    listening: false,
    stroke: "#2563eb",
    strokeWidth: 1,
    opacity: 0.9,
  });
  uiLayer.add(horizontalGuideLine);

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
  let nodeDragSession: DragSession | null = null;

  const content = stage.getContent();

  const imageCache = createImageCache();
  let stageDestroyed = false;

  grid.setWorldSize(worldSize);
  grid.setViewTransform({ scale: worldGroup.scaleX(), position: worldGroup.position() });

  function isEditMode(): boolean {
    return mode === EditorMode.EDIT;
  }

  function updateCursor(): void {
    if (!isMouseOver) {
      content.style.cursor = "default";
      return;
    }

    if (textEditOverlay.isActive()) {
      content.style.cursor = "text";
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
    grid.setWorldSize(worldSize);
  }

  function syncGridViewTransform(): void {
    grid.setViewTransform({
      scale: worldGroup.scaleX(),
      position: worldGroup.position(),
    });
  }

  function applySelection(nextSelectedNodeIds: string[]): void {
    const set = new Set(nextSelectedNodeIds);
    for (const [id, render] of nodeIdToRender) {
      const selected = set.has(id);
      render.selectionOutline.visible(selected);
    }
    worldLayer.batchDraw();
  }

  function detachTransformer(): void {
    if (transformer.nodes().length === 0 && !transformer.visible()) return;
    transformer.nodes([]);
    transformer.visible(false);
    uiLayer.batchDraw();
  }

  function resolveMaterialForNodeType(nodeType: string): MaterialItem | null {
    return options.resolveMaterialByType?.(nodeType) ?? null;
  }

  function resolveRenderTypeForNodeType(nodeType: string): MaterialRenderType | null {
    const material = resolveMaterialForNodeType(nodeType);
    if (material) return material.defaultVisual.renderType;
    return fallbackRenderTypeForNodeType(nodeType);
  }

  function resolveSrcForNodeType(nodeType: string): string | null {
    const material = resolveMaterialForNodeType(nodeType);
    const src = material?.defaultVisual.src;
    if (typeof src !== "string" || src.length === 0) return null;
    return src;
  }

  function applyTransformerForSelection(): void {
    if (!isEditMode()) {
      detachTransformer();
      return;
    }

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

    if (!model.visual.visible) {
      detachTransformer();
      return;
    }

    const renderType = resolveRenderTypeForNodeType(model.type);
    transformer.keepRatio(shouldKeepRatioForRenderType(renderType));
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
    if (!isEditMode()) return;
    options.onSelectionChange?.(nextSelectedNodeIds);
    setSelection(nextSelectedNodeIds);
  }

  const nodeRenderer = createNodeRenderer({
    resolveRenderTypeForNodeType,
    resolveSrcForNodeType,
    getCachedImage: imageCache.getCachedImage,
    loadHtmlImage: imageCache.loadHtmlImage,
    isStageDestroyed: () => stageDestroyed,
    requestWorldDraw: () => worldLayer.batchDraw(),
    defaultPolygonSides: DEFAULT_POLYGON_SIDES,
    defaultTextFontSize: DEFAULT_TEXT_FONT_SIZE,
    defaultTextFill: DEFAULT_TEXT_FILL,
  });

  const textEditOverlay = createTextEditOverlay({
    content,
    minTextBoxSize: MIN_TEXT_BOX_SIZE,
    defaultTextFill: DEFAULT_TEXT_FILL,
    getNodeRender: (nodeId) => nodeIdToRender.get(nodeId),
    getNodeModel: (nodeId) => nodeIdToNode.get(nodeId),
    getTextContent: nodeRenderer.getTextContentFromNode,
    onNodeTextPatch: options.onNodeTextPatch,
    updateCursor,
    requestWorldDraw: () => worldLayer.batchDraw(),
    requestUiDraw: () => uiLayer.batchDraw(),
  });

  function refreshBindingTexts(): void {
    for (const [nodeId, render] of nodeIdToRender) {
      const node = nodeIdToNode.get(nodeId);
      if (!node) continue;

      const deviceId = node.businessData.deviceInfo.deviceId;
      for (const bindingRef of render.bindingTextRefs) {
        bindingRef.textShape.text(
          formatBindingRuntimeText({
            mode,
            deviceId,
            binding: bindingRef.binding,
            bindingValues,
          }),
        );
      }
    }

    worldLayer.batchDraw();
  }

  function setBindingValues(nextBindingValues: BindingValues): void {
    bindingValues = nextBindingValues;
    refreshBindingTexts();
  }

  function setNodes(nodes: NodeInstance[]): void {
    textEditOverlay.finish({ commit: false });
    hideSnapGuides();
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
      const render = nodeRenderer.createNodeRenderForNode(node);
      if (!render) continue;
      render.group.id(node.id);
      nodesGroup.add(render.group);
      nodeIdToRender.set(node.id, render);
      nodeIdToNode.set(node.id, node);
    }

    applySelection(selectedNodeIds);
    applyTransformerForSelection();
    refreshBindingTexts();
    worldLayer.batchDraw();
  }

  attachTransformerHandlers({
    transformer,
    nodeIdToRender,
    nodeIdToNode,
    resolveRenderTypeForNodeType,
    minNodeSize: MIN_NODE_SIZE,
    defaultPolygonSides: DEFAULT_POLYGON_SIDES,
    onNodesVisualPatch: options.onNodesVisualPatch,
    requestWorldDraw: () => worldLayer.batchDraw(),
    requestUiDraw: () => uiLayer.batchDraw(),
  });

  function viewportToWorld(point: { x: number; y: number }): { x: number; y: number } {
    const scale = worldGroup.scaleX();
    return {
      x: (point.x - worldGroup.x()) / scale,
      y: (point.y - worldGroup.y()) / scale,
    };
  }

  function worldToViewportX(worldX: number): number {
    return worldGroup.x() + worldX * worldGroup.scaleX();
  }

  function worldToViewportY(worldY: number): number {
    return worldGroup.y() + worldY * worldGroup.scaleY();
  }

  function hideSnapGuides(): void {
    let changed = false;

    if (verticalGuideLine.visible()) {
      verticalGuideLine.visible(false);
      changed = true;
    }

    if (horizontalGuideLine.visible()) {
      horizontalGuideLine.visible(false);
      changed = true;
    }

    if (changed) uiLayer.batchDraw();
  }

  function renderSnapGuides(snap: SnapResult): void {
    let changed = false;

    if (snap.matchX) {
      const x = worldToViewportX(snap.matchX.guide);
      verticalGuideLine.points([x, 0, x, stageSize.height]);
      verticalGuideLine.visible(true);
      changed = true;
    } else if (verticalGuideLine.visible()) {
      verticalGuideLine.visible(false);
      changed = true;
    }

    if (snap.matchY) {
      const y = worldToViewportY(snap.matchY.guide);
      horizontalGuideLine.points([0, y, stageSize.width, y]);
      horizontalGuideLine.visible(true);
      changed = true;
    } else if (horizontalGuideLine.visible()) {
      horizontalGuideLine.visible(false);
      changed = true;
    }

    if (changed) uiLayer.batchDraw();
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

  function resolveViewTransform(params: {
    scale: number;
    position: { x: number; y: number };
  }): { scale: number; position: { x: number; y: number } } | null {
    if (!Number.isFinite(params.scale) || params.scale <= 0) return null;
    if (!Number.isFinite(params.position.x) || !Number.isFinite(params.position.y)) return null;

    const nextScale = clampZoomScale(params.scale);
    const nextPosition = clampWorldPosition({
      viewport: stageSize,
      world: worldSize,
      scale: nextScale,
      position: params.position,
    });

    return { scale: nextScale, position: nextPosition };
  }

  function applyViewTransform(params: { scale: number; position: { x: number; y: number } }): void {
    const next = resolveViewTransform(params);
    if (!next) return;

    worldGroup.scale({ x: next.scale, y: next.scale });
    worldGroup.position(next.position);
    syncGridViewTransform();
    gridLayer.batchDraw();
    worldLayer.batchDraw();
  }

  function zoomAroundViewportPoint(params: {
    anchor: { x: number; y: number };
    multiplier: number;
  }): void {
    const { anchor, multiplier } = params;
    if (!Number.isFinite(multiplier) || multiplier <= 0) return;
    if (!Number.isFinite(anchor.x) || !Number.isFinite(anchor.y)) return;

    const oldScale = worldGroup.scaleX();
    if (!Number.isFinite(oldScale) || oldScale <= 0) return;

    const nextScale = clampZoomScale(oldScale * multiplier);
    if (nextScale === oldScale) return;

    const worldPoint = {
      x: (anchor.x - worldGroup.x()) / oldScale,
      y: (anchor.y - worldGroup.y()) / oldScale,
    };

    const rawNextPos = {
      x: anchor.x - worldPoint.x * nextScale,
      y: anchor.y - worldPoint.y * nextScale,
    };

    applyViewTransform({ scale: nextScale, position: rawNextPos });
  }

  function clampWorldGroupPosition(): void {
    const next = resolveViewTransform({
      scale: worldGroup.scaleX(),
      position: worldGroup.position(),
    });
    if (!next) return;

    worldGroup.scale({ x: next.scale, y: next.scale });
    worldGroup.position(next.position);
    syncGridViewTransform();
  }

  function zoomBy(multiplier: number): void {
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
    nodeDragSession = null;
    hideSnapGuides();
  }

  function getPrimaryShapeRect(render: NodeRenderRef): Rect | null {
    const rect = render.primaryShape.getClientRect({ relativeTo: worldGroup });
    return isValidRect(rect) ? rect : null;
  }

  function createDragSession(
    startPointer: { x: number; y: number },
    targetIds: string[],
  ): DragSession | null {
    const startPositionsById = new Map<string, DragStartPosition>();
    const startRectsById = new Map<string, Rect>();
    const referenceRects: SnapReferenceRect[] = [];
    const visibleTargetRects: Rect[] = [];
    const targetIdSet = new Set(targetIds);

    for (const id of targetIds) {
      const render = nodeIdToRender.get(id);
      if (!render) continue;

      const x = render.group.x();
      const y = render.group.y();
      if (Number.isFinite(x) && Number.isFinite(y)) {
        startPositionsById.set(id, { x, y });
      }

      const model = nodeIdToNode.get(id);
      if (!model || !model.visual.visible) continue;

      const rect = getPrimaryShapeRect(render);
      if (!rect) continue;
      startRectsById.set(id, rect);
      visibleTargetRects.push(rect);
    }

    const combinedStartRect = unionRects(visibleTargetRects);
    if (!combinedStartRect) return null;

    for (const [id, render] of nodeIdToRender) {
      if (targetIdSet.has(id)) continue;

      const model = nodeIdToNode.get(id);
      if (!model || !model.visual.visible) continue;

      const rect = getPrimaryShapeRect(render);
      if (!rect) continue;
      referenceRects.push({ id, rect });
    }

    return {
      startPointer,
      targetIds,
      startPositionsById,
      startRectsById,
      combinedStartRect,
      referenceRects,
    };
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
    if (textEditOverlay.isActive()) return;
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
    if (!isEditMode()) return;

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
      syncGridViewTransform();
      gridLayer.batchDraw();
      worldLayer.batchDraw();
      return;
    }

    if (!isEditMode()) return;
    if (!nodeDragPointerStart || !nodeDragPointerLatest || !nodeDragHitNodeId) return;
    if (event.cancelable) event.preventDefault();

    stage.setPointersPositions(event);
    const pointer = stage.getPointerPosition();
    if (!pointer) return;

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

      nodeDragSession = createDragSession(
        { x: nodeDragPointerStart.x, y: nodeDragPointerStart.y },
        nodeDragTargetIds,
      );
    }

    if (nodeDragTargetIds.length === 0) return;
    if (!nodeDragSession) return;

    const scale = worldGroup.scaleX();
    if (!Number.isFinite(scale) || scale === 0) return;

    const rawDx = (pointer.x - nodeDragSession.startPointer.x) / scale;
    const rawDy = (pointer.y - nodeDragSession.startPointer.y) / scale;

    const dragRect: Rect = {
      x: nodeDragSession.combinedStartRect.x + rawDx,
      y: nodeDragSession.combinedStartRect.y + rawDy,
      width: nodeDragSession.combinedStartRect.width,
      height: nodeDragSession.combinedStartRect.height,
    };

    const thresholdWorld = snappingConfig.thresholdPx / scale;
    const snap = snappingConfig.enabled
      ? resolveSnapOffset({
          dragRect,
          referenceRects: nodeDragSession.referenceRects,
          gridSize: canvasConfig.grid.enabled ? canvasConfig.grid.size : null,
          thresholdWorld,
        })
      : { dx: 0, dy: 0, matchX: null, matchY: null };

    const nextDx = rawDx + snap.dx;
    const nextDy = rawDy + snap.dy;

    for (const id of nodeDragTargetIds) {
      const render = nodeIdToRender.get(id);
      if (!render) continue;

      const startPosition = nodeDragSession.startPositionsById.get(id);
      if (!startPosition) continue;

      render.group.position({
        x: startPosition.x + nextDx,
        y: startPosition.y + nextDy,
      });
    }

    if (nodeDragTargetIds.length === 1 && transformer.visible()) {
      transformer.forceUpdate();
    }

    if (snappingConfig.enabled) renderSnapGuides(snap);
    else hideSnapGuides();

    worldLayer.batchDraw();
    if (!snappingConfig.enabled) uiLayer.batchDraw();
  }

  function onMouseUp(event: MouseEvent): void {
    if (panning) {
      if (event.cancelable) event.preventDefault();
      stopPanning();
      return;
    }

    if (!isEditMode()) {
      resetNodeDragGesture();
      resetSelectionGesture();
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

  function onDoubleClick(event: MouseEvent): void {
    if (!isEditMode()) return;
    if (panning) return;
    if (event.button !== 0) return;
    if (textEditOverlay.isActive()) return;

    stage.setPointersPositions(event);
    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    const hit = stage.getIntersection(pointer);
    if (isTransformerHit(hit)) return;

    const nodeId = resolveNodeIdFromHit(hit);
    if (!nodeId) return;

    const model = nodeIdToNode.get(nodeId);
    if (!model || !isTextNodeType(model.type)) return;

    if (event.cancelable) event.preventDefault();
    requestSelectionChange([nodeId]);
    textEditOverlay.start(nodeId);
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
    if (textEditOverlay.isActive()) return;
    if (event.ctrlKey) return;
    if (event.cancelable) event.preventDefault();

    stage.setPointersPositions(event);
    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    zoomAroundViewportPoint({
      anchor: pointer,
      multiplier: event.deltaY < 0 ? ZOOM_SCALE_BY : 1 / ZOOM_SCALE_BY,
    });
  }

  content.addEventListener("mouseenter", onMouseEnter);
  content.addEventListener("mouseleave", onMouseLeave);
  content.addEventListener("contextmenu", onContextMenu);
  content.addEventListener("mousedown", onMouseDown);
  content.addEventListener("mousemove", onMouseMove);
  content.addEventListener("mousemove", onSelectionMouseMove);
  content.addEventListener("mouseup", onMouseUp);
  content.addEventListener("dblclick", onDoubleClick);
  content.addEventListener("wheel", onWheel, { passive: false });

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("mouseup", onMouseUp);

  function setMode(nextMode: EditorModeValue): void {
    if (nextMode === mode) return;
    mode = nextMode;

    textEditOverlay.finish({ commit: false });
    resetNodeDragGesture();
    resetSelectionGesture();
    detachTransformer();

    applySelection(mode === EditorMode.DISPLAY ? [] : selectedNodeIds);
    applyTransformerForSelection();
    refreshBindingTexts();
    worldLayer.batchDraw();
    uiLayer.batchDraw();
    updateCursor();
  }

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
    gridLayer.batchDraw();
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

  function setSnappingConfig(config: SnappingConfig): void {
    snappingConfig = normalizeSnappingConfig(config);
  }

  const pngExporter = createPngExporter({
    stage,
    background,
    worldGroup,
    worldBoundsRect,
    selectionRect,
    verticalGuideLine,
    horizontalGuideLine,
    transformer,
    nodeIdToRender,
    getStageSize: () => stageSize,
    setStageSize: (size) => {
      stageSize = size;
    },
    getWorldSize: () => worldSize,
    getSelectedNodeIds: () => selectedNodeIds,
    applySelection,
    applyTransformerForSelection,
    textEditOverlay,
    onNodeTextPatch: options.onNodeTextPatch,
  });

  stage.batchDraw();

  return {
    stage,
    setMode,
    setSize,
    setCanvasConfig,
    setSnappingConfig,
    setNodes,
    setSelection,
    setBindingValues,
    clientToWorldPoint,
    zoomBy,
    resetView,
    fitToWorld,
    exportPng: pngExporter.exportPng,
    destroy: () => {
      stageDestroyed = true;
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
      content.removeEventListener("dblclick", onDoubleClick);
      content.removeEventListener("wheel", onWheel);

      hideSnapGuides();
      textEditOverlay.finish({ commit: false });
      stage.destroy();
    },
  };
}
