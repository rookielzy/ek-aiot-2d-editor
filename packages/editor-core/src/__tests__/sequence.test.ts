import { createStage } from "../createStage";
import { MaterialCategory } from "../types/schema";
import { expect, it, vi } from "vitest";
import {
  createSequenceGroupCommand,
  createReuseSequenceCommand,
  createDeleteNodesCommand,
  createPasteNodesCommand,
  checkMotionPublish,
  planSequence,
  sequenceFrames,
  createSetSequenceStepCommand,
  createHeadlessEditor,
} from "../headless";
import { createScenarioPlayer, type ScenarioState } from "../runtime/scenarioPlayer";
import { stubCanvas, overlay, manualFrames, playbackDocument } from "./pipePlaybackFixture";

it("starts the pump, flows forward at 500 ms and shows the valve at pipe completion", () => {
  stubCanvas();
  const { frame } = manualFrames();
  const container = document.createElement("div");
  document.body.append(container);
  const handle = createStage(container, {
    onSelectionChange: vi.fn(),
    onNodesVisualPatch: vi.fn(),
    resolveMaterialByType: (type) =>
      type === "pipe_path"
        ? null
        : {
            type,
            name: type,
            category: MaterialCategory.HVAC,
            thumbnail: "",
            defaultVisual: { renderType: "image", width: 100, height: 60 },
            impeller: { partId: "shaft", version: "2", pivotX: 30, pivotY: 40, radius: 12 },
            valveHandle: { partId: "handle", version: "1", pivotX: 50, pivotY: 25, radius: 20 },
          },
  });
  const doc = demo();
  const pump = doc.nodes[0]!;
  pump.type = "pump";
  const base = { enabled: true, direction: "clockwise" as const, rpm: 30, pivotX: 50, pivotY: 25 };
  pump.motion = {
    rotation: {
      ...base,
      target: { kind: "impeller", partId: "shaft", version: "2" },
      feedback: { propertyId: "t", running: 1 },
    },
  };
  const valve = structuredClone(pump);
  valve.id = "valve";
  valve.type = "valve";
  valve.businessData.dataBindings = [];
  doc.dataSources.bindings.valve = { ...doc.dataSources.bindings.device!, nodeId: "valve" };
  valve.motion = {
    rotation: {
      ...base,
      rpm: 0,
      target: { kind: "valve", mode: "percent", partId: "handle", version: "1" },
      parameter: {
        source: "linear",
        target: "angle",
        propertyId: "opening",
        inputStart: 0,
        inputEnd: 100,
        outputStart: 0,
        outputEnd: 90,
        followMs: 0,
      },
    },
  };
  valve.sequence = {
    duration: 800,
    after: "measured",
    relation: "finish",
    inputs: [{ ...pump.sequence!.inputs[0]!, propertyId: "opening", value: 80 }],
  };
  doc.nodes.push(valve);
  const player = createScenarioPlayer(
    () => handle,
    () => {},
  );
  try {
    handle.setNodes(doc.nodes);
    player.playSequence(doc);
    const line = overlay(handle.stage, "measured");
    const lever = () => handle.stage.findOne(".valve-handle")!;
    frame(0);
    frame(499);
    expect(handle.stage.findOne(".pump-impeller")!.rotation()).not.toBe(0);
    expect(line.dashOffset()).toBe(0);
    frame(500);
    frame(600);
    expect(line.dashOffset()).toBeCloseTo(20);
    expect(lever().visible()).toBe(false);
    frame(1000);
    expect(lever().rotation()).toBeCloseTo(72);
    doc.nodes[1]!.sequence!.inputs[1]!.keyframes = [{ at: 500, value: 80 }];
    const packets = sequenceFrames(doc, planSequence(doc).starts!);
    handle.seekSimulation(packets, 1000);
    const direct = line.dashOffset();
    handle.seekSimulation(packets, 713);
    handle.seekSimulation(packets, 1000);
    expect(line.dashOffset()).toBeCloseTo(direct);
  } finally {
    player.close();
    handle.destroy();
    container.remove();
    vi.unstubAllGlobals();
  }
});
it("nests and ungroups tracks atomically without changing waits or repeats", () => {
  const doc = demo();
  doc.nodes[0]!.sequence!.cycles = 2;
  doc.nodes[1]!.sequence!.relation = "finish";
  const editor = createHeadlessEditor({ initialDocument: doc });
  const group = (ids: string[]) => editor.execute(createSequenceGroupCommand({ ids }));
  group(["device", "measured"]);
  group(["device", "measured"]);
  const saved = editor.exportDocument();
  const path = saved.nodes[0]!.sequence!.groups!;
  expect(path).toHaveLength(2);
  expect(saved.nodes[1]!.sequence!.groups).toEqual(path);
  expect(planSequence(saved).starts?.get("measured")).toBe(2100);
  editor.execute(createSequenceGroupCommand({ ungroup: path[0]! }));
  expect(editor.exportDocument().nodes[1]!.sequence!.groups).toEqual(path.slice(1));
  editor.undo();
  expect(editor.exportDocument()).toEqual(saved);
  editor.execute(createReuseSequenceCommand(saved, path[1]!));
  const reused = editor.exportDocument();
  expect(reused.nodes[2]!.sequence!.groups).toHaveLength(1);
  expect(reused.nodes[3]!.sequence!.after).toEqual(reused.nodes[2]!.id);
  editor.undo();
  editor.setSelectedNodeIds(["device", "measured"]);
  editor.copySelectedNodes();
  editor.pasteClipboard();
  const copy = editor.exportDocument();
  expect(copy.nodes[2]!.sequence!.groups).not.toEqual(path);
  expect(copy.nodes[3]!.sequence!.groups).toEqual(copy.nodes[2]!.sequence!.groups);
  expect(planSequence(copy).starts?.get(copy.nodes[3]!.id)).toBe(2100);
});
it("freezes nested waits, ignores paused events and releases the entire run", () => {
  const doc = demo();
  for (const node of doc.nodes) node.sequence!.groups = ["process", "pump"];
  Object.assign(doc.nodes[1]!.sequence!, { relation: "event", signal: "open" });
  const { frame, pending } = manualFrames();
  const seekSimulation = vi.fn(),
    setMotionSimulation = vi.fn();
  const player = createScenarioPlayer(
    () => ({ seekSimulation, setMotionSimulation }),
    () => {},
  );
  try {
    player.playSequence(doc);
    frame(0);
    frame(200);
    player.pauseSequence();
    expect(pending.size).toBe(0);
    player.emitSequenceEvent("open");
    player.resumeSequence();
    frame(2000);
    frame(2100);
    expect(seekSimulation).toHaveBeenLastCalledWith([expect.anything()], 300);
    player.emitSequenceEvent("open");
    expect(seekSimulation.mock.lastCall![0][1].at).toBe(800);
    player.pauseSequence();
    player.stopSequence();
    seekSimulation.mockClear();
    player.emitSequenceEvent("open");
    player.resumeSequence();
    expect(seekSimulation).not.toHaveBeenCalled();
    expect(pending.size).toBe(0);
    expect(setMotionSimulation).toHaveBeenLastCalledWith(null);
  } finally {
    player.close();
    vi.unstubAllGlobals();
  }
});
it("rejects group paths with contradictory parents on import", () => {
  const doc = demo();
  doc.nodes[0]!.sequence!.groups = ["A", "B"];
  doc.nodes[1]!.sequence!.groups = ["B", "A"];
  expect(() => createHeadlessEditor({ initialDocument: doc })).toThrow();
});
function demo() {
  const doc = structuredClone(playbackDocument(createHeadlessEditor().exportDocument()));
  const input = (propertyId: string, value: number) => ({
    connectionId: "station",
    deviceId: "pump",
    propertyId,
    kind: "number" as const,
    value,
  });
  doc.nodes[0]!.sequence = { duration: 800, inputs: [input("t", 1)] };
  doc.nodes[1]!.sequence = {
    duration: 500,
    after: "device",
    relation: "start",
    delay: 500,
    inputs: [input("state", 1), input("speed", 40)],
  };
  return doc;
}
it("replays isolated target packets and distinguishes completion, stop and interruption", () => {
  const doc = demo();
  const { frame, pending } = manualFrames();
  const seekSimulation = vi.fn(),
    setMotionSimulation = vi.fn();
  const states: ScenarioState[] = [];
  const player = createScenarioPlayer(
    () => ({ seekSimulation, setMotionSimulation }),
    (s) => states.push(s),
  );
  player.configure({ name: "unsaved" });
  player.playSequence(doc);
  const packets = seekSimulation.mock.calls[0]![0];
  expect(packets.map((p: { at: number }) => p.at)).toEqual([0, 500]);
  expect(packets[0].frame.pipeBindingValues.measured?.flow).toBeUndefined();
  expect(packets[1].frame.pipeBindingValues.measured.flow).toBe(1);
  frame(0);
  frame(499);
  player.stopSequence();
  frame(1500);
  expect(states.at(-1)).toMatchObject({ outcome: "stopped", name: "unsaved" });
  expect(pending.size).toBe(0);
  player.playSequence(doc);
  frame(0);
  frame(1000);
  expect(states.at(-1)?.outcome).toBe("completed");
  player.playSequence(doc);
  seekSimulation.mockImplementationOnce(() => {
    throw Error("lost");
  });
  frame(0);
  expect(states.at(-1)?.outcome).toBe("interrupted");
  expect(setMotionSimulation).toHaveBeenLastCalledWith(null);
  expect(pending.size).toBe(0);
  vi.unstubAllGlobals();
});
it("keeps predecessor identity through deletion, undo and foreign paste and rejects cycles", () => {
  const doc = demo();
  doc.nodes[0]!.sequence!.groups = ["process", "pump"];
  doc.nodes[1]!.sequence!.groups = ["process", "pipe"];
  const valve = structuredClone(doc.nodes[0]!);
  valve.id = "valve";
  valve.businessData.dataBindings[0]!.id = "v";
  doc.dataSources.bindings.valve = { ...doc.dataSources.bindings.device!, nodeId: "valve" };
  doc.nodes.push(valve);
  const editor = createHeadlessEditor({ initialDocument: doc });
  const step = { ...valve.sequence!, after: "measured", relation: "finish" as const };
  editor.execute(createSetSequenceStepCommand("valve", step));
  const saved = editor.exportDocument();
  expect(planSequence(saved).starts?.get("valve")).toBe(1000);
  editor.execute(createSetSequenceStepCommand("valve", { ...step, relation: "same" }));
  expect(planSequence(editor.exportDocument()).starts?.get("valve")).toBe(500);
  editor.undo();
  editor.setSelectedNodeIds(["measured"]);
  editor.execute(createDeleteNodesCommand({ targetIds: ["measured"] }));
  expect(planSequence(editor.exportDocument()).error).toBe("missing");
  editor.undo();
  expect(editor.exportDocument()).toEqual(saved);
  editor.redo();
  expect(planSequence(editor.exportDocument()).error).toBe("missing");
  editor.undo();
  editor.setSelectedNodeIds(["device", "measured", "valve"]);
  editor.copySelectedNodes();
  const other = playbackDocument(createHeadlessEditor().exportDocument());
  other.dataSources.connections.station!.baseUrl = "https://other.test";
  const target = createHeadlessEditor({ initialDocument: other });
  target.execute(createPasteNodesCommand(editor.getSnapshot().session.clipboard));
  const pasted = target.exportDocument();
  expect(pasted.nodes[4]!.sequence?.after).toBe(pasted.nodes[3]!.id);
  expect(planSequence(pasted).starts?.get(pasted.nodes[4]!.id)).toBe(1000);
  editor.execute(
    createSetSequenceStepCommand("device", { ...step, after: "valve", relation: "same" }),
  );
  expect(planSequence(editor.exportDocument()).error).toBe("cycle");
});

