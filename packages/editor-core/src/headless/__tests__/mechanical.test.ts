// @vitest-environment node
import { collectRequiredBindingSources } from "../../runtime/requiredBindingKeys";
import { expect, it } from "vitest";
import {
  createHeadlessEditor,
  createSetMechanicalCommand,
  createClearNodeDeviceBindingCommand,
} from "../../headless";
import { playbackDocument } from "../../__tests__/pipePlaybackFixture";
import { parseEditorDocumentJson } from "../../utils/editorDocumentCodec";

it("persists belt feedback, rejects invalid scales and disables on unbind", () => {
  const editor = createHeadlessEditor({
    initialDocument: playbackDocument(createHeadlessEditor().exportDocument()),
  });
  const rule = {
    kind: "belt" as const,
    enabled: true,
    propertyId: "run",
    speedPropertyId: "velocity",
    spacing: 20,
    speed: 40,
    reverse: false,
    axis: "x" as const,
    texture: "bars" as const,
  };
  expect(editor.execute(createSetMechanicalCommand("device", rule)).status).toBe("changed");
  editor.undo();
  expect(editor.exportDocument().nodes[0]?.motion?.mechanical).toBeUndefined();
  editor.redo();
  const parsed = parseEditorDocumentJson(JSON.stringify(editor.exportDocument()));
  if (!parsed.ok) throw Error(parsed.error);
  expect(collectRequiredBindingSources(parsed.value)).toContainEqual({
    connectionId: "station",
    deviceId: "pump",
    propertyId: "velocity",
  });
  expect(parsed.value.nodes[0]?.motion?.mechanical).toEqual(rule);
  expect(editor.execute(createSetMechanicalCommand("device", { ...rule, spacing: 0 })).status).toBe(
    "failed",
  );
  editor.execute(createClearNodeDeviceBindingCommand({ nodeId: "device" }));
  expect(editor.exportDocument().nodes[0]?.motion?.mechanical?.enabled).toBe(false);
});
