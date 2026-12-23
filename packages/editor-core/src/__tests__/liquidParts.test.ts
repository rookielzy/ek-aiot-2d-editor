import { it, expect } from "vitest";
import { createHeadlessEditor, createSetRangeFillCommand, parseEditorDocumentJson } from "../index";
import { playbackDocument } from "./pipePlaybackFixture";

it.each(["rect", "svg_vessel", "custom_tank"])(
  "round trips local clips, restores them with history and reports the cycle on %s",
  (type) => {
    const initialDocument = playbackDocument(createHeadlessEditor().exportDocument());
    initialDocument.nodes[0]!.type = type;
    const editor = createHeadlessEditor({ initialDocument });
    const fill = {
      kind: "level",
      enabled: true,
      propertyId: "v",
      unit: "%",
      min: 0,
      max: 100,
      amplitude: 3,
      speed: 1,
    } as const;
    const parts = {
      wave: { kind: "path", data: "M0 0 H100 L50 100 Z" },
      glass: { kind: "part", data: "wave", hidden: true },
    } as const;
    expect(editor.execute(createSetRangeFillCommand("device", { ...fill, parts }))).toMatchObject({
      status: "changed",
    });
    const saved = editor.exportDocument();
    expect(parseEditorDocumentJson(JSON.stringify(saved))).toMatchObject({
      ok: true,
      value: saved,
    });
    editor.execute(createSetRangeFillCommand("device", fill));
    editor.undo();
    expect(editor.exportDocument()).toEqual(saved);
    editor.redo();
    expect(editor.exportDocument().nodes[0]?.motion?.rangeFill).toEqual(fill);
    const parse = (wave: object) =>
      parseEditorDocumentJson(
        JSON.stringify(saved).replace(JSON.stringify(parts.wave), JSON.stringify(wave)),
      );
    expect(parse({ kind: "path", data: "M4 nope" }).ok).toBe(false);
    const cycle = parse({ kind: "part", data: "glass" });
    expect(cycle.ok).toBe(false);
    expect(JSON.stringify(cycle)).toContain("wave → glass → wave");
  },
);