it("persists second-cycle waits and locates unreachable finish on the waiting step", () => {
  const doc = demo();
  doc.nodes[0]!.sequence!.groups = ["process", "pump"];
  doc.nodes[1]!.sequence!.groups = ["process"];
  doc.nodes[0]!.sequence!.cycles = 0;
  const step = doc.nodes[1]!.sequence!;
  Object.assign(step, { relation: "cycles", threshold: 2, delay: 0 });
  const saved = createHeadlessEditor({ initialDocument: doc }).exportDocument();
  expect(planSequence(saved).starts?.get("measured")).toBe(1600);
  step.relation = "finish";
  delete step.threshold;
  expect(checkMotionPublish(doc).issues).toContainEqual(
    expect.objectContaining({
      code: "sequence",
      nodeId: "measured",
      detail: "unreachable · device",
      severity: "error",
    }),
  );
});

it("releases an event once per run and drops all waits on timeout and replay", () => {
  const doc = demo();
  const step = doc.nodes[1]!.sequence!;
  Object.assign(step, {
    relation: "event",
    signal: "open",
    delay: 0,
    timeoutMs: 300,
    onTimeout: "stop",
  });
  const { frame, pending } = manualFrames();
  const seekSimulation = vi.fn(),
    setMotionSimulation = vi.fn();
  const states: ScenarioState[] = [];
  const player = createScenarioPlayer(
    () => ({ seekSimulation, setMotionSimulation }),
    (s) => states.push(s),
  );
  try {
    player.playSequence(doc);
    frame(0);
    frame(100);
    for (let i = 0; i < 5; i++) player.emitSequenceEvent("open");
    frame(200);
    expect(seekSimulation.mock.calls.at(-1)?.[0]).toMatchObject([{ at: 0 }, { at: 100 }]);
    player.playSequence(doc);
    frame(0);
    frame(300);
    expect(states.at(-1)?.outcome).toBe("timedOut");
    expect(pending.size).toBe(0);
    expect(setMotionSimulation).toHaveBeenLastCalledWith(null);
    step.onTimeout = "continue";
    player.playSequence(doc);
    frame(0);
    frame(400);
    expect(seekSimulation.mock.calls.at(-1)?.[0]).toMatchObject([{ at: 0 }, { at: 300 }]);
  } finally {
    player.close();
    vi.unstubAllGlobals();
  }
});
it("latches a condition on a fractional animation frame and resets on replay", () => {
  const doc = demo();
  const step = doc.nodes[1]!.sequence!;
  Object.assign(step, { relation: "progress", threshold: 25, delay: 0 });
  expect(planSequence(doc).starts?.get("measured")).toBe(200);
  delete step.threshold;
  step.relation = "condition";
  step.signal = "ready";
  const { frame } = manualFrames();
  const seekSimulation = vi.fn();
  const player = createScenarioPlayer(
    () => ({ seekSimulation, setMotionSimulation: vi.fn() }),
    () => {},
  );
  try {
    player.playSequence(doc);
    frame(0);
    frame(16.67);
    player.setSequenceCondition("ready", true);
    player.setSequenceCondition("ready", false);
    expect(seekSimulation.mock.calls.at(-1)?.[0]).toMatchObject([{ at: 0 }, { at: 16 }]);
    player.playSequence(doc);
    frame(0);
    frame(1000);
    expect(seekSimulation.mock.calls.at(-1)?.[0]).toHaveLength(1);
  } finally {
    player.close();
    vi.unstubAllGlobals();
  }
});

