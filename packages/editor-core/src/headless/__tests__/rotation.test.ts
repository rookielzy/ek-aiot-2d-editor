// @vitest-environment node
import { expect, it } from "vitest";
import { DEFAULT_ROTATION_TIMING } from "../../types/schema";
import type { RotationFeedback } from "../../types/schema";
import {
  listMotionRules,
  createManageMotionCommand,
  createHeadlessEditor,
  createClearNodeDeviceBindingCommand,
  createSetNodeDeviceBindingCommand,
  createRemoveNodeDataBindingCommand,
  createSetCanvasPurposeCommand,
  createSetRotationRuleCommand,
} from "../../headless";
import { parseEditorDocumentJson } from "../../utils/editorDocumentCodec";
import { createRotationEditor, restoredPumpRule } from "../../runtime/rotationDraft";
import { evaluateRotation, evaluateRotationFeedback } from "../../runtime/rotation";
import { device, playbackDocument } from "../../__tests__/pipePlaybackFixture";
import { collectRequiredBindingSources } from "../../runtime/requiredBindingKeys";

const rotation = {
  enabled: true,
  direction: "counterclockwise",
  rpm: 15,
  pivotX: 25,
  pivotY: 75,
} as const;

function setup() {
  const initialDocument = createHeadlessEditor().exportDocument();
  initialDocument.nodes = [device()];
  return createHeadlessEditor({ initialDocument });
}

it("keeps current-device feedback after removing the measurement and reopening", () => {
  const doc = playbackDocument(setup().exportDocument());
  doc.nodes = [device()];
  const editor = createHeadlessEditor({ initialDocument: doc });
  const feedback = { propertyId: "t", running: 42, offline: 17 };
  editor.execute(createSetRotationRuleCommand("device", { ...rotation, feedback }));
  const sources = [{ connectionId: "station", deviceId: "pump", propertyId: "t" }];
  expect(collectRequiredBindingSources(editor.exportDocument())).toEqual(sources);
  editor.execute(createRemoveNodeDataBindingCommand({ nodeId: "device", bindingId: "temp" }));
  const parsed = parseEditorDocumentJson(JSON.stringify(editor.exportDocument()));
  if (!parsed.ok) throw new Error(parsed.error);
  expect(parsed.value.nodes[0]?.motion?.rotation?.feedback).toEqual(feedback);
  expect(parsed.value.nodes[0]?.businessData.dataBindings).toEqual([]);
  expect(collectRequiredBindingSources(parsed.value)).toEqual(sources);
  editor.execute(createClearNodeDeviceBindingCommand({ nodeId: "device" }));
  expect(editor.exportDocument().nodes[0]?.motion?.rotation).toEqual({
    ...rotation,
    enabled: false,
    feedback,
  });
  expect(collectRequiredBindingSources(editor.exportDocument())).toEqual([]);
  editor.undo();
  expect(editor.exportDocument()).toEqual(parsed.value);
  editor.undo();
  editor.undo();
  expect(editor.exportDocument().nodes[0]?.motion).toBeUndefined();
});

it("does not interpret a replacement device's enum as the original running signal", () => {
  const initialDocument = playbackDocument(setup().exportDocument());
  const rule = { ...rotation, feedback: { propertyId: "runningStatus", running: 42 } };
  initialDocument.nodes[0]!.motion = { rotation: rule };
  const editor = createHeadlessEditor({ initialDocument });
  const bind = (deviceId: string) =>
    editor.execute(
      createSetNodeDeviceBindingCommand({
        nodeId: "device",
        connectionId: "station",
        deviceId,
      }),
    );
  bind("pump");
  expect(editor.exportDocument().nodes[0]?.motion?.rotation).toEqual(rule);
  bind("other");
  expect(editor.exportDocument().nodes[0]?.motion?.rotation).toEqual({ ...rule, enabled: false });
  editor.undo();
  expect(editor.exportDocument().nodes[0]?.motion?.rotation).toEqual(rule);
});

