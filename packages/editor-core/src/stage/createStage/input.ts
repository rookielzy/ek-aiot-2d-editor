import Konva from "konva";

import type { ConnectionPort, NodeInstance, PipePoint } from "../../types/schema";
import {
  deriveInitialConnectionPortOutward,
  projectConnectionPortPose,
  unprojectConnectionPortOutward,
  unprojectConnectionPortPosition,
  unprojectConnectionPortPositionClamped,
} from "../../geometry/connectionPortProjection";
import {
  EditorMode,
  EditorTool,
  type EditorMode as EditorModeValue,
  type EditorTool as EditorToolValue,
  type SnappingConfig,
} from "../../types/interaction";
import { isEditableTarget } from "../../utils/dom";
import { isTextNodeType } from "../../utils/nodeTypes";

import type { NodeRenderRef, StageSize } from "../types";
import { normalizeRect } from "../math";
import type { TextEditOverlayHandle } from "../textEditOverlay";

import type { PipeDraftHandle } from "./pipeDraft";
import type { PipeEditHandle } from "./pipeEdit";
import type { ConnectionRouteEditHandle } from "./connectionRouteEdit";
import type { SnapGuidesHandle } from "./snapGuides";
import type { TopologyConnectionDraftHandle } from "./topologyConnectionDraft";
import type { ConnectionPortOverlaysHandle } from "./connectionPortOverlays";
import type {
  CreateStageOptions,
  SelectedBindingTarget,
  ConnectionPortEditIntent,
  ConnectionPortEditTarget,
} from "./publicTypes";
import { createPointerMoveHandlers, type InputPointerState } from "./inputPointerMove";
import type { BindingOverlaysHandle } from "./bindingOverlays";
import type { ViewTransformHandle } from "./viewTransform";

export interface InputHandle {
  updateCursor: () => void;
  resetSelectionGesture: () => void;
  resetNodeDragGesture: () => void;
  restoreNodeDragGesture: () => void;
  discardNodeDragGesture: () => void;
  restoreSpatialGesture: () => void;
  discardSpatialGesture: () => void;
  destroy: () => void;
}

interface ConnectionPortGeometryDragSession {
  node: NodeInstance;
  port: ConnectionPort;
  lifecycleGeneration: number;
  kind: "position" | "outward";
  latestPointerWorld: PipePoint;
  latestShiftKey: boolean;
  previewPatch: { position?: PipePoint; outward?: PipePoint } | null;
  previewRoutable: boolean;
}

function preventDefault(event: { cancelable: boolean; preventDefault: () => void }): void {
  if (event.cancelable) event.preventDefault();
}

