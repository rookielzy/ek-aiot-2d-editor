import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  addNodeDataBinding,
  addNodeFromMaterial,
  addNodeVisualRule,
  addRuntimeHttpDataset,
  applyHeadlessDocument,
  createHeadlessState,
  duplicateRuntimeHttpDataset,
  exportHeadlessDocument,
  patchNodeDataBinding,
  patchNodeDeviceInfo,
  patchNodeText,
  patchNodeVisualRule,
  patchRuntimeHttpDataset,
  removeNodeDataBinding,
  removeNodeVisualRule,
  removeRuntimeHttpDataset,
  reorderRuntimeHttpDataset,
  setCanvasBackgroundColor,
  setCanvasFixedSize,
  setCanvasSizeMode,
  setGridColor,
  setGridEnabled,
  setGridOpacity,
  setGridSize,
  setGridStrokeWidth,
  setMaterials,
  setRuntimeHttpDatasetEnabled,
} from "../../headless";
import type { DataBindingItem, EditorDocument, RuntimeVisualRule } from "../../types/schema";
import { CanvasSizeMode, RuntimeVisualRuleTarget } from "../../types/schema";
import {
  CommandManager,
  createAddNodeDataBindingCommand,
  createAddNodeFromMaterialCommand,
  createAddNodeVisualRuleCommand,
  createAddRuntimeHttpDatasetCommand,
  createDuplicateRuntimeHttpDatasetCommand,
  createRemoveNodeDataBindingCommand,
  createRemoveNodeVisualRuleCommand,
  createRemoveRuntimeHttpDatasetCommand,
  createReorderRuntimeHttpDatasetCommand,
  createReplaceDocumentCommand,
  createSetCanvasBackgroundColorCommand,
  createSetCanvasFixedSizeCommand,
  createSetCanvasSizeModeCommand,
  createSetGridColorCommand,
  createSetGridEnabledCommand,
  createSetGridOpacityCommand,
  createSetGridSizeCommand,
  createSetGridStrokeWidthCommand,
  createSetNodeDeviceInfoCommand,
  createSetNodeTextCommand,
  createSetRuntimeHttpDatasetEnabledCommand,
  createUpdateNodeDataBindingCommand,
  createUpdateNodeVisualRuleCommand,
  createUpdateRuntimeHttpDatasetCommand,
} from "../index";
import type { DocumentCommand } from "../index";
import {
  buildComplexContentDocument,
  buildContentBinding,
  buildContentDataset,
  buildContentMaterial,
  buildContentReplacementDocument,
  CONTENT_COMMAND_FACTORY_NAMES,
  CONTENT_COMMAND_IDS,
  mockContentCommandUuidSequence,
} from "./content-command.fixtures";

const COMMAND_MODULES = [
  "canvasCommands.ts",
  "nodeCommands.ts",
  "bindingCommands.ts",
  "runtimeStyleCommands.ts",
  "runtimeDatasetCommands.ts",
  "documentCommands.ts",
] as const;

function createParityPair(document: EditorDocument) {
  return {
    state: createHeadlessState({ initialDocument: document }),
    manager: new CommandManager(document),
  };
}

function expectCanonicalParity(
  state: ReturnType<typeof createHeadlessState>,
  manager: CommandManager,
): void {
  expect(manager.getSnapshot().document).toEqual(exportHeadlessDocument(state));
}

function executeChanged(manager: CommandManager, command: DocumentCommand): void {
  expect(command).not.toHaveProperty("merge");
  expect(manager.execute(command)).toMatchObject({ status: "changed" });
}

function updatedBinding(id: string): DataBindingItem {
  const binding = buildContentBinding(id);
  binding.propertyId = "humidity";
  binding.propertyName = "  Humidity  ";
  binding.format = { unit: "%", precision: 0, suffix: " RH" };
  return binding;
}

