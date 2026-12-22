import { expect, it } from "vitest";
import {
  motionChoices,
  createSetSvgPartCommand,
  resolveImpeller,
  listMotionRules,
  ROTATION_FEEDBACK_LABELS,
  createRotationEditor,
  createHeadlessEditor,
  createSetRotationRuleCommand,
  createAddNodeFromMaterialCommand,
  parseEditorDocumentJson,
  inspectSvg,
} from "../index";

const grouped = `<svg viewBox="0 0 100 60">
<rect width="100" height="60"/>
<g id="shaft" transform="translate(30 20)"><path id="blade" d="M0 0L10 5H0Z"/></g>
<g><circle r="4"/></g>
</svg>`;

it("offers groups and named elements, keeping anonymous paths static until authored", () => {
  const draft = inspectSvg(grouped);
  expect(draft.candidates.map((c) => c.label)).toEqual(["#shaft", "#blade", "g[2]"]);
  expect(decodeURIComponent(draft.preview)).toContain('transform="translate(30 20)"');
  expect(inspectSvg('<svg><path d="M0 0H4"/></svg>').candidates).toEqual([]);
});

it("rejects active content, indirect references and excessive work at the offending location", () => {
  for (const [markup, reason] of [
    ["<script/>", /script/],
    ['<g onload="foo()"/>', /onload/],
    ['<image href="https://example.org/a"/>', /href/],
    ['<g fill="u&#114;l(//example.org/a)"/>', /fill/],
    ['<g style="fill:u\\72l(http://example.org)"/>', /style/],
    ['<animate attributeName="href"/>', /animate/],
    ["<g>".repeat(40) + "</g>".repeat(40), /depth/],
    ["<path/>".repeat(3000), /elements/],
  ] as const)
    expect(() => inspectSvg("<svg>\n" + markup + "</svg>")).toThrow(reason);
  expect(() => inspectSvg("<!DOCTYPE svg><svg/>")).toThrow(/DOCTYPE/);
  expect(() => inspectSvg('<svg width="60000" height="100"/>')).toThrow(/width/);
  expect(() => inspectSvg(" ".repeat(1024 * 1024 + 1))).toThrow(/bytes/);
});

it("keeps safe geometry as a static alternative for unsupported structures", () => {
  const draft = inspectSvg(
    '<svg><g id="motor" filter="url(#blur)"><rect width="5" height="5"/></g><filter id="blur"><feGaussianBlur/></filter></svg>',
  );
  expect(draft.candidates).toEqual([]);
  expect(draft.unsupported).toContain("filter");
  expect(decodeURIComponent(draft.preview)).toContain("<rect");
  expect(decodeURIComponent(draft.preview).includes("<filter")).toEqual(false);
});

it("only binds the confirmed layer, using a stable ID distinct from its name and SVG index", () => {
  const draft = inspectSvg(grouped);
  expect(draft.confirm("Pump").impeller).toBeUndefined();
  const material = draft.confirm("Pump", { index: 1, name: " Blade " });
  const part = material.impeller!;
  expect(part.svg?.name).toBe("Blade");
  expect(part.partId).not.toBe(draft.confirm("Pump", { index: 1, name: "Blade" }).impeller?.partId);
  expect(decodeURIComponent(part.svg!.rotor)).toContain("translate(30 20)");
  expect(decodeURIComponent(part.svg!.rotor)).not.toContain("<rect");
  expect(decodeURIComponent(part.svg!.before)).not.toContain("<path");
  expect(decodeURIComponent(part.svg!.after)).toContain("<circle");
  const editor = createHeadlessEditor();
  editor.setMaterials([material]);
  editor.execute(createAddNodeFromMaterialCommand({ material, dropWorld: { x: 80, y: 50 } }));
  const id = editor.exportDocument().nodes[0]!.id;
  const session = createRotationEditor(() => {});
  session.picker.start("svgRotation", id, undefined, undefined, part);
  const rule = session.rule(false)!;
  expect(rule.target).toEqual({ kind: "impeller", partId: part.partId, version: part.version });
  expect(editor.execute(createSetRotationRuleCommand(id, rule)).status).toBe("changed");
  const json = JSON.stringify(editor.exportDocument());
  expect(json).not.toContain("data:image");
  const parsed = parseEditorDocumentJson(json);
  if (!parsed.ok) throw new Error(parsed.error);
  expect(parsed.value.nodes[0]?.motion?.rotation?.target).toEqual(rule.target);
  editor.undo();
  expect(editor.exportDocument().nodes[0]?.motion).toBeUndefined();
  editor.redo();
  expect(editor.exportDocument()).toEqual(parsed.value);
});

