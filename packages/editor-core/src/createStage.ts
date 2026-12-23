import {
  CanvasSizeMode,
  type CanvasConfig,
  type NodeInstance,
  type TopologicalConnection,
} from "./types/schema";
import { EditorMode, EditorTool, type SnappingConfig } from "./types/interaction";
import { MIN_NODE_SIZE } from "./utils/render";
import { isInstanceConnectionPortEditableNode } from "./commands/connectionPortCommands";
import type { NodeRenderRef, StageSize } from "./stage/types";
import { getWorldSize } from "./stage/math";
import { createPngExporter } from "./stage/exportPng";
import { createImageCache, type StageImage } from "./stage/imageCache";
import { createNodeRenderer } from "./stage/nodeRenderer";
import { createTextEditOverlay } from "./stage/textEditOverlay";
import {
  attachTransformerHandlers,
  type TransformerControllerHandle,
} from "./stage/transformerController";

import { normalizeSnappingConfig } from "./stage/createStage/helpers";
import { createBindingOverlays } from "./stage/createStage/bindingOverlays";
import { createAgentHighlights } from "./stage/createStage/agentHighlights";
import { createConnectionPortOverlays } from "./stage/createStage/connectionPortOverlays";
import { createConnectionRouteCrossingRenderer } from "./stage/createStage/connectionRouteCrossings";
import {
  createConnectionRouteEdit,
  type ConnectionRouteEditHandle,
} from "./stage/createStage/connectionRouteEdit";
import {
  DEFAULT_POLYGON_SIDES,
  DEFAULT_SNAPPING_THRESHOLD_PX,
  DEFAULT_STAGE_UI_MESSAGES,
  DEFAULT_STAGE_UI_THEME,
  DEFAULT_TEXT_FILL,
  DEFAULT_TEXT_FONT_SIZE,
  MAX_ZOOM_SCALE,
  MIN_TEXT_BOX_SIZE,
  MIN_ZOOM_SCALE,
  PIPE_FLOW_OVERLAY_COLOR,
  PIPE_FLOW_OVERLAY_DASH,
  PIPE_FLOW_OVERLAY_OPACITY,
  TRANSPARENT_FILL,
  ZOOM_SCALE_BY,
} from "./stage/createStage/constants";
import { createInput } from "./stage/createStage/input";
import { createMaterialResolver } from "./stage/createStage/materialResolver";
import { createModeTool } from "./stage/createStage/modeTool";
import { createNodeRefresh } from "./stage/createStage/nodeRefresh";
import { createNodeRenderUpdate } from "./stage/createStage/nodeRenderUpdate";
import { createNodeTheme } from "./stage/createStage/nodeTheme";
import { createNodeTree } from "./stage/createStage/nodeTree";
import { createPipeAnchorReference } from "./stage/createStage/pipeAnchors";
import { createPipeDraft } from "./stage/createStage/pipeDraft";
import { createPipeEdit, type PipeEditHandle } from "./stage/createStage/pipeEdit";
import { createPipeSnap } from "./stage/createStage/pipeSnap";
import { createRuntimeDisplay } from "./stage/createStage/runtimeDisplay";
import { createSelection } from "./stage/createStage/selection";
import { createStageScene } from "./stage/createStage/scene";
import { createSnapGuides } from "./stage/createStage/snapGuides";
import { createStageUi } from "./stage/createStage/stageUi";
import { createTopologyConnectionDraft } from "./stage/createStage/topologyConnectionDraft";
import { createCanvasUnderlay } from "./stage/createStage/underlay";
import { createViewTransform } from "./stage/createStage/viewTransform";
import type {
  EditBindingOverlaysPayload,
  CreateStageOptions,
  ConnectionPortEditIntent,
  ConnectionPortEditTarget,
  StageHandle,
} from "./stage/createStage/publicTypes";

export type { StageSize } from "./stage/types";
export type {
  CreateStageOptions,
  AgentHighlightCandidate,
  ConnectionPortAvailability,
  ConnectionPortClarificationCandidate,
  ConnectionPortEditIntent,
  ConnectionPortEditTarget,
  ConnectionPortPlacementProposal,
  ConnectionPortOverlayContext,
  ConnectionPortOverlayTarget,
  ConnectionRerouteRequestPayload,
  ConnectionRouteWaypointsCommitPayload,
  CreateTopologyConnectionCommitPayload,
  SelectedBindingTarget,
  EditBindingOverlaysPayload,
  ExportPngOptions,
  StageHandle,
  TopologyReconnectCommitPayload,
} from "./stage/createStage/publicTypes";

