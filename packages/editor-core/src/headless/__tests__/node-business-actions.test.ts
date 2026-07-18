import { describe, expect, it, vi } from "vitest";

import type { DataBindingItem, NodeInstance, RuntimeVisualRule } from "../../types/schema";
import {
  addNodeVisualRule,
  addNodeDataBinding,
  createHeadlessState,
  exportHeadlessDocument,
  patchNodeDataBinding,
  patchNodeDeviceInfo,
  patchNodeVisualRule,
  removeNodeDataBinding,
  removeNodeVisualRule,
} from "../index";

function buildNode(id: string): NodeInstance {
  return {
    id,
    type: "rect",
    name: "设备节点",
    visual: {
      x: 100,
      y: 120,
      width: 180,
      height: 64,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#0f172a",
      stroke: "#000000",
      strokeWidth: 0,
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
  };
}

function mockRandomUUIDSequence(ids: string[]) {
  type UUID = ReturnType<typeof crypto.randomUUID>;
  let index = 0;
  vi.spyOn(crypto, "randomUUID").mockImplementation((): UUID => {
    const next = ids[index] ?? `uuid-${index}`;
    index += 1;
    return next as UUID;
  });
}

describe("headless node business + data binding actions", () => {
  it("patchNodeDeviceInfo normalizes whitespace and checkpoints history", () => {
    const state = createHeadlessState({ initialState: { nodes: [buildNode("node-1")] } });
    state.history.future = [exportHeadlessDocument(state)];

    patchNodeDeviceInfo(state, { id: "node-1", deviceId: "  dev-1  ", deviceName: "  Name  " });
    expect(state.nodes[0]!.businessData.deviceInfo).toEqual({
      isBound: true,
      deviceId: "dev-1",
      deviceName: "Name",
    });
    expect(state.history.past.length).toBe(1);
    expect(state.history.future.length).toBe(0);

    // no-op does not clear redo
    state.history.future = [exportHeadlessDocument(state)];
    patchNodeDeviceInfo(state, { id: "node-1", deviceId: "dev-1", deviceName: "Name" });
    expect(state.history.past.length).toBe(1);
    expect(state.history.future.length).toBe(1);
  });

  it("blank device id results in unbound deviceInfo", () => {
    const state = createHeadlessState({ initialState: { nodes: [buildNode("node-1")] } });
    state.nodes[0]!.businessData.deviceInfo = {
      isBound: true,
      deviceId: "dev-1",
      deviceName: "Name",
    };

    patchNodeDeviceInfo(state, { id: "node-1", deviceId: "   ", deviceName: "Name" });
    expect(state.nodes[0]!.businessData.deviceInfo).toEqual({ isBound: false });
    expect(state.history.past.length).toBe(1);
  });

  it("missing device target is a no-op that preserves redo", () => {
    const state = createHeadlessState({ initialState: { nodes: [buildNode("node-1")] } });
    state.history.future = [exportHeadlessDocument(state)];

    patchNodeDeviceInfo(state, {
      id: "missing",
      deviceId: "dev-1",
      deviceName: "Device",
    });

    expect(state.nodes[0]?.businessData.deviceInfo).toEqual({ isBound: false });
    expect(state.history.past).toHaveLength(0);
    expect(state.history.future).toHaveLength(1);
  });

  it("add/patch/remove data binding: defaults + normalization + no-op semantics", () => {
    const state = createHeadlessState({ initialState: { nodes: [buildNode("node-1")] } });

    mockRandomUUIDSequence(["binding-1"]);
    const id = addNodeDataBinding(state, {
      nodeId: "node-1",
      propertyName: "  温度  ",
    });
    expect(id).toBe("binding-1");
    expect(state.nodes[0]!.businessData.dataBindings[0]).toMatchObject({
      id: "binding-1",
      propertyName: "温度",
      relativeVisual: { y: -20, align: "left", visible: true },
      format: { unit: "", precision: 1 },
    });
    expect(state.history.past.length).toBe(1);

    const binding = state.nodes[0]!.businessData.dataBindings[0]!;
    patchNodeDataBinding(state, {
      nodeId: "node-1",
      binding: {
        ...binding,
        propertyId: "  temp_in  ",
        relativeVisual: { ...binding.relativeVisual, fontSize: 2, fill: "#GGGGGG" },
        format: { ...binding.format, precision: 999, prefix: "  In:  " },
      },
    });
    expect(state.nodes[0]!.businessData.dataBindings[0]!.propertyId).toBe("temp_in");
    expect(state.nodes[0]!.businessData.dataBindings[0]!.relativeVisual.fontSize).toBe(8);
    expect(state.nodes[0]!.businessData.dataBindings[0]!.relativeVisual.align).toBe("left");
    expect(state.nodes[0]!.businessData.dataBindings[0]!.format.precision).toBe(6);
    expect(state.nodes[0]!.businessData.dataBindings[0]!.format.prefix).toBe("In:");
    expect(state.history.past.length).toBe(2);

    const beforeNoop = state.history.past.length;
    patchNodeDataBinding(state, {
      nodeId: "node-1",
      binding: { ...state.nodes[0]!.businessData.dataBindings[0]! },
    });
    expect(state.history.past.length).toBe(beforeNoop);

    removeNodeDataBinding(state, { nodeId: "node-1", bindingId: "binding-1" });
    expect(state.nodes[0]!.businessData.dataBindings).toEqual([]);
    expect(state.history.past.length).toBe(3);
  });

  it("missing node id / missing binding id are no-op without history", () => {
    const state = createHeadlessState({ initialState: { nodes: [buildNode("node-1")] } });

    const missingNode = addNodeDataBinding(state, { nodeId: "missing", propertyName: "A" });
    expect(missingNode).toBeNull();
    expect(state.history.past.length).toBe(0);

    patchNodeDataBinding(state, {
      nodeId: "node-1",
      binding: {
        id: "missing-binding",
        propertyId: "",
        propertyName: "A",
        relativeVisual: {
          x: 0,
          y: 0,
          fontSize: 13,
          fill: "#0f172a",
          fontFamily: "Arial",
          align: "left",
          visible: true,
        },
        format: { unit: "", precision: 1 },
      },
    });
    expect(state.history.past.length).toBe(0);

    removeNodeDataBinding(state, { nodeId: "node-1", bindingId: "missing-binding" });
    expect(state.history.past.length).toBe(0);
  });

  it("binding identity collisions stay no-op and preserve redo", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [
          {
            ...buildNode("node-1"),
            businessData: {
              ...buildNode("node-1").businessData,
              dataBindings: [
                {
                  id: "binding-existing",
                  propertyId: "temp",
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
                },
              ],
            },
          },
        ],
      },
    });
    state.history.future = [exportHeadlessDocument(state)];
    mockRandomUUIDSequence(["binding-existing"]);

    expect(addNodeDataBinding(state, { nodeId: "node-1" })).toBeNull();
    expect(state.nodes[0]?.businessData.dataBindings).toHaveLength(1);
    expect(state.history.past).toHaveLength(0);
    expect(state.history.future).toHaveLength(1);
  });

  it("runtime visual rules: add/patch/remove + normalization + duplicate target no-op", () => {
    const state = createHeadlessState({ initialState: { nodes: [buildNode("node-1")] } });

    mockRandomUUIDSequence(["rule-1"]);
    const created = addNodeVisualRule(state, { nodeId: "node-1", target: "fill" });
    expect(created).toBe("rule-1");
    expect(state.history.past.length).toBe(1);

    const historyBeforeDuplicate = state.history.past.length;
    const duplicate = addNodeVisualRule(state, { nodeId: "node-1", target: "fill" });
    expect(duplicate).toBe("rule-1");
    expect(state.history.past.length).toBe(historyBeforeDuplicate);

    patchNodeVisualRule(state, {
      nodeId: "node-1",
      rule: {
        id: "rule-1",
        propertyId: "  p  ",
        target: "fill",
        mode: "enum",
        cases: [
          { when: "  on  ", value: "#ff0000" },
          { when: "", value: "#000000" },
        ],
      },
    });

    const rule = state.nodes[0]!.runtimeStyle?.visualRules?.[0];
    expect(rule).toMatchObject({ id: "rule-1", propertyId: "p", target: "fill", mode: "enum" });
    expect(rule?.cases[0]).toEqual({ when: "on", value: "#ff0000" });
    expect(state.history.past.length).toBe(2);

    removeNodeVisualRule(state, { nodeId: "node-1", ruleId: "rule-1" });
    expect(state.nodes[0]!.runtimeStyle).toBeUndefined();
    expect(state.history.past.length).toBe(3);
  });

  it("visual-rule target collisions and normalized-equal updates preserve redo", () => {
    const state = createHeadlessState({ initialState: { nodes: [buildNode("node-1")] } });
    mockRandomUUIDSequence(["rule-fill", "rule-stroke"]);
    expect(addNodeVisualRule(state, { nodeId: "node-1", target: "fill" })).toBe("rule-fill");
    expect(addNodeVisualRule(state, { nodeId: "node-1", target: "stroke" })).toBe("rule-stroke");
    state.history.future = [exportHeadlessDocument(state)];
    const historyLength = state.history.past.length;

    patchNodeVisualRule(state, {
      nodeId: "node-1",
      rule: {
        id: "rule-fill",
        propertyId: "",
        target: "stroke",
        mode: "enum",
        cases: [],
      },
    });
    expect(state.nodes[0]?.runtimeStyle?.visualRules?.map((rule) => rule.target)).toEqual([
      "fill",
      "stroke",
    ]);
    expect(state.history.past).toHaveLength(historyLength);
    expect(state.history.future).toHaveLength(1);

    patchNodeVisualRule(state, {
      nodeId: "node-1",
      rule: {
        id: "rule-fill",
        propertyId: "   ",
        target: "fill",
        mode: "enum",
        cases: [],
      },
    });
    expect(state.history.past).toHaveLength(historyLength);
    expect(state.history.future).toHaveLength(1);
  });

  it("missing binding and rule targets return before projecting malformed replacements", () => {
    const state = createHeadlessState({ initialState: { nodes: [buildNode("node-1")] } });
    const malformedBinding = null as unknown as DataBindingItem;
    const malformedRule = null as unknown as RuntimeVisualRule;

    expect(() =>
      patchNodeDataBinding(state, { nodeId: "missing", binding: malformedBinding }),
    ).not.toThrow();
    expect(() =>
      patchNodeVisualRule(state, { nodeId: "missing", rule: malformedRule }),
    ).not.toThrow();
    expect(state.history.past).toHaveLength(0);
  });
});
