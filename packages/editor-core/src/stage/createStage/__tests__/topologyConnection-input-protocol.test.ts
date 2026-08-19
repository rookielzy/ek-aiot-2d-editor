import Konva from "konva";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  EditorMode,
  EditorTool,
  type EditorTool as EditorToolValue,
} from "../../../types/interaction";
import type { NodeInstance, TopologicalConnection } from "../../../types/schema";
import type { NodeRenderRef } from "../../types";
import { DEFAULT_STAGE_UI_THEME } from "../constants";
import { createConnectionPortOverlays } from "../connectionPortOverlays";
import { createInput, type InputHandle } from "../input";
import type { CreateTopologyConnectionCommitPayload } from "../publicTypes";
import { createTopologyConnectionDraft } from "../topologyConnectionDraft";

beforeEach(() => {
  const pixels = new Uint8ClampedArray(400);
  pixels.fill(255);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    const context = new Proxy(
      {
        canvas: this,
        getImageData: vi.fn(() => ({ data: pixels })),
        measureText: vi.fn(() => ({ width: 40 })),
      },
      {
        get(target, property) {
          if (property in target) return target[property as keyof typeof target];
          return vi.fn();
        },
      },
    );
    return context as unknown as CanvasRenderingContext2D;
  });
});

const handles: InputHandle[] = [];
const stages: Konva.Stage[] = [];

afterEach(() => {
  for (const handle of handles.splice(0)) handle.destroy();
  for (const stage of stages.splice(0)) stage.destroy();
});

