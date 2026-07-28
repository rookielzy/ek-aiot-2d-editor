import { describe, expect, it } from "vitest";

import type { NodeInstance } from "../../types/schema";
import { layoutLayeredGrid } from "../layout";

function buildNode(
  id: string,
  options: { x?: number; y?: number; width?: number; height?: number } = {},
): NodeInstance {
  return {
    id,
    type: "rect",
    name: id,
    visual: {
      x: options.x ?? 0,
      y: options.y ?? 0,
      width: options.width ?? 20,
      height: options.height ?? 20,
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
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

describe("layered-grid layout", () => {
  it("places stable-id ordered nodes inside the canvas without crossing obstacles", () => {
    const result = layoutLayeredGrid({
      nodes: [buildNode("b"), buildNode("a", { width: 40 })],
      obstacles: [buildNode("obstacle", { x: 16, y: 16, width: 50, height: 40 })],
      canvas: { width: 200, height: 120 },
      direction: "row",
      spacing: "compact",
      region: "canvas",
    });

    expect(result).toEqual({
      status: "laid-out",
      algorithmRevision: "layered-grid-v1",
      positions: [
        { id: "a", x: 82, y: 16 },
        { id: "b", x: 138, y: 16 },
      ],
    });
  });

  it("returns a stable failure when no legal placement exists", () => {
    expect(
      layoutLayeredGrid({
        nodes: [buildNode("a", { width: 40, height: 40 })],
        obstacles: [buildNode("obstacle", { x: 0, y: 0, width: 80, height: 60 })],
        canvas: { width: 80, height: 60 },
        direction: "row",
        spacing: "compact",
        region: "canvas",
      }),
    ).toEqual({ status: "failed", code: "LAYOUT_NOT_FOUND" });
  });
});