it("only saves incomplete feedback disabled and rejects malformed drafts", () => {
  const editor = setup();
  const save = (feedback: RotationFeedback, enabled = false) =>
    editor.execute(createSetRotationRuleCommand("device", { ...rotation, feedback, enabled }))
      .status;
  expect(save({})).toBe("changed");
  expect(save({ propertyId: "run" })).toBe("changed");
  expect(save({ propertyId: "run", running: false }, true)).toBe("failed");
  expect(save({ propertyId: "run", running: false, offline: false })).toBe("failed");
  expect(save({ propertyId: "run", running: 0, offline: "17" })).toBe("failed");
  expect(save({ running: 0 })).toBe("failed");
  expect(save({ propertyId: "run", running: false })).toBe("changed");
  const doc = playbackDocument(editor.exportDocument());
  doc.nodes[0]!.motion = { rotation: { ...rotation, feedback: { propertyId: "run" } } };
  expect(parseEditorDocumentJson(JSON.stringify(doc)).ok).toBe(false);
});

it("simulates a retained condition without enabling the unbound saved rule", () => {
  const saved = { ...rotation, enabled: false, feedback: { propertyId: "run", running: false } };
  const samples: boolean[] = [];
  const editor = createRotationEditor((preview) => {
    if (preview?.rotation?.enabled && typeof preview.sample === "boolean")
      samples.push(preview.sample);
  });
  editor.open("device", saved);
  editor.play();
  expect(samples).toEqual([false]);
  expect(editor.rule(false)).toEqual(saved);
});

it("uses the typed feedback both for status and for monitoring rotation", () => {
  const doc = playbackDocument(setup().exportDocument());
  const node = doc.nodes[0]!;
  const feedback = { propertyId: "runningStatus", running: 42, offline: 17 };
  node.motion = { rotation: { ...rotation, feedback } };
  for (const [value, expected] of [
    [42, "running"],
    [17, "offline"],
    ["42", "unmatched"],
    [null, "empty"],
    [undefined, "waiting"],
  ] as const) {
    expect(evaluateRotationFeedback(feedback, value)).toBe(expected);
    expect(evaluateRotation(doc.canvas, node, 1, value)?.degrees ?? null).toBe(
      value === 42 ? -90 : null,
    );
  }
  for (const running of [0, false, "0"]) {
    expect(evaluateRotationFeedback({ propertyId: "run", running }, running)).toBe("running");
  }
  expect(evaluateRotationFeedback({ propertyId: "run", running: false }, true)).toBe("stopped");
});

it("reopens the canvas purpose and rectangle rotation through enable, delete and history", () => {
  const editor = setup();
  const reopen = () => {
    const parsed = parseEditorDocumentJson(JSON.stringify(editor.exportDocument()));
    if (!parsed.ok) throw new Error(parsed.error);
    return createHeadlessEditor({ initialDocument: parsed.value }).getSnapshot().document;
  };
  editor.execute(createSetCanvasPurposeCommand("process"));
  editor.execute(createSetRotationRuleCommand("device", rotation));
  expect(reopen().canvas.motion?.purpose).toBe("process");
  expect(reopen().nodes[0]?.motion?.rotation).toEqual(rotation);
  editor.execute(createSetRotationRuleCommand("device", { ...rotation, enabled: false }));
  expect(reopen().nodes[0]?.motion?.rotation?.enabled).toBe(false);
  editor.execute(createSetRotationRuleCommand("device", null));
  expect(reopen().nodes[0]?.motion).toBeUndefined();
  editor.undo();
  expect(reopen().nodes[0]?.motion?.rotation?.enabled).toBe(false);
  editor.undo();
  expect(reopen().nodes[0]?.motion?.rotation).toEqual(rotation);
  editor.redo();
  editor.redo();
  expect(reopen().nodes[0]?.motion).toBeUndefined();
});

