import { describe, expect, it } from "vitest";

import { EditorTool } from "../../types/interaction";
import type { NodeInstance } from "../../types/schema";
import { patchNodeText } from "../nodesVisual";
import { setActiveTool } from "../selection";
import { exportHeadlessDocument } from "../document";
import { createHeadlessState } from "../state";

function buildTextNode(id: string): NodeInstance {
  return {
    id,
    type: "text_single",
    name: "旧文本",
    visual: {
      x: 0,
      y: 0,
      width: 180,
      height: 48,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#0f172a",
      stroke: "#000000",
      strokeWidth: 0,
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
  };
}

function buildRectNode(id: string): NodeInstance {
  return {
    id,
    type: "rect",
    name: "矩形",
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

describe("headless tool and text actions", () => {
  it("patchNodeText 仅更新文本节点且记录历史", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [buildTextNode("t-1"), buildRectNode("r-1")],
      },
    });

    patchNodeText(state, { id: "t-1", text: "新文本" });
    patchNodeText(state, { id: "r-1", text: "不会生效" });

    expect(state.nodes.find((item) => item.id === "t-1")?.name).toBe("新文本");
    expect(state.nodes.find((item) => item.id === "r-1")?.name).toBe("矩形");
    expect(state.history.past).toHaveLength(1);
  });

  it("patchNodeText accepts empty text and equal/missing targets preserve redo", () => {
    const state = createHeadlessState({ initialState: { nodes: [buildTextNode("t-1")] } });

    patchNodeText(state, { id: "t-1", text: "" });
    expect(state.nodes[0]?.name).toBe("");
    expect(state.history.past).toHaveLength(1);

    state.history.future = [exportHeadlessDocument(state)];
    patchNodeText(state, { id: "t-1", text: "" });
    patchNodeText(state, { id: "missing", text: "ignored" });
    expect(state.history.past).toHaveLength(1);
    expect(state.history.future).toHaveLength(1);
  });

  it("tool request 映射 setActiveTool，重复设置不触发变化", () => {
    const state = createHeadlessState();

    setActiveTool(state, EditorTool.EDIT_PIPE);
    const snapshot = state.activeTool;
    setActiveTool(state, EditorTool.EDIT_PIPE);

    expect(snapshot).toBe(EditorTool.EDIT_PIPE);
    expect(state.activeTool).toBe(EditorTool.EDIT_PIPE);
  });
});
