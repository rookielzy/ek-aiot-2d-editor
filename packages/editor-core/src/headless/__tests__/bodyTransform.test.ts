// @vitest-environment node
import { expect, it } from "vitest";
import {
  createHeadlessEditor,
  createSetBodyTransformCommand,
  createSetRotationRuleCommand,
} from "../../headless";
import { device } from "../../__tests__/pipePlaybackFixture";
import { parseEditorDocumentJson } from "../../utils/editorDocumentCodec";

const fade = {
  kind: "opacity",
  enabled: true,
  target: "whole",
  periodMs: 2000,
  alternate: true,
  min: 0.2,
  max: 1,
} as const;
it("persists independent whole-object fades through undo, redo and v6 reopen", () => {
  const initialDocument = createHeadlessEditor().exportDocument();
  initialDocument.nodes = [device()];
  const editor = createHeadlessEditor({ initialDocument });
  const save = (min: number) =>
    editor.execute(createSetBodyTransformCommand("device", { ...fade, min }));
  save(0.2);
  editor.undo();
  expect(editor.exportDocument().nodes[0]?.motion).toBeUndefined();
  editor.redo();
  editor.execute(createSetRotationRuleCommand("device", null));
  const parsed = parseEditorDocumentJson(JSON.stringify(editor.exportDocument()));
  if (!parsed.ok) throw new Error(parsed.error);
  expect(parsed.value.nodes[0]?.motion).toEqual({ transform: fade });
  expect(save(-1).status).toBe("failed");
});
