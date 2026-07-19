import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  addPipeFromWorldPoints,
  createHeadlessState,
  exportHeadlessDocument,
  patchPipeFromWorldPoints,
  patchPipeGeometryStyle,
} from "../../headless";
import * as packageRoot from "../../index";
import type { EditorDocument, NodeInstance, PipeGeometryData } from "../../types/schema";
import * as commandApi from "../index";
import type { AddPipeCommandOutput } from "../index";
import {
  CommandManager,
  createAddPipeCommand,
  createUpdatePipeGeometryCommand,
  createUpdatePipeStyleCommand,
} from "../index";
import { buildDocument, buildNode as buildFixtureNode } from "./command-manager.fixtures";

function buildRectNode(id: string, zIndex = 0): NodeInstance {
  const node = buildFixtureNode(id);
  return {
    ...node,
    type: "rect",
    visual: { ...node.visual, zIndex },
  };
}

function buildPipeNode(
  id: string,
  options: { zIndex?: number; geometry?: Partial<PipeGeometryData> } = {},
): NodeInstance {
  return {
    id,
    type: "pipe_path",
    name: `Pipe ${id}`,
    visual: {
      x: 10,
      y: 20,
      width: 80,
      height: 8,
      rotation: 0,
      zIndex: options.zIndex ?? 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#000000",
      stroke: "#0f172a",
      strokeWidth: 4,
    },
    geometryData: {
      kind: "pipe_path",
      points: [
        { x: 0, y: 4 },
        { x: 80, y: 4 },
      ],
      cornerRadius: 0,
      dashed: false,
      arrowStart: false,
      arrowEnd: false,
      ...options.geometry,
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
  };
}

function buildPipeDocument(nodes: NodeInstance[] = []): EditorDocument {
  return { ...buildDocument(), nodes };
}

function mockRandomUUID(value: string) {
  type UUID = ReturnType<typeof crypto.randomUUID>;
  return vi.spyOn(crypto, "randomUUID").mockReturnValue(value as UUID);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("pipe commands", () => {
  it("canonicalizes add geometry, freezes input, allocates once, and resolves execute-time top z", () => {
    const points = [
      { x: Number.NaN, y: 0 },
      { x: 10, y: 20 },
      { x: 10, y: 20 },
      { x: 90, y: 20 },
      { x: Number.POSITIVE_INFINITY, y: 20 },
    ];
    const input = { points, name: "Primary pipe", fallbackName: "Fallback" };
    const random = mockRandomUUID("pipe-created");
    const command = createAddPipeCommand(input);

    expect(random).toHaveBeenCalledTimes(1);
    expect(command).toEqual({ type: "pipe.add" });
    expect(command).not.toHaveProperty("merge");

    points.splice(0, points.length, { x: 500, y: 500 }, { x: 600, y: 600 });
    input.name = "Mutated name";
    const manager = new CommandManager(
      buildPipeDocument([buildRectNode("low", 2), buildRectNode("high", 9)]),
    );
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);
    random.mockClear();

    const result = manager.execute(command);
    expect(result).toEqual({
      status: "changed",
      output: { pipeId: "pipe-created" },
      selectionHint: { kind: "replace", nodeIds: ["pipe-created"] },
    });
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.status === "changed" ? result.output : undefined)).toBe(true);
    expect(Object.isFrozen(result.status === "changed" ? result.selectionHint : undefined)).toBe(
      true,
    );
    expect(manager.getSnapshot().document.nodes.at(-1)).toMatchObject({
      id: "pipe-created",
      name: "Primary pipe",
      type: "pipe_path",
      visual: { x: 10, y: 16, width: 80, height: 8, zIndex: 10 },
      geometryData: {
        points: [
          { x: 0, y: 4 },
          { x: 80, y: 4 },
        ],
      },
    });
    expect(manager.getSnapshot()).toMatchObject({ documentRevision: 1, canUndo: true });
    expect(events).toHaveBeenCalledTimes(1);

    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes.some((node) => node.id === "pipe-created")).toBe(
      false,
    );
    expect(manager.redo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes.at(-1)?.id).toBe("pipe-created");
    expect(random).not.toHaveBeenCalled();
  });

  it("keeps invalid add geometry and execute-time identity collision as exact no-ops", () => {
    const random = mockRandomUUID("unused");
    const invalidCommands = [
      createAddPipeCommand({ points: [] }),
      createAddPipeCommand({ points: [{ x: 1, y: 1 }] }),
      createAddPipeCommand({
        points: [
          { x: Number.NaN, y: 1 },
          { x: 1, y: Number.NEGATIVE_INFINITY },
        ],
      }),
    ];
    expect(random).not.toHaveBeenCalled();

    const initial = buildPipeDocument([buildPipeNode("pipe-existing")]);
    const manager = new CommandManager(initial);
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);
    const beforeInvalid = manager.getSnapshot();
    for (const command of invalidCommands) {
      expect(manager.execute(command)).toEqual({ status: "no-op" });
      expect(manager.getSnapshot()).toBe(beforeInvalid);
    }
    expect(events).not.toHaveBeenCalled();

    expect(
      manager.execute(
        createUpdatePipeStyleCommand({ id: "pipe-existing", patch: { dashed: true } }),
      ),
    ).toEqual({ status: "changed" });
    expect(manager.undo()).toEqual({ status: "changed" });
    const withRedo = manager.getSnapshot();
    random.mockReturnValue("pipe-existing" as ReturnType<typeof crypto.randomUUID>);
    const collision = createAddPipeCommand({
      points: [
        { x: 0, y: 0 },
        { x: 40, y: 0 },
      ],
    });
    random.mockClear();

    expect(manager.execute(collision)).toEqual({ status: "no-op" });
    expect(manager.getSnapshot()).toBe(withRedo);
    expect(manager.getSnapshot()).toMatchObject({ canRedo: true, documentRevision: 2 });
    expect(random).not.toHaveBeenCalled();
  });

  it("updates world geometry atomically while preserving style and rejects invalid targets", () => {
    const pipe = buildPipeNode("pipe-1", {
      geometry: { dashed: true, flowEnabled: true, flowBindingKey: "status" },
    });
    pipe.businessData.deviceInfo = {
      isBound: true,
      deviceId: "device-1",
      deviceName: "Device",
    };
    const rect = buildRectNode("rect-1", 1);
    const manager = new CommandManager(buildPipeDocument([pipe, rect]));
    const points = [
      { x: 20, y: 30 },
      { x: 20, y: 30 },
      { x: 60, y: 70 },
      { x: Number.NaN, y: 0 },
    ];
    const command = createUpdatePipeGeometryCommand({ id: "pipe-1", pointsWorld: points });
    points.splice(0, points.length, { x: 100, y: 100 });

    expect(command).toEqual({ type: "pipe.update-geometry" });
    expect(manager.execute(command)).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes[0]).toMatchObject({
      id: "pipe-1",
      name: "Pipe pipe-1",
      visual: { x: 20, y: 30, width: 40, height: 40, stroke: "#0f172a" },
      geometryData: {
        points: [
          { x: 0, y: 0 },
          { x: 40, y: 40 },
        ],
        dashed: true,
        flowEnabled: true,
        flowBindingKey: "status",
      },
      businessData: { deviceInfo: { isBound: true, deviceId: "device-1" } },
    });

    const equal = createUpdatePipeGeometryCommand({
      id: "pipe-1",
      pointsWorld: [
        { x: 20, y: 30 },
        { x: 60, y: 70 },
      ],
    });
    const snapshot = manager.getSnapshot();
    for (const noOp of [
      equal,
      createUpdatePipeGeometryCommand({ id: "missing", pointsWorld: points }),
      createUpdatePipeGeometryCommand({ id: "rect-1", pointsWorld: points }),
      createUpdatePipeGeometryCommand({ id: "pipe-1", pointsWorld: [{ x: 1, y: 1 }] }),
    ]) {
      expect(manager.execute(noOp)).toEqual({ status: "no-op" });
      expect(manager.getSnapshot()).toBe(snapshot);
    }
  });

  it("projects all pipe style fields with canonical set and clear operations", () => {
    const manager = new CommandManager(
      buildPipeDocument([
        buildPipeNode("pipe-1", {
          geometry: {
            flowEnabled: false,
            flowBindingKey: "old-status",
            flowActiveValues: ["OLD"],
            flowReverseValues: ["REVERSE"],
            flowSpeedMode: "value",
            flowSpeed: 100,
            flowSpeedBindingKey: "old-speed",
          },
        }),
      ]),
    );
    const patch = {
      dashed: true,
      cornerRadius: 99,
      arrowStart: true,
      arrowEnd: true,
      flowEnabled: true,
      flowBindingKey: "  status  ",
      flowActiveValues: ["", "  ON  ", Number.NaN, 1, false],
      flowReverseValues: ["", "  OFF  ", Number.POSITIVE_INFINITY, 0, true],
      flowSpeedMode: "fixed" as const,
      flowSpeed: 2500,
      flowSpeedBindingKey: "   ",
    };
    const command = createUpdatePipeStyleCommand({ id: "pipe-1", patch });
    patch.flowBindingKey = "mutated";
    patch.flowActiveValues.push("MUTATED");

    expect(command).toEqual({ type: "pipe.update-style" });
    expect(manager.execute(command)).toEqual({ status: "changed" });
    const geometry = manager.getSnapshot().document.nodes[0]?.geometryData;
    expect(geometry).toMatchObject({
      dashed: true,
      cornerRadius: 1,
      arrowStart: true,
      arrowEnd: true,
      flowEnabled: true,
      flowBindingKey: "status",
      flowActiveValues: ["ON", 1, false],
      flowReverseValues: ["OFF", 0, true],
      flowSpeed: 2000,
    });
    expect(geometry).not.toHaveProperty("flowSpeedMode");
    expect(geometry).not.toHaveProperty("flowSpeedBindingKey");
  });

  it("distinguishes absent style fields from explicit clears and keeps no-ops exact", () => {
    const manager = new CommandManager(
      buildPipeDocument([
        buildPipeNode("pipe-1", {
          geometry: {
            dashed: true,
            flowBindingKey: "status",
            flowActiveValues: ["ON"],
            flowReverseValues: ["OFF"],
            flowSpeedMode: "value",
            flowSpeed: 80,
            flowSpeedBindingKey: "speed",
          },
        }),
        buildRectNode("rect-1"),
      ]),
    );

    expect(
      manager.execute(createUpdatePipeStyleCommand({ id: "pipe-1", patch: { arrowEnd: true } })),
    ).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes[0]?.geometryData).toMatchObject({
      dashed: true,
      arrowEnd: true,
      flowBindingKey: "status",
      flowActiveValues: ["ON"],
      flowSpeedMode: "value",
      flowSpeed: 80,
      flowSpeedBindingKey: "speed",
    });

    expect(
      manager.execute(
        createUpdatePipeStyleCommand({
          id: "pipe-1",
          patch: {
            flowBindingKey: " ",
            flowActiveValues: [],
            flowReverseValues: [],
            flowSpeedMode: undefined,
            flowSpeed: Number.NaN,
            flowSpeedBindingKey: " ",
          },
        }),
      ),
    ).toEqual({ status: "changed" });
    const geometry = manager.getSnapshot().document.nodes[0]?.geometryData;
    for (const key of [
      "flowBindingKey",
      "flowActiveValues",
      "flowReverseValues",
      "flowSpeedMode",
      "flowSpeed",
      "flowSpeedBindingKey",
    ]) {
      expect(geometry).not.toHaveProperty(key);
    }

    const snapshot = manager.getSnapshot();
    for (const noOp of [
      createUpdatePipeStyleCommand({ id: "pipe-1", patch: {} }),
      createUpdatePipeStyleCommand({ id: "pipe-1", patch: { dashed: true } }),
      createUpdatePipeStyleCommand({ id: "missing", patch: { dashed: false } }),
      createUpdatePipeStyleCommand({ id: "rect-1", patch: { dashed: false } }),
    ]) {
      expect(manager.execute(noOp)).toEqual({ status: "no-op" });
      expect(manager.getSnapshot()).toBe(snapshot);
    }
  });

  it("keeps geometry and style as separate history entries with exact navigation", () => {
    const manager = new CommandManager(buildPipeDocument([buildPipeNode("pipe-1")]));
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);

    expect(
      manager.execute(
        createUpdatePipeGeometryCommand({
          id: "pipe-1",
          pointsWorld: [
            { x: 20, y: 20 },
            { x: 100, y: 60 },
          ],
        }),
      ),
    ).toEqual({ status: "changed" });
    expect(
      manager.execute(createUpdatePipeStyleCommand({ id: "pipe-1", patch: { dashed: true } })),
    ).toEqual({ status: "changed" });
    expect(manager.getSnapshot()).toMatchObject({ documentRevision: 2, canUndo: true });
    expect(events).toHaveBeenCalledTimes(2);

    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes[0]?.geometryData?.dashed).toBe(false);
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes[0]?.visual).toMatchObject({
      x: 10,
      y: 20,
      width: 80,
      height: 8,
    });
    expect(manager.redo()).toEqual({ status: "changed" });
    expect(manager.redo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes[0]?.geometryData?.dashed).toBe(true);
    expect(events.mock.calls.map(([event]) => [event.operation, event.commandType])).toEqual([
      ["execute", "pipe.update-geometry"],
      ["execute", "pipe.update-style"],
      ["undo", "pipe.update-style"],
      ["undo", "pipe.update-geometry"],
      ["redo", "pipe.update-geometry"],
      ["redo", "pipe.update-style"],
    ]);
  });

  it("preserves redo across missing, equal, and invalid pipe commands until the next change", () => {
    const manager = new CommandManager(buildPipeDocument([buildPipeNode("pipe-1")]));
    expect(
      manager.execute(createUpdatePipeStyleCommand({ id: "pipe-1", patch: { arrowStart: true } })),
    ).toEqual({ status: "changed" });
    expect(manager.undo()).toEqual({ status: "changed" });
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);
    const withRedo = manager.getSnapshot();

    for (const command of [
      createUpdatePipeGeometryCommand({
        id: "pipe-1",
        pointsWorld: [
          { x: 10, y: 24 },
          { x: 90, y: 24 },
        ],
      }),
      createUpdatePipeGeometryCommand({ id: "missing", pointsWorld: [{ x: 0, y: 0 }] }),
      createUpdatePipeGeometryCommand({ id: "pipe-1", pointsWorld: [{ x: 0, y: 0 }] }),
      createUpdatePipeStyleCommand({ id: "missing", patch: { dashed: true } }),
      createUpdatePipeStyleCommand({ id: "pipe-1", patch: { dashed: false } }),
    ]) {
      expect(manager.execute(command)).toEqual({ status: "no-op" });
      expect(manager.getSnapshot()).toBe(withRedo);
    }
    expect(events).not.toHaveBeenCalled();

    expect(
      manager.execute(createUpdatePipeStyleCommand({ id: "pipe-1", patch: { dashed: true } })),
    ).toEqual({ status: "changed" });
    expect(manager.getSnapshot()).toMatchObject({ canRedo: false, documentRevision: 3 });
    expect(events).toHaveBeenCalledTimes(1);
  });

  it("keeps legacy add, geometry, and style wrappers in canonical parity", () => {
    const random = mockRandomUUID("pipe-shared");
    const initial = buildPipeDocument([buildRectNode("seed", 4)]);
    const legacy = createHeadlessState({ initialDocument: initial });
    const manager = new CommandManager(initial);
    const points = [
      { x: 10, y: 20 },
      { x: 90, y: 20 },
    ];
    const command = createAddPipeCommand({ points, fallbackName: "Shared pipe" });
    random.mockReturnValue("pipe-shared" as ReturnType<typeof crypto.randomUUID>);

    expect(addPipeFromWorldPoints(legacy, { points, fallbackName: "Shared pipe" })).toBe(
      "pipe-shared",
    );
    expect(manager.execute(command).status).toBe("changed");

    const nextPoints = [
      { x: 20, y: 30 },
      { x: 80, y: 70 },
    ];
    patchPipeFromWorldPoints(legacy, { id: "pipe-shared", pointsWorld: nextPoints });
    expect(
      manager.execute(
        createUpdatePipeGeometryCommand({ id: "pipe-shared", pointsWorld: nextPoints }),
      ).status,
    ).toBe("changed");

    const stylePatch = {
      dashed: true,
      flowBindingKey: "  status  ",
      flowActiveValues: [" ON ", Number.NaN, 1],
      flowSpeedMode: "fixed" as const,
    };
    patchPipeGeometryStyle(legacy, { id: "pipe-shared", patch: stylePatch });
    expect(
      manager.execute(createUpdatePipeStyleCommand({ id: "pipe-shared", patch: stylePatch }))
        .status,
    ).toBe("changed");

    expect(manager.getSnapshot().document).toEqual(exportHeadlessDocument(legacy));
    expect(legacy.history.past).toHaveLength(3);
    expect(legacy.history.lastMergeKey).toBeNull();
  });

  it("exports only public pipe factories and the add output through the commands barrel", () => {
    const typedOutput: AddPipeCommandOutput = { pipeId: "pipe-typed" };
    expect(typedOutput.pipeId).toBe("pipe-typed");
    for (const name of [
      "createAddPipeCommand",
      "createUpdatePipeGeometryCommand",
      "createUpdatePipeStyleCommand",
    ]) {
      expect(commandApi).toHaveProperty(name);
      expect(packageRoot).not.toHaveProperty(name);
    }
    for (const name of [
      "normalizePipeWorldPoints",
      "projectPipeStyleOperations",
      "resolveNodesWithAddedPipe",
      "resolveNodesWithUpdatedPipeGeometry",
      "resolveNodesWithUpdatedPipeStyle",
      "buildPipeNode",
    ]) {
      expect(commandApi).not.toHaveProperty(name);
    }

    const source = readFileSync(resolve("src/commands/pipeCommands.ts"), "utf8");
    for (const token of [
      "HeadlessState",
      "headless/history",
      "clipboard",
      "/selection",
      "crypto.randomUUID",
      "fetch(",
      "File",
      "Blob",
      "window",
      "document.createElement",
      "konva",
      "react",
      "vue",
      "pinia",
    ]) {
      expect(source).not.toContain(token);
    }
    expect(() => createUpdatePipeGeometryCommand({ id: " ", pointsWorld: [] })).toThrowError(
      TypeError,
    );
    expect(() => createUpdatePipeStyleCommand({ id: "", patch: {} })).toThrowError(TypeError);
  });
});