it("plays only explicit process illustrations, relative to the design angle, with zero rpm static", () => {
  const editor = setup();
  const sample = () => {
    const { canvas, nodes } = editor.getSnapshot().document;
    return evaluateRotation(canvas, nodes[0]!, 1);
  };
  editor.execute(createSetRotationRuleCommand("device", rotation));
  expect(sample()).toBeNull();
  editor.execute(createSetCanvasPurposeCommand("process"));
  expect(sample()).toEqual({ degrees: -90, pivotX: 25, pivotY: 45 });
  editor.execute(
    createSetRotationRuleCommand("device", { ...rotation, direction: "clockwise", rpm: 30 }),
  );
  expect(sample()?.degrees).toBe(180);
  editor.execute(createSetRotationRuleCommand("device", { ...rotation, rpm: 0 }));
  expect(sample()?.degrees).toBe(0);
  editor.execute(createSetRotationRuleCommand("device", { ...rotation, enabled: false }));
  expect(sample()).toBeNull();
  expect(editor.getSnapshot().document.nodes[0]?.visual.rotation).toBe(90);
});

it("rejects malformed or unknown motion without introducing a history entry", () => {
  const editor = setup();
  const before = editor.getSnapshot();
  for (const patch of [{ rpm: -1 }, { pivotY: 101 }, { pivotX: -1 }, { future: true }]) {
    const rule = { ...rotation, ...patch };
    expect(editor.execute(createSetRotationRuleCommand("device", rule)).status).toBe("failed");
    const input = editor.exportDocument();
    input.nodes[0]!.motion = { rotation: rule };
    expect(parseEditorDocumentJson(JSON.stringify(input)).ok).toBe(false);
  }
  expect(editor.getSnapshot()).toBe(before);
});

it("ignores lookalike motion fields when upgrading v5", () => {
  const doc = setup().exportDocument();
  doc.canvas.motion = { purpose: "process" };
  doc.nodes[0]!.motion = { rotation };
  const parsed = parseEditorDocumentJson(JSON.stringify({ ...doc, schemaVersion: 5 }));
  expect(parsed).toEqual({ ok: true, value: setup().exportDocument() });
});

const travel = {
  source: "linear",
  target: "angle",
  propertyId: "opening",
  inputStart: 0,
  inputEnd: 100,
  outputStart: 0,
  outputEnd: 90,
  followMs: 200,
} as const;

it("reopens a scoped angle binding, clamps only the drawing and preserves history", () => {
  const doc = playbackDocument(setup().exportDocument());
  doc.nodes = [device()];
  doc.nodes[0]!.businessData.dataBindings = [];
  const editor = createHeadlessEditor({ initialDocument: doc });
  const rule = { ...rotation, parameter: travel };
  expect(editor.execute(createSetRotationRuleCommand("device", rule)).status).toBe("changed");
  editor.undo();
  expect(collectRequiredBindingSources(editor.exportDocument())).toEqual([]);
  editor.redo();
  const parsed = parseEditorDocumentJson(JSON.stringify(editor.exportDocument()));
  if (!parsed.ok) throw new Error(parsed.error);
  expect(collectRequiredBindingSources(parsed.value)).toEqual([
    { connectionId: "station", deviceId: "pump", propertyId: "opening" },
  ]);
  const node = parsed.value.nodes[0]!;
  expect(node.motion?.rotation).toEqual(rule);
  const sample = (value: number | string) =>
    evaluateRotation(doc.canvas, node, 3, undefined, value);
  expect(sample(63)?.degrees).toBeCloseTo(56.7);
  expect(sample(125)).toMatchObject({ degrees: 90, parameter: { raw: 125, clamped: true } });
  expect(sample(-2)?.degrees).toBe(0);
  expect(sample("63")).toBeNull();
  editor.execute(createClearNodeDeviceBindingCommand({ nodeId: "device" }));
  expect(editor.exportDocument().nodes[0]?.motion?.rotation?.enabled).toBe(false);
});

it("locates invalid ranges and types and rejects overshooting easing on import", () => {
  const doc = playbackDocument(setup().exportDocument());
  for (const [patch, path] of [
    [{ inputEnd: 0 }, "parameter.inputEnd"],
    [{ outputStart: "0" }, "parameter.outputStart"],
    [{ followMs: -5 }, "parameter.followMs"],
    [{ easing: "elastic" }, "parameter"],
  ] as const) {
    const parameter = { ...travel, ...patch };
    const result = parseEditorDocumentJson(
      JSON.stringify({
        ...doc,
        nodes: [{ ...device(), motion: { rotation: { ...rotation, parameter } } }],
      }),
    );
    if (result.ok) throw new Error("Expected an invalid parameter");
    expect(result.error).toContain("nodes[0].motion.rotation." + path);
  }
});

