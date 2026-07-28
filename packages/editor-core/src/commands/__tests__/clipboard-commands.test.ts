import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import * as packageRoot from "../../index";
import type { EditorDocument, NodeInstance, RuntimeVisualRule } from "../../types/schema";
import * as commandApi from "../index";
import type { PasteNodesCommandOutput } from "../index";
import { CommandManager, createDeleteNodesCommand, createPasteNodesCommand } from "../index";
import { PASTE_OFFSET_STEP } from "../clipboardCommands";
import { buildDocument, buildNode as buildFixtureNode } from "./command-manager.fixtures";

function buildRule(id: string): RuntimeVisualRule {
  return {
    id,
    propertyId: "temperature",
    target: "fill",
    mode: "threshold",
    cases: [{ when: { min: 10, max: 20 }, value: "#ff0000" }],
  };
}

function buildClipboardNode(
  id: string,
  options: { x?: number; y?: number; zIndex?: number } = {},
): NodeInstance {
  const node = buildFixtureNode(id);
  return {
    ...node,
    type: "rect",
    visual: {
      ...node.visual,
      x: options.x ?? 10,
      y: options.y ?? 20,
      zIndex: options.zIndex ?? 0,
    },
    businessData: {
      deviceInfo: { isBound: true, deviceId: "device-1", deviceName: "Device" },
      dataBindings: [
        {
          id: `binding-${id}`,
          propertyId: "temperature",
          propertyName: "Temperature",
          relativeVisual: {
            x: 4,
            y: 6,
            fontSize: 13,
            fill: "#0f172a",
            fontFamily: "Arial",
            align: "left",
            visible: true,
          },
          format: { unit: "C", precision: 2 },
        },
      ],
    },
    runtimeStyle: { visualRules: [buildRule(`rule-${id}`)] },
  };
}

function buildClipboardDocument(nodes: NodeInstance[] = []): EditorDocument {
  return { ...buildDocument(), nodes };
}

function buildSemanticClipboardGroup(): [NodeInstance, NodeInstance, NodeInstance] {
  const source = buildFixtureNode("pump-source");
  source.ports = [
    {
      id: "outlet",
      direction: "output",
      medium: "water",
      role: "supply",
      anchor: { x: 1, y: 0.5 },
    },
  ];
  const target = buildFixtureNode("tank-source");
  target.ports = [
    {
      id: "inlet",
      direction: "input",
      medium: "water",
      role: "return",
      anchor: { x: 0, y: 0.5 },
    },
  ];
  target.businessData.pendingBindings = [
    {
      id: "binding-pending-source",
      status: "pending",
      propertyName: "回水温度",
      reason: "no-match",
    },
  ];
  const pipe = buildFixtureNode("pipe-source");
  pipe.type = "pipe_path";
  pipe.geometryData = {
    kind: "pipe_path",
    points: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ],
    cornerRadius: 0,
    dashed: false,
    arrowStart: false,
    arrowEnd: true,
  };
  pipe.connectionData = {
    source: { nodeId: source.id, portId: "outlet" },
    target: { nodeId: target.id, portId: "inlet" },
  };
  return [source, target, pipe];
}

