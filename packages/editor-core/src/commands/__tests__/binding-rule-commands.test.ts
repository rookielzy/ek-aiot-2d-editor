import { describe, expect, it, vi } from "vitest";

import * as packageRoot from "../../index";
import type { DataBindingItem, NodeInstance } from "../../types/schema";
import * as commandApi from "../index";
import type { AddNodeDataBindingCommandOutput } from "../index";
import {
  CommandManager,
  computeNextDataBindingPosition,
  createAddNodeDataBindingCommand,
  createRemoveNodeDataBindingCommand,
  createUpdateNodeDataBindingCommand,
} from "../index";
import { buildDocument, buildNode } from "./command-manager.fixtures";

function buildBinding(id: string, propertyName = "Temperature"): DataBindingItem {
  return {
    id,
    propertyId: "temp",
    propertyName,
    relativeVisual: {
      x: 0,
      y: -20,
      fontSize: 13,
      fill: "#0f172a",
      fontFamily: "Arial",
      align: "left",
      visible: true,
    },
    format: { unit: "C", precision: 1 },
  };
}

function buildBusinessNode(id: string, bindings: DataBindingItem[] = []): NodeInstance {
  const node = buildNode(id);
  node.type = "rect";
  node.businessData.dataBindings = bindings;
  return node;
}

function mockRandomUUID(value: string) {
  type UUID = ReturnType<typeof crypto.randomUUID>;
  return vi.spyOn(crypto, "randomUUID").mockReturnValue(value as UUID);
}

function assertAddOutputTypes(binding: AddNodeDataBindingCommandOutput) {
  const bindingId: string = binding.bindingId;
  return { bindingId };
}

void assertAddOutputTypes;

