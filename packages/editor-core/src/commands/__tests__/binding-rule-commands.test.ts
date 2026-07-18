import { describe, expect, it, vi } from "vitest";

import {
  addNodeDataBinding,
  addNodeVisualRule,
  createHeadlessState,
  exportHeadlessDocument,
  patchNodeDataBinding,
  patchNodeVisualRule,
  removeNodeDataBinding,
  removeNodeVisualRule,
} from "../../headless";
import * as packageRoot from "../../index";
import type { DataBindingItem, NodeInstance, RuntimeVisualRule } from "../../types/schema";
import * as commandApi from "../index";
import type { AddNodeDataBindingCommandOutput, AddNodeVisualRuleCommandOutput } from "../index";
import {
  CommandManager,
  createAddNodeDataBindingCommand,
  createAddNodeVisualRuleCommand,
  createRemoveNodeDataBindingCommand,
  createRemoveNodeVisualRuleCommand,
  createUpdateNodeDataBindingCommand,
  createUpdateNodeVisualRuleCommand,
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

function buildRule(id: string, target: RuntimeVisualRule["target"] = "fill"): RuntimeVisualRule {
  switch (target) {
    case "fill":
    case "stroke":
      return { id, propertyId: "state", target, mode: "enum", cases: [] };
    case "opacity":
    case "blink":
      return { id, propertyId: "state", target, mode: "enum", cases: [] };
    case "visible":
      return { id, propertyId: "state", target, mode: "enum", cases: [] };
  }
}

function buildBusinessNode(
  id: string,
  bindings: DataBindingItem[] = [],
  rules: RuntimeVisualRule[] = [],
): NodeInstance {
  const node = buildNode(id);
  node.type = "rect";
  node.businessData.dataBindings = bindings;
  if (rules.length > 0) node.runtimeStyle = { visualRules: rules };
  return node;
}

function mockRandomUUID(value: string) {
  type UUID = ReturnType<typeof crypto.randomUUID>;
  return vi.spyOn(crypto, "randomUUID").mockReturnValue(value as UUID);
}

function assertAddOutputTypes(
  binding: AddNodeDataBindingCommandOutput,
  rule: AddNodeVisualRuleCommandOutput,
) {
  const bindingId: string = binding.bindingId;
  const ruleId: string = rule.ruleId;
  return { bindingId, ruleId };
}

void assertAddOutputTypes;

describe("binding and visual-rule commands", () => {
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
      format: { unit: "kPa", precision: 6, prefix: "P:" },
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

  it("adds every visual target default and treats duplicate targets as output-free no-ops", () => {
    const targets: RuntimeVisualRule["target"][] = [
      "fill",
      "stroke",
      "opacity",
      "visible",
      "blink",
    ];
    for (const target of targets) {
      const random = mockRandomUUID(`rule-${target}`);
      const command = createAddNodeVisualRuleCommand({ nodeId: "node-1", target });
      expect(random).toHaveBeenCalledTimes(1);
      const initial = buildDocument();
      initial.nodes = [buildBusinessNode("node-1")];
      const manager = new CommandManager(initial);
      random.mockClear();

      expect(manager.execute(command)).toEqual({
        status: "changed",
        output: { ruleId: `rule-${target}` },
      });
      expect(manager.getSnapshot().document.nodes[0]?.runtimeStyle?.visualRules?.[0]).toEqual({
        id: `rule-${target}`,
        propertyId: "",
        target,
        mode: "enum",
        cases: [],
      });
      const duplicateCommand = createAddNodeVisualRuleCommand({ nodeId: "node-1", target });
      expect(random).toHaveBeenCalledTimes(1);
      random.mockClear();
      expect(manager.execute(duplicateCommand)).toEqual({ status: "no-op" });
      expect(manager.undo()).toEqual({ status: "changed" });
      expect(manager.redo()).toEqual({ status: "changed" });
      expect(random).not.toHaveBeenCalled();
      random.mockRestore();
    }
  });

  it("normalizes and freezes enum, boolean, and threshold rule replacements", () => {
    const cases = [
      { when: "  hot  ", value: 4 },
      { when: Number.NaN, value: 0.5 },
      { when: false, value: -2 },
    ];
    const opacityRule: RuntimeVisualRule = {
      id: "rule-opacity",
      propertyId: "  temp  ",
      target: "opacity",
      mode: "enum",
      cases,
    };
    const opacityCommand = createUpdateNodeVisualRuleCommand({
      nodeId: "node-1",
      rule: opacityRule,
    });
    cases[0]!.value = 0;

    const initial = buildDocument();
    initial.nodes = [
      buildBusinessNode(
        "node-1",
        [buildBinding("binding")],
        [
          buildRule("rule-opacity", "opacity"),
          buildRule("rule-visible", "visible"),
          buildRule("rule-fill", "fill"),
        ],
      ),
    ];
    const manager = new CommandManager(initial);
    expect(manager.execute(opacityCommand)).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes[0]?.runtimeStyle?.visualRules?.[0]).toEqual({
      id: "rule-opacity",
      propertyId: "temp",
      target: "opacity",
      mode: "enum",
      cases: [
        { when: "hot", value: 1 },
        { when: false, value: 0 },
      ],
    });

    expect(
      manager.execute(
        createUpdateNodeVisualRuleCommand({
          nodeId: "node-1",
          rule: {
            id: "rule-visible",
            propertyId: "enabled",
            target: "visible",
            mode: "boolean",
            cases: [
              { when: true, value: true },
              { when: false, value: false },
            ],
          },
        }),
      ),
    ).toEqual({ status: "changed" });
    expect(
      manager.execute(
        createUpdateNodeVisualRuleCommand({
          nodeId: "node-1",
          rule: {
            id: "rule-fill",
            propertyId: "value",
            target: "fill",
            mode: "threshold",
            cases: [
              { when: { min: Number.NaN, max: 10 }, value: "#ff0000" },
              { when: { min: 10 }, value: "invalid" },
            ],
          },
        }),
      ),
    ).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes[0]?.runtimeStyle?.visualRules?.[2]).toEqual({
      id: "rule-fill",
      propertyId: "value",
      target: "fill",
      mode: "threshold",
      cases: [{ when: { max: 10 }, value: "#ff0000" }],
    });
  });

  it("rejects malformed rule replacements before issuing a command", () => {
    const malformed = {
      id: "rule-1",
      propertyId: "state",
      target: "fill",
      mode: "unsupported",
      cases: [],
    } as unknown as RuntimeVisualRule;

    expect(() =>
      createUpdateNodeVisualRuleCommand({ nodeId: "node-1", rule: malformed }),
    ).toThrowError(TypeError);
  });

  it("removes the final visual rule by deleting runtimeStyle and preserves remaining order", () => {
    const initial = buildDocument();
    initial.nodes = [
      buildBusinessNode(
        "node-1",
        [],
        [buildRule("rule-fill", "fill"), buildRule("rule-visible", "visible")],
      ),
    ];
    const manager = new CommandManager(initial);

    expect(
      manager.execute(createRemoveNodeVisualRuleCommand({ nodeId: "node-1", ruleId: "rule-fill" })),
    ).toEqual({ status: "changed" });
    expect(
      manager.getSnapshot().document.nodes[0]?.runtimeStyle?.visualRules?.map((rule) => rule.id),
    ).toEqual(["rule-visible"]);
    expect(
      manager.execute(
        createRemoveNodeVisualRuleCommand({ nodeId: "node-1", ruleId: "rule-visible" }),
      ),
    ).toEqual({ status: "changed" });
    expect(manager.getSnapshot().document.nodes[0]).not.toHaveProperty("runtimeStyle");
    expect(manager.undo()).toEqual({ status: "changed" });
    expect(manager.redo()).toEqual({ status: "changed" });
  });

  it("keeps the exact redo snapshot for missing, collision, equal, and duplicate-target intents", () => {
    const binding = buildBinding("binding-1");
    const initial = buildDocument();
    initial.nodes = [
      buildBusinessNode(
        "node-1",
        [binding],
        [buildRule("rule-fill", "fill"), buildRule("rule-stroke", "stroke")],
      ),
    ];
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
    random.mockReturnValue("rule-new" as ReturnType<typeof crypto.randomUUID>);
    const duplicateRuleTarget = createAddNodeVisualRuleCommand({
      nodeId: "node-1",
      target: "fill",
    });
    random.mockReturnValue("rule-fill" as ReturnType<typeof crypto.randomUUID>);
    const ruleIdentityCollision = createAddNodeVisualRuleCommand({
      nodeId: "node-1",
      target: "opacity",
    });
    random.mockReturnValue("rule-missing-node" as ReturnType<typeof crypto.randomUUID>);
    const missingNodeRuleAdd = createAddNodeVisualRuleCommand({
      nodeId: "missing",
      target: "opacity",
    });
    random.mockClear();
    const noOps = [
      bindingCollision,
      missingNodeBindingAdd,
      createUpdateNodeDataBindingCommand({ nodeId: "node-1", binding: { ...binding } }),
      createUpdateNodeDataBindingCommand({ nodeId: "missing", binding }),
      createRemoveNodeDataBindingCommand({ nodeId: "node-1", bindingId: "missing" }),
      duplicateRuleTarget,
      ruleIdentityCollision,
      missingNodeRuleAdd,
      createUpdateNodeVisualRuleCommand({
        nodeId: "node-1",
        rule: buildRule("rule-fill", "fill"),
      }),
      createUpdateNodeVisualRuleCommand({
        nodeId: "node-1",
        rule: { ...buildRule("rule-fill", "stroke"), id: "rule-fill" },
      }),
      createUpdateNodeVisualRuleCommand({
        nodeId: "node-1",
        rule: buildRule("rule-missing", "opacity"),
      }),
      createRemoveNodeVisualRuleCommand({ nodeId: "missing", ruleId: "rule-fill" }),
      createRemoveNodeVisualRuleCommand({ nodeId: "node-1", ruleId: "missing" }),
    ];

    for (const command of noOps) {
      expect(manager.execute(command)).toEqual({ status: "no-op" });
      expect(manager.getSnapshot()).toBe(before);
    }
    expect(events).toHaveBeenCalledTimes(eventCount);
    expect(manager.getSnapshot()).toMatchObject({ canRedo: true, documentRevision: 2 });
    expect(random).not.toHaveBeenCalled();
  });

  it("matches legacy binding and rule CRUD with fixed identities", () => {
    const initial = buildDocument();
    initial.nodes = [buildBusinessNode("node-1")];
    const legacy = createHeadlessState({ initialDocument: initial });
    const manager = new CommandManager(initial);
    const random = mockRandomUUID("binding-shared");
    const addBinding = createAddNodeDataBindingCommand({
      nodeId: "node-1",
      propertyName: "  Temperature  ",
    });
    random.mockReturnValue("rule-shared" as ReturnType<typeof crypto.randomUUID>);
    const addRule = createAddNodeVisualRuleCommand({ nodeId: "node-1", target: "fill" });

    random.mockReturnValue("binding-shared" as ReturnType<typeof crypto.randomUUID>);
    expect(addNodeDataBinding(legacy, { nodeId: "node-1", propertyName: "  Temperature  " })).toBe(
      "binding-shared",
    );
    random.mockReturnValue("rule-shared" as ReturnType<typeof crypto.randomUUID>);
    expect(addNodeVisualRule(legacy, { nodeId: "node-1", target: "fill" })).toBe("rule-shared");

    const bindingReplacement = {
      ...buildBinding("binding-shared"),
      propertyName: "  Updated  ",
    };
    const ruleReplacement: RuntimeVisualRule = {
      id: "rule-shared",
      propertyId: "  status  ",
      target: "fill",
      mode: "enum",
      cases: [{ when: "  on  ", value: "#ff0000" }],
    };
    patchNodeDataBinding(legacy, { nodeId: "node-1", binding: bindingReplacement });
    patchNodeVisualRule(legacy, { nodeId: "node-1", rule: ruleReplacement });

    expect(manager.execute(addBinding).status).toBe("changed");
    expect(manager.execute(addRule).status).toBe("changed");
    expect(
      manager.execute(
        createUpdateNodeDataBindingCommand({
          nodeId: "node-1",
          binding: bindingReplacement,
        }),
      ).status,
    ).toBe("changed");
    expect(
      manager.execute(
        createUpdateNodeVisualRuleCommand({ nodeId: "node-1", rule: ruleReplacement }),
      ).status,
    ).toBe("changed");
    expect(manager.getSnapshot().document).toEqual(exportHeadlessDocument(legacy));

    removeNodeDataBinding(legacy, { nodeId: "node-1", bindingId: "binding-shared" });
    removeNodeVisualRule(legacy, { nodeId: "node-1", ruleId: "rule-shared" });
    expect(
      manager.execute(
        createRemoveNodeDataBindingCommand({ nodeId: "node-1", bindingId: "binding-shared" }),
      ).status,
    ).toBe("changed");
    expect(
      manager.execute(
        createRemoveNodeVisualRuleCommand({ nodeId: "node-1", ruleId: "rule-shared" }),
      ).status,
    ).toBe("changed");
    expect(manager.getSnapshot().document).toEqual(exportHeadlessDocument(legacy));
  });

  it("exports only the six factories and add output types from the commands layer", () => {
    expect(commandApi).toHaveProperty("createAddNodeDataBindingCommand");
    expect(commandApi).toHaveProperty("createUpdateNodeDataBindingCommand");
    expect(commandApi).toHaveProperty("createRemoveNodeDataBindingCommand");
    expect(commandApi).toHaveProperty("createAddNodeVisualRuleCommand");
    expect(commandApi).toHaveProperty("createUpdateNodeVisualRuleCommand");
    expect(commandApi).toHaveProperty("createRemoveNodeVisualRuleCommand");
    expect(commandApi).not.toHaveProperty("resolveNodesWithAddedDataBinding");
    expect(commandApi).not.toHaveProperty("resolveNodesWithUpdatedVisualRule");
    expect(packageRoot).not.toHaveProperty("createAddNodeDataBindingCommand");
    expect(packageRoot).not.toHaveProperty("createAddNodeVisualRuleCommand");
  });
});
