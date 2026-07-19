import { describe, expect, it, vi } from "vitest";

import {
  alignSelectedNodes,
  createHeadlessState,
  distributeSelectedNodes,
  exportHeadlessDocument,
  matchSelectedSizes,
  setMaterials,
  setSelectedNodeIds,
} from "../../headless";
import * as packageRoot from "../../index";
import { MaterialCategory } from "../../types/schema";
import type { EditorDocument, MaterialItem, NodeInstance } from "../../types/schema";
import * as commandApi from "../index";
import {
  CommandManager,
  createAlignNodesCommand,
  createDistributeNodesCommand,
  createMatchNodeSizesCommand,
  createTransformNodesCommand,
} from "../index";
import { buildDocument, buildNode as buildFixtureNode } from "./command-manager.fixtures";

function buildNode(
  id: string,
  options: {
    type?: string;
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    zIndex?: number;
  } = {},
): NodeInstance {
  const node = buildFixtureNode(id);
  node.type = options.type ?? "rect";
  node.visual = {
    ...node.visual,
    x: options.x ?? 0,
    y: options.y ?? 0,
    width: options.width ?? 40,
    height: options.height ?? 20,
    zIndex: options.zIndex ?? 0,
  };
  if (node.type === "pipe_path") {
    node.geometryData = {
      kind: "pipe_path",
      points: [
        { x: 0, y: 0 },
        { x: node.visual.width, y: node.visual.height },
      ],
      cornerRadius: 0,
      dashed: false,
      arrowStart: false,
      arrowEnd: false,
    };
  }
  return node;
}

function buildMaterial(
  type: string,
  renderType: MaterialItem["defaultVisual"]["renderType"],
): MaterialItem {
  return {
    type,
    name: type,
    category: MaterialCategory.BASIC_SHAPE,
    thumbnail: "",
    defaultVisual: { width: 40, height: 20, renderType },
  };
}

function buildGeometryDocument(nodes?: NodeInstance[]): EditorDocument {
  return {
    ...buildDocument(),
    nodes: nodes ?? [
      buildNode("a", { x: 10, y: 20, width: 20, height: 10 }),
      buildNode("b", { x: 50, y: 50, width: 30, height: 20, zIndex: 1 }),
      buildNode("c", { x: 110, y: 90, width: 40, height: 30, zIndex: 2 }),
      buildNode("outside", { x: 300, y: 300, zIndex: 3 }),
    ],
  };
}

function node(manager: CommandManager, id: string): NodeInstance {
  const value = manager.getSnapshot().document.nodes.find((item) => item.id === id);
  if (!value) throw new Error(`Missing test node ${id}`);
  return value as NodeInstance;
}