it("round trips a timed rotation as one undoable edit and rejects invalid timing", () => {
  const editor = setup();
  const timing = {
    delayMs: 500,
    intervalMs: 250,
    rate: 2,
    initialPercent: 25,
    iterations: 2,
    alternate: true,
    easing: "linear",
    finish: "hold",
    stop: "hold",
    stopPercent: 0,
    stopMs: 500,
    retrigger: "restart",
  } as const;
  const rule = { ...rotation, timing };
  expect(editor.execute(createSetRotationRuleCommand("device", rule)).status).toBe("changed");
  editor.undo();
  expect(editor.exportDocument().nodes[0]?.motion).toBeUndefined();
  editor.redo();
  const parsed = parseEditorDocumentJson(JSON.stringify(editor.exportDocument()));
  expect(parsed.ok && parsed.value.nodes[0]?.motion?.rotation).toEqual(rule);
  for (const patch of [
    { iterations: 1.5 },
    { delayMs: -1 },
    { rate: 0 },
    { initialPercent: 101 },
    { easing: "script" },
    { extra: 1 },
  ]) {
    const doc = structuredClone(editor.exportDocument());
    Object.assign(doc.nodes[0]!.motion!.rotation!.timing!, patch);
    expect(parseEditorDocumentJson(JSON.stringify(doc)).ok).toBe(false);
  }
});

it("samples delayed alternating legs and holds the last frame through the gap", () => {
  const doc = setup().exportDocument();
  doc.canvas.motion = { purpose: "process" };
  const node = device();
  const timing = {
    ...DEFAULT_ROTATION_TIMING,
    delayMs: 500,
    intervalMs: 250,
    rate: 2,
    initialPercent: 25,
    iterations: 2,
    alternate: true,
  };
  node.motion = { rotation: { ...rotation, rpm: 60, timing } };
  const at = (seconds: number) => evaluateRotation(doc.canvas, node, seconds)?.degrees;
  expect([0, 0.25, 0.375, 0.625, 0.7, 0.75, 1, 1.25, 50].map(at)).toEqual([
    -90, -90, -180, -360, -360, 0, 180, 360, 360,
  ]);
  timing.finish = "reset";
  expect(at(50)).toBe(-90);
  node.motion.rotation!.rpm = 0;
  expect(at(50)).toBe(-90);
});

it("applies time curves to a fixed-speed turn at quarter time", () => {
  const doc = setup().exportDocument();
  const node = device();
  const samples = {
    linear: 90,
    easeIn: 27.40337,
    easeOut: 137.76604,
    easeInOut: 56.25,
    sine: 52.72078,
    quadratic: 22.5,
    cubic: 5.625,
    quartic: 1.40625,
    exponential: 1.63878,
    steps: 72,
  };
  for (const easing of Object.keys(samples) as (keyof typeof samples)[]) {
    node.motion = { rotation: { ...rotation, timing: { ...DEFAULT_ROTATION_TIMING, easing } } };
    expect(
      evaluateRotation({ ...doc.canvas, motion: { purpose: "process" } }, node, 1)?.degrees,
      easing,
    ).toBeCloseTo(-samples[easing], 4);
  }
});

