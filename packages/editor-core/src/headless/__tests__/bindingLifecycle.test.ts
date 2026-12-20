// @vitest-environment node
import { expect, it } from "vitest";
import {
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
