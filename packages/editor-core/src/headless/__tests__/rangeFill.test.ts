// @vitest-environment node
import { collectRequiredBindingSources } from "../../runtime/requiredBindingKeys";
import { expect, it } from "vitest";
import {
  createHeadlessEditor,
  createUpdateNodeDataBindingCommand,
  createRemoveNodeDataBindingCommand,
  createSetRangeFillCommand,
  createClearNodeDeviceBindingCommand,
} from "../../headless";
import { playbackDocument } from "../../__tests__/pipePlaybackFixture";
import { parseEditorDocumentJson } from "../../utils/editorDocumentCodec";

it("persists volume feedback, rejects invalid scales and disables on unbind", () => {
  const editor = createHeadlessEditor({
    initialDocument: playbackDocument(createHeadlessEditor().exportDocument()),
  });
  const rule = {
    kind: "volume" as const,
    enabled: true,
    propertyId: "volume",
    min: 0,
    max: 100,
    unit: "%",
    amplitude: 3,
    speed: 1,
  };
  expect(editor.execute(createSetRangeFillCommand("device", rule)).status).toBe("changed");
  editor.undo();
  expect(editor.exportDocument().nodes[0]?.motion?.rangeFill).toBeUndefined();
  editor.redo();
  const parsed = parseEditorDocumentJson(JSON.stringify(editor.exportDocument()));
  if (!parsed.ok) throw Error(parsed.error);
  expect(collectRequiredBindingSources(parsed.value)).toContainEqual({
    connectionId: "station",
    deviceId: "pump",
    propertyId: "volume",
  });
  expect(parsed.value.nodes[0]?.motion?.rangeFill).toEqual(rule);
  expect(editor.execute(createSetRangeFillCommand("device", { ...rule, max: 0 })).status).toBe(
    "failed",
  );
  editor.execute(createClearNodeDeviceBindingCommand({ nodeId: "device" }));
  expect(editor.exportDocument().nodes[0]?.motion?.rangeFill?.enabled).toBe(false);
});

it("retains the meter point identity through rename, deletion, undo and reopen", () => {
  const initialDocument = playbackDocument(createHeadlessEditor().exportDocument());
  const node = initialDocument.nodes[0]!;
  node.type = "thermo_hygrometer";
  const editor = createHeadlessEditor({ initialDocument });
  const rule = {
    kind: "meter" as const,
    enabled: true,
    propertyId: "t",
    min: -10,
    max: 50,
    unit: "°C",
    startAngle: 135,
    endAngle: 405,
    precision: 1,
    durationMs: 250,
    pointId: "temp",
    bold: true,
    rollMs: 200,
  };
  expect(editor.execute(createSetRangeFillCommand("device", rule)).status).toBe("changed");
  expect(
    editor.execute(createSetRangeFillCommand("device", { ...rule, endAngle: 500 })).status,
  ).toBe("failed");
  const binding = { ...node.businessData.dataBindings[0]!, propertyName: "Outlet" };
  expect(
    editor.execute(createUpdateNodeDataBindingCommand({ nodeId: "device", binding })).status,
  ).toBe("changed");
  editor.execute(createRemoveNodeDataBindingCommand({ nodeId: "device", bindingId: "temp" }));
  expect(editor.exportDocument().nodes[0]?.businessData.dataBindings).toEqual([]);
  expect(editor.exportDocument().nodes[0]?.motion?.rangeFill).toEqual(rule);
  editor.undo();
  const parsed = parseEditorDocumentJson(JSON.stringify(editor.exportDocument()));
  if (!parsed.ok) throw Error(parsed.error);
  expect(parsed.value.nodes[0]?.businessData.dataBindings[0]?.propertyName).toBe("Outlet");
  expect(parsed.value.nodes[0]?.motion?.rangeFill).toEqual(rule);
});
