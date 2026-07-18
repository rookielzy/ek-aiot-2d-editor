import { describe, expect, it, vi } from "vitest";

import type { NodeInstance } from "../../types/schema";
import { patchNodesVisual } from "../nodesVisual";
import { patchNodeText } from "../nodesVisual";
import { HISTORY_MAX } from "../history";
import { createHeadlessState } from "../state";

function buildNode(params: { id: string }): NodeInstance {
  return {
    id: params.id,
    type: "text_single",
    name: "节点",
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

describe("legacy headless history merge-window baseline (remove in parent U5)", () => {
  it("同 mergeKey 且 merge window 内的高频 patch 会合并历史", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-23T12:00:00.000Z"));

    const state = createHeadlessState({
      initialState: {
        nodes: [buildNode({ id: "node-1" })],
      },
    });

    patchNodesVisual(state, [{ id: "node-1", patch: { x: 10 } }]);
    expect(state.history.past).toHaveLength(1);

    vi.advanceTimersByTime(300);
    patchNodesVisual(state, [{ id: "node-1", patch: { x: 20 } }]);
    expect(state.history.past).toHaveLength(1);

    vi.advanceTimersByTime(900);
    patchNodesVisual(state, [{ id: "node-1", patch: { x: 30 } }]);
    expect(state.history.past).toHaveLength(2);
  });

  it("历史记录数量受 HISTORY_MAX 限制", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [buildNode({ id: "node-1" })],
      },
    });

    for (let index = 0; index < HISTORY_MAX + 12; index += 1) {
      patchNodeText(state, { id: "node-1", text: `节点-${index}` });
    }

    expect(state.history.past).toHaveLength(HISTORY_MAX);
    const first = state.history.past[0];
    expect(first?.nodes[0]?.name).toBe("节点-11");
  });
});