it("round-trips an instance impeller override and restores it in one undo", () => {
  const doc = playbackDocument(setup().exportDocument());
  const pump = { ...device(), type: "pump" };
  doc.nodes = [pump, { ...pump, id: "other" }];
  const editor = createHeadlessEditor({ initialDocument: doc });
  const rule = {
    ...rotation,
    pivotX: -12.5,
    pivotY: 125,
    target: { kind: "impeller", partId: "rotor", version: "1" },
    feedback: { propertyId: "run", running: 42, offline: 17 },
  } as const;
  expect(editor.execute(createSetRotationRuleCommand("device", rule)).status).toBe("changed");
  const parsed = parseEditorDocumentJson(JSON.stringify(editor.exportDocument()));
  if (!parsed.ok) throw new Error(parsed.error);
  expect(parsed.value.nodes[0]?.motion?.rotation).toEqual(rule);
  expect(parsed.value.nodes[1]?.motion).toBeUndefined();
  expect(evaluateRotation(doc.canvas, parsed.value.nodes[0]!, 1, 42)?.degrees).toBe(-90);
  editor.undo();
  expect(editor.exportDocument().nodes[0]?.motion).toBeUndefined();
  editor.redo();
  expect(editor.exportDocument()).toEqual(parsed.value);
  expect(
    editor.execute(
      createSetRotationRuleCommand("device", { ...rule, target: { ...rule.target, partId: " " } }),
    ).status,
  ).toBe("failed");
});

it("restores the host mapping only on the matching bound pump", () => {
  const doc = playbackDocument(setup().exportDocument());
  doc.nodes = [{ ...device(), type: "custom" }];
  const part = {
    partId: "shaft",
    version: "v2",
    pivotX: 35,
    pivotY: 45,
    radius: 9,
    feedback: { propertyId: "active", running: false },
  };
  const pending = {
    ...rotation,
    enabled: false,
    target: { kind: "impeller", partId: "shaft", version: "v2" },
    feedback: {},
  } as const;
  doc.nodes[0]!.motion = { rotation: pending };
  const editor = createHeadlessEditor({ initialDocument: doc });
  const [row] = listMotionRules(editor.exportDocument());
  expect(row?.status).toBe("pending");
  editor.execute(createManageMotionCommand([row!.key], "enable"));
  expect(editor.exportDocument().nodes[0]?.motion?.rotation?.enabled).toBe(false);
  const rule = restoredPumpRule(part, pending, true);
  expect(editor.execute(createSetRotationRuleCommand("device", rule)).status).toBe("changed");
  expect(editor.exportDocument().nodes[0]?.motion?.rotation).toMatchObject({
    enabled: true,
    pivotX: 35,
    pivotY: 45,
    feedback: part.feedback,
  });
  expect(restoredPumpRule(part, pending, false)?.enabled).toBe(false);
  expect(restoredPumpRule({ ...part, feedback: {} }, rule ?? undefined, true)?.enabled).toBe(false);
  expect(restoredPumpRule({ ...part, version: "v3" }, pending, true)).toBeNull();
  editor.undo();
  expect(editor.exportDocument().nodes[0]?.motion?.rotation).toEqual(pending);
});

it("round-trips both valve limits and requires positive confirmation for either endpoint", () => {
  const initialDocument = playbackDocument(setup().exportDocument());
  initialDocument.nodes[0]!.type = "valve";
  const editor = createHeadlessEditor({ initialDocument });
  const target = {
    kind: "valve",
    partId: "handle",
    version: "1",
    mode: "limits",
    closedPropertyId: "closed",
  } as const;
  const parameter = {
    source: "linear",
    target: "angle",
    propertyId: "open",
    inputStart: 0,
    inputEnd: 100,
    outputStart: 90,
    outputEnd: 0,
    followMs: 0,
  } as const;
  const save = (part: Omit<typeof target, "closedPropertyId"> & { closedPropertyId?: string }) =>
    editor.execute(createSetRotationRuleCommand("device", { ...rotation, target: part, parameter }))
      .status;
  expect(save(target)).toBe("changed");
  const doc = editor.exportDocument();
  expect(collectRequiredBindingSources(doc).map((s) => s.propertyId)).toEqual(
    expect.arrayContaining(["open", "closed"]),
  );
  const parsed = parseEditorDocumentJson(JSON.stringify(doc));
  if (!parsed.ok) throw new Error(parsed.error);
  expect(parsed.value).toEqual(doc);
  const angle = (open: boolean, closed?: boolean | null) =>
    evaluateRotation(doc.canvas, editor.exportDocument().nodes[0]!, 0, closed, open)?.degrees;
  expect(angle(true, false)).toBe(0);
  expect(angle(false, true)).toBe(90);
  expect(angle(true, true)).toBeUndefined();
  expect(angle(true, null)).toBeUndefined();
  expect(angle(false, false)).toBeUndefined();
  expect(save({ ...target, closedPropertyId: "open" })).toBe("failed");
  expect(save({ kind: "valve", partId: "handle", version: "1", mode: "limits" })).toBe("changed");
  expect(angle(false)).toBeUndefined();
  expect(angle(true)).toBe(0);
  editor.undo();
  expect(editor.exportDocument()).toEqual(doc);
  editor.redo();
  expect(angle(true)).toBe(0);
});

