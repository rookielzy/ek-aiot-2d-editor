// @vitest-environment node
import { expect, it } from "vitest";
import {
  createHeadlessEditor,
  createSetCanvasPurposeCommand,
  createSetRotationRuleCommand,
} from "../../headless";
import { parseEditorDocumentJson } from "../../utils/editorDocumentCodec";
import { evaluateRotation } from "../../runtime/rotation";
import { device } from "../../__tests__/pipePlaybackFixture";

const rotation = {
  enabled: true,
  direction: "counterclockwise",
  rpm: 15,
  pivotX: 25,
  pivotY: 75,
} as const;

function setup() {
  const initialDocument = createHeadlessEditor().exportDocument();
  initialDocument.nodes = [device()];
  return createHeadlessEditor({ initialDocument });
}

it("reopens the canvas purpose and rectangle rotation through enable, delete and history", () => {
  const editor = setup();
  const reopen = () => {
    const parsed = parseEditorDocumentJson(JSON.stringify(editor.exportDocument()));
    if (!parsed.ok) throw new Error(parsed.error);
    return createHeadlessEditor({ initialDocument: parsed.value }).getSnapshot().document;
  };
  editor.execute(createSetCanvasPurposeCommand("process"));
  editor.execute(createSetRotationRuleCommand("device", rotation));
  expect(reopen().canvas.motion?.purpose).toBe("process");
  expect(reopen().nodes[0]?.motion?.rotation).toEqual(rotation);
  editor.execute(createSetRotationRuleCommand("device", { ...rotation, enabled: false }));
  expect(reopen().nodes[0]?.motion?.rotation.enabled).toBe(false);
  editor.execute(createSetRotationRuleCommand("device", null));
  expect(reopen().nodes[0]?.motion).toBeUndefined();
  editor.undo();
  expect(reopen().nodes[0]?.motion?.rotation.enabled).toBe(false);
  editor.undo();
  expect(reopen().nodes[0]?.motion?.rotation).toEqual(rotation);
  editor.redo();
  editor.redo();
  expect(reopen().nodes[0]?.motion).toBeUndefined();
});

it("plays only explicit process illustrations, relative to the design angle, with zero rpm static", () => {
  const editor = setup();
  const sample = () => {
    const { canvas, nodes } = editor.getSnapshot().document;
    return evaluateRotation(canvas, nodes[0]!, 1);
  };
  editor.execute(createSetRotationRuleCommand("device", rotation));
  expect(sample()).toBeNull();
  editor.execute(createSetCanvasPurposeCommand("process"));
  expect(sample()).toEqual({ degrees: -90, pivotX: 25, pivotY: 45 });
  editor.execute(
    createSetRotationRuleCommand("device", { ...rotation, direction: "clockwise", rpm: 30 }),
  );
  expect(sample()?.degrees).toBe(180);
  editor.execute(createSetRotationRuleCommand("device", { ...rotation, rpm: 0 }));
  expect(sample()?.degrees).toBe(0);
  editor.execute(createSetRotationRuleCommand("device", { ...rotation, enabled: false }));
  expect(sample()).toBeNull();
  expect(editor.getSnapshot().document.nodes[0]?.visual.rotation).toBe(90);
});

it("rejects malformed or unknown motion without introducing a history entry", () => {
  const editor = setup();
  const before = editor.getSnapshot();
  for (const patch of [{ rpm: -1 }, { pivotY: 101 }, { pivotX: -1 }, { future: true }]) {
    const rule = { ...rotation, ...patch };
    expect(editor.execute(createSetRotationRuleCommand("device", rule)).status).toBe("failed");
    const input = editor.exportDocument();
    input.nodes[0]!.motion = { rotation: rule };
    expect(parseEditorDocumentJson(JSON.stringify(input)).ok).toBe(false);
  }
  expect(editor.getSnapshot()).toBe(before);
});

it("ignores lookalike motion fields when upgrading v5", () => {
  const doc = setup().exportDocument();
  doc.canvas.motion = { purpose: "process" };
  doc.nodes[0]!.motion = { rotation };
  const parsed = parseEditorDocumentJson(JSON.stringify({ ...doc, schemaVersion: 5 }));
  expect(parsed).toEqual({ ok: true, value: setup().exportDocument() });
});
