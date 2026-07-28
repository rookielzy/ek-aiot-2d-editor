import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import * as packageRoot from "../../index";
import type { PipePoint } from "../../types/schema";
import * as commandApi from "../index";
import {
  CommandManager,
  createAddPipeCommand,
  createAlignNodesCommand,
  createDeleteNodesCommand,
  createMatchNodeSizesCommand,
  createMoveNodesCommand,
  createNudgeNodesCommand,
  createPasteNodesCommand,
  createReorderNodeLayersCommand,
  createUpdatePipeGeometryCommand,
  createUpdatePipeStyleCommand,
} from "../index";
import {
  buildSpatialClipboardNodes,
  buildSpatialDocument,
  buildSpatialMaterials,
  mockSpatialUuidSequence,
  SPATIAL_COMMAND_FACTORY_NAMES,
  SPATIAL_COMMAND_IDS,
} from "./spatial-command.fixtures";

const SPATIAL_PRODUCTION_MODULES = [
  "spatialCommandSupport.ts",
  "geometryCommands.ts",
  "layerCommands.ts",
  "pipeCommands.ts",
  "semanticPipeCommands.ts",
  "semanticPipeSupport.ts",
  "clipboardCommands.ts",
] as const;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("spatial command manager trace", () => {
  it("merges only same-target nudge and restores exact documents and IDs through navigation", () => {
    const initial = buildSpatialDocument();
    const moveInput = [{ id: "circle-b", patch: { x: 150, y: 80 } }];
    const materialNodes = structuredClone(initial.nodes);
    const materials = buildSpatialMaterials();
    const addPoints: PipePoint[] = [
      { x: 300, y: 100 },
      { x: 420, y: 140 },
    ];
    const geometryPoints: PipePoint[] = [
      { x: 340, y: 120 },
      { x: 480, y: 180 },
    ];
    const stylePatch = { dashed: true, flowBindingKey: "status" };
    const clipboard = buildSpatialClipboardNodes();
    const selection = ["circle-b", "rect-a"];
    const random = mockSpatialUuidSequence([
      SPATIAL_COMMAND_IDS.pipe,
      SPATIAL_COMMAND_IDS.pastedNode,
      SPATIAL_COMMAND_IDS.pastedBinding,
      SPATIAL_COMMAND_IDS.pastedRule,
    ]);
    const commands = [
      createMoveNodesCommand(moveInput),
      createNudgeNodesCommand(selection, { dx: 2, dy: 1 }),
      createNudgeNodesCommand(selection, { dx: 3, dy: -4 }),
      createAlignNodesCommand({ targetIds: selection, kind: "left" }),
      createMatchNodeSizesCommand({
        targetIds: ["rect-a", "image-c"],
        kind: "width",
        nodes: materialNodes,
        materials,
      }),
      createReorderNodeLayersCommand({ targetIds: selection, kind: "front" }),
      createAddPipeCommand({ points: addPoints, name: "Created pipe" }),
      createUpdatePipeGeometryCommand({
        id: SPATIAL_COMMAND_IDS.pipe,
        pointsWorld: geometryPoints,
      }),
      createUpdatePipeStyleCommand({ id: SPATIAL_COMMAND_IDS.pipe, patch: stylePatch }),
      createPasteNodesCommand({ nodes: clipboard, pasteCount: 0 }),
      createDeleteNodesCommand({ targetIds: ["image-c"] }),
    ];
    const expectedTypes = [
      "node.visual.move",
      "node.visual.nudge",
      "node.visual.nudge",
      "node.geometry.align",
      "node.geometry.match-size",
      "node.layer.front",
      "pipe.add",
      "pipe.update-geometry",
      "pipe.update-style",
      "node.paste",
      "node.delete",
    ];
    expect(commands.map((command) => command.type)).toEqual(expectedTypes);
    expect(commands.filter((command) => command.merge)).toHaveLength(2);
    expect(commands[1]?.merge).toEqual(commands[2]?.merge);

    moveInput[0]!.patch.x = 999;
    materialNodes.find((node) => node.id === "image-c")!.type = "rect";
    materials[0]!.defaultVisual.renderType = "rect";
    addPoints[0]!.x = 999;
    geometryPoints[0]!.x = 999;
    stylePatch.flowBindingKey = "mutated";
    clipboard[0]!.visual.x = 999;
    selection.splice(0, selection.length, "image-c");
    random.mockClear();

    let now = 0;
    const manager = new CommandManager(initial, { now: () => now });
    const eventTrace: string[] = [];
    manager.subscribeDocumentChanges((event) => {
      if (event.kind === "command") {
        eventTrace.push(`${event.operation}:${event.commandType}:${event.revision}`);
      }
    });
    const historyDocuments = [structuredClone(manager.getSnapshot().document)];
    for (const [index, command] of commands.entries()) {
      now = index * 100;
      expect(manager.execute(command).status).toBe("changed");
      expect(manager.getSnapshot()).toMatchObject({
        documentRevision: index + 1,
        canUndo: true,
        canRedo: false,
      });
      if (index !== 1) historyDocuments.push(structuredClone(manager.getSnapshot().document));
    }
    expect(eventTrace.slice(0, commands.length)).toEqual(
      expectedTypes.map((type, index) => `execute:${type}:${index + 1}`),
    );
    expect(random).not.toHaveBeenCalled();
    expect(historyDocuments[4]?.nodes.find((node) => node.id === "image-c")?.visual).toMatchObject({
      width: 60,
      height: 75,
    });

    const historyTypes = expectedTypes.filter((_, index) => index !== 1);
    for (let index = historyTypes.length - 1; index >= 0; index -= 1) {
      expect(manager.undo()).toEqual({ status: "changed" });
      expect(manager.getSnapshot()).toMatchObject({
        document: historyDocuments[index],
        documentRevision: commands.length + (historyTypes.length - index),
        canUndo: index > 0,
        canRedo: true,
      });
      expect(eventTrace.at(-1)).toBe(
        `undo:${historyTypes[index]}:${commands.length + (historyTypes.length - index)}`,
      );
    }
    expect(manager.getSnapshot()).toMatchObject({ canUndo: false, canRedo: true });

    for (const [index, type] of historyTypes.entries()) {
      expect(manager.redo()).toEqual({ status: "changed" });
      expect(manager.getSnapshot()).toMatchObject({
        document: historyDocuments[index + 1],
        documentRevision: commands.length + historyTypes.length + index + 1,
        canUndo: true,
        canRedo: index < historyTypes.length - 1,
      });
      expect(eventTrace.at(-1)).toBe(
        `redo:${type}:${commands.length + historyTypes.length + index + 1}`,
      );
    }
    expect(manager.getSnapshot()).toMatchObject({ canUndo: true, canRedo: false });
    expect(eventTrace).toHaveLength(commands.length + historyTypes.length * 2);
    expect(random).not.toHaveBeenCalled();
    const restoredPipe = manager
      .getSnapshot()
      .document.nodes.find((node) => node.id === SPATIAL_COMMAND_IDS.pipe);
    expect(restoredPipe).toMatchObject({
      visual: { x: 340 },
      geometryData: { flowBindingKey: "status" },
    });
    expect(restoredPipe?.geometryData?.points[0]).toEqual({ x: 0, y: 0 });
    expect(
      manager.getSnapshot().document.nodes.find((node) => node.id === "circle-b")?.visual.x,
    ).toBe(25);
    expect(
      manager
        .getSnapshot()
        .document.nodes.find((node) => node.id === SPATIAL_COMMAND_IDS.pastedNode)?.visual.x,
    ).toBe(344);
  });

  it("preserves redo through representative cross-domain no-ops and clears it on change", () => {
    const manager = new CommandManager(buildSpatialDocument());
    expect(manager.execute(createMoveNodesCommand([{ id: "rect-a", patch: { x: 25 } }]))).toEqual({
      status: "changed",
    });
    expect(manager.undo()).toEqual({ status: "changed" });
    const withRedo = manager.getSnapshot();
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);

    for (const command of [
      createMoveNodesCommand([{ id: "missing", patch: { x: 25 } }]),
      createAlignNodesCommand({ targetIds: ["rect-a"], kind: "left" }),
      createReorderNodeLayersCommand({ targetIds: ["missing"], kind: "front" }),
      createUpdatePipeGeometryCommand({
        id: "missing",
        pointsWorld: [
          { x: 0, y: 0 },
          { x: 40, y: 0 },
        ],
      }),
      createDeleteNodesCommand({ targetIds: ["missing"] }),
    ]) {
      expect(manager.execute(command)).toEqual({ status: "no-op" });
      expect(manager.getSnapshot()).toBe(withRedo);
      expect(manager.getSnapshot().canRedo).toBe(true);
    }
    expect(events).not.toHaveBeenCalled();

    expect(manager.execute(createMoveNodesCommand([{ id: "rect-a", patch: { x: 35 } }]))).toEqual({
      status: "changed",
    });
    expect(manager.getSnapshot()).toMatchObject({ canRedo: false, documentRevision: 3 });
    expect(events).toHaveBeenCalledTimes(1);
  });
});

