import { afterEach, describe, expect, it, vi } from "vitest";

import type { NodeInstance } from "../../types/schema";
import { copySelectedNodes, pasteClipboard, PASTE_OFFSET_STEP } from "../clipboard";
import { redoHistory, undoHistory } from "../history";
import { setSelectedNodeIds } from "../selection";
import { createHeadlessState } from "../state";

function buildNode(params: {
  id: string;
  zIndex: number;
  x: number;
  y: number;
  bindingIds: string[];
}): NodeInstance {
  return {
    id: params.id,
    type: "rect",
    name: params.id,
    visual: {
      x: params.x,
      y: params.y,
      width: 120,
      height: 80,
      rotation: 0,
      zIndex: params.zIndex,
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
      dataBindings: params.bindingIds.map((bindingId, index) => ({
        id: bindingId,
        propertyId: `p-${index}`,
        propertyName: `point-${index}`,
        relativeVisual: {
          x: index * 10,
          y: index * 8,
          fontSize: 13,
          fill: "#0f172a",
          fontFamily: "Arial",
          align: "left",
          visible: true,
        },
        format: {
          unit: "",
          precision: 2,
        },
      })),
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("headless clipboard copy/paste", () => {
  it("copy/paste 对齐排序、偏移、zIndex 与 id 重建语义", () => {
    const n1 = buildNode({ id: "n-1", zIndex: 2, x: 10, y: 20, bindingIds: ["b-1", "b-2"] });
    const n2 = buildNode({ id: "n-2", zIndex: 2, x: 40, y: 50, bindingIds: ["b-3"] });
    const n3 = buildNode({ id: "n-3", zIndex: 5, x: 80, y: 90, bindingIds: [] });

    const state = createHeadlessState({
      initialState: {
        nodes: [n1, n2, n3],
      },
    });

    setSelectedNodeIds(state, ["n-2", "n-1"]);
    copySelectedNodes(state);

    expect(state.clipboard.nodes.map((node) => node.id)).toEqual(["n-1", "n-2"]);
    expect(state.clipboard.pasteCount).toBe(0);

    const firstPastedIds = pasteClipboard(state);
    expect(firstPastedIds).toHaveLength(2);
    expect(state.selectedNodeIds).toEqual(firstPastedIds);
    expect(state.clipboard.pasteCount).toBe(1);
    expect(state.history.past).toHaveLength(1);

    const firstPastedNodes = state.nodes.filter((node) => firstPastedIds.includes(node.id));
    expect(firstPastedNodes).toHaveLength(2);
    expect(firstPastedNodes[0]?.visual.x).toBe(n1.visual.x + PASTE_OFFSET_STEP);
    expect(firstPastedNodes[0]?.visual.y).toBe(n1.visual.y + PASTE_OFFSET_STEP);
    expect(firstPastedNodes[1]?.visual.x).toBe(n2.visual.x + PASTE_OFFSET_STEP);
    expect(firstPastedNodes[1]?.visual.y).toBe(n2.visual.y + PASTE_OFFSET_STEP);
    expect(firstPastedNodes[0]?.visual.zIndex).toBe(6);
    expect(firstPastedNodes[1]?.visual.zIndex).toBe(7);

    const sourceNodeIds = new Set(["n-1", "n-2", "n-3"]);
    const sourceBindingIds = new Set(["b-1", "b-2", "b-3"]);
    const pastedBindingIds = firstPastedNodes.flatMap((node) =>
      node.businessData.dataBindings.map((binding) => binding.id),
    );

    for (const id of firstPastedIds) {
      expect(sourceNodeIds.has(id)).toBe(false);
    }
    for (const bindingId of pastedBindingIds) {
      expect(sourceBindingIds.has(bindingId)).toBe(false);
    }
    expect(new Set(pastedBindingIds).size).toBe(pastedBindingIds.length);

    const secondPastedIds = pasteClipboard(state);
    const secondPastedNodes = state.nodes.filter((node) => secondPastedIds.includes(node.id));

    expect(secondPastedNodes[0]?.visual.x).toBe(n1.visual.x + PASTE_OFFSET_STEP * 2);
    expect(secondPastedNodes[0]?.visual.y).toBe(n1.visual.y + PASTE_OFFSET_STEP * 2);
    expect(secondPastedNodes[1]?.visual.x).toBe(n2.visual.x + PASTE_OFFSET_STEP * 2);
    expect(secondPastedNodes[1]?.visual.y).toBe(n2.visual.y + PASTE_OFFSET_STEP * 2);
    expect(secondPastedNodes[0]?.visual.zIndex).toBe(8);
    expect(secondPastedNodes[1]?.visual.zIndex).toBe(9);
  });

  it("paste 结果可被 undo/redo 回滚与重放", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [buildNode({ id: "n-1", zIndex: 0, x: 0, y: 0, bindingIds: [] })],
      },
    });

    setSelectedNodeIds(state, ["n-1"]);
    copySelectedNodes(state);
    const pastedIds = pasteClipboard(state);
    expect(pastedIds).toHaveLength(1);
    expect(state.nodes).toHaveLength(2);

    undoHistory(state);
    expect(state.nodes).toHaveLength(1);

    redoHistory(state);
    expect(state.nodes).toHaveLength(2);
  });

  it("copy 保持 session-only deep clone，paste 刷新 visual-rule identity", () => {
    const source = buildNode({ id: "n-1", zIndex: 0, x: 0, y: 0, bindingIds: ["b-1"] });
    source.runtimeStyle = {
      visualRules: [
        {
          id: "rule-source",
          propertyId: "status",
          target: "visible",
          mode: "boolean",
          cases: [{ when: true, value: false }],
        },
      ],
    };
    const state = createHeadlessState({ initialState: { nodes: [source] } });
    setSelectedNodeIds(state, ["n-1"]);

    copySelectedNodes(state);
    expect(state.history.past).toHaveLength(0);
    source.businessData.dataBindings[0]!.format.unit = "mutated";
    source.runtimeStyle.visualRules![0]!.cases[0]!.value = true;
    expect(state.clipboard.nodes[0]?.businessData.dataBindings[0]?.format.unit).toBe("");
    expect(state.clipboard.nodes[0]?.runtimeStyle?.visualRules?.[0]).toMatchObject({
      id: "rule-source",
      cases: [{ when: true, value: false }],
    });

    type UUID = ReturnType<typeof crypto.randomUUID>;
    const identities = ["node-copy", "binding-copy", "rule-copy"];
    vi.spyOn(crypto, "randomUUID").mockImplementation(() => identities.shift() as UUID);
    const pastedIds = pasteClipboard(state);
    const pasted = state.nodes.find((node) => node.id === pastedIds[0]);

    expect(pastedIds).toEqual(["node-copy"]);
    expect(pasted?.businessData.dataBindings[0]?.id).toBe("binding-copy");
    expect(pasted?.runtimeStyle?.visualRules?.[0]).toEqual({
      id: "rule-copy",
      propertyId: "status",
      target: "visible",
      mode: "boolean",
      cases: [{ when: true, value: false }],
    });
    expect(state.selectedNodeIds).toEqual(["node-copy"]);
    expect(state.clipboard.pasteCount).toBe(1);
    expect(state.history.past).toHaveLength(1);
  });

  it("无选中 copy 与空 clipboard paste 都是无副作用", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [buildNode({ id: "n-1", zIndex: 0, x: 0, y: 0, bindingIds: [] })],
      },
    });

    copySelectedNodes(state);
    expect(state.clipboard.nodes).toHaveLength(0);
    expect(state.clipboard.pasteCount).toBe(0);

    const pasted = pasteClipboard(state);
    expect(pasted).toEqual([]);
    expect(state.nodes).toHaveLength(1);
    expect(state.history.past).toHaveLength(0);
  });
});