it("maps half-open steps and reversed control points after one undo and redo", () => {
  const doc = playbackDocument(setup().exportDocument());
  doc.nodes = [device()];
  const editor = createHeadlessEditor({ initialDocument: doc });
  function apply(source: "piecewise" | "curve", points: string) {
    const parameter = {
      source,
      points,
      propertyId: "opening",
      target: "angle" as const,
      followMs: 200,
    };
    expect(
      editor.execute(createSetRotationRuleCommand("device", { ...rotation, parameter })).status,
    ).toBe("changed");
    editor.undo();
    editor.redo();
    const parsed = parseEditorDocumentJson(JSON.stringify(editor.exportDocument()));
    if (!parsed.ok) throw Error(parsed.error);
    expect(parsed.value.nodes[0]?.motion?.rotation?.parameter).toEqual(parameter);
    return (x: number) => evaluateRotation(doc.canvas, parsed.value.nodes[0]!, 1, undefined, x);
  }
  const step = apply("piecewise", "0,50,90;50,100,20");
  expect(step(50)?.degrees).toBe(20);
  expect(step(100)?.parameter?.clamped).toBe(false);
  expect(step(-1)?.parameter).toMatchObject({ raw: -1, value: 90, clamped: true });
  const curve = apply("curve", "0,90;50,30;100,0");
  expect(curve(75)?.degrees).toBe(15);
  expect(apply("piecewise", "0,50,90;51,100,20")(30)).toBeNull();
  expect(apply("curve", "0,90;50,")(30)).toBeNull();
});

it("keeps separate direction and speed drafts through repair and reopening", () => {
  const session = createRotationEditor(() => {});
  session.open("device", rotation);
  session.change({
    directionSource: "direct",
    parameterSource: "curve",
    parameterField: "speed",
    follow: "smooth",
    easing: "easeInOut",
    curvePoints: "0,0;100,",
  });
  session.changeSource("direction", {
    connectionId: "station",
    deviceId: "other",
    propertyId: "direction",
  });
  const saved = session.rule(true)!;
  expect(saved.directionInput?.propertyId).toBe("direction");
  const doc = playbackDocument(setup().exportDocument());
  doc.nodes = [device()];
  doc.nodes[0]!.motion = { rotation: saved };
  const parsed = parseEditorDocumentJson(JSON.stringify(doc));
  if (!parsed.ok) throw Error(parsed.error);
  session.open("device", parsed.value.nodes[0]?.motion?.rotation);
  expect(session.getSnapshot()?.values.curvePoints).toBe("0,0;100,");
  expect(session.getSnapshot()?.values.easing).toBe("easeInOut");
  session.change({ curvePoints: "0,0;100,60" });
  doc.nodes[0]!.motion = { rotation: session.rule(true)! };
  expect(evaluateRotation(doc.canvas, doc.nodes[0]!, 1, undefined, 50, -1)?.degrees).toBe(-180);
});

