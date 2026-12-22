import { it, expect } from "vitest";
import {
  listMotionRules,
  createHeadlessEditor,
  createSetBitmapLayersCommand,
  createAddNodeFromMaterialCommand,
  parseEditorDocumentJson,
  MaterialCategory,
  resolveImpeller,
  createSetRotationRuleCommand,
} from "../index";
it("retains the blade target through replacement, undo and reopening a missing layer", () => {
  const material = {
    type: "fan",
    name: "Fan",
    category: MaterialCategory.HVAC,
    thumbnail: "",
    defaultVisual: { width: 80, height: 80, renderType: "image" as const, src: "fan.png" },
  };
  const editor = createHeadlessEditor();
  editor.setMaterials([material]);
  editor.execute(createAddNodeFromMaterialCommand({ material, dropWorld: { x: 10, y: 20 } }));
  const id = editor.exportDocument().nodes[0]!.id;
  const layers = [
    { role: "base", type: "base", opacity: 1, visible: true },
    { role: "blade", type: "blade", opacity: 0.5, visible: true },
    { role: "cover", type: "cover", opacity: 1, visible: false },
  ] as const;
  editor.execute(createSetBitmapLayersCommand(id, layers));
  const part = resolveImpeller(editor.exportDocument().nodes[0], material)!;
  expect(part.partId).toBe("bitmap-blade");
  const rule = {
    enabled: false,
    feedback: {},
    rpm: 30,
    direction: "clockwise",
    pivotX: 22,
    pivotY: 44,
    target: { kind: "impeller", partId: part.partId, version: part.version },
  } as const;
  expect(editor.execute(createSetRotationRuleCommand(id, rule)).status).toBe("changed");
  const before = editor.exportDocument();
  editor.execute(
    createSetBitmapLayersCommand(id, [layers[2], { ...layers[1], type: "missing" }, layers[0]]),
  );
  const saved = editor.exportDocument();
  expect(saved.nodes[0]?.motion?.rotation).toEqual(rule);
  expect(saved.nodes[0]?.bitmapLayers?.[0]).toEqual(layers[2]);
  expect(parseEditorDocumentJson(JSON.stringify(saved))).toMatchObject({ ok: true, value: saved });
  expect(listMotionRules(saved, [material])[0]?.status).toBe("error");
  expect(
    parseEditorDocumentJson(JSON.stringify(saved).replace('"type":"missing"', '"type":"base"')).ok,
  ).toBe(false);
  editor.undo();
  expect(editor.exportDocument()).toEqual(before);
  editor.redo();
  expect(editor.exportDocument()).toEqual(saved);
  expect(
    parseEditorDocumentJson(JSON.stringify(saved).replace('"opacity":0.5', '"opacity":2')).ok,
  ).toBe(false);
});
