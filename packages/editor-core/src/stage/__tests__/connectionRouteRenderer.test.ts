import Konva from "konva";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { NodeInstance, PipePoint, TopologicalConnection } from "../../types/schema";
import { DEFAULT_STAGE_UI_MESSAGES, DEFAULT_STAGE_UI_THEME } from "../createStage/constants";
import { createConnectionRouteCrossingRenderer } from "../createStage/connectionRouteCrossings";
import { createNodeRenderer } from "../nodeRenderer";

beforeEach(() => {
  const pixels = new Uint8ClampedArray(400);
  pixels.fill(255);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    getImageData: vi.fn(() => ({ data: pixels })),
    measureText: vi.fn(() => ({ width: 40 })),
  } as unknown as CanvasRenderingContext2D);
});

function buildConnectionRoute(
  params: {
    id?: string;
    connectionId?: string;
    points?: PipePoint[];
    stroke?: string;
  } = {},
): NodeInstance {
  const points = params.points ?? [
    { x: 0, y: 0 },
    { x: 60, y: 0 },
    { x: 60, y: 80 },
    { x: 100, y: 80 },
  ];
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return {
    id: params.id ?? "route-1",
    type: "connection_route",
    name: "Connection Route",
    visual: {
      x: minX,
      y: minY,
      width: Math.max(...xs) - minX || 1,
      height: Math.max(...ys) - minY || 1,
      rotation: 0,
      zIndex: 2,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#000000",
      stroke: params.stroke ?? "#0f172a",
      strokeWidth: 4,
    },
    geometryData: {
      kind: "connection_route",
      connectionId: params.connectionId ?? "connection-1",
      mode: "orthogonal",
      waypoints: [],
      points: points.map((point) => ({ x: point.x - minX, y: point.y - minY })),
      clearance: 8,
      leadLength: 16,
    },
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

function buildConnection(
  id: string,
  routeNodeId: string,
  sourceNodeId: string,
  targetNodeId: string,
): TopologicalConnection {
  return {
    id,
    routeNodeId,
    source: { nodeId: sourceNodeId, portId: "source" },
    target: { nodeId: targetNodeId, portId: "target" },
  };
}

describe("connection route renderer", () => {
  it("renders the route as a dedicated non-material path", () => {
    const resolveRenderTypeForNodeType = vi.fn(() => null);
    const renderer = createNodeRenderer({
      resolveRenderTypeForNodeType,
      resolveSrcForNodeType: vi.fn(() => null),
      getCachedImage: vi.fn(),
      loadHtmlImage: vi.fn(),
      isStageDestroyed: () => false,
      requestWorldDraw: vi.fn(),
      defaultPolygonSides: 6,
      defaultTextFontSize: 16,
      defaultTextFill: "#0f172a",
      getUiTheme: () => DEFAULT_STAGE_UI_THEME,
      getUiMessages: () => DEFAULT_STAGE_UI_MESSAGES,
      pipeFlowOverlayDash: [10, 8],
      pipeFlowOverlayColor: "#ffffff",
      pipeFlowOverlayOpacity: 0.8,
    });

    const render = renderer.createNodeRenderForNode(buildConnectionRoute());

    expect(resolveRenderTypeForNodeType).not.toHaveBeenCalled();
    expect(render?.primaryShape).toBeInstanceOf(Konva.Line);
    expect(render?.primaryShape.getAttr("points")).toEqual([0, 0, 60, 0, 60, 80, 100, 80]);
    expect(render?.materialWarningFrame).toBeUndefined();
    expect(render?.flowOverlay).toBeUndefined();
  });

  it("derives stable crossing bridges and clears stale bridges after rerouting", () => {
    const group = new Konva.Group();
    const renderer = createConnectionRouteCrossingRenderer({
      group,
      getBackgroundColor: () => "#ffffff",
    });
    const horizontal = buildConnectionRoute({
      id: "route-z",
      connectionId: "connection-z",
      points: [
        { x: 0, y: 50 },
        { x: 100, y: 50 },
      ],
      stroke: "#dc2626",
    });
    const vertical = buildConnectionRoute({
      id: "route-a",
      connectionId: "connection-a",
      points: [
        { x: 50, y: 0 },
        { x: 50, y: 100 },
      ],
    });

    renderer.sync([horizontal, vertical], []);

    const marker = group.findOne(".connection-route-crossing");
    expect(marker).toBeInstanceOf(Konva.Group);
    if (!(marker instanceof Konva.Group)) throw new Error("Expected crossing marker group");
    expect(marker?.getAttrs()).toMatchObject({
      connectionId: "connection-z",
      crossedConnectionId: "connection-a",
      x: 50,
      y: 50,
      rotation: 0,
    });
    expect(marker?.findOne(".connection-route-crossing-gap")?.getAttrs()).toMatchObject({
      points: [-8, 0, 8, 0],
      stroke: "#ffffff",
      listening: false,
    });
    expect(marker?.findOne(".connection-route-crossing-bridge")?.getAttrs()).toMatchObject({
      points: [-8, 0, -4, -6, 4, -6, 8, 0],
      stroke: "#dc2626",
      bezier: true,
      listening: false,
    });

    renderer.sync([vertical, horizontal], []);
    expect(group.find(".connection-route-crossing")).toHaveLength(1);
    expect(group.findOne(".connection-route-crossing")?.getAttr("connectionId")).toBe(
      "connection-z",
    );

    renderer.sync(
      [
        { ...horizontal, geometryData: horizontal.geometryData },
        buildConnectionRoute({
          id: "route-a",
          connectionId: "connection-a",
          points: [
            { x: 150, y: 0 },
            { x: 150, y: 100 },
          ],
        }),
      ],
      [],
    );
    expect(group.find(".connection-route-crossing")).toHaveLength(0);
    expect(marker?.getParent()).toBeNull();
  });

  it("does not bridge explicit fitting endpoints or ordinary visual pipes", () => {
    const group = new Konva.Group();
    const renderer = createConnectionRouteCrossingRenderer({
      group,
      getBackgroundColor: () => "#ffffff",
    });
    const left = buildConnectionRoute({
      id: "route-left",
      connectionId: "connection-left",
      points: [
        { x: 0, y: 75 },
        { x: 75, y: 75 },
        { x: 75, y: 50 },
        { x: 50, y: 50 },
      ],
    });
    const down = buildConnectionRoute({
      id: "route-down",
      connectionId: "connection-down",
      points: [
        { x: 50, y: 40 },
        { x: 50, y: 100 },
      ],
    });
    const visualPipe: NodeInstance = {
      ...buildConnectionRoute({
        id: "visual-pipe",
        connectionId: "not-topology",
        points: [
          { x: 25, y: 0 },
          { x: 25, y: 100 },
        ],
      }),
      type: "pipe_path",
      geometryData: {
        kind: "pipe_path",
        points: [
          { x: 0, y: 0 },
          { x: 0, y: 100 },
        ],
        cornerRadius: 0,
        dashed: false,
        arrowStart: false,
        arrowEnd: false,
      },
    };
    const connections = [
      buildConnection("connection-left", "route-left", "machine-a", "fitting-1"),
      buildConnection("connection-down", "route-down", "fitting-1", "machine-b"),
    ];
    const nodes = [left, down, visualPipe];
    const nodesBefore = structuredClone(nodes);
    const connectionsBefore = structuredClone(connections);

    renderer.sync(nodes, connections);

    expect(group.find(".connection-route-crossing")).toHaveLength(1);
    expect(group.findOne(".connection-route-crossing")?.position()).toEqual({ x: 50, y: 75 });
    expect(nodes).toEqual(nodesBefore);
    expect(connections).toEqual(connectionsBefore);
  });
});
