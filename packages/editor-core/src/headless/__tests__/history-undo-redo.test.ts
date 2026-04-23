import { describe, expect, it } from "vitest";

import type { NodeInstance } from "../../types/schema";
import { exportHeadlessDocument } from "../document";
import { redoHistory, undoHistory } from "../history";
import { patchNodeText } from "../nodesVisual";
import { createHeadlessState } from "../state";

function buildNode(params: { id: string; name: string }): NodeInstance {
  return {
    id: params.id,
    type: "text_single",
    name: params.name,
    visual: {
      x: 0,
      y: 0,
      width: 120,
      height: 40,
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
      deviceInfo: {
        isBound: false,
      },
      dataBindings: [],
    },
  };
}

describe("headless history undo/redo", () => {
  it("undo/redo 可以回放文档状态", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [buildNode({ id: "node-1", name: "A" })],
      },
    });

    const before = exportHeadlessDocument(state);
    patchNodeText(state, { id: "node-1", text: "B" });

    expect(state.nodes[0]?.name).toBe("B");
    expect(state.history.past).toHaveLength(1);

    undoHistory(state);
    expect(state.nodes[0]?.name).toBe("A");
    expect(state.history.future).toHaveLength(1);

    redoHistory(state);
    expect(state.nodes[0]?.name).toBe("B");

    const afterRedo = exportHeadlessDocument(state);
    expect(afterRedo.canvas).toEqual(before.canvas);
  });

  it("无 past/future 时调用 undo/redo 不改变状态", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [buildNode({ id: "node-1", name: "A" })],
      },
    });

    const before = exportHeadlessDocument(state);

    undoHistory(state);
    redoHistory(state);

    const after = exportHeadlessDocument(state);
    expect(after).toEqual(before);
  });
});
