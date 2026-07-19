import { describe, expect, it } from "vitest";

import type { NodeInstance } from "../../types/schema";
import { patchNodesVisual } from "../nodesVisual";
import { addPipeFromWorldPoints, patchPipeFromWorldPoints } from "../pipes";
import { setSelectedNodeIds } from "../selection";
import { createHeadlessState } from "../state";

function buildNode(id: string): NodeInstance {
  return {
    id,
    type: "rect",
    name: "设备",
    visual: {
      x: 100,
      y: 100,
      width: 120,
      height: 80,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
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

describe("headless pipe commit actions", () => {
  it("非法 points 会被安全忽略", () => {
    const state = createHeadlessState();

    const id = addPipeFromWorldPoints(state, {
      points: [{ x: 10, y: 10 }],
    });

    expect(id).toBeNull();
    expect(state.nodes).toEqual([]);
    expect(state.history.past).toHaveLength(0);
  });

  it("重复或等值 geometry 不创建 checkpoint", () => {
    const state = createHeadlessState();
    const id = addPipeFromWorldPoints(state, {
      points: [
        { x: 10, y: 20 },
        { x: 90, y: 20 },
      ],
    });
    if (!id) throw new Error("pipe create failed");
    const historyLength = state.history.past.length;

    patchPipeFromWorldPoints(state, {
      id,
      pointsWorld: [
        { x: 10, y: 20 },
        { x: 10, y: 20 },
        { x: 90, y: 20 },
      ],
    });

    expect(state.history.past).toHaveLength(historyLength);
  });

  it("onPipeDrawCommit 对应 addPipeFromWorldPoints 可创建新 pipe 并入历史", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [buildNode("n-1")],
      },
    });

    const id = addPipeFromWorldPoints(state, {
      points: [
        { x: 120, y: 140 },
        { x: 260, y: 140 },
      ],
      name: "主管道",
    });

    expect(id).toBeTruthy();
    const pipe = state.nodes.find((item) => item.id === id);
    expect(pipe?.type).toBe("pipe_path");
    expect(pipe?.name).toBe("主管道");
    expect(state.history.past).toHaveLength(1);
  });

  it("onPipeEditCommit 对应 patchPipeFromWorldPoints 可更新 geometry/visual", () => {
    const state = createHeadlessState();
    const id = addPipeFromWorldPoints(state, {
      points: [
        { x: 120, y: 140 },
        { x: 260, y: 140 },
      ],
    });
    if (!id) throw new Error("pipe create failed");

    const beforeHistoryLength = state.history.past.length;

    patchPipeFromWorldPoints(state, {
      id,
      pointsWorld: [
        { x: 120, y: 140 },
        { x: 200, y: 140 },
        { x: 280, y: 180 },
      ],
    });

    const pipe = state.nodes.find((item) => item.id === id);
    expect(pipe?.geometryData?.kind).toBe("pipe_path");
    expect(pipe?.geometryData?.points).toHaveLength(3);
    expect(pipe?.visual.width).toBeGreaterThan(120);
    expect(state.history.past.length).toBe(beforeHistoryLength + 1);
  });

  it("新建 pipe 后可立即参与 selection 与后续 patch", () => {
    const state = createHeadlessState();
    const id = addPipeFromWorldPoints(state, {
      points: [
        { x: 120, y: 140 },
        { x: 260, y: 140 },
      ],
      fallbackName: "默认管道",
    });
    if (!id) throw new Error("pipe create failed");

    setSelectedNodeIds(state, [id]);
    patchNodesVisual(state, [{ id, patch: { stroke: "#ef4444" } }]);

    expect(state.selectedNodeIds).toEqual([id]);
    expect(state.nodes.find((item) => item.id === id)?.visual.stroke).toBe("#ef4444");
  });
});
