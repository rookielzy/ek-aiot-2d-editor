import { describe, expect, it } from "vitest";

import { EditorTool } from "../../types/interaction";
import type { NodeInstance } from "../../types/schema";
import { setActiveTool, setSelectedNodeIds } from "../selection";
import { createHeadlessState } from "../state";

function buildNode(id: string): NodeInstance {
  return {
    id,
    type: "rect",
    name: `节点-${id}`,
    visual: {
      x: 0,
      y: 0,
      width: 100,
      height: 100,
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

describe("headless selection actions", () => {
  it("setSelectedNodeIds 会去重并过滤不存在节点", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [buildNode("n-1"), buildNode("n-2")],
      },
    });

    setSelectedNodeIds(state, ["n-1", "missing", "n-1", "n-2"]);

    expect(state.selectedNodeIds).toEqual(["n-1", "n-2"]);
  });

  it("切换到 DRAW_PIPE 时清空 selection", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [buildNode("n-1"), buildNode("n-2")],
        selectedNodeIds: ["n-1", "n-2"],
      },
    });

    setActiveTool(state, EditorTool.DRAW_PIPE);

    expect(state.activeTool).toBe(EditorTool.DRAW_PIPE);
    expect(state.selectedNodeIds).toEqual([]);
  });
});
