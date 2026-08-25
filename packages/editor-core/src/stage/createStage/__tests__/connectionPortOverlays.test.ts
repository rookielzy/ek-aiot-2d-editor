import Konva from "konva";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { NodeInstance, TopologicalConnection } from "../../../types/schema";
import { DEFAULT_STAGE_UI_THEME } from "../constants";
import { createConnectionPortOverlays } from "../connectionPortOverlays";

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

function buildNode(overrides: Partial<NodeInstance["visual"]> = {}): NodeInstance {
  return {
    id: "pump-1",
    type: "pump",
    name: "Pump",
    visual: {
      x: 100,
      y: 50,
      width: 120,
      height: 80,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#111827",
      strokeWidth: 1,
      ...overrides,
    },
    connectionPorts: [
      {
        id: "outlet",
        name: "Discharge",
        role: "outlet",
        category: "process-piping",
        medium: "water",
        position: { x: 1, y: 0.5 },
        outward: { x: 1, y: 0 },
      },
    ],
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

function buildConnectedProjection(blocked = false): {
  nodes: NodeInstance[];
  connections: TopologicalConnection[];
} {
  const source = buildNode();
  const target = buildNode({ x: 400 });
  target.id = "tank-1";
  target.name = "Tank";
  target.connectionPorts![0] = {
    ...target.connectionPorts![0]!,
    id: "inlet",
    name: "Inlet",
    role: "inlet",
    position: { x: 0, y: 0.5 },
    outward: { x: -1, y: 0 },
  };
  const route: NodeInstance = {
    id: "route-1",
    type: "connection_route",
    name: "Connection route",
    visual: {
      x: 220,
      y: 90,
      width: 180,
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
        { x: 180, y: 0 },
      ],
      clearance: 12,
      leadLength: 24,
    },
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
  const blocker = buildNode({ x: 189, y: 69, width: 2, height: 2 });
  blocker.id = "blocker";
  blocker.name = "Blocker";
  delete blocker.connectionPorts;
  return {
    nodes: [source, target, route, ...(blocked ? [blocker] : [])],
    connections: [
      {
        id: "connection-1",
        source: { nodeId: "pump-1", portId: "outlet" },
        target: { nodeId: "tank-1", portId: "inlet" },
        routeNodeId: "route-1",
      },
    ],
  };
}

function createHarness(
  node = buildNode(),
  options: { scale?: number; occupied?: boolean; connected?: boolean; blocked?: boolean } = {},
) {
  const group = new Konva.Group({ listening: false });
  const worldLayer = { batchDraw: vi.fn() } as unknown as Konva.Layer;
  const projection = options.connected
    ? buildConnectedProjection(options.blocked)
    : { nodes: [node], connections: [] };
  const nodeIdToNode = new Map(projection.nodes.map((candidate) => [candidate.id, candidate]));
  const handle = createConnectionPortOverlays({
    group,
    worldLayer,
    nodeIdToNode,
    getUiTheme: () => DEFAULT_STAGE_UI_THEME,
    getWorldScale: () => options.scale ?? 1,
    isPortOccupied: () => options.occupied ?? false,
    getTopologicalConnections: () => projection.connections,
  });
  return { group, handle, nodeIdToNode, worldLayer };
}

describe("connection port overlays", () => {
  it("stays hidden while idle and shows document snapshot details for selected nodes", () => {
    const { group, handle } = createHarness();

    expect(group.getChildren()).toHaveLength(0);
    handle.setSelection(["pump-1"]);

    const marker = group.findOne(".connection-port-marker");
    const direction = group.findOne(".connection-port-direction");
    const text = group.findOne(".connection-port-details");
    expect(marker?.position()).toEqual({ x: 220, y: 90 });
    expect(direction?.getAttr("points")).toEqual([220, 90, 238, 90]);
    expect(text?.getAttr("text")).toContain("Discharge");
    expect(text?.getAttr("text")).toContain("outlet");
    expect(text?.getAttr("text")).toContain("process-piping");
    expect(text?.getAttr("text")).toContain("water");
    expect(text?.getAttr("text")).toContain("available");

    handle.setSelection([]);
    expect(group.getChildren()).toHaveLength(0);
  });

  it("uses the public projector after move, resize, mirror, and rotation changes", () => {
    const { group, handle, nodeIdToNode } = createHarness();
    handle.setSelection(["pump-1"]);
    nodeIdToNode.set(
      "pump-1",
      buildNode({ x: 20, y: 30, width: 100, height: 40, scaleX: -2, scaleY: 1.5, rotation: 90 }),
    );

    handle.refresh();

    const markerPosition = group.findOne(".connection-port-marker")?.position();
    expect(markerPosition?.x).toBeCloseTo(-10);
    expect(markerPosition?.y).toBeCloseTo(-170);
    const points = group.findOne(".connection-port-direction")?.getAttr("points") as number[];
    expect(points[0]).toBeCloseTo(-10);
    expect(points[1]).toBeCloseTo(-170);
    expect(points[2]).toBeCloseTo(-10);
    expect(points[3]).toBeCloseTo(-188);
  });

  it("shows connection and port-clarification contexts, then clears them deterministically", () => {
    const { group, handle, worldLayer } = createHarness();
    const draw = vi.spyOn(worldLayer, "batchDraw");

    handle.setConnectionContext({
      targets: [{ nodeId: "pump-1", portId: "outlet", availability: "occupied" }],
    });
    expect(group.findOne(".connection-port-marker")).not.toBeNull();
    expect(group.findOne(".connection-port-details")?.getAttr("text")).toContain("occupied");

    handle.setConnectionContext(null);
    expect(group.getChildren()).toHaveLength(0);
    handle.setClarificationCandidates([{ nodeId: "pump-1", portId: "outlet", label: "1" }]);
    expect(group.findOne(".connection-port-marker")?.getAttr("data-label")).toBe("1");
    expect(group.findOne(".connection-port-details")?.getAttr("text")).toContain("1");

    handle.setClarificationCandidates(null);
    expect(group.getChildren()).toHaveLength(0);
    expect(draw).toHaveBeenCalled();
  });

  it.each([
    "available",
    "occupied",
    "invalid-direction",
    "incompatible-category",
    "incompatible-medium",
  ] as const)("preserves the %s status on a hittable stable port endpoint", (availability) => {
    const { group, handle } = createHarness();

    handle.setConnectionContext({
      targets: [{ nodeId: "pump-1", portId: "outlet", availability }],
    });

    const marker = group.findOne(".connection-port-marker");
    expect(marker?.getAttr("data-availability")).toBe(availability);
    expect(handle.resolvePortAtWorldPoint({ x: 220, y: 90 }, 8)).toEqual({
      nodeId: "pump-1",
      portId: "outlet",
      availability,
    });
  });

  it("does not invent ports for instances without a non-empty document snapshot", () => {
    const node = buildNode();
    delete node.connectionPorts;
    const { group, handle } = createHarness(node);

    handle.setSelection(["pump-1"]);
    handle.setConnectionContext({ targets: [{ nodeId: "pump-1" }] });
    handle.setClarificationCandidates([{ nodeId: "pump-1", portId: "outlet", label: "1" }]);

    expect(group.getChildren()).toHaveLength(0);
  });

  it("renders an edit target with one selected identity and a screen-stable handle", () => {
    const { group, handle } = createHarness(buildNode(), { scale: 2, occupied: true });

    handle.setEditTarget({ nodeId: "pump-1", selectedPortId: "outlet" });

    const marker = group.findOne(".connection-port-marker");
    const details = group.findOne(".connection-port-details");
    expect(marker?.getAttr("data-selected")).toBe(true);
    expect(marker?.getAttr("data-availability")).toBe("occupied");
    expect(marker?.getAttr("radius")).toBe(3);
    expect(details?.getAttr("text")).toContain("Discharge");
    expect(details?.getParent()?.scale()).toEqual({ x: 0.5, y: 0.5 });
    expect(group.findOne(".connection-port-direction-handle")).not.toBeUndefined();
    expect(handle.resolveEditHandleAtWorldPoint({ x: 220, y: 90 }, 5)).toEqual({
      nodeId: "pump-1",
      portId: "outlet",
      kind: "position",
    });

    handle.setEditTarget({ nodeId: "pump-1" });
    expect(group.findOne(".connection-port-details")).toBeUndefined();
  });

  it("shows hovered metadata and deterministically separates overlapping detail labels", () => {
    const node = buildNode();
    node.connectionPorts!.push({
      ...node.connectionPorts![0]!,
      id: "standby-outlet",
      name: "Standby discharge",
    });
    const { group, handle } = createHarness(node);

    handle.setEditTarget({ nodeId: "pump-1", selectedPortId: "outlet" });
    handle.setHoveredPort({ nodeId: "pump-1", portId: "standby-outlet" });

    const details = group.find(".connection-port-details");
    expect(details).toHaveLength(2);
    expect(details[0]?.getParent()?.y()).not.toBe(details[1]?.getParent()?.y());

    handle.setHoveredPort(null);
    expect(group.find(".connection-port-details")).toHaveLength(1);
  });

  it("renders and clears a valid routed preview for occupied-port geometry", () => {
    const { group, handle } = createHarness(buildNode(), { occupied: true, connected: true });
    handle.setEditTarget({ nodeId: "pump-1", selectedPortId: "outlet" });

    expect(
      handle.setGeometryPreview({
        nodeId: "pump-1",
        portId: "outlet",
        position: { x: 0.75, y: 0.25 },
      }),
    ).toMatchObject({ status: "valid", connectionId: "connection-1", routeNodeId: "route-1" });
    const preview = group.findOne(".connection-port-route-preview");
    expect(preview).not.toBeUndefined();
    expect(preview?.getAttr("data-route-valid")).toBe(true);
    expect(preview?.getAttr("data-connection-id")).toBe("connection-1");
    expect(preview?.listening()).toBe(false);
    expect(preview?.getAttr("points")).not.toEqual([220, 90, 400, 90]);

    handle.setGeometryPreview(null);
    expect(group.findOne(".connection-port-route-preview")).toBeUndefined();
    expect(group.findOne(".connection-port-marker")?.position()).toEqual({ x: 220, y: 90 });
  });

  it("keeps the port under manipulation and marks an unroutable preview invalid", () => {
    const { group, handle } = createHarness(buildNode(), {
      occupied: true,
      connected: true,
      blocked: true,
    });
    handle.setEditTarget({ nodeId: "pump-1", selectedPortId: "outlet" });

    expect(
      handle.setGeometryPreview({
        nodeId: "pump-1",
        portId: "outlet",
        position: { x: 0.75, y: 0.25 },
      }),
    ).toMatchObject({
      status: "invalid",
      connectionId: "connection-1",
      routeNodeId: "route-1",
      domainError: {
        code: "route_not_found",
        details: { blockingObstacleIds: ["blocker"] },
      },
    });
    expect(group.findOne(".connection-port-marker")?.position()).toEqual({ x: 190, y: 70 });
    expect(group.findOne(".connection-port-marker")?.getAttr("data-availability")).toBe(
      "invalid-route",
    );
    expect(group.findOne(".connection-port-route-preview")?.getAttr("data-route-valid")).toBe(
      false,
    );
    expect(group.findOne(".connection-port-route-preview")?.getAttr("dash")).toEqual([6, 4]);

    handle.setGeometryPreview(null);
    expect(group.findOne(".connection-port-marker")?.position()).toEqual({ x: 220, y: 90 });
    expect(group.findOne(".connection-port-marker")?.getAttr("data-availability")).toBe("occupied");
  });

  it("renders only transient draft geometry for an empty editable object", () => {
    const node = buildNode({ x: 20, y: 30, width: 100, height: 40, rotation: 90 });
    delete node.connectionPorts;
    const { group, handle } = createHarness(node);

    handle.setEditTarget({
      nodeId: "pump-1",
      placement: { position: { x: 0.25, y: 0.5 }, outward: { x: -1, y: 0 } },
    });

    const marker = group.findOne(".connection-port-marker");
    expect(marker?.getAttr("data-draft")).toBe(true);
    expect(marker?.position().x).toBeCloseTo(0);
    expect(marker?.position().y).toBeCloseTo(55);
    expect(group.findOne(".connection-port-details")).toBeUndefined();

    handle.setEditTarget({ nodeId: "pump-1", placement: "placing" });
    expect(group.getChildren()).toHaveLength(0);
  });
});