describe("data binding commands", () => {
  it("adds a normalized default binding with factory-time identity and stable navigation", () => {
    const random = mockRandomUUID("binding-new");
    const command = createAddNodeDataBindingCommand({
      nodeId: "node-1",
      propertyName: "  Temperature  ",
    });
    expect(random).toHaveBeenCalledTimes(1);
    expect(command).toEqual({ type: "node.binding.add" });
    expect(command).not.toHaveProperty("merge");

    const initial = buildDocument();
    initial.nodes = [buildBusinessNode("node-1")];
    const manager = new CommandManager(initial);
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);
    random.mockClear();

    expect(manager.execute(command)).toEqual({
      status: "changed",
      output: { bindingId: "binding-new" },
    });
    expect(manager.getSnapshot().document.nodes[0]?.businessData.dataBindings[0]).toEqual({
      id: "binding-new",
      propertyId: "",
      propertyName: "Temperature",
      relativeVisual: {
        x: 0,
        y: -20,
        fontSize: 13,
        fill: "#0f172a",
        fontFamily: "Arial",
        align: "left",
        visible: true,
      },
      format: { unit: "", precision: 1 },
    });
    expect(events).toHaveBeenCalledTimes(1);
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes[0]?.businessData.dataBindings).toEqual([]);
    expect(manager.redo()).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes[0]?.businessData.dataBindings[0]?.id).toBe(
      "binding-new",
    );
    expect(random).not.toHaveBeenCalled();
  });

  it("supports showLabel, explicit relativeVisual, and non-overlapping auto placement", () => {
    const node = buildBusinessNode("node-1");
    const firstPos = computeNextDataBindingPosition(node, []);
    expect(firstPos).toEqual({ x: 0, y: -20 });

    const initial = buildDocument();
    initial.nodes = [node];
    const manager = new CommandManager(initial);

    const r1 = manager.execute(
      createAddNodeDataBindingCommand({
        nodeId: "node-1",
        propertyId: "temp",
        propertyName: "Temp",
        showLabel: false,
      }),
    );
    expect(r1.status).toBe("changed");
    const r2 = manager.execute(
      createAddNodeDataBindingCommand({
        nodeId: "node-1",
        propertyId: "pressure",
        propertyName: "Pressure",
      }),
    );
    expect(r2.status).toBe("changed");
    const r3 = manager.execute(
      createAddNodeDataBindingCommand({
        nodeId: "node-1",
        propertyId: "flow",
        propertyName: "Flow",
        relativeVisual: { x: 45, y: 12, fontSize: 16 },
      }),
    );
    expect(r3.status).toBe("changed");

    const bindings = manager.getSnapshot().document.nodes[0]!.businessData.dataBindings;
    expect(bindings[0]?.format.showLabel).toBe(false);
    expect(bindings[0]?.relativeVisual.y).toBe(-20);
    expect(bindings[1]?.relativeVisual.y).not.toBe(-20);
    expect(bindings[2]?.relativeVisual.x).toBe(45);
    expect(bindings[2]?.relativeVisual.y).toBe(12);
    expect(bindings[2]?.relativeVisual.fontSize).toBe(16);
  });

  it("updates a binding with a frozen normalized full replacement and preserves its position", () => {
    const binding = buildBinding("binding-1");
    const replacement: DataBindingItem = {
      ...binding,
      propertyId: "  pressure  ",
      propertyName: "  Pressure  ",
      relativeVisual: {
        ...binding.relativeVisual,
        fontSize: 2,
        fill: "not-a-color",
        fontFamily: "   ",
        align: "right",
      },
      format: {
        unit: "  kPa  ",
        precision: 99,
        prefix: "  P:  ",
        suffix: "   ",
        showLabel: false,
      },
    };
    const command = createUpdateNodeDataBindingCommand({ nodeId: "node-1", binding: replacement });
    replacement.propertyName = "Mutated";
    replacement.relativeVisual.fontSize = 100;
    replacement.format.prefix = "Mutated";

    const initial = buildDocument();
    initial.nodes = [
      buildBusinessNode("node-1", [buildBinding("before"), binding, buildBinding("after")]),
    ];
    const manager = new CommandManager(initial);

    expect(manager.execute(command)).toEqual({ status: "changed" });
    expect(
      manager.getSnapshot().document.nodes[0]?.businessData.dataBindings.map((item) => item.id),
    ).toEqual(["before", "binding-1", "after"]);
    expect(manager.getSnapshot().document.nodes[0]?.businessData.dataBindings[1]).toEqual({
      id: "binding-1",
      propertyId: "pressure",
      propertyName: "Pressure",
      relativeVisual: {
        x: 0,
        y: -20,
        fontSize: 8,
        fill: "#0f172a",
        fontFamily: "Arial",
        align: "right",
        visible: true,
      },
      format: { unit: "kPa", precision: 6, prefix: "P:", showLabel: false },
    });
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.redo()).toEqual({ status: "changed" });
  });

  it("removes only the node-local binding target and preserves unrelated reused IDs", () => {
    const initial = buildDocument();
    initial.nodes = [
      buildBusinessNode("node-1", [buildBinding("binding-shared"), buildBinding("binding-keep")]),
      buildBusinessNode("node-2", [buildBinding("binding-shared")]),
    ];
    const manager = new CommandManager(initial);

    expect(
      manager.execute(
        createRemoveNodeDataBindingCommand({
          nodeId: "node-1",
          bindingId: "binding-shared",
        }),
      ),
    ).toEqual({ status: "changed" });
    expect(
      manager.getSnapshot().document.nodes[0]?.businessData.dataBindings.map((item) => item.id),
    ).toEqual(["binding-keep"]);
    expect(manager.getSnapshot().document.nodes[1]?.businessData.dataBindings[0]?.id).toBe(
      "binding-shared",
    );
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.redo()).toEqual({ status: "changed" });
  });

  it("keeps the exact redo snapshot for missing, collision, and equal intents", () => {
    const binding = buildBinding("binding-1");
    const initial = buildDocument();
    initial.nodes = [buildBusinessNode("node-1", [binding])];
    const manager = new CommandManager(initial);
    const events = vi.fn();
    manager.subscribeDocumentChanges(events);
    expect(
      manager.execute(
        createUpdateNodeDataBindingCommand({
          nodeId: "node-1",
          binding: { ...binding, propertyName: "Changed" },
        }),
      ),
    ).toEqual({ status: "changed" });
    expect(manager.undo()).toEqual({ status: "changed" });
    const before = manager.getSnapshot();
    const eventCount = events.mock.calls.length;

    const random = mockRandomUUID("binding-1");
    const bindingCollision = createAddNodeDataBindingCommand({ nodeId: "node-1" });
    random.mockReturnValue("binding-new" as ReturnType<typeof crypto.randomUUID>);
    const missingNodeBindingAdd = createAddNodeDataBindingCommand({ nodeId: "missing" });
    random.mockClear();
    const noOps = [
      bindingCollision,
      missingNodeBindingAdd,
      createUpdateNodeDataBindingCommand({ nodeId: "node-1", binding: { ...binding } }),
      createUpdateNodeDataBindingCommand({ nodeId: "missing", binding }),
      createRemoveNodeDataBindingCommand({ nodeId: "node-1", bindingId: "missing" }),
    ];

    for (const command of noOps) {
      expect(manager.execute(command)).toEqual({ status: "no-op" });
      expect(manager.getSnapshot()).toBe(before);
    }
    expect(events).toHaveBeenCalledTimes(eventCount);
    expect(manager.getSnapshot()).toMatchObject({ canRedo: true, documentRevision: 2 });
    expect(random).not.toHaveBeenCalled();
  });

  it("exports binding factories and hides removed visual-rule factories", () => {
    expect(commandApi).toHaveProperty("computeNextDataBindingPosition");
    expect(commandApi).toHaveProperty("createAddNodeDataBindingCommand");
    expect(commandApi).toHaveProperty("createUpdateNodeDataBindingCommand");
    expect(commandApi).toHaveProperty("createRemoveNodeDataBindingCommand");
    expect(commandApi).not.toHaveProperty("createAddNodeVisualRuleCommand");
    expect(commandApi).not.toHaveProperty("createUpdateNodeVisualRuleCommand");
    expect(commandApi).not.toHaveProperty("createRemoveNodeVisualRuleCommand");
    expect(commandApi).not.toHaveProperty("resolveNodesWithAddedDataBinding");
    expect(packageRoot).toHaveProperty("createAddNodeDataBindingCommand");
    expect(packageRoot).not.toHaveProperty("createAddNodeVisualRuleCommand");
  });
});