it("reports a guaranteed stop before completion without scheduling that step", () => {
  const doc = demo();
  const step = doc.nodes[1]!.sequence!;
  Object.assign(step, { relation: "finish", delay: 0, timeoutMs: 300, onTimeout: "stop" });
  const plan = planSequence(doc);
  expect(plan.duration).toBe(300);
  expect(plan.starts?.has("measured")).toBe(false);
  expect(checkMotionPublish(doc).issues).toContainEqual(
    expect.objectContaining({
      code: "sequence",
      nodeId: "measured",
      detail: "timeoutStop · device",
    }),
  );
});

it("moves the first clip and its dependents through save, reopen and undo", () => {
  const doc = demo();
  const editor = createHeadlessEditor({ initialDocument: doc });
  editor.execute(
    createSetSequenceStepCommand("device", { ...doc.nodes[0]!.sequence!, delay: 200 }),
  );
  const reopened = createHeadlessEditor({ initialDocument: editor.exportDocument() });
  expect([...planSequence(reopened.exportDocument()).starts!]).toEqual([
    ["device", 200],
    ["measured", 700],
  ]);
  editor.undo();
  expect(planSequence(editor.exportDocument()).starts?.get("device")).toBe(0);
});

it("keeps the device reading when a concurrent pipe track supplies no temperature", () => {
  const doc = demo();
  doc.nodes[1]!.sequence!.delay = 0;
  const packets = sequenceFrames(doc, planSequence(doc).starts!);
  expect(packets[0]!.frame.nodeBindingValues.device).toMatchObject({ t: 1 });
});

