import { readFileSync } from "node:fs";

import { afterEach, describe, expect, it, vi } from "vitest";

import * as packageRoot from "../../index";
import type { EditorDocument, NodeInstance } from "../../types/schema";
import { EditorSchemaVersion } from "../../types/schema";
import * as commandApi from "../index";
import { CommandManager, createReplaceDocumentCommand, createSetGridSizeCommand } from "../index";
import { assignDocumentReplacement } from "../documentCommands";
import { buildDataConnection, buildDocument, buildNode } from "./command-manager.fixtures";
import { expectAllReachableContainersFrozen } from "./testAssertions";
// @ts-expect-error document replacement preparation stays package-private
import type { prepareDocumentReplacement as LeakedDocumentPreparation } from "../index";
// @ts-expect-error document replacement assignment stays package-private
import type { assignDocumentReplacement as LeakedDocumentAssignment } from "../index";

type AssertDocumentInternalsStayPrivate = [LeakedDocumentPreparation, LeakedDocumentAssignment];
void (undefined as unknown as AssertDocumentInternalsStayPrivate);

function buildPipeNode(): NodeInstance {
  return {
    ...buildNode("pipe-1"),
    type: "pipe_path",
    name: "Main Pipe",
    visual: {
      ...buildNode("pipe-1").visual,
      x: 200,
      y: 220,
      width: 200,
      height: 80,
      zIndex: 2,
      fill: "#000000",
      stroke: "#0f172a",
      strokeWidth: 4,
    },
    geometryData: {
      kind: "pipe_path",
      points: [
        { x: 0, y: 40 },
        { x: 100, y: 0 },
        { x: 200, y: 40 },
      ],
      cornerRadius: 1,
      dashed: false,
      arrowStart: false,
      arrowEnd: true,
      flowEnabled: true,
      flowBinding: { connectionId: "conn-1", deviceId: "dev-pipe", propertyId: "flow_state" },
      flowActiveValues: [1, "ON", true],
      flowReverseValues: [0, "OFF", false],
      flowSpeedMode: "fixed",
      flowSpeed: 320,
      flowSpeedBinding: { connectionId: "conn-1", deviceId: "dev-pipe", propertyId: "flow_speed" },
    },
  };
}

function buildReplacementDocument(): EditorDocument {
  const textNode: NodeInstance = {
    ...buildNode("text-1"),
    name: "Temperature",
    visual: { ...buildNode("text-1").visual, x: 120, y: 64, zIndex: 1 },
    businessData: {
      dataBindings: [
        {
          id: "binding-1",
          propertyId: "temperature",
          propertyName: "Temperature",
          relativeVisual: {
            x: 2,
            y: -18,
            fontSize: 13,
            fill: "#111111",
            fontFamily: "Arial",
            align: "left",
            visible: true,
          },
          format: { unit: "C", precision: 1, prefix: "T=" },
        },
      ],
    },
  };
  const connection = buildDataConnection("conn-1");

  return {
    ...buildDocument(32),
    canvas: {
      ...buildDocument(32).canvas,
      fixedSize: { width: 1920, height: 1080 },
      backgroundColor: "#f8fafc",
    },
    nodes: [textNode, buildPipeNode()],
    dataSources: {
      connections: { [connection.id]: connection },
      bindings: {
        "text-1": {
          nodeId: "text-1",
          connectionId: connection.id,
          deviceId: "device-1",
        },
      },
    },
  };
}

function prepareRedo(manager: CommandManager) {
  expect(manager.execute(createSetGridSizeCommand(40))).toEqual({ status: "changed" });
  expect(manager.undo()).toEqual({ status: "changed" });
  return manager.getSnapshot();
}

