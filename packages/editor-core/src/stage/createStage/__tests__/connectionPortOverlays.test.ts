import Konva from "konva";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { NodeInstance } from "../../../types/schema";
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

function createHarness(node = buildNode(), options: { scale?: number; occupied?: boolean } = {}) {
  const group = new Konva.Group({ listening: false });
  const worldLayer = { batchDraw: vi.fn() } as unknown as Konva.Layer;
  const nodeIdToNode = new Map([[node.id, node]]);
  const handle = createConnectionPortOverlays({
    group,
    worldLayer,
    nodeIdToNode,
    getUiTheme: () => DEFAULT_STAGE_UI_THEME,
    getWorldScale: () => options.scale ?? 1,
    isPortOccupied: () => options.occupied ?? false,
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

    handle.setEditTarget({ nodeId: "pump-1" });
    expect(group.findOne(".connection-port-details")).toBeUndefined();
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
