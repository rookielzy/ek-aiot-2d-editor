import Konva from "konva";

import {
  CanvasSizeMode,
  type CanvasConfig,
  type MaterialItem,
  type MaterialRenderType,
  type NodeInstance,
  type PipePoint,
} from "../types/schema";
import {
  EditorMode,
  EditorTool,
  type EditorMode as EditorModeValue,
  type EditorTool as EditorToolValue,
  type SnappingConfig,
} from "../types/interaction";
import type { BindingRuntimeValue, BindingValues } from "../types/runtime";
import { isEditableTarget } from "../utils/dom";
import { isTextNodeType } from "../utils/nodeTypes";
import {
  MIN_NODE_SIZE,
  fallbackRenderTypeForNodeType,
  shouldKeepRatioForRenderType,
} from "../utils/render";
import { normalizePipeWorldPoints } from "../stores/editor/pipe";

import type { NodeRenderRef, Rect, StageSize, StageUiMessages, StageUiTheme } from "./stage/types";
import {
  buildRegularPolygonPoints,
  clampWorldPosition,
  getWorldSize,
  normalizeRect,
  rectsIntersect,
  resolvePipeArrowSize,
} from "./stage/math";
import { createGridShape } from "./stage/grid";
import { createPngExporter } from "./stage/exportPng";
import { createImageCache } from "./stage/imageCache";
import { buildBindingKey, formatBindingRuntimeText } from "./stage/bindingText";
import { createNodeRenderer } from "./stage/nodeRenderer";
import { resolveSnapOffset, type SnapReferenceRect, type SnapResult } from "./stage/snapping";
import { createTextEditOverlay } from "./stage/textEditOverlay";
import { attachTransformerHandlers } from "./stage/transformerController";
import {
  applyCornerDrag,
  canRemoveDoglegAtSegment,
  getSegmentKind,
  getNearestOrthogonalSegment,
  getNearestPolylineSegment,
  insertDoglegAtSegment,
  isOrthogonalCorner,
  isOrthogonalPolyline,
  removeDoglegAtSegment,
  type SegmentKind,
} from "./stage/pipeVertexEdit";

export type { StageSize } from "./stage/types";

export interface CreateStageOptions {
  mode?: EditorModeValue;
  uiTheme?: StageUiTheme;
  uiMessages?: StageUiMessages;
  onSelectionChange?: (selectedNodeIds: string[]) => void;
  onNodesVisualPatch?: (
    patches: Array<{ id: string; patch: Partial<NodeInstance["visual"]> }>,
  ) => void;
  onNodeTextPatch?: (payload: { id: string; text: string }) => void;
  onPipeDrawCommit?: (payload: { pointsWorld: PipePoint[] }) => void;
  onPipeEditCommit?: (payload: { id: string; pointsWorld: PipePoint[] }) => void;
  onToolRequest?: (tool: EditorToolValue) => void;
  resolveMaterialByType?: (type: string) => MaterialItem | null;
}

export interface ExportPngOptions {
  pixelRatio: number;
}

