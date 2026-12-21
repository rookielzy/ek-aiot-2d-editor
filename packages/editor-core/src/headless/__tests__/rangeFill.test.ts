// @vitest-environment node
import { collectRequiredBindingSources } from "../../runtime/requiredBindingKeys";
import { expect, it } from "vitest";
import {
  createHeadlessEditor,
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
