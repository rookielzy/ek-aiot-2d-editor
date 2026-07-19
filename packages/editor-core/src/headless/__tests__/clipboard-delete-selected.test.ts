import { describe, expect, it } from "vitest";

import type { NodeInstance } from "../../types/schema";
import { deleteSelectedNodes } from "../clipboard";
import { redoHistory, undoHistory } from "../history";
import { setSelectedNodeIds } from "../selection";
import { createHeadlessState } from "../state";

function buildNode(id: string): NodeInstance {
  return {
    id,
    type: "rect",
    name: id,
    visual: {
      x: 0,
      y: 0,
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

describe("headless clipboard deleteSelectedNodes", () => {
  it("删除选中节点后清空 selection，且支持 undo/redo", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [buildNode("n-1"), buildNode("n-2"), buildNode("n-3")],
      },
    });

    setSelectedNodeIds(state, ["n-1", "n-3"]);
    deleteSelectedNodes(state);

    expect(state.nodes.map((node) => node.id)).toEqual(["n-2"]);
    expect(state.selectedNodeIds).toEqual([]);
    expect(state.history.past).toHaveLength(1);

    undoHistory(state);
    expect(state.nodes.map((node) => node.id)).toEqual(["n-1", "n-2", "n-3"]);

    redoHistory(state);
    expect(state.nodes.map((node) => node.id)).toEqual(["n-2"]);
  });

  it("无选中时 delete 不产生副作用", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [buildNode("n-1"), buildNode("n-2")],
      },
    });

    deleteSelectedNodes(state);
    expect(state.nodes.map((node) => node.id)).toEqual(["n-1", "n-2"]);
    expect(state.history.past).toHaveLength(0);
  });

  it("选中 id 全部缺失时 delete 不改变状态", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [buildNode("n-1"), buildNode("n-2")],
      },
    });

    state.selectedNodeIds = ["", "missing-1", "missing-2", "missing-1"];
    deleteSelectedNodes(state);

    expect(state.nodes.map((node) => node.id)).toEqual(["n-1", "n-2"]);
    expect(state.history.past).toHaveLength(0);
    expect(state.selectedNodeIds).toEqual(["", "missing-1", "missing-2", "missing-1"]);
  });
});
