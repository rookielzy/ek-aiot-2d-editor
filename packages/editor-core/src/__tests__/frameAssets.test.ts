import { it, expect } from "vitest";
import {
  createHeadlessEditor,
  createSetFrameAssetCommand,
  createAddNodeFromMaterialCommand,
  parseEditorDocumentJson,
  sampleFrame,
} from "../index";
import { fanImages } from "./bitmapFixture";
const asset = {
  types: ["front", "back", "wheel"],
  fps: 4,
  start: 0,
  end: 2,
  cycles: 2,
  direction: "reverse",
  stop: 1,
} as const;
it("round trips ordered references and rejects invalid or runtime data", () => {
  const editor = createHeadlessEditor(),
    material = fanImages[0]!;
  editor.setMaterials(fanImages);
  editor.execute(createAddNodeFromMaterialCommand({ material, dropWorld: { x: 0, y: 0 } }));
  editor.execute(createSetFrameAssetCommand(editor.exportDocument().nodes[0]!.id, asset));
  const saved = editor.exportDocument();
  expect(saved.nodes[0]?.frameAsset).toEqual(asset);
  expect(parseEditorDocumentJson(JSON.stringify(saved))).toMatchObject({ ok: true, value: saved });
  for (const patch of [
    { fps: 0 },
    { current: 2 },
    { types: Array(241).fill("back") },
    { end: 3 },
    { columns: 2 },
  ])
    expect(
      parseEditorDocumentJson(
        JSON.stringify(saved, (k, v) => (k === "frameAsset" ? { ...asset, ...patch } : v)),
      ).ok,
    ).toBe(false);
  editor.undo();
  expect(editor.exportDocument().nodes[0]?.frameAsset).toBeUndefined();
  editor.redo();
  expect(editor.exportDocument()).toEqual(saved);
});

it("seeks reverse, alternating and stopped frames without accumulating steps", () => {
  expect([0, 249, 250, 750, 1499, 1500].map((ms) => sampleFrame(asset, ms).index)).toEqual([
    2, 2, 1, 2, 0, 1,
  ]);
  expect(sampleFrame({ ...asset, direction: "alternate", stop: "hold" }, 1500)).toEqual({
    index: 0,
    done: true,
  });
});
