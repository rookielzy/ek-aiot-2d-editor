import { evaluateCondition } from "../../runtime/conditions";
import { evaluateStyleRules } from "../../runtime/styleRules";
// @vitest-environment node
import { connectionUsage } from "../../data-sources/references";
import { collectRequiredBindingSources } from "../../runtime/requiredBindingKeys";
import { projectDataSourceRuntimeValues } from "../../data-sources/runtime-bridge";
import { expect, it } from "vitest";
import {
  createSetRotationRuleCommand,
  createClearNodeDeviceBindingCommand,
  createDeleteDataConnectionCommand,
  createHeadlessEditor,
  createUpdatePipeStyleCommand,
  createSetNodeDeviceBindingCommand,
} from "../../headless";
import { playbackDocument } from "../../__tests__/pipePlaybackFixture";
import type { DataDeviceRealtimeItem } from "../../data-sources/device-response";

it("round trips signed flow with undo and rejects invalid thresholds", () => {
  const initialDocument = playbackDocument(createHeadlessEditor().exportDocument());
  const editor = createHeadlessEditor({ initialDocument });
  const signedFlow = { fullScale: 100, start: 2, stop: 1, segments: [{ at: 50, speed: 80 }] };
  editor.execute(
    createUpdatePipeStyleCommand({
      id: "measured",
      patch: { flowSpeedMode: "signed", signedFlow },
    }),
  );
  editor.undo();
  expect(editor.exportDocument().nodes[1]?.geometryData).toMatchObject({ flowSpeedMode: "value" });
  editor.redo();
  const saved = editor.exportDocument();
  expect(
    createHeadlessEditor({ initialDocument: saved }).exportDocument().nodes[1]?.geometryData,
  ).toMatchObject({ flowSpeedMode: "signed", signedFlow, arrowEnd: true });
  const geometry = saved.nodes[1]?.geometryData;
  if (geometry?.kind !== "pipe_path") throw Error();
  geometry.signedFlow = { ...signedFlow, stop: 3 };
  expect(() => createHeadlessEditor({ initialDocument: saved })).toThrow();
});

function setup() {
  const initialDocument = playbackDocument(createHeadlessEditor().exportDocument());
  initialDocument.nodes.length = 1;
  initialDocument.nodes[0]!.motion = {
    rotation: {
      enabled: true,
      direction: "clockwise",
      rpm: 15,
      pivotX: 50,
      pivotY: 50,
      feedback: { propertyId: "runningStatus", running: 42 },
    },
    styles: [
      {
        id: "hot",
        name: "Hot",
        propertyId: "t",
        min: 30,
        max: 80,
        enabled: true,
        priority: 1,
        fill: "#ff0000",
      },
    ],
  };
  return createHeadlessEditor({ initialDocument });
}
const source: DataDeviceRealtimeItem = {
  deviceId: "pump",
  runningStatus: 42,
  runningStatusEnum: [{ value: 42, desc: "Running" }],
  data: [{ key: "t", desc: "Temperature", valueType: "number", value: 50, unit: "C" }],
};
it("adapts each rule separately and restores the original device in one undo", () => {
  const editor = setup();
  const before = editor.exportDocument();
  const replace = (target: DataDeviceRealtimeItem) =>
    editor.execute(
      createSetNodeDeviceBindingCommand({
        nodeId: "device",
        connectionId: "station",
        deviceId: "other",
        comparison: { previousConnectionId: "station", previous: source, target },
      }),
    );
  for (const field of [
    { ...source.data[0]!, unit: "F" },
    { key: "t", desc: "Temperature", valueType: "string" as const, value: "50" },
  ]) {
    replace({ ...source, deviceId: "other", data: [field] });
    expect(editor.exportDocument().nodes[0]?.motion?.styles?.[0]?.enabled).toBe(false);
    editor.undo();
  }
  replace({ ...source, deviceId: "other", data: [] });
  const after = editor.exportDocument();
  expect(after.dataSources.bindings.device?.deviceId).toBe("other");
  expect(after.nodes[0]?.motion?.rotation?.enabled).toBe(true);
  expect(after.nodes[0]?.motion?.styles?.[0]).toMatchObject({ id: "hot", enabled: false, min: 30 });
  editor.undo();
  expect(editor.exportDocument()).toEqual(before);
  editor.redo();
  expect(editor.exportDocument()).toEqual(after);
  editor.undo();
  replace({ ...source, deviceId: "other", runningStatusEnum: [{ value: 42, desc: "Stopped" }] });
  expect(editor.exportDocument().nodes[0]?.motion?.rotation?.enabled).toBe(false);
  expect(editor.exportDocument().nodes[0]?.motion?.styles?.[0]?.enabled).toBe(true);
});

