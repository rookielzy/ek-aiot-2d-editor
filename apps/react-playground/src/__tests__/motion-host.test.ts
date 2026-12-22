// @vitest-environment node
import { expect, it } from "vitest";
import {
  createHeadlessEditor,
  createSetMotionEventsCommand,
  checkMotionPublish,
  parseEditorDocumentJson,
} from "@ek-aiot/2d-editor-core";
import { createHostDocument, reviewPump, repairValve } from "../../../shared/motionHost";
import { stationFrames } from "../../../shared/station";

it("replays pump feedback without a canvas and repairs only the broken valve link", () => {
  const editor = createHeadlessEditor({ initialDocument: createHostDocument() });
  const doc = editor.exportDocument();
  expect(
    ["running", "stopped", "offline"].map((key) =>
      reviewPump(doc, stationFrames[key as keyof typeof stationFrames].values),
    ),
  ).toEqual(["running", "stopped", "empty"]);
  expect(checkMotionPublish(doc).issues).toContainEqual(
    expect.objectContaining({ nodeId: "valve", code: "target" }),
  );
  expect(editor.execute(createSetMotionEventsCommand("valve", repairValve(doc))).status).toBe(
    "changed",
  );
  expect(checkMotionPublish(editor.exportDocument()).issues).not.toContainEqual(
    expect.objectContaining({ nodeId: "valve", code: "target" }),
  );
  expect(editor.exportDocument().nodes.find((n) => n.id === "valve")?.motion?.events).toMatchObject(
    [
      { event: "click", sourceId: "pump" },
      { event: "host", name: "locate" },
    ],
  );

  const repaired = editor.exportDocument();
  editor.undo();
  expect(editor.exportDocument()).toEqual(doc);
  editor.redo();
  const parsed = parseEditorDocumentJson(JSON.stringify(editor.exportDocument()));
  if (!parsed.ok) throw Error(parsed.error);
  expect(parsed.value).toEqual(repaired);
});
