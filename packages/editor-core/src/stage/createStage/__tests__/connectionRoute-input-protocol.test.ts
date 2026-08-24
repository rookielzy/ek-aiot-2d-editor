import Konva from "konva";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { NodeInstance, PipePoint, TopologicalConnection } from "../../../types/schema";
import { EditorMode, EditorTool } from "../../../types/interaction";
import type { NodeRenderRef } from "../../types";
import { createConnectionPortOverlays } from "../connectionPortOverlays";
import { createConnectionRouteEdit } from "../connectionRouteEdit";
import { DEFAULT_STAGE_UI_THEME } from "../constants";
import { createInput, type InputHandle } from "../input";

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

const inputHandles: InputHandle[] = [];
const stages: Konva.Stage[] = [];

afterEach(() => {
  for (const handle of inputHandles.splice(0)) handle.destroy();
  for (const stage of stages.splice(0)) stage.destroy();
});

function device(id: string, x: number, role: "inlet" | "outlet", side: "left" | "right") {
  return {
    id,
    type: "rect",
    name: id,
    visual: {
      x,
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
        name: `${id} port`,
        role,
        category: "process-piping",
        medium: "water",
        position: { x: side === "right" ? 1 : 0, y: 0.5 },
        outward: { x: side === "right" ? 1 : -1, y: 0 },
      },
    ],
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  } satisfies NodeInstance;
}

function routeNode(): NodeInstance {
  return {
    id: "route",
    type: "connection_route",
    name: "Route",
    visual: {
      x: 50,
      y: 35,
      width: 50,
      height: 20,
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
      connectionId: "connection",
      mode: "free",
      waypoints: [{ id: "waypoint", position: { x: 70, y: 55 } }],
      points: [
        { x: 0, y: 0 },
        { x: 20, y: 0 },
        { x: 20, y: 20 },
        { x: 50, y: 0 },
      ],
      clearance: 8,
      leadLength: 16,
    },
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

function createHarness(options: { connectionPortEditActive?: boolean } = {}) {
  const container = document.createElement("div");
  document.body.append(container);
  const stage = new Konva.Stage({ container, width: 800, height: 600 });
  stages.push(stage);
  const worldLayer = new Konva.Layer();
  const worldGroup = new Konva.Group();
  stage.add(worldLayer);
  worldLayer.add(worldGroup);

  const route = routeNode();
  const nodes = [
    device("source", 10, "outlet", "right"),
    device("target", 100, "inlet", "left"),
    device("replacement", 200, "outlet", "right"),
    route,
  ];
  const connection: TopologicalConnection = {
    id: "connection",
    source: { nodeId: "source", portId: "port" },
    target: { nodeId: "target", portId: "port" },
    routeNodeId: route.id,
  };
  const routeGroup = new Konva.Group({
    x: route.visual.x,
    y: route.visual.y,
    scaleX: 1,
    scaleY: 1,
  });
  const routeLine = new Konva.Line({
    points:
      route.geometryData?.kind === "connection_route"
        ? route.geometryData.points.flatMap((point) => [point.x, point.y])
        : [],
    stroke: route.visual.stroke,
    strokeWidth: route.visual.strokeWidth,
    listening: true,
  });
  routeGroup.add(routeLine);
  worldGroup.add(routeGroup);
  const routeRender: NodeRenderRef = {
    group: routeGroup,
    primaryShape: routeLine,
    selectionOutline: new Konva.Rect(),
    bindingTextRefs: [],
  };
  const nodeIdToNode = new Map(nodes.map((node) => [node.id, node]));
  const nodeIdToRender = new Map([[route.id, routeRender]]);
  const overlaysGroup = new Konva.Group({ listening: false });
  worldGroup.add(overlaysGroup);
  const overlays = createConnectionPortOverlays({
    group: overlaysGroup,
    worldLayer,
    nodeIdToNode,
    getUiTheme: () => DEFAULT_STAGE_UI_THEME,
  });
  const onReconnectCommit = vi.fn();
  const onWaypointsCommit = vi.fn();
  const edit = createConnectionRouteEdit({
    worldGroup,
    worldLayer,
    nodeIdToRender,
    nodeIdToNode,
    connectionPortOverlays: overlays,
    getTopologicalConnections: () => [connection],
    getMode: () => EditorMode.EDIT,
    getSelectedNodeIds: () => [route.id],
    isInteractionSuppressed: () => options.connectionPortEditActive === true,
    getUiTheme: () => DEFAULT_STAGE_UI_THEME,
    handleRadius: 6,
    onReconnectCommit,
    onWaypointsCommit,
  });
  edit.syncHandles();

  vi.spyOn(stage, "getIntersection").mockImplementation((point) => {
    const [sourceHandle, waypointHandle, targetHandle] = edit.getHandles();
    if (Math.hypot(point.x - 50, point.y - 35) <= 8) return sourceHandle ?? null;
    if (Math.hypot(point.x - 70, point.y - 55) <= 8) return waypointHandle ?? null;
    if (Math.hypot(point.x - 100, point.y - 35) <= 8) return targetHandle ?? null;
    if (point.y >= 30 && point.y <= 60 && point.x >= 50 && point.x <= 100) return routeLine;
    return null;
  });

  const transformer = new Konva.Transformer();
  const input = createInput({
    stageId: 1,
    activateStage: vi.fn(),
    isActiveStage: () => true,
    stage,
    content: stage.content,
    worldGroup,
    gridLayer: { batchDraw: vi.fn() } as unknown as Konva.Layer,
    worldLayer,
    uiLayer: { batchDraw: vi.fn() } as unknown as Konva.Layer,
    transformer,
    selectionRect: new Konva.Rect({ visible: false }),
    viewTransform: {
      viewportToWorld: (point: PipePoint) => point,
      zoomAroundViewportPoint: vi.fn(),
    } as never,
    getStageSize: () => ({ width: 800, height: 600 }),
    getWorldSize: () => ({ width: 800, height: 600 }),
    nodeIdToRender,
    nodeIdToNode,
    getMode: () => EditorMode.EDIT,
    getTool: () => EditorTool.SELECT,
    getSelectedNodeIds: () => [route.id],
    getCanvasConfig: () => ({ grid: { enabled: false, size: 20 } }),
    getSnappingConfig: () => ({ enabled: false, thresholdPx: 5 }),
    snapGuides: { hide: vi.fn(), render: vi.fn(), sync: vi.fn() } as never,
    pipeDraft: { hasPoints: () => false } as never,
    pipeEdit: {
      hasDrag: () => false,
      startDragFromHit: () => false,
      onDoubleClickWorld: () => false,
    } as never,
    connectionRouteEdit: edit,
    textEditOverlay: { isActive: () => false } as never,
    requestSelectionChange: () => true,
    requestToolChange: () => true,
    hasExternalSpatialPreview: () => edit.hasDrag(),
    restoreExternalSpatialPreviews: () => edit.restoreDrag(),
    dragThreshold: 3,
    zoomScaleBy: 1.1,
  });
  inputHandles.push(input);

  const mouse = (type: string, x: number, y: number) =>
    stage.content.dispatchEvent(
      new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: x,
        clientY: y,
      }),
    );
  return {
    edit,
    route,
    routeRender,
    onReconnectCommit,
    onWaypointsCommit,
    mouseDown: (x: number, y: number) => mouse("mousedown", x, y),
    mouseMove: (x: number, y: number) => mouse("mousemove", x, y),
    mouseUp: (x: number, y: number) => mouse("mouseup", x, y),
    doubleClick: (x: number, y: number) => mouse("dblclick", x, y),
  };
}

