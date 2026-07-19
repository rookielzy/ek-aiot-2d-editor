import { describe, expect, it, vi } from "vitest";

import {
  applyLayerPatches,
  applyLayerReorder,
  applyLayerStepMove,
  bringSelectedForward,
  bringSelectedToFront,
  createHeadlessState,
  exportHeadlessDocument,
  sendSelectedBackward,
  sendSelectedToBack,
  setSelectedNodeIds,
} from "../../headless";
import * as packageRoot from "../../index";
import type { EditorDocument, NodeInstance } from "../../types/schema";
import * as commandApi from "../index";
import {
  CommandManager,
  createPatchNodeLayersCommand,
  createReorderNodeLayersCommand,
  createStepNodeLayersCommand,
} from "../index";
import { buildDocument, buildNode as buildFixtureNode } from "./command-manager.fixtures";

function buildNode(id: string, zIndex: number): NodeInstance {
  const node = buildFixtureNode(id);
  node.visual = { ...node.visual, zIndex };
  return node;
}

function buildLayerDocument(
  entries: readonly (readonly [id: string, zIndex: number])[] = [
    ["a", 0],
    ["b", 1],
    ["c", 2],
    ["d", 3],
    ["e", 4],
  ],
): EditorDocument {
  return {
    ...buildDocument(),
    nodes: entries.map(([id, zIndex]) => buildNode(id, zIndex)),
  };
}

function managerZIndexMap(manager: CommandManager): Record<string, number> {
  return Object.fromEntries(
    manager.getSnapshot().document.nodes.map((node) => [node.id, node.visual.zIndex]),
  );
}

