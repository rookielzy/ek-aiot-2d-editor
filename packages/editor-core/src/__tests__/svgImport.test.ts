import { expect, it } from "vitest";
import {
  motionChoices,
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
