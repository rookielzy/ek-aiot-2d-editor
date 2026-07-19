import { describe, expect, it } from "vitest";

import type { NodeInstance } from "../../types/schema";
import { patchNodesVisual } from "../nodesVisual";
import { createHeadlessState } from "../state";

function buildRectNode(id: string): NodeInstance {
  return {
    id,
    type: "rect",
    name: `rect-${id}`,
    visual: {
      x: 10,
      y: 20,
      width: 100,
      height: 80,
      rotation: 0,
      zIndex: 0,
      scaleX: 2,
      scaleY: 3,
      opacity: 1,
      visible: true,
      fill: "#0ea5e9",
      stroke: "#000000",
      strokeWidth: 0,
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
  };
}

function buildPipeNode(id: string): NodeInstance {
  return {
    id,
    type: "pipe_path",
    name: `pipe-${id}`,
    visual: {
      x: 0,
      y: 0,
      width: 120,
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
      kind: "pipe_path",
      points: [
        { x: 0, y: 10 },
        { x: 120, y: 10 },
      ],
      cornerRadius: 0,
      dashed: false,
      arrowStart: false,
      arrowEnd: false,
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
  };
}

describe("headless nodes visual patch", () => {
  it("同 id patch 会合并，非法值被忽略，history 按 nodesVisual 记录", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [buildRectNode("n-1")],
      },
    });

    patchNodesVisual(state, [
      {
        id: "n-1",
        patch: {
          x: 30,
          width: 4,
          opacity: 3,
        },
      },
      {
        id: "n-1",
        patch: {
          x: 35,
          y: 40,
          strokeWidth: 99,
          fill: "#ffffff",
          scaleX: 5,
          scaleY: 6,
        },
      },
    ]);

    const node = state.nodes[0];
    expect(node).toBeDefined();
    if (!node) return;

    expect(node.visual.x).toBe(35);
    expect(node.visual.y).toBe(40);
    expect(node.visual.width).toBe(8);
    expect(node.visual.opacity).toBe(1);
    expect(node.visual.strokeWidth).toBe(16);
    expect(node.visual.fill).toBe("#ffffff");
    expect(node.visual.scaleX).toBe(1);
    expect(node.visual.scaleY).toBe(1);
    expect(state.history.past).toHaveLength(1);
    expect(state.history.lastMergeKey).toBe("nodesVisual");
  });

  it("pipe 节点不接受 width/height/rotation patch", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [buildPipeNode("p-1")],
      },
    });

    patchNodesVisual(state, [
      {
        id: "p-1",
        patch: {
          width: 999,
          height: 999,
          rotation: 33,
          x: 12,
        },
      },
    ]);

    const node = state.nodes[0];
    expect(node?.visual.width).toBe(120);
    expect(node?.visual.height).toBe(20);
    expect(node?.visual.rotation).toBe(0);
    expect(node?.visual.x).toBe(12);
  });

  it("空 patch 或无效 patch 不改变 state", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [buildRectNode("n-1")],
      },
    });

    patchNodesVisual(state, []);
    patchNodesVisual(state, [{ id: "missing", patch: { x: 99 } }]);
    patchNodesVisual(state, [{ id: "n-1", patch: { x: Number.NaN } }]);

    expect(state.nodes[0]?.visual.x).toBe(10);
    expect(state.history.past).toHaveLength(0);
  });
});