function updatedRule(id: string): RuntimeVisualRule {
  return {
    id,
    propertyId: "alarm",
    target: "stroke",
    mode: "boolean",
    cases: [{ when: true, value: "#ef4444" }],
  };
}

describe("content command legacy parity", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps canvas steps canonically equal to legacy wrappers", () => {
    const { state, manager } = createParityPair(buildComplexContentDocument());
    const steps = [
      [
        () => setCanvasSizeMode(state, CanvasSizeMode.FIXED),
        createSetCanvasSizeModeCommand("fixed"),
      ],
      [() => setCanvasFixedSize(state, 1600, 900), createSetCanvasFixedSizeCommand(1600, 900)],
      [
        () => setCanvasBackgroundColor(state, "#f1f5f9"),
        createSetCanvasBackgroundColorCommand("#f1f5f9"),
      ],
      [() => setGridEnabled(state, false), createSetGridEnabledCommand(false)],
      [() => setGridSize(state, 36), createSetGridSizeCommand(36)],
      [() => setGridColor(state, "#64748b"), createSetGridColorCommand("#64748b")],
      [() => setGridOpacity(state, 0.4), createSetGridOpacityCommand(0.4)],
      [() => setGridStrokeWidth(state, 3), createSetGridStrokeWidthCommand(3)],
    ] as const;

    for (const [applyLegacy, command] of steps) {
      applyLegacy();
      executeChanged(manager, command);
      expectCanonicalParity(state, manager);
    }
  });

  it("keeps node, binding, rule, dataset, and replacement steps canonically equal", () => {
    const initial = buildComplexContentDocument();
    const { state, manager } = createParityPair(initial);
    const material = buildContentMaterial();
    setMaterials(state, [material]);

    mockContentCommandUuidSequence([CONTENT_COMMAND_IDS.node, CONTENT_COMMAND_IDS.node]);
    const addNode = createAddNodeFromMaterialCommand({
      material,
      dropWorld: { x: 480, y: 240 },
    });
    expect(
      addNodeFromMaterial(state, { materialType: material.type, dropWorld: { x: 480, y: 240 } }),
    ).toBe(CONTENT_COMMAND_IDS.node);
    executeChanged(manager, addNode);
    expectCanonicalParity(state, manager);

    patchNodeText(state, { id: CONTENT_COMMAND_IDS.node, text: "Boiler Temperature" });
    executeChanged(
      manager,
      createSetNodeTextCommand(CONTENT_COMMAND_IDS.node, "Boiler Temperature"),
    );
    expectCanonicalParity(state, manager);

    const device = {
      nodeId: CONTENT_COMMAND_IDS.node,
      deviceId: "device-boiler",
      deviceName: "Boiler Sensor",
    };
    patchNodeDeviceInfo(state, { id: device.nodeId, ...device });
    executeChanged(manager, createSetNodeDeviceInfoCommand(device));
    expectCanonicalParity(state, manager);

    vi.restoreAllMocks();
    mockContentCommandUuidSequence([CONTENT_COMMAND_IDS.binding, CONTENT_COMMAND_IDS.binding]);
    const addBinding = createAddNodeDataBindingCommand({
      nodeId: CONTENT_COMMAND_IDS.node,
      propertyName: "Pressure",
    });
    expect(
      addNodeDataBinding(state, { nodeId: CONTENT_COMMAND_IDS.node, propertyName: "Pressure" }),
    ).toBe(CONTENT_COMMAND_IDS.binding);
    executeChanged(manager, addBinding);
    expectCanonicalParity(state, manager);

    const binding = updatedBinding(CONTENT_COMMAND_IDS.binding);
    patchNodeDataBinding(state, { nodeId: CONTENT_COMMAND_IDS.node, binding });
    executeChanged(
      manager,
      createUpdateNodeDataBindingCommand({ nodeId: CONTENT_COMMAND_IDS.node, binding }),
    );
    expectCanonicalParity(state, manager);
    removeNodeDataBinding(state, {
      nodeId: CONTENT_COMMAND_IDS.node,
      bindingId: CONTENT_COMMAND_IDS.binding,
    });
    executeChanged(
      manager,
      createRemoveNodeDataBindingCommand({
        nodeId: CONTENT_COMMAND_IDS.node,
        bindingId: CONTENT_COMMAND_IDS.binding,
      }),
    );
    expectCanonicalParity(state, manager);

    vi.restoreAllMocks();
    mockContentCommandUuidSequence([CONTENT_COMMAND_IDS.rule, CONTENT_COMMAND_IDS.rule]);
    const addRule = createAddNodeVisualRuleCommand({
      nodeId: CONTENT_COMMAND_IDS.node,
      target: RuntimeVisualRuleTarget.STROKE,
    });
    expect(
      addNodeVisualRule(state, {
        nodeId: CONTENT_COMMAND_IDS.node,
        target: RuntimeVisualRuleTarget.STROKE,
      }),
    ).toBe(CONTENT_COMMAND_IDS.rule);
    executeChanged(manager, addRule);
    expectCanonicalParity(state, manager);

    const rule = updatedRule(CONTENT_COMMAND_IDS.rule);
    patchNodeVisualRule(state, { nodeId: CONTENT_COMMAND_IDS.node, rule });
    executeChanged(
      manager,
      createUpdateNodeVisualRuleCommand({ nodeId: CONTENT_COMMAND_IDS.node, rule }),
    );
    expectCanonicalParity(state, manager);
    removeNodeVisualRule(state, {
      nodeId: CONTENT_COMMAND_IDS.node,
      ruleId: CONTENT_COMMAND_IDS.rule,
    });
    executeChanged(
      manager,
      createRemoveNodeVisualRuleCommand({
        nodeId: CONTENT_COMMAND_IDS.node,
        ruleId: CONTENT_COMMAND_IDS.rule,
      }),
    );
    expectCanonicalParity(state, manager);

    vi.restoreAllMocks();
    mockContentCommandUuidSequence([CONTENT_COMMAND_IDS.dataset, CONTENT_COMMAND_IDS.dataset]);
    const addDataset = createAddRuntimeHttpDatasetCommand({ name: "Runtime Added" });
    expect(addRuntimeHttpDataset(state, { name: "Runtime Added" })).toBe(
      CONTENT_COMMAND_IDS.dataset,
    );
    executeChanged(manager, addDataset);
    expectCanonicalParity(state, manager);

    const dataset = buildContentDataset("dataset-seed");
    dataset.name = "  Updated Runtime  ";
    patchRuntimeHttpDataset(state, { dataset });
    executeChanged(manager, createUpdateRuntimeHttpDatasetCommand({ dataset }));
    expectCanonicalParity(state, manager);

    vi.restoreAllMocks();
    mockContentCommandUuidSequence([
      CONTENT_COMMAND_IDS.datasetCopy,
      CONTENT_COMMAND_IDS.queryCopy,
      CONTENT_COMMAND_IDS.headerCopy,
      CONTENT_COMMAND_IDS.datasetCopy,
      CONTENT_COMMAND_IDS.queryCopy,
      CONTENT_COMMAND_IDS.headerCopy,
    ]);
    const duplicate = createDuplicateRuntimeHttpDatasetCommand({ sourceDataset: dataset });
    expect(duplicateRuntimeHttpDataset(state, { datasetId: dataset.id })).toBe(
      CONTENT_COMMAND_IDS.datasetCopy,
    );
    executeChanged(manager, duplicate);
    expectCanonicalParity(state, manager);

    setRuntimeHttpDatasetEnabled(state, {
      datasetId: CONTENT_COMMAND_IDS.datasetCopy,
      enabled: false,
    });
    executeChanged(
      manager,
      createSetRuntimeHttpDatasetEnabledCommand({
        datasetId: CONTENT_COMMAND_IDS.datasetCopy,
        enabled: false,
      }),
    );
    expectCanonicalParity(state, manager);
    reorderRuntimeHttpDataset(state, { datasetId: CONTENT_COMMAND_IDS.datasetCopy, toIndex: 3 });
    executeChanged(
      manager,
      createReorderRuntimeHttpDatasetCommand({
        datasetId: CONTENT_COMMAND_IDS.datasetCopy,
        toIndex: 3,
      }),
    );
    expectCanonicalParity(state, manager);
    removeRuntimeHttpDataset(state, { datasetId: CONTENT_COMMAND_IDS.dataset });
    executeChanged(
      manager,
      createRemoveRuntimeHttpDatasetCommand({ datasetId: CONTENT_COMMAND_IDS.dataset }),
    );
    expectCanonicalParity(state, manager);

    const replacement = buildContentReplacementDocument();
    applyHeadlessDocument(state, replacement);
    executeChanged(manager, createReplaceDocumentCommand(replacement));
    expectCanonicalParity(state, manager);
  });
});

