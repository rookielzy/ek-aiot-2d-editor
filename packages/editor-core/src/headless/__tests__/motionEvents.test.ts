// @vitest-environment node
import { expect, it } from "vitest";
import { createHeadlessEditor, createSetMotionEventsCommand } from "../../headless";
import { playbackDocument } from "../../__tests__/pipePlaybackFixture";
import { parseEditorDocumentJson } from "../../utils/editorDocumentCodec";

it("reopens targeted events after undo and redo and rejects unsafe limits", () => {
  const editor = createHeadlessEditor({
    initialDocument: playbackDocument(createHeadlessEditor().exportDocument()),
  });
  const rules = [
    { id: "highlight", event: "click", sourceId: "measured", color: "#123456" },
  ] as const;
  expect(editor.execute(createSetMotionEventsCommand("device", rules)).status).toBe("changed");
  editor.undo();
  expect(editor.exportDocument().nodes[0]?.motion?.events).toBeUndefined();
  editor.redo();
  const json = JSON.stringify(editor.exportDocument());
  const result = parseEditorDocumentJson(json);
  expect(result.ok && result.value.nodes[0]?.motion?.events).toEqual(rules);
  expect(parseEditorDocumentJson(json.replace('"highlight"', '"highlight","limit":99')).ok).toBe(
    false,
  );
});