describe("document replacement command", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("reopens v5 bindings and pipe controls as v6 without host or playback state", () => {
    const expected = buildReplacementDocument();
    expected.dataSources.connections["conn-1"]!.auth = { kind: "bearer", credentialRef: "plant" };
    const source = {
      ...expected,
      schemaVersion: 5,
      credentials: { plant: "private-token" },
      bindingValues: { "device-1:temperature": 32 },
      player: { frame: 42, playhead: 1000 },
      viewerPreferences: { paused: true },
      nodes: expected.nodes.map((node) => ({ ...node, runtimeStyle: { visualRules: [] } })),
    };
    const imported = packageRoot.parseEditorDocumentJson(JSON.stringify(source));
    if (!imported.ok) throw new Error(imported.error);
    const editor = packageRoot.createHeadlessEditor({ initialDocument: buildDocument() });
    expect(editor.execute(createReplaceDocumentCommand(imported.value)).status).toBe("changed");
    expect(editor.undo().status).toBe("changed");
    expect(editor.exportDocument()).toEqual(buildDocument());
    expect(editor.redo().status).toBe("changed");
    const saved = editor.exportDocument();
    expect(saved).toEqual({ ...expected, schemaVersion: 6 });
    expect(packageRoot.parseEditorDocumentJson(JSON.stringify(saved))).toEqual({
      ok: true,
      value: saved,
    });
  });

  it("issues one undoable document.replace command for a complete document", () => {
    const initial = buildDocument();
    const replacement = buildReplacementDocument();
    const manager = new CommandManager(initial);
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);
    const command = createReplaceDocumentCommand(replacement);

    expect(command).toEqual({ type: "document.replace" });
    expect(command).not.toHaveProperty("merge");
    expect(manager.execute(command)).toEqual({ status: "changed" });
    expect(manager.getSnapshot()).toMatchObject({
      documentRevision: 1,
      canUndo: true,
      canRedo: false,
    });
    expect(manager.getSnapshot().document).toEqual(replacement);
    expect(events).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        kind: "command",
        operation: "execute",
        commandType: "document.replace",
        revision: 1,
      }),
    );
    const executeEvent = events.mock.calls[0]?.[0];
    expect(Object.isFrozen(executeEvent)).toBe(true);
    expectAllReachableContainersFrozen(executeEvent.document);

    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document).toEqual(initial);
    expect(manager.redo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document).toEqual(replacement);
    expect(events).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        kind: "command",
        operation: "undo",
        commandType: "document.replace",
      }),
    );
    expect(events).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({
        kind: "command",
        operation: "redo",
        commandType: "document.replace",
      }),
    );
    expect(events.mock.calls.map(([event]) => event.kind)).toEqual([
      "command",
      "command",
      "command",
    ]);
  });

  it("exports the factory from commands and the package root", () => {
    expect(commandApi.createReplaceDocumentCommand).toBe(createReplaceDocumentCommand);
    expect(commandApi).not.toHaveProperty("prepareDocumentReplacement");
    expect(commandApi).not.toHaveProperty("assignDocumentReplacement");
    expect(packageRoot.createReplaceDocumentCommand).toBe(createReplaceDocumentCommand);
  });

  it("freezes the prepared replacement before execute and exposes no selection hint", () => {
    const replacement = buildReplacementDocument();
    const expected = structuredClone(replacement);
    const random = vi.spyOn(crypto, "randomUUID");
    const command = createReplaceDocumentCommand(replacement);

    replacement.canvas.backgroundColor = "#000000";
    replacement.nodes[0]!.name = "Mutated";
    replacement.nodes[0]!.businessData.dataBindings[0]!.propertyName = "Mutated";
    replacement.dataSources.connections["conn-1"]!.baseUrl = "https://mutated.example.com";

    const manager = new CommandManager(buildDocument());
    expect(manager.execute(command)).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document).toEqual(expected);
    expect(manager.getSnapshot().document.nodes[0]?.name).toBe("Temperature");
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.redo()).toEqual({ status: "changed" });
    expect(random).not.toHaveBeenCalled();
    expectAllReachableContainersFrozen(manager.getSnapshot().document);
  });

  it("assigns an isolated topology collection with the replacement", () => {
    const target = buildDocument();
    const replacement = buildReplacementDocument();
    const connection = {
      id: "connection-1",
      source: { nodeId: "source", portId: "outlet" },
      target: { nodeId: "target", portId: "inlet" },
      routeNodeId: "route-1",
    };
    replacement.topologicalConnections = [connection];

    assignDocumentReplacement(target, replacement);

    expect(target.topologicalConnections).toEqual([connection]);
    expect(target.topologicalConnections).not.toBe(replacement.topologicalConnections);
    expect(target.topologicalConnections[0]?.source).not.toBe(connection.source);
  });

  it("treats canonical equality as an exact no-op and preserves redo", () => {
    const manager = new CommandManager(buildDocument());
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);
    const redoSnapshot = prepareRedo(manager);
    events.mockClear();
    const current = buildDocument();
    const equivalent: EditorDocument = {
      nodes: current.nodes,
      dataSources: current.dataSources,
      canvas: current.canvas,
      schemaVersion: EditorSchemaVersion,
      topologicalConnections: [],
    };

    expect(manager.execute(createReplaceDocumentCommand(equivalent))).toEqual({ status: "no-op" });
    expect(manager.getSnapshot()).toBe(redoSnapshot);
    expect(events).not.toHaveBeenCalled();
  });

  it("clears dataSources atomically and restores them on undo", () => {
    const initial = buildReplacementDocument();
    const manager = new CommandManager(initial);
    const replacement = buildDocument(48);

    expect(manager.execute(createReplaceDocumentCommand(replacement))).toEqual({
      status: "changed",
    });
    expect(manager.getSnapshot().document.dataSources).toEqual({ connections: {}, bindings: {} });
    expect(manager.getSnapshot().document.nodes).toEqual([]);
    expect(manager.getSnapshot().document.canvas.grid.size).toBe(48);
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.dataSources.connections["conn-1"]?.id).toBe("conn-1");
    expect(manager.getSnapshot().document.nodes.map((node) => node.id)).toEqual([
      "text-1",
      "pipe-1",
    ]);
  });

  it("rejects invalid replacements before issuing or touching a manager", () => {
    const manager = new CommandManager(buildDocument());
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);
    const before = manager.getSnapshot();

    const unsupported = buildReplacementDocument();
    Reflect.set(unsupported, "schemaVersion", 7);
    const blankId = buildReplacementDocument();
    blankId.nodes[0]!.id = "   ";
    const duplicateId = buildReplacementDocument();
    duplicateId.nodes[1]!.id = duplicateId.nodes[0]!.id;
    const nonFinite = buildReplacementDocument();
    nonFinite.canvas.grid.opacity = Number.NaN;

    for (const invalid of [unsupported, blankId, duplicateId, nonFinite]) {
      expect(() => createReplaceDocumentCommand(invalid)).toThrow(TypeError);
    }
    expect(() => createReplaceDocumentCommand(new Date() as unknown as EditorDocument)).toThrow(
      TypeError,
    );
    expect(manager.getSnapshot()).toBe(before);
    expect(events).not.toHaveBeenCalled();
  });

  it("keeps file, parser, DOM, callback, and random capabilities outside the command", () => {
    const source = readFileSync("src/commands/documentCommands.ts", "utf8");
    expect(source).not.toMatch(/\bFile\b|\bBlob\b|\bwindow\b|\bDOMParser\b|JSON\.parse/);

    const random = vi.spyOn(crypto, "randomUUID");
    const parser = vi.spyOn(JSON, "parse");
    const callback = vi.fn();
    const command = createReplaceDocumentCommand(buildReplacementDocument());
    const manager = new CommandManager(buildDocument());
    expect(manager.execute(command)).toEqual({ status: "changed" });
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.redo()).toEqual({ status: "changed" });
    expect(random).not.toHaveBeenCalled();
    expect(parser).not.toHaveBeenCalled();
    expect(callback).not.toHaveBeenCalled();
  });
});
