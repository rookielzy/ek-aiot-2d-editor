// @vitest-environment node
import { expect, it } from "vitest";
import {
  createHeadlessEditor,
  createSetCustomEffectCommand,
  collectRequiredBindingSources,
} from "../../index";
import { playbackDocument } from "../../__tests__/pipePlaybackFixture";
import { parseEditorDocumentJson } from "../../utils/editorDocumentCodec";
it("retains uninstalled versions and field references through history without executable payloads", () => {
  const editor = createHeadlessEditor({
    initialDocument: playbackDocument(createHeadlessEditor().exportDocument()),
  });
  const rule = {
    id: "host.wave",
    version: "1",
    params: { height: { propertyId: "level" }, speed: 3 },
  };
  expect(editor.execute(createSetCustomEffectCommand("device", rule)).status).toBe("changed");
  editor.undo();
  expect(editor.exportDocument().nodes[0]?.motion).toBeUndefined();
  editor.redo();
  const parsed = parseEditorDocumentJson(JSON.stringify(editor.exportDocument()));
  if (!parsed.ok) throw Error(parsed.error);
  expect(parsed.value.nodes[0]?.motion?.custom).toEqual(rule);
  expect(collectRequiredBindingSources(parsed.value)).toContainEqual({
    connectionId: "station",
    deviceId: "pump",
    propertyId: "level",
  });
  expect(
    parseEditorDocumentJson(
      JSON.stringify(parsed.value).replace('"host.wave"', '"host.wave","script":"run()"'),
    ).ok,
  ).toBe(false);
});
