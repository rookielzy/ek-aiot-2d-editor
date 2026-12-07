import Konva from "konva";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  EditorMode,
  EditorTool,
  type EditorMode as EditorModeValue,
  type EditorTool as EditorToolValue,
} from "../../../types/interaction";
import type { NodeInstance, TopologicalConnection } from "../../../types/schema";
import type { NodeRenderRef } from "../../types";
import type { PipeDraftHandle } from "../pipeDraft";
import type { PipeEditHandle } from "../pipeEdit";
import type { SnapGuidesHandle } from "../snapGuides";
import type { TextEditOverlayHandle } from "../../textEditOverlay";
import type { ViewTransformHandle } from "../viewTransform";
import { projectConnectionPortPose } from "../../../geometry/connectionPortProjection";
import { DEFAULT_STAGE_UI_THEME } from "../constants";
import { createInput, type InputHandle } from "../input";
import { createConnectionPortOverlays } from "../connectionPortOverlays";
import { createSelection, type SelectionHandle } from "../selection";

type VisualPatch = Array<{ id: string; patch: Partial<NodeInstance["visual"]> }>;

beforeEach(() => {
  const pixels = new Uint8ClampedArray(400);
  pixels.fill(255);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    return new Proxy(
      {
        canvas: this,
        getImageData: vi.fn(() => ({ data: pixels })),
        measureText: vi.fn(() => ({ width: 40 })),
      },
      { get: (target, property) => Reflect.get(target, property) ?? vi.fn() },
    ) as unknown as CanvasRenderingContext2D;
  });
});