let stageSeq = 0;
let activeStageId = 0;

function nextStageId(): number {
  stageSeq += 1;
  return stageSeq;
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
  let stageDestroyed = false;
  let lifecycleGeneration = 0;

  let worldSize: StageSize = getWorldSize(canvasConfig, stageSize);

  const modeTool = createModeTool({
    initialMode: options.mode ?? EditorMode.EDIT,
    initialTool: EditorTool.SELECT,
    onToolRequest: options.onToolRequest,
    onPipeDrawCommit: options.onPipeDrawCommit,
    isAlive: () => !stageDestroyed,
    getLifecycleGeneration: () => lifecycleGeneration,
  });

  const initialTheme = options.uiTheme ?? DEFAULT_STAGE_UI_THEME;
  const initialMessages = options.uiMessages ?? DEFAULT_STAGE_UI_MESSAGES;

  const scene = createStageScene({
    container,
    stageSize,
    worldSize,
    getStageSize: () => stageSize,
    uiTheme: initialTheme,
    minNodeSize: MIN_NODE_SIZE,
  });

  const {
    stage,
    content,
    gridLayer,
    worldLayer,
    uiLayer,
    background,
    underlayGroup,
    grid,
    worldGroup,
    worldBoundsRect,
    nodesGroup,
    routeCrossingsGroup,
    connectionPortOverlaysGroup,
    agentHighlightsGroup,
    bindingOverlaysGroup,
    pipeDraftLine,
    topologyConnectionDraftLine,
    selectionRect,
    verticalGuideLine,
    horizontalGuideLine,
    transformer,
  } = scene;

  const DRAG_THRESHOLD = 3;
  const PIPE_VERTEX_HANDLE_RADIUS = 6;

  let input: ReturnType<typeof createInput> | null = null;
  let pipeEdit: PipeEditHandle | null = null;
  let connectionRouteEdit: ConnectionRouteEditHandle | null = null;
  let transformerController: TransformerControllerHandle | null = null;

  const nodeIdToRender = new Map<string, NodeRenderRef>();
  const nodeIdToNode = new Map<string, NodeInstance>();
  let topologicalConnections: TopologicalConnection[] = [];
  let connectionPortEditTarget: ConnectionPortEditTarget | null = null;
  let connectionPortExitInProgress = false;
  let refreshConnectionPortOverlaysForScale = (): void => {};
  let notifyUnderlayViewportChange = (): void => {};

  const agentHighlights = createAgentHighlights({
    group: agentHighlightsGroup,
    worldGroup,
    worldLayer,
    nodeIdToRender,
  });

  const imageCache = createImageCache();
  const viewTransform = createViewTransform({
    stage,
    content,
    background,
    underlayGroup,
    grid,
    gridLayer,
    worldLayer,
    worldGroup,
    worldBoundsRect,
    getStageSize: () => stageSize,
    getWorldSize: () => worldSize,
    minZoomScale: MIN_ZOOM_SCALE,
    maxZoomScale: MAX_ZOOM_SCALE,
    zoomScaleBy: ZOOM_SCALE_BY,
    onScaleChange: () => {
      pipeEdit?.applyHandleScale();
      connectionRouteEdit?.applyHandleScale();
      refreshConnectionPortOverlaysForScale();
    },
    onViewportChange: () => {
      notifyUnderlayViewportChange();
      bindings.refresh();
    },
  });

  const snapGuides = createSnapGuides({
    uiLayer,
    verticalGuideLine,
    horizontalGuideLine,
    getStageSize: () => stageSize,
    worldToViewportX: viewTransform.worldToViewportX,
    worldToViewportY: viewTransform.worldToViewportY,
  });

  const pipeSnap = createPipeSnap({
    getSnappingConfig: () => snappingConfig,
    getCanvasConfig: () => canvasConfig,
    getWorldScale: () => worldGroup.scaleX(),
  });

  const ui = createStageUi({
    initialTheme,
    initialMessages,
    worldBoundsRect,
    pipeDraftLine,
    selectionRect,
    verticalGuideLine,
    horizontalGuideLine,
    transformer,
  });

  const underlay = createCanvasUnderlay({
    group: underlayGroup,
    gridLayer,
    renderer: options.underlayRenderer,
    resolveUnderlaySrc: options.resolveUnderlaySrc,
    getStageSize: () => stageSize,
    getViewTransform: () => ({
      scale: worldGroup.scaleX(),
      position: worldGroup.position(),
    }),
    getUiTheme: ui.getUiTheme,
    getUiMessages: ui.getUiMessages,
    isStageDestroyed: () => stageDestroyed,
  });
  notifyUnderlayViewportChange = underlay.handleViewportChange;

  const connectionPortOverlays = createConnectionPortOverlays({
    group: connectionPortOverlaysGroup,
    worldLayer,
    nodeIdToNode,
    getUiTheme: ui.getUiTheme,
    getWorldScale: () => worldGroup.scaleX(),
    isPortOccupied: (nodeId, portId) =>
      topologicalConnections.some(
        (connection) =>
          (connection.source.nodeId === nodeId && connection.source.portId === portId) ||
          (connection.target.nodeId === nodeId && connection.target.portId === portId),
      ),
    getTopologicalConnections: () => topologicalConnections,
  });
  refreshConnectionPortOverlaysForScale = connectionPortOverlays.refresh;

  const material = createMaterialResolver({
    resolveMaterialByType: options.resolveMaterialByType,
  });

  let editOverlays: EditBindingOverlaysPayload | null = null;
  const bindings = createBindingOverlays({
    getPayload: () => editOverlays,
    isEditMode: () => modeTool.getMode() === EditorMode.EDIT,
    group: bindingOverlaysGroup,
    hasPorts: (id) => !!nodeIdToNode.get(id)?.connectionPorts?.length,
    nodeIdToRender,
    getUiTheme: ui.getUiTheme,
    enabled: () =>
      !stageDestroyed &&
      modeTool.getMode() === EditorMode.EDIT &&
      modeTool.getTool() === EditorTool.SELECT &&
      !connectionPortEditTarget,
    applyTransformer: (): void => selection.applyTransformerForSelection(),
    onChange: options.onBindingSelectionChange,
  });

  const selection = createSelection({
    getMode: modeTool.getMode,
    getTool: modeTool.getTool,
    nodeIdToRender,
    nodeIdToNode,
    transformer,
    uiLayer,
    worldLayer,
    resolveRenderTypeForNodeType: material.resolveRenderTypeForNodeType,
    onSelectionChange: options.onSelectionChange,
    syncPipeEditHandles: () => {
      pipeEdit?.syncHandles();
      connectionRouteEdit?.syncHandles();
    },
    onBeforeSelectionChange: ({ preserveInputGesture }) =>
      restorePreviewsForSelectionChange(preserveInputGesture),
    isAlive: () => !stageDestroyed,
    getLifecycleGeneration: () => lifecycleGeneration,
    hasSelectedBinding: () => !!bindings.getSelected(),
    onSelectionApplied: (ids) => {
      connectionPortOverlays.setSelection(ids);
      bindings.setSelection(ids);
    },
  });

  const nodeRenderer = createNodeRenderer({
    resolveRenderTypeForNodeType: material.resolveRenderTypeForNodeType,
    resolveSrcForNodeType: material.resolveSrcForNodeType,
    getCachedImage: imageCache.getCachedImage,
    loadHtmlImage: imageCache.loadHtmlImage,
    isStageDestroyed: () => stageDestroyed,
    requestWorldDraw: () => worldLayer.batchDraw(),
    defaultPolygonSides: DEFAULT_POLYGON_SIDES,
    defaultTextFontSize: DEFAULT_TEXT_FONT_SIZE,
    defaultTextFill: DEFAULT_TEXT_FILL,
    getUiTheme: ui.getUiTheme,
    getUiMessages: ui.getUiMessages,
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
    getUiTheme: ui.getUiTheme,
    onNodeTextPatch: options.onNodeTextPatch,
    updateCursor: () => input?.updateCursor(),
    requestWorldDraw: () => worldLayer.batchDraw(),
    requestUiDraw: () => uiLayer.batchDraw(),
  });

  const nodeRenderUpdate = createNodeRenderUpdate({
    resolveRenderTypeForNodeType: material.resolveRenderTypeForNodeType,
    getTextContentFromNode: nodeRenderer.getTextContentFromNode,
    getActiveTextEditNodeId: textEditOverlay.getActiveNodeId,
    getUiTheme: ui.getUiTheme,
    getUiMessages: ui.getUiMessages,
    defaultPolygonSides: DEFAULT_POLYGON_SIDES,
    defaultTextFontSize: DEFAULT_TEXT_FONT_SIZE,
    defaultTextFill: DEFAULT_TEXT_FILL,
    pipeFlowOverlayDash: PIPE_FLOW_OVERLAY_DASH,
    pipeFlowOverlayColor: PIPE_FLOW_OVERLAY_COLOR,
    pipeFlowOverlayOpacity: PIPE_FLOW_OVERLAY_OPACITY,
  });

  const nodeTheme = createNodeTheme({
    nodeIdToRender,
    nodeIdToNode,
    getActiveTextEditNodeId: textEditOverlay.getActiveNodeId,
    getTextContentFromNode: nodeRenderer.getTextContentFromNode,
    getUiTheme: ui.getUiTheme,
    getUiMessages: ui.getUiMessages,
    transparentFill: TRANSPARENT_FILL,
    worldLayer,
  });

  const nodeTree = createNodeTree({
    nodesGroup,
    nodeRenderer,
    textEditOverlay,
    nodeIdToRender,
    nodeIdToNode,
    detachTransformer: selection.detachTransformer,
    renderUpdate: nodeRenderUpdate,
  });

  const connectionRouteCrossings = createConnectionRouteCrossingRenderer({
    group: routeCrossingsGroup,
    getBackgroundColor: () => canvasConfig.backgroundColor,
  });

  const runtimeDisplay = createRuntimeDisplay({
    worldGroup,
    routeCuts: connectionRouteCrossings.cuts,
    getTraceConnections: () => topologicalConnections,
    imageCache,
    resolveMaterialByType: material.resolveMaterialForNodeType,
    onRotationEnd: options.onRotationEnd,
    uiLayer,
    getCanvas: () => canvasConfig,
    getUiMessages: ui.getUiMessages,
    getEditPreview: () => editOverlays,
    nodeIdToRender,
    nodeIdToNode,
    worldLayer,
    getMode: modeTool.getMode,
  });

  const pipeAnchors = createPipeAnchorReference({
    worldGroup,
    nodeIdToRender,
    nodeIdToNode,
  });

  const pipeDraft = createPipeDraft({
    pipeDraftLine,
    snapGuides,
    pipeSnap,
    getMode: modeTool.getMode,
    getTool: modeTool.getTool,
    getSnappingEnabled: () => snappingConfig.enabled,
    buildPipeAnchorReferenceRects: () => pipeAnchors.buildPipeAnchorReferenceRects(),
    requestWorldDraw: () => worldLayer.batchDraw(),
    requestToolChange: modeTool.requestToolChange,
    onCommit: (pointsWorld) => {
      options.onPipeDrawCommit?.({ pointsWorld });
    },
  });

  const topologyConnectionDraft = createTopologyConnectionDraft({
    previewLine: topologyConnectionDraftLine,
    connectionPortOverlays,
    nodeIdToNode,
    getTopologicalConnections: () => topologicalConnections,
    getMode: modeTool.getMode,
    getTool: modeTool.getTool,
    getWorldScale: () => worldGroup.scaleX(),
    requestWorldDraw: () => worldLayer.batchDraw(),
    requestToolChange: modeTool.requestToolChange,
    onCommit: options.onTopologyConnectionCreateCommit,
  });

  pipeEdit = createPipeEdit({
    worldGroup,
    worldLayer,
    nodeIdToRender,
    nodeIdToNode,
    snapGuides,
    pipeSnap,
    buildPipeAnchorReferenceRects: pipeAnchors.buildPipeAnchorReferenceRects,
    getMode: modeTool.getMode,
    getTool: modeTool.getTool,
    getCanvasConfig: () => canvasConfig,
    getSelectedNodeIds: selection.getSelectedNodeIds,
    getSnappingEnabled: () => snappingConfig.enabled,
    getUiTheme: ui.getUiTheme,
    pipeVertexHandleRadius: PIPE_VERTEX_HANDLE_RADIUS,
    onCommit: options.onPipeEditCommit,
  });

  connectionRouteEdit = createConnectionRouteEdit({
    worldGroup,
    worldLayer,
    nodeIdToRender,
    nodeIdToNode,
    connectionPortOverlays,
    getTopologicalConnections: () => topologicalConnections,
    getMode: modeTool.getMode,
    getSelectedNodeIds: selection.getSelectedNodeIds,
    isInteractionSuppressed: () => connectionPortEditTarget !== null,
    getUiTheme: ui.getUiTheme,
    handleRadius: PIPE_VERTEX_HANDLE_RADIUS,
    onReconnectCommit: options.onTopologyReconnectCommit,
    onWaypointsCommit: options.onConnectionRouteWaypointsCommit,
  });

  transformerController = attachTransformerHandlers({
    transformer,
    nodeIdToRender,
    nodeIdToNode,
    resolveRenderTypeForNodeType: material.resolveRenderTypeForNodeType,
    minNodeSize: MIN_NODE_SIZE,
    defaultPolygonSides: DEFAULT_POLYGON_SIDES,
    onNodesVisualPatch: options.onNodesVisualPatch,
    requestWorldDraw: () => worldLayer.batchDraw(),
    requestUiDraw: () => uiLayer.batchDraw(),
  });

  function hasExternalSpatialPreview(): boolean {
    return (
      (transformerController?.getActiveTargetIds().length ?? 0) > 0 ||
      pipeEdit?.hasDrag() === true ||
      connectionRouteEdit?.hasDrag() === true ||
      pipeDraft.hasPoints() ||
      topologyConnectionDraft.isVisible()
    );
  }

  function restoreExternalSpatialPreviews(): void {
    transformerController?.restore();
    pipeEdit?.restoreDrag();
    connectionRouteEdit?.restoreDrag();
    if (pipeDraft.hasPoints()) pipeDraft.clear();
    if (topologyConnectionDraft.isVisible()) topologyConnectionDraft.clear();
    snapGuides.hide();
  }

  function restoreSpatialPreviews(): void {
    input?.restoreSpatialGesture();
    restoreExternalSpatialPreviews();
  }

  function discardSpatialPreviews(): void {
    input?.discardSpatialGesture();
    transformerController?.discard();
    pipeEdit?.discardDrag();
    connectionRouteEdit?.discardDrag();
    if (pipeDraft.hasPoints()) pipeDraft.clear();
    if (topologyConnectionDraft.isVisible()) topologyConnectionDraft.clear();
    snapGuides.hide();
  }

  function discardRenderBoundPreviews(): void {
    discardSpatialPreviews();
    textEditOverlay.discard();
  }

  function cancelActivePreview(): void {
    if (stageDestroyed) return;
    lifecycleGeneration += 1;
    restoreSpatialPreviews();
    textEditOverlay.finish({ commit: false });
    connectionPortOverlays.setConnectionContext(null);
  }

  function restorePreviewsForContextChange(): void {
    bindings.reset();
    restoreSpatialPreviews();
    textEditOverlay.finish({ commit: false });
    connectionPortOverlays.setConnectionContext(null);
  }

  function restorePreviewsForSelectionChange(preserveInputGesture: boolean): void {
    if (preserveInputGesture) restoreExternalSpatialPreviews();
    else restoreSpatialPreviews();
    textEditOverlay.finish({ commit: false });
  }

  function setConnectionPortEditTarget(target: ConnectionPortEditTarget | null): void {
    if (stageDestroyed) return;
    restoreSpatialPreviews();
    textEditOverlay.finish({ commit: false });
    const canEditConnectionPorts =
      !connectionPortExitInProgress &&
      modeTool.getMode() === EditorMode.EDIT &&
      modeTool.getTool() === EditorTool.SELECT;
    connectionPortEditTarget = target && canEditConnectionPorts ? { ...target } : null;
    if (connectionPortEditTarget) bindings.reset();
    transformer.listening(connectionPortEditTarget === null);
    connectionPortOverlays.setEditTarget(connectionPortEditTarget);
    connectionRouteEdit?.syncHandles();
    input?.updateCursor();
  }

  function emitConnectionPortEditIntent(intent: ConnectionPortEditIntent): void {
    const isExit = intent.kind === "exit";
    if (isExit) connectionPortExitInProgress = true;
    if (intent.kind === "select") {
      connectionPortEditTarget = { nodeId: intent.nodeId, selectedPortId: intent.portId };
      connectionPortOverlays.setEditTarget(connectionPortEditTarget);
    } else if (intent.kind === "place") {
      connectionPortEditTarget = {
        nodeId: intent.nodeId,
        placement: { position: { ...intent.position }, outward: { ...intent.outward } },
      };
      connectionPortOverlays.setEditTarget(connectionPortEditTarget);
    } else if (intent.kind === "cancel-placement") {
      connectionPortEditTarget = { nodeId: intent.nodeId };
      connectionPortOverlays.setEditTarget(connectionPortEditTarget);
    } else if (intent.kind === "exit") {
      connectionPortEditTarget = null;
      transformer.listening(true);
      connectionPortOverlays.setEditTarget(null);
    }
    connectionRouteEdit?.syncHandles();
    input?.updateCursor();
    try {
      options.onConnectionPortEditIntent?.(intent);
    } finally {
      if (isExit) connectionPortExitInProgress = false;
    }
  }

  function exitConnectionPortEdit(
    reason: Extract<ConnectionPortEditIntent, { kind: "exit" }>["reason"],
  ): void {
    const target = connectionPortEditTarget;
    if (!target) return;
    emitConnectionPortEditIntent({ kind: "exit", nodeId: target.nodeId, reason });
  }

  input = createInput({
    bindings,
    onBindingPositionCommit: options.onBindingPositionCommit,
    stageId,
    activateStage: () => {
      activeStageId = stageId;
    },
    isActiveStage: () => activeStageId === stageId,
    stage,
    content,
    worldGroup,
    gridLayer,
    worldLayer,
    uiLayer,
    transformer,
    selectionRect,
    viewTransform,
    getStageSize: () => stageSize,
    getWorldSize: () => worldSize,
    nodeIdToRender,
    nodeIdToNode,
    getMode: modeTool.getMode,
    getTool: modeTool.getTool,
    getSelectedNodeIds: selection.getSelectedNodeIds,
    getCanvasConfig: () => canvasConfig,
    getSnappingConfig: () => snappingConfig,
    snapGuides,
    pipeDraft,
    pipeEdit,
    connectionRouteEdit,
    topologyConnectionDraft,
    textEditOverlay,
    connectionPortOverlays,
    getConnectionPortEditTarget: () => connectionPortEditTarget,
    getLifecycleGeneration: () => lifecycleGeneration,
    onConnectionPortEditIntent: emitConnectionPortEditIntent,
    requestSelectionChange: selection.requestSelectionChange,
    requestToolChange: modeTool.requestToolChange,
    onNodesVisualPatch: options.onNodesVisualPatch,
    hasExternalSpatialPreview,
    restoreExternalSpatialPreviews,
    refreshActiveTextPosition: textEditOverlay.refreshPosition,
    dragThreshold: DRAG_THRESHOLD,
    zoomScaleBy: ZOOM_SCALE_BY,
  });

  const nodeRefresh = createNodeRefresh({
    getTool: modeTool.getTool,
    isStageDestroyed: () => stageDestroyed,
    nodeTree,
    pipeDraft,
    getPipeEdit: () => pipeEdit,
    selection,
    runtimeDisplay,
    requestWorldDraw: () => worldLayer.batchDraw(),
    discardSpatialPreviews,
    discardRenderBoundPreviews,
  });

  modeTool.attach({
    selection,
    pipeDraft,
    getPipeEdit: () => pipeEdit,
    runtimeDisplay,
    worldLayerBatchDraw: () => worldLayer.batchDraw(),
    uiLayerBatchDraw: () => uiLayer.batchDraw(),
    getInput: () => input,
    restorePreviewsForContextChange,
    topologyConnectionDraft,
  });

  ui.attach({
    nodeTheme,
    textEditOverlay,
    worldLayer,
    uiLayer,
    getPipeEdit: () => pipeEdit,
    underlay,
  });

  function setSize(size: StageSize): void {
    restoreSpatialPreviews();
    stageSize = viewTransform.setStageSize(size);

    if (canvasConfig.sizeMode === CanvasSizeMode.FIT) {
      worldSize = viewTransform.setWorldSize(getWorldSize(canvasConfig, stageSize));
    }

    viewTransform.clampWorldGroupPosition();
    gridLayer.batchDraw();
    stage.batchDraw();
    textEditOverlay.refreshPosition();
  }

  function setCanvasConfig(canvas: CanvasConfig): void {
    if (stageDestroyed) return;
    restoreSpatialPreviews();
    canvasConfig = canvas;
    runtimeDisplay.syncMotionState();
    background.fill(canvas.backgroundColor);
    grid.setGrid(canvas.grid);
    underlay.setUnderlay(canvas.underlay);

    worldSize = viewTransform.setWorldSize(getWorldSize(canvas, stageSize));
    connectionRouteCrossings.sync([...nodeIdToNode.values()], topologicalConnections);
    viewTransform.clampWorldGroupPosition();
    gridLayer.batchDraw();
    worldLayer.batchDraw();
    textEditOverlay.refreshPosition();
  }

  function setSnappingConfig(config: SnappingConfig): void {
    snappingConfig = normalizeSnappingConfig(config, DEFAULT_SNAPPING_THRESHOLD_PX);
    if (!snappingConfig.enabled) snapGuides.hide();
  }

  const pngExporter = createPngExporter({
    stage,
    background,
    underlayGroup,
    setGridViewTransform: grid.setViewTransform,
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
    getSelectedNodeIds: selection.getSelectedNodeIds,
    applySelection: selection.applySelection,
    applyTransformerForSelection: selection.applyTransformerForSelection,
    getTransientHiddenNodes: () => [
      grid.shape,
      uiLayer,
      ...(pipeEdit?.getHandles() ?? []),
      ...(connectionRouteEdit?.getHandles() ?? []),
      connectionPortOverlaysGroup,
      agentHighlightsGroup,
      bindingOverlaysGroup,
      pipeDraftLine,
      topologyConnectionDraftLine,
    ],
    prepareUnderlayExport: underlay.prepareExport,
    getUiMessages: ui.getUiMessages,
    textEditOverlay,
    isStageDestroyed: () => stageDestroyed,
  });

  function zoomBy(multiplier: number): void {
    restoreSpatialPreviews();
    viewTransform.zoomBy(multiplier);
    textEditOverlay.refreshPosition();
  }

  function resetView(): void {
    restoreSpatialPreviews();
    viewTransform.resetView();
    textEditOverlay.refreshPosition();
  }

  function fitToWorld(): void {
    restoreSpatialPreviews();
    viewTransform.fitToWorld();
    textEditOverlay.refreshPosition();
  }

  function exportScene() {
    return {
      size: stageSize,
      canvas: canvasConfig,
      nodes: [...nodeIdToNode.values()],
      connections: topologicalConnections,
    };
  }
  const batches = new WeakMap<object, ReturnType<typeof exportScene>>();
  function destroy(): void {
    if (stageDestroyed) return;
    lifecycleGeneration += 1;
    restorePreviewsForContextChange();
    stageDestroyed = true;
    underlay.destroy();
    connectionPortOverlays.clear();
    if (activeStageId === stageId) activeStageId = 0;
    transformerController?.destroy();
    input?.destroy();
    runtimeDisplay.destroy();
    imageCache.prune(true);
    snapGuides.hide();
    stage.destroy();
  }

  ui.applyUiTheme();
  stage.batchDraw();

  return {
    stage,
    setMode: (mode) => {
      if (mode !== modeTool.getMode()) runtimeDisplay.setProcessTrace(null);
      modeTool.setMode(mode);
      if (mode !== EditorMode.EDIT) exitConnectionPortEdit("mode-change");
      connectionRouteEdit?.syncHandles();
    },
    setTool: (tool) => {
      modeTool.setTool(tool);
      if (tool !== EditorTool.SELECT) exitConnectionPortEdit("tool-change");
      connectionRouteEdit?.syncHandles();
    },
    setSize,
    setCanvasConfig,
    setSnappingConfig,
    setNodes: (nodes) => {
      if (stageDestroyed) return;
      runtimeDisplay.setProcessTrace(null);
      lifecycleGeneration += 1;
      runtimeDisplay.clearStyles();
      connectionRouteCrossings.sync(nodes, topologicalConnections);
      nodeRefresh.setNodes(nodes);
      imageCache.prune();
      bindings.refresh();
      if (connectionPortEditTarget) {
        const targetNode = nodeIdToNode.get(connectionPortEditTarget.nodeId);
        if (
          !targetNode ||
          !isInstanceConnectionPortEditableNode(
            targetNode,
            material.resolveRenderTypeForNodeType(targetNode.type),
          )
        ) {
          exitConnectionPortEdit("target-lost");
        }
      }
      connectionRouteEdit?.syncHandles();
      agentHighlights.refresh();
      connectionPortOverlays.refresh();
      if (modeTool.getTool() === EditorTool.CONNECT_TOPOLOGY) topologyConnectionDraft.activate();
    },
    setTopologicalConnections: (connections) => {
      if (stageDestroyed) return;
      runtimeDisplay.setProcessTrace(null);
      topologicalConnections = connections.map((connection) => ({
        ...connection,
        source: { ...connection.source },
        target: { ...connection.target },
      }));
      connectionRouteCrossings.sync([...nodeIdToNode.values()], topologicalConnections);
      topologyConnectionDraft.refresh();
      connectionRouteEdit?.syncHandles();
      connectionPortOverlays.refresh();
    },
    setSelection: (selectedNodeIds) => {
      if (
        connectionPortEditTarget &&
        (selectedNodeIds.length !== 1 || selectedNodeIds[0] !== connectionPortEditTarget.nodeId)
      ) {
        exitConnectionPortEdit("selection-change");
      }
      selection.setSelection(selectedNodeIds);
    },
    setConnectionPortContext: (context) => connectionPortOverlays.setConnectionContext(context),
    setConnectionPortClarification: (candidates) =>
      connectionPortOverlays.setClarificationCandidates(candidates),
    setConnectionPortEditTarget,
    setAgentHighlights: agentHighlights.setHighlights,
    clearAgentHighlights: agentHighlights.clear,
    setSelectedBinding(target) {
      if (stageDestroyed) return;
      const current = bindings.getSelected();
      if (current?.nodeId === target?.nodeId && current?.bindingId === target?.bindingId) return;
      restoreSpatialPreviews();
      bindings.select(target, false);
    },
    setEditBindingOverlays(payload) {
      if (stageDestroyed) return;
      editOverlays = payload;
      runtimeDisplay.refreshBindingTexts();
      bindings.refresh();
    },
    setMotionPaused: runtimeDisplay.setMotionPaused,
    inspectMotion: runtimeDisplay.inspectMotion,
    setMotionSources: runtimeDisplay.setMotionSources,
    motionEvents: runtimeDisplay.motionEvents,
    seekSimulation: runtimeDisplay.seekSimulation,
    setMotionSimulation: runtimeDisplay.setMotionSimulation,
    getMotionMetrics: runtimeDisplay.getMotionMetrics,
    observeMotionMetrics: runtimeDisplay.observeMotionMetrics,
    setProcessTrace: runtimeDisplay.setProcessTrace,
    setMotionViewer: runtimeDisplay.setMotionViewer,
    setMotionPreview: runtimeDisplay.setMotionPreview,
    setBindingValues: runtimeDisplay.setBindingValues,
    setUiTheme: (theme) => {
      ui.setUiTheme(theme);
      bindings.refresh();
      connectionRouteEdit?.applyHandleTheme();
      connectionPortOverlays.refresh();
    },
    setUiMessages(messages) {
      ui.setUiMessages(messages);
      runtimeDisplay.syncMotionState();
    },
    refreshMaterialDependentNodes: () => {
      if (stageDestroyed) return;
      lifecycleGeneration += 1;
      nodeRefresh.refreshMaterialDependentNodes();
      imageCache.prune();
      bindings.refresh();
      agentHighlights.refresh();
      connectionPortOverlays.refresh();
    },
    clientToWorldPoint: viewTransform.clientToWorldPoint,
    zoomBy,
    resetView,
    fitToWorld,
    cancelActivePreview,
    async exportPng(request) {
      request.signal?.throwIfAborted();
      if (!request.source || request.source === "current") {
        const pending: Promise<StageImage | void>[] = imageCache.pending();
        for (const render of nodeIdToRender.values())
          if (render.frameReady) pending.push(render.frameReady);
        const capture = async () => {
          if (pending.length) await Promise.allSettled(pending);
          request.signal?.throwIfAborted();
          return pngExporter.exportPng(request);
        };
        const { signal } = request;
        if (!signal) return capture();
        return new Promise<Blob>((resolve, reject) => {
          const cancel = () => reject(signal.reason);
          signal.addEventListener("abort", cancel, { once: true });
          void capture()
            .then(resolve, reject)
            .finally(() => signal.removeEventListener("abort", cancel));
        });
      }
      if (stageDestroyed) throw new Error(ui.getUiMessages().exportPng.unknownDetail);
      const isolated = createStage(document.createElement("div"), {
        uiTheme: ui.getUiTheme(),
        uiMessages: ui.getUiMessages(),
        resolveMaterialByType: options.resolveMaterialByType,
        underlayRenderer: options.underlayRenderer,
        resolveUnderlaySrc: options.resolveUnderlaySrc,
      });
      try {
        const { batch } = request;
        let scene = batch && batches.get(batch);
        if (!scene) {
          if (batch) {
            // The document is JSON. Snapshot reactive proxies without retaining the live stage.
            const snapshot = JSON.parse(JSON.stringify(exportScene())) as ReturnType<
              typeof exportScene
            >;
            batches.set(batch, snapshot);
            scene = snapshot;
          } else scene = exportScene();
        }
        isolated.setSize(scene.size);
        isolated.setCanvasConfig(scene.canvas);
        isolated.setNodes(scene.nodes);
        isolated.setTopologicalConnections(scene.connections);
        if (request.source === "simulation") {
          if (!Number.isFinite(request.at) || request.at < 0 || !request.frames.length)
            throw new RangeError("Invalid PNG simulation time or frames");
          isolated.seekSimulation(request.frames, request.at);
        }
        return await isolated.exportPng({ ...request, source: "current" });
      } finally {
        isolated.destroy();
      }
    },
    destroy,
  };
}
