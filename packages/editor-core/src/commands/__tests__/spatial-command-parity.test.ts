import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  addPipeFromWorldPoints,
  alignSelectedNodes,
  bringSelectedToFront,
  createHeadlessState,
  deleteSelectedNodes,
  exportHeadlessDocument,
  matchSelectedSizes,
  nudgeSelectedNodes,
  patchNodesVisual,
  patchPipeFromWorldPoints,
  patchPipeGeometryStyle,
  pasteClipboard,
  setMaterials,
  setSelectedNodeIds,
} from "../../headless";
import * as packageRoot from "../../index";
import type { EditorDocument, PipePoint } from "../../types/schema";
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
import type { DocumentCommand, PipeStylePatch } from "../index";
import {
  buildSpatialClipboardNodes,
  buildSpatialDocument,
  buildSpatialMaterials,
  mockSpatialUuidSequence,
  SPATIAL_COMMAND_FACTORY_NAMES,
  SPATIAL_COMMAND_IDS,
  SPATIAL_COMMAND_TYPES,
} from "./spatial-command.fixtures";

const SPATIAL_PRODUCTION_MODULES = [
  "spatialCommandSupport.ts",
  "geometryCommands.ts",
  "layerCommands.ts",
  "pipeCommands.ts",
  "clipboardCommands.ts",
] as const;

function expectParity(
  state: ReturnType<typeof createHeadlessState>,
  manager: CommandManager,
): void {
  expect(manager.getSnapshot().document).toEqual(exportHeadlessDocument(state));
}

function executeChanged(manager: CommandManager, command: DocumentCommand): void {
  expect(manager.execute(command)).toMatchObject({ status: "changed" });
}