function buildNode(params: {
  id: string;
  x: number;
  role: "inlet" | "outlet" | "bidirectional";
  category?: string;
  medium?: string;
  portSide: "left" | "right";
}): NodeInstance {
  const portOnRight = params.portSide === "right";
  return {
    id: params.id,
    type: "rect",
    name: params.id,
    visual: {
      x: params.x,
      y: 20,
      width: 40,
      height: 30,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#111827",
      strokeWidth: 1,
    },
    connectionPorts: [
      {
        id: "port",
        name: `${params.id} port`,
        role: params.role,
        category: params.category ?? "process-piping",
        ...(params.medium ? { medium: params.medium } : {}),
        position: { x: portOnRight ? 1 : 0, y: 0.5 },
        outward: { x: portOnRight ? 1 : -1, y: 0 },
      },
    ],
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

function createRender(node: NodeInstance, worldGroup: Konva.Group): NodeRenderRef {
  const group = new Konva.Group({ id: node.id, ...node.visual });
  group.add(new Konva.Rect({ width: node.visual.width, height: node.visual.height }));
  worldGroup.add(group);
  return {
    group,
    primaryShape: group.getChildren()[0] as Konva.Shape,
    selectionOutline: new Konva.Rect(),
    bindingTextRefs: [],
  };
}

function createHarness(
  options: {
    connections?: TopologicalConnection[];
    onCommit?: (payload: CreateTopologyConnectionCommitPayload) => void;
  } = {},
) {
  const container = document.createElement("div");
  document.body.append(container);
  const stage = new Konva.Stage({ container, width: 800, height: 600 });
  stages.push(stage);
  const content = stage.content;
  const worldGroup = new Konva.Group();
  const nodes = [
    buildNode({ id: "source", x: 10, role: "outlet", medium: "water", portSide: "right" }),
    buildNode({ id: "target", x: 100, role: "inlet", medium: "water", portSide: "left" }),
    buildNode({ id: "wrong-role", x: 160, role: "outlet", medium: "water", portSide: "left" }),
    buildNode({
      id: "wrong-category",
      x: 220,
      role: "inlet",
      category: "electrical",
      portSide: "left",
    }),
    buildNode({ id: "wrong-medium", x: 280, role: "inlet", medium: "steam", portSide: "left" }),
    buildNode({ id: "occupied", x: 340, role: "inlet", medium: "water", portSide: "left" }),
  ];
  const nodeIdToNode = new Map(nodes.map((node) => [node.id, node]));
  const nodeIdToRender = new Map(nodes.map((node) => [node.id, createRender(node, worldGroup)]));
  const connections =
    options.connections ??
    ([
      {
        id: "existing",
        source: { nodeId: "occupied", portId: "port" },
        target: { nodeId: "external", portId: "port" },
        routeNodeId: "existing-route",
      },
    ] satisfies TopologicalConnection[]);
  const worldLayer = { batchDraw: vi.fn() } as unknown as Konva.Layer;
  const overlaysGroup = new Konva.Group({ listening: false });
  const overlays = createConnectionPortOverlays({
    group: overlaysGroup,
    worldLayer,
    nodeIdToNode,
    getUiTheme: () => DEFAULT_STAGE_UI_THEME,
  });
  const previewLine = new Konva.Line({ visible: false, points: [] });
  let tool: EditorToolValue = EditorTool.CONNECT_TOPOLOGY;
  const requestToolChange = vi.fn((next: EditorToolValue) => {
    tool = next;
    return true;
  });
  const onCommit = vi.fn(options.onCommit);
  const draft = createTopologyConnectionDraft({
    previewLine,
    connectionPortOverlays: overlays,
    nodeIdToNode,
    getTopologicalConnections: () => connections,
    getMode: () => EditorMode.EDIT,
    getTool: () => tool,
    getWorldScale: () => 1,
    requestWorldDraw: () => worldLayer.batchDraw(),
    requestToolChange,
    onCommit,
  });
  draft.activate();

  const pipeDraft = {
    hasPoints: () => false,
    onPointerMoveWorld: vi.fn(),
  };
  const pipeEdit = {
    hasDrag: () => false,
    restoreDrag: vi.fn(),
  };
  const snapGuides = { hide: vi.fn(), render: vi.fn(), sync: vi.fn() };
  const transformer = {
    nodes: () => [],
    visible: () => false,
  } as unknown as Konva.Transformer;
  const selectionRect = {
    visible: () => false,
  } as unknown as Konva.Rect;
  const handle = createInput({
    stageId: 1,
    activateStage: vi.fn(),
    isActiveStage: () => true,
    stage,
    content,
    worldGroup,
    gridLayer: { batchDraw: vi.fn() } as unknown as Konva.Layer,
    worldLayer,
    uiLayer: { batchDraw: vi.fn() } as unknown as Konva.Layer,
    transformer,
    selectionRect,
    viewTransform: {
      viewportToWorld: (point: { x: number; y: number }) => point,
      zoomAroundViewportPoint: vi.fn(),
    } as never,
    getStageSize: () => ({ width: 800, height: 600 }),
    getWorldSize: () => ({ width: 800, height: 600 }),
    nodeIdToRender,
    nodeIdToNode,
    getMode: () => EditorMode.EDIT,
    getTool: () => tool,
    getSelectedNodeIds: () => [],
    getCanvasConfig: () => ({ grid: { enabled: false, size: 20 } }),
    getSnappingConfig: () => ({ enabled: false, thresholdPx: 5 }),
    snapGuides: snapGuides as never,
    pipeDraft: pipeDraft as never,
    pipeEdit: pipeEdit as never,
    topologyConnectionDraft: draft,
    textEditOverlay: { isActive: () => false } as never,
    requestSelectionChange: () => true,
    requestToolChange,
    hasExternalSpatialPreview: () => draft.isVisible(),
    restoreExternalSpatialPreviews: () => draft.clear(),
    dragThreshold: 4,
    zoomScaleBy: 1.1,
  });
  handles.push(handle);

  const dispatchMouse = (type: string, x: number, y: number) =>
    content.dispatchEvent(
      new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }),
    );
  const markerStatus = (nodeId: string) =>
    overlaysGroup
      .find(".connection-port-marker")
      .find((node) => node.getAttr("data-node-id") === nodeId)
      ?.getAttr("data-availability");

  return {
    content,
    draft,
    onCommit,
    overlaysGroup,
    previewLine,
    requestToolChange,
    getTool: () => tool,
    markerStatus,
    mouseDown: (x: number, y: number) => dispatchMouse("mousedown", x, y),
    mouseMove: (x: number, y: number) => dispatchMouse("mousemove", x, y),
    wheel: (x: number, y: number) =>
      content.dispatchEvent(
        new WheelEvent("wheel", {
          bubbles: true,
          cancelable: true,
          clientX: x,
          clientY: y,
          deltaY: -1,
        }),
      ),
  };
}

