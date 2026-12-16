import { describe, expect, it } from "vitest";

import type { ReadonlyEditorDocument } from "../../commands/types";
import { EditorTool } from "../../types/interaction";
import { EditorSchemaVersion, type MaterialItem, type NodeInstance } from "../../types/schema";
import { copySelectedNodes, incrementClipboardPasteCount } from "../clipboard";
import { setMaterials } from "../materials";
import { setSelectedNodeIds } from "../selection";
import { setSnappingEnabled, setSnappingThresholdPx } from "../snapping";
import { createHeadlessSessionState, getHeadlessSessionSnapshot } from "../state";

function buildNode(id: string, zIndex: number): NodeInstance {
  return {
    id,
    type: "rect",
    name: `node-${id}`,
    visual: {
      x: zIndex * 10,
      y: zIndex * 20,
      width: 120,
      height: 80,
      rotation: 0,
      zIndex,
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

function buildDocument(nodes: NodeInstance[]): ReadonlyEditorDocument {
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
    nodes,
    dataSources: { connections: {}, bindings: {} },
  };
}

function buildMaterial(name: string): MaterialItem {
  return {
    type: "rect",
    name,
    category: "basic_shape",
    thumbnail: "rect.png",
    defaultVisual: {
      width: 120,
      height: 80,
      renderType: "rect",
    },
    connectionPorts: [
      {
        id: "outlet",
        name: "Outlet",
        role: "outlet",
        category: "process-pipe",
        position: { x: 1, y: 0.5 },
        outward: { x: 1, y: 0 },
      },
    ],
  };
}

function attemptMutation(mutation: () => void): void {
  try {
    mutation();
  } catch {
    // Strict-mode engines may throw for writes into frozen projections.
  }
}

describe("headless session state", () => {
  it("creates serializable transient defaults without document or history state", () => {
    const state = createHeadlessSessionState();
    const snapshot = getHeadlessSessionSnapshot(state);

    expect(snapshot).toEqual({
      materials: [],
      selectedNodeIds: [],
      activeTool: EditorTool.SELECT,
      snapping: { enabled: false, thresholdPx: 6 },
      clipboard: { nodes: [], topologicalConnections: [], pasteCount: 0 },
    });
    expect(snapshot).not.toHaveProperty("nodes");
    expect(snapshot).not.toHaveProperty("canvas");
    expect(snapshot).not.toHaveProperty("history");
    expect(JSON.parse(JSON.stringify(snapshot))).toEqual(snapshot);
  });

  it("normalizes invalid initial tool/snapping values and deduplicates selected IDs", () => {
    const invalidMaterial = buildMaterial("invalid-size");
    invalidMaterial.defaultVisual.width = Number.NaN;
    invalidMaterial.defaultVisual.height = Number.POSITIVE_INFINITY;
    const state = createHeadlessSessionState({
      materials: [invalidMaterial],
      selectedNodeIds: ["node-a", "node-a", "", "node-b"],
      activeTool: "invalid-tool" as typeof EditorTool.SELECT,
      snapping: {
        enabled: "yes" as unknown as boolean,
        thresholdPx: Number.POSITIVE_INFINITY,
      },
    });

    expect(getHeadlessSessionSnapshot(state)).toMatchObject({
      selectedNodeIds: ["node-a", "node-b"],
      activeTool: EditorTool.SELECT,
      snapping: { enabled: false, thresholdPx: 6 },
      clipboard: { nodes: [], topologicalConnections: [], pasteCount: 0 },
    });
    expect(getHeadlessSessionSnapshot(state).materials[0]?.defaultVisual).toMatchObject({
      width: 8,
      height: 8,
    });
  });

  it("deep-freezes isolated projections and preserves their identity across no-ops", () => {
    const source = buildMaterial("source");
    const state = createHeadlessSessionState({ materials: [source] });
    const first = getHeadlessSessionSnapshot(state);

    source.name = "mutated";
    source.defaultVisual.width = 999;
    source.connectionPorts![0]!.position.x = 0;
    expect(first.materials[0]).toMatchObject({
      name: "source",
      defaultVisual: { width: 120 },
      connectionPorts: [{ id: "outlet", position: { x: 1, y: 0.5 } }],
    });
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.materials)).toBe(true);
    expect(Object.isFrozen(first.materials[0]?.defaultVisual)).toBe(true);
    expect(Object.isFrozen(first.materials[0]?.connectionPorts?.[0]?.position)).toBe(true);

    expect(setMaterials(state, [buildMaterial("source")])).toBe(false);
    expect(setSnappingEnabled(state, false)).toBe(false);
    expect(setSnappingThresholdPx(state, Number.NaN)).toBe(false);
    expect(getHeadlessSessionSnapshot(state)).toBe(first);

    expect(setSnappingEnabled(state, true)).toBe(true);
    const second = getHeadlessSessionSnapshot(state);
    expect(second).not.toBe(first);
    expect(second.snapping).toEqual({ enabled: true, thresholdPx: 6 });

    attemptMutation(() => {
      (second.snapping as { enabled: boolean }).enabled = false;
    });
    expect(second.snapping.enabled).toBe(true);
  });

  it("copies selected nodes by z-index and document order into a detached clipboard", () => {
    const sourceA = buildNode("node-a", 2);
    const sourceB = buildNode("node-b", 2);
    const sourceC = buildNode("node-c", 1);
    sourceC.businessData.dataBindings.push({
      id: "binding-source",
      propertyId: "temperature",
      propertyName: "Temperature",
      relativeVisual: {
        x: 0,
        y: -20,
        fontSize: 13,
        fill: "#0f172a",
        fontFamily: "Arial",
        align: "left",
        visible: true,
      },
      format: { unit: "C", precision: 1 },
    });
    sourceC.runtimeStyle = {
      visualRules: [
        {
          id: "rule-source",
          propertyId: "alarm",
          target: "visible",
          mode: "boolean",
          cases: [{ when: true, value: false }],
        },
      ],
    };
    const document = buildDocument([sourceA, sourceB, sourceC]);
    const state = createHeadlessSessionState();

    expect(setSelectedNodeIds(state, document, ["node-b", "node-c", "node-a"])).toBe(true);
    expect(copySelectedNodes(state, document)).toEqual({ status: "copied", changed: true });

    const copied = getHeadlessSessionSnapshot(state);
    expect(copied.clipboard.nodes.map((node) => node.id)).toEqual(["node-c", "node-a", "node-b"]);
    expect(copied.clipboard.pasteCount).toBe(0);
    expect(Object.isFrozen(copied.clipboard.nodes[0]?.visual)).toBe(true);

    expect(copySelectedNodes(state, document)).toEqual({ status: "copied", changed: false });
    expect(getHeadlessSessionSnapshot(state)).toBe(copied);

    expect(incrementClipboardPasteCount(state)).toBe(true);
    expect(getHeadlessSessionSnapshot(state).clipboard.pasteCount).toBe(1);
    expect(copySelectedNodes(state, document)).toEqual({ status: "copied", changed: true });
    expect(getHeadlessSessionSnapshot(state).clipboard.pasteCount).toBe(0);

    sourceC.name = "mutated-source";
    sourceC.businessData.dataBindings[0]!.format.unit = "mutated-unit";
    sourceC.runtimeStyle.visualRules![0]!.cases[0]!.value = true;
    expect(copied.clipboard.nodes[0]?.name).toBe("node-node-c");
    expect(copied.clipboard.nodes[0]?.businessData.dataBindings[0]?.format.unit).toBe("C");
    expect(copied.clipboard.nodes[0]?.runtimeStyle?.visualRules?.[0]?.cases).toEqual([
      { when: true, value: false },
    ]);
    expect(copySelectedNodes(state, document)).toEqual({ status: "copied", changed: true });
    expect(getHeadlessSessionSnapshot(state).clipboard.nodes[0]?.name).toBe("mutated-source");
  });

  it("treats empty or stale selection copy as a no-op and keeps the clipboard empty", () => {
    const document = buildDocument([buildNode("node-a", 0)]);
    const state = createHeadlessSessionState({ selectedNodeIds: ["missing"] });
    const before = getHeadlessSessionSnapshot(state);

    expect(copySelectedNodes(state, document)).toEqual({ status: "no-op", changed: false });
    expect(incrementClipboardPasteCount(state)).toBe(false);
    expect(getHeadlessSessionSnapshot(state)).toBe(before);
    expect(before.clipboard).toEqual({ nodes: [], topologicalConnections: [], pasteCount: 0 });
  });
});
