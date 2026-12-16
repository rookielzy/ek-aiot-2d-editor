import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import type { DataBindingItem, RuntimeVisualRule } from "../../types/schema";
import { RuntimeVisualRuleTarget } from "../../types/schema";
import {
  CommandManager,
  createAddNodeDataBindingCommand,
  createAddNodeFromMaterialCommand,
  createAddNodeVisualRuleCommand,
  createClearNodeDeviceBindingCommand,
  createCreateDataConnectionCommand,
  createDeleteDataConnectionCommand,
  createDuplicateDataConnectionCommand,
  createRemoveNodeDataBindingCommand,
  createRemoveNodeVisualRuleCommand,
  createReplaceDocumentCommand,
  createSaveDataDeviceEndpointCommand,
  createSetCanvasBackgroundColorCommand,
  createSetCanvasFixedSizeCommand,
  createSetCanvasSizeModeCommand,
  createSetGridColorCommand,
  createSetGridEnabledCommand,
  createSetGridOpacityCommand,
  createSetGridSizeCommand,
  createSetGridStrokeWidthCommand,
  createSetNodeDeviceBindingCommand,
  createSetNodeDeviceInfoCommand,
  createSetNodeTextCommand,
  createUpdateDataConnectionCommand,
  createUpdateNodeDataBindingCommand,
  createUpdateNodeVisualRuleCommand,
} from "../index";
import {
  buildComplexContentDocument,
  buildContentBinding,
  buildContentConnection,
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
  "dataSourceCommands.ts",
  "documentCommands.ts",
] as const;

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

describe("content command manager sequence", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("executes, reverses, and replays the complete catalog with exact transitions", () => {
    const material = buildContentMaterial();
    const binding = updatedBinding(CONTENT_COMMAND_IDS.binding);
    const rule = updatedRule(CONTENT_COMMAND_IDS.rule);
    const connectionUpdate = buildContentConnection("conn-seed");
    connectionUpdate.name = "Updated Connection";
    const replacement = buildContentReplacementDocument();
    const random = mockContentCommandUuidSequence([
      CONTENT_COMMAND_IDS.node,
      CONTENT_COMMAND_IDS.binding,
      CONTENT_COMMAND_IDS.rule,
      CONTENT_COMMAND_IDS.connection,
      CONTENT_COMMAND_IDS.connectionCopy,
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
      createCreateDataConnectionCommand({
        connection: {
          name: "Mixed Connection",
          baseUrl: "https://example.com/mixed",
          auth: { kind: "none" },
          headers: {},
          timeoutMs: 10_000,
        },
      }),
      createUpdateDataConnectionCommand({
        connectionId: "conn-seed",
        connection: {
          name: connectionUpdate.name,
          baseUrl: connectionUpdate.baseUrl,
          auth: connectionUpdate.auth,
          headers: connectionUpdate.headers,
          timeoutMs: connectionUpdate.timeoutMs,
          deviceEndpoints: connectionUpdate.deviceEndpoints,
        },
      }),
      createDuplicateDataConnectionCommand({ connectionId: "conn-seed" }),
      createSaveDataDeviceEndpointCommand({
        connectionId: CONTENT_COMMAND_IDS.connection,
        kind: "deviceList",
        request: {
          method: "GET",
          readOnly: true,
          path: "/api/devices",
          parameters: [],
        },
      }),
      createSetNodeDeviceBindingCommand({
        nodeId: CONTENT_COMMAND_IDS.node,
        connectionId: "conn-seed",
        deviceId: "pump-01",
      }),
      createClearNodeDeviceBindingCommand({ nodeId: CONTENT_COMMAND_IDS.node }),
      createDeleteDataConnectionCommand({ connectionId: CONTENT_COMMAND_IDS.connectionCopy }),
      createReplaceDocumentCommand(replacement),
    ];
    const commandTypes = commands.map((command) => command.type);
    expect(new Set(commandTypes).size).toBe(25);
    expect(commands.every((command) => command.merge === undefined)).toBe(true);
    expect(random).toHaveBeenCalledTimes(5);

    material.name = "Mutated Material";
    material.defaultVisual.width = 999;
    binding.propertyName = "Mutated Binding";
    binding.relativeVisual.fill = "#000000";
    rule.propertyId = "mutated-rule";
    rule.cases = [{ when: false, value: "#000000" }];
    connectionUpdate.name = "Mutated Connection";
    connectionUpdate.headers["X-Site"] = "mutated";
    replacement.nodes[0]!.name = "Mutated Replacement";
    replacement.dataSources.connections["conn-imported"]!.baseUrl = "https://mutated.example.com";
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
    expect(expectedDocuments[19]?.dataSources.connections["conn-seed"]).toMatchObject({
      name: "Updated Connection",
      headers: { "X-Site": "plant-a" },
    });
    expect(expectedDocuments[25]?.dataSources.connections["conn-imported"]?.baseUrl).toBe(
      "https://example.com/conn-imported",
    );

    for (let index = commands.length - 1; index >= 0; index -= 1) {
      expect(manager.undo()).toEqual({ status: "changed" });
      expect(manager.getSnapshot()).toMatchObject({
        document: expectedDocuments[index],
        documentRevision: commands.length + (commands.length - index),
        canUndo: index > 0,
        canRedo: true,
      });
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
      expect(manager.getSnapshot()).toMatchObject({
        document: expectedDocuments[index + 1],
        documentRevision: commands.length * 2 + index + 1,
        canUndo: true,
        canRedo: index < commands.length - 1,
      });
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
    const seedConnection = document.dataSources.connections["conn-seed"]!;
    mockContentCommandUuidSequence(["node-seed", "binding-seed", "rule-collision"]);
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
      createUpdateDataConnectionCommand({
        connectionId: "conn-seed",
        connection: {
          name: seedConnection.name,
          baseUrl: seedConnection.baseUrl,
          auth: seedConnection.auth,
          headers: seedConnection.headers,
          timeoutMs: seedConnection.timeoutMs,
          deviceEndpoints: seedConnection.deviceEndpoints,
        },
      }),
      createClearNodeDeviceBindingCommand({ nodeId: "node-missing" }),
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
    const support = readFileSync(resolve("../uuid/uuid.mjs"), "utf8");
    expect(support.match(/crypto\.randomUUID/g)).toHaveLength(1);
  });
});