it("offers SVG rotation by confirmed part, regardless of host material type", () => {
  const material = inspectSvg(grouped).confirm("Fan", { index: 0, name: "Rotor" });
  const part = material.impeller!;
  const choices = (type: string, impeller: typeof part) =>
    motionChoices(type, "", ROTATION_FEEDBACK_LABELS.en, impeller).flatMap((group) => group.items);
  expect(choices("host_fan", part)).toContain("svgRotation");
  expect(choices("svg_pump", { ...part, svg: undefined })).toContain("pump");
});

it("keeps invisible artwork hidden and composited groups indivisible", () => {
  const draft = inspectSvg(
    '<svg><g display="none" id="off"><rect width="50" height="20"/></g><rect id="spare" visibility="hidden"/><g id="fan" opacity=".5"><rect width="40" height="40"/><circle id="dot" r="20"/></g></svg>',
  );
  expect(draft.candidates).toEqual([{ label: "#fan" }]);
  expect(decodeURIComponent(draft.preview)).toContain('display="none"');
  expect(decodeURIComponent(draft.preview)).toContain('visibility="hidden"');
  expect(decodeURIComponent(draft.isolate(0))).toContain('id="dot"');
});

const flat =
  '<svg viewBox="0 0 100 60"><rect width="100" height="60"/><path d="M10 10H20V30Z"/><circle r="3"/><path d="M10 10V5H4Z"/></svg>';

it("groups anonymous paths with a portable identity tied to the original artwork", () => {
  const draft = inspectSvg(flat);
  expect(draft.layers.map((l) => l.label)).toEqual(["rect[1]", "path[1]", "circle[1]", "path[2]"]);
  const part = draft.define([1, 3], "Rotor");
  const renamed = draft.importPart(
    JSON.stringify({ ...part, name: "叶轮", pivotX: -10, propertyId: "run" }),
  );
  expect(renamed.partId).toBe(part.partId);
  const material = draft.confirm("Pump", renamed);
  expect(material.impeller).toMatchObject({
    pivotX: -10,
    feedback: { propertyId: "run" },
    svg: { name: "叶轮" },
  });
  expect(decodeURIComponent(material.impeller!.svg!.rotor)).not.toContain("circle");
  expect(() => inspectSvg(flat.replace("H20", "H22")).importPart(JSON.stringify(part))).toThrow();
  for (const layers of [[], [99], [1, 1]]) expect(() => draft.define(layers, "Rotor")).toThrow();
  expect(() => draft.importPart(JSON.stringify({ ...part, src: "bad" }))).toThrow();
});

it("applies an instance part and pending state once, preserving references through removal and repair", () => {
  const draft = inspectSvg(flat),
    material = draft.confirm("Pump");
  const editor = createHeadlessEditor();
  editor.setMaterials([material]);
  editor.execute(createAddNodeFromMaterialCommand({ material, dropWorld: { x: 80, y: 50 } }));
  const original = editor.exportDocument(),
    id = original.nodes[0]!.id;
  const part = {
    ...draft.define([1, 3], "Rotor"),
    propertyId: "run",
    initial: "pending" as const,
    pivotY: 125,
  };
  const apply = (value: typeof part | null) => editor.execute(createSetSvgPartCommand(id, value));
  expect(apply(part).status).toBe("changed");
  const saved = editor.exportDocument();
  expect(saved.nodes).toHaveLength(1);
  expect(saved.nodes[0]!.motion?.rotation).toMatchObject({
    enabled: false,
    feedback: { propertyId: "run" },
    pivotY: 125,
    target: { partId: part.partId },
  });
  const parsed = parseEditorDocumentJson(JSON.stringify(saved));
  if (!parsed.ok) throw new Error(parsed.error);
  expect(resolveImpeller(parsed.value.nodes[0], material)?.svg?.name).toBe("Rotor");
  editor.undo();
  expect(editor.exportDocument()).toEqual(original);
  editor.redo();
  expect(editor.exportDocument()).toEqual(saved);
  apply(null);
  expect(listMotionRules(editor.exportDocument(), [material])[0]?.status).toBe("error");
  apply({ ...part, name: "Renamed" });
  expect(editor.exportDocument().nodes[0]?.motion).toEqual(saved.nodes[0]?.motion);
  expect(listMotionRules(editor.exportDocument(), [material])[0]?.status).toBe("pending");
});

it("places an imported part's pending rule without auto-starting static artwork", () => {
  const draft = inspectSvg(flat);
  const part = { ...draft.define([1, 3], "Rotor"), initial: "pending" as const, propertyId: "run" };
  const editor = createHeadlessEditor();
  for (const effect of ["rotation", "static"] as const) {
    const material = draft.confirm("Pump", { ...part, effect });
    editor.execute(createAddNodeFromMaterialCommand({ material, dropWorld: { x: 10, y: 10 } }));
  }
  const [rotor, still] = editor.exportDocument().nodes;
  expect(rotor?.motion?.rotation).toMatchObject({
    enabled: false,
    target: { partId: part.partId },
    feedback: { propertyId: "run" },
  });
  expect(still?.motion).toBeUndefined();
});