function buildNode(id: string, x: number, y: number): NodeInstance {
  return {
    id,
    type: "rect",
    name: id,
    visual: {
      x,
      y,
      width: 40,
      height: 30,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#000000",
      strokeWidth: 1,
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
    connectionPorts: [
      {
        id: "process-port",
        name: "Process port",
        role: "bidirectional",
        category: "process-piping",
        position: { x: 1, y: 0.5 },
        outward: { x: 1, y: 0 },
      },
    ],
  };
}

function createRender(
  worldGroup: Konva.Group,
  node: NodeInstance,
  useRealKonvaNodes: boolean,
): NodeRenderRef {
  if (useRealKonvaNodes) {
    const group = new Konva.Group({
      id: node.id,
      x: node.visual.x,
      y: node.visual.y,
      rotation: node.visual.rotation,
      scaleX: node.visual.scaleX,
      scaleY: node.visual.scaleY,
    });
    const primaryShape = new Konva.Rect({
      width: node.visual.width,
      height: node.visual.height,
      listening: true,
    });
    const selectionOutline = new Konva.Rect({
      width: node.visual.width,
      height: node.visual.height,
      visible: false,
    });
    group.add(primaryShape, selectionOutline);
    worldGroup.add(group);
    return { group, primaryShape, selectionOutline, bindingTextRefs: [] };
  }

  let x = node.visual.x;
  let y = node.visual.y;
  const group = {
    id: () => node.id,
    getParent: () => worldGroup,
    x: (next?: number) => {
      if (next !== undefined) x = next;
      return x;
    },
    y: (next?: number) => {
      if (next !== undefined) y = next;
      return y;
    },
    position: (next?: { x: number; y: number }) => {
      if (next) {
        x = next.x;
        y = next.y;
      }
      return { x, y };
    },
    getClientRect: () => ({
      x,
      y,
      width: node.visual.width,
      height: node.visual.height,
    }),
  } as unknown as Konva.Group;
  const primaryShape = {
    getClientRect: () => ({
      x,
      y,
      width: node.visual.width,
      height: node.visual.height,
    }),
  } as unknown as Konva.Shape;
  const selectionOutline = { visible: vi.fn() } as unknown as Konva.Rect;
  return { group, primaryShape, selectionOutline, bindingTextRefs: [] };
}

interface InputHarness {
  content: HTMLDivElement;
  stage: Konva.Stage;
  handle: InputHandle;
  nodeIdToRender: Map<string, NodeRenderRef>;
  renders: Record<"a" | "b", NodeRenderRef>;
  onNodesVisualPatch: ReturnType<typeof vi.fn<(patches: VisualPatch) => void>>;
  snapGuides: {
    hide: ReturnType<typeof vi.fn>;
    render: ReturnType<typeof vi.fn>;
  };
  worldBatchDraw: ReturnType<typeof vi.fn>;
  uiBatchDraw: ReturnType<typeof vi.fn>;
  transformerForceUpdate: ReturnType<typeof vi.fn>;
  textEditStart: ReturnType<typeof vi.fn>;
  pipeDraftCancel: ReturnType<typeof vi.fn>;
  pipeEditRestoreDrag: ReturnType<typeof vi.fn>;
  pipeEditCommitDrag: ReturnType<typeof vi.fn>;
  requestToolChange: ReturnType<typeof vi.fn>;
  restoreExternalSpatialPreviews: ReturnType<typeof vi.fn>;
  onConnectionPortEditIntent: ReturnType<typeof vi.fn>;
  getWorldPosition: () => { x: number; y: number };
  isSelectionRectVisible: () => boolean;
  getConnectionPortOverlayCount: () => number;
  getConnectionPortDetailCount: () => number;
  getConnectionPortMarkerPosition: () => { x: number; y: number } | null;
  getConnectionPortMarkerAvailability: () => string | null;
  getConnectionPortDirectionHandlePosition: () => { x: number; y: number } | null;
  getConnectionPortRoutePreviewValidity: () => boolean | null;
  replaceNodeA: () => void;
  advanceLifecycle: () => void;
  setMode: (mode: EditorModeValue) => void;
  setTool: (tool: EditorToolValue) => void;
  setSelectedIds: (ids: string[]) => void;
  setHit: (id: "a" | "b" | null) => void;
  mouseDown: (x: number, y: number, options?: { button?: number }) => void;
  mouseMove: (x: number, y: number, options?: { shiftKey?: boolean }) => void;
  mouseUp: (x: number, y: number, options?: { shiftKey?: boolean }) => void;
  doubleClick: (x: number, y: number) => void;
  callContentMouseUp: (x: number, y: number) => void;
}

const inputHandles: InputHandle[] = [];
const stages: Konva.Stage[] = [];

afterEach(() => {
  for (const handle of inputHandles.splice(0)) handle.destroy();
  for (const stage of stages.splice(0)) stage.destroy();
});

function createHarness(
  options: {
    selectedIds?: string[];
    includePatchCallback?: boolean;
    onPatch?: (patches: VisualPatch) => void;
    onSelectionRequest?: (ids: string[], getHandle: () => InputHandle) => void;
    selectionRequestAccepted?: boolean;
    useSelectionLifecycle?: boolean;
    nodeAType?: string;
    initialTool?: EditorToolValue;
    pipeDraftActive?: boolean;
    pipeEditActive?: boolean;
    activeStage?: boolean;
    onPipeEditCommit?: (getHandle: () => InputHandle) => void;
    connectionPortOverlays?: boolean;
    connectionPortEditTarget?: {
      nodeId: string;
      selectedPortId?: string;
      placement?:
        | "placing"
        | { position: { x: number; y: number }; outward: { x: number; y: number } };
    };
    nodeAVisual?: Partial<NodeInstance["visual"]>;
    nodeAPortOutward?: { x: number; y: number };
    viewportScale?: number;
    portOccupied?: boolean;
    connectedPortRoute?: "valid" | "blocked";
    connectionPortIntentError?: Error;
    realKonvaStage?: boolean;
  } = {},
): InputHarness {
  const container = document.createElement("div");
  document.body.append(container);
  const useRealKonvaStage = options.realKonvaStage === true;
  const realStage = useRealKonvaStage
    ? new Konva.Stage({ container, width: 800, height: 600 })
    : null;
  if (realStage) stages.push(realStage);
  const content = realStage?.content ?? container;
  const contentAddEventListener = vi.spyOn(content, "addEventListener");
  let lifecycleGeneration = 0;

  let worldPosition = { x: 0, y: 0 };
  const viewportScale = options.viewportScale ?? 1;
  const realWorldLayer = realStage ? new Konva.Layer() : null;
  const worldGroup = realWorldLayer
    ? new Konva.Group({ scaleX: viewportScale, scaleY: viewportScale })
    : ({
        scaleX: () => viewportScale,
        position: (next?: { x: number; y: number }) => {
          if (next) worldPosition = next;
          return worldPosition;
        },
        getParent: () => null,
      } as unknown as Konva.Group);
  if (realStage && realWorldLayer) {
    realStage.add(realWorldLayer);
    realWorldLayer.add(worldGroup);
  }
  const nodes = {
    a: buildNode("a", 10, 20),
    b: buildNode("b", 80, 100),
  };
  if (options.nodeAType) nodes.a.type = options.nodeAType;
  if (options.nodeAVisual) nodes.a.visual = { ...nodes.a.visual, ...options.nodeAVisual };
  if (options.nodeAPortOutward) {
    nodes.a.connectionPorts![0]!.outward = options.nodeAPortOutward;
  }
  const topologicalConnections: TopologicalConnection[] = [];
  const routeNodes: NodeInstance[] = [];
  if (options.connectedPortRoute) {
    nodes.a.connectionPorts![0]!.role = "outlet";
    nodes.b.visual.x = 200;
    nodes.b.visual.y = 20;
    nodes.b.connectionPorts![0] = {
      ...nodes.b.connectionPorts![0]!,
      role: "inlet",
      position: { x: 0, y: 0.5 },
      outward: { x: -1, y: 0 },
    };
    routeNodes.push({
      id: "route-1",
      type: "connection_route",
      name: "Connection route",
      visual: {
        x: 50,
        y: 35,
        width: 150,
        height: 1,
        rotation: 0,
        zIndex: 1,
        scaleX: 1,
        scaleY: 1,
        opacity: 1,
        visible: true,
        fill: "#000000",
        stroke: "#0f172a",
        strokeWidth: 4,
      },
      geometryData: {
        kind: "connection_route",
        connectionId: "connection-1",
        mode: "orthogonal",
        waypoints: [],
        points: [
          { x: 0, y: 0 },
          { x: 150, y: 0 },
        ],
        clearance: 12,
        leadLength: 24,
      },
      businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
    });
    topologicalConnections.push({
      id: "connection-1",
      source: { nodeId: "a", portId: "process-port" },
      target: { nodeId: "b", portId: "process-port" },
      routeNodeId: "route-1",
    });
    if (options.connectedPortRoute === "blocked") {
      const blocker = buildNode("blocker", 19, 24);
      blocker.visual.width = 2;
      blocker.visual.height = 2;
      delete blocker.connectionPorts;
      routeNodes.push(blocker);
    }
  }
  const renders = {
    a: createRender(worldGroup, nodes.a, useRealKonvaStage),
    b: createRender(worldGroup, nodes.b, useRealKonvaStage),
  };
  const nodeIdToRender = new Map<string, NodeRenderRef>([
    ["a", renders.a],
    ["b", renders.b],
  ]);
  const nodeIdToNode = new Map<string, NodeInstance>([
    ["a", nodes.a],
    ["b", nodes.b],
    ...routeNodes.map((node) => [node.id, node] as const),
  ]);

  let selectedIds = [...(options.selectedIds ?? ["a", "b"])];
  let mode: EditorModeValue = EditorMode.EDIT;
  let tool: EditorToolValue = options.initialTool ?? EditorTool.SELECT;
  let hit: Konva.Node | null = renders.a.group;
  let handle: InputHandle | null = null;

  const requestToolChange = vi.fn((nextTool: EditorToolValue) => {
    tool = nextTool;
    return true;
  });

  const stage =
    realStage ??
    ({
      setPointersPositions: vi.fn(),
      getPointerPosition: vi.fn(() => ({ x: 0, y: 0 })),
      getIntersection: vi.fn(() => hit),
    } as unknown as Konva.Stage);
  if (!realStage) {
    stage.setPointersPositions = vi.fn((event: MouseEvent | WheelEvent) => {
      stage.getPointerPosition = vi.fn(() => ({ x: event.clientX, y: event.clientY }));
    });
  }

  const worldBatchDraw = vi.fn();
  const uiBatchDraw = vi.fn();
  const transformerForceUpdate = vi.fn();
  let transformerVisible = true;
  let transformerNodes: Konva.Node[] = [];
  const transformer = {
    nodes: vi.fn((next?: Konva.Node[]) => {
      if (next) transformerNodes = [...next];
      return transformerNodes;
    }),
    visible: vi.fn((next?: boolean) => {
      if (typeof next === "boolean") transformerVisible = next;
      return transformerVisible;
    }),
    keepRatio: vi.fn(),
    forceUpdate: transformerForceUpdate,
  } as unknown as Konva.Transformer;
  let selectionRectVisible = false;
  const selectionRect = {
    visible: vi.fn((next?: boolean) => {
      if (typeof next === "boolean") selectionRectVisible = next;
      return selectionRectVisible;
    }),
    position: vi.fn(),
    size: vi.fn(),
  } as unknown as Konva.Rect;
  const gridLayer = { batchDraw: vi.fn() } as unknown as Konva.Layer;
  const worldLayer = realWorldLayer ?? ({ batchDraw: worldBatchDraw } as unknown as Konva.Layer);
  const uiLayer = { batchDraw: uiBatchDraw } as unknown as Konva.Layer;
  const connectionPortOverlaysGroup = new Konva.Group({ listening: false });
  if (realWorldLayer) worldGroup.add(connectionPortOverlaysGroup);
  const connectionPortOverlays = options.connectionPortOverlays
    ? createConnectionPortOverlays({
        group: connectionPortOverlaysGroup,
        worldLayer,
        nodeIdToNode,
        getUiTheme: () => DEFAULT_STAGE_UI_THEME,
        getWorldScale: () => viewportScale,
        isPortOccupied: () => options.portOccupied ?? topologicalConnections.length > 0,
        getTopologicalConnections: () => topologicalConnections,
      })
    : null;
  if (options.connectionPortEditTarget) {
    connectionPortOverlays?.setEditTarget(options.connectionPortEditTarget);
  }

  const snapGuides = {
    hide: vi.fn(),
    render: vi.fn(),
    sync: vi.fn(),
  } satisfies SnapGuidesHandle;
  let pipeDraftActive = options.pipeDraftActive ?? false;
  const pipeDraftClear = vi.fn(() => {
    pipeDraftActive = false;
  });
  const pipeDraftCancel = vi.fn(() => {
    pipeDraftClear();
    requestToolChange(EditorTool.SELECT);
  });
  const pipeDraft = {
    hasPoints: vi.fn(() => pipeDraftActive),
    getPointsWorld: vi.fn(() => []),
    onPointerDownWorld: vi.fn(),
    onPointerMoveWorld: vi.fn(),
    syncPreviewFromLatestPointer: vi.fn(),
    finish: vi.fn(),
    cancel: pipeDraftCancel,
    clear: pipeDraftClear,
  } as unknown as PipeDraftHandle;
  let pipeEditActive = options.pipeEditActive ?? false;
  const pipeEditRestoreDrag = vi.fn(() => {
    pipeEditActive = false;
  });
  const pipeEditCommitDrag = vi.fn(() => {
    pipeEditActive = false;
    options.onPipeEditCommit?.(() => {
      if (!handle) throw new Error("Input handle is not ready");
      return handle;
    });
  });
  const pipeEdit = {
    getHandles: vi.fn(() => []),
    applyHandleScale: vi.fn(),
    applyHandleTheme: vi.fn(),
    syncHandles: vi.fn(),
    hasDrag: vi.fn(() => pipeEditActive),
    restoreDrag: pipeEditRestoreDrag,
    discardDrag: vi.fn(() => {
      pipeEditActive = false;
    }),
    refreshDragPreviewFromLatestPointer: vi.fn(),
    startDragFromHit: vi.fn(() => false),
    updateDrag: vi.fn(),
    commitDrag: pipeEditCommitDrag,
    onDoubleClickWorld: vi.fn(() => false),
  } satisfies PipeEditHandle;
  const restoreExternalSpatialPreviews = vi.fn();
  const onConnectionPortEditIntent = vi.fn(() => {
    if (options.connectionPortIntentError) throw options.connectionPortIntentError;
  });
  const textEditStart = vi.fn();
  const textEditOverlay = {
    isActive: vi.fn(() => false),
    start: textEditStart,
  } as unknown as TextEditOverlayHandle;
  const viewTransform = {
    viewportToWorld: vi.fn((point: { x: number; y: number }) => ({
      x: point.x / viewportScale,
      y: point.y / viewportScale,
    })),
    zoomAroundViewportPoint: vi.fn(),
    syncGridLayerViewTransform: vi.fn(),
  } as unknown as ViewTransformHandle;

  const onNodesVisualPatch = vi.fn<(patches: VisualPatch) => void>((patches) => {
    if (connectionPortOverlays) {
      for (const { id, patch } of patches) {
        const node = nodeIdToNode.get(id);
        if (node) nodeIdToNode.set(id, { ...node, visual: { ...node.visual, ...patch } });
      }
      connectionPortOverlays.refresh();
    }
    options.onPatch?.(patches);
  });

  let selection: SelectionHandle | null = null;
  if (options.useSelectionLifecycle) {
    selection = createSelection({
      getMode: () => mode,
      getTool: () => tool,
      nodeIdToRender,
      nodeIdToNode,
      transformer,
      uiLayer,
      worldLayer,
      resolveRenderTypeForNodeType: () => "rect",
      onSelectionChange: (ids) => {
        options.onSelectionRequest?.(ids, () => {
          if (!handle) throw new Error("Input handle is not ready");
          return handle;
        });
        selection?.setSelection(ids);
      },
      syncPipeEditHandles: vi.fn(),
      onBeforeSelectionChange: ({ preserveInputGesture }) => {
        if (!preserveInputGesture) handle?.restoreSpatialGesture();
      },
      isAlive: () => true,
      getLifecycleGeneration: () => 0,
      onSelectionApplied: connectionPortOverlays?.setSelection,
    });
    selection.setSelection(selectedIds);
  }

  handle = createInput({
    stageId: 1,
    activateStage: vi.fn(),
    isActiveStage: () => options.activeStage ?? true,
    stage,
    content,
    worldGroup,
    gridLayer,
    worldLayer,
    uiLayer,
    transformer,
    selectionRect,
    viewTransform,
    getStageSize: () => ({ width: 800, height: 600 }),
    getWorldSize: () => ({ width: 1600, height: 1200 }),
    nodeIdToRender,
    nodeIdToNode,
    getMode: () => mode,
    getTool: () => tool,
    getSelectedNodeIds: () => selection?.getSelectedNodeIds() ?? selectedIds,
    getCanvasConfig: () => ({ grid: { enabled: false, size: 20 } }),
    getSnappingConfig: () => ({ enabled: false, thresholdPx: 5 }),
    snapGuides,
    pipeDraft,
    pipeEdit,
    textEditOverlay,
    connectionPortOverlays,
    getConnectionPortEditTarget: () => options.connectionPortEditTarget ?? null,
    getLifecycleGeneration: () => lifecycleGeneration,
    onConnectionPortEditIntent,
    requestSelectionChange: (ids) => {
      if (selection) return selection.requestSelectionChange(ids);
      options.onSelectionRequest?.(ids, () => {
        if (!handle) throw new Error("Input handle is not ready");
        return handle;
      });
      selectedIds = [...ids];
      return options.selectionRequestAccepted ?? true;
    },
    requestToolChange,
    onNodesVisualPatch: options.includePatchCallback === false ? undefined : onNodesVisualPatch,
    hasExternalSpatialPreview: () => pipeDraft.hasPoints() || pipeEdit.hasDrag(),
    restoreExternalSpatialPreviews,
    dragThreshold: 4,
    zoomScaleBy: 1.1,
  });
  inputHandles.push(handle);

  function dispatchMouse(
    type: string,
    x: number,
    y: number,
    mouseOptions: { button?: number; shiftKey?: boolean } = {},
  ): void {
    const event = new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      button: mouseOptions.button ?? 0,
      shiftKey: mouseOptions.shiftKey ?? false,
    });
    if (!realStage) {
      content.dispatchEvent(event);
      return;
    }
    const listener = contentAddEventListener.mock.calls.find(
      ([eventType]) => eventType === type,
    )?.[1];
    if (!listener) throw new Error(`${type} listener was not registered`);
    if (typeof listener === "function") listener.call(content, event);
    else listener.handleEvent(event);
  }

  function callContentMouseUp(x: number, y: number): void {
    const listener = contentAddEventListener.mock.calls.find(([type]) => type === "mouseup")?.[1];
    if (!listener) throw new Error("mouseup listener was not registered");
    const event = new MouseEvent("mouseup", {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
    });
    if (typeof listener === "function") listener.call(content, event);
    else listener.handleEvent(event);
  }

  return {
    content,
    stage,
    handle,
    nodeIdToRender,
    renders,
    onNodesVisualPatch,
    snapGuides,
    worldBatchDraw,
    uiBatchDraw,
    transformerForceUpdate,
    textEditStart,
    pipeDraftCancel,
    pipeEditRestoreDrag,
    pipeEditCommitDrag,
    requestToolChange,
    restoreExternalSpatialPreviews,
    onConnectionPortEditIntent,
    getWorldPosition: () => worldPosition,
    isSelectionRectVisible: () => selectionRectVisible,
    getConnectionPortOverlayCount: () => connectionPortOverlaysGroup.getChildren().length,
    getConnectionPortDetailCount: () =>
      connectionPortOverlaysGroup.find(".connection-port-details").length,
    getConnectionPortMarkerPosition: () =>
      connectionPortOverlaysGroup.findOne(".connection-port-marker")?.position() ?? null,
    getConnectionPortMarkerAvailability: () =>
      connectionPortOverlaysGroup
        .findOne(".connection-port-marker")
        ?.getAttr("data-availability") ?? null,
    getConnectionPortDirectionHandlePosition: () =>
      connectionPortOverlaysGroup.findOne(".connection-port-direction-handle")?.position() ?? null,
    getConnectionPortRoutePreviewValidity: () =>
      connectionPortOverlaysGroup
        .findOne(".connection-port-route-preview")
        ?.getAttr("data-route-valid") ?? null,
    replaceNodeA: () => {
      nodeIdToNode.set("a", structuredClone(nodes.a));
    },
    advanceLifecycle: () => {
      lifecycleGeneration += 1;
    },
    setMode: (nextMode) => {
      mode = nextMode;
    },
    setTool: (nextTool) => {
      tool = nextTool;
    },
    setSelectedIds: (ids) => {
      selectedIds = [...ids];
      selection?.setSelection(ids);
    },
    setHit: (id) => {
      hit = id ? renders[id].group : null;
    },
    mouseDown: (x, y, mouseOptions) => dispatchMouse("mousedown", x, y, mouseOptions),
    mouseMove: (x, y, mouseOptions) => dispatchMouse("mousemove", x, y, mouseOptions),
    mouseUp: (x, y, mouseOptions) => dispatchMouse("mouseup", x, y, mouseOptions),
    doubleClick: (x, y) => dispatchMouse("dblclick", x, y),
    callContentMouseUp,
  };
}