describe("topology connection Konva input protocol", () => {
  it("previews candidate states and commits only stable endpoint intent", () => {
    const harness = createHarness();

    harness.mouseDown(50, 35);
    harness.mouseMove(100, 35);

    expect(harness.previewLine.visible()).toBe(true);
    expect(harness.previewLine.points()).toEqual([50, 35, 100, 35]);
    expect(harness.markerStatus("target")).toBe("available");
    expect(harness.markerStatus("wrong-role")).toBe("invalid-direction");
    expect(harness.markerStatus("wrong-category")).toBe("incompatible-category");
    expect(harness.markerStatus("wrong-medium")).toBe("incompatible-medium");
    expect(harness.markerStatus("occupied")).toBe("occupied");

    harness.mouseDown(100, 35);

    expect(harness.onCommit).toHaveBeenCalledWith({
      source: { nodeId: "source", portId: "port" },
      target: { nodeId: "target", portId: "port" },
      routeMode: "orthogonal",
      waypoints: [],
    });
    expect(harness.previewLine.visible()).toBe(false);
    expect(harness.overlaysGroup.getChildren()).toHaveLength(0);
    expect(harness.getTool()).toBe(EditorTool.SELECT);
  });

  it.each([
    ["blank", () => new MouseEvent("mousedown", { bubbles: true, clientX: 70, clientY: 70 })],
    [
      "invalid port",
      () => new MouseEvent("mousedown", { bubbles: true, clientX: 160, clientY: 35 }),
    ],
    ["Escape", () => new KeyboardEvent("keydown", { key: "Escape", cancelable: true })],
    ["pointer cancel", () => new Event("pointercancel", { cancelable: true })],
    ["window blur", () => new Event("blur")],
  ])("clears the draft without committing on %s", (_label, terminalEvent) => {
    const harness = createHarness();
    harness.mouseDown(50, 35);
    harness.mouseMove(75, 60);

    const event = terminalEvent();
    if (event.type === "mousedown") harness.content.dispatchEvent(event);
    else window.dispatchEvent(event);

    expect(harness.onCommit).not.toHaveBeenCalled();
    expect(harness.previewLine.visible()).toBe(false);
    expect(harness.overlaysGroup.getChildren()).toHaveLength(0);
    expect(harness.getTool()).toBe(EditorTool.SELECT);
  });

  it("cleans up before a throwing callback and ignores late input", () => {
    const harness = createHarness({
      onCommit: () => {
        expect(harness.previewLine.visible()).toBe(false);
        expect(harness.overlaysGroup.getChildren()).toHaveLength(0);
        throw new Error("host failed");
      },
    });
    harness.mouseDown(50, 35);

    expect(() => harness.mouseDown(100, 35)).not.toThrow();
    harness.mouseDown(50, 35);

    expect(harness.onCommit).toHaveBeenCalledTimes(1);
    expect(harness.getTool()).toBe(EditorTool.SELECT);
  });

  it("cancels the current source on wheel zoom and keeps the topology tool ready", () => {
    const harness = createHarness();
    harness.mouseDown(50, 35);

    harness.wheel(75, 35);

    expect(harness.draft.isVisible()).toBe(true);
    expect(harness.draft.hasSource()).toBe(false);
    expect(harness.getTool()).toBe(EditorTool.CONNECT_TOPOLOGY);
    harness.mouseDown(50, 35);
    expect(harness.draft.hasSource()).toBe(true);
  });
});
