// @vitest-environment node
import { ROTATION_FEEDBACK_LABELS } from "../../runtime/rotation";
import { deviceStates, chillerStates, evaluateStyleRules } from "../../runtime/styleRules";
import { expect, it } from "vitest";
import {
  createHeadlessEditor,
  createSetStyleRulesCommand,
  createClearNodeDeviceBindingCommand,
} from "../../headless";
import { playbackDocument } from "../../__tests__/pipePlaybackFixture";
import { parseEditorDocumentJson } from "../../utils/editorDocumentCodec";
import { collectRequiredBindingSources } from "../../runtime/requiredBindingKeys";

const run = {
  id: "run",
  name: "Running",
  enabled: true,
  priority: 50,
  propertyId: "run",
  equals: true,
  fill: "#00ff00",
};
const hot = { ...run, id: "hot", name: "Hot", propertyId: "temp", fill: "#ff8800" };
it("keeps visible tie order through reopen and undo, and disables styles on unbind", () => {
  const editor = createHeadlessEditor({
    initialDocument: playbackDocument(createHeadlessEditor().exportDocument()),
  });
  const save = (rules: (typeof run)[]) =>
    editor.execute(createSetStyleRulesCommand("device", rules)).status;
  expect(save([run, hot])).toBe("changed");
  expect(save([hot, run])).toBe("changed");
  const read = () => editor.exportDocument().nodes[0]?.motion?.styles;
  editor.undo();
  expect(read()).toEqual([run, hot]);
  editor.redo();
  const parsed = parseEditorDocumentJson(JSON.stringify(editor.exportDocument()));
  if (!parsed.ok) throw new Error(parsed.error);
  expect(parsed.value.nodes[0]?.motion?.styles).toEqual([hot, run]);
  expect(collectRequiredBindingSources(parsed.value)).toContainEqual({
    connectionId: "station",
    deviceId: "pump",
    propertyId: "run",
  });
  expect(save([run, run])).toBe("failed");
  expect(save([{ ...run, fill: "url(foo)" }])).toBe("failed");
  editor.execute(createClearNodeDeviceBindingCommand({ nodeId: "device" }));
  expect(read()?.map((r) => r.enabled)).toEqual([false, false]);
});

it("explains winners per property, resolves ties by order and samples colors", () => {
  const fault = { ...run, id: "fault", priority: 100, propertyId: "fault", fill: "#ff0000" };
  const outline = {
    id: "outline",
    name: "Outline",
    priority: 10,
    enabled: true,
    propertyId: "run",
    equals: true,
    stroke: "#000000",
    strokeWidth: 4,
  };
  const inputs = { run: true, temp: true, fault: true };
  const result = evaluateStyleRules([run, hot, fault, outline], inputs);
  expect(result.style).toEqual({ fill: "#ff0000", stroke: "#000000", strokeWidth: 4 });
  expect(result.decisions).toContainEqual({
    property: "fill",
    id: "hot",
    winner: "fault",
    reason: "priority",
  });
  expect(evaluateStyleRules([hot, run], inputs).decisions).toContainEqual({
    property: "fill",
    id: "run",
    winner: "hot",
    reason: "order",
  });
  const range = {
    ...hot,
    equals: undefined,
    min: 0,
    max: 100,
    fill: "#000000",
    gradientTo: "#ffffff",
  };
  expect(evaluateStyleRules([range], { temp: 50 }).style.fill).toBe("#808080");
  expect(evaluateStyleRules([range], { temp: 101 }).style).toEqual({});
  expect(
    evaluateStyleRules([{ ...run, alternateWith: "#ffffff", periodMs: 1000 }], inputs, 500).style
      .fill,
  ).toBe("#ffffff");
});

it("keeps chiller signals independent through remapping, reset and undo", () => {
  const doc = playbackDocument(createHeadlessEditor().exportDocument());
  doc.nodes[0]!.type = "chiller";
  const editor = createHeadlessEditor({ initialDocument: doc });
  const defaults = chillerStates(ROTATION_FEEDBACK_LABELS.en);
  const custom = defaults.map((rule, i) =>
    i === 0 ? { ...rule, propertyId: "mode", equals: 7, stateImage: "modelB" } : rule,
  );
  const save = (rules: typeof defaults) =>
    editor.execute(createSetStyleRulesCommand("device", rules)).status;
  expect(save(custom)).toBe("changed");
  expect(save(defaults)).toBe("changed");
  editor.undo();
  const parsed = parseEditorDocumentJson(JSON.stringify(editor.exportDocument()));
  if (!parsed.ok) throw new Error(parsed.error);
  const rules = parsed.value.nodes[0]!.motion!.styles!;
  const result = evaluateStyleRules(rules, { mode: 7, fault: true, maintenance: true, load: 62 });
  expect(result.signals.map((s) => s.text)).toEqual([
    "Running",
    "Fault",
    "Maintenance",
    "Load 62%",
  ]);
  expect(result.stateImage).toBe("modelB");
  expect(evaluateStyleRules(defaults, { mode: 7 }).stateImage).toBeUndefined();
  editor.redo();
  expect(editor.exportDocument().nodes[0]!.motion!.styles).toEqual(
    chillerStates(ROTATION_FEEDBACK_LABELS.en),
  );
  expect(save([{ ...defaults[0]!, lamp: "red" }])).toBe("failed");
  const textOnly = {
    id: "note",
    priority: 50,
    name: "Service",
    propertyId: "code",
    enabled: true,
    equals: 3,
    signalText: "Check filter",
  };
  expect(save([textOnly])).toBe("changed");
  expect(evaluateStyleRules([textOnly], { code: 3 }).signals[0]?.text).toBe("Check filter");
});

it.each(["power_cabinet", "group_control_cabinet", "plate_heat_exchanger"])(
  "round trips disabled and remapped signals for %s",
  (type) => {
    const doc = playbackDocument(createHeadlessEditor().exportDocument());
    doc.nodes[0]!.type = type;
    const editor = createHeadlessEditor({ initialDocument: doc });
    const defaults = deviceStates(type, ROTATION_FEEDBACK_LABELS.en);
    const save = (rules: typeof defaults) =>
      editor.execute(createSetStyleRulesCommand("device", rules)).status;
    expect(
      save([
        { ...defaults[0]!, propertyId: "feedback" },
        { ...defaults[1]!, enabled: false },
      ]),
    ).toBe("changed");
    expect(save(defaults)).toBe("changed");
    editor.undo();
    const parsed = parseEditorDocumentJson(JSON.stringify(editor.exportDocument()));
    if (!parsed.ok) throw new Error(parsed.error);
    const rules = parsed.value.nodes[0]!.motion!.styles!;
    expect(
      evaluateStyleRules(rules, { feedback: true, fault: true, cold: true }).signals.map(
        (s) => s.text,
      ),
    ).toEqual([defaults[0]!.name]);
    expect(rules[1]?.enabled).toBe(false);
    editor.redo();
    expect(editor.exportDocument().nodes[0]?.motion?.styles).toEqual(defaults);
    expect(save([{ ...defaults[0]!, panelVisible: false }])).toBe("failed");
  },
);
