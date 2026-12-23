// @vitest-environment node
import { evaluateBodyTransform } from "../../runtime/bodyTransform";
import { expect, it } from "vitest";
import {
  createHeadlessEditor,
  createSetBodyTransformCommand,
  createPathSampler,
  createSetTraceCommand,
  createSetTravelCommand,
  createSetEmphasisCommand,
  createSetRotationRuleCommand,
} from "../../headless";
import { playbackDocument, device } from "../../__tests__/pipePlaybackFixture";
import { parseEditorDocumentJson } from "../../utils/editorDocumentCodec";

const fade = {
  kind: "opacity",
  enabled: true,
  target: "whole",
  periodMs: 2000,
  alternate: true,
  min: 0.2,
  max: 1,
} as const;
it("persists independent whole-object fades through undo, redo and v6 reopen", () => {
  const initialDocument = createHeadlessEditor().exportDocument();
  initialDocument.nodes = [device()];
  const editor = createHeadlessEditor({ initialDocument });
  const save = (min: number) =>
    editor.execute(createSetBodyTransformCommand("device", { ...fade, min }));
  save(0.2);
  editor.undo();
  expect(editor.exportDocument().nodes[0]?.motion).toBeUndefined();
  editor.redo();
  editor.execute(createSetRotationRuleCommand("device", null));
  const parsed = parseEditorDocumentJson(JSON.stringify(editor.exportDocument()));
  if (!parsed.ok) throw new Error(parsed.error);
  expect(parsed.value.nodes[0]?.motion).toEqual({ transform: fade });
  expect(save(-1).status).toBe("failed");
});

it("reopens combined effects and recomputes every frame from design geometry", () => {
  const initialDocument = createHeadlessEditor().exportDocument();
  initialDocument.nodes = [device()];
  const editor = createHeadlessEditor({ initialDocument });
  const base = { target: fade.target, periodMs: 2000, alternate: true, enabled: true } as const;
  const scale = {
    ...base,
    kind: "scale",
    x: 1.2,
    y: 1,
    uniform: true,
    pivotX: 50,
    pivotY: 50,
  } as const;
  const move = {
    ...base,
    kind: "move",
    space: "relative",
    fromX: 0,
    fromY: 0,
    toX: 0,
    toY: 20,
  } as const;
  const spin = { ...base, kind: "turn", degrees: 30 } as const;
  const transform = {
    ...scale,
    additional: [
      { ...scale, x: 1.1 },
      move,
      move,
      spin,
      spin,
      { ...fade, max: 0.5 },
      { ...fade, max: 0.6 },
    ],
  };
  editor.execute(createSetBodyTransformCommand("device", transform));
  editor.undo();
  expect(editor.exportDocument().nodes[0]?.motion).toBeUndefined();
  editor.redo();
  const parsed = parseEditorDocumentJson(JSON.stringify(editor.exportDocument()));
  if (!parsed.ok) throw new Error(parsed.error);
  const node = parsed.value.nodes[0]!;
  for (const ms of [1000, 1000, 2001000]) {
    const frame = evaluateBodyTransform(node, ms);
    expect(frame.scaleX).toBeCloseTo(1.32);
    expect(
      evaluateBodyTransform(node, ms, { ...scale, additional: [{ ...scale, x: 1.1 }, move, move] })
        .x,
    ).toBeCloseTo(4);
    expect(frame.opacity).toBeCloseTo(0.3);
    expect(frame.rotation).toBe(60);
  }
});

it("selects one absolute angle by priority and order independently from opacity", () => {
  const node = device();
  const turn = {
    enabled: true,
    kind: "turn",
    target: "body",
    periodMs: 2000,
    alternate: true,
    degrees: 30,
    composition: "replace",
    priority: 10,
  } as const;
  const winner = { ...turn, degrees: 75, priority: 20 };
  node.motion = {
    transform: { ...turn, additional: [winner, { ...winner, degrees: 90 }, { ...fade, max: 0.5 }] },
  };
  expect(evaluateBodyTransform(node, 1000)).toMatchObject({ rotation: 75, opacity: 0.5 });
  node.motion.transform = { ...turn, additional: [{ ...winner, enabled: false }, fade] };
  expect(evaluateBodyTransform(node, 1000).rotation).toBe(30);
  const initialDocument = createHeadlessEditor().exportDocument();
  initialDocument.nodes = [node];
  const editor = createHeadlessEditor({ initialDocument });
  expect(
    editor.execute(createSetBodyTransformCommand("device", { ...turn, composition: "multiply" }))
      .status,
  ).toBe("failed");
});

it("reserves precise readings for the dedicated angle source", () => {
  const node = device();
  node.motion = {
    rotation: {
      enabled: true,
      rpm: 0,
      pivotX: 50,
      pivotY: 50,
      direction: "clockwise",
      parameter: { source: "constant", target: "angle", value: 37 },
    },
    transform: {
      kind: "turn",
      enabled: true,
      periodMs: 2000,
      target: "body",
      alternate: true,
      composition: "replace",
      degrees: 90,
      additional: [fade],
    },
  };
  expect(evaluateBodyTransform(node, 500)).toMatchObject({
    rotation: 0,
    opacity: expect.closeTo(0.6),
  });
});

