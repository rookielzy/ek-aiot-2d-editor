import { it, expect, vi } from "vitest";
import {
  prepareMaterialRelease,
  createAdoptMaterialCommand,
  compareMaterialVersions,
  createHeadlessEditor,
  createAddNodeFromMaterialCommand,
  createSetRotationRuleCommand,
  checkMotionPublish,
  parseEditorDocumentJson,
  type MaterialItem,
} from "../index";
import { fanImages } from "./bitmapFixture";
const fan: MaterialItem = {
  ...fanImages[0]!,
  impeller: { partId: "wheel", version: "1", pivotX: 50, pivotY: 50, radius: 30 },
};
function setup() {
  const editor = createHeadlessEditor();
  for (let i = 0; i < 3; i++)
    editor.execute(
      createAddNodeFromMaterialCommand({ material: fan, dropWorld: { x: i * 100, y: 0 } }),
    );
  const id = editor.exportDocument().nodes[0]!.id;
  editor.execute(
    createSetRotationRuleCommand(id, {
      target: { kind: "impeller", partId: "wheel", version: "1" },
      enabled: false,
      feedback: {},
      pivotX: 37,
      pivotY: 50,
      direction: "clockwise",
      rpm: 30,
    }),
  );
  return editor;
}
it("previews the family and checks permission again before publishing without changing instances", () => {
  const editor = setup(),
    doc = editor.exportDocument(),
    save = vi.fn();
  const plan = prepareMaterialRelease(doc.nodes, doc.nodes[0]!, [fan], "fan", "2", "Fan II");
  expect(plan.affected).toHaveLength(3);
  expect(plan.publish({ canPublish: () => false, save })).toBe(false);
  expect(save).not.toHaveBeenCalled();
  expect(plan.publish({ canPublish: () => true, save })).toBe(true);
  expect(save.mock.calls[0]?.[0]).toMatchObject({
    type: "@release/fan/2",
    impeller: { pivotX: 37 },
  });
  expect(editor.exportDocument()).toEqual(doc);
});
it("repairs a replaced part explicitly and restores the old version without touching siblings", () => {
  const editor = setup(),
    before = editor.exportDocument(),
    node = before.nodes[0]!;
  const next = {
    ...fan,
    type: "@release/fan/2",
    impeller: { ...fan.impeller!, partId: "other", version: "2" },
  };
  const catalog = [fan, next];
  expect(compareMaterialVersions(node, catalog, next.type)).toMatchObject({
    removed: ["wheel"],
    added: ["other"],
    repair: "other",
    overrides: ["pivot"],
  });
  expect(() => createAdoptMaterialCommand(node, catalog, next.type)).toThrow();
  expect(
    editor.execute(createAdoptMaterialCommand(node, catalog, next.type, "other")),
  ).toMatchObject({ status: "changed" });
  const saved = editor.exportDocument();
  expect(saved.nodes[0]).toMatchObject({
    type: next.type,
    motion: { rotation: { target: { partId: "other", version: "2" }, pivotX: 37 } },
  });
  expect(parseEditorDocumentJson(JSON.stringify(saved))).toMatchObject({ ok: true, value: saved });
  expect(checkMotionPublish(saved, { materials: [fan] }).issues).toContainEqual(
    expect.objectContaining({ code: "target", nodeId: node.id, detail: next.type }),
  );
  editor.undo();
  expect(editor.exportDocument()).toEqual(before);
  editor.redo();
  editor.execute(createAdoptMaterialCommand(saved.nodes[0]!, catalog, fan.type, "wheel"));
  expect(editor.exportDocument()).toEqual(before);
});