import { createSaveScenarioCommand, captureScenarioFrame, changeSimulation } from "../../index";
it("reopens authored inputs without samples, metadata or playback state", () => {
  const editor = setup();
  const row = {
    source: { connectionId: "station", deviceId: "pump", propertyId: "run", token: "secret" },
    label: "pump",
    kind: "number" as const,
    value: 42,
    sample: 987654,
    choices: [],
  };
  const frame = captureScenarioFrame(1000, [row, changeSimulation(row, "sample")]);
  editor.execute(createSaveScenarioCommand({ name: "Pump", frames: [frame] }));
  editor.execute(createSetCanvasPurposeCommand("training"));
  const json = JSON.stringify(editor.exportDocument());
  expect(json).not.toMatch(/secret|987654/);
  const parsed = parseEditorDocumentJson(json);
  if (!parsed.ok) throw Error(parsed.error);
  expect(parsed.value.canvas.motion?.scenarios).toEqual([
    {
      name: "Pump",
      frames: [
        {
          at: 1000,
          inputs: [
            {
              connectionId: "station",
              deviceId: "pump",
              propertyId: "run",
              kind: "number",
              value: 42,
            },
          ],
        },
      ],
    },
  ]);
  expect(parseEditorDocumentJson(json.replace('"run"', '"run","token":"secret"')).ok).toBe(false);
});

it("finds scoped fields across rules and changes only visible rows in one history entry", () => {
  const initialDocument = playbackDocument(setup().exportDocument());
  const node = device();
  initialDocument.nodes = [node];
  const style = {
    id: "temp",
    name: "Hot",
    enabled: true,
    propertyId: "t",
    equals: 1,
    fill: "#abcdef",
    priority: 1,
  };
  node.motion = {
    rotation: { ...rotation, feedback: { propertyId: "t", running: 42 } },
    styles: [
      style,
      { ...style, id: "other", device: { connectionId: "station", deviceId: "other" } },
    ],
  };
  const editor = createHeadlessEditor({ initialDocument });
  const rows = listMotionRules(editor.exportDocument());
  const visible = rows.filter((r) =>
    r.fields.some(
      ([connection, device, field]) =>
        connection === "station" && device === "pump" && field === "t",
    ),
  );
  expect(visible.map((r) => r.kind)).toEqual(["rotation", "styles"]);
  editor.execute(
    createManageMotionCommand(
      visible.map((r) => r.key),
      "disable",
    ),
  );
  const after = editor.exportDocument();
  expect(after.nodes[0]?.motion?.rotation?.enabled).toBe(false);
  expect(after.nodes[0]?.motion?.styles?.map((s) => s.enabled)).toEqual([false, true]);
  editor.undo();
  expect(editor.exportDocument().nodes[0]?.motion).toEqual(node.motion);
  editor.redo();
  expect(editor.exportDocument()).toEqual(after);
});

it("keeps unresolved targets searchable and persists switches for effects and legacy flow", () => {
  const initialDocument = playbackDocument(setup().exportDocument());
  initialDocument.nodes[0]!.motion = {
    rotation: {
      ...rotation,
      feedback: { propertyId: "t", running: 42 },
      target: { kind: "impeller", partId: "lost", version: "1" },
    },
    events: [{ id: "focus", event: "focus", color: "#123456" }],
    emphasis: { kind: "blink", color: "#123456", frequency: 1, count: 1, mode: "color" },
    trace: { color: "#123456", width: 2, start: 0, progress: 50, length: 20, reverse: false },
  };
  const editor = createHeadlessEditor({ initialDocument });
  const rows = listMotionRules(editor.exportDocument(), []);
  expect(rows.filter((r) => r.status === "error").map((r) => r.kind)).toContain("rotation");
  const keys = rows.filter((r) => r.kind !== "rotation").map((r) => r.key);
  expect(keys).toHaveLength(4);
  editor.execute(createManageMotionCommand(keys, "disable"));
  const reopened = parseEditorDocumentJson(JSON.stringify(editor.exportDocument()));
  if (!reopened.ok) throw new Error(reopened.error);
  expect(
    listMotionRules(reopened.value)
      .filter((r) => r.enabled)
      .map((r) => r.kind),
  ).toEqual(["rotation"]);
  editor.execute(createManageMotionCommand(keys, "delete"));
  expect(listMotionRules(editor.exportDocument()).map((r) => r.kind)).toEqual(["rotation"]);
  editor.undo();
  expect(editor.exportDocument()).toEqual(reopened.value);
});