function renderedWorldPoints(render: NodeRenderRef): PipePoint[] {
  const position = render.group.position();
  const flat = (render.primaryShape as Konva.Line).points();
  const result: PipePoint[] = [];
  for (let index = 0; index < flat.length; index += 2) {
    result.push({ x: position.x + flat[index]!, y: position.y + flat[index + 1]! });
  }
  return result;
}

describe("connection route Konva input protocol", () => {
  it("previews endpoint drag and commits only an available port replacement", () => {
    const harness = createHarness();
    harness.mouseDown(50, 35);
    harness.mouseMove(240, 35);

    expect(renderedWorldPoints(harness.routeRender)[0]).toEqual({ x: 240, y: 35 });
    expect(harness.onReconnectCommit).not.toHaveBeenCalled();

    harness.mouseUp(240, 35);
    expect(harness.onReconnectCommit).toHaveBeenCalledWith({
      connectionId: "connection",
      endpoint: "source",
      replacement: { nodeId: "replacement", portId: "port" },
    });
  });

  it("restores the original route after an invalid endpoint drop", () => {
    const harness = createHarness();
    const baseline = renderedWorldPoints(harness.routeRender);
    harness.mouseDown(100, 35);
    harness.mouseMove(150, 100);
    harness.mouseUp(150, 100);

    expect(harness.onReconnectCommit).not.toHaveBeenCalled();
    expect(renderedWorldPoints(harness.routeRender)).toEqual(baseline);
  });

  it("moves an existing waypoint without persisting automatic bends", () => {
    const harness = createHarness();
    harness.mouseDown(70, 55);
    harness.mouseMove(80, 65);
    harness.mouseUp(80, 65);

    expect(harness.onWaypointsCommit).toHaveBeenCalledWith({
      connectionId: "connection",
      routeMode: "free",
      waypoints: [{ id: "waypoint", position: { x: 80, y: 65 } }],
    });
  });

  it("inserts a persistent waypoint on the route and deletes only a waypoint handle", () => {
    vi.spyOn(crypto, "randomUUID").mockReturnValue("00000000-0000-4000-8000-000000000201");
    const insertHarness = createHarness();
    insertHarness.doubleClick(60, 35);
    expect(insertHarness.onWaypointsCommit).toHaveBeenCalledWith({
      connectionId: "connection",
      routeMode: "free",
      waypoints: [
        {
          id: "00000000-0000-4000-8000-000000000201",
          position: { x: 60, y: 35 },
        },
        { id: "waypoint", position: { x: 70, y: 55 } },
      ],
    });

    const deleteHarness = createHarness();
    deleteHarness.doubleClick(70, 55);
    expect(deleteHarness.onWaypointsCommit).toHaveBeenCalledWith({
      connectionId: "connection",
      routeMode: "free",
      waypoints: [],
    });
  });

  it("keeps the route visible but disables route editing during connection-port editing", () => {
    const harness = createHarness({ connectionPortEditActive: true });

    expect(harness.routeRender.group.isVisible()).toBe(true);
    expect(harness.routeRender.primaryShape.isVisible()).toBe(true);
    expect(harness.edit.getHandles()).toHaveLength(0);
    expect(
      harness.edit.startDragFromHit({
        hit: harness.routeRender.primaryShape,
        pointerWorld: { x: 50, y: 35 },
      }),
    ).toBe(false);
    expect(
      harness.edit.onDoubleClickWorld({
        hit: harness.routeRender.primaryShape,
        pointerWorld: { x: 60, y: 35 },
      }),
    ).toBe(false);
    expect(harness.onReconnectCommit).not.toHaveBeenCalled();
    expect(harness.onWaypointsCommit).not.toHaveBeenCalled();
  });
});
