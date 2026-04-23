import { describe, expect, it, vi } from "vitest";

import { EditorTool } from "../../types/interaction";
import type { NodeInstance } from "../../types/schema";
import {
  addPipeFromWorldPoints,
  patchNodeText,
  patchNodesVisual,
  patchPipeFromWorldPoints,
  setActiveTool,
  setSelectedNodeIds,
} from "../index";
import { createHeadlessState } from "../state";

function buildNode(id: string): NodeInstance {
  return {
    id,
    type: "text_single",
    name: "温度",
    visual: {
      x: 100,
      y: 100,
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

describe("headless stage bridge integration", () => {
  it("callbacks -> headless actions -> stage setters 完成单次桥接闭环", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [buildNode("node-1")],
      },
    });

    const stage = {
      setNodes: vi.fn(),
      setSelection: vi.fn(),
      setTool: vi.fn(),
    };

    const syncBackToStage = () => {
      stage.setNodes(state.nodes);
      stage.setSelection(state.selectedNodeIds);
      stage.setTool(state.activeTool);
    };

    const callbacks = {
      onSelectionChange: (ids: string[]) => setSelectedNodeIds(state, ids),
      onNodesVisualPatch: (
        patches: Array<{ id: string; patch: Partial<NodeInstance["visual"]> }>,
      ) => patchNodesVisual(state, patches),
      onNodeTextPatch: (payload: { id: string; text: string }) => patchNodeText(state, payload),
      onPipeDrawCommit: (payload: { pointsWorld: Array<{ x: number; y: number }> }) => {
        const id = addPipeFromWorldPoints(state, {
          points: payload.pointsWorld,
          fallbackName: "管道",
        });
        if (!id) return;
        setSelectedNodeIds(state, [id]);
      },
      onPipeEditCommit: (payload: { id: string; pointsWorld: Array<{ x: number; y: number }> }) =>
        patchPipeFromWorldPoints(state, payload),
      onToolRequest: (nextTool: (typeof EditorTool)[keyof typeof EditorTool]) =>
        setActiveTool(state, nextTool),
    };

    callbacks.onSelectionChange(["node-1"]);
    callbacks.onNodesVisualPatch([{ id: "node-1", patch: { x: 140, y: 160 } }]);
    callbacks.onNodeTextPatch({ id: "node-1", text: "温度(回写)" });

    callbacks.onPipeDrawCommit({
      pointsWorld: [
        { x: 120, y: 180 },
        { x: 300, y: 180 },
      ],
    });
    const createdPipe = state.selectedNodeIds[0];
    if (!createdPipe) throw new Error("missing created pipe");

    callbacks.onPipeEditCommit({
      id: createdPipe,
      pointsWorld: [
        { x: 120, y: 180 },
        { x: 240, y: 180 },
        { x: 300, y: 220 },
      ],
    });

    callbacks.onToolRequest(EditorTool.SELECT);
    syncBackToStage();

    expect(state.nodes.find((item) => item.id === "node-1")?.name).toBe("温度(回写)");
    expect(state.nodes.find((item) => item.id === "node-1")?.visual.x).toBe(140);
    expect(state.nodes.find((item) => item.id === createdPipe)?.type).toBe("pipe_path");
    expect(state.history.past.length).toBeGreaterThanOrEqual(4);

    expect(stage.setNodes).toHaveBeenCalledTimes(1);
    expect(stage.setSelection).toHaveBeenCalledWith(state.selectedNodeIds);
    expect(stage.setTool).toHaveBeenCalledWith(EditorTool.SELECT);
  });
});