export interface StageHandle {
  stage: Konva.Stage;
  setMode: (mode: EditorModeValue) => void;
  setTool: (tool: EditorToolValue) => void;
  setSize: (size: StageSize) => void;
  setCanvasConfig: (canvas: CanvasConfig) => void;
  setSnappingConfig: (config: SnappingConfig) => void;
  setNodes: (nodes: NodeInstance[]) => void;
  setSelection: (selectedNodeIds: string[]) => void;
  setBindingValues: (bindingValues: BindingValues) => void;
  setUiTheme: (theme: StageUiTheme) => void;
  setUiMessages: (messages: StageUiMessages) => void;
  refreshMaterialDependentNodes: () => void;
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
const PIPE_FLOW_OVERLAY_DASH = [14, 10];
const PIPE_FLOW_OVERLAY_COLOR = "#22c55e";
const PIPE_FLOW_OVERLAY_OPACITY = 0.9;
const PIPE_FLOW_DEFAULT_SPEED_PX_PER_S = 120;
const PIPE_FLOW_SPEED_MAX_PX_PER_S = 2000;
const PIPE_FLOW_MAX_DELTA_MS = 50;
const PIPE_FLOW_OVERLAY_DASH_TOTAL = PIPE_FLOW_OVERLAY_DASH.reduce((sum, value) => sum + value, 0);
const NODE_BLINK_PERIOD_MS = 800;
const NODE_BLINK_HALF_PERIOD_MS = NODE_BLINK_PERIOD_MS / 2;

const EMPTY_SNAP: SnapResult = { dx: 0, dy: 0, matchX: null, matchY: null };
const TRANSPARENT_FILL = "rgba(0,0,0,0)";

const DEFAULT_STAGE_UI_THEME: StageUiTheme = {
  accent: "#2563eb",
  accentSoftFill: "rgba(37, 99, 235, 0.12)",
  borderMuted: "#94a3b8",
  overlaySurface: "#ffffff",
  overlayText: "#0f172a",
  placeholderFill: "#f1f5f9",
  warning: "#d97706",
  worldBoundsStroke: "#94a3b8",
};

const DEFAULT_STAGE_UI_MESSAGES: StageUiMessages = {
  textSingleFallback: "单行文本",
  textMultiFallback: "多行文本\n双击编辑",
  materialWarning: {
    title: "物料缺失",
    typePrefix: "type",
  },
  exportPng: {
    blobFailed: "无法生成图片（可能跨域资源导致画布被污染）",
    invalidCanvasSize: "画布尺寸非法",
    canvasTooLarge: "画布过大或倍率过高",
    corsRequired: "图片包含跨域资源，需配置 CORS",
    unknownDetail: "发生未知导出错误",
  },
};

let stageSeq = 0;
let activeStageId = 0;

function nextStageId(): number {
  stageSeq += 1;
  return stageSeq;
}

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

type PipeVertexDragState =
  | {
      kind: "orthogonal-corner";
      nodeId: string;
      pointIndex: number;
      startPointerWorld: PipePoint;
      pointerWorldLatest: PipePoint;
      startPointsWorld: PipePoint[];
      prevSeg: SegmentKind;
      nextSeg: SegmentKind;
      referenceRects: SnapReferenceRect[];
    }
  | {
      kind: "polyline-point";
      nodeId: string;
      pointIndex: number;
      startPointerWorld: PipePoint;
      pointerWorldLatest: PipePoint;
      startPointsWorld: PipePoint[];
      referenceRects: SnapReferenceRect[];
    };

interface OrderedNodeItem {
  node: NodeInstance;
  index: number;
}

function buildOrderedNodeItems(nodes: NodeInstance[]): OrderedNodeItem[] {
  const withIndex = nodes.map((node, index) => ({ node, index }));
  withIndex.sort((a, b) => {
    const diff = a.node.visual.zIndex - b.node.visual.zIndex;
    if (diff !== 0) return diff;
    return a.index - b.index;
  });
  return withIndex;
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
  const stageId = nextStageId();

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
  let tool: EditorToolValue = EditorTool.SELECT;
  let bindingValues: BindingValues = {};
  let stageUiTheme: StageUiTheme = options.uiTheme ?? DEFAULT_STAGE_UI_THEME;
  let stageUiMessages: StageUiMessages = options.uiMessages ?? DEFAULT_STAGE_UI_MESSAGES;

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
    stroke: stageUiTheme.worldBoundsStroke,
    strokeWidth: 1,
    strokeScaleEnabled: false,
    dash: [6, 4],
    opacity: 0.9,
  });

  worldGroup.add(worldBoundsRect);

  const nodesGroup = new Konva.Group();
  worldGroup.add(nodesGroup);

  const pipeDraftLine = new Konva.Line({
    x: 0,
    y: 0,
    points: [],
    stroke: stageUiTheme.accent,
    strokeWidth: 2,
    lineJoin: "round",
    lineCap: "round",
    dash: [8, 6],
    opacity: 0.9,
    visible: false,
    listening: false,
  });
  worldGroup.add(pipeDraftLine);

  worldLayer.add(worldGroup);

  const selectionRect = new Konva.Rect({
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    listening: false,
    visible: false,
    stroke: stageUiTheme.accent,
    strokeWidth: 1,
    strokeScaleEnabled: false,
    dash: [6, 4],
    fill: stageUiTheme.accentSoftFill,
  });
  uiLayer.add(selectionRect);

  const verticalGuideLine = new Konva.Line({
    points: [0, 0, 0, 0],
    visible: false,
    listening: false,
    stroke: stageUiTheme.accent,
    strokeWidth: 1,
    opacity: 0.9,
  });
  uiLayer.add(verticalGuideLine);

  const horizontalGuideLine = new Konva.Line({
    points: [0, 0, 0, 0],
    visible: false,
    listening: false,
    stroke: stageUiTheme.accent,
    strokeWidth: 1,
    opacity: 0.9,
  });
  uiLayer.add(horizontalGuideLine);

  const transformer = new Konva.Transformer({
    rotateEnabled: true,
    resizeEnabled: true,
    flipEnabled: false,
    keepRatio: false,
    borderStroke: stageUiTheme.accent,
    borderStrokeWidth: 1,
    anchorFill: stageUiTheme.overlaySurface,
    anchorStroke: stageUiTheme.accent,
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

  type PipeDraftConstraint = "orthogonal" | "free";

  let selectedNodeIds: string[] = [];
  let pipeDraftPointsWorld: PipePoint[] = [];
  let pipeDraftPointerWorldLatest: PipePoint | null = null;
  let pipeDraftReferenceRects: SnapReferenceRect[] = [];
  let pipeDraftReferenceDirty = true;
  const PIPE_VERTEX_HANDLE_RADIUS = 6;

  let pipeVertexHandleNodeId: string | null = null;
  const pipeVertexHandles: Konva.Circle[] = [];
  const pipeVertexHandlePointIndices: number[] = [];
  let pipeVertexDrag: PipeVertexDragState | null = null;

  let nodesState: NodeInstance[] = [];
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
  let flowRaf = 0;
  let flowLastTs = 0;
  type FlowDirection = -1 | 1;
  type FlowMovement = { direction: FlowDirection; speedPxPerS: number };
  const movingFlowOverlays = new Map<Konva.Line, FlowMovement>();

  let blinkInterval = 0;
  let blinkPhaseOn = true;
  type BlinkState = { baseOpacity: number; dimFactor: number };
  const blinkingGroups = new Map<Konva.Group, BlinkState>();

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

    if (isEditMode() && tool === EditorTool.DRAW_PIPE) {
      content.style.cursor = "crosshair";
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
    if (renderType === "pipe_path") {
      detachTransformer();
      return;
    }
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
    syncPipeVertexHandles();
  }

  function requestSelectionChange(nextSelectedNodeIds: string[]): void {
    if (!isEditMode()) return;
    if (tool === EditorTool.DRAW_PIPE) return;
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
    getUiTheme: () => stageUiTheme,
    getUiMessages: () => stageUiMessages,
    pipeFlowOverlayDash: PIPE_FLOW_OVERLAY_DASH,
    pipeFlowOverlayColor: PIPE_FLOW_OVERLAY_COLOR,
    pipeFlowOverlayOpacity: PIPE_FLOW_OVERLAY_OPACITY,
  });

  const textEditOverlay = createTextEditOverlay({
    content,
    minTextBoxSize: MIN_TEXT_BOX_SIZE,
    defaultTextFill: DEFAULT_TEXT_FILL,
    getNodeRender: (nodeId) => nodeIdToRender.get(nodeId),
    getNodeModel: (nodeId) => nodeIdToNode.get(nodeId),
    getTextContent: nodeRenderer.getTextContentFromNode,
    getUiTheme: () => stageUiTheme,
    onNodeTextPatch: options.onNodeTextPatch,
    updateCursor,
    requestWorldDraw: () => worldLayer.batchDraw(),
    requestUiDraw: () => uiLayer.batchDraw(),
  });

  function refreshTextNodeFallbacks(): void {
    const activeNodeId = textEditOverlay.getActiveNodeId();
    let changed = false;

    for (const [nodeId, render] of nodeIdToRender) {
      if (nodeId === activeNodeId) continue;
      if (!(render.primaryShape instanceof Konva.Text)) continue;

      const node = nodeIdToNode.get(nodeId);
      if (!node) continue;

      render.primaryShape.text(nodeRenderer.getTextContentFromNode(node));
      changed = true;
    }

    if (changed) worldLayer.batchDraw();
  }

  function refreshMissingMaterialWarnings(): void {
    let changed = false;

    for (const [nodeId, render] of nodeIdToRender) {
      const warningText = render.materialWarningText;
      if (!(warningText instanceof Konva.Text)) continue;

      const node = nodeIdToNode.get(nodeId);
      if (!node) continue;

      warningText.text(
        `${stageUiMessages.materialWarning.title}\n${stageUiMessages.materialWarning.typePrefix}: ${node.type}`,
      );
      changed = true;
    }

    if (changed) worldLayer.batchDraw();
  }

  function applyPipeVertexHandleTheme(): void {
    for (const handle of pipeVertexHandles) {
      handle.fill(stageUiTheme.overlaySurface);
      handle.stroke(stageUiTheme.accent);
    }
  }

  function applyThemeToStageHelpers(): void {
    worldBoundsRect.stroke(stageUiTheme.worldBoundsStroke);
    pipeDraftLine.stroke(stageUiTheme.accent);
    selectionRect.stroke(stageUiTheme.accent);
    selectionRect.fill(stageUiTheme.accentSoftFill);
    verticalGuideLine.stroke(stageUiTheme.accent);
    horizontalGuideLine.stroke(stageUiTheme.accent);
    transformer.borderStroke(stageUiTheme.accent);
    transformer.anchorFill(stageUiTheme.overlaySurface);
    transformer.anchorStroke(stageUiTheme.accent);
    applyPipeVertexHandleTheme();
  }

  function applyThemeToNodeHelperArtifacts(): void {
    for (const render of nodeIdToRender.values()) {
      render.selectionOutline.stroke(stageUiTheme.accent);

      const placeholder = render.placeholderShape;
      if (
        placeholder instanceof Konva.Rect &&
        placeholder.fillEnabled() &&
        placeholder.fill() !== TRANSPARENT_FILL
      ) {
        placeholder.fill(stageUiTheme.placeholderFill);
      }

      const materialWarningFrame = render.materialWarningFrame;
      if (materialWarningFrame instanceof Konva.Rect) {
        materialWarningFrame.fill(stageUiTheme.placeholderFill);
        materialWarningFrame.stroke(stageUiTheme.warning);
      }

      const materialWarningText = render.materialWarningText;
      if (materialWarningText instanceof Konva.Text) {
        materialWarningText.fill(stageUiTheme.warning);
      }

      const statusFillRect = render.statusFillRect;
      if (statusFillRect instanceof Konva.Rect && !statusFillRect.visible()) {
        statusFillRect.fill(stageUiTheme.overlayText);
      }

      const statusStrokeRect = render.statusStrokeRect;
      if (statusStrokeRect instanceof Konva.Rect && !statusStrokeRect.visible()) {
        statusStrokeRect.stroke(stageUiTheme.overlayText);
      }
    }
  }

  function applyUiTheme(): void {
    applyThemeToStageHelpers();
    applyThemeToNodeHelperArtifacts();
    textEditOverlay.refreshTheme();
    worldLayer.batchDraw();
    uiLayer.batchDraw();
  }

  function createRenderForNode(node: NodeInstance): NodeRenderRef | null {
    const render = nodeRenderer.createNodeRenderForNode(node);
    if (!render) return null;
    render.group.id(node.id);
    return render;
  }

  function mountNodeRender(node: NodeInstance, index: number): void {
    const render = createRenderForNode(node);
    if (!render) return;
    nodesGroup.add(render.group);
    render.group.zIndex(index);
    nodeIdToRender.set(node.id, render);
    nodeIdToNode.set(node.id, node);
  }

  function destroyNodeRender(nodeId: string): void {
    if (textEditOverlay.getActiveNodeId() === nodeId) {
      textEditOverlay.finish({ commit: false });
    }

    const render = nodeIdToRender.get(nodeId);
    render?.group.destroy();
    nodeIdToRender.delete(nodeId);
    nodeIdToNode.delete(nodeId);
  }

  function recreateNodeRender(node: NodeInstance, index: number): void {
    destroyNodeRender(node.id);
    mountNodeRender(node, index);
  }

  function rebuildAllNodes(nodes: NodeInstance[]): void {
    textEditOverlay.finish({ commit: false });
    detachTransformer();
    nodesGroup.destroyChildren();
    nodeIdToRender.clear();
    nodeIdToNode.clear();

    const orderedItems = buildOrderedNodeItems(nodes);
    for (const [index, { node }] of orderedItems.entries()) {
      mountNodeRender(node, index);
    }
  }

  function updateSelectionOutline(render: NodeRenderRef, node: NodeInstance): void {
    render.selectionOutline.size({
      width: node.visual.width,
      height: node.visual.height,
    });
  }

  function updateGroupVisual(render: NodeRenderRef, node: NodeInstance): void {
    render.group.position({ x: node.visual.x, y: node.visual.y });
    render.group.rotation(node.visual.rotation);
    render.group.scale({ x: node.visual.scaleX, y: node.visual.scaleY });
    render.group.opacity(node.visual.opacity);
    render.group.visible(node.visual.visible);
  }

  function updateRectNodeRender(render: NodeRenderRef, node: NodeInstance): boolean {
    if (!(render.primaryShape instanceof Konva.Rect)) return false;

    render.primaryShape.width(node.visual.width);
    render.primaryShape.height(node.visual.height);
    render.primaryShape.fill(node.visual.fill);
    render.primaryShape.stroke(node.visual.stroke);
    render.primaryShape.strokeWidth(node.visual.strokeWidth);
    return true;
  }

  function updateCircleNodeRender(render: NodeRenderRef, node: NodeInstance): boolean {
    if (!(render.primaryShape instanceof Konva.Circle)) return false;

    const radius = Math.min(node.visual.width, node.visual.height) / 2;
    render.primaryShape.radius(radius);
    render.primaryShape.position({
      x: node.visual.width / 2,
      y: node.visual.height / 2,
    });
    render.primaryShape.fill(node.visual.fill);
    render.primaryShape.stroke(node.visual.stroke);
    render.primaryShape.strokeWidth(node.visual.strokeWidth);
    return true;
  }

  function updateTextNodeRender(render: NodeRenderRef, node: NodeInstance): boolean {
    if (!(render.primaryShape instanceof Konva.Text)) return false;

    render.primaryShape.width(node.visual.width);
    render.primaryShape.height(node.visual.height);
    render.primaryShape.fill(node.visual.fill || DEFAULT_TEXT_FILL);
    render.primaryShape.fontSize(
      Math.max(10, Math.min(node.visual.height * 0.7, DEFAULT_TEXT_FONT_SIZE)),
    );

    if (textEditOverlay.getActiveNodeId() !== node.id) {
      render.primaryShape.text(nodeRenderer.getTextContentFromNode(node));
    }

    return true;
  }

  function updatePolygonNodeRender(render: NodeRenderRef, node: NodeInstance): boolean {
    if (!(render.primaryShape instanceof Konva.Line)) return false;

    render.primaryShape.points(
      buildRegularPolygonPoints(node.visual.width, node.visual.height, DEFAULT_POLYGON_SIDES),
    );
    render.primaryShape.fill(node.visual.fill);
    render.primaryShape.stroke(node.visual.stroke);
    render.primaryShape.strokeWidth(node.visual.strokeWidth);
    return true;
  }

  function updateImageNodeRender(render: NodeRenderRef, node: NodeInstance): boolean {
    const placeholder = render.placeholderShape;
    const image = render.imageShape;
    if (!placeholder || !image) return false;
    if (!(placeholder instanceof Konva.Rect)) return false;
    if (!(image instanceof Konva.Image)) return false;

    placeholder.width(node.visual.width);
    placeholder.height(node.visual.height);
    image.width(node.visual.width);
    image.height(node.visual.height);

    const statusFillRect = render.statusFillRect;
    if (statusFillRect instanceof Konva.Rect) {
      statusFillRect.width(node.visual.width);
      statusFillRect.height(node.visual.height);
    }

    const statusStrokeRect = render.statusStrokeRect;
    if (statusStrokeRect instanceof Konva.Rect) {
      statusStrokeRect.width(node.visual.width);
      statusStrokeRect.height(node.visual.height);
    }
    return true;
  }

  function updateMissingMaterialNodeRender(render: NodeRenderRef, node: NodeInstance): boolean {
    const frame = render.materialWarningFrame;
    const text = render.materialWarningText;
    if (!(frame instanceof Konva.Rect)) return false;
    if (!(text instanceof Konva.Text)) return false;

    frame.width(node.visual.width);
    frame.height(node.visual.height);
    frame.fill(stageUiTheme.placeholderFill);
    frame.stroke(stageUiTheme.warning);

    text.width(Math.max(node.visual.width - 16, 1));
    text.height(Math.max(node.visual.height - 16, 1));
    text.fill(stageUiTheme.warning);
    text.fontSize(Math.max(12, Math.min(node.visual.height * 0.18, 18)));
    text.text(
      `${stageUiMessages.materialWarning.title}\n${stageUiMessages.materialWarning.typePrefix}: ${node.type}`,
    );
    return true;
  }

  function updatePipeNodeRender(render: NodeRenderRef, node: NodeInstance): boolean {
    if (!(render.primaryShape instanceof Konva.Arrow)) return false;

    const geometry = node.geometryData;
    if (!geometry || geometry.kind !== "pipe_path") return false;

    const points: number[] = [];
    for (const point of geometry.points) points.push(point.x, point.y);

    const rounded = geometry.cornerRadius === 0;
    const strokeWidth = node.visual.strokeWidth;
    const arrowSize = resolvePipeArrowSize(strokeWidth);
    render.primaryShape.points(points);
    render.primaryShape.stroke(node.visual.stroke);
    render.primaryShape.fill(node.visual.stroke);
    render.primaryShape.strokeWidth(strokeWidth);
    render.primaryShape.dash(geometry.dashed ? [12, 12] : []);
    render.primaryShape.lineJoin(rounded ? "round" : "miter");
    render.primaryShape.lineCap(rounded ? "round" : "butt");
    render.primaryShape.pointerAtBeginning(geometry.arrowStart);
    render.primaryShape.pointerAtEnding(geometry.arrowEnd);
    render.primaryShape.pointerLength(arrowSize.pointerLength);
    render.primaryShape.pointerWidth(arrowSize.pointerWidth);
    render.primaryShape.hitStrokeWidth(Math.max(16, strokeWidth));

    const flowOverlay = render.flowOverlay;
    if (flowOverlay instanceof Konva.Line) {
      flowOverlay.points(points);
      flowOverlay.stroke(PIPE_FLOW_OVERLAY_COLOR);
      flowOverlay.opacity(PIPE_FLOW_OVERLAY_OPACITY);
      flowOverlay.strokeWidth(Math.max(2, strokeWidth - 2));
      flowOverlay.dash(PIPE_FLOW_OVERLAY_DASH);
      flowOverlay.lineJoin(rounded ? "round" : "miter");
      flowOverlay.lineCap(rounded ? "round" : "butt");
    }
    return true;
  }

  function updatePrimaryShape(render: NodeRenderRef, node: NodeInstance): boolean {
    const renderType = resolveRenderTypeForNodeType(node.type);
    if (renderType === null) return updateMissingMaterialNodeRender(render, node);
    if (renderType === "rect") return updateRectNodeRender(render, node);
    if (renderType === "circle") return updateCircleNodeRender(render, node);
    if (renderType === "text") return updateTextNodeRender(render, node);
    if (renderType === "polygon") return updatePolygonNodeRender(render, node);
    if (renderType === "image" || renderType === "svg") return updateImageNodeRender(render, node);
    if (renderType === "pipe_path") return updatePipeNodeRender(render, node);
    return false;
  }

  function updateBindingTextRefs(render: NodeRenderRef, node: NodeInstance): boolean {
    if (render.bindingTextRefs.length !== node.businessData.dataBindings.length) return false;

    const bindingById = new Map(
      node.businessData.dataBindings.map((binding) => [binding.id, binding]),
    );
    if (bindingById.size !== render.bindingTextRefs.length) return false;

    for (const bindingRef of render.bindingTextRefs) {
      const binding = bindingById.get(bindingRef.bindingId);
      if (!binding) return false;

      bindingRef.binding = binding;
      bindingRef.textShape.position({
        x: Number.isFinite(binding.relativeVisual.x) ? binding.relativeVisual.x : 0,
        y: Number.isFinite(binding.relativeVisual.y) ? binding.relativeVisual.y : 0,
      });
      bindingRef.textShape.fontSize(
        Number.isFinite(binding.relativeVisual.fontSize)
          ? Math.max(8, binding.relativeVisual.fontSize)
          : 12,
      );
      bindingRef.textShape.fill(binding.relativeVisual.fill || DEFAULT_TEXT_FILL);
      bindingRef.textShape.fontFamily(binding.relativeVisual.fontFamily || "Arial");
      bindingRef.textShape.align(binding.relativeVisual.align);
      bindingRef.textShape.visible(binding.relativeVisual.visible);
    }

    return true;
  }

  function shouldRecreateNodeRender(prev: NodeInstance, next: NodeInstance): boolean {
    if (prev.type !== next.type) return true;

    const prevRenderType = resolveRenderTypeForNodeType(prev.type);
    const nextRenderType = resolveRenderTypeForNodeType(next.type);
    if (prevRenderType !== nextRenderType) return true;

    const prevBindings = prev.businessData.dataBindings;
    const nextBindings = next.businessData.dataBindings;
    if (prevBindings.length !== nextBindings.length) return true;

    for (const [index, prevBinding] of prevBindings.entries()) {
      const nextBinding = nextBindings[index];
      if (!nextBinding || prevBinding.id !== nextBinding.id) return true;
    }

    return false;
  }

  function reconcileActiveTextEdit(): void {
    const activeNodeId = textEditOverlay.getActiveNodeId();
    if (!activeNodeId) return;

    const node = nodeIdToNode.get(activeNodeId);
    const render = nodeIdToRender.get(activeNodeId);
    if (!node || !render) {
      textEditOverlay.finish({ commit: false });
      return;
    }

    if (!isTextNodeType(node.type)) {
      textEditOverlay.finish({ commit: false });
      return;
    }

    if (!(render.primaryShape instanceof Konva.Text)) {
      textEditOverlay.finish({ commit: false });
      return;
    }

    if (!node.visual.visible) {
      textEditOverlay.finish({ commit: false });
      return;
    }

    textEditOverlay.refreshPosition();
  }

  function isHexColor(value: string): boolean {
    return /^#[0-9a-fA-F]{6}$/.test(value);
  }

  function resolveRuntimeVisualRuleColor(
    node: NodeInstance,
    target: "fill" | "stroke",
  ): string | null {
    const rules = node.runtimeStyle?.visualRules ?? [];
    if (rules.length === 0) return null;

    const deviceId = node.businessData.deviceInfo.deviceId;

    for (const rule of rules) {
      if (rule.target !== target) continue;
      const bindingKey = buildBindingKey({ deviceId, propertyId: rule.propertyId });
      if (!bindingKey) continue;

      const value = bindingValues[bindingKey];

      if (rule.mode === "boolean") {
        if (typeof value !== "boolean") continue;
        for (const item of rule.cases) {
          if (item.when !== value) continue;
          if (typeof item.value !== "string" || !isHexColor(item.value)) break;
          return item.value;
        }
        continue;
      }

      if (rule.mode === "enum") {
        if (value === null || value === undefined) continue;
        if (typeof value === "number" && !Number.isFinite(value)) continue;
        if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean")
          continue;

        for (const item of rule.cases) {
          const when = item.when;
          if (typeof when === "string" && when.trim().length === 0) continue;
          if (when !== value) continue;
          if (typeof item.value !== "string" || !isHexColor(item.value)) break;
          return item.value;
        }
        continue;
      }

      if (typeof value !== "number" || !Number.isFinite(value)) continue;

      for (const item of rule.cases) {
        const minRaw = item.when.min;
        const maxRaw = item.when.max;
        const min = typeof minRaw === "number" && Number.isFinite(minRaw) ? minRaw : undefined;
        const max = typeof maxRaw === "number" && Number.isFinite(maxRaw) ? maxRaw : undefined;
        if (min === undefined && max === undefined) continue;
        if (min !== undefined && max !== undefined && min > max) continue;
        if (min !== undefined && value < min) continue;
        if (max !== undefined && value > max) continue;
        if (typeof item.value !== "string" || !isHexColor(item.value)) break;
        return item.value;
      }
    }

    return null;
  }

  function resolveRuntimeVisualRuleOpacity(node: NodeInstance): number | null {
    const rules = node.runtimeStyle?.visualRules ?? [];
    if (rules.length === 0) return null;

    const deviceId = node.businessData.deviceInfo.deviceId;

    for (const rule of rules) {
      if (rule.target !== "opacity") continue;
      const bindingKey = buildBindingKey({ deviceId, propertyId: rule.propertyId });
      if (!bindingKey) continue;

      const value = bindingValues[bindingKey];

      if (rule.mode === "boolean") {
        if (typeof value !== "boolean") continue;
        for (const item of rule.cases) {
          if (item.when !== value) continue;
          if (typeof item.value !== "number" || !Number.isFinite(item.value)) break;
          return Math.min(1, Math.max(0, item.value));
        }
        continue;
      }

      if (rule.mode === "enum") {
        if (value === null || value === undefined) continue;
        if (typeof value === "number" && !Number.isFinite(value)) continue;
        if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean")
          continue;

        for (const item of rule.cases) {
          const when = item.when;
          if (typeof when === "string" && when.trim().length === 0) continue;
          if (when !== value) continue;
          if (typeof item.value !== "number" || !Number.isFinite(item.value)) break;
          return Math.min(1, Math.max(0, item.value));
        }
        continue;
      }

      if (typeof value !== "number" || !Number.isFinite(value)) continue;

      for (const item of rule.cases) {
        const minRaw = item.when.min;
        const maxRaw = item.when.max;
        const min = typeof minRaw === "number" && Number.isFinite(minRaw) ? minRaw : undefined;
        const max = typeof maxRaw === "number" && Number.isFinite(maxRaw) ? maxRaw : undefined;
        if (min === undefined && max === undefined) continue;
        if (min !== undefined && max !== undefined && min > max) continue;
        if (min !== undefined && value < min) continue;
        if (max !== undefined && value > max) continue;
        if (typeof item.value !== "number" || !Number.isFinite(item.value)) break;
        return Math.min(1, Math.max(0, item.value));
      }
    }

    return null;
  }

  function resolveRuntimeVisualRuleBlinkDimFactor(node: NodeInstance): number | null {
    const rules = node.runtimeStyle?.visualRules ?? [];
    if (rules.length === 0) return null;

    const deviceId = node.businessData.deviceInfo.deviceId;

    for (const rule of rules) {
      if (rule.target !== "blink") continue;
      const bindingKey = buildBindingKey({ deviceId, propertyId: rule.propertyId });
      if (!bindingKey) continue;

      const value = bindingValues[bindingKey];

      if (rule.mode === "boolean") {
        if (typeof value !== "boolean") continue;
        for (const item of rule.cases) {
          if (item.when !== value) continue;
          if (typeof item.value !== "number" || !Number.isFinite(item.value)) break;
          return Math.min(1, Math.max(0, item.value));
        }
        continue;
      }

      if (rule.mode === "enum") {
        if (value === null || value === undefined) continue;
        if (typeof value === "number" && !Number.isFinite(value)) continue;
        if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean")
          continue;

        for (const item of rule.cases) {
          const when = item.when;
          if (typeof when === "string" && when.trim().length === 0) continue;
          if (when !== value) continue;
          if (typeof item.value !== "number" || !Number.isFinite(item.value)) break;
          return Math.min(1, Math.max(0, item.value));
        }
        continue;
      }

      if (typeof value !== "number" || !Number.isFinite(value)) continue;

      for (const item of rule.cases) {
        const minRaw = item.when.min;
        const maxRaw = item.when.max;
        const min = typeof minRaw === "number" && Number.isFinite(minRaw) ? minRaw : undefined;
        const max = typeof maxRaw === "number" && Number.isFinite(maxRaw) ? maxRaw : undefined;
        if (min === undefined && max === undefined) continue;
        if (min !== undefined && max !== undefined && min > max) continue;
        if (min !== undefined && value < min) continue;
        if (max !== undefined && value > max) continue;
        if (typeof item.value !== "number" || !Number.isFinite(item.value)) break;
        return Math.min(1, Math.max(0, item.value));
      }
    }

    return null;
  }

  function resolveRuntimeVisualRuleVisible(node: NodeInstance): boolean | null {
    const rules = node.runtimeStyle?.visualRules ?? [];
    if (rules.length === 0) return null;

    const deviceId = node.businessData.deviceInfo.deviceId;

    for (const rule of rules) {
      if (rule.target !== "visible") continue;
      const bindingKey = buildBindingKey({ deviceId, propertyId: rule.propertyId });
      if (!bindingKey) continue;

      const value = bindingValues[bindingKey];

      if (rule.mode === "boolean") {
        if (typeof value !== "boolean") continue;
        for (const item of rule.cases) {
          if (item.when !== value) continue;
          if (typeof item.value !== "boolean") break;
          return item.value;
        }
        continue;
      }

      if (rule.mode === "enum") {
        if (value === null || value === undefined) continue;
        if (typeof value === "number" && !Number.isFinite(value)) continue;
        if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean")
          continue;

        for (const item of rule.cases) {
          const when = item.when;
          if (typeof when === "string" && when.trim().length === 0) continue;
          if (when !== value) continue;
          if (typeof item.value !== "boolean") break;
          return item.value;
        }
        continue;
      }

      if (typeof value !== "number" || !Number.isFinite(value)) continue;

      for (const item of rule.cases) {
        const minRaw = item.when.min;
        const maxRaw = item.when.max;
        const min = typeof minRaw === "number" && Number.isFinite(minRaw) ? minRaw : undefined;
        const max = typeof maxRaw === "number" && Number.isFinite(maxRaw) ? maxRaw : undefined;
        if (min === undefined && max === undefined) continue;
        if (min !== undefined && max !== undefined && min > max) continue;
        if (min !== undefined && value < min) continue;
        if (max !== undefined && value > max) continue;
        if (typeof item.value !== "boolean") break;
        return item.value;
      }
    }

    return null;
  }

  function syncRuntimeNodeStyles(): void {
    const display = mode === EditorMode.DISPLAY;
    const STATUS_STROKE_WIDTH = 4;
    blinkingGroups.clear();

    for (const [nodeId, render] of nodeIdToRender) {
      const node = nodeIdToNode.get(nodeId);
      if (!node) continue;

      const renderType = resolveRenderTypeForNodeType(node.type);
      if (!renderType || renderType === "pipe_path") continue;

      const visibleOverride = display ? resolveRuntimeVisualRuleVisible(node) : null;
      const opacityOverride = display ? resolveRuntimeVisualRuleOpacity(node) : null;
      const visibleBase = visibleOverride ?? node.visual.visible;
      const opacityBase = opacityOverride ?? node.visual.opacity;

      let opacityFinal = opacityBase;
      if (display && visibleBase) {
        const dimFactor = resolveRuntimeVisualRuleBlinkDimFactor(node);
        if (dimFactor !== null && dimFactor < 1) {
          blinkingGroups.set(render.group, { baseOpacity: opacityBase, dimFactor });
          opacityFinal = opacityBase * (blinkPhaseOn ? 1 : dimFactor);
        }
      }

      render.group.visible(visibleBase);
      render.group.opacity(opacityFinal);

      const fillOverride = display ? resolveRuntimeVisualRuleColor(node, "fill") : null;
      const strokeOverride = display ? resolveRuntimeVisualRuleColor(node, "stroke") : null;

      if (renderType === "image" || renderType === "svg") {
        const statusFillRect = render.statusFillRect;
        if (statusFillRect instanceof Konva.Rect) {
          if (fillOverride) {
            statusFillRect.fill(fillOverride);
            statusFillRect.visible(true);
          } else {
            statusFillRect.visible(false);
          }
        }

        const statusStrokeRect = render.statusStrokeRect;
        if (statusStrokeRect instanceof Konva.Rect) {
          if (strokeOverride) {
            statusStrokeRect.stroke(strokeOverride);
            statusStrokeRect.strokeWidth(Math.max(STATUS_STROKE_WIDTH, node.visual.strokeWidth));
            statusStrokeRect.visible(true);
          } else {
            statusStrokeRect.visible(false);
          }
        }
        continue;
      }

      if (!(render.primaryShape instanceof Konva.Shape)) continue;

      const fillColor = fillOverride ?? node.visual.fill;
      render.primaryShape.fill(fillColor);

      if (renderType === "text") continue;

      const strokeColor = strokeOverride ?? node.visual.stroke;
      render.primaryShape.stroke(strokeColor);
    }

    syncBlinkLoop();
  }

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
    syncPipeFlowState();
    syncRuntimeNodeStyles();
    refreshBindingTexts();
  }

  function setUiTheme(nextTheme: StageUiTheme): void {
    stageUiTheme = {
      accent: nextTheme.accent,
      accentSoftFill: nextTheme.accentSoftFill,
      borderMuted: nextTheme.borderMuted,
      overlaySurface: nextTheme.overlaySurface,
      overlayText: nextTheme.overlayText,
      placeholderFill: nextTheme.placeholderFill,
      warning: nextTheme.warning,
      worldBoundsStroke: nextTheme.worldBoundsStroke,
    };
    applyUiTheme();
  }

  function setUiMessages(nextMessages: StageUiMessages): void {
    stageUiMessages = {
      textSingleFallback: nextMessages.textSingleFallback,
      textMultiFallback: nextMessages.textMultiFallback,
      materialWarning: {
        title: nextMessages.materialWarning.title,
        typePrefix: nextMessages.materialWarning.typePrefix,
      },
      exportPng: {
        blobFailed: nextMessages.exportPng.blobFailed,
        invalidCanvasSize: nextMessages.exportPng.invalidCanvasSize,
        canvasTooLarge: nextMessages.exportPng.canvasTooLarge,
        corsRequired: nextMessages.exportPng.corsRequired,
        unknownDetail: nextMessages.exportPng.unknownDetail,
      },
    };
    refreshTextNodeFallbacks();
    refreshMissingMaterialWarnings();
  }

  function startBlinkLoop(): void {
    if (blinkInterval) return;
    blinkInterval = window.setInterval(tickBlink, NODE_BLINK_HALF_PERIOD_MS);
  }

  function stopBlinkLoop(): void {
    if (blinkInterval) window.clearInterval(blinkInterval);
    blinkInterval = 0;
    blinkPhaseOn = true;
  }

  function syncBlinkLoop(): void {
    const shouldRun = mode === EditorMode.DISPLAY && blinkingGroups.size > 0;
    if (!shouldRun) stopBlinkLoop();
    else startBlinkLoop();
  }

  function tickBlink(): void {
    if (stageDestroyed) return;
    if (mode !== EditorMode.DISPLAY) {
      stopBlinkLoop();
      return;
    }
    if (blinkingGroups.size === 0) {
      stopBlinkLoop();
      return;
    }

    blinkPhaseOn = !blinkPhaseOn;
    for (const [group, state] of blinkingGroups) {
      group.opacity(state.baseOpacity * (blinkPhaseOn ? 1 : state.dimFactor));
    }

    if (movingFlowOverlays.size === 0) worldLayer.batchDraw();
  }

  function startFlowLoop(): void {
    if (flowRaf) return;
    flowLastTs = 0;
    flowRaf = requestAnimationFrame(tickFlow);
  }

  function stopFlowLoop(): void {
    if (flowRaf) cancelAnimationFrame(flowRaf);
    flowRaf = 0;
    flowLastTs = 0;
    movingFlowOverlays.clear();
  }

  function tickFlow(ts: number): void {
    flowRaf = 0;
    if (stageDestroyed) return;
    if (mode !== EditorMode.DISPLAY) return;
    if (movingFlowOverlays.size === 0) return;

    const deltaMs = flowLastTs ? Math.min(ts - flowLastTs, PIPE_FLOW_MAX_DELTA_MS) : 16;
    flowLastTs = ts;
    const delta = deltaMs / 1000;

    for (const [overlay, movement] of movingFlowOverlays) {
      const offsetStep = movement.speedPxPerS * delta;
      const direction = movement.direction;
      if (PIPE_FLOW_OVERLAY_DASH_TOTAL > 0) {
        let nextOffset = overlay.dashOffset() + direction * offsetStep;
        nextOffset %= PIPE_FLOW_OVERLAY_DASH_TOTAL;
        if (nextOffset < 0) nextOffset += PIPE_FLOW_OVERLAY_DASH_TOTAL;
        overlay.dashOffset(nextOffset);
      } else {
        overlay.dashOffset(overlay.dashOffset() + direction * offsetStep);
      }
    }

    worldLayer.batchDraw();
    if (mode !== EditorMode.DISPLAY) return;
    if (movingFlowOverlays.size === 0) return;
    flowRaf = requestAnimationFrame(tickFlow);
  }

  function isValueInList(
    value: BindingRuntimeValue | undefined,
    list: Array<string | number | boolean> | undefined,
  ): boolean {
    if (!list || list.length === 0) return false;
    if (value === null || value === undefined) return false;
    if (typeof value === "number" && !Number.isFinite(value)) return false;
    if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean")
      return false;
    return list.some((item) => item === value);
  }

  function resolvePipeFlowDirection(node: NodeInstance): -1 | 0 | 1 {
    const geometry = node.geometryData;
    if (!geometry || geometry.kind !== "pipe_path") return 0;

    const key = typeof geometry.flowBindingKey === "string" ? geometry.flowBindingKey.trim() : "";
    if (key.length === 0) return -1;

    const value = bindingValues[key];
    if (isValueInList(value, geometry.flowReverseValues)) return 1;
    if (isValueInList(value, geometry.flowActiveValues)) return -1;
    return 0;
  }

  function clampNumber(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
  }

  function resolvePipeFlowSpeedPxPerS(node: NodeInstance): number {
    const geometry = node.geometryData;
    if (!geometry || geometry.kind !== "pipe_path") return 0;

    const mode = geometry.flowSpeedMode === "value" ? "value" : "fixed";
    const configured = geometry.flowSpeed;
    const maxOrFixed =
      typeof configured === "number" && Number.isFinite(configured)
        ? configured
        : PIPE_FLOW_DEFAULT_SPEED_PX_PER_S;
    const cappedMaxOrFixed = clampNumber(maxOrFixed, 0, PIPE_FLOW_SPEED_MAX_PX_PER_S);

    if (mode === "fixed") return cappedMaxOrFixed;

    const key =
      typeof geometry.flowSpeedBindingKey === "string" ? geometry.flowSpeedBindingKey.trim() : "";
    if (key.length === 0) return 0;

    const raw = bindingValues[key];
    if (typeof raw !== "number" || !Number.isFinite(raw)) return 0;
    return clampNumber(raw, 0, cappedMaxOrFixed);
  }

  function syncPipeFlowState(): void {
    movingFlowOverlays.clear();

    const showOverlay = mode === EditorMode.DISPLAY;
    for (const [id, render] of nodeIdToRender) {
      const overlay = render.flowOverlay;
      if (!(overlay instanceof Konva.Line)) continue;

      const node = nodeIdToNode.get(id);
      if (!node || node.type !== "pipe_path") {
        overlay.visible(false);
        continue;
      }

      const geometry = node.geometryData;
      const enabled = geometry?.kind === "pipe_path" && geometry.flowEnabled === true;
      const active = showOverlay && enabled && node.visual.visible === true;
      overlay.visible(active);
      if (!active) continue;

      const direction = resolvePipeFlowDirection(node);
      if (direction !== -1 && direction !== 1) continue;

      const speedPxPerS = resolvePipeFlowSpeedPxPerS(node);
      if (speedPxPerS <= 0) continue;
      movingFlowOverlays.set(overlay, { direction, speedPxPerS });
    }

    const shouldRun = mode === EditorMode.DISPLAY && movingFlowOverlays.size > 0;
    if (!shouldRun) stopFlowLoop();
    else startFlowLoop();
  }

  function reconcileRemovedNodes(nextNodeById: Map<string, NodeInstance>): void {
    const nodeIds = [...nodeIdToNode.keys()];
    for (const nodeId of nodeIds) {
      if (nextNodeById.has(nodeId)) continue;
      destroyNodeRender(nodeId);
    }
  }

  function reconcileCreatedNodes(
    prevNodeById: Map<string, NodeInstance>,
    nextOrderedItems: OrderedNodeItem[],
  ): void {
    for (const [index, { node }] of nextOrderedItems.entries()) {
      if (prevNodeById.has(node.id)) continue;
      mountNodeRender(node, index);
    }
  }

  function reconcileUpdatedNodes(
    prevNodeById: Map<string, NodeInstance>,
    nextOrderedItems: OrderedNodeItem[],
  ): void {
    for (const [index, { node }] of nextOrderedItems.entries()) {
      const prevNode = prevNodeById.get(node.id);
      if (!prevNode) continue;

      const render = nodeIdToRender.get(node.id);
      if (!render) {
        mountNodeRender(node, index);
        continue;
      }

      if (shouldRecreateNodeRender(prevNode, node)) {
        recreateNodeRender(node, index);
        continue;
      }

      updateGroupVisual(render, node);
      updateSelectionOutline(render, node);
      const updatedPrimaryShape = updatePrimaryShape(render, node);
      const updatedBindings = updateBindingTextRefs(render, node);
      if (!updatedPrimaryShape || !updatedBindings) {
        recreateNodeRender(node, index);
        continue;
      }

      nodeIdToNode.set(node.id, node);
    }
  }

  function reconcileNodeOrder(nextOrderedItems: OrderedNodeItem[]): void {
    for (const [index, { node }] of nextOrderedItems.entries()) {
      const render = nodeIdToRender.get(node.id);
      if (!render) continue;
      if (render.group.zIndex() === index) continue;
      render.group.zIndex(index);
    }
  }

  function prepareNodeTreeRefresh(): void {
    hideSnapGuides();
    if (pipeVertexDrag) pipeVertexDrag = null;
    if (tool === EditorTool.DRAW_PIPE) pipeDraftReferenceDirty = true;
  }

  function finishNodeTreeRefresh(): void {
    reconcileActiveTextEdit();
    applySelection(selectedNodeIds);
    applyTransformerForSelection();
    syncPipeVertexHandles();
    refreshBindingTexts();
    syncPipeFlowState();
    syncRuntimeNodeStyles();
    worldLayer.batchDraw();
  }

  function setNodes(nodes: NodeInstance[]): void {
    nodesState = [...nodes];
    prepareNodeTreeRefresh();

    if (nodeIdToRender.size === 0 && nodeIdToNode.size === 0) {
      rebuildAllNodes(nodes);
      finishNodeTreeRefresh();
      return;
    }

    const prevNodeById = new Map(nodeIdToNode);
    const nextOrderedItems = buildOrderedNodeItems(nodes);
    const nextNodeById = new Map(nextOrderedItems.map(({ node }) => [node.id, node]));

    reconcileRemovedNodes(nextNodeById);
    reconcileCreatedNodes(prevNodeById, nextOrderedItems);
    reconcileUpdatedNodes(prevNodeById, nextOrderedItems);
    reconcileNodeOrder(nextOrderedItems);
    finishNodeTreeRefresh();
  }

  function refreshMaterialDependentNodes(): void {
    if (stageDestroyed) return;

    prepareNodeTreeRefresh();
    rebuildAllNodes(nodesState);
    finishNodeTreeRefresh();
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

  function syncSnapGuides(snap: SnapResult): void {
    if (snap.matchX || snap.matchY) renderSnapGuides(snap);
    else hideSnapGuides();
  }

  function resolvePointSnapParams(): { gridSize: number | null; thresholdWorld: number } | null {
    if (!snappingConfig.enabled) return null;

    const scale = worldGroup.scaleX();
    if (!Number.isFinite(scale) || scale <= 0) return null;

    const thresholdWorld = snappingConfig.thresholdPx / scale;
    if (!Number.isFinite(thresholdWorld) || thresholdWorld <= 0) return null;

    const grid = canvasConfig.grid;
    const gridSize = grid.enabled && Number.isFinite(grid.size) && grid.size > 0 ? grid.size : null;

    return { gridSize, thresholdWorld };
  }

  function resolvePointSnap(params: { point: PipePoint; referenceRects: SnapReferenceRect[] }): {
    point: PipePoint;
    snap: SnapResult;
  } {
    const point = params.point;
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return { point, snap: EMPTY_SNAP };

    const snapParams = resolvePointSnapParams();
    if (!snapParams) return { point, snap: EMPTY_SNAP };

    const snap = resolveSnapOffset({
      dragRect: { x: point.x, y: point.y, width: 0, height: 0 },
      referenceRects: params.referenceRects,
      gridSize: snapParams.gridSize,
      thresholdWorld: snapParams.thresholdWorld,
    });

    return { point: { x: point.x + snap.dx, y: point.y + snap.dy }, snap };
  }

  function toAxisSnap(params: { snap: SnapResult; axis: "x" | "y" }): SnapResult {
    if (params.axis === "x") return { ...params.snap, dy: 0, matchY: null };
    return { ...params.snap, dx: 0, matchX: null };
  }

  function buildPipeAnchorReferenceRects(params?: {
    excludeNodeIds?: Set<string>;
  }): SnapReferenceRect[] {
    const exclude = params?.excludeNodeIds ?? new Set<string>();
    const refs: SnapReferenceRect[] = [];

    for (const [id, render] of nodeIdToRender) {
      if (exclude.has(id)) continue;

      const model = nodeIdToNode.get(id);
      if (!model || !model.visual.visible) continue;
      if (model.type === "pipe_path") continue;

      const rect = getPrimaryShapeRect(render);
      if (!rect) continue;
      refs.push({ id, rect });
    }

    return refs;
  }

  function ensurePipeDraftReferences(): SnapReferenceRect[] {
    if (!pipeDraftReferenceDirty) return pipeDraftReferenceRects;
    pipeDraftReferenceRects = buildPipeAnchorReferenceRects();
    pipeDraftReferenceDirty = false;
    return pipeDraftReferenceRects;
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
    applyPipeVertexHandleScale();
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
    applyPipeVertexHandleScale();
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

  function applyPipeVertexHandleScale(): void {
    const scale = worldGroup.scaleX();
    if (!Number.isFinite(scale) || scale <= 0) return;
    const inv = 1 / scale;
    for (const handle of pipeVertexHandles) handle.scale({ x: inv, y: inv });
  }

  function clearPipeVertexHandles(): void {
    for (const handle of pipeVertexHandles) handle.destroy();
    pipeVertexHandles.length = 0;
    pipeVertexHandlePointIndices.length = 0;
    pipeVertexHandleNodeId = null;
  }

  function computePipePointsWorld(node: NodeInstance): PipePoint[] | null {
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

  function resolvePipeVertexHandleHit(
    hit: Konva.Node | null,
  ): { nodeId: string; pointIndex: number } | null {
    if (!hit) return null;

    let node: Konva.Node | null = hit;
    while (node) {
      if (node instanceof Konva.Circle) {
        const handleIndex = pipeVertexHandles.indexOf(node);
        if (handleIndex >= 0) {
          const nodeId = pipeVertexHandleNodeId;
          if (!nodeId) return null;
          const pointIndex = pipeVertexHandlePointIndices[handleIndex];
          if (typeof pointIndex !== "number") return null;
          return { nodeId, pointIndex };
        }
      }
      node = node.getParent();
    }

    return null;
  }

  function syncPipeVertexHandlePositions(pointsWorld: PipePoint[]): void {
    for (const [index, handle] of pipeVertexHandles.entries()) {
      const pointIndex = pipeVertexHandlePointIndices[index];
      if (typeof pointIndex !== "number") continue;
      const point = pointsWorld[pointIndex];
      if (!point) continue;
      handle.position(point);
    }
    applyPipeVertexHandleScale();
  }

  function syncPipeVertexHandles(): void {
    const enabled = isEditMode() && tool === EditorTool.EDIT_PIPE && selectedNodeIds.length === 1;

    if (!enabled) {
      if (pipeVertexHandles.length > 0) {
        clearPipeVertexHandles();
        worldLayer.batchDraw();
      }
      return;
    }

    const selectedId = selectedNodeIds[0];
    if (!selectedId) return;

    const node = nodeIdToNode.get(selectedId);
    if (!node || node.type !== "pipe_path") {
      if (pipeVertexHandles.length > 0) {
        clearPipeVertexHandles();
        worldLayer.batchDraw();
      }
      return;
    }

    const geometry = node.geometryData;
    if (!node.visual.visible || !geometry || geometry.kind !== "pipe_path") {
      if (pipeVertexHandles.length > 0) {
        clearPipeVertexHandles();
        worldLayer.batchDraw();
      }
      return;
    }

    const pointsWorld = computePipePointsWorld(node);
    if (!pointsWorld || pointsWorld.length < 2) {
      if (pipeVertexHandles.length > 0) {
        clearPipeVertexHandles();
        worldLayer.batchDraw();
      }
      return;
    }

    const isOrthogonal = isOrthogonalPolyline(pointsWorld);

    const handleIndices: number[] = [];
    if (isOrthogonal) {
      for (let i = 1; i < pointsWorld.length - 1; i += 1) {
        if (isOrthogonalCorner(pointsWorld, i)) handleIndices.push(i);
      }
    } else {
      for (let i = 0; i < pointsWorld.length; i += 1) handleIndices.push(i);
    }

    if (handleIndices.length === 0) {
      if (pipeVertexHandles.length > 0) {
        clearPipeVertexHandles();
        worldLayer.batchDraw();
      }
      return;
    }

    const shouldRebuild =
      pipeVertexHandleNodeId !== selectedId ||
      pipeVertexHandles.length !== handleIndices.length ||
      !handleIndices.every((index, i) => pipeVertexHandlePointIndices[i] === index);

    if (shouldRebuild) {
      clearPipeVertexHandles();
      pipeVertexHandleNodeId = selectedId;

      for (const pointIndex of handleIndices) {
        const point = pointsWorld[pointIndex];
        if (!point) continue;

        const handle = new Konva.Circle({
          x: point.x,
          y: point.y,
          radius: PIPE_VERTEX_HANDLE_RADIUS,
          fill: stageUiTheme.overlaySurface,
          stroke: stageUiTheme.accent,
          strokeWidth: 2,
          listening: true,
        });

        pipeVertexHandles.push(handle);
        pipeVertexHandlePointIndices.push(pointIndex);
        worldGroup.add(handle);
      }
    } else {
      pipeVertexHandleNodeId = selectedId;
    }

    syncPipeVertexHandlePositions(pointsWorld);
    worldLayer.batchDraw();
  }

  function resetPipeVertexDrag(params: { revert: boolean }): void {
    if (!pipeVertexDrag) return;

    const nodeId = pipeVertexDrag.nodeId;
    pipeVertexDrag = null;
    hideSnapGuides();

    if (params.revert) {
      const node = nodeIdToNode.get(nodeId);
      const render = nodeIdToRender.get(nodeId);
      if (node && render) {
        updateGroupVisual(render, node);
        updateSelectionOutline(render, node);
        updatePrimaryShape(render, node);
      }
    }

    syncPipeVertexHandles();
  }

  function applySnapToCorner(params: {
    pointsWorld: PipePoint[];
    pointIndex: number;
    prevSeg: SegmentKind;
    nextSeg: SegmentKind;
    referenceRects: SnapReferenceRect[];
  }): { pointsWorld: PipePoint[]; snap: SnapResult } {
    const target = params.pointsWorld[params.pointIndex];
    if (!target) return { pointsWorld: params.pointsWorld, snap: EMPTY_SNAP };

    const resolved = resolvePointSnap({ point: target, referenceRects: params.referenceRects });
    const snap = resolved.snap;
    if (!snap.matchX && !snap.matchY) return { pointsWorld: params.pointsWorld, snap: EMPTY_SNAP };

    target.x = resolved.point.x;
    target.y = resolved.point.y;

    const prev = params.pointsWorld[params.pointIndex - 1];
    if (prev) {
      if (params.prevSeg === "h") prev.y = target.y;
      else prev.x = target.x;
    }

    const next = params.pointsWorld[params.pointIndex + 1];
    if (next) {
      if (params.nextSeg === "h") next.y = target.y;
      else next.x = target.x;
    }

    return { pointsWorld: params.pointsWorld, snap };
  }

  function applyPolylinePointDrag(params: {
    startPointsWorld: PipePoint[];
    pointIndex: number;
    dx: number;
    dy: number;
    referenceRects: SnapReferenceRect[];
  }): { pointsWorld: PipePoint[]; snap: SnapResult } {
    const next: PipePoint[] = params.startPointsWorld.map((point) => ({ x: point.x, y: point.y }));

    const target = next[params.pointIndex];
    if (!target) return { pointsWorld: next, snap: EMPTY_SNAP };

    const raw: PipePoint = { x: target.x + params.dx, y: target.y + params.dy };
    const resolved = resolvePointSnap({ point: raw, referenceRects: params.referenceRects });
    target.x = resolved.point.x;
    target.y = resolved.point.y;
    return { pointsWorld: next, snap: resolved.snap };
  }

  function computePipeVertexDragPreview(params: {
    drag: PipeVertexDragState;
    dx: number;
    dy: number;
    shiftKey: boolean;
  }): { pointsWorld: PipePoint[]; snap: SnapResult } {
    const drag = params.drag;

    if (drag.kind === "polyline-point") {
      return applyPolylinePointDrag({
        startPointsWorld: drag.startPointsWorld,
        pointIndex: drag.pointIndex,
        dx: params.dx,
        dy: params.dy,
        referenceRects: drag.referenceRects,
      });
    }

    if (params.shiftKey) {
      return applyPolylinePointDrag({
        startPointsWorld: drag.startPointsWorld,
        pointIndex: drag.pointIndex,
        dx: params.dx,
        dy: params.dy,
        referenceRects: drag.referenceRects,
      });
    }

    const nextPointsWorld = applyCornerDrag({
      points: drag.startPointsWorld,
      index: drag.pointIndex,
      dx: params.dx,
      dy: params.dy,
      prevSeg: drag.prevSeg,
      nextSeg: drag.nextSeg,
    });

    return applySnapToCorner({
      pointsWorld: nextPointsWorld,
      pointIndex: drag.pointIndex,
      prevSeg: drag.prevSeg,
      nextSeg: drag.nextSeg,
      referenceRects: drag.referenceRects,
    });
  }

  function applyPipeVertexPreviewFromWorldPoints(params: {
    nodeId: string;
    pointsWorld: PipePoint[];
  }): boolean {
    const node = nodeIdToNode.get(params.nodeId);
    const render = nodeIdToRender.get(params.nodeId);
    if (!node || !render) return false;
    if (node.type !== "pipe_path") return false;
    if (!(render.primaryShape instanceof Konva.Line)) return false;

    const normalized = normalizePipeWorldPoints(params.pointsWorld);
    if (!normalized) return false;

    render.group.position({ x: normalized.visual.x, y: normalized.visual.y });
    render.selectionOutline.size({
      width: normalized.visual.width,
      height: normalized.visual.height,
    });

    const localPoints: PipePoint[] = [];
    for (const point of params.pointsWorld) {
      localPoints.push({
        x: point.x - normalized.visual.x,
        y: point.y - normalized.visual.y,
      });
    }

    const flat: number[] = [];
    for (const point of localPoints) flat.push(point.x, point.y);
    render.primaryShape.points(flat);

    syncPipeVertexHandlePositions(params.pointsWorld);
    worldLayer.batchDraw();
    return true;
  }

  function refreshPipeVertexDragPreviewFromLatestPointer(params: { shiftKey: boolean }): void {
    if (!pipeVertexDrag) return;

    const dx = pipeVertexDrag.pointerWorldLatest.x - pipeVertexDrag.startPointerWorld.x;
    const dy = pipeVertexDrag.pointerWorldLatest.y - pipeVertexDrag.startPointerWorld.y;

    const { pointsWorld, snap } = computePipeVertexDragPreview({
      drag: pipeVertexDrag,
      dx,
      dy,
      shiftKey: params.shiftKey,
    });

    syncSnapGuides(snap);
    applyPipeVertexPreviewFromWorldPoints({ nodeId: pipeVertexDrag.nodeId, pointsWorld });
  }

  function clearPipeDraft(): void {
    pipeDraftPointsWorld = [];
    pipeDraftPointerWorldLatest = null;
    pipeDraftReferenceRects = [];
    pipeDraftReferenceDirty = true;
    pipeDraftLine.points([]);
    pipeDraftLine.visible(false);
    hideSnapGuides();
    worldLayer.batchDraw();
  }

  function requestToolChange(nextTool: EditorToolValue): void {
    if (!isEditMode()) return;
    options.onToolRequest?.(nextTool);
    setTool(nextTool);
  }

  function finishPipeDraw(): void {
    if (!isEditMode()) return;
    if (tool !== EditorTool.DRAW_PIPE) return;

    const pointsWorld = pipeDraftPointsWorld;
    clearPipeDraft();

    if (pointsWorld.length >= 2) {
      options.onPipeDrawCommit?.({ pointsWorld });
    }

    requestToolChange(EditorTool.SELECT);
  }

  function cancelPipeDraw(): void {
    if (!isEditMode()) return;
    if (tool !== EditorTool.DRAW_PIPE) return;

    clearPipeDraft();
    requestToolChange(EditorTool.SELECT);
  }

  function projectOrthogonal(last: PipePoint, raw: PipePoint): PipePoint {
    const dx = raw.x - last.x;
    const dy = raw.y - last.y;
    return Math.abs(dx) >= Math.abs(dy) ? { x: raw.x, y: last.y } : { x: last.x, y: raw.y };
  }

  function resolvePipeDraftNextPoint(params: {
    last: PipePoint;
    raw: PipePoint;
    constraint: PipeDraftConstraint;
    referenceRects: SnapReferenceRect[];
  }): { point: PipePoint; snap: SnapResult } | null {
    const base =
      params.constraint === "orthogonal"
        ? projectOrthogonal(params.last, params.raw)
        : { x: params.raw.x, y: params.raw.y };

    if (base.x === params.last.x && base.y === params.last.y) return null;

    const resolved = resolvePointSnap({ point: base, referenceRects: params.referenceRects });
    if (params.constraint === "free") return { point: resolved.point, snap: resolved.snap };

    const horizontal = base.y === params.last.y;
    const axisSnap = toAxisSnap({ snap: resolved.snap, axis: horizontal ? "x" : "y" });
    const point: PipePoint = horizontal
      ? { x: base.x + axisSnap.dx, y: base.y }
      : { x: base.x, y: base.y + axisSnap.dy };

    if (point.x === params.last.x && point.y === params.last.y) return null;
    return { point, snap: axisSnap };
  }

  function syncPipeDraftPreviewFromLatestPointer(params: { shiftKey: boolean }): void {
    if (tool !== EditorTool.DRAW_PIPE) return;
    if (pipeDraftPointsWorld.length === 0) return;

    const raw = pipeDraftPointerWorldLatest;
    if (!raw) return;

    const last = pipeDraftPointsWorld[pipeDraftPointsWorld.length - 1];
    if (!last) return;

    const referenceRects = snappingConfig.enabled ? ensurePipeDraftReferences() : [];
    const constraint: PipeDraftConstraint = params.shiftKey ? "free" : "orthogonal";
    const next = resolvePipeDraftNextPoint({
      last,
      raw,
      constraint,
      referenceRects,
    });

    if (!next) {
      syncSnapGuides(EMPTY_SNAP);
      renderPipeDraft(null);
      return;
    }

    syncSnapGuides(next.snap);
    renderPipeDraft(next.point);
  }

  function renderPipeDraft(previewPoint: PipePoint | null): void {
    if (pipeDraftPointsWorld.length === 0) {
      if (!pipeDraftLine.visible() && pipeDraftLine.points().length === 0) return;
      pipeDraftLine.points([]);
      pipeDraftLine.visible(false);
      worldLayer.batchDraw();
      return;
    }

    const points: PipePoint[] = previewPoint
      ? [...pipeDraftPointsWorld, previewPoint]
      : pipeDraftPointsWorld;

    if (points.length < 2) {
      pipeDraftLine.points([]);
      pipeDraftLine.visible(false);
      worldLayer.batchDraw();
      return;
    }

    const flat: number[] = [];
    for (const point of points) flat.push(point.x, point.y);
    pipeDraftLine.points(flat);
    pipeDraftLine.visible(true);
    worldLayer.batchDraw();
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
    if (isEditableTarget(event.target)) return;

    if (event.code === "Space") {
      if (!spacePressed) {
        spacePressed = true;
        updateCursor();
      }

      if (isMouseOver && event.cancelable) event.preventDefault();
      return;
    }

    if (!isEditMode()) return;
    if (activeStageId !== stageId) return;

    if (tool === EditorTool.DRAW_PIPE) {
      if (event.key === "Escape") {
        if (event.cancelable) event.preventDefault();
        cancelPipeDraw();
        return;
      }

      if (event.key === "Enter") {
        if (event.cancelable) event.preventDefault();
        finishPipeDraw();
        return;
      }

      if (event.key === "Shift") {
        syncPipeDraftPreviewFromLatestPointer({ shiftKey: true });
      }
      return;
    }

    if (tool === EditorTool.EDIT_PIPE) {
      if (event.key === "Escape") {
        if (event.cancelable) event.preventDefault();
        resetPipeVertexDrag({ revert: true });
        requestToolChange(EditorTool.SELECT);
        return;
      }

      if (event.key === "Shift") {
        refreshPipeVertexDragPreviewFromLatestPointer({ shiftKey: true });
        return;
      }
    }
  }

  function onKeyUp(event: KeyboardEvent): void {
    if (event.code === "Space") {
      if (!spacePressed) return;
      spacePressed = false;
      stopPanning();
      if (isMouseOver && event.cancelable) event.preventDefault();
      return;
    }

    if (event.key !== "Shift") return;
    if (isEditableTarget(event.target)) return;
    if (!isEditMode()) return;
    if (activeStageId !== stageId) return;

    if (tool === EditorTool.DRAW_PIPE) {
      syncPipeDraftPreviewFromLatestPointer({ shiftKey: false });
      return;
    }

    if (tool === EditorTool.EDIT_PIPE) {
      refreshPipeVertexDragPreviewFromLatestPointer({ shiftKey: false });
    }
  }

  function onContextMenu(event: MouseEvent): void {
    if (event.cancelable) event.preventDefault();
  }

  function onMouseEnter(): void {
    isMouseOver = true;
    activeStageId = stageId;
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

    activeStageId = stageId;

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

    if (tool === EditorTool.DRAW_PIPE) {
      resetSelectionGesture();
      resetNodeDragGesture();
      stage.setPointersPositions(event);
      const pointer = stage.getPointerPosition();
      if (!pointer) return;

      if (event.cancelable) event.preventDefault();

      const world = viewportToWorld(pointer);
      if (!Number.isFinite(world.x) || !Number.isFinite(world.y)) return;

      const rawPoint: PipePoint = { x: world.x, y: world.y };
      pipeDraftPointerWorldLatest = rawPoint;
      const constraint: PipeDraftConstraint = event.shiftKey ? "free" : "orthogonal";
      const referenceRects = snappingConfig.enabled ? ensurePipeDraftReferences() : [];

      if (pipeDraftPointsWorld.length === 0) {
        const resolved = resolvePointSnap({ point: rawPoint, referenceRects });
        pipeDraftPointsWorld.push(resolved.point);
        syncSnapGuides(resolved.snap);
        renderPipeDraft(null);
        return;
      }

      const last =
        pipeDraftPointsWorld.length > 0
          ? pipeDraftPointsWorld[pipeDraftPointsWorld.length - 1]
          : undefined;
      if (!last) return;

      const next = resolvePipeDraftNextPoint({
        last,
        raw: rawPoint,
        constraint,
        referenceRects,
      });
      if (!next) {
        hideSnapGuides();
        return;
      }

      pipeDraftPointsWorld.push(next.point);
      syncSnapGuides(next.snap);
      renderPipeDraft(null);
      return;
    }

    resetSelectionGesture();
    resetNodeDragGesture();

    stage.setPointersPositions(event);
    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    const hit = stage.getIntersection(pointer);
    if (isTransformerHit(hit)) return;

    if (tool === EditorTool.EDIT_PIPE) {
      const handleHit = resolvePipeVertexHandleHit(hit);
      if (handleHit) {
        const world = viewportToWorld(pointer);
        if (!Number.isFinite(world.x) || !Number.isFinite(world.y)) return;

        const node = nodeIdToNode.get(handleHit.nodeId);
        const pointsWorld = node ? computePipePointsWorld(node) : null;
        if (!pointsWorld) return;

        const pointIndex = handleHit.pointIndex;
        const cur = pointsWorld[pointIndex];
        if (!cur) return;

        const referenceRects = snappingConfig.enabled
          ? buildPipeAnchorReferenceRects({ excludeNodeIds: new Set([handleHit.nodeId]) })
          : [];

        if (isOrthogonalPolyline(pointsWorld)) {
          const prev = pointsWorld[pointIndex - 1];
          const next = pointsWorld[pointIndex + 1];
          if (!prev || !next) return;

          const prevSeg = getSegmentKind(prev, cur);
          const nextSeg = getSegmentKind(cur, next);
          if (!prevSeg || !nextSeg || prevSeg === nextSeg) return;

          if (event.cancelable) event.preventDefault();

          pipeVertexDrag = {
            kind: "orthogonal-corner",
            nodeId: handleHit.nodeId,
            pointIndex,
            startPointerWorld: { x: world.x, y: world.y },
            pointerWorldLatest: { x: world.x, y: world.y },
            startPointsWorld: pointsWorld,
            prevSeg,
            nextSeg,
            referenceRects,
          };
          return;
        }

        if (event.cancelable) event.preventDefault();

        pipeVertexDrag = {
          kind: "polyline-point",
          nodeId: handleHit.nodeId,
          pointIndex,
          startPointerWorld: { x: world.x, y: world.y },
          pointerWorldLatest: { x: world.x, y: world.y },
          startPointsWorld: pointsWorld,
          referenceRects,
        };
        return;
      }
    }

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

    if (tool === EditorTool.DRAW_PIPE) {
      if (pipeDraftPointsWorld.length === 0) return;
      if (event.cancelable) event.preventDefault();

      stage.setPointersPositions(event);
      const pointer = stage.getPointerPosition();
      if (!pointer) return;

      const world = viewportToWorld(pointer);
      if (!Number.isFinite(world.x) || !Number.isFinite(world.y)) return;

      const last =
        pipeDraftPointsWorld.length > 0
          ? pipeDraftPointsWorld[pipeDraftPointsWorld.length - 1]
          : undefined;
      if (!last) return;

      const rawPoint: PipePoint = { x: world.x, y: world.y };
      pipeDraftPointerWorldLatest = rawPoint;
      const constraint: PipeDraftConstraint = event.shiftKey ? "free" : "orthogonal";
      const referenceRects = snappingConfig.enabled ? ensurePipeDraftReferences() : [];
      const next = resolvePipeDraftNextPoint({
        last,
        raw: rawPoint,
        constraint,
        referenceRects,
      });

      if (!next) {
        syncSnapGuides(EMPTY_SNAP);
        renderPipeDraft(null);
        return;
      }

      syncSnapGuides(next.snap);
      renderPipeDraft(next.point);
      return;
    }

    if (pipeVertexDrag) {
      if (event.cancelable) event.preventDefault();
      stage.setPointersPositions(event);
      const pointer = stage.getPointerPosition();
      if (!pointer) return;

      const world = viewportToWorld(pointer);
      if (!Number.isFinite(world.x) || !Number.isFinite(world.y)) return;

      pipeVertexDrag.pointerWorldLatest = { x: world.x, y: world.y };

      const dx = world.x - pipeVertexDrag.startPointerWorld.x;
      const dy = world.y - pipeVertexDrag.startPointerWorld.y;

      const { pointsWorld, snap } = computePipeVertexDragPreview({
        drag: pipeVertexDrag,
        dx,
        dy,
        shiftKey: event.shiftKey,
      });

      syncSnapGuides(snap);
      applyPipeVertexPreviewFromWorldPoints({
        nodeId: pipeVertexDrag.nodeId,
        pointsWorld,
      });
      return;
    }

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

    if (tool === EditorTool.DRAW_PIPE) {
      resetNodeDragGesture();
      resetSelectionGesture();
      return;
    }

    if (pipeVertexDrag) {
      if (event.cancelable) event.preventDefault();

      stage.setPointersPositions(event);
      const pointer = stage.getPointerPosition();
      if (pointer) {
        const world = viewportToWorld(pointer);
        if (Number.isFinite(world.x) && Number.isFinite(world.y)) {
          pipeVertexDrag.pointerWorldLatest = { x: world.x, y: world.y };
        }
      }

      const dx = pipeVertexDrag.pointerWorldLatest.x - pipeVertexDrag.startPointerWorld.x;
      const dy = pipeVertexDrag.pointerWorldLatest.y - pipeVertexDrag.startPointerWorld.y;

      const nextPointsWorld = computePipeVertexDragPreview({
        drag: pipeVertexDrag,
        dx,
        dy,
        shiftKey: event.shiftKey,
      }).pointsWorld;

      const nodeId = pipeVertexDrag.nodeId;
      if (!options.onPipeEditCommit) {
        resetPipeVertexDrag({ revert: true });
        return;
      }

      const applied = applyPipeVertexPreviewFromWorldPoints({
        nodeId,
        pointsWorld: nextPointsWorld,
      });
      if (!applied) {
        resetPipeVertexDrag({ revert: true });
        resetNodeDragGesture();
        resetSelectionGesture();
        return;
      }

      pipeVertexDrag = null;
      options.onPipeEditCommit({ id: nodeId, pointsWorld: nextPointsWorld });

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

    if (tool === EditorTool.DRAW_PIPE) {
      if (event.cancelable) event.preventDefault();
      finishPipeDraw();
      return;
    }

    if (tool === EditorTool.EDIT_PIPE) {
      if (!options.onPipeEditCommit) return;
      if (selectedNodeIds.length !== 1) return;

      stage.setPointersPositions(event);
      const pointer = stage.getPointerPosition();
      if (!pointer) return;

      const hit = stage.getIntersection(pointer);
      if (isTransformerHit(hit)) return;

      const handleHit = resolvePipeVertexHandleHit(hit);
      if (handleHit) {
        const nodeId = handleHit.nodeId;
        if (selectedNodeIds[0] !== nodeId) return;

        const node = nodeIdToNode.get(nodeId);
        if (!node || node.type !== "pipe_path") return;

        const pointsWorld = computePipePointsWorld(node);
        if (!pointsWorld) return;
        if (isOrthogonalPolyline(pointsWorld)) return;

        if (pointsWorld.length <= 2) return;
        const pointIndex = handleHit.pointIndex;
        if (pointIndex < 0 || pointIndex >= pointsWorld.length) return;

        const nextPointsWorld: PipePoint[] = [];
        for (const [index, point] of pointsWorld.entries()) {
          if (index === pointIndex) continue;
          nextPointsWorld.push(point);
        }
        if (nextPointsWorld.length < 2) return;

        if (event.cancelable) event.preventDefault();

        const applied = applyPipeVertexPreviewFromWorldPoints({
          nodeId,
          pointsWorld: nextPointsWorld,
        });
        if (!applied) return;

        options.onPipeEditCommit({ id: nodeId, pointsWorld: nextPointsWorld });
        return;
      }

      const nodeId = resolveNodeIdFromHit(hit);
      if (!nodeId) return;
      if (selectedNodeIds[0] !== nodeId) return;

      const node = nodeIdToNode.get(nodeId);
      if (!node || node.type !== "pipe_path") return;

      const pointsWorld = computePipePointsWorld(node);
      if (!pointsWorld) return;

      const pointerWorld = viewportToWorld(pointer);
      if (!Number.isFinite(pointerWorld.x) || !Number.isFinite(pointerWorld.y)) return;

      const scale = worldGroup.scaleX();
      if (!Number.isFinite(scale) || scale <= 0) return;

      const isOrthogonal = isOrthogonalPolyline(pointsWorld);

      if (isOrthogonal) {
        const segment = getNearestOrthogonalSegment({
          points: pointsWorld,
          pointer: { x: pointerWorld.x, y: pointerWorld.y },
          thresholdWorld: 10 / scale,
        });
        if (!segment) return;

        let nextPointsWorld: PipePoint[] | null = null;

        if (canRemoveDoglegAtSegment({ points: pointsWorld, segmentIndex: segment.index })) {
          nextPointsWorld = removeDoglegAtSegment({
            points: pointsWorld,
            segmentIndex: segment.index,
          });
        } else {
          const grid = canvasConfig.grid;
          const baseOffset =
            grid.enabled && Number.isFinite(grid.size) && grid.size > 0 ? grid.size : 24;

          const a = pointsWorld[segment.index];
          if (!a) return;

          const deltaPerp =
            segment.kind === "h"
              ? pointerWorld.y >= a.y
                ? baseOffset
                : -baseOffset
              : pointerWorld.x >= a.x
                ? baseOffset
                : -baseOffset;

          nextPointsWorld = insertDoglegAtSegment({
            points: pointsWorld,
            segmentIndex: segment.index,
            deltaPerp,
          });
        }

        if (!nextPointsWorld) return;

        if (event.cancelable) event.preventDefault();

        const applied = applyPipeVertexPreviewFromWorldPoints({
          nodeId,
          pointsWorld: nextPointsWorld,
        });
        if (!applied) return;

        options.onPipeEditCommit({ id: nodeId, pointsWorld: nextPointsWorld });
        return;
      }

      const segment = getNearestPolylineSegment({
        points: pointsWorld,
        pointer: { x: pointerWorld.x, y: pointerWorld.y },
        thresholdWorld: 10 / scale,
      });
      if (!segment) return;

      const nextPointsWorld: PipePoint[] = [
        ...pointsWorld.slice(0, segment.index + 1),
        segment.projected,
        ...pointsWorld.slice(segment.index + 1),
      ];

      if (event.cancelable) event.preventDefault();

      const applied = applyPipeVertexPreviewFromWorldPoints({
        nodeId,
        pointsWorld: nextPointsWorld,
      });
      if (!applied) return;

      options.onPipeEditCommit({ id: nodeId, pointsWorld: nextPointsWorld });
      return;
    }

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
    const prevMode = mode;
    mode = nextMode;

    textEditOverlay.finish({ commit: false });
    resetNodeDragGesture();
    resetSelectionGesture();
    detachTransformer();
    if (prevMode === EditorMode.EDIT && nextMode !== EditorMode.EDIT) clearPipeDraft();
    resetPipeVertexDrag({ revert: true });

    applySelection(mode === EditorMode.DISPLAY ? [] : selectedNodeIds);
    applyTransformerForSelection();
    syncPipeVertexHandles();
    syncPipeFlowState();
    syncRuntimeNodeStyles();
    refreshBindingTexts();
    worldLayer.batchDraw();
    uiLayer.batchDraw();
    updateCursor();
  }

  function setTool(nextTool: EditorToolValue): void {
    if (nextTool === tool) return;
    const prevTool = tool;
    const leavingDrawPipe = prevTool === EditorTool.DRAW_PIPE && nextTool !== EditorTool.DRAW_PIPE;
    const enteringDrawPipe = prevTool !== EditorTool.DRAW_PIPE && nextTool === EditorTool.DRAW_PIPE;

    if (isEditMode() && leavingDrawPipe && pipeDraftPointsWorld.length >= 2) {
      options.onPipeDrawCommit?.({ pointsWorld: pipeDraftPointsWorld });
    }

    if (leavingDrawPipe || enteringDrawPipe) clearPipeDraft();
    resetPipeVertexDrag({ revert: true });

    tool = nextTool;
    resetNodeDragGesture();
    resetSelectionGesture();

    if (tool === EditorTool.DRAW_PIPE) detachTransformer();
    else applyTransformerForSelection();

    syncPipeVertexHandles();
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
    if (!snappingConfig.enabled) hideSnapGuides();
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
    getUiMessages: () => stageUiMessages,
    textEditOverlay,
    onNodeTextPatch: options.onNodeTextPatch,
  });

  async function exportPng(options: ExportPngOptions): Promise<Blob> {
    if (pipeVertexHandles.length === 0) return pngExporter.exportPng(options);

    const handles = [...pipeVertexHandles];
    const prevVisibilities = handles.map((handle) => handle.visible());
    for (const handle of handles) handle.visible(false);

    try {
      return await pngExporter.exportPng(options);
    } finally {
      for (const [index, handle] of handles.entries()) {
        const visible = prevVisibilities[index];
        if (typeof visible === "boolean") handle.visible(visible);
      }
      stage.batchDraw();
    }
  }

  applyUiTheme();
  stage.batchDraw();

  return {
    stage,
    setMode,
    setTool,
    setSize,
    setCanvasConfig,
    setSnappingConfig,
    setNodes,
    setSelection,
    setBindingValues,
    setUiTheme,
    setUiMessages,
    refreshMaterialDependentNodes,
    clientToWorldPoint,
    zoomBy,
    resetView,
    fitToWorld,
    exportPng,
    destroy: () => {
      stageDestroyed = true;
      stopFlowLoop();
      stopBlinkLoop();
      if (activeStageId === stageId) activeStageId = 0;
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