it("copies independent style instances, and tracks connection users across delete, undo, redo and import", () => {
  const editor = setup();
  editor.setSelectedNodeIds(["device"]);
  editor.copySelectedNodes();
  editor.pasteClipboard();
  const pasted = editor.exportDocument();
  const copy = pasted.nodes[1]!;
  expect(copy.motion?.styles?.[0]?.id).not.toBe("hot");
  expect(copy.motion?.styles?.[0]?.name).toBe("Hot");
  expect(pasted.dataSources.bindings[copy.id]?.deviceId).toBe("pump");
  const remove = createDeleteDataConnectionCommand({ connectionId: "station" });
  const reopened = createHeadlessEditor({ initialDocument: JSON.parse(JSON.stringify(pasted)) });
  expect(reopened.execute(remove)).toMatchObject({
    status: "failed",
    domainError: { details: { bindingCount: 2 } },
  });
  editor.dispatchHotkeyAction({ kind: "delete-selected" });
  expect(editor.exportDocument().nodes).toEqual([pasted.nodes[0]]);
  editor.undo();
  expect(editor.exportDocument()).toEqual(pasted);
  editor.redo();
  expect(editor.execute(remove)).toMatchObject({
    status: "failed",
    domainError: { details: { nodeIds: ["device"] } },
  });
  editor.setSelectedNodeIds(["device"]);
  editor.dispatchHotkeyAction({ kind: "delete-selected" });
  expect(editor.execute(remove).status).toBe("changed");
});

it("keeps independent run and speed inputs on an unbound object across reload", () => {
  const doc = setup().exportDocument();
  doc.dataSources.bindings = {};
  doc.dataSources.connections.remote = {
    ...doc.dataSources.connections.station!,
    id: "remote",
    name: "Remote",
  };
  const node = doc.nodes[0]!;
  node.businessData.dataBindings = [];
  delete node.motion!.styles;
  const rotation = node.motion!.rotation!;
  const local = { connectionId: "station", deviceId: "pump" };
  const remote = { connectionId: "remote", deviceId: "pump" };
  rotation.feedback = { device: local, propertyId: "v", running: true };
  rotation.parameter = {
    device: remote,
    propertyId: "v",
    source: "direct",
    target: "rpm",
    followMs: 0,
  };
  const editor = createHeadlessEditor({ initialDocument: doc });
  const snapshot = editor.exportDocument();
  expect(collectRequiredBindingSources(snapshot)).toEqual([
    { ...remote, propertyId: "v" },
    { ...local, propertyId: "v" },
  ]);
  expect(
    editor.execute(createDeleteDataConnectionCommand({ connectionId: "remote" })),
  ).toMatchObject({ status: "failed" });
  const projected = projectDataSourceRuntimeValues({
    snapshot,
    hostScopedBindingValues: [
      { ...local, propertyId: "v", value: true },
      { ...remote, propertyId: "v", value: 45 },
    ],
  });
  expect(Object.values(projected.nodeBindingValues.device!)).toEqual(
    expect.arrayContaining([true, 45]),
  );
});

it("retains independent slots when clearing ownership and releases deduplicated dependencies on undo", () => {
  const doc = setup().exportDocument();
  const rule = doc.nodes[0]!.motion!.rotation!;
  delete doc.nodes[0]!.motion;
  doc.nodes[0]!.businessData.dataBindings = [];
  const editor = createHeadlessEditor({ initialDocument: doc });
  const device = { connectionId: "station", deviceId: "other" };
  rule.feedback = { device, propertyId: "run", running: true };
  rule.parameter = { device, propertyId: "pressure", target: "rpm", source: "direct", followMs: 0 };
  editor.execute(createSetRotationRuleCommand("device", rule));
  editor.execute(createClearNodeDeviceBindingCommand({ nodeId: "device" }));
  expect(editor.exportDocument().nodes[0]?.motion?.rotation).toEqual(rule);
  editor.setSelectedNodeIds(["device"]);
  editor.copySelectedNodes();
  expect(connectionUsage(editor.exportDocument(), "station").links).toMatchObject([
    { slot: "parameterUsage", fields: "pressure" },
    { slot: "feedbackUsage", fields: "run" },
  ]);
  expect(editor.pasteClipboard()).toMatchObject({ status: "changed" });
  expect(editor.exportDocument().nodes).toHaveLength(2);
  expect(collectRequiredBindingSources(editor.exportDocument())).toHaveLength(2);
  expect(
    editor.execute(createDeleteDataConnectionCommand({ connectionId: "station" })),
  ).toMatchObject({ domainError: { details: { bindingCount: 4 } } });
  editor.undo();
  editor.undo();
  editor.undo();
  expect(collectRequiredBindingSources(editor.exportDocument())).toEqual([]);
  editor.redo();
  expect(collectRequiredBindingSources(editor.exportDocument())).toHaveLength(2);
});

