import { describe, expect, it } from "vitest";

import type { EditorDocument, NodeInstance, RuntimeHttpDataset } from "../../types/schema";
import { exportHeadlessDocument } from "../document";
import { HISTORY_MAX, redoHistory, undoHistory } from "../history";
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

function buildDataset(id: string): RuntimeHttpDataset {
  return {
    id,
    name: `Dataset ${id}`,
    enabled: true,
    request: {
      method: "GET",
      url: "https://example.com/runtime",
      query: [],
      headers: [],
      includeRequiredKeys: false,
      requiredKeysParamName: "keys",
      intervalMs: 5000,
      timeoutMs: 3000,
    },
    mapping: { mode: "v1" },
  };
}

function buildCheckpoint(name: string): EditorDocument {
  const state = createHeadlessState({
    initialState: {
      nodes: [buildNode({ id: "node-1", name })],
      runtimeDatasets: [buildDataset(`dataset-${name}`)],
    },
  });
  return exportHeadlessDocument(state);
}

function buildInvalidCheckpoint(name: string): EditorDocument {
  const checkpoint = buildCheckpoint(name);
  const node = checkpoint.nodes[0];
  if (!node) throw new Error("Expected checkpoint node");

  node.businessData.dataBindings = [
    {
      id: "   ",
      propertyId: "temperature",
      propertyName: "Temperature",
      relativeVisual: {
        x: 0,
        y: 0,
        fontSize: 12,
        fill: "#0f172a",
        fontFamily: "Arial",
        align: "left",
        visible: true,
      },
      format: {
        unit: "C",
        precision: 1,
      },
    },
  ];
  return checkpoint;
}

function snapshotReplayState(state: ReturnType<typeof createHeadlessState>) {
  return structuredClone({
    canvas: state.canvas,
    nodes: state.nodes,
    runtimeDatasets: state.runtimeDatasets,
    selectedNodeIds: state.selectedNodeIds,
    history: state.history,
  });
}

describe("legacy headless history undo/redo baseline (remove in parent U5)", () => {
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

  it("undo 回放非法 checkpoint 失败时保持文档、selection 与 history 原子不变", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [buildNode({ id: "node-1", name: "Current" })],
        runtimeDatasets: [buildDataset("dataset-current")],
        selectedNodeIds: ["node-1"],
      },
    });
    state.history.past = [buildCheckpoint("Older"), buildInvalidCheckpoint("Invalid")];
    state.history.future = [buildCheckpoint("Future")];
    state.history.lastMergeKey = "node:node-1:text";
    state.history.lastRecordedAt = 123456;
    const before = snapshotReplayState(state);

    expect(() => undoHistory(state)).toThrow("nodes[0].businessData.dataBindings[0].id");

    expect(snapshotReplayState(state)).toEqual(before);
  });

  it("redo 回放非法 checkpoint 失败时不 pop future 或淘汰已满的 past", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [buildNode({ id: "node-1", name: "Current" })],
        runtimeDatasets: [buildDataset("dataset-current")],
        selectedNodeIds: ["node-1"],
      },
    });
    state.history.past = Array.from({ length: HISTORY_MAX }, (_, index) =>
      buildCheckpoint(`Past-${index}`),
    );
    state.history.future = [buildCheckpoint("Future"), buildInvalidCheckpoint("Invalid")];
    state.history.lastMergeKey = "node:node-1:text";
    state.history.lastRecordedAt = 654321;
    const before = snapshotReplayState(state);

    expect(() => redoHistory(state)).toThrow("nodes[0].businessData.dataBindings[0].id");

    expect(snapshotReplayState(state)).toEqual(before);
  });
});