describe("pipe input terminal protocol", () => {
  it("routes Escape through the active pipe tool terminal before generic spatial restore", () => {
    const draft = createHarness({
      initialTool: EditorTool.DRAW_PIPE,
      pipeDraftActive: true,
    });
    const activeEditableTarget = document.createElement("input");
    document.body.append(activeEditableTarget);
    const draftEscape = new KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      key: "Escape",
    });

    activeEditableTarget.dispatchEvent(draftEscape);
    activeEditableTarget.remove();

    expect(draftEscape.defaultPrevented).toBe(true);
    expect(draft.pipeDraftCancel).toHaveBeenCalledTimes(1);
    expect(draft.requestToolChange).toHaveBeenCalledWith(EditorTool.SELECT);
    expect(draft.restoreExternalSpatialPreviews).not.toHaveBeenCalled();

    const edit = createHarness({
      initialTool: EditorTool.EDIT_PIPE,
      pipeEditActive: true,
    });
    const editEscape = new KeyboardEvent("keydown", { cancelable: true, key: "Escape" });

    window.dispatchEvent(editEscape);

    expect(editEscape.defaultPrevented).toBe(true);
    expect(edit.pipeEditRestoreDrag).toHaveBeenCalledTimes(1);
    expect(edit.requestToolChange).toHaveBeenCalledWith(EditorTool.SELECT);
    expect(edit.pipeEditCommitDrag).not.toHaveBeenCalled();
    expect(edit.restoreExternalSpatialPreviews).not.toHaveBeenCalled();
  });

  it("keeps the inactive Stage and idle editable-target Escape guards", () => {
    const inactive = createHarness({
      initialTool: EditorTool.DRAW_PIPE,
      pipeDraftActive: true,
      activeStage: false,
    });
    window.dispatchEvent(new KeyboardEvent("keydown", { cancelable: true, key: "Escape" }));

    expect(inactive.pipeDraftCancel).not.toHaveBeenCalled();
    expect(inactive.requestToolChange).not.toHaveBeenCalled();

    const editable = createHarness({
      initialTool: EditorTool.DRAW_PIPE,
    });
    const input = document.createElement("input");
    document.body.append(input);
    const editableEscape = new KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      key: "Escape",
    });

    input.dispatchEvent(editableEscape);
    input.remove();

    expect(editableEscape.defaultPrevented).toBe(false);
    expect(editable.pipeDraftCancel).not.toHaveBeenCalled();
    expect(editable.requestToolChange).not.toHaveBeenCalled();
  });

  it("settles input state before pipe commit and does no owner work after reentrant teardown", () => {
    const order: string[] = [];
    let sideEffectCountsAfterTeardown = { hide: 0, worldDraw: 0, uiDraw: 0, externalRestore: 0 };
    const harness = createHarness({
      initialTool: EditorTool.EDIT_PIPE,
      pipeEditActive: true,
      onPipeEditCommit: (getHandle) => {
        order.push("commit");
        expect(harness.snapGuides.hide).toHaveBeenCalledTimes(1);
        getHandle().destroy();
        order.push("destroy");
        sideEffectCountsAfterTeardown = {
          hide: harness.snapGuides.hide.mock.calls.length,
          worldDraw: harness.worldBatchDraw.mock.calls.length,
          uiDraw: harness.uiBatchDraw.mock.calls.length,
          externalRestore: harness.restoreExternalSpatialPreviews.mock.calls.length,
        };
      },
    });
    harness.snapGuides.hide.mockImplementation(() => {
      order.push("input-reset");
    });

    harness.callContentMouseUp(30, 40);

    expect(order).toEqual(["input-reset", "commit", "destroy"]);
    expect(harness.pipeEditCommitDrag).toHaveBeenCalledTimes(1);
    expect(harness.snapGuides.hide).toHaveBeenCalledTimes(sideEffectCountsAfterTeardown.hide);
    expect(harness.worldBatchDraw).toHaveBeenCalledTimes(sideEffectCountsAfterTeardown.worldDraw);
    expect(harness.uiBatchDraw).toHaveBeenCalledTimes(sideEffectCountsAfterTeardown.uiDraw);
    expect(harness.restoreExternalSpatialPreviews).toHaveBeenCalledTimes(
      sideEffectCountsAfterTeardown.externalRestore,
    );
  });
});

