import { describe, expect, it } from "vitest";

import type { NodeInstance } from "../../types/schema";
import { resolveNodePortWorldPoint } from "../ports";

function buildNode(): NodeInstance {
  return {
    id: "pump-1",
    type: "pump",
    name: "Pump 1",
    ports: [
      {
        id: "outlet",
        direction: "output",
        medium: "water",
        role: "outlet",
        anchor: { x: 1, y: 0.5 },
      },
    ],
    visual: {
      x: 10,
      y: 20,
      width: 100,
      height: 50,
      rotation: 90,
      zIndex: 0,
      scaleX: 2,
      scaleY: 0.5,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#000000",
      strokeWidth: 1,
    },
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

describe("port world coordinates", () => {
  it("applies scale, rotation around the local origin, and translation", () => {
    const result = resolveNodePortWorldPoint(buildNode(), "outlet");

    expect(result.status).toBe("resolved");
    if (result.status !== "resolved") return;
    expect(result.point.x).toBeCloseTo(-2.5, 8);
    expect(result.point.y).toBeCloseTo(220, 8);
    expect(result.exitDirection).toBe("down");
    expect(result.medium).toBe("water");
    expect(result.direction).toBe("output");
  });

  it("returns a stable diagnostic for an unknown port", () => {
    expect(resolveNodePortWorldPoint(buildNode(), "missing")).toEqual({
      status: "failed",
      code: "PORT_NOT_FOUND",
      nodeId: "pump-1",
      portId: "missing",
    });
  });
});