function prepareLegacyState(document: EditorDocument) {
  const state = createHeadlessState({ initialDocument: document });
  setMaterials(state, buildSpatialMaterials());
  state.clipboard.nodes = buildSpatialClipboardNodes();
  state.clipboard.pasteCount = 0;
  return state;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("spatial command legacy parity", () => {
  it("keeps visual, geometry, layer, pipe, paste, and delete steps canonically equal", () => {
    const initial = buildSpatialDocument();
    const state = prepareLegacyState(initial);
    const manager = new CommandManager(initial);

    const movePatches = [{ id: "circle-b", patch: { x: 150, y: 80 } }];
    patchNodesVisual(state, movePatches);
    executeChanged(manager, createMoveNodesCommand(movePatches));
    expectParity(state, manager);

    setSelectedNodeIds(state, ["circle-b", "rect-a"]);
    nudgeSelectedNodes(state, { dx: 5, dy: -3 });
    executeChanged(manager, createNudgeNodesCommand(["rect-a", "circle-b"], { dx: 5, dy: -3 }));
    expectParity(state, manager);

    alignSelectedNodes(state, { kind: "left" });
    executeChanged(
      manager,
      createAlignNodesCommand({ targetIds: ["circle-b", "rect-a"], kind: "left" }),
    );
    expectParity(state, manager);

    setSelectedNodeIds(state, ["image-c", "rect-a"]);
    matchSelectedSizes(state, { kind: "width" });
    executeChanged(
      manager,
      createMatchNodeSizesCommand({
        targetIds: ["rect-a", "image-c"],
        kind: "width",
        nodes: initial.nodes,
        materials: buildSpatialMaterials(),
      }),
    );
    expectParity(state, manager);

    setSelectedNodeIds(state, ["rect-a", "circle-b"]);
    bringSelectedToFront(state);
    executeChanged(
      manager,
      createReorderNodeLayersCommand({ targetIds: ["circle-b", "rect-a"], kind: "front" }),
    );
    expectParity(state, manager);

    mockSpatialUuidSequence([SPATIAL_COMMAND_IDS.pipe, SPATIAL_COMMAND_IDS.pipe]);
    const addPoints = [
      { x: 300, y: 100 },
      { x: 300, y: 100 },
      { x: 420, y: 140 },
    ];
    const addPipe = createAddPipeCommand({ points: addPoints, name: "Created pipe" });
    expect(addPipeFromWorldPoints(state, { points: addPoints, name: "Created pipe" })).toBe(
      SPATIAL_COMMAND_IDS.pipe,
    );
    expect(manager.execute(addPipe)).toEqual({
      status: "changed",
      output: { pipeId: SPATIAL_COMMAND_IDS.pipe },
      selectionHint: { kind: "replace", nodeIds: [SPATIAL_COMMAND_IDS.pipe] },
    });
    expectParity(state, manager);

    const updatedPoints = [
      { x: 340, y: 120 },
      { x: 480, y: 180 },
    ];
    patchPipeFromWorldPoints(state, { id: SPATIAL_COMMAND_IDS.pipe, pointsWorld: updatedPoints });
    executeChanged(
      manager,
      createUpdatePipeGeometryCommand({
        id: SPATIAL_COMMAND_IDS.pipe,
        pointsWorld: updatedPoints,
      }),
    );
    expectParity(state, manager);

    const stylePatch: PipeStylePatch = {
      dashed: true,
      cornerRadius: 12,
      flowEnabled: true,
      flowBindingKey: " status ",
      flowActiveValues: [true, "on", " "],
    };
    patchPipeGeometryStyle(state, { id: SPATIAL_COMMAND_IDS.pipe, patch: stylePatch });
    executeChanged(
      manager,
      createUpdatePipeStyleCommand({ id: SPATIAL_COMMAND_IDS.pipe, patch: stylePatch }),
    );
    expectParity(state, manager);

    vi.restoreAllMocks();
    mockSpatialUuidSequence([
      SPATIAL_COMMAND_IDS.pastedNode,
      SPATIAL_COMMAND_IDS.pastedBinding,
      SPATIAL_COMMAND_IDS.pastedRule,
      SPATIAL_COMMAND_IDS.pastedNode,
      SPATIAL_COMMAND_IDS.pastedBinding,
      SPATIAL_COMMAND_IDS.pastedRule,
    ]);
    const paste = createPasteNodesCommand({
      nodes: buildSpatialClipboardNodes(),
      pasteCount: 0,
    });
    expect(pasteClipboard(state)).toEqual([SPATIAL_COMMAND_IDS.pastedNode]);
    expect(manager.execute(paste)).toEqual({
      status: "changed",
      output: { nodeIds: [SPATIAL_COMMAND_IDS.pastedNode] },
      selectionHint: { kind: "replace", nodeIds: [SPATIAL_COMMAND_IDS.pastedNode] },
    });
    expectParity(state, manager);

    const pasted = manager
      .getSnapshot()
      .document.nodes.find((node) => node.id === SPATIAL_COMMAND_IDS.pastedNode);
    expect(pasted?.runtimeStyle?.visualRules?.[0]?.id).toBe(SPATIAL_COMMAND_IDS.pastedRule);
    expect(pasted?.runtimeStyle?.visualRules?.[0]?.id).not.toBe("clipboard-rule");

    setSelectedNodeIds(state, ["image-c"]);
    deleteSelectedNodes(state);
    executeChanged(manager, createDeleteNodesCommand({ targetIds: ["image-c"] }));
    expectParity(state, manager);
  });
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
    const random = mockSpatialUuidSequence([
      SPATIAL_COMMAND_IDS.pipe,
      SPATIAL_COMMAND_IDS.pastedNode,
      SPATIAL_COMMAND_IDS.pastedBinding,
      SPATIAL_COMMAND_IDS.pastedRule,
    ]);
    const commands = [
      createMoveNodesCommand(moveInput),
      createNudgeNodesCommand(["circle-b", "rect-a"], { dx: 2, dy: 1 }),
      createNudgeNodesCommand(["rect-a", "circle-b"], { dx: 3, dy: -4 }),
      createAlignNodesCommand({ targetIds: ["circle-b", "rect-a"], kind: "left" }),
      createMatchNodeSizesCommand({
        targetIds: ["rect-a", "image-c"],
        kind: "width",
        nodes: materialNodes,
        materials,
      }),
      createReorderNodeLayersCommand({ targetIds: ["circle-b", "rect-a"], kind: "front" }),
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
      expect(manager.getSnapshot().document).toEqual(historyDocuments[index]);
      expect(eventTrace.at(-1)).toBe(
        `undo:${historyTypes[index]}:${commands.length + (historyTypes.length - index)}`,
      );
    }
    expect(manager.getSnapshot()).toMatchObject({ canUndo: false, canRedo: true });

    for (const [index, type] of historyTypes.entries()) {
      expect(manager.redo()).toEqual({ status: "changed" });
      expect(manager.getSnapshot().document).toEqual(historyDocuments[index + 1]);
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
  it("publishes the complete explicit catalog only from the commands barrel", () => {
    const barrel = readFileSync(resolve("src/commands/index.ts"), "utf8");
    expect(barrel).not.toMatch(/export\s+\*/);
    for (const factoryName of SPATIAL_COMMAND_FACTORY_NAMES) {
      expect(commandApi[factoryName]).toBeTypeOf("function");
      expect(packageRoot).not.toHaveProperty(factoryName);
      expect(barrel).toContain(factoryName);
    }
    expect(SPATIAL_COMMAND_TYPES).toEqual([
      "node.visual.move",
      "node.visual.transform",
      "node.visual.appearance",
      "node.visual.set-visible",
      "node.visual.nudge",
      "node.geometry.align",
      "node.geometry.distribute",
      "node.geometry.match-size",
      "node.layer.patch",
      "node.layer.front",
      "node.layer.back",
      "node.layer.forward",
      "node.layer.backward",
      "pipe.add",
      "pipe.update-geometry",
      "pipe.update-style",
      "node.paste",
      "node.delete",
    ]);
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
      "allocateUniquePasteIdentity",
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