it("retains remote pressure when the local run condition loses its device", () => {
  const doc = setup().exportDocument();
  const node = doc.nodes[0]!;
  node.businessData.dataBindings = [];
  const parameter = {
    device: { connectionId: "station", deviceId: "gauge" },
    propertyId: "pressure",
    source: "direct",
    target: "rpm",
    followMs: 0,
  } as const;
  node.motion!.rotation!.parameter = parameter;
  const editor = createHeadlessEditor({ initialDocument: doc });
  editor.execute(
    createSetNodeDeviceBindingCommand({
      nodeId: "device",
      connectionId: "station",
      deviceId: "next",
      comparison: {
        previousConnectionId: "station",
        previous: source,
        target: { ...source, deviceId: "next", data: [] },
      },
    }),
  );
  expect(editor.exportDocument().nodes[0]?.motion?.rotation).toMatchObject({
    enabled: true,
    parameter,
  });
  editor.execute(createClearNodeDeviceBindingCommand({ nodeId: "device" }));
  expect(editor.exportDocument().nodes[0]?.motion?.rotation).toMatchObject({
    enabled: false,
    parameter,
  });
  expect(connectionUsage(editor.exportDocument(), "station").links).toMatchObject([
    { deviceId: "gauge", fields: "pressure" },
  ]);
  editor.undo();
  expect(editor.exportDocument().nodes[0]?.motion?.rotation?.enabled).toBe(true);
});

it("keeps the independent run indicator when unbinding local speed", () => {
  const doc = setup().exportDocument();
  const rotation = doc.nodes[0]!.motion!.rotation!;
  rotation.feedback = {
    ...rotation.feedback,
    device: { connectionId: "station", deviceId: "remote" },
  };
  rotation.parameter = { source: "direct", target: "rpm", propertyId: "speed", followMs: 0 };
  const editor = createHeadlessEditor({ initialDocument: doc });
  editor.execute(createClearNodeDeviceBindingCommand({ nodeId: "device" }));
  const saved = editor.exportDocument();
  expect(collectRequiredBindingSources(saved)).toEqual([
    { connectionId: "station", deviceId: "remote", propertyId: "runningStatus" },
  ]);
  expect(
    createHeadlessEditor({ initialDocument: saved }).exportDocument().nodes[0]?.motion?.rotation,
  ).toMatchObject({ enabled: true, parameter: rotation.parameter });
});

it("loads independent style and level inputs without a device or text", () => {
  const doc = setup().exportDocument();
  const node = doc.nodes[0]!;
  doc.dataSources.bindings = {};
  node.businessData.dataBindings = [];
  delete node.motion!.rotation;
  const device = { connectionId: "station", deviceId: "gauge" };
  node.motion!.styles![0]!.device = device;
  node.motion!.styles![0]!.fallback = { expired: "alert" };
  node.motion!.rangeFill = {
    device,
    fallback: { empty: { substitute: 12 } },
    enabled: true,
    kind: "level",
    min: 0,
    max: 100,
    amplitude: 1,
    speed: 1,
    unit: "%",
    propertyId: "pressure",
  };
  const saved = createHeadlessEditor({ initialDocument: doc }).exportDocument();
  expect(saved.nodes[0]?.motion).toMatchObject({
    rangeFill: { fallback: { empty: { substitute: 12 } } },
    styles: [{ fallback: { expired: "alert" } }],
  });
  expect(collectRequiredBindingSources(saved)).toEqual(
    expect.arrayContaining([
      { ...device, propertyId: "pressure" },
      { ...device, propertyId: "t" },
    ]),
  );
  expect(connectionUsage(saved, "station").links).toHaveLength(2);
  const live = projectDataSourceRuntimeValues({
    snapshot: saved,
    hostScopedBindingValues: [{ ...device, propertyId: "t", value: 42 }],
  });
  expect(
    evaluateStyleRules(saved.nodes[0]!.motion!.styles!, live.nodeBindingValues.device!).decisions,
  ).toContainEqual(expect.objectContaining({ id: "hot", reason: "won" }));
});