function mockRandomUUIDs(values: string[]) {
  type UUID = ReturnType<typeof crypto.randomUUID>;
  let index = 0;
  return vi.spyOn(crypto, "randomUUID").mockImplementation((): UUID => {
    const value = values[index];
    index += 1;
    if (!value) throw new Error("Unexpected identity allocation");
    return value as UUID;
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("clipboard commands", () => {
  it("remaps semantic pipe endpoint node IDs when pasting a complete topology", () => {
    const group = buildSemanticClipboardGroup();
    mockRandomUUIDs(["pump-copy", "tank-copy", "binding-pending-copy", "pipe-copy"]);
    const command = createPasteNodesCommand({ nodes: group, pasteCount: 0 });
    const manager = new CommandManager(buildClipboardDocument());

    expect(manager.execute(command).status).toBe("changed");
    expect(manager.getSnapshot().document.nodes[2]).toMatchObject({
      id: "pipe-copy",
      connectionData: {
        source: { nodeId: "pump-copy", portId: "outlet" },
        target: { nodeId: "tank-copy", portId: "inlet" },
      },
    });
    expect(manager.getSnapshot().document.nodes[1]?.businessData.pendingBindings).toEqual([
      {
        id: "binding-pending-copy",
        status: "pending",
        propertyName: "回水温度",
        reason: "no-match",
      },
    ]);
  });

  it("rejects an incomplete semantic topology before allocating paste identities", () => {
    const [, , pipe] = buildSemanticClipboardGroup();
    const random = vi.spyOn(crypto, "randomUUID");

    expect(() => createPasteNodesCommand({ nodes: [pipe], pasteCount: 0 })).toThrowError(
      /connectionData\.source\.nodeId/,
    );
    expect(random).not.toHaveBeenCalled();
  });

  it("cascades semantic pipes when deleting a referenced endpoint node", () => {
    const group = buildSemanticClipboardGroup();
    const manager = new CommandManager(buildClipboardDocument(group));

    expect(manager.execute(createDeleteNodesCommand({ targetIds: ["pump-source"] }))).toEqual({
      status: "changed",
    });
    expect(manager.getSnapshot().document.nodes.map((node) => node.id)).toEqual(["tank-source"]);
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes.map((node) => node.id)).toEqual([
      "pump-source",
      "tank-source",
      "pipe-source",
    ]);
  });

  it("freezes a complete multi-node clone plan and resolves execute-time top z", () => {
    const first = buildClipboardNode("source-a", { x: 10, y: 20, zIndex: 7 });
    const second = buildClipboardNode("source-b", { x: 40, y: 50, zIndex: 2 });
    const clipboard = [first, second];
    const random = mockRandomUUIDs([
      "node-a",
      "binding-a",
      "rule-a",
      "node-b",
      "binding-b",
      "rule-b",
    ]);
    const command = createPasteNodesCommand({ nodes: clipboard, pasteCount: 0 });

    expect(random).toHaveBeenCalledTimes(6);
    expect(command).toEqual({ type: "node.paste" });

    first.visual.x = 900;
    first.businessData.dataBindings[0]!.format.unit = "mutated";
    first.runtimeStyle!.visualRules![0] = buildRule("mutated-rule");
    clipboard.reverse();

    const manager = new CommandManager(
      buildClipboardDocument([buildClipboardNode("existing", { zIndex: 11 })]),
    );
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);
    random.mockClear();

    expect(manager.execute(command)).toEqual({
      status: "changed",
      output: { nodeIds: ["node-a", "node-b"] },
      selectionHint: { kind: "replace", nodeIds: ["node-a", "node-b"] },
    });
    expect(manager.getSnapshot().document.nodes.slice(-2)).toMatchObject([
      {
        id: "node-a",
        visual: { x: 34, y: 44, zIndex: 12 },
        businessData: { dataBindings: [{ id: "binding-a", format: { unit: "C" } }] },
        runtimeStyle: { visualRules: [{ id: "rule-a", cases: [{ value: "#ff0000" }] }] },
      },
      {
        id: "node-b",
        visual: { x: 64, y: 74, zIndex: 13 },
        businessData: { dataBindings: [{ id: "binding-b" }] },
        runtimeStyle: { visualRules: [{ id: "rule-b" }] },
      },
    ]);
    expect(manager.getSnapshot()).toMatchObject({ documentRevision: 1, canUndo: true });
    expect(events).toHaveBeenCalledTimes(1);

    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes.map((node) => node.id)).toEqual(["existing"]);
    expect(manager.redo()).toEqual({ status: "changed" });
    expect(
      manager
        .getSnapshot()
        .document.nodes.slice(-2)
        .map((node) => node.id),
    ).toEqual(["node-a", "node-b"]);
    expect(random).not.toHaveBeenCalled();
  });

  it("freezes the second-paste offset without owning the external paste count", () => {
    const input = { nodes: [buildClipboardNode("source")], pasteCount: 1 };
    mockRandomUUIDs(["node-copy", "binding-copy", "rule-copy"]);
    const command = createPasteNodesCommand(input);
    input.pasteCount = 99;

    const manager = new CommandManager(buildClipboardDocument());
    expect(manager.execute(command).status).toBe("changed");
    expect(manager.getSnapshot().document.nodes[0]?.visual).toMatchObject({ x: 58, y: 68 });
    expect(input.pasteCount).toBe(99);
  });

  it("keeps group collision atomic and preserves redo state", () => {
    const random = mockRandomUUIDs([
      "node-a",
      "binding-a",
      "rule-a",
      "node-collision",
      "binding-b",
      "rule-b",
    ]);
    const command = createPasteNodesCommand({
      nodes: [buildClipboardNode("source-a"), buildClipboardNode("source-b")],
      pasteCount: 0,
    });
    random.mockClear();

    const manager = new CommandManager(
      buildClipboardDocument([buildClipboardNode("node-collision")]),
    );
    expect(manager.execute(createDeleteNodesCommand({ targetIds: ["node-collision"] }))).toEqual({
      status: "changed",
    });
    expect(manager.undo()).toEqual({ status: "changed" });
    const before = manager.getSnapshot();
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);

    expect(manager.execute(command)).toEqual({ status: "no-op" });
    expect(manager.getSnapshot()).toBe(before);
    expect(manager.getSnapshot()).toMatchObject({ canRedo: true, documentRevision: 2 });
    expect(manager.getSnapshot().document.nodes.map((node) => node.id)).toEqual(["node-collision"]);
    expect(events).not.toHaveBeenCalled();
    expect(random).not.toHaveBeenCalled();
  });

  it("retries bounded clone-local identity collisions and rejects exhaustion", () => {
    const source = buildClipboardNode("source");
    const successful = mockRandomUUIDs([
      "source",
      "node-copy",
      "binding-source",
      "binding-copy",
      "rule-source",
      "rule-copy",
    ]);
    expect(() => createPasteNodesCommand({ nodes: [source], pasteCount: 0 })).not.toThrow();
    expect(successful).toHaveBeenCalledTimes(6);
    successful.mockRestore();

    type UUID = ReturnType<typeof crypto.randomUUID>;
    const exhausted = vi.spyOn(crypto, "randomUUID").mockReturnValue("source" as UUID);
    expect(() => createPasteNodesCommand({ nodes: [source], pasteCount: 0 })).toThrowError(
      new TypeError("Invalid Pasted node ID: could not allocate a unique identity"),
    );
    expect(exhausted).toHaveBeenCalledTimes(1024);
  });

  it("issues empty paste without random and rejects malformed clipboard before issuance", () => {
    const random = vi.spyOn(crypto, "randomUUID");
    const empty = createPasteNodesCommand({ nodes: [], pasteCount: 0 });
    expect(random).not.toHaveBeenCalled();
    const manager = new CommandManager(buildClipboardDocument());
    const before = manager.getSnapshot();
    expect(manager.execute(empty)).toEqual({ status: "no-op" });
    expect(manager.getSnapshot()).toBe(before);

    const malformed = buildClipboardNode("malformed") as NodeInstance & { extra?: unknown };
    malformed.extra = new Date();
    expect(() => createPasteNodesCommand({ nodes: [malformed], pasteCount: 0 })).toThrowError(
      TypeError,
    );

    const duplicateBindings = buildClipboardNode("duplicates");
    duplicateBindings.businessData.dataBindings.push({
      ...duplicateBindings.businessData.dataBindings[0]!,
    });
    expect(() =>
      createPasteNodesCommand({ nodes: [duplicateBindings], pasteCount: 0 }),
    ).toThrowError(TypeError);
    expect(random).not.toHaveBeenCalled();
  });

  it("validates paste-count and offset safety before allocating identities", () => {
    const random = vi.spyOn(crypto, "randomUUID");
    const largestSafePasteCount = Math.floor(Number.MAX_SAFE_INTEGER / PASTE_OFFSET_STEP) - 1;

    expect(() =>
      createPasteNodesCommand({ nodes: [], pasteCount: largestSafePasteCount }),
    ).not.toThrow();
    for (const pasteCount of [-1, 0.5, largestSafePasteCount + 1, Number.MAX_SAFE_INTEGER]) {
      expect(() => createPasteNodesCommand({ nodes: [], pasteCount })).toThrow(TypeError);
    }
    expect(random).not.toHaveBeenCalled();
  });

  it("deletes canonical explicit targets in one transition without a selection hint", () => {
    const manager = new CommandManager(
      buildClipboardDocument([
        buildClipboardNode("node-a"),
        buildClipboardNode("node-b"),
        buildClipboardNode("node-c"),
      ]),
    );
    const command = createDeleteNodesCommand({
      targetIds: ["node-c", "missing", "node-a", "node-c"],
    });

    expect(command).toEqual({ type: "node.delete" });
    expect(manager.execute(command)).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes.map((node) => node.id)).toEqual(["node-b"]);
    expect(manager.getSnapshot()).toMatchObject({ documentRevision: 1, canUndo: true });
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes.map((node) => node.id)).toEqual([
      "node-a",
      "node-b",
      "node-c",
    ]);

    const before = manager.getSnapshot();
    expect(manager.execute(createDeleteNodesCommand({ targetIds: ["missing"] }))).toEqual({
      status: "no-op",
    });
    expect(manager.getSnapshot()).toBe(before);
  });

  it("exports public paste/delete factories through commands and the package root", () => {
    const output: PasteNodesCommandOutput = { nodeIds: ["node-copy"] };
    expect(output.nodeIds).toEqual(["node-copy"]);
    for (const name of ["createPasteNodesCommand", "createDeleteNodesCommand"]) {
      expect(commandApi).toHaveProperty(name);
      expect(packageRoot).toHaveProperty(name);
    }
    for (const name of [
      "projectPasteNodesIntent",
      "resolveNodesWithPastedNodes",
      "projectDeleteNodesIntent",
      "resolveNodesWithDeletedTargets",
      "allocateUniqueCommandIdentity",
    ]) {
      expect(commandApi).not.toHaveProperty(name);
    }

    const source = readFileSync(resolve("src/commands/clipboardCommands.ts"), "utf8");
    for (const token of [
      "HeadlessState",
      "headless/history",
      "/selection",
      "navigator.clipboard",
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
  });
});
