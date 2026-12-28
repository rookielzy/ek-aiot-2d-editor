import { it, expect, vi } from "vitest";
import {
  resolveImpeller,
  createSetBitmapLayersCommand,
  inspectSvg,
  prepareMaterialRelease,
  prepareMaterialReleasePreview,
  createAdoptMaterialCommand,
  createBatchAdoptMaterialCommand,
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

it("forks a layered fan with its own pivot and no device binding", () => {
  const editor = createHeadlessEditor();
  editor.execute(
    createAddNodeFromMaterialCommand({ material: fanImages[0]!, dropWorld: { x: 0, y: 0 } }),
  );
  const id = editor.exportDocument().nodes[0]!.id;
  editor.execute(
    createSetBitmapLayersCommand(id, [
      { role: "base", type: "back", visible: true, opacity: 1 },
      { role: "blade", type: "wheel", visible: true, opacity: 1 },
      { role: "cover", type: "front", visible: true, opacity: 1 },
    ]),
  );
  editor.execute(
    createSetRotationRuleCommand(id, {
      target: { kind: "impeller", partId: "bitmap-blade", version: "1" },
      feedback: {},
      enabled: false,
      pivotX: 24,
      pivotY: 51,
      rpm: 30,
      direction: "clockwise",
    }),
  );
  const { nodes } = editor.exportDocument();
  const fork = prepareMaterialRelease(nodes, nodes[0]!, fanImages, "personal", "1", "My fan");
  expect(
    fork.publish({
      canPublish: () => false,
      save(material) {
        editor.execute(createAddNodeFromMaterialCommand({ material, dropWorld: { x: 5, y: 5 } }));
        const added = editor.exportDocument().nodes[1]!;
        expect(added.bitmapLayers).toEqual(nodes[0]!.bitmapLayers);
        expect(resolveImpeller(added, material)).toMatchObject({ pivotX: 24, pivotY: 51 });
        expect(added.businessData.dataBindings).toEqual([]);
      },
    }),
  ).toBe(true);
});

it("distinguishes a renamed SVG part from a same-name replacement", () => {
  const svg = inspectSvg('<svg viewBox="0 0 30 30"><path id="wheel" d="M0 0L10 5H0Z"/></svg>');
  const source = svg.confirm("Fan", { index: 0, name: "Wheel" });
  const definition = source.impeller!.svg!.definition!;
  const rename = {
    ...svg.confirm("Fan", { ...definition, layers: [...definition.layers], name: "Rotor" }),
    type: "@release/" + source.type + "/2",
  };
  const replacement = {
    ...svg.confirm("Fan", { index: 0, name: "Wheel" }),
    type: "@release/" + source.type + "/3",
  };
  const node = { ...setup().exportDocument().nodes[0]!, type: source.type };
  const catalog = [source, rename, replacement];
  expect(compareMaterialVersions(node, catalog, rename.type).renamed).toEqual([
    definition.partId + " · Wheel → Rotor",
  ]);
  expect(compareMaterialVersions(node, catalog, replacement.type)).toMatchObject({
    added: [replacement.impeller!.partId],
    removed: [definition.partId],
    renamed: [],
  });
});

it("requires a live confirmation and rechecks permission before publishing a release", () => {
  const { nodes } = setup().exportDocument();
  let allowed = true;
  const save = vi.fn();
  const host = { canPublish: () => allowed, save };
  const preview = prepareMaterialReleasePreview(nodes, nodes[0]!, [fan], host, {
    family: "fan",
    version: "2",
    name: fan.name,
    fork: false,
  });
  expect(preview.ok).toBe(true);
  if (!preview.ok) throw new Error("Expected preview to succeed");
  expect(preview.plan.affected).toHaveLength(3);
  allowed = false;
  expect(preview.plan.publish(host)).toBe(false);
  expect(save).not.toHaveBeenCalled();
});

it("batches multi-instance material upgrades atomically with explicit relink and single undo", () => {
  const editor = setup();
  const before = editor.exportDocument();
  const next: MaterialItem = {
    ...fan,
    type: "@release/fan/2",
    impeller: { ...fan.impeller!, partId: "other", version: "2" },
  };
  const catalog = [fan, next];
  const targetIds = before.nodes.map((node) => node.id);
  expect(() =>
    createBatchAdoptMaterialCommand(
      before.nodes,
      targetIds.map((nodeId) => ({ nodeId })),
      catalog,
      next.type,
    ),
  ).toThrow();
  expect(
    editor.execute(
      createBatchAdoptMaterialCommand(
        before.nodes,
        [
          { nodeId: targetIds[0]!, repair: "other" },
          { nodeId: targetIds[1]! },
          { nodeId: targetIds[2]! },
        ],
        catalog,
        next.type,
      ),
    ),
  ).toMatchObject({ status: "changed" });
  expect(editor.exportDocument().nodes.every((node) => node.type === next.type)).toBe(true);
  editor.undo();
  expect(editor.exportDocument()).toEqual(before);
});
