import { describe, expect, it } from "vitest";

import type { ReadonlyEditorDocument } from "../../commands/types";
import { EditorTool } from "../../types/interaction";
import { EditorSchemaVersion, type NodeInstance } from "../../types/schema";
import { clearSelection, setActiveTool, setSelectedNodeIds } from "../selection";
import { createHeadlessSessionState, getHeadlessSessionSnapshot } from "../state";

function buildNode(id: string): NodeInstance {
  return {
    id,
    type: "rect",
    name: `node-${id}`,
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

function buildDocument(nodeIds: string[]): ReadonlyEditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
    canvas: {
      sizeMode: "fit",
      fixedSize: { width: 1920, height: 1080 },
      backgroundColor: "#ffffff",
      grid: {
        enabled: true,
        size: 24,
        color: "#e2e8f0",
        opacity: 1,
        strokeWidth: 1,
      },
    },
    nodes: nodeIds.map(buildNode),
    dataSources: { connections: {}, bindings: {} },
  };
}

describe("headless selection actions", () => {
  it("deduplicates requested IDs and filters against the latest document", () => {
    const state = createHeadlessSessionState();
    const document = buildDocument(["n-1", "n-2"]);

    expect(setSelectedNodeIds(state, document, ["n-1", "missing", "n-1", "n-2"])).toBe(true);
    expect(getHeadlessSessionSnapshot(state).selectedNodeIds).toEqual(["n-1", "n-2"]);

    const snapshot = getHeadlessSessionSnapshot(state);
    expect(setSelectedNodeIds(state, document, ["n-1", "n-2"])).toBe(false);
    expect(getHeadlessSessionSnapshot(state)).toBe(snapshot);
  });

  it("reconciles stale selection after the latest document removes nodes", () => {
    const state = createHeadlessSessionState({ selectedNodeIds: ["n-1", "n-2"] });

    expect(setSelectedNodeIds(state, buildDocument(["n-2"]), state.selectedNodeIds)).toBe(true);
    expect(getHeadlessSessionSnapshot(state).selectedNodeIds).toEqual(["n-2"]);
  });

  it("switching to DRAW_PIPE atomically clears selection in the next projection", () => {
    const state = createHeadlessSessionState({ selectedNodeIds: ["n-1", "n-2"] });
    const before = getHeadlessSessionSnapshot(state);

    expect(setActiveTool(state, EditorTool.DRAW_PIPE)).toBe(true);

    const after = getHeadlessSessionSnapshot(state);
    expect(after).not.toBe(before);
    expect(after.activeTool).toBe(EditorTool.DRAW_PIPE);
    expect(after.selectedNodeIds).toEqual([]);
    expect(setActiveTool(state, EditorTool.DRAW_PIPE)).toBe(false);
    expect(getHeadlessSessionSnapshot(state)).toBe(after);
    expect(setActiveTool(state, "invalid-tool" as typeof EditorTool.SELECT)).toBe(false);
    expect(getHeadlessSessionSnapshot(state)).toBe(after);
  });

  it("clearSelection only invalidates the projection when selection exists", () => {
    const state = createHeadlessSessionState();
    const before = getHeadlessSessionSnapshot(state);

    expect(clearSelection(state)).toBe(false);
    expect(getHeadlessSessionSnapshot(state)).toBe(before);

    expect(setSelectedNodeIds(state, buildDocument(["n-1"]), ["n-1"])).toBe(true);
    expect(clearSelection(state)).toBe(true);
    expect(getHeadlessSessionSnapshot(state).selectedNodeIds).toEqual([]);
  });
});