describe("content command mixed sequence", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("executes, reverses, and replays the complete catalog without merge or random replay", () => {
    const material = buildContentMaterial();
    const binding = updatedBinding(CONTENT_COMMAND_IDS.binding);
    const rule = updatedRule(CONTENT_COMMAND_IDS.rule);
    const datasetUpdate = buildContentDataset("dataset-seed");
    datasetUpdate.name = "Updated Dataset";
    const replacement = buildContentReplacementDocument();
    const random = mockContentCommandUuidSequence([
      CONTENT_COMMAND_IDS.node,
      CONTENT_COMMAND_IDS.binding,
      CONTENT_COMMAND_IDS.rule,
      CONTENT_COMMAND_IDS.dataset,
      CONTENT_COMMAND_IDS.datasetCopy,
      CONTENT_COMMAND_IDS.queryCopy,
      CONTENT_COMMAND_IDS.headerCopy,
    ]);
    const commands = [
      createSetCanvasSizeModeCommand("fixed"),
      createSetCanvasFixedSizeCommand(1440, 900),
      createSetCanvasBackgroundColorCommand("#f1f5f9"),
      createSetGridEnabledCommand(false),
      createSetGridSizeCommand(40),
      createSetGridColorCommand("#64748b"),
      createSetGridOpacityCommand(0.35),
      createSetGridStrokeWidthCommand(3),
      createAddNodeFromMaterialCommand({ material, dropWorld: { x: 400, y: 260 } }),
      createSetNodeTextCommand(CONTENT_COMMAND_IDS.node, "Mixed Node"),
      createSetNodeDeviceInfoCommand({
        nodeId: CONTENT_COMMAND_IDS.node,
        deviceId: "device-mixed",
        deviceName: "Mixed Device",
      }),
      createAddNodeDataBindingCommand({
        nodeId: CONTENT_COMMAND_IDS.node,
        propertyName: "Humidity",
      }),
      createUpdateNodeDataBindingCommand({ nodeId: CONTENT_COMMAND_IDS.node, binding }),
      createRemoveNodeDataBindingCommand({
        nodeId: CONTENT_COMMAND_IDS.node,
        bindingId: CONTENT_COMMAND_IDS.binding,
      }),
      createAddNodeVisualRuleCommand({
        nodeId: CONTENT_COMMAND_IDS.node,
        target: RuntimeVisualRuleTarget.STROKE,
      }),
      createUpdateNodeVisualRuleCommand({ nodeId: CONTENT_COMMAND_IDS.node, rule }),
      createRemoveNodeVisualRuleCommand({
        nodeId: CONTENT_COMMAND_IDS.node,
        ruleId: CONTENT_COMMAND_IDS.rule,
      }),
      createAddRuntimeHttpDatasetCommand({ name: "Mixed Dataset" }),
      createUpdateRuntimeHttpDatasetCommand({ dataset: datasetUpdate }),
      createDuplicateRuntimeHttpDatasetCommand({ sourceDataset: datasetUpdate }),
      createSetRuntimeHttpDatasetEnabledCommand({
        datasetId: CONTENT_COMMAND_IDS.datasetCopy,
        enabled: false,
      }),
      createReorderRuntimeHttpDatasetCommand({
        datasetId: CONTENT_COMMAND_IDS.datasetCopy,
        toIndex: 3,
      }),
      createRemoveRuntimeHttpDatasetCommand({ datasetId: CONTENT_COMMAND_IDS.dataset }),
      createReplaceDocumentCommand(replacement),
    ];
    const commandTypes = commands.map((command) => command.type);
    expect(new Set(commandTypes).size).toBe(24);
    expect(commands.every((command) => command.merge === undefined)).toBe(true);
    expect(random).toHaveBeenCalledTimes(7);

    material.name = "Mutated Material";
    material.defaultVisual.width = 999;
    binding.propertyName = "Mutated Binding";
    binding.relativeVisual.fill = "#000000";
    rule.propertyId = "mutated-rule";
    rule.cases = [{ when: false, value: "#000000" }];
    datasetUpdate.name = "Mutated Dataset";
    datasetUpdate.request.query[0]!.key = "mutated-query";
    replacement.nodes[0]!.name = "Mutated Replacement";
    replacement.runtimeDatasets![0]!.request.url = "https://mutated.example.com";
    random.mockClear();

    const manager = new CommandManager(buildComplexContentDocument());
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);
    const expectedDocuments = [structuredClone(manager.getSnapshot().document)];
    for (const [index, command] of commands.entries()) {
      expect(manager.execute(command)).toMatchObject({ status: "changed" });
      expectedDocuments.push(structuredClone(manager.getSnapshot().document));
      expect(manager.getSnapshot()).toMatchObject({
        documentRevision: index + 1,
        canUndo: true,
        canRedo: false,
      });
      expect(events).toHaveBeenCalledTimes(index + 1);
      expect(events).toHaveBeenLastCalledWith(
        expect.objectContaining({
          kind: "command",
          operation: "execute",
          commandType: command.type,
          revision: index + 1,
        }),
      );
    }
    expect(manager.getSnapshot().document.nodes[0]?.name).toBe("Imported Sensor");
    expect(
      expectedDocuments[9]?.nodes.find((node) => node.id === CONTENT_COMMAND_IDS.node),
    ).toMatchObject({ name: "Sensor Label", visual: { width: 180 } });
    expect(
      expectedDocuments[13]?.nodes
        .find((node) => node.id === CONTENT_COMMAND_IDS.node)
        ?.businessData.dataBindings.find((item) => item.id === CONTENT_COMMAND_IDS.binding),
    ).toMatchObject({ propertyName: "Humidity", relativeVisual: { fill: "#111827" } });
    expect(
      expectedDocuments[16]?.nodes
        .find((node) => node.id === CONTENT_COMMAND_IDS.node)
        ?.runtimeStyle?.visualRules?.find((item) => item.id === CONTENT_COMMAND_IDS.rule),
    ).toMatchObject({ propertyId: "alarm", cases: [{ when: true, value: "#ef4444" }] });
    expect(
      expectedDocuments[19]?.runtimeDatasets?.find((item) => item.id === "dataset-seed"),
    ).toMatchObject({ name: "Updated Dataset", request: { query: [{ key: "site" }] } });
    expect(expectedDocuments[24]?.runtimeDatasets?.[0]?.request.url).toBe(
      "https://example.com/dataset-imported",
    );

    for (let index = commands.length - 1; index >= 0; index -= 1) {
      expect(manager.undo()).toEqual({ status: "changed" });
      expect(manager.getSnapshot().document).toEqual(expectedDocuments[index]);
      expect(events).toHaveBeenLastCalledWith(
        expect.objectContaining({
          operation: "undo",
          commandType: commandTypes[index],
          revision: commands.length + (commands.length - index),
        }),
      );
    }
    expect(manager.getSnapshot()).toMatchObject({ canUndo: false, canRedo: true });

    for (const [index, command] of commands.entries()) {
      expect(manager.redo()).toEqual({ status: "changed" });
      expect(manager.getSnapshot().document).toEqual(expectedDocuments[index + 1]);
      expect(events).toHaveBeenLastCalledWith(
        expect.objectContaining({
          operation: "redo",
          commandType: command.type,
          revision: commands.length * 2 + index + 1,
        }),
      );
    }
    expect(events).toHaveBeenCalledTimes(commands.length * 3);
    expect(random).not.toHaveBeenCalled();
  });

  it("preserves redo and the exact snapshot for no-ops across every domain", () => {
    const document = buildComplexContentDocument();
    const manager = new CommandManager(document);
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);
    expect(manager.execute(createSetGridSizeCommand(30))).toEqual({ status: "changed" });
    expect(manager.undo()).toEqual({ status: "changed" });
    events.mockClear();
    const before = manager.getSnapshot();
    mockContentCommandUuidSequence(["node-seed", "binding-seed", "rule-collision", "dataset-seed"]);
    const noOps = [
      createSetGridSizeCommand(document.canvas.grid.size),
      createSetNodeTextCommand("node-missing", "Missing"),
      createAddNodeFromMaterialCommand({
        material: buildContentMaterial(),
        dropWorld: { x: 100, y: 100 },
      }),
      createRemoveNodeDataBindingCommand({ nodeId: "node-seed", bindingId: "binding-missing" }),
      createAddNodeDataBindingCommand({ nodeId: "node-seed" }),
      createRemoveNodeVisualRuleCommand({ nodeId: "node-seed", ruleId: "rule-missing" }),
      createAddNodeVisualRuleCommand({
        nodeId: "node-seed",
        target: RuntimeVisualRuleTarget.FILL,
      }),
      createRemoveRuntimeHttpDatasetCommand({ datasetId: "dataset-missing" }),
      createAddRuntimeHttpDatasetCommand(),
      createReplaceDocumentCommand(document),
    ];

    for (const command of noOps) {
      expect(manager.execute(command)).toEqual({ status: "no-op" });
      expect(manager.getSnapshot()).toBe(before);
      expect(manager.getSnapshot().canRedo).toBe(true);
    }
    expect(events).not.toHaveBeenCalled();
    expect(manager.execute(createSetGridColorCommand("#334155"))).toEqual({ status: "changed" });
    expect(manager.getSnapshot().canRedo).toBe(false);
  });
});

describe("content command static boundaries", () => {
  it("uses an explicit complete commands barrel", () => {
    const barrel = readFileSync(resolve("src/commands/index.ts"), "utf8");
    expect(barrel).not.toMatch(/export\s+\*/);
    for (const factoryName of CONTENT_COMMAND_FACTORY_NAMES) expect(barrel).toContain(factoryName);
  });

  it("keeps commands independent from legacy state, frameworks, connectors, and file APIs", () => {
    const forbidden = [
      "HeadlessState",
      "/headless/",
      "headless/history",
      "materials/store",
      "clipboard",
      "runtime/connectors",
      "File",
      "Blob",
      "window",
      "document.createElement",
      "konva",
      "react",
      "vue",
      "pinia",
    ];
    for (const moduleName of COMMAND_MODULES) {
      const source = readFileSync(resolve("src/commands", moduleName), "utf8");
      for (const token of forbidden) expect(source).not.toContain(token);
      expect(source).not.toContain("crypto.randomUUID");
    }
    const support = readFileSync(resolve("src/commands/contentCommandSupport.ts"), "utf8");
    expect(support.match(/crypto\.randomUUID/g)).toHaveLength(1);
  });
});
