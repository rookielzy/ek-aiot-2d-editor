import { describe, expect, it, vi } from "vitest";

import {
  createHeadlessState,
  exportHeadlessDocument,
  nudgeSelectedNodes,
  patchNodesVisual,
  setSelectedNodeIds,
  setSelectedNodesVisible,
} from "../../headless";
import * as packageRoot from "../../index";
import type { EditorDocument, NodeInstance } from "../../types/schema";
import * as commandApi from "../index";
import {
  CommandManager,
  createMoveNodesCommand,
  createNudgeNodesCommand,
  createPatchNodesAppearanceCommand,
  createSetNodesVisibleCommand,
  createTransformNodesCommand,
} from "../index";
import { buildDocument } from "./command-manager.fixtures";

function buildNode(id: string, type = "rect", zIndex = 0): NodeInstance {
  const node: NodeInstance = {
    id,
    type,
    name: `Node ${id}`,
    visual: {
      x: 10,
      y: 20,
      width: 100,
      height: 80,
      rotation: 0,
      zIndex,
      scaleX: 2,
      scaleY: 3,
      opacity: 1,
      visible: true,
      fill: "#0ea5e9",
      stroke: "#000000",
      strokeWidth: 0,
    },
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
  if (type === "pipe_path") {
    node.geometryData = {
      kind: "pipe_path",
      points: [
        { x: 0, y: 10 },
        { x: 100, y: 10 },
      ],
      cornerRadius: 0,
      dashed: false,
      arrowStart: false,
      arrowEnd: false,
    };
  }
  return node;
}

function buildVisualDocument(): EditorDocument {
  return {
    ...buildDocument(),
    nodes: [buildNode("node-a"), buildNode("node-b", "rect", 1), buildNode("pipe", "pipe_path", 2)],
  };
}

function visual(manager: CommandManager, nodeId: string): NodeInstance["visual"] {
  const node = manager.getSnapshot().document.nodes.find((item) => item.id === nodeId);
  if (!node) throw new Error(`Missing test node ${nodeId}`);
  return node.visual as NodeInstance["visual"];
}

describe("final visual commands", () => {
  it("moves a frozen duplicate-patch batch atomically and exposes its command event", () => {
    const manager = new CommandManager(buildVisualDocument());
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);
    const patches = [
      { id: "node-b", patch: { x: 30, y: 40 } },
      { id: "node-a", patch: { x: 20 } },
      { id: "node-a", patch: { x: 25, y: 35 } },
    ];
    const command = createMoveNodesCommand(patches);
    patches[2]!.patch.x = 999;
    patches.push({ id: "pipe", patch: { x: 999, y: 999 } });

    expect(command).toEqual({ type: "node.visual.move" });
    expect(manager.execute(command)).toEqual({ status: "changed" });
    expect(visual(manager, "node-a")).toMatchObject({ x: 25, y: 35 });
    expect(visual(manager, "node-b")).toMatchObject({ x: 30, y: 40 });
    expect(visual(manager, "pipe")).toMatchObject({ x: 10, y: 20 });
    expect(manager.getSnapshot()).toMatchObject({ documentRevision: 1, canUndo: true });
    expect(events).toHaveBeenCalledTimes(1);
    expect(events).toHaveBeenLastCalledWith(
      expect.objectContaining({
        commandType: "node.visual.move",
        operation: "execute",
        revision: 1,
      }),
    );

    expect(manager.undo()).toEqual({ status: "changed" });
    expect(visual(manager, "node-a")).toMatchObject({ x: 10, y: 20 });
    expect(manager.redo()).toEqual({ status: "changed" });
    expect(visual(manager, "node-a")).toMatchObject({ x: 25, y: 35 });
  });

  it("isolates transform and appearance fields while preserving clamps and pipe guards", () => {
    const manager = new CommandManager(buildVisualDocument());

    expect(
      manager.execute(
        createTransformNodesCommand([
          {
            id: "node-a",
            patch: { x: 15, y: 25, width: 1, height: 2, rotation: 45, scaleX: 9, scaleY: 8 },
          },
          {
            id: "pipe",
            patch: { x: 50, y: 60, width: 999, height: 999, rotation: 90, scaleX: 4, scaleY: 5 },
          },
        ]),
      ),
    ).toEqual({ status: "changed" });
    expect(visual(manager, "node-a")).toMatchObject({
      x: 15,
      y: 25,
      width: 8,
      height: 8,
      rotation: 45,
      scaleX: 1,
      scaleY: 1,
    });
    expect(visual(manager, "pipe")).toMatchObject({
      x: 50,
      y: 60,
      width: 100,
      height: 80,
      rotation: 0,
      scaleX: 2,
      scaleY: 3,
    });

    const unsafeAppearance = [
      {
        id: "node-a",
        patch: {
          opacity: -2,
          fill: "",
          stroke: "#ffffff",
          strokeWidth: 99,
          visible: false,
          x: 500,
          zIndex: 99,
        },
      },
    ] as unknown as Parameters<typeof createPatchNodesAppearanceCommand>[0];
    expect(manager.execute(createPatchNodesAppearanceCommand(unsafeAppearance))).toEqual({
      status: "changed",
    });
    expect(visual(manager, "node-a")).toMatchObject({
      x: 15,
      zIndex: 0,
      opacity: 0,
      visible: true,
      fill: "#0ea5e9",
      stroke: "#ffffff",
      strokeWidth: 16,
    });

    type AppearancePatch = Parameters<typeof createPatchNodesAppearanceCommand>[0][number]["patch"];
    // @ts-expect-error appearance intent must not expose visibility
    const appearanceCannotSetVisible: AppearancePatch = { visible: false };
    expect(appearanceCannotSetVisible).toEqual({ visible: false });
  });

  it("keeps inert final visual intents as exact no-ops without clearing redo", () => {
    const manager = new CommandManager(buildVisualDocument());
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);
    expect(manager.execute(createMoveNodesCommand([{ id: "node-a", patch: { x: 30 } }]))).toEqual({
      status: "changed",
    });
    expect(manager.undo()).toEqual({ status: "changed" });
    const before = manager.getSnapshot();
    events.mockClear();

    for (const command of [
      createMoveNodesCommand([]),
      createMoveNodesCommand([{ id: "missing", patch: { x: 99 } }]),
      createTransformNodesCommand([{ id: "node-a", patch: { width: Number.NaN } }]),
      createPatchNodesAppearanceCommand([{ id: "node-a", patch: { opacity: 1 } }]),
      createSetNodesVisibleCommand(["node-a"], false),
      createSetNodesVisibleCommand(["missing-a", "missing-b"], false),
      createNudgeNodesCommand(["node-a"], { dx: 0, dy: 0 }),
      createNudgeNodesCommand(["node-a"], { dx: Number.NaN, dy: 1 }),
    ]) {
      expect(manager.execute(command)).toEqual({ status: "no-op" });
      expect(manager.getSnapshot()).toBe(before);
    }
    expect(events).not.toHaveBeenCalled();
    expect(manager.getSnapshot()).toMatchObject({ canRedo: true, documentRevision: 2 });
  });

  it("freezes explicit visibility targets and preserves the legacy two-target threshold", () => {
    const manager = new CommandManager(buildVisualDocument());
    const targets = ["node-b", "node-a", "node-a"];
    const command = createSetNodesVisibleCommand(targets, false);
    targets.splice(0, targets.length, "pipe");

    expect(command).toEqual({ type: "node.visual.set-visible" });
    expect(manager.execute(command)).toEqual({ status: "changed" });
    expect(visual(manager, "node-a").visible).toBe(false);
    expect(visual(manager, "node-b").visible).toBe(false);
    expect(visual(manager, "pipe").visible).toBe(true);
    expect(manager.execute(createSetNodesVisibleCommand(["node-a", "node-b"], false))).toEqual({
      status: "no-op",
    });
    expect(() => createSetNodesVisibleCommand(["node-a", "  "], true)).toThrow(TypeError);
  });

  it("keeps stale visibility targets below the current two-node threshold as an exact no-op", () => {
    const manager = new CommandManager(buildVisualDocument());
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);
    expect(manager.execute(createMoveNodesCommand([{ id: "node-a", patch: { x: 30 } }]))).toEqual({
      status: "changed",
    });
    expect(manager.undo()).toEqual({ status: "changed" });
    const before = manager.getSnapshot();
    events.mockClear();

    expect(
      manager.execute(createSetNodesVisibleCommand(["node-a", "missing-node"], false)),
    ).toEqual({ status: "no-op" });
    expect(manager.getSnapshot()).toBe(before);
    expect(manager.getSnapshot()).toMatchObject({ canRedo: true, documentRevision: 2 });
    expect(events).not.toHaveBeenCalled();
  });

  it("merges only canonical same-target nudges and uses collision-safe target keys", () => {
    let now = 100;
    const manager = new CommandManager(buildVisualDocument(), { now: () => now });
    const first = createNudgeNodesCommand(["node-b", "node-a", "node-a"], { dx: 1, dy: 2 });
    const reordered = createNudgeNodesCommand(["node-a", "node-b"], { dx: 2, dy: 3 });
    const commaLeft = createNudgeNodesCommand(["a,b", "c"], { dx: 1, dy: 0 });
    const commaRight = createNudgeNodesCommand(["a", "b,c"], { dx: 1, dy: 0 });

    expect(first).toEqual({
      type: "node.visual.nudge",
      merge: { group: "keyboard-nudge", targetKey: first.merge?.targetKey },
    });
    expect(first.merge?.targetKey).toBe(reordered.merge?.targetKey);
    expect(commaLeft.merge?.targetKey).not.toBe(commaRight.merge?.targetKey);
    expect(manager.execute(first)).toEqual({ status: "changed" });
    now = 200;
    expect(manager.execute(reordered)).toEqual({ status: "changed" });
    expect(visual(manager, "node-a")).toMatchObject({ x: 13, y: 25 });
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(visual(manager, "node-a")).toMatchObject({ x: 10, y: 20 });
    expect(manager.undo()).toEqual({ status: "no-op" });

    expect(manager.redo()).toEqual({ status: "changed" });
    now = 300;
    expect(manager.execute(createNudgeNodesCommand(["node-a"], { dx: 1, dy: 0 }))).toEqual({
      status: "changed",
    });
    now = 400;
    expect(
      manager.execute(
        createPatchNodesAppearanceCommand([{ id: "node-a", patch: { stroke: "#f00" } }]),
      ),
    ).toEqual({ status: "changed" });
    now = 500;
    expect(manager.execute(createNudgeNodesCommand(["node-a"], { dx: 1, dy: 0 }))).toEqual({
      status: "changed",
    });
    now = 1_301;
    expect(manager.execute(createNudgeNodesCommand(["node-a"], { dx: 1, dy: 0 }))).toEqual({
      status: "changed",
    });
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.undo()).toEqual({ status: "changed" });
  });

  it("keeps legacy wrappers on the shared visual calculation and preserves their history policy", () => {
    const initial = buildVisualDocument();
    const legacy = createHeadlessState({ initialDocument: initial });
    const manager = new CommandManager(initial);

    expect(
      patchNodesVisual(legacy, [
        { id: "node-a", patch: { x: 30, width: 2, opacity: 0.5 } },
        { id: "node-b", patch: { x: 40, width: 4, opacity: 0.25 } },
      ]),
    ).toBeUndefined();
    manager.execute(
      createMoveNodesCommand([
        { id: "node-a", patch: { x: 30 } },
        { id: "node-b", patch: { x: 40 } },
      ]),
    );
    manager.execute(
      createTransformNodesCommand([
        { id: "node-a", patch: { width: 2 } },
        { id: "node-b", patch: { width: 4 } },
      ]),
    );
    manager.execute(
      createPatchNodesAppearanceCommand([
        { id: "node-a", patch: { opacity: 0.5 } },
        { id: "node-b", patch: { opacity: 0.25 } },
      ]),
    );

    setSelectedNodeIds(legacy, ["node-a", "node-b"]);
    setSelectedNodesVisible(legacy, false);
    manager.execute(createSetNodesVisibleCommand(["node-a", "node-b"], false));
    nudgeSelectedNodes(legacy, { dx: 2, dy: -3 });
    manager.execute(createNudgeNodesCommand(["node-a", "node-b"], { dx: 2, dy: -3 }));

    expect(manager.getSnapshot().document).toEqual(exportHeadlessDocument(legacy));
    expect(legacy.history.past).toHaveLength(1);
    expect(legacy.history.lastMergeKey).toBe("nodesVisual");
  });

  it("exports only the public visual catalog from commands and leaves package root unchanged", () => {
    for (const name of [
      "createMoveNodesCommand",
      "createTransformNodesCommand",
      "createPatchNodesAppearanceCommand",
      "createSetNodesVisibleCommand",
      "createNudgeNodesCommand",
    ]) {
      expect(commandApi).toHaveProperty(name);
      expect(packageRoot).not.toHaveProperty(name);
    }
    for (const name of [
      "canonicalizeCommandTargetIds",
      "encodeCanonicalTargetKey",
      "projectVisualPatches",
      "resolveNodesWithVisualPatches",
    ]) {
      expect(commandApi).not.toHaveProperty(name);
    }
  });
});