describe("node drag preview protocol", () => {
  it("shows selected instance ports from real input and clears them on an empty-canvas click", () => {
    const harness = createHarness({
      selectedIds: [],
      useSelectionLifecycle: true,
      connectionPortOverlays: true,
    });
    expect(harness.getConnectionPortOverlayCount()).toBe(0);

    harness.setHit("a");
    harness.mouseDown(10, 20);
    harness.mouseUp(10, 20);
    expect(harness.getConnectionPortOverlayCount()).toBe(3);

    harness.setHit(null);
    harness.mouseDown(300, 300);
    harness.mouseUp(300, 300);
    expect(harness.getConnectionPortOverlayCount()).toBe(0);
  });

  it("synchronizes the selected port position after a real drag is committed to the document", () => {
    const harness = createHarness({
      selectedIds: ["a"],
      useSelectionLifecycle: true,
      connectionPortOverlays: true,
    });
    expect(harness.getConnectionPortMarkerPosition()).toEqual({ x: 50, y: 35 });

    harness.setHit("a");
    harness.mouseDown(10, 20);
    harness.mouseMove(20, 30);
    harness.mouseUp(20, 30);

    expect(harness.onNodesVisualPatch).toHaveBeenCalledWith([{ id: "a", patch: { x: 20, y: 30 } }]);
    expect(harness.getConnectionPortMarkerPosition()).toEqual({ x: 60, y: 45 });
  });

  it("preserves a newly armed drag through its matching selection echo", () => {
    const harness = createHarness({ selectedIds: ["b"], useSelectionLifecycle: true });
    harness.setHit("a");

    harness.mouseDown(0, 0);
    harness.mouseMove(10, 10);
    harness.mouseUp(10, 10);

    expect(harness.onNodesVisualPatch).toHaveBeenCalledWith([{ id: "a", patch: { x: 20, y: 30 } }]);
  });

  it("preserves an empty-canvas marquee while clearing the previous selection", () => {
    const harness = createHarness({ selectedIds: ["a"], useSelectionLifecycle: true });
    harness.setHit(null);

    harness.mouseDown(0, 0);
    harness.mouseMove(10, 10);

    expect(harness.isSelectionRectVisible()).toBe(true);
  });

  it("does not start text editing after selection-request teardown", () => {
    const onSelectionRequest = vi.fn((_ids: string[], getHandle: () => InputHandle) =>
      getHandle().destroy(),
    );
    const harness = createHarness({
      selectedIds: ["b"],
      nodeAType: "text_single",
      selectionRequestAccepted: false,
      onSelectionRequest,
    });
    harness.setHit("a");

    harness.doubleClick(10, 20);

    expect(onSelectionRequest).toHaveBeenCalledWith(["a"], expect.any(Function));
    expect(harness.textEditStart).not.toHaveBeenCalled();
  });

  it("keeps sub-threshold motion inert and commits one complete changed target set", () => {
    const harness = createHarness();

    harness.mouseDown(0, 0);
    harness.mouseMove(2, 2);
    expect(harness.renders.a.group.position()).toEqual({ x: 10, y: 20 });
    expect(harness.renders.b.group.position()).toEqual({ x: 80, y: 100 });
    expect(harness.onNodesVisualPatch).not.toHaveBeenCalled();

    harness.mouseMove(10, 5);
    harness.mouseMove(14, 9);
    expect(harness.renders.a.group.position()).toEqual({ x: 24, y: 29 });
    expect(harness.renders.b.group.position()).toEqual({ x: 94, y: 109 });
    expect(harness.onNodesVisualPatch).not.toHaveBeenCalled();

    harness.mouseUp(14, 9);
    expect(harness.onNodesVisualPatch).toHaveBeenCalledTimes(1);
    expect(harness.onNodesVisualPatch).toHaveBeenCalledWith([
      { id: "a", patch: { x: 24, y: 29 } },
      { id: "b", patch: { x: 94, y: 109 } },
    ]);

    const hideCountAfterCommit = harness.snapGuides.hide.mock.calls.length;
    const worldDrawCountAfterCommit = harness.worldBatchDraw.mock.calls.length;
    const uiDrawCountAfterCommit = harness.uiBatchDraw.mock.calls.length;
    window.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    expect(harness.onNodesVisualPatch).toHaveBeenCalledTimes(1);
    expect(harness.snapGuides.hide).toHaveBeenCalledTimes(hideCountAfterCommit);
    expect(harness.worldBatchDraw).toHaveBeenCalledTimes(worldDrawCountAfterCommit);
    expect(harness.uiBatchDraw).toHaveBeenCalledTimes(uiDrawCountAfterCommit);
  });

  it("does not preview or commit when mouseup arrives before the threshold", () => {
    const harness = createHarness();

    harness.mouseDown(0, 0);
    harness.mouseMove(3, 0);
    harness.mouseUp(3, 0);

    expect(harness.renders.a.group.position()).toEqual({ x: 10, y: 20 });
    expect(harness.renders.b.group.position()).toEqual({ x: 80, y: 100 });
    expect(harness.onNodesVisualPatch).not.toHaveBeenCalled();
  });

  it("settles before a reentrant completed callback and performs no owner work afterward", () => {
    let callbackSideEffectCounts = { hide: 0, worldDraw: 0, uiDraw: 0 };
    const harness = createHarness({
      onPatch: () => {
        callbackSideEffectCounts = {
          hide: harness.snapGuides.hide.mock.calls.length,
          worldDraw: harness.worldBatchDraw.mock.calls.length,
          uiDraw: harness.uiBatchDraw.mock.calls.length,
        };
        harness.callContentMouseUp(10, 10);
        harness.handle.destroy();
        harness.renders.a.group.position({ x: 300, y: 400 });
      },
    });

    harness.mouseDown(0, 0);
    harness.mouseMove(10, 10);
    const drawCountBeforeCommit = harness.worldBatchDraw.mock.calls.length;
    harness.callContentMouseUp(10, 10);

    expect(harness.onNodesVisualPatch).toHaveBeenCalledTimes(1);
    expect(harness.worldBatchDraw.mock.calls.length).toBeGreaterThan(drawCountBeforeCommit);
    expect(harness.renders.a.group.position()).toEqual({ x: 300, y: 400 });
    expect(harness.snapGuides.hide).toHaveBeenCalledTimes(callbackSideEffectCounts.hide);
    expect(harness.worldBatchDraw).toHaveBeenCalledTimes(callbackSideEffectCounts.worldDraw);
    expect(harness.uiBatchDraw).toHaveBeenCalledTimes(callbackSideEffectCounts.uiDraw);
  });

  it("leaves the owner idle when the completed callback throws", () => {
    const harness = createHarness({
      onPatch: () => {
        throw new Error("commit failed");
      },
    });

    harness.mouseDown(0, 0);
    harness.mouseMove(10, 10);
    expect(() => harness.callContentMouseUp(10, 10)).toThrow("commit failed");

    expect(() => harness.callContentMouseUp(10, 10)).not.toThrow();
    expect(harness.onNodesVisualPatch).toHaveBeenCalledTimes(1);
    expect(harness.snapGuides.hide).toHaveBeenCalled();
  });

  it("restores instead of publishing a partial or callback-less completion", () => {
    const invalidStart = createHarness();
    invalidStart.renders.b.group.x(Number.NaN);
    invalidStart.mouseDown(0, 0);
    invalidStart.mouseMove(10, 10);
    invalidStart.mouseUp(10, 10);

    expect(invalidStart.renders.a.group.position()).toEqual({ x: 10, y: 20 });
    expect(invalidStart.onNodesVisualPatch).not.toHaveBeenCalled();

    const missingTarget = createHarness();
    missingTarget.mouseDown(0, 0);
    missingTarget.mouseMove(10, 10);
    missingTarget.nodeIdToRender.delete("b");
    missingTarget.mouseUp(10, 10);

    expect(missingTarget.onNodesVisualPatch).not.toHaveBeenCalled();
    expect(missingTarget.renders.a.group.position()).toEqual({ x: 10, y: 20 });

    const missingCallback = createHarness({ includePatchCallback: false });
    missingCallback.mouseDown(0, 0);
    missingCallback.mouseMove(10, 10);
    missingCallback.mouseUp(10, 10);

    expect(missingCallback.renders.a.group.position()).toEqual({ x: 10, y: 20 });
    expect(missingCallback.renders.b.group.position()).toEqual({ x: 80, y: 100 });
  });

  it("does not publish an unchanged or non-finite final projection", () => {
    const unchanged = createHarness();
    unchanged.mouseDown(0, 0);
    unchanged.mouseMove(10, 10);
    unchanged.mouseMove(0, 0);
    unchanged.mouseUp(0, 0);
    expect(unchanged.onNodesVisualPatch).not.toHaveBeenCalled();

    const invalid = createHarness();
    invalid.mouseDown(0, 0);
    invalid.mouseMove(10, 10);
    invalid.renders.b.group.x(Number.NaN);
    invalid.mouseUp(10, 10);
    expect(invalid.onNodesVisualPatch).not.toHaveBeenCalled();
    expect(invalid.renders.a.group.position()).toEqual({ x: 10, y: 20 });
  });

  it("restores active and armed gestures on Escape, pointercancel, and window blur", () => {
    const cancelWith = (event: Event): InputHarness => {
      const harness = createHarness();
      harness.mouseDown(0, 0);
      harness.mouseMove(10, 10);
      window.dispatchEvent(event);
      harness.mouseUp(10, 10);
      return harness;
    };

    const escaped = cancelWith(
      new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Escape" }),
    );
    const pointerCancelled = cancelWith(new Event("pointercancel", { bubbles: true }));
    const blurred = cancelWith(new Event("blur"));

    for (const harness of [escaped, pointerCancelled, blurred]) {
      expect(harness.renders.a.group.position()).toEqual({ x: 10, y: 20 });
      expect(harness.renders.b.group.position()).toEqual({ x: 80, y: 100 });
      expect(harness.onNodesVisualPatch).not.toHaveBeenCalled();
    }

    const armed = createHarness();
    armed.mouseDown(0, 0);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
    armed.mouseMove(10, 10);
    armed.mouseUp(10, 10);
    expect(armed.onNodesVisualPatch).not.toHaveBeenCalled();
  });

  it("clears selection marquee and panning when the window deactivates", () => {
    const marquee = createHarness();
    marquee.setHit(null);
    marquee.mouseDown(0, 0);
    marquee.mouseMove(10, 10);
    expect(marquee.isSelectionRectVisible()).toBe(true);

    window.dispatchEvent(new Event("blur"));
    expect(marquee.isSelectionRectVisible()).toBe(false);

    const panning = createHarness();
    panning.mouseDown(0, 0, { button: 2 });
    panning.mouseMove(-10, -10);
    expect(panning.getWorldPosition()).toEqual({ x: -10, y: -10 });

    window.dispatchEvent(new Event("blur"));
    panning.mouseMove(-20, -20);
    expect(panning.getWorldPosition()).toEqual({ x: -10, y: -10 });
  });

  it("separates idempotent restore from canonical discard", () => {
    const restored = createHarness();
    restored.mouseDown(0, 0);
    restored.mouseMove(10, 10);
    restored.handle.restoreNodeDragGesture();
    const hideCountAfterRestore = restored.snapGuides.hide.mock.calls.length;
    const worldDrawCountAfterRestore = restored.worldBatchDraw.mock.calls.length;
    const uiDrawCountAfterRestore = restored.uiBatchDraw.mock.calls.length;
    restored.handle.restoreNodeDragGesture();
    restored.mouseUp(10, 10);

    expect(restored.renders.a.group.position()).toEqual({ x: 10, y: 20 });
    expect(restored.renders.b.group.position()).toEqual({ x: 80, y: 100 });
    expect(restored.onNodesVisualPatch).not.toHaveBeenCalled();
    expect(restored.snapGuides.hide).toHaveBeenCalledTimes(hideCountAfterRestore);
    expect(restored.worldBatchDraw).toHaveBeenCalledTimes(worldDrawCountAfterRestore);
    expect(restored.uiBatchDraw).toHaveBeenCalledTimes(uiDrawCountAfterRestore);

    const discarded = createHarness();
    discarded.mouseDown(0, 0);
    discarded.mouseMove(10, 10);
    discarded.handle.discardNodeDragGesture();
    discarded.nodeIdToRender.delete("a");
    discarded.nodeIdToRender.delete("b");
    discarded.mouseUp(10, 10);

    expect(discarded.renders.a.group.position()).toEqual({ x: 20, y: 30 });
    expect(discarded.renders.b.group.position()).toEqual({ x: 90, y: 110 });
    expect(discarded.onNodesVisualPatch).not.toHaveBeenCalled();
  });

  it.each([
    [
      "canonical discard",
      (_ids: string[], getHandle: () => InputHandle) => getHandle().discardNodeDragGesture(),
    ],
    [
      "mode change",
      (_ids: string[], _getHandle: () => InputHandle, harness: InputHarness) =>
        harness.setMode(EditorMode.PREVIEW),
    ],
    [
      "tool change",
      (_ids: string[], _getHandle: () => InputHandle, harness: InputHarness) =>
        harness.setTool(EditorTool.DRAW_PIPE),
    ],
    ["destroy", (_ids: string[], getHandle: () => InputHandle) => getHandle().destroy()],
  ])("does not revive a drag after selection-request reentry: %s", (_name, reenter) => {
    const harness = createHarness({
      selectedIds: ["b"],
      onSelectionRequest: (ids, getHandle) => reenter(ids, getHandle, harness),
    });

    harness.setHit("a");
    harness.mouseDown(0, 0);
    harness.mouseMove(10, 10);
    harness.mouseUp(10, 10);

    expect(harness.renders.a.group.position()).toEqual({ x: 10, y: 20 });
    expect(harness.onNodesVisualPatch).not.toHaveBeenCalled();
  });
});