it("round trips per-input fallback choices as one undoable change", () => {
  const editor = setup();
  const node = editor.exportDocument().nodes[0]!;
  const rule = node.motion!.rotation!;
  const fallback = {
    feedback: { unmatched: "hold", empty: { substitute: 42 } },
    parameter: { expired: "restore", wrongType: "alert" },
  } as const;
  editor.execute(
    createSetRotationRuleCommand(node.id, {
      ...rule,
      parameter: { source: "direct", target: "rpm", propertyId: "speed", followMs: 0 },
      fallback,
    }),
  );
  editor.undo();
  expect(editor.exportDocument().nodes[0]?.motion?.rotation).toEqual(rule);
  editor.redo();
  const initialDocument = editor.exportDocument();
  expect(
    createHeadlessEditor({ initialDocument }).exportDocument().nodes[0]?.motion?.rotation?.fallback,
  ).toEqual(fallback);
  Object.assign(initialDocument.nodes[0]!.motion!.rotation!, {
    fallback: { parameter: { empty: { substitute: "fast" } } },
  });
  expect(() => createHeadlessEditor({ initialDocument })).toThrow();
});

it("round trips a nested gate as one undoable edit and rejects malformed ranges", () => {
  const editor = setup();
  const conditions: import("../../runtime/conditions").MotionCondition = {
    op: "not",
    children: [
      {
        device: { connectionId: "station", deviceId: "other" },
        propertyId: "heat",
        type: "number",
        op: "inside",
        values: [10, 20],
        openRight: true,
      },
    ],
  };
  const rule = { ...editor.exportDocument().nodes[0]!.motion!.rotation!, conditions };
  delete rule.feedback;
  editor.execute(createSetRotationRuleCommand("device", rule));
  expect(collectRequiredBindingSources(editor.exportDocument())).toContainEqual({
    connectionId: "station",
    deviceId: "other",
    propertyId: "heat",
  });
  editor.undo();
  expect(editor.exportDocument().nodes[0]?.motion?.rotation?.feedback?.running).toBe(42);
  editor.redo();
  const doc = editor.exportDocument();
  expect(
    createHeadlessEditor({ initialDocument: doc }).exportDocument().nodes[0]?.motion?.rotation
      ?.conditions,
  ).toEqual(conditions);
  doc.nodes[0]!.motion!.rotation!.conditions = {
    device: { connectionId: "station", deviceId: "other" },
    propertyId: "heat",
    type: "number",
    op: "inside",
    values: [20, 10],
  };
  expect(() => createHeadlessEditor({ initialDocument: doc })).toThrow();
});

it("protects the denominator across reopen and refuses executable expressions", () => {
  const doc = setup().exportDocument();
  doc.dataSources.connections.remote = {
    ...doc.dataSources.connections.station!,
    id: "remote",
    name: "Remote",
  };
  const rule = doc.nodes[0]!.motion!.rotation!;
  delete rule.feedback;
  rule.trigger = { mode: "continuous", enterMs: 3000, exitThreshold: 0.4 };
  const calculation = {
    expression: "A/B",
    unit: "kW",
    inputs: [
      { device: { connectionId: "remote", deviceId: "pump" }, propertyId: "rated", unit: "kW" },
    ],
  };
  rule.conditions = {
    op: "gt",
    type: "number",
    device: { connectionId: "station", deviceId: "pump" },
    propertyId: "actual",
    values: [0.5],
    calculation,
  };
  const editor = createHeadlessEditor({ initialDocument: doc });
  expect(editor.exportDocument().nodes[0]?.motion?.rotation?.conditions).toEqual(rule.conditions);
  expect(
    editor.execute(createDeleteDataConnectionCommand({ connectionId: "remote" })),
  ).toMatchObject({ status: "failed" });
  editor.execute(createSetRotationRuleCommand("device", null));
  expect(editor.exportDocument().nodes[0]?.motion?.rotation?.conditions).toBeUndefined();
  editor.undo();
  expect(editor.exportDocument().nodes[0]?.motion?.rotation?.trigger).toEqual(rule.trigger);
  const restored = editor.exportDocument().nodes[0]!.motion!.rotation!.conditions!;
  expect(
    evaluateCondition(restored, (x) => ({ value: x.propertyId === "actual" ? 60 : 80 })),
  ).toMatchObject({ value: 0.75, result: true });
  editor.redo();
  expect(editor.exportDocument().nodes[0]?.motion?.rotation?.conditions).toBeUndefined();
  rule.trigger.exitThreshold = 0.8;
  expect(() => createHeadlessEditor({ initialDocument: doc })).toThrow();
  rule.trigger.exitThreshold = 0.4;
  for (const expression of ["A/B; globalThis.injected=true", "A/Z", "A/B" + "+1".repeat(80)]) {
    calculation.expression = expression;
    expect(() => createHeadlessEditor({ initialDocument: doc })).toThrow(/calculation/);
  }
});
