import { describe, expect, it } from "vitest";

import type { MaterialItem, NodeInstance } from "../../types/schema";
import { MaterialCategory } from "../../types/schema";
import {
  applyLayerPatches,
  applyLayerStepMove,
  alignSelectedNodes,
  bringSelectedToFront,
  createHeadlessState,
  distributeSelectedNodes,
  exportHeadlessDocument,
  matchSelectedSizes,
  setMaterials,
  setSelectedNodeIds,
} from "../index";

function buildMaterial(
  params: Pick<MaterialItem, "type" | "name"> & Partial<MaterialItem>,
): MaterialItem {
  return {
    type: params.type,
    name: params.name,
    category: params.category ?? MaterialCategory.BASIC_SHAPE,
    thumbnail: params.thumbnail ?? "",
    defaultVisual: {
      width: params.defaultVisual?.width ?? 160,
      height: params.defaultVisual?.height ?? 96,
      renderType: params.defaultVisual?.renderType ?? "rect",
      src: params.defaultVisual?.src,
    },
  };
}

function buildNode(params: {
  id: string;
  type: string;
  name: string;
  zIndex: number;
  visual?: Partial<NodeInstance["visual"]>;
  businessData?: NodeInstance["businessData"];
}): NodeInstance {
  return {
    id: params.id,
    type: params.type,
    name: params.name,
    visual: {
      x: params.visual?.x ?? 0,
      y: params.visual?.y ?? 0,
      width: params.visual?.width ?? 40,
      height: params.visual?.height ?? 20,
      rotation: params.visual?.rotation ?? 0,
      zIndex: params.zIndex,
      scaleX: params.visual?.scaleX ?? 1,
      scaleY: params.visual?.scaleY ?? 1,
      opacity: params.visual?.opacity ?? 1,
      visible: params.visual?.visible ?? true,
      fill: params.visual?.fill ?? "#0f172a",
      stroke: params.visual?.stroke ?? "#000000",
      strokeWidth: params.visual?.strokeWidth ?? 0,
    },
    businessData: params.businessData ?? { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

describe("headless geometry + layer actions", () => {
  it("alignSelectedNodes left patches only selected valid nodes (history mergeKey=nodesVisual)", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [
          buildNode({ id: "a", type: "rect", name: "A", zIndex: 0, visual: { x: 50, y: 10 } }),
          buildNode({ id: "b", type: "rect", name: "B", zIndex: 1, visual: { x: 10, y: 30 } }),
          buildNode({ id: "c", type: "rect", name: "C", zIndex: 2, visual: { x: 90, y: 50 } }),
        ],
      },
    });

    setSelectedNodeIds(state, ["a", "b"]);
    expect(alignSelectedNodes(state, { kind: "left" })).toBeUndefined();

    expect(state.nodes.find((n) => n.id === "a")!.visual.x).toBe(10);
    expect(state.nodes.find((n) => n.id === "b")!.visual.x).toBe(10);
    expect(state.nodes.find((n) => n.id === "c")!.visual.x).toBe(90);
    expect(state.history.past.length).toBe(1);
    expect(state.history.lastMergeKey).toBe("nodesVisual");

    state.history.future = [exportHeadlessDocument(state)];
    expect(alignSelectedNodes(state, { kind: "left" })).toBeUndefined();
    expect(state.history.past.length).toBe(1);
    expect(state.history.future.length).toBe(1);
  });

  it("distributeSelectedNodes hspace uses bbox span and keeps first/last fixed", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [
          buildNode({ id: "a", type: "rect", name: "A", zIndex: 0, visual: { x: 0, width: 20 } }),
          buildNode({ id: "b", type: "rect", name: "B", zIndex: 1, visual: { x: 80, width: 20 } }),
          buildNode({ id: "c", type: "rect", name: "C", zIndex: 2, visual: { x: 200, width: 20 } }),
        ],
        selectedNodeIds: ["a", "b", "c"],
      },
    });

    distributeSelectedNodes(state, { kind: "hspace" });
    expect(state.nodes.find((n) => n.id === "a")!.visual.x).toBe(0);
    expect(state.nodes.find((n) => n.id === "b")!.visual.x).toBe(100);
    expect(state.nodes.find((n) => n.id === "c")!.visual.x).toBe(200);
    expect(state.history.past.length).toBe(1);
  });

  it("matchSelectedSizes width preserves ratio for keepRatio render types", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [
          buildNode({
            id: "rect",
            type: "rect",
            name: "Rect",
            zIndex: 0,
            visual: { width: 50, height: 10 },
          }),
          buildNode({
            id: "circle",
            type: "circle",
            name: "Circle",
            zIndex: 1,
            visual: { width: 20, height: 40 },
          }),
        ],
        selectedNodeIds: ["rect", "circle"],
      },
    });
    setMaterials(state, [
      buildMaterial({
        type: "rect",
        name: "矩形",
        defaultVisual: { width: 160, height: 96, renderType: "rect" },
      }),
      buildMaterial({
        type: "circle",
        name: "圆形",
        defaultVisual: { width: 120, height: 120, renderType: "circle" },
      }),
    ]);

    matchSelectedSizes(state, { kind: "width" });
    const circle = state.nodes.find((n) => n.id === "circle")!;
    expect(circle.visual.width).toBe(50);
    expect(circle.visual.height).toBe(100);
    expect(state.history.past.length).toBe(1);
  });

  it("layer reorder: bringSelectedToFront normalizes zIndex and checkpoints history (mergeKey=null)", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [
          buildNode({ id: "a", type: "rect", name: "A", zIndex: 0 }),
          buildNode({ id: "b", type: "rect", name: "B", zIndex: 2 }),
          buildNode({ id: "c", type: "rect", name: "C", zIndex: 1 }),
        ],
      },
    });

    // include duplicates/missing to ensure selection normalization does not crash layer actions
    setSelectedNodeIds(state, ["a", "missing", "a", "b"]);
    state.history.future = [exportHeadlessDocument(state)];

    bringSelectedToFront(state);
    const zById = new Map(state.nodes.map((n) => [n.id, n.visual.zIndex]));
    expect(zById.get("c")).toBe(0);
    expect(zById.get("a")).toBe(1);
    expect(zById.get("b")).toBe(2);
    expect(state.history.past.length).toBe(1);
    expect(state.history.future.length).toBe(0);
    expect(state.history.lastMergeKey).toBeNull();

    // no-op does not clear redo
    state.history.future = [exportHeadlessDocument(state)];
    bringSelectedToFront(state);
    expect(state.history.past.length).toBe(1);
    expect(state.history.future.length).toBe(1);
  });

  it("layer wrappers preserve non-finite fallback, finite patch filtering, and checkpoint no-ops", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [
          buildNode({ id: "a", type: "rect", name: "A", zIndex: 0 }),
          buildNode({ id: "b", type: "rect", name: "B", zIndex: 0 }),
          buildNode({ id: "c", type: "rect", name: "C", zIndex: 0 }),
        ],
      },
    });
    state.nodes[0]!.visual.zIndex = Number.NaN;

    applyLayerPatches(state, [
      { id: "a", zIndex: Number.POSITIVE_INFINITY },
      { id: "missing", zIndex: 4 },
    ]);
    expect(state.history.past).toHaveLength(0);
    expect(Number.isNaN(state.nodes[0]?.visual.zIndex)).toBe(true);

    setSelectedNodeIds(state, ["c"]);
    applyLayerStepMove(state, "backward");
    expect(state.nodes.map((node) => node.visual.zIndex)).toEqual([0, 2, 1]);
    expect(state.history.past).toHaveLength(1);
    expect(state.history.lastMergeKey).toBeNull();

    state.history.future = [exportHeadlessDocument(state)];
    applyLayerStepMove(state, "forward");
    expect(state.nodes.map((node) => node.visual.zIndex)).toEqual([0, 1, 2]);
    expect(state.history.past).toHaveLength(2);
    expect(state.history.future).toHaveLength(0);
  });
});