describe("spatial command catalog boundaries", () => {
  it("publishes the complete explicit catalog from commands and the package root", () => {
    const barrel = readFileSync(resolve("src/commands/index.ts"), "utf8");
    expect(barrel).not.toMatch(/export\s+\*/);
    for (const factoryName of SPATIAL_COMMAND_FACTORY_NAMES) {
      expect(commandApi[factoryName]).toBeTypeOf("function");
      expect(packageRoot[factoryName]).toBe(commandApi[factoryName]);
      expect(barrel).toContain(factoryName);
    }
    for (const internalName of [
      "canonicalizeCommandTargetIds",
      "encodeCanonicalTargetKey",
      "projectVisualPatches",
      "resolveNodesWithVisualPatches",
      "projectKeepRatioDecisions",
      "resolveNodesWithAlignment",
      "projectLayerPatches",
      "resolveNodesWithLayerReorder",
      "normalizePipeWorldPoints",
      "projectPipeStyleOperations",
      "resolveNodesWithAddedPipe",
      "allocateUniqueCommandIdentity",
      "projectPasteNodesIntent",
      "resolveNodesWithPastedNodes",
      "issueDocumentCommand",
      "MutableEditorDocument",
    ]) {
      expect(commandApi).not.toHaveProperty(internalName);
      expect(packageRoot).not.toHaveProperty(internalName);
    }
  });

  it("keeps production modules independent from legacy state and external side effects", () => {
    const forbiddenImport =
      /from\s+["'][^"']*(?:headless|stores|runtime\/connectors|konva|react|vue|pinia)[^"']*["']/i;
    const forbiddenRuntime =
      /\b(?:HeadlessState|FileReader|File|Blob|window|document\.createElement|navigator\.clipboard)\b/;
    for (const moduleName of SPATIAL_PRODUCTION_MODULES) {
      const source = readFileSync(resolve("src/commands", moduleName), "utf8");
      expect(source).not.toMatch(forbiddenImport);
      expect(source).not.toMatch(forbiddenRuntime);
      expect(source).not.toContain("crypto.randomUUID");
    }
    const identitySupport = readFileSync(resolve("src/commands/contentCommandSupport.ts"), "utf8");
    expect(identitySupport.match(/crypto\.randomUUID/g)).toHaveLength(1);
  });
});
