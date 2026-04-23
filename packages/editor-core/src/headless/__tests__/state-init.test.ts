import { describe, expect, it } from "vitest";

import { EditorTool } from "../../types/interaction";
import type { NodeInstance } from "../../types/schema";
import { createHeadlessState } from "../state";

function buildTextNode(params: { id: string; opacity?: number }): NodeInstance {
  return {
    id: params.id,
    type: "text_single",
    name: "文本节点",
    visual: {
      x: 100,
      y: 120,
      width: 180,
      height: 64,
      rotation: 0,
      zIndex: 1,
      scaleX: 1,
      scaleY: 1,
      opacity: params.opacity ?? 1,
      visible: true,
      fill: "#0f172a",
      stroke: "#000000",
      strokeWidth: 0,
    },
    businessData: {
      deviceInfo: {
        isBound: false,
      },
      dataBindings: [],
    },
  };
}

describe("headless state init", () => {
  it("默认 state 字段完整且可序列化", () => {
    const state = createHeadlessState();

    expect(state.nodes).toEqual([]);
    expect(state.selectedNodeIds).toEqual([]);
    expect(state.activeTool).toBe(EditorTool.SELECT);
    expect(state.snapping).toEqual({ enabled: false, thresholdPx: 6 });
    expect(state.history.past).toEqual([]);
    expect(state.history.future).toEqual([]);
    expect(state.clipboard).toEqual({ nodes: [], pasteCount: 0 });

    const json = JSON.stringify(state);
    expect(() => JSON.parse(json)).not.toThrow();
  });

  it("支持部分初始值并自动补齐默认字段", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [buildTextNode({ id: "n-1" })],
        selectedNodeIds: ["n-1", "missing", "n-1"],
        activeTool: EditorTool.EDIT_PIPE,
      },
    });

    expect(state.nodes.map((item) => item.id)).toEqual(["n-1"]);
    expect(state.selectedNodeIds).toEqual(["n-1"]);
    expect(state.activeTool).toBe(EditorTool.EDIT_PIPE);
    expect(state.canvas.sizeMode).toBe("fit");
    expect(state.history.past).toEqual([]);
  });

  it("非法初始值会回落到安全默认，不污染状态", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [buildTextNode({ id: "n-1", opacity: Number.NaN })],
        activeTool: "invalid-tool" as (typeof EditorTool)[keyof typeof EditorTool],
        snapping: {
          enabled: true,
          thresholdPx: Number.POSITIVE_INFINITY,
        },
        selectedNodeIds: ["n-1"],
      },
    });

    expect(state.activeTool).toBe(EditorTool.SELECT);
    expect(state.snapping).toEqual({ enabled: true, thresholdPx: 6 });
    expect(state.nodes[0]?.visual.opacity).toBe(1);
    expect(state.selectedNodeIds).toEqual(["n-1"]);
  });
});