describe("connection-port edit input", () => {
  it("shows port metadata on hover while editing", () => {
    const harness = createHarness({
      selectedIds: ["a"],
      connectionPortOverlays: true,
      connectionPortEditTarget: { nodeId: "a" },
    });

    expect(harness.getConnectionPortDetailCount()).toBe(0);
    harness.mouseMove(50, 35);
    expect(harness.getConnectionPortDetailCount()).toBe(1);
  });

  it("places one transient proposal inside the target and ignores outside clicks", () => {
    const harness = createHarness({
      selectedIds: ["a"],
      connectionPortOverlays: true,
      connectionPortEditTarget: { nodeId: "a", placement: "placing" },
    });

    harness.mouseDown(20, 35);
    harness.mouseDown(100, 100);

    expect(harness.onConnectionPortEditIntent).toHaveBeenCalledTimes(1);
    expect(harness.onConnectionPortEditIntent).toHaveBeenCalledWith({
      kind: "place",
      nodeId: "a",
      position: { x: 0.25, y: 0.5 },
      outward: { x: -1, y: 0 },
    });
    expect(harness.onNodesVisualPatch).not.toHaveBeenCalled();
  });

  it("cancels placement on Escape before exiting the bound edit target", () => {
    const harness = createHarness({
      selectedIds: ["a"],
      connectionPortOverlays: true,
      connectionPortEditTarget: { nodeId: "a", placement: "placing" },
    });
    window.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Escape" }),
    );

    expect(harness.onConnectionPortEditIntent).toHaveBeenCalledWith({
      kind: "cancel-placement",
      nodeId: "a",
    });
  });

  it("uses inverse object transforms for a mirrored, scaled, and rotated placement", () => {
    const visual = { scaleX: -2, scaleY: 0.5, rotation: 90 };
    const harness = createHarness({
      selectedIds: ["a"],
      connectionPortOverlays: true,
      connectionPortEditTarget: { nodeId: "a", placement: "placing" },
      nodeAVisual: visual,
    });
    const world = projectConnectionPortPose(
      { position: { x: 0.25, y: 0.75 }, outward: { x: 1, y: 0 } },
      { x: 10, y: 20, width: 40, height: 30, ...visual },
    ).position;

    harness.mouseDown(world.x, world.y);

    const proposal = harness.onConnectionPortEditIntent.mock.calls[0]?.[0];
    expect(proposal).toMatchObject({ kind: "place", nodeId: "a" });
    if (proposal?.kind !== "place") throw new Error("Missing placement proposal");
    expect(proposal.position.x).toBeCloseTo(0.25);
    expect(proposal.position.y).toBeCloseTo(0.75);
    expect(proposal.outward).toEqual({ x: -1, y: 0 });
  });

  it("selects the same node/port identity through a real pointer hit and suppresses node gestures", () => {
    const harness = createHarness({
      selectedIds: ["a"],
      connectionPortOverlays: true,
      connectionPortEditTarget: { nodeId: "a" },
    });

    harness.mouseDown(50, 35);
    harness.mouseMove(90, 75);
    harness.mouseUp(90, 75);
    harness.doubleClick(20, 25);

    expect(harness.onConnectionPortEditIntent).toHaveBeenCalledWith({
      kind: "select",
      nodeId: "a",
      portId: "process-port",
    });
    expect(harness.onNodesVisualPatch).not.toHaveBeenCalled();
    expect(harness.textEditStart).not.toHaveBeenCalled();
  });

  it("drags position through inverse object and viewport transforms and commits once", () => {
    const visual = { scaleX: -2, scaleY: 0.5, rotation: 90 };
    const viewportScale = 2;
    const harness = createHarness({
      selectedIds: ["a"],
      connectionPortOverlays: true,
      connectionPortEditTarget: { nodeId: "a", selectedPortId: "process-port" },
      nodeAVisual: visual,
      viewportScale,
    });
    const transform = { x: 10, y: 20, width: 40, height: 30, ...visual };
    const start = projectConnectionPortPose(
      { position: { x: 1, y: 0.5 }, outward: { x: 1, y: 0 } },
      transform,
    ).position;
    const target = projectConnectionPortPose(
      { position: { x: 0.25, y: 0.75 }, outward: { x: 1, y: 0 } },
      transform,
    ).position;

    harness.mouseDown(start.x * viewportScale, start.y * viewportScale);
    harness.mouseMove(target.x * viewportScale, target.y * viewportScale);
    harness.mouseUp(target.x * viewportScale, target.y * viewportScale);

    expect(harness.onConnectionPortEditIntent).toHaveBeenCalledTimes(1);
    expect(harness.onConnectionPortEditIntent).toHaveBeenCalledWith({
      kind: "update-geometry",
      nodeId: "a",
      portId: "process-port",
      patch: { position: { x: 0.25, y: 0.75 } },
    });
  });

  it("covers geometry hit resolution with real Konva pointer state", () => {
    const visual = { scaleX: -2, scaleY: 0.5, rotation: 90 };
    const viewportScale = 2;
    const initialRadians = (30 * Math.PI) / 180;
    const transform = { x: 10, y: 20, width: 40, height: 30, ...visual };
    const canonicalPort = {
      position: { x: 1, y: 0.5 },
      outward: { x: Math.cos(initialRadians), y: Math.sin(initialRadians) },
    };
    const harness = createHarness({
      selectedIds: ["a"],
      connectionPortOverlays: true,
      connectionPortEditTarget: { nodeId: "a", selectedPortId: "process-port" },
      nodeAVisual: visual,
      nodeAPortOutward: canonicalPort.outward,
      viewportScale,
      realKonvaStage: true,
    });
    const pose = projectConnectionPortPose(canonicalPort, transform);
    const positionHandle = harness.getConnectionPortMarkerPosition();
    const directionHandle = harness.getConnectionPortDirectionHandlePosition();
    expect(positionHandle).toEqual(pose.position);
    expect(directionHandle).not.toBeNull();
    expect(vi.isMockFunction(harness.stage.setPointersPositions)).toBe(false);

    function drag(
      start: { x: number; y: number },
      target: { x: number; y: number },
      shiftKey = false,
    ): void {
      harness.mouseDown(start.x * viewportScale, start.y * viewportScale);
      harness.mouseMove(target.x * viewportScale, target.y * viewportScale, { shiftKey });
      harness.mouseUp(target.x * viewportScale, target.y * viewportScale, { shiftKey });
    }

    const transformedTarget = projectConnectionPortPose(
      { ...canonicalPort, position: { x: 0.25, y: 0.75 } },
      transform,
    ).position;
    drag(positionHandle!, transformedTarget);
    expect(harness.stage.getPointerPosition()).toEqual({
      x: transformedTarget.x * viewportScale,
      y: transformedTarget.y * viewportScale,
    });
    expect(harness.onConnectionPortEditIntent).toHaveBeenLastCalledWith({
      kind: "update-geometry",
      nodeId: "a",
      portId: "process-port",
      patch: { position: { x: 0.25, y: 0.75 } },
    });

    harness.onConnectionPortEditIntent.mockClear();
    const outsideTarget = projectConnectionPortPose(
      { ...canonicalPort, position: { x: -1, y: 2 } },
      transform,
    ).position;
    drag(positionHandle!, outsideTarget);
    expect(harness.onConnectionPortEditIntent).toHaveBeenLastCalledWith({
      kind: "update-geometry",
      nodeId: "a",
      portId: "process-port",
      patch: { position: { x: 0, y: 1 } },
    });

    const snappedDirections = [
      [0, { x: 1, y: 0 }],
      [45, { x: Math.SQRT1_2, y: Math.SQRT1_2 }],
      [90, { x: 0, y: 1 }],
      [135, { x: -Math.SQRT1_2, y: Math.SQRT1_2 }],
      [180, { x: -1, y: 0 }],
      [225, { x: -Math.SQRT1_2, y: -Math.SQRT1_2 }],
      [270, { x: 0, y: -1 }],
      [315, { x: Math.SQRT1_2, y: -Math.SQRT1_2 }],
    ] as const;
    for (const [degrees, expected] of snappedDirections) {
      harness.onConnectionPortEditIntent.mockClear();
      const radians = ((degrees + 10) * Math.PI) / 180;
      const projectedDirection = projectConnectionPortPose(
        {
          position: canonicalPort.position,
          outward: { x: Math.cos(radians), y: Math.sin(radians) },
        },
        transform,
      ).direction;
      drag(directionHandle!, {
        x: pose.position.x + projectedDirection.x * 30,
        y: pose.position.y + projectedDirection.y * 30,
      });
      const intent = harness.onConnectionPortEditIntent.mock.calls[0]?.[0];
      if (intent?.kind !== "update-geometry" || !intent.patch.outward) {
        throw new Error(`Missing real Konva direction intent for ${degrees} degrees`);
      }
      expect(intent.patch.outward.x).toBeCloseTo(expected.x);
      expect(intent.patch.outward.y).toBeCloseTo(expected.y);
    }

    harness.onConnectionPortEditIntent.mockClear();
    const freeRadians = (20 * Math.PI) / 180;
    const freeDirection = projectConnectionPortPose(
      {
        position: canonicalPort.position,
        outward: { x: Math.cos(freeRadians), y: Math.sin(freeRadians) },
      },
      transform,
    ).direction;
    drag(
      directionHandle!,
      {
        x: pose.position.x + freeDirection.x * 30,
        y: pose.position.y + freeDirection.y * 30,
      },
      true,
    );
    const freeIntent = harness.onConnectionPortEditIntent.mock.calls[0]?.[0];
    if (freeIntent?.kind !== "update-geometry" || !freeIntent.patch.outward) {
      throw new Error("Missing real Konva free-angle intent");
    }
    expect(freeIntent.patch.outward.x).toBeCloseTo(Math.cos(freeRadians));
    expect(freeIntent.patch.outward.y).toBeCloseTo(Math.sin(freeRadians));
  });

  it("clamps a position drag to the complete local rectangle", () => {
    const harness = createHarness({
      selectedIds: ["a"],
      connectionPortOverlays: true,
      connectionPortEditTarget: { nodeId: "a", selectedPortId: "process-port" },
    });

    harness.mouseDown(50, 35);
    harness.mouseMove(-100, -100);
    harness.mouseUp(-100, -100);

    expect(harness.onConnectionPortEditIntent).toHaveBeenCalledWith({
      kind: "update-geometry",
      nodeId: "a",
      portId: "process-port",
      patch: { position: { x: 0, y: 0 } },
    });
  });

  it.each([
    [0, { x: 1, y: 0 }],
    [45, { x: Math.SQRT1_2, y: Math.SQRT1_2 }],
    [90, { x: 0, y: 1 }],
    [135, { x: -Math.SQRT1_2, y: Math.SQRT1_2 }],
    [180, { x: -1, y: 0 }],
    [225, { x: -Math.SQRT1_2, y: -Math.SQRT1_2 }],
    [270, { x: 0, y: -1 }],
    [315, { x: Math.SQRT1_2, y: -Math.SQRT1_2 }],
  ] as const)("snaps a direction drag near %s degrees", (degrees, expected) => {
    const initialRadians = (30 * Math.PI) / 180;
    const harness = createHarness({
      selectedIds: ["a"],
      connectionPortOverlays: true,
      connectionPortEditTarget: { nodeId: "a", selectedPortId: "process-port" },
      nodeAPortOutward: { x: Math.cos(initialRadians), y: Math.sin(initialRadians) },
    });
    const start = harness.getConnectionPortDirectionHandlePosition();
    expect(start).not.toBeNull();
    const radians = ((degrees + 10) * Math.PI) / 180;
    const direction = projectConnectionPortPose(
      {
        position: { x: 1, y: 0.5 },
        outward: { x: Math.cos(radians), y: Math.sin(radians) },
      },
      { x: 10, y: 20, width: 40, height: 30, scaleX: 1, scaleY: 1, rotation: 0 },
    ).direction;
    const target = { x: 50 + direction.x * 30, y: 35 + direction.y * 30 };

    harness.mouseDown(start!.x, start!.y);
    harness.mouseMove(target.x, target.y);
    harness.mouseUp(target.x, target.y);

    const intent = harness.onConnectionPortEditIntent.mock.calls[0]?.[0];
    expect(intent).toMatchObject({
      kind: "update-geometry",
      nodeId: "a",
      portId: "process-port",
    });
    if (intent?.kind !== "update-geometry" || !intent.patch.outward) {
      throw new Error("Missing direction intent");
    }
    expect(intent.patch.outward.x).toBeCloseTo(expected.x);
    expect(intent.patch.outward.y).toBeCloseTo(expected.y);
  });

  it("uses Shift as the temporary free-angle gesture", () => {
    const initialRadians = (15 * Math.PI) / 180;
    const harness = createHarness({
      selectedIds: ["a"],
      connectionPortOverlays: true,
      connectionPortEditTarget: { nodeId: "a", selectedPortId: "process-port" },
      nodeAPortOutward: { x: Math.cos(initialRadians), y: Math.sin(initialRadians) },
    });
    const start = harness.getConnectionPortDirectionHandlePosition();
    const radians = (30 * Math.PI) / 180;
    const direction = projectConnectionPortPose(
      {
        position: { x: 1, y: 0.5 },
        outward: { x: Math.cos(radians), y: Math.sin(radians) },
      },
      { x: 10, y: 20, width: 40, height: 30, scaleX: 1, scaleY: 1, rotation: 0 },
    ).direction;
    const target = { x: 50 + direction.x * 30, y: 35 + direction.y * 30 };

    harness.mouseDown(start!.x, start!.y);
    harness.mouseMove(target.x, target.y, { shiftKey: true });
    harness.mouseUp(target.x, target.y, { shiftKey: true });

    const intent = harness.onConnectionPortEditIntent.mock.calls[0]?.[0];
    if (intent?.kind !== "update-geometry" || !intent.patch.outward) {
      throw new Error("Missing free direction intent");
    }
    expect(intent.patch.outward.x).toBeCloseTo(Math.cos(radians));
    expect(intent.patch.outward.y).toBeCloseTo(Math.sin(radians));
  });

  it("drags occupied-port geometry through the same stable stage intent", () => {
    const harness = createHarness({
      selectedIds: ["a"],
      connectionPortOverlays: true,
      connectionPortEditTarget: { nodeId: "a", selectedPortId: "process-port" },
      portOccupied: true,
    });

    harness.mouseDown(50, 35);
    harness.mouseMove(20, 25);
    harness.mouseUp(20, 25);

    expect(harness.onConnectionPortEditIntent).toHaveBeenCalledTimes(1);
    expect(harness.onConnectionPortEditIntent).toHaveBeenCalledWith({
      kind: "update-geometry",
      nodeId: "a",
      portId: "process-port",
      patch: { position: { x: 0.25, y: 1 / 6 } },
    });
  });

  it("commits one valid routed preview after restoring canonical render state", () => {
    const harness = createHarness({
      selectedIds: ["a"],
      connectionPortOverlays: true,
      connectionPortEditTarget: { nodeId: "a", selectedPortId: "process-port" },
      connectedPortRoute: "valid",
      realKonvaStage: true,
    });

    harness.mouseDown(50, 35);
    harness.mouseMove(30, 30);
    expect(harness.getConnectionPortMarkerPosition()).toEqual({ x: 30, y: 30 });
    expect(harness.getConnectionPortRoutePreviewValidity()).toBe(true);
    harness.mouseUp(30, 30);
    harness.callContentMouseUp(30, 30);

    expect(harness.onConnectionPortEditIntent).toHaveBeenCalledTimes(1);
    expect(harness.onConnectionPortEditIntent).toHaveBeenCalledWith({
      kind: "update-geometry",
      nodeId: "a",
      portId: "process-port",
      patch: { position: { x: 0.5, y: 1 / 3 } },
    });
    expect(harness.getConnectionPortMarkerPosition()).toEqual({ x: 50, y: 35 });
    expect(harness.getConnectionPortRoutePreviewValidity()).toBeNull();
  });

  it("restores an invalid routed preview without emitting a terminal intent", () => {
    const harness = createHarness({
      selectedIds: ["a"],
      connectionPortOverlays: true,
      connectionPortEditTarget: { nodeId: "a", selectedPortId: "process-port" },
      connectedPortRoute: "blocked",
      realKonvaStage: true,
    });

    harness.mouseDown(50, 35);
    harness.mouseMove(20, 25);
    expect(harness.getConnectionPortMarkerPosition()).toEqual({ x: 20, y: 25 });
    expect(harness.getConnectionPortMarkerAvailability()).toBe("invalid-route");
    expect(harness.getConnectionPortRoutePreviewValidity()).toBe(false);
    harness.mouseUp(20, 25);

    expect(harness.onConnectionPortEditIntent).not.toHaveBeenCalled();
    expect(harness.getConnectionPortMarkerPosition()).toEqual({ x: 50, y: 35 });
    expect(harness.getConnectionPortMarkerAvailability()).toBe("occupied");
    expect(harness.getConnectionPortRoutePreviewValidity()).toBeNull();
  });

  it("drops a late terminal after the canonical target changes during a routed preview", () => {
    const harness = createHarness({
      selectedIds: ["a"],
      connectionPortOverlays: true,
      connectionPortEditTarget: { nodeId: "a", selectedPortId: "process-port" },
      connectedPortRoute: "valid",
    });

    harness.mouseDown(50, 35);
    harness.mouseMove(30, 30);
    harness.replaceNodeA();
    harness.mouseUp(30, 30);

    expect(harness.onConnectionPortEditIntent).not.toHaveBeenCalled();
    expect(harness.getConnectionPortRoutePreviewValidity()).toBeNull();
  });

  it("drops a late terminal after the stage lifecycle advances", () => {
    const harness = createHarness({
      selectedIds: ["a"],
      connectionPortOverlays: true,
      connectionPortEditTarget: { nodeId: "a", selectedPortId: "process-port" },
      connectedPortRoute: "valid",
    });

    harness.mouseDown(50, 35);
    harness.mouseMove(30, 30);
    harness.advanceLifecycle();
    harness.mouseUp(30, 30);

    expect(harness.onConnectionPortEditIntent).not.toHaveBeenCalled();
    expect(harness.getConnectionPortRoutePreviewValidity()).toBeNull();
  });

  it("cleans the routed preview before a throwing terminal callback and cannot emit twice", () => {
    const harness = createHarness({
      selectedIds: ["a"],
      connectionPortOverlays: true,
      connectionPortEditTarget: { nodeId: "a", selectedPortId: "process-port" },
      connectedPortRoute: "valid",
      connectionPortIntentError: new Error("host failed"),
      realKonvaStage: true,
    });

    harness.mouseDown(50, 35);
    harness.mouseMove(30, 30);
    expect(() => harness.mouseUp(30, 30)).toThrow("host failed");
    expect(harness.getConnectionPortMarkerPosition()).toEqual({ x: 50, y: 35 });
    expect(harness.getConnectionPortRoutePreviewValidity()).toBeNull();

    harness.callContentMouseUp(30, 30);
    expect(harness.onConnectionPortEditIntent).toHaveBeenCalledTimes(1);
  });

  it("does not emit a terminal intent when geometry did not change", () => {
    const harness = createHarness({
      selectedIds: ["a"],
      connectionPortOverlays: true,
      connectionPortEditTarget: { nodeId: "a", selectedPortId: "process-port" },
    });
    const directionHandle = harness.getConnectionPortDirectionHandlePosition();

    harness.mouseDown(directionHandle!.x, directionHandle!.y);
    harness.mouseUp(directionHandle!.x, directionHandle!.y);

    expect(harness.onConnectionPortEditIntent).not.toHaveBeenCalled();
  });

  it("cancels a geometry preview on Escape and ignores the late mouseup", () => {
    const harness = createHarness({
      selectedIds: ["a"],
      connectionPortOverlays: true,
      connectionPortEditTarget: { nodeId: "a", selectedPortId: "process-port" },
    });

    harness.mouseDown(50, 35);
    harness.mouseMove(20, 25);
    expect(harness.getConnectionPortMarkerPosition()).toEqual({ x: 20, y: 25 });
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    harness.mouseUp(20, 25);

    expect(harness.getConnectionPortMarkerPosition()).toEqual({ x: 50, y: 35 });
    expect(harness.onConnectionPortEditIntent).not.toHaveBeenCalled();
  });

  it("emits one Escape exit intent for the active stage", () => {
    const harness = createHarness({
      selectedIds: ["a"],
      connectionPortOverlays: true,
      connectionPortEditTarget: { nodeId: "a", selectedPortId: "process-port" },
    });
    const event = new KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      key: "Escape",
    });

    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(harness.onConnectionPortEditIntent).toHaveBeenCalledTimes(1);
    expect(harness.onConnectionPortEditIntent).toHaveBeenCalledWith({
      kind: "exit",
      reason: "escape",
      nodeId: "a",
    });
  });
});