describe("derived geometry commands", () => {
  it.each([
    ["left", { a: [10, 20], b: [10, 50] }],
    ["right", { a: [60, 20], b: [50, 50] }],
    ["top", { a: [10, 20], b: [50, 20] }],
    ["bottom", { a: [10, 60], b: [50, 50] }],
    ["hcenter", { a: [35, 20], b: [30, 50] }],
    ["vcenter", { a: [10, 40], b: [50, 35] }],
  ] as const)("aligns explicit targets with %s", (kind, expected) => {
    const manager = new CommandManager(buildGeometryDocument());
    const targets = ["b", "a", "a"];
    const command = createAlignNodesCommand({ targetIds: targets, kind });
    targets.splice(0, targets.length, "outside");

    expect(command).toEqual({ type: "node.geometry.align" });
    expect(manager.execute(command)).toEqual({ status: "changed" });
    expect([node(manager, "a").visual.x, node(manager, "a").visual.y]).toEqual(expected.a);
    expect([node(manager, "b").visual.x, node(manager, "b").visual.y]).toEqual(expected.b);
    expect(node(manager, "outside").visual).toMatchObject({ x: 300, y: 300 });
  });

  it.each([
    ["hspace", "x", [0, 90, 200]],
    ["vspace", "y", [0, 90, 200]],
  ] as const)(
    "distributes explicit targets with %s and stable document-order ties",
    (kind, axis, expected) => {
      const nodes = [
        buildNode("first", { x: 0, y: 0, width: 20, height: 20 }),
        buildNode("second", { x: 0, y: 0, width: 40, height: 40, zIndex: 1 }),
        buildNode("last", { x: 200, y: 200, width: 20, height: 20, zIndex: 2 }),
      ];
      const manager = new CommandManager(buildGeometryDocument(nodes));

      expect(
        manager.execute(
          createDistributeNodesCommand({ targetIds: ["last", "second", "first", "second"], kind }),
        ),
      ).toEqual({ status: "changed" });
      expect(manager.getSnapshot().document.nodes.map((item) => item.visual[axis])).toEqual(
        expected,
      );
    },
  );

  it.each([
    ["width", { width: 80, height: 40 }],
    ["height", { width: 120, height: 60 }],
    ["both", { width: 80, height: 60 }],
  ] as const)("matches size with %s and factory-frozen keep-ratio decisions", (kind, expected) => {
    const circle = buildNode("circle", { type: "circle", width: 20, height: 10 });
    const rect = buildNode("rect", { width: 80, height: 60, zIndex: 1 });
    const snapshot = [circle, rect];
    const materials = [buildMaterial("circle", "circle"), buildMaterial("rect", "rect")];
    const targets = ["rect", "circle", "circle"];
    const command = createMatchNodeSizesCommand({
      targetIds: targets,
      kind,
      nodes: snapshot,
      materials,
    });

    circle.type = "rect";
    materials[0]!.defaultVisual.renderType = "rect";
    targets.splice(0, targets.length, "rect");

    const manager = new CommandManager(
      buildGeometryDocument([buildNode("circle", { type: "circle", width: 30, height: 15 }), rect]),
    );
    expect(manager.execute(command)).toEqual({ status: "changed" });
    expect(node(manager, "circle").visual).toMatchObject(expected);
  });

  it("uses fallback/custom render types and protects pipe size fields", () => {
    const nodes = [
      buildNode("image", { type: "custom-image", width: 20, height: 10 }),
      buildNode("polygon", { type: "polygon", width: 30, height: 15, zIndex: 1 }),
      buildNode("pipe", { type: "pipe_path", width: 40, height: 20, zIndex: 2 }),
      buildNode("rect", { width: 100, height: 80, zIndex: 3 }),
    ];
    const materials = [buildMaterial("custom-image", "image")];
    const command = createMatchNodeSizesCommand({
      targetIds: nodes.map((item) => item.id),
      kind: "width",
      nodes,
      materials,
    });
    materials.length = 0;
    const manager = new CommandManager(buildGeometryDocument(nodes));

    expect(manager.execute(command)).toEqual({ status: "changed" });
    expect(node(manager, "image").visual).toMatchObject({ width: 100, height: 50 });
    expect(node(manager, "polygon").visual).toMatchObject({ width: 100, height: 50 });
    expect(node(manager, "pipe").visual).toMatchObject({ width: 40, height: 20 });
  });

  it("derives from the execute-time document and keeps stale/cardinality/equal intents exact no-ops", () => {
    const manager = new CommandManager(buildGeometryDocument());
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);
    const align = createAlignNodesCommand({ targetIds: ["a", "b"], kind: "left" });

    expect(
      manager.execute(
        createTransformNodesCommand([
          { id: "a", patch: { x: 200 } },
          { id: "b", patch: { x: 250 } },
        ]),
      ),
    ).toEqual({ status: "changed" });
    expect(manager.execute(align)).toEqual({ status: "changed" });
    expect(node(manager, "a").visual.x).toBe(200);
    expect(node(manager, "b").visual.x).toBe(200);
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(node(manager, "b").visual.x).toBe(250);
    expect(manager.redo()).toEqual({ status: "changed" });
    expect(node(manager, "b").visual.x).toBe(200);

    expect(manager.undo()).toEqual({ status: "changed" });
    const before = manager.getSnapshot();
    events.mockClear();
    for (const command of [
      createAlignNodesCommand({ targetIds: ["a", "missing"], kind: "left" }),
      createDistributeNodesCommand({ targetIds: ["a", "b", "missing"], kind: "hspace" }),
      createMatchNodeSizesCommand({
        targetIds: ["a", "missing"],
        kind: "both",
        nodes: buildGeometryDocument().nodes,
        materials: [],
      }),
    ]) {
      expect(manager.execute(command)).toEqual({ status: "no-op" });
      expect(manager.getSnapshot()).toBe(before);
    }
    expect(events).not.toHaveBeenCalled();
    expect(before).toMatchObject({ canRedo: true, documentRevision: 5 });
  });

  it("treats already aligned, equally distributed, and already matched batches as no-ops", () => {
    const aligned = [
      buildNode("a", { x: 10, y: 0, width: 20, height: 20 }),
      buildNode("b", { x: 10, y: 90, width: 40, height: 40, zIndex: 1 }),
      buildNode("c", { x: 10, y: 200, width: 20, height: 20, zIndex: 2 }),
    ];
    const manager = new CommandManager(buildGeometryDocument(aligned));
    const before = manager.getSnapshot();

    expect(
      manager.execute(createAlignNodesCommand({ targetIds: ["c", "a", "b"], kind: "left" })),
    ).toEqual({ status: "no-op" });
    expect(
      manager.execute(createDistributeNodesCommand({ targetIds: ["c", "a", "b"], kind: "vspace" })),
    ).toEqual({ status: "no-op" });
    expect(
      manager.execute(
        createMatchNodeSizesCommand({
          targetIds: ["a", "c"],
          kind: "both",
          nodes: aligned,
          materials: [],
        }),
      ),
    ).toEqual({ status: "no-op" });
    expect(manager.getSnapshot()).toBe(before);
  });

  it("keeps legacy wrappers in parity with commands and preserves legacy checkpoint policy", () => {
    const initial = buildGeometryDocument();
    const materials = [buildMaterial("rect", "rect")];
    const legacy = createHeadlessState({ initialDocument: initial });
    setMaterials(legacy, materials);
    setSelectedNodeIds(legacy, ["c", "a", "b", "a"]);
    const manager = new CommandManager(initial);

    alignSelectedNodes(legacy, { kind: "left" });
    manager.execute(createAlignNodesCommand({ targetIds: ["a", "b", "c"], kind: "left" }));
    distributeSelectedNodes(legacy, { kind: "vspace" });
    manager.execute(createDistributeNodesCommand({ targetIds: ["a", "b", "c"], kind: "vspace" }));
    matchSelectedSizes(legacy, { kind: "both" });
    manager.execute(
      createMatchNodeSizesCommand({
        targetIds: ["a", "b", "c"],
        kind: "both",
        nodes: manager.getSnapshot().document.nodes,
        materials,
      }),
    );

    expect(manager.getSnapshot().document).toEqual(exportHeadlessDocument(legacy));
    expect(legacy.history.past).toHaveLength(1);
    expect(legacy.history.lastMergeKey).toBe("nodesVisual");
  });

  it("publishes only the named geometry factories and kind/input types through commands", () => {
    for (const name of [
      "createAlignNodesCommand",
      "createDistributeNodesCommand",
      "createMatchNodeSizesCommand",
    ]) {
      expect(commandApi).toHaveProperty(name);
      expect(packageRoot).not.toHaveProperty(name);
    }
    for (const name of [
      "resolveNodesWithAlignment",
      "resolveNodesWithDistribution",
      "resolveNodesWithMatchedSizes",
      "projectKeepRatioDecisions",
    ]) {
      expect(commandApi).not.toHaveProperty(name);
    }
  });
});