it("samples saved numeric keys at local endpoints and midpoint across repeated cycles", () => {
  const doc = demo();
  const step = doc.nodes[1]!.sequence!;
  step.cycles = 2;
  step.inputs[1]!.keyframes = [
    { at: 0, value: 10 },
    { at: 500, value: 90 },
  ];
  const saved = createHeadlessEditor({ initialDocument: doc }).exportDocument();
  const packets = sequenceFrames(saved, planSequence(saved).starts!);
  const speed = (at: number) => packets[1]!.sample!(at).pipeBindingValues.measured?.speed;
  expect([500, 750, 1000, 1500, 750].map(speed)).toEqual([10, 50, 10, 90, 50]);
});

it("solves cubic time and bounds overshooting readings", () => {
  const doc = demo();
  const input = doc.nodes[1]!.sequence!.inputs[1]!;
  for (const [easing, expected] of [
    [{ x1: 0, y1: 0, x2: 1, y2: 0 }, 50],
    [{ x1: 0, y1: 1, x2: 0, y2: 1 }, 119.2976],
    ["back", 120],
    ["elastic", 120],
    ["bounce", 101.25],
  ] as const) {
    input.keyframes = [{ at: 500, value: 120, easing }];
    const saved = createHeadlessEditor({ initialDocument: doc }).exportDocument();
    expect(
      sequenceFrames(saved, planSequence(saved).starts!)[1]!.sample!(750).pipeBindingValues.measured
        ?.speed,
    ).toBeCloseTo(expected);
  }
  input.keyframes = [{ at: 500, value: 120, easing: { x1: -1, y1: 0, x2: 1, y2: 1 } }];
  expect(() => createHeadlessEditor({ initialDocument: doc })).toThrow();
});