describe("layer commands", () => {
  it("applies frozen direct patches atomically with duplicate-ID last-write-wins", () => {
    const manager = new CommandManager(buildLayerDocument());
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);
    const patches = [
      { id: "b", zIndex: 8 },
      { id: "a", zIndex: 6 },
      { id: "a", zIndex: 9 },
      { id: "missing", zIndex: 12 },
      { id: "c", zIndex: Number.NaN },
    ];
    const command = createPatchNodeLayersCommand(patches);
    patches[2]!.zIndex = 99;
    patches.push({ id: "d", zIndex: 99 });

    expect(command).toEqual({ type: "node.layer.patch" });
    expect(command).not.toHaveProperty("merge");
    expect(manager.execute(command)).toEqual({ status: "changed" });
    expect(managerZIndexMap(manager)).toEqual({ a: 9, b: 8, c: 2, d: 3, e: 4 });
    expect(manager.getSnapshot()).toMatchObject({ documentRevision: 1, canUndo: true });
    expect(events).toHaveBeenCalledTimes(1);
    expect(events).toHaveBeenLastCalledWith(
      expect.objectContaining({
        operation: "execute",
        commandType: "node.layer.patch",
        revision: 1,
      }),
    );

    expect(manager.undo()).toEqual({ status: "changed" });
    expect(managerZIndexMap(manager)).toEqual({ a: 0, b: 1, c: 2, d: 3, e: 4 });
    expect(events).toHaveBeenLastCalledWith(
      expect.objectContaining({ operation: "undo", commandType: "node.layer.patch", revision: 2 }),
    );
    expect(manager.redo()).toEqual({ status: "changed" });
    expect(managerZIndexMap(manager)).toEqual({ a: 9, b: 8, c: 2, d: 3, e: 4 });
    expect(events).toHaveBeenLastCalledWith(
      expect.objectContaining({ operation: "redo", commandType: "node.layer.patch", revision: 3 }),
    );
  });

  it.each([
    ["front", "node.layer.front", { a: 0, b: 2, c: 1, d: 3 }],
    ["back", "node.layer.back", { a: 2, b: 0, c: 3, d: 1 }],
  ] as const)(
    "moves the selected block to %s using stable current order",
    (kind, type, expected) => {
      const manager = new CommandManager(
        buildLayerDocument([
          ["a", 5],
          ["b", 5],
          ["c", 20],
          ["d", 10],
        ]),
      );
      const targets = ["d", "missing", "b", "b"];
      const command = createReorderNodeLayersCommand({ targetIds: targets, kind });
      targets.splice(0, targets.length, "a");

      expect(command).toEqual({ type });
      expect(command).not.toHaveProperty("merge");
      expect(manager.execute(command)).toEqual({ status: "changed" });
      expect(managerZIndexMap(manager)).toEqual(expected);
      expect([...Object.values(managerZIndexMap(manager))].sort()).toEqual([0, 1, 2, 3]);
    },
  );

  it.each([
    ["forward", "node.layer.forward", { a: 0, b: 2, c: 3, d: 1, e: 4 }],
    ["backward", "node.layer.backward", { a: 2, b: 0, c: 1, d: 3, e: 4 }],
  ] as const)(
    "steps a consecutive selected block %s across one adjacent unselected node",
    (kind, type, expected) => {
      const manager = new CommandManager(buildLayerDocument());
      const command = createStepNodeLayersCommand({ targetIds: ["c", "b", "b"], kind });

      expect(command).toEqual({ type });
      expect(command).not.toHaveProperty("merge");
      expect(manager.execute(command)).toEqual({ status: "changed" });
      expect(managerZIndexMap(manager)).toEqual(expected);
    },
  );

  it("normalizes sparse boundary order once and keeps repeated normalized actions exact no-ops", () => {
    const manager = new CommandManager(
      buildLayerDocument([
        ["a", 10],
        ["b", 20],
        ["c", 30],
      ]),
    );
    const front = createReorderNodeLayersCommand({ targetIds: ["c"], kind: "front" });

    expect(manager.execute(front)).toEqual({ status: "changed" });
    expect(managerZIndexMap(manager)).toEqual({ a: 0, b: 1, c: 2 });
    const normalized = manager.getSnapshot();
    expect(manager.execute(front)).toEqual({ status: "no-op" });
    expect(manager.getSnapshot()).toBe(normalized);

    expect(manager.execute(createPatchNodeLayersCommand([{ id: "a", zIndex: 5 }]))).toEqual({
      status: "changed",
    });
    expect(manager.undo()).toEqual({ status: "changed" });
    const withRedo = manager.getSnapshot();
    expect(
      manager.execute(createStepNodeLayersCommand({ targetIds: ["c"], kind: "forward" })),
    ).toEqual({ status: "no-op" });
    expect(manager.getSnapshot()).toBe(withRedo);
    expect(withRedo).toMatchObject({ canRedo: true });
  });

  it("keeps missing, invalid, equal, and insufficient intents as exact no-ops", () => {
    const manager = new CommandManager(buildLayerDocument([["only", 0]]));
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);
    const before = manager.getSnapshot();

    for (const command of [
      createPatchNodeLayersCommand([]),
      createPatchNodeLayersCommand([{ id: "missing", zIndex: 1 }]),
      createPatchNodeLayersCommand([{ id: "only", zIndex: 0 }]),
      createPatchNodeLayersCommand([{ id: "only", zIndex: Number.POSITIVE_INFINITY }]),
      createReorderNodeLayersCommand({ targetIds: ["missing"], kind: "front" }),
      createStepNodeLayersCommand({ targetIds: ["only"], kind: "forward" }),
    ]) {
      expect(manager.execute(command)).toEqual({ status: "no-op" });
      expect(manager.getSnapshot()).toBe(before);
    }
    expect(events).not.toHaveBeenCalled();
  });

  it("derives from the execute-time full document while retaining factory targets", () => {
    const targets = ["b"];
    const command = createReorderNodeLayersCommand({ targetIds: targets, kind: "front" });
    targets.splice(0, targets.length, "a");
    const manager = new CommandManager(
      buildLayerDocument([
        ["a", 0],
        ["b", 1],
        ["added-after-factory", 2],
      ]),
    );

    expect(manager.execute(command)).toEqual({ status: "changed" });
    expect(managerZIndexMap(manager)).toEqual({ a: 0, b: 2, "added-after-factory": 1 });
  });

  it("keeps legacy patch, generic, and convenience wrappers in canonical parity", () => {
    const initial = buildLayerDocument([
      ["a", 7],
      ["b", 2],
      ["c", 2],
      ["d", 12],
    ]);
    const legacy = createHeadlessState({ initialDocument: initial });
    const manager = new CommandManager(initial);

    applyLayerPatches(legacy, [
      { id: "a", zIndex: 9 },
      { id: "a", zIndex: 3 },
    ]);
    manager.execute(
      createPatchNodeLayersCommand([
        { id: "a", zIndex: 9 },
        { id: "a", zIndex: 3 },
      ]),
    );

    setSelectedNodeIds(legacy, ["c", "missing", "b", "b"]);
    applyLayerReorder(legacy, "front");
    manager.execute(createReorderNodeLayersCommand({ targetIds: ["b", "c"], kind: "front" }));
    applyLayerStepMove(legacy, "backward");
    manager.execute(createStepNodeLayersCommand({ targetIds: ["b", "c"], kind: "backward" }));
    bringSelectedToFront(legacy);
    manager.execute(createReorderNodeLayersCommand({ targetIds: ["b", "c"], kind: "front" }));
    sendSelectedToBack(legacy);
    manager.execute(createReorderNodeLayersCommand({ targetIds: ["b", "c"], kind: "back" }));
    bringSelectedForward(legacy);
    manager.execute(createStepNodeLayersCommand({ targetIds: ["b", "c"], kind: "forward" }));
    sendSelectedBackward(legacy);
    manager.execute(createStepNodeLayersCommand({ targetIds: ["b", "c"], kind: "backward" }));

    expect(manager.getSnapshot().document).toEqual(exportHeadlessDocument(legacy));
    expect(legacy.history.past).toHaveLength(7);
    expect(legacy.history.lastMergeKey).toBeNull();
  });

  it.each([
    ["front", "node.layer.front"],
    ["back", "node.layer.back"],
    ["forward", "node.layer.forward"],
    ["backward", "node.layer.backward"],
  ] as const)("publishes exact %s lifecycle events without merge metadata", (kind, type) => {
    const manager = new CommandManager(buildLayerDocument());
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);
    const command =
      kind === "front" || kind === "back"
        ? createReorderNodeLayersCommand({ targetIds: ["b", "c"], kind })
        : createStepNodeLayersCommand({ targetIds: ["b", "c"], kind });

    expect(command).toEqual({ type });
    expect(command).not.toHaveProperty("merge");
    expect(manager.execute(command)).toEqual({ status: "changed" });
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.redo()).toEqual({ status: "changed" });
    expect(events.mock.calls.map(([event]) => [event.operation, event.commandType])).toEqual([
      ["execute", type],
      ["undo", type],
      ["redo", type],
    ]);
  });

  it("exports named factories and necessary kinds only through the commands barrel", () => {
    for (const name of [
      "createPatchNodeLayersCommand",
      "createReorderNodeLayersCommand",
      "createStepNodeLayersCommand",
    ]) {
      expect(commandApi).toHaveProperty(name);
      expect(packageRoot).not.toHaveProperty(name);
    }
    for (const name of [
      "projectLayerPatches",
      "resolveNodesWithLayerPatches",
      "resolveNodesWithLayerReorder",
      "resolveNodesWithLayerStepMove",
      "getLayerOrderedItems",
      "buildNormalizedLayerPatches",
    ]) {
      expect(commandApi).not.toHaveProperty(name);
    }
    expect(() => createReorderNodeLayersCommand({ targetIds: ["a", "  "], kind: "front" })).toThrow(
      TypeError,
    );
  });
});