export function createInput(params: {
  bindings?: BindingOverlaysHandle;
  onBindingPositionCommit?: CreateStageOptions["onBindingPositionCommit"];
  stageId: number;
  activateStage: () => void;
  isActiveStage: () => boolean;

  stage: Konva.Stage;
  content: HTMLDivElement;
  worldGroup: Konva.Group;
  gridLayer: Konva.Layer;
  worldLayer: Konva.Layer;
  uiLayer: Konva.Layer;
  transformer: Konva.Transformer;
  selectionRect: Konva.Rect;

  viewTransform: ViewTransformHandle;
  getStageSize: () => StageSize;
  getWorldSize: () => StageSize;

  nodeIdToRender: Map<string, NodeRenderRef>;
  nodeIdToNode: Map<string, NodeInstance>;

  getMode: () => EditorModeValue;
  getTool: () => EditorToolValue;
  getSelectedNodeIds: () => string[];
  getCanvasConfig: () => { grid: { enabled: boolean; size: number } };
  getSnappingConfig: () => SnappingConfig;

  snapGuides: SnapGuidesHandle;
  pipeDraft: PipeDraftHandle;
  pipeEdit: PipeEditHandle | null;
  connectionRouteEdit?: ConnectionRouteEditHandle | null;
  topologyConnectionDraft?: TopologyConnectionDraftHandle;
  textEditOverlay: TextEditOverlayHandle;
  connectionPortOverlays?: ConnectionPortOverlaysHandle | null;
  getConnectionPortEditTarget?: () => ConnectionPortEditTarget | null;
  getLifecycleGeneration?: () => number;
  onConnectionPortEditIntent?: (intent: ConnectionPortEditIntent) => void;

  requestSelectionChange: (selectedNodeIds: string[]) => boolean;
  requestToolChange: (tool: EditorToolValue) => boolean;
  onNodesVisualPatch?: (
    patches: Array<{ id: string; patch: Partial<NodeInstance["visual"]> }>,
  ) => void;
  hasExternalSpatialPreview?: () => boolean;
  restoreExternalSpatialPreviews?: () => void;
  refreshActiveTextPosition?: () => void;

  dragThreshold: number;
  zoomScaleBy: number;
}): InputHandle {
  let bindingDrag: {
    target: NonNullable<SelectedBindingTarget>;
    text: Konva.Text;
    start: PipePoint;
    origin: PipePoint;
    inverse: Konva.Transform;
    active: boolean;
  } | null = null;

  function moveBinding(pointer: PipePoint | null) {
    const drag = bindingDrag;
    if (!drag || !pointer) return;
    if (
      !drag.active &&
      Math.hypot(pointer.x - drag.start.x, pointer.y - drag.start.y) < params.dragThreshold
    )
      return;
    // Inverting the owner's absolute transform includes viewport zoom as well as rotation and scale.
    const from = drag.inverse.point(drag.start);
    const to = drag.inverse.point(pointer);
    const x =
      Math.abs(to.x - from.x) < 0.05
        ? drag.origin.x
        : Math.round((drag.origin.x + to.x - from.x) * 10) / 10;
    const y =
      Math.abs(to.y - from.y) < 0.05
        ? drag.origin.y
        : Math.round((drag.origin.y + to.y - from.y) * 10) / 10;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    drag.active = true;
    drag.text.position({ x, y });
    params.bindings?.refresh();
    updateCursor();
  }

  let isMouseOver = false;
  let spacePressed = false;
  let selectionDragActive = false;
  let destroyed = false;
  let connectionPortGeometryDrag: ConnectionPortGeometryDragSession | null = null;
  const state: InputPointerState = {
    panning: false,
    lastPointerPosition: null,
    selectionPointerStart: null,
    selectionPointerLatest: null,
    selectionOnEmpty: false,
    selectionHitNodeId: null,
    selectionBaseIds: [],
    selectionBaseSet: new Set<string>(),
    nodeDragPointerStart: null,
    nodeDragPointerLatest: null,
    nodeDragActive: false,
    nodeDragHitNodeId: null,
    nodeDragSession: null,
    nodeDragGeneration: 0,
  };

  function isEditMode(): boolean {
    return params.getMode() === EditorMode.EDIT;
  }

  function updateCursor(): void {
    if (!isMouseOver) {
      params.content.style.cursor = "default";
      return;
    }

    if (params.textEditOverlay.isActive()) {
      params.content.style.cursor = "text";
      return;
    }

    if (state.panning || bindingDrag?.active) {
      params.content.style.cursor = "grabbing";
      return;
    }

    if (spacePressed || params.bindings?.isHovered()) {
      params.content.style.cursor = "grab";
      return;
    }

    if (isEditMode() && params.getConnectionPortEditTarget?.()) {
      params.content.style.cursor = "pointer";
      return;
    }

    if (
      isEditMode() &&
      (params.getTool() === EditorTool.DRAW_PIPE ||
        params.getTool() === EditorTool.CONNECT_TOPOLOGY)
    ) {
      params.content.style.cursor = "crosshair";
      return;
    }

    params.content.style.cursor = "default";
  }

  function stopPanning(): void {
    if (!state.panning) return;
    state.panning = false;
    state.lastPointerPosition = null;
    updateCursor();
  }

  function resetSelectionGesture(): void {
    state.selectionPointerStart = null;
    state.selectionPointerLatest = null;
    state.selectionOnEmpty = false;
    selectionDragActive = false;
    state.selectionHitNodeId = null;
    state.selectionBaseIds = [];
    state.selectionBaseSet = new Set<string>();

    if (params.selectionRect.visible()) {
      params.selectionRect.visible(false);
      params.uiLayer.batchDraw();
    }
  }

  function resetNodeDragGesture(): void {
    state.nodeDragGeneration += 1;
    state.nodeDragPointerStart = null;
    state.nodeDragPointerLatest = null;
    state.nodeDragActive = false;
    state.nodeDragHitNodeId = null;
    state.nodeDragSession = null;
    params.snapGuides.hide();
  }

  function hasNodeDragGesture(): boolean {
    return (
      state.nodeDragPointerStart !== null ||
      state.nodeDragSession !== null ||
      state.nodeDragActive ||
      state.nodeDragHitNodeId !== null
    );
  }

  function restoreNodeDragGesture(): void {
    if (!hasNodeDragGesture()) return;
    const session = state.nodeDragSession;
    resetNodeDragGesture();
    resetSelectionGesture();
    if (!session) return;

    let restoredAny = false;
    for (const id of session.targetIds) {
      const render = params.nodeIdToRender.get(id);
      const startRender = session.startRendersById.get(id);
      const startPosition = session.startPositionsById.get(id);
      if (!render || render !== startRender || !startPosition) continue;

      render.group.position(startPosition);
      restoredAny = true;
    }

    if (!restoredAny) return;
    params.bindings?.refresh();
    if (session.targetIds.length === 1 && params.transformer.visible()) {
      params.transformer.forceUpdate();
    }
    params.worldLayer.batchDraw();
    params.uiLayer.batchDraw();
  }

  function discardNodeDragGesture(): void {
    if (!hasNodeDragGesture()) return;
    resetNodeDragGesture();
    resetSelectionGesture();
  }

  function hasSpatialInputGesture(): boolean {
    return (
      bindingDrag !== null ||
      hasNodeDragGesture() ||
      connectionPortGeometryDrag !== null ||
      state.selectionPointerStart !== null ||
      state.panning
    );
  }

  function hasSpatialPreview(): boolean {
    return hasSpatialInputGesture() || params.hasExternalSpatialPreview?.() === true;
  }

  function restoreBindingDrag() {
    if (!bindingDrag) return;
    bindingDrag.text.position(bindingDrag.origin);
    bindingDrag = null;
    params.bindings?.hover(null);
    params.bindings?.refresh();
    updateCursor();
  }

  function restoreSpatialGesture(): void {
    restoreBindingDrag();
    restoreConnectionPortGeometryDrag();
    restoreNodeDragGesture();
    resetSelectionGesture();
    stopPanning();
  }

  function discardSpatialGesture(): void {
    restoreBindingDrag();
    params.bindings?.hover(null);
    updateCursor();
    restoreConnectionPortGeometryDrag();
    discardNodeDragGesture();
    resetSelectionGesture();
    stopPanning();
  }

  function cancelSpatialInputGesture(): void {
    restoreSpatialGesture();
    params.restoreExternalSpatialPreviews?.();
  }

  function isTransformerHit(hit: Konva.Node | null): boolean {
    let node: Konva.Node | null = hit;
    while (node) {
      if (node === params.transformer) return true;
      node = node.getParent();
    }
    return false;
  }

  function resolveNodeIdFromHit(hit: Konva.Node | null): string | null {
    let node: Konva.Node | null = hit;
    while (node) {
      const id = node.id();
      if (id && params.nodeIdToRender.has(id)) return id;
      node = node.getParent();
    }
    return null;
  }

  function onKeyDown(event: KeyboardEvent): void {
    const connectionPortEditTarget = params.getConnectionPortEditTarget?.();
    if (
      event.key === "Escape" &&
      params.isActiveStage() &&
      connectionPortGeometryDrag &&
      !isEditableTarget(event.target)
    ) {
      preventDefault(event);
      restoreConnectionPortGeometryDrag();
      return;
    }
    if (
      event.key === "Escape" &&
      params.isActiveStage() &&
      connectionPortEditTarget &&
      !isEditableTarget(event.target)
    ) {
      preventDefault(event);
      if (connectionPortEditTarget.placement) {
        params.onConnectionPortEditIntent?.({
          kind: "cancel-placement",
          nodeId: connectionPortEditTarget.nodeId,
        });
        return;
      }
      params.onConnectionPortEditIntent?.({
        kind: "exit",
        reason: "escape",
        nodeId: connectionPortEditTarget.nodeId,
      });
      return;
    }
    if (event.key === "Escape" && params.isActiveStage() && hasSpatialPreview()) {
      preventDefault(event);
      if (isEditMode()) {
        const activeTool = params.getTool();
        if (activeTool === EditorTool.DRAW_PIPE) {
          params.pipeDraft.cancel();
          return;
        }
        if (activeTool === EditorTool.EDIT_PIPE) {
          params.pipeEdit?.restoreDrag();
          params.connectionRouteEdit?.restoreDrag();
          params.requestToolChange(EditorTool.SELECT);
          return;
        }
        if (activeTool === EditorTool.CONNECT_TOPOLOGY) {
          params.topologyConnectionDraft?.cancel();
          return;
        }
      }
      cancelSpatialInputGesture();
      return;
    }

    if (isEditableTarget(event.target)) return;

    if (event.code === "Space") {
      if (!spacePressed) {
        spacePressed = true;
        updateCursor();
      }
      if (isMouseOver) preventDefault(event);
      return;
    }

    if (!isEditMode()) return;
    if (!params.isActiveStage()) return;

    if (event.key === "Escape" && params.bindings?.getSelected()) {
      preventDefault(event);
      params.bindings.select(null);
      return;
    }
    if (event.key === "Shift" && connectionPortGeometryDrag?.kind === "outward") {
      updateConnectionPortGeometryDrag(connectionPortGeometryDrag.latestPointerWorld, true);
      return;
    }

    const tool = params.getTool();

    if (tool === EditorTool.DRAW_PIPE) {
      if (event.key === "Escape") {
        preventDefault(event);
        params.pipeDraft.cancel();
        return;
      }
      if (event.key === "Enter") {
        preventDefault(event);
        params.pipeDraft.finish();
        return;
      }
      if (event.key === "Shift") {
        params.pipeDraft.syncPreviewFromLatestPointer({ shiftKey: true });
      }
      return;
    }

    if (tool === EditorTool.EDIT_PIPE) {
      if (event.key === "Escape") {
        preventDefault(event);
        params.pipeEdit?.restoreDrag();
        params.connectionRouteEdit?.restoreDrag();
        params.requestToolChange(EditorTool.SELECT);
        return;
      }
      if (event.key === "Shift") {
        params.pipeEdit?.refreshDragPreviewFromLatestPointer({ shiftKey: true });
      }
    }
  }

  function onKeyUp(event: KeyboardEvent): void {
    if (event.code === "Space") {
      if (!spacePressed) return;
      spacePressed = false;
      stopPanning();
      if (isMouseOver) preventDefault(event);
      return;
    }

    if (event.key !== "Shift") return;
    if (isEditableTarget(event.target)) return;
    if (!isEditMode()) return;
    if (!params.isActiveStage()) return;

    if (connectionPortGeometryDrag?.kind === "outward") {
      updateConnectionPortGeometryDrag(connectionPortGeometryDrag.latestPointerWorld, false);
      return;
    }

    const tool = params.getTool();
    if (tool === EditorTool.DRAW_PIPE) {
      params.pipeDraft.syncPreviewFromLatestPointer({ shiftKey: false });
      return;
    }

    if (tool === EditorTool.EDIT_PIPE) {
      params.pipeEdit?.refreshDragPreviewFromLatestPointer({ shiftKey: false });
    }
  }

  let contextStart: { x: number; y: number } | undefined;
  function onContextMenu(event: MouseEvent): void {
    preventDefault(event);
  }

  function onPointerCancel(event: Event): void {
    if (!hasSpatialPreview()) return;
    preventDefault(event);
    if (params.getTool() === EditorTool.CONNECT_TOPOLOGY) {
      params.topologyConnectionDraft?.cancel();
      return;
    }
    cancelSpatialInputGesture();
  }

  function onWindowBlur(): void {
    spacePressed = false;
    params.bindings?.hover(null);
    params.connectionPortOverlays?.setHoveredPort(null);
    if (params.getTool() === EditorTool.CONNECT_TOPOLOGY) {
      params.topologyConnectionDraft?.cancel();
    } else {
      cancelSpatialInputGesture();
    }
    updateCursor();
  }

  function onMouseEnter(): void {
    isMouseOver = true;
    params.activateStage();
    updateCursor();
  }

  function onMouseLeave(): void {
    isMouseOver = false;
    params.bindings?.hover(null);
    params.connectionPortOverlays?.setHoveredPort(null);
    stopPanning();
    updateCursor();
  }

  function setPointerPositions(event: MouseEvent | WheelEvent): { x: number; y: number } | null {
    params.stage.setPointersPositions(event);
    return params.stage.getPointerPosition();
  }

  function viewportPointerToWorld(pointer: { x: number; y: number }): PipePoint | null {
    const world = params.viewTransform.viewportToWorld(pointer);
    if (!Number.isFinite(world.x) || !Number.isFinite(world.y)) return null;
    return { x: world.x, y: world.y };
  }

  function restoreConnectionPortGeometryDrag(): void {
    if (!connectionPortGeometryDrag) return;
    connectionPortGeometryDrag = null;
    params.connectionPortOverlays?.setGeometryPreview(null);
  }

  function updateConnectionPortGeometryDrag(pointerWorld: PipePoint, shiftKey: boolean): boolean {
    const session = connectionPortGeometryDrag;
    if (!session) return false;
    const target = params.getConnectionPortEditTarget?.();
    if (
      destroyed ||
      (params.getLifecycleGeneration?.() ?? 0) !== session.lifecycleGeneration ||
      !target ||
      target.nodeId !== session.node.id ||
      target.selectedPortId !== session.port.id ||
      params.nodeIdToNode.get(session.node.id) !== session.node
    ) {
      restoreConnectionPortGeometryDrag();
      return false;
    }

    let patch: ConnectionPortGeometryDragSession["previewPatch"] = null;
    if (session.kind === "position") {
      const position = unprojectConnectionPortPositionClamped(pointerWorld, session.node.visual);
      if (position) patch = { position };
    } else {
      const pose = projectConnectionPortPose(session.port, session.node.visual);
      const outward = unprojectConnectionPortOutward(
        { x: pointerWorld.x - pose.position.x, y: pointerWorld.y - pose.position.y },
        session.node.visual,
      );
      if (outward) {
        const angle = Math.atan2(outward.y, outward.x);
        const resolvedAngle = shiftKey ? angle : Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
        patch = { outward: { x: Math.cos(resolvedAngle), y: Math.sin(resolvedAngle) } };
      }
    }
    session.latestPointerWorld = pointerWorld;
    session.latestShiftKey = shiftKey;
    if (!patch) return false;
    session.previewPatch = patch;
    const routePreview = params.connectionPortOverlays?.setGeometryPreview({
      nodeId: session.node.id,
      portId: session.port.id,
      ...patch,
    });
    session.previewRoutable = routePreview?.status !== "invalid";
    return true;
  }

  function connectionPortGeometryPatchChanged(
    session: ConnectionPortGeometryDragSession,
    patch: NonNullable<ConnectionPortGeometryDragSession["previewPatch"]>,
  ): boolean {
    const point = patch.position ?? patch.outward;
    const canonical = patch.position ? session.port.position : session.port.outward;
    return Boolean(
      point &&
      (Math.abs(point.x - canonical.x) > Number.EPSILON ||
        Math.abs(point.y - canonical.y) > Number.EPSILON),
    );
  }

  function onConnectionPortGeometryMouseMove(event: MouseEvent): boolean {
    if (!connectionPortGeometryDrag) return false;
    preventDefault(event);
    const pointer = setPointerPositions(event);
    if (!pointer) return true;
    const pointerWorld = viewportPointerToWorld(pointer);
    if (!pointerWorld) return true;
    updateConnectionPortGeometryDrag(pointerWorld, event.shiftKey);
    return true;
  }

  function onConnectionPortGeometryMouseUp(event: MouseEvent): boolean {
    const session = connectionPortGeometryDrag;
    if (!session) return false;
    preventDefault(event);
    const pointer = setPointerPositions(event);
    const pointerWorld = pointer ? viewportPointerToWorld(pointer) : null;
    if (pointerWorld) updateConnectionPortGeometryDrag(pointerWorld, event.shiftKey);
    if (connectionPortGeometryDrag !== session) return true;
    const patch = session.previewPatch;
    const previewRoutable = session.previewRoutable;
    restoreConnectionPortGeometryDrag();
    if (!patch || !previewRoutable || !connectionPortGeometryPatchChanged(session, patch))
      return true;
    params.onConnectionPortEditIntent?.({
      kind: "update-geometry",
      nodeId: session.node.id,
      portId: session.port.id,
      patch,
    });
    return true;
  }

  function onMouseDown(event: MouseEvent): void {
    if (params.textEditOverlay.isActive()) return;
    if (state.panning || bindingDrag) return;

    params.activateStage();

    const shouldStartPan =
      event.button === 2 || (event.button === 0 && spacePressed && !isEditableTarget(event.target));
    if (shouldStartPan) {
      preventDefault(event);

      const pointer = setPointerPositions(event);
      if (!pointer) return;

      contextStart = event.button === 2 ? { x: event.clientX, y: event.clientY } : undefined;
      state.panning = true;
      state.lastPointerPosition = { x: pointer.x, y: pointer.y };
      updateCursor();
      return;
    }

    if (event.button !== 0) return;
    if (spacePressed) return;
    if (!isEditMode()) return;

    const connectionPortEditTarget = params.getConnectionPortEditTarget?.();
    if (connectionPortEditTarget) {
      resetSelectionGesture();
      resetNodeDragGesture();
      const pointer = setPointerPositions(event);
      if (!pointer) return;
      preventDefault(event);
      const pointerWorld = viewportPointerToWorld(pointer);
      if (!pointerWorld) return;
      if (connectionPortEditTarget.placement === "placing") {
        const node = params.nodeIdToNode.get(connectionPortEditTarget.nodeId);
        if (!node) return;
        const position = unprojectConnectionPortPosition(pointerWorld, node.visual);
        if (!position) return;
        params.onConnectionPortEditIntent?.({
          kind: "place",
          nodeId: node.id,
          position,
          outward: deriveInitialConnectionPortOutward(position),
        });
        return;
      }
      const scale = Math.abs(params.worldGroup.scaleX()) || 1;
      const editHandle = params.connectionPortOverlays?.resolveEditHandleAtWorldPoint(
        pointerWorld,
        10 / scale,
      );
      if (
        editHandle?.nodeId === connectionPortEditTarget.nodeId &&
        editHandle.portId === connectionPortEditTarget.selectedPortId
      ) {
        const node = params.nodeIdToNode.get(editHandle.nodeId);
        const port = node?.connectionPorts?.find((candidate) => candidate.id === editHandle.portId);
        if (!node || !port) return;
        connectionPortGeometryDrag = {
          node,
          port,
          lifecycleGeneration: params.getLifecycleGeneration?.() ?? 0,
          kind: editHandle.kind,
          latestPointerWorld: pointerWorld,
          latestShiftKey: event.shiftKey,
          previewPatch: null,
          previewRoutable: true,
        };
        return;
      }
      const hit = params.connectionPortOverlays?.resolvePortAtWorldPoint(pointerWorld, 10 / scale);
      if (hit?.nodeId === connectionPortEditTarget.nodeId) {
        params.onConnectionPortEditIntent?.({
          kind: "select",
          nodeId: hit.nodeId,
          portId: hit.portId,
        });
      }
      return;
    }

    const tool = params.getTool();
    if (tool === EditorTool.CONNECT_TOPOLOGY) {
      resetSelectionGesture();
      resetNodeDragGesture();
      const pointer = setPointerPositions(event);
      if (!pointer) return;
      preventDefault(event);
      const pointerWorld = viewportPointerToWorld(pointer);
      if (!pointerWorld) return;
      params.topologyConnectionDraft?.onPointerDownWorld(pointerWorld);
      return;
    }
    if (tool === EditorTool.DRAW_PIPE) {
      resetSelectionGesture();
      resetNodeDragGesture();
      const pointer = setPointerPositions(event);
      if (!pointer) return;

      preventDefault(event);

      const pointerWorld = viewportPointerToWorld(pointer);
      if (!pointerWorld) return;
      params.pipeDraft.onPointerDownWorld({ point: pointerWorld, shiftKey: event.shiftKey });
      return;
    }

    resetSelectionGesture();
    resetNodeDragGesture();

    const pointer = setPointerPositions(event);
    if (!pointer) return;

    const hit = params.stage.getIntersection(pointer);
    if (isTransformerHit(hit) || (hit instanceof Konva.Circle && hit.hasName("motion-pivot")))
      return;
    const binding = params.bindings?.resolve(hit);
    if (binding) {
      preventDefault(event);
      if (!(hit instanceof Konva.Text) || !params.requestSelectionChange([binding.nodeId])) return;
      const owner = hit.getParent();
      if (!owner || destroyed || !params.bindings?.resolve(hit)) return;
      bindingDrag = {
        target: binding,
        text: hit,
        start: pointer,
        origin: hit.position(),
        inverse: owner.getAbsoluteTransform().copy().invert(),
        active: false,
      };
      params.bindings.hover(binding);
      params.bindings.select(binding);
      updateCursor();
      return;
    }
    params.bindings?.hover(null, resolveNodeIdFromHit(hit));
    if (params.bindings?.getSelected()) {
      const generation = params.getLifecycleGeneration?.();
      params.bindings.select(null);
      if (
        destroyed ||
        params.getLifecycleGeneration?.() !== generation ||
        !isEditMode() ||
        params.getTool() !== tool ||
        params.getConnectionPortEditTarget?.() ||
        params.bindings.getSelected()
      )
        return;
    }
    updateCursor();

    const connectionRoutePointerWorld = viewportPointerToWorld(pointer);
    if (
      connectionRoutePointerWorld &&
      params.connectionRouteEdit?.startDragFromHit({
        hit,
        pointerWorld: connectionRoutePointerWorld,
      })
    ) {
      preventDefault(event);
      return;
    }

    if (tool === EditorTool.EDIT_PIPE) {
      const pointerWorld = viewportPointerToWorld(pointer);
      if (!pointerWorld) return;

      const started = params.pipeEdit?.startDragFromHit({ hit, pointerWorld });
      if (started) {
        preventDefault(event);
        return;
      }
    }

    preventDefault(event);

    state.selectionPointerStart = { x: pointer.x, y: pointer.y };
    state.selectionPointerLatest = state.selectionPointerStart;

    state.selectionHitNodeId = resolveNodeIdFromHit(hit);
    state.selectionOnEmpty = state.selectionHitNodeId === null;

    if (state.selectionHitNodeId) {
      state.nodeDragPointerStart = { x: pointer.x, y: pointer.y };
      state.nodeDragPointerLatest = state.nodeDragPointerStart;
      state.nodeDragHitNodeId = state.selectionHitNodeId;
      state.nodeDragActive = false;
    }

    if (state.selectionOnEmpty) {
      state.selectionBaseIds = event.shiftKey ? [...params.getSelectedNodeIds()] : [];
      state.selectionBaseSet = new Set(state.selectionBaseIds);
      if (!event.shiftKey) params.requestSelectionChange([]);
    }
  }

  const pointerMoveHandlers = createPointerMoveHandlers({
    stage: params.stage,
    worldGroup: params.worldGroup,
    gridLayer: params.gridLayer,
    worldLayer: params.worldLayer,
    uiLayer: params.uiLayer,
    transformer: params.transformer,
    viewTransform: params.viewTransform,
    nodeIdToRender: params.nodeIdToRender,
    nodeIdToNode: params.nodeIdToNode,
    getStageSize: params.getStageSize,
    getWorldSize: params.getWorldSize,
    getTool: params.getTool,
    getSelectedNodeIds: params.getSelectedNodeIds,
    getCanvasConfig: params.getCanvasConfig,
    getSnappingConfig: params.getSnappingConfig,
    isEditMode,
    isAlive: () => !destroyed,
    snapGuides: params.snapGuides,
    pipeDraft: params.pipeDraft,
    pipeEdit: params.pipeEdit,
    connectionRouteEdit: params.connectionRouteEdit,
    requestSelectionChange: params.requestSelectionChange,
    onNodesVisualPatch: params.onNodesVisualPatch,
    dragThreshold: params.dragThreshold,
    state,
    preventDefault,
    setPointerPositions,
    viewportPointerToWorld,
    stopPanning,
    resetSelectionGesture,
    resetNodeDragGesture,
    restoreNodeDragGesture,
  });

  function onMouseMove(event: MouseEvent): void {
    if (
      contextStart &&
      Math.hypot(event.clientX - contextStart.x, event.clientY - contextStart.y) > 4
    )
      contextStart = undefined;
    if (bindingDrag) {
      preventDefault(event);
      moveBinding(setPointerPositions(event));
      return;
    }
    if (onConnectionPortGeometryMouseMove(event)) return;
    const connectionPortEditTarget = params.getConnectionPortEditTarget?.();
    if (connectionPortEditTarget) {
      const pointer = setPointerPositions(event);
      const pointerWorld = pointer ? viewportPointerToWorld(pointer) : null;
      const scale = Math.abs(params.worldGroup.scaleX()) || 1;
      const hit = pointerWorld
        ? params.connectionPortOverlays?.resolvePortAtWorldPoint(pointerWorld, 10 / scale)
        : null;
      params.connectionPortOverlays?.setHoveredPort(
        hit?.nodeId === connectionPortEditTarget.nodeId
          ? { nodeId: hit.nodeId, portId: hit.portId }
          : null,
      );
    } else {
      params.connectionPortOverlays?.setHoveredPort(null);
    }
    if (
      params.bindings &&
      isEditMode() &&
      params.getTool() === EditorTool.SELECT &&
      !connectionPortEditTarget &&
      !hasSpatialPreview() &&
      !params.textEditOverlay.isActive()
    ) {
      const pointer = setPointerPositions(event);
      const hit = pointer ? params.stage.getIntersection(pointer) : null;
      params.bindings.hover(params.bindings.resolve(hit), resolveNodeIdFromHit(hit));
      updateCursor();
    }
    pointerMoveHandlers.onMouseMove(event);
    if (state.nodeDragActive || params.transformer.isTransforming?.()) params.bindings?.refresh();
  }

  function onMouseUp(event: MouseEvent): void {
    if (bindingDrag) {
      if (event.button !== 0) return;
      preventDefault(event);
      moveBinding(setPointerPositions(event));
      if (!params.onBindingPositionCommit) return restoreBindingDrag();
      const { text, target, origin, active } = bindingDrag;
      bindingDrag = null;
      updateCursor();
      const { x, y } = text.position();
      if (active && (x !== origin.x || y !== origin.y))
        params.onBindingPositionCommit({ ...target, x, y });
      return;
    }
    if (onConnectionPortGeometryMouseUp(event)) return;
    const click =
      contextStart &&
      state.panning &&
      event.button === 2 &&
      Math.hypot(event.clientX - contextStart.x, event.clientY - contextStart.y) <= 4;
    contextStart = undefined;
    pointerMoveHandlers.onMouseUp(event);
    if (!click || !isEditMode() || params.getTool() !== EditorTool.SELECT) return;
    const pointer = setPointerPositions(event);
    if (!pointer) return;
    const hit = params.stage.getIntersection(pointer);
    const nodeId = params.bindings?.resolve(hit)?.nodeId ?? resolveNodeIdFromHit(hit);
    if (nodeId)
      params.content.dispatchEvent(
        new CustomEvent("ek-node-context", {
          bubbles: true,
          detail: { nodeId, x: event.clientX, y: event.clientY },
        }),
      );
  }

  function onDoubleClick(event: MouseEvent): void {
    if (!isEditMode()) return;
    if (state.panning) return;
    if (event.button !== 0) return;
    if (params.textEditOverlay.isActive()) return;
    if (params.getConnectionPortEditTarget?.()) {
      preventDefault(event);
      return;
    }

    const tool = params.getTool();
    if (tool === EditorTool.DRAW_PIPE) {
      preventDefault(event);
      params.pipeDraft.finish();
      return;
    }

    const pointer = setPointerPositions(event);
    if (!pointer) return;

    const hit = params.stage.getIntersection(pointer);
    if (isTransformerHit(hit) || (hit instanceof Konva.Circle && hit.hasName("motion-pivot")))
      return;

    const connectionRoutePointerWorld = viewportPointerToWorld(pointer);
    if (
      connectionRoutePointerWorld &&
      params.connectionRouteEdit?.onDoubleClickWorld({
        hit,
        pointerWorld: connectionRoutePointerWorld,
      })
    ) {
      preventDefault(event);
      return;
    }

    if (tool === EditorTool.EDIT_PIPE) {
      const pointerWorld = viewportPointerToWorld(pointer);
      if (!pointerWorld) return;

      const consumed = params.pipeEdit?.onDoubleClickWorld({ hit, pointerWorld }) === true;
      if (consumed) preventDefault(event);
      return;
    }

    if (params.bindings?.resolve(hit)) return;
    const nodeId = resolveNodeIdFromHit(hit);
    if (!nodeId) return;

    const model = params.nodeIdToNode.get(nodeId);
    if (!model || !isTextNodeType(model.type)) return;
    const render = params.nodeIdToRender.get(nodeId);
    if (!render) return;

    preventDefault(event);
    const selectionAccepted = params.requestSelectionChange([nodeId]);
    if (
      !selectionAccepted ||
      destroyed ||
      !isEditMode() ||
      params.getTool() !== tool ||
      params.nodeIdToNode.get(nodeId) !== model ||
      params.nodeIdToRender.get(nodeId) !== render
    ) {
      return;
    }
    params.textEditOverlay.start(nodeId);
  }

  function onSelectionMouseMove(event: MouseEvent): void {
    if (!state.selectionPointerStart || !state.selectionOnEmpty) return;
    if (state.panning) return;

    preventDefault(event);
    const pointer = setPointerPositions(event);
    if (!pointer) return;

    state.selectionPointerLatest = { x: pointer.x, y: pointer.y };

    const latest = state.selectionPointerLatest;
    if (!latest) return;

    const movedX = latest.x - state.selectionPointerStart.x;
    const movedY = latest.y - state.selectionPointerStart.y;
    const movedDistance = Math.hypot(movedX, movedY);

    if (!selectionDragActive && movedDistance < params.dragThreshold) return;
    if (!selectionDragActive) {
      selectionDragActive = true;
      params.selectionRect.visible(true);
    }

    const rect = normalizeRect(state.selectionPointerStart, latest);
    params.selectionRect.position({ x: rect.x, y: rect.y });
    params.selectionRect.size({ width: rect.width, height: rect.height });
    params.uiLayer.batchDraw();
  }

  function onTopologyPointerMove(event: MouseEvent): void {
    if (!isEditMode() || params.getTool() !== EditorTool.CONNECT_TOPOLOGY) return;
    const pointer = setPointerPositions(event);
    if (!pointer) return;
    const pointerWorld = viewportPointerToWorld(pointer);
    if (!pointerWorld) return;
    params.topologyConnectionDraft?.onPointerMoveWorld(pointerWorld);
  }

  function onWheel(event: WheelEvent): void {
    if (event.ctrlKey) return;
    preventDefault(event);
    const shouldReactivateTopologyDraft =
      isEditMode() && params.getTool() === EditorTool.CONNECT_TOPOLOGY;
    cancelSpatialInputGesture();
    const pointer = setPointerPositions(event);
    if (!pointer) {
      if (shouldReactivateTopologyDraft) params.topologyConnectionDraft?.activate();
      return;
    }

    params.viewTransform.zoomAroundViewportPoint({
      anchor: pointer,
      multiplier: event.deltaY < 0 ? params.zoomScaleBy : 1 / params.zoomScaleBy,
    });
    params.refreshActiveTextPosition?.();
    if (shouldReactivateTopologyDraft) params.topologyConnectionDraft?.activate();
  }

  params.content.addEventListener("mouseenter", onMouseEnter);
  params.content.addEventListener("mouseleave", onMouseLeave);
  params.content.addEventListener("contextmenu", onContextMenu);
  params.content.addEventListener("mousedown", onMouseDown);
  params.content.addEventListener("mousemove", onMouseMove);
  params.content.addEventListener("mousemove", onTopologyPointerMove);
  params.content.addEventListener("mousemove", onSelectionMouseMove);
  params.content.addEventListener("mouseup", onMouseUp);
  params.content.addEventListener("dblclick", onDoubleClick);
  params.content.addEventListener("wheel", onWheel, { passive: false });
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("mouseup", onMouseUp);
  window.addEventListener("pointercancel", onPointerCancel);
  window.addEventListener("blur", onWindowBlur);
  function destroy(): void {
    if (destroyed) return;
    destroyed = true;
    cancelSpatialInputGesture();
    spacePressed = false;
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("mouseup", onMouseUp);
    window.removeEventListener("pointercancel", onPointerCancel);
    window.removeEventListener("blur", onWindowBlur);
    params.content.removeEventListener("mouseenter", onMouseEnter);
    params.content.removeEventListener("mouseleave", onMouseLeave);
    params.content.removeEventListener("contextmenu", onContextMenu);
    params.content.removeEventListener("mousedown", onMouseDown);
    params.content.removeEventListener("mousemove", onMouseMove);
    params.content.removeEventListener("mousemove", onTopologyPointerMove);
    params.content.removeEventListener("mousemove", onSelectionMouseMove);
    params.content.removeEventListener("mouseup", onMouseUp);
    params.content.removeEventListener("dblclick", onDoubleClick);
    params.content.removeEventListener("wheel", onWheel);
  }
  return {
    updateCursor,
    resetSelectionGesture,
    resetNodeDragGesture,
    restoreNodeDragGesture,
    discardNodeDragGesture,
    restoreSpatialGesture,
    discardSpatialGesture,
    destroy,
  };
}
