// @vitest-environment node
import { expect, it } from "vitest";
import {
  createHeadlessEditor,
  registerMotionEffect,
  resolveEffect,
  createSetCustomEffectCommand,
  collectRequiredBindingSources,
} from "../../index";
import { playbackDocument } from "../../__tests__/pipePlaybackFixture";
import { parseEditorDocumentJson } from "../../utils/editorDocumentCodec";
it("retains uninstalled versions and field references through history without executable payloads", () => {
  const editor = createHeadlessEditor({
    initialDocument: playbackDocument(createHeadlessEditor().exportDocument()),
  });
  const rule = {
    id: "host.wave",
    version: "1",
    params: { height: { propertyId: "level" }, speed: 3 },
  };
  expect(editor.execute(createSetCustomEffectCommand("device", rule)).status).toBe("changed");
  editor.undo();
  expect(editor.exportDocument().nodes[0]?.motion).toBeUndefined();
  editor.redo();
  const parsed = parseEditorDocumentJson(JSON.stringify(editor.exportDocument()));
  if (!parsed.ok) throw Error(parsed.error);
  expect(parsed.value.nodes[0]?.motion?.custom).toEqual(rule);
  expect(collectRequiredBindingSources(parsed.value)).toContainEqual({
    connectionId: "station",
    deviceId: "pump",
    propertyId: "level",
  });
  expect(
    parseEditorDocumentJson(
      JSON.stringify(parsed.value).replace('"host.wave"', '"host.wave","script":"run()"'),
    ).ok,
  ).toBe(false);
});

it("validates declared ranges, targets and bindability before calling the host", () => {
  const field = { key: "rpm", label: "RPM", initial: 2, min: 0, max: 5 };
  const def = {
    id: "fan",
    version: "1",
    label: "Fan",
    targets: ["rect"],
    fields: [field],
    create: () => {
      throw Error("unexpected player");
    },
    staticFrame: () => "",
  };
  expect(() => registerMotionEffect({ ...def, fields: [field, field] })).toThrow();
  expect(() => registerMotionEffect({ ...def, fields: [{ ...field, initial: 10 }] })).toThrow();
  const off = registerMotionEffect(def);
  try {
    const rule = { id: "fan", version: "1", params: { rpm: 2 } };
    expect(resolveEffect(rule, "pipe_path", () => 1)).toBe("wrongTarget");
    expect(resolveEffect({ ...rule, params: { rpm: { propertyId: "t" } } }, "rect", () => 1)).toBe(
      "invalidEffect",
    );
    expect(resolveEffect({ ...rule, params: { rpm: -1 } }, "rect", () => 1)).toBe("invalidEffect");
    expect(resolveEffect(rule, "rect", () => 1)).toMatchObject({ values: { rpm: 2 } });
  } finally {
    off();
  }
});