it("keeps independent effects finite when a stack of valid scales overflows", () => {
  const scale = {
    kind: "scale",
    target: "body",
    enabled: true,
    periodMs: 2000,
    alternate: true,
    x: Number.MAX_SAFE_INTEGER,
    y: 1,
    uniform: true,
    pivotX: 50,
    pivotY: 50,
  } as const;
  const frame = evaluateBodyTransform(device(), 1000, {
    ...fade,
    max: 0.5,
    additional: Array.from({ length: 24 }, () => scale),
  });
  expect(frame.opacity).toBe(0.5);
  expect(Object.values(frame).every(Number.isFinite)).toBe(true);
});

it("round trips a standalone contour and rejects out-of-range progress", () => {
  const initialDocument = createHeadlessEditor().exportDocument();
  initialDocument.nodes = [device()];
  const editor = createHeadlessEditor({ initialDocument });
  const trace = { color: "#22aaff", width: 3, start: 25, progress: 70, length: 20, reverse: true };
  editor.execute(createSetTraceCommand("device", trace));
  editor.execute(createSetRotationRuleCommand("device", null));
  editor.undo();
  editor.redo();
  const parsed = parseEditorDocumentJson(JSON.stringify(editor.exportDocument()));
  if (!parsed.ok) throw Error(parsed.error);
  expect(parsed.value.nodes[0]?.motion).toEqual({ trace });
  expect(editor.execute(createSetTraceCommand("device", { ...trace, progress: 101 })).status).toBe(
    "failed",
  );
});

it("round trips local emphasis and rejects unsafe or ambiguous parameters", () => {
  const doc = playbackDocument(createHeadlessEditor().exportDocument());
  const blink = { kind: "blink", frequency: 1, count: 3, color: "#ff9900", mode: "visibility" };
  const parse = (emphasis: object) =>
    parseEditorDocumentJson(
      JSON.stringify({ ...doc, nodes: [{ ...doc.nodes[0], motion: { emphasis } }] }),
    );
  const editor = createHeadlessEditor({ initialDocument: doc });
  const rule = {
    kind: "glow",
    color: "#ff9900",
    frequency: 1,
    count: 3,
    radius: 10,
    intensity: 0.5,
  } as const;
  expect(editor.execute(createSetEmphasisCommand("device", rule)).status).toBe("changed");
  editor.undo();
  expect(editor.exportDocument().nodes[0]?.motion?.emphasis).toBeUndefined();
  editor.redo();
  expect(editor.exportDocument().nodes[0]?.motion?.emphasis).toEqual(rule);
  const result = parse(blink);
  expect(result.ok && result.value.nodes[0]?.motion?.emphasis).toEqual(blink);
  for (const patch of [
    { count: 0 },
    { count: 1.5 },
    { frequency: 3 },
    { color: "invalid" },
    { extra: true },
  ])
    expect(parse({ ...blink, ...patch }).ok).toBe(false);
});

it("reopens a repairable path travel reference and rejects implicit timed feedback", () => {
  const initialDocument = playbackDocument(createHeadlessEditor().exportDocument());
  const editor = createHeadlessEditor({ initialDocument });
  const travel = {
    enabled: true,
    pathId: "missing",
    mode: "demo",
    durationMs: 1000,
    loop: false,
    end: 80,
    offset: 5,
    follow: true,
  } as const;
  editor.execute(createSetTravelCommand("device", travel));
  editor.undo();
  expect(editor.exportDocument().nodes[0]?.motion).toBeUndefined();
  editor.redo();
  const parsed = parseEditorDocumentJson(JSON.stringify(editor.exportDocument()));
  if (!parsed.ok) throw new Error(parsed.error);
  expect(parsed.value.nodes[0]?.motion?.travel).toEqual(travel);
  expect(
    editor.execute(createSetTravelCommand("device", { ...travel, durationMs: 0 })).status,
  ).toBe("failed");
  const invalid = {
    ...travel,
    mode: "measured" as const,
    device: { connectionId: "station", deviceId: "pump" },
    propertyId: "km",
    max: 100,
  };
  expect(editor.execute(createSetTravelCommand("device", invalid)).status).toBe("failed");
});

it("samples travel geometry headlessly with the final tangent and a signed offset", () => {
  const sample = createPathSampler([
    { x: 20, y: 10 },
    { x: 20, y: 40 },
    { x: 0, y: 40 },
  ]);
  expect(sample?.(1, -3)).toEqual({ x: 0, y: 43, angle: Math.PI });
  expect(
    createPathSampler([
      { x: 1, y: 1 },
      { x: 1, y: 1 },
    ]),
  ).toBeUndefined();
});
