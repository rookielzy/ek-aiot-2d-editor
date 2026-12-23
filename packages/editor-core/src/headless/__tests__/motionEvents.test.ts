// @vitest-environment node
import { expect, it } from "vitest";
import {
  createHeadlessEditor,
  createSetMotionEventsCommand,
  createDeleteNodesCommand,
  createPasteNodesCommand,
  listMotionRules,
} from "../../headless";
import { playbackDocument } from "../../__tests__/pipePlaybackFixture";
import { parseEditorDocumentJson } from "../../utils/editorDocumentCodec";

it("reopens targeted events after undo and redo and rejects unsafe limits", () => {
  const editor = createHeadlessEditor({
    initialDocument: playbackDocument(createHeadlessEditor().exportDocument()),
  });
  const rules = [
    { id: "highlight", event: "click", sourceId: "measured", color: "#123456" },
    {
      id: "arrival",
      event: "scene-enter",
      effect: "transition",
      color: "#ffffff",
      delayMs: 200,
      slideX: 40,
      scale: 0.5,
    },
    {
      id: "shine",
      event: "scene-exit",
      effect: "sweep",
      color: "#ffffff",
      intensity: 0.6,
      width: 24,
      angle: 45,
    },
  ] as const;
  expect(editor.execute(createSetMotionEventsCommand("device", rules)).status).toBe("changed");
  editor.undo();
  expect(editor.exportDocument().nodes[0]?.motion?.events).toBeUndefined();
  editor.redo();
  const json = JSON.stringify(editor.exportDocument());
  const result = parseEditorDocumentJson(json);
  expect(result.ok && result.value.nodes[0]?.motion?.events).toEqual(rules);
  expect(parseEditorDocumentJson(json.replace('"intensity":0.6', '"intensity":2')).ok).toBe(false);
  expect(parseEditorDocumentJson(json.replace('"scene-enter"', '"click"')).ok).toBe(false);
  expect(parseEditorDocumentJson(json.replace('"highlight"', '"highlight","limit":99')).ok).toBe(
    false,
  );
});

it("routes a pasted group to its own event source and reports retained external IDs", () => {
  const doc = playbackDocument(createHeadlessEditor().exportDocument());
  doc.nodes[0]!.motion = {
    events: [
      { id: "highlight", event: "click", sourceId: "measured", color: "#123456" },
      { id: "outside", event: "click", sourceId: "other", color: "#123456" },
    ],
  };
  const editor = createHeadlessEditor({ initialDocument: doc });
  editor.setSelectedNodeIds(["device", "measured"]);
  editor.copySelectedNodes();
  const paste = editor.pasteClipboard();
  expect(paste.status).toBe("changed");
  const copies = editor.exportDocument().nodes.slice(2);
  const events = copies.find((n) => n.motion)!.motion!.events!;
  expect(events[0]?.sourceId).toBe(copies.find((n) => !n.motion)!.id);
  expect(events[1]?.sourceId).toBe("other");
  expect(paste).toMatchObject({
    output: {
      externalMotionSourceIds: ["other"],
      missingMotionSourceIds: ["other"],
      copiedBoundDeviceIds: ["pump"],
    },
  });
});

it("keeps missing lifecycle references repairable through deletion, undo and foreign paste", () => {
  const doc = playbackDocument(createHeadlessEditor().exportDocument());
  const rule = {
    id: "follow",
    event: "complete",
    sourceId: "measured",
    sourceRuleId: "start",
    color: "#123456",
  } as const;
  doc.nodes[0]!.motion = { events: [rule] };
  doc.nodes[1] = {
    ...doc.nodes[1]!,
    motion: { events: [{ id: "start", event: "click", color: "#abcdef" }] },
  };
  const editor = createHeadlessEditor({ initialDocument: doc });
  const original = editor.exportDocument();
  editor.setSelectedNodeIds(["device"]);
  editor.copySelectedNodes();
  const clipboard = editor.getSnapshot().session.clipboard;
  editor.execute(createDeleteNodesCommand({ targetIds: ["measured"] }));
  expect(editor.exportDocument().nodes[0]?.motion?.events).toEqual([rule]);
  expect(listMotionRules(editor.exportDocument())[0]?.status).toBe("error");
  editor.undo();
  expect(editor.exportDocument()).toEqual(original);
  const foreign = editor.exportDocument();
  foreign.nodes[1]!.id = "same-name";
  const other = createHeadlessEditor({ initialDocument: foreign });
  expect(other.execute(createPasteNodesCommand(clipboard)).status).toBe("changed");
  const pasted = other.exportDocument();
  expect(pasted.nodes.slice(0, 2)).toEqual(foreign.nodes);
  expect(listMotionRules(pasted).find((r) => r.nodeId === pasted.nodes[2]!.id)?.status).toBe(
    "error",
  );
});
