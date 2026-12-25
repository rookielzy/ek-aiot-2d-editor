import { exportFrames } from "../runtime/frameExport";
import { processDocument } from "./pipePlaybackFixture";
import {
  registerLottieEffect,
  registerRiveEffect,
  createHeadlessEditor,
  inspectSvg,
  createRotationEditor,
} from "../index";
import { motionFieldKey, motionIssueKey } from "../types/schema";
import { registerMotionEffect } from "../runtime/customEffect";
import { createScenarioPlayer } from "../runtime/scenarioPlayer";
import {
  applyStageBindingValues,
  projectDataSourceRuntimeValues,
} from "../data-sources/runtime-bridge";
import { deviceStates } from "../runtime/styleRules";
import { ROTATION_FEEDBACK_LABELS } from "../runtime/rotation";
import { MaterialCategory, DEFAULT_ROTATION_TIMING, type RotationTiming } from "../types/schema";
import Konva from "konva";
import { createDefaultCanvasConfig } from "../headless";
import { onTestFinished, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createStage } from "../createStage";
import { EditorMode, EditorTool } from "../types/interaction";
import {
  device,
  manualFrames,
  measuredPipe,
  overlay,
  pipe,
  stubCanvas,
} from "./pipePlaybackFixture";

beforeEach(stubCanvas);

function setup(
  withCommit = true,
  resolveMaterialByType?: NonNullable<Parameters<typeof createStage>[1]>["resolveMaterialByType"],
) {
  const container = document.createElement("div");
  document.body.append(container);
  const onSelectionChange = vi.fn(),
    onBindingSelectionChange = vi.fn(),
    onBindingPositionCommit = vi.fn(),
    onNodesVisualPatch = vi.fn();
  const onRotationEnd = vi.fn();
  const handle = createStage(container, {
    resolveMaterialByType,
    onRotationEnd,
    onSelectionChange,
    onBindingSelectionChange,
    onBindingPositionCommit: withCommit ? onBindingPositionCommit : undefined,
    onNodesVisualPatch,
  });
  onTestFinished(() => {
    handle.destroy();
    container.remove();
  });
  handle.setNodes([device()]);
  const text = handle.stage.findOne<Konva.Group>("#device")!.findOne<Konva.Text>("Text")!;
  const hit = vi.spyOn(handle.stage, "getIntersection").mockReturnValue(text);
  const mouse = (type: string, x = 50, y = 50) =>
    handle.stage.content.dispatchEvent(
      new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true }),
    );
  mouse("mouseenter");
  return {
    angle: () =>
      handle.stage.findOne<Konva.Group>("#device")!.findOne<Konva.Rect>("Rect")!.rotation(),
    onRotationEnd,
    handle,
    text,
    hit,
    mouse,
    onSelectionChange,
    onBindingSelectionChange,
    onBindingPositionCommit,
    onNodesVisualPatch,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

it("shows a constant illustrative angle without a spin direction or ticking clock", () => {
  const { handle } = setup();
  const { pending } = manualFrames();
  const node = device();
  node.motion = {
    rotation: {
      enabled: true,
      direction: "counterclockwise",
      rpm: 15,
      pivotX: 50,
      pivotY: 50,
      parameter: { source: "constant", target: "angle", value: 37 },
    },
  };
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  handle.setNodes([node]);
  handle.setMode(EditorMode.DISPLAY);
  expect(
    handle.stage.findOne<Konva.Group>("#device")!.findOne<Konva.Rect>("Rect")!.rotation(),
  ).toBe(37);
  const label = handle.stage.findOne<Konva.Text>(".rotation-illustration")!.text();
  expect(label).toContain("示意");
  expect(label).not.toMatch(/[↻↺]/);
  expect(pending.size).toBe(0);
});

it("retargets the visible angle while immediately showing the latest opening", () => {
  const { handle } = setup();
  const { frame, pending } = manualFrames();
  const node = device();
  node.motion = {
    rotation: {
      enabled: true,
      direction: "clockwise",
      rpm: 15,
      pivotX: 50,
      pivotY: 50,
      parameter: {
        source: "linear",
        target: "angle",
        propertyId: "opening",
        inputStart: 0,
        inputEnd: 100,
        outputStart: 0,
        outputEnd: 90,
        followMs: 200,
      },
    },
  };
  handle.setNodes([node]);
  handle.setMode(EditorMode.DISPLAY);
  const group = handle.stage.findOne<Konva.Group>("#device")!;
  const angle = () => group.findOne<Konva.Rect>("Rect")!.rotation();
  const readout = () => group.findOne<Konva.Text>(".rotation-feedback")?.text();
  const send = (opening: number | string) => handle.setBindingValues({}, { device: { opening } });
  send(20);
  expect(angle()).toBe(18);
  send(80);
  frame(0);
  frame(100);
  expect(angle()).toBe(45);
  send(40);
  expect(readout()).toContain("40");
  expect(angle()).toBe(45);
  frame(200);
  expect(angle()).toBe(40.5);
  send(40);
  frame(300);
  expect(angle()).toBe(36);
  expect(pending.size).toBe(0);
  send(123);
  expect(readout()).toMatch(/123.*越界/);
  send("63");
  expect(readout()).toMatch(/opening.*类型/);
  expect(pending.size).toBe(0);
  expect(node.visual.rotation).toBe(90);
});

it("integrates signed speed changes without losing phase or the independent run signal", () => {
  const { handle } = setup();
  const { frame, pending } = manualFrames();
  const node = device();
  node.motion = {
    rotation: {
      enabled: true,
      direction: "clockwise",
      rpm: 15,
      pivotX: 50,
      pivotY: 50,
      feedback: { propertyId: "run", running: true },
      parameter: { source: "direct", target: "rpm", propertyId: "speed", followMs: 200 },
    },
  };
  handle.setNodes([node]);
  handle.setMode(EditorMode.DISPLAY);
  const group = handle.stage.findOne<Konva.Group>("#device")!;
  const angle = () => group.findOne<Konva.Rect>("Rect")!.rotation();
  const readout = () => group.findOne<Konva.Text>(".rotation-feedback")?.text();
  const send = (speed: number | null) =>
    handle.setBindingValues({}, { device: { run: true, speed } });
  send(null);
  expect(handle.inspectMotion?.("device")?.rotation).toMatchObject({
    status: "degraded",
    feedback: "running",
    inputs: [
      expect.objectContaining({ propertyId: "run", quality: "ok" }),
      expect.objectContaining({ propertyId: "speed", quality: "empty" }),
    ],
  });
  send(30);
  frame(0);
  frame(1000);
  expect(angle()).toBe(180);
  send(-30);
  expect(readout()).toMatch(/运行.*实测.*-30/);
  expect(handle.stage.findOne(".rotation-illustration")).toBeUndefined();
  expect(angle()).toBe(180);
  frame(1100);
  expect(angle()).toBeCloseTo(189);
  frame(1200);
  expect(angle()).toBeCloseTo(180);
  frame(1500);
  expect(angle()).toBeCloseTo(126);
  send(0);
  frame(2000);
  expect(angle()).toBeCloseTo(108);
  expect(pending.size).toBe(0);
  send(60);
  frame(2200);
  frame(2500);
  expect(angle()).toBeCloseTo(180);
  send(1e308);
  frame(4500);
  expect(Number.isFinite(angle())).toBe(true);
  send(30);
  frame(4700);
  const recovered = angle();
  frame(4800);
  expect(angle()).toBeCloseTo((recovered + 18) % 360);
  send(null);
  expect(readout()).toMatch(/运行.*空值/);
  expect(pending.size).toBe(0);
});

it("displays live feedback independently of text, pauses and gaps in playback", () => {
  const { handle } = setup();
  const { frame, pending } = manualFrames();
  const node = device();
  node.businessData.dataBindings = [];
  node.motion = {
    rotation: {
      enabled: true,
      direction: "clockwise",
      rpm: 30,
      pivotX: 50,
      pivotY: 50,
      feedback: { propertyId: "run", running: 42, offline: 17 },
      fallback: { feedback: { wrongType: "hold" } },
    },
  };
  handle.setNodes([node]);
  handle.setMode(EditorMode.DISPLAY);
  const group = handle.stage.findOne<Konva.Group>("#device")!;
  const angle = () => group.findOne<Konva.Rect>("Rect")!.rotation();
  const marker = () => group.findOne<Konva.Text>(".rotation-feedback")?.text();
  const send = (run?: number | string | null) =>
    handle.setBindingValues({ "other:run": 42 }, { device: run === undefined ? {} : { run } });
  expect(marker()).toContain("等待首包");
  send(42);
  expect(marker()).toContain("运行");
  frame(1000);
  frame(1500);
  send(42);
  frame(2000);
  expect(angle()).toBe(180);
  send("42");
  expect(marker()).toContain('类型不符 "42"');
  expect(marker()).toContain("末态");
  expect(angle()).toBe(180);
  expect(pending.size).toBe(0);
  send(42);
  expect(pending.size).toBe(1);
  send("42");
  expect(pending.size).toBe(0);
  send(null);
  expect(marker()).toContain("空值");
  send(42);
  frame(3000);
  frame(3500);
  expect(angle()).toBe(90);
  send();
  expect(marker()).toContain("通信中断");
  expect(pending.size).toBe(0);
  send(42);
  frame(20000);
  expect(angle()).toBe(0);
  frame(20500);
  expect(angle()).toBe(90);
  handle.setMotionPaused(true);
  send(17);
  expect(marker()).toContain("离线");
  expect(pending.size).toBe(0);
  handle.setMode(EditorMode.EDIT);
  expect(marker()).toBeUndefined();
});

it("starts recovered feedback on its first frame while another device keeps the clock alive", () => {
  const { handle } = setup();
  const { frame, pending } = manualFrames();
  const rotation = {
    enabled: true,
    direction: "clockwise" as const,
    rpm: 30,
    pivotX: 50,
    pivotY: 50,
    feedback: { propertyId: "run", running: 42, offline: 17 },
  };
  const north = { ...device(), motion: { rotation } };
  handle.setNodes([north, { ...north, id: "south" }]);
  handle.setMode(EditorMode.DISPLAY);
  const body = (id: string) =>
    handle.stage.findOne<Konva.Group>("#" + id)!.findOne<Konva.Rect>("Rect")!;
  const southMarker = () =>
    handle.stage.findOne<Konva.Group>("#south")!.findOne<Konva.Text>(".rotation-feedback");
  const both = { device: { run: 42 }, south: { run: 42 } };
  handle.setBindingValues({}, both);
  frame(0);
  frame(500);
  const unchanged = southMarker();
  handle.setBindingValues({}, { south: { run: 42 } }, undefined, undefined, {
    device: "interrupted",
  });
  frame(1000);
  expect(southMarker() === unchanged).toBe(true);
  expect(body("south").rotation()).toBe(180);
  handle.setBindingValues({}, both);
  frame(1500);
  expect(body("device").rotation()).toBe(0);
  expect(body("south").rotation()).toBe(270);
  frame(2000);
  expect(body("device").rotation()).toBe(90);
  expect(pending.size).toBe(1);
  handle.setMode(EditorMode.PREVIEW);
  expect(handle.stage.findOne<Konva.Text>(".rotation-feedback")?.text()).toContain("等待首包");
  expect(pending.size).toBe(0);
});

it("rotates only the process illustration body around its pivot on the pipe clock", () => {
  const { handle, onNodesVisualPatch } = setup();
  const { frame, pending } = manualFrames();
  const rect = device();
  rect.motion = {
    rotation: { enabled: true, direction: "counterclockwise", rpm: 15, pivotX: 25, pivotY: 75 },
  };
  handle.setNodes([rect, pipe("free")]);
  const group = handle.stage.findOne<Konva.Group>("#device")!;
  const body = group.findOne<Konva.Rect>("Rect")!;
  const text = group.findOne<Konva.Text>("Text")!;
  const original = text.getAbsolutePosition();
  const marker = () => handle.stage.findOne<Konva.Text>(".rotation-illustration");
  handle.setMode(EditorMode.DISPLAY);
  frame(0);
  frame(1000);
  expect(body.rotation()).toBe(0);
  expect(marker()).toBeUndefined();
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  expect(pending.size).toBe(1);
  frame(2000);
  expect(body.rotation()).toBe(-90);
  expect(body.offset()).toEqual({ x: 25, y: 45 });
  expect(body.position()).toEqual(body.offset());
  expect(group.rotation()).toBe(90);
  expect(text.getAbsolutePosition()).toEqual(original);
  expect(marker()?.text()).toContain("示意");
  handle.setMotionPaused(true);
  expect(handle.inspectMotion?.("device")?.rotation).toMatchObject({
    status: "paused",
    degrees: -90,
  });
  expect(pending.size).toBe(0);
  handle.setBindingValues({});
  frame(5000);
  expect(body.rotation()).toBe(-90);
  handle.setMode(EditorMode.EDIT);
  expect(body.rotation()).toBe(0);
  expect(body.position()).toEqual({ x: 0, y: 0 });
  expect(body.offset()).toEqual({ x: 0, y: 0 });
  expect(marker()).toBeUndefined();
  expect(onNodesVisualPatch).not.toHaveBeenCalled();
  handle.setMode(EditorMode.PREVIEW);
  frame(6000);
  frame(6500);
  expect(body.rotation()).toBe(-45);
  expect(handle.inspectMotion?.("device")?.rotation?.status).toBe("playing");
  // The unbound legacy pipe also plays in preview. Isolate the rotation clock.
  handle.setMotionViewer({ objects: { free: { paused: true } } });
  handle.setCanvasConfig(createDefaultCanvasConfig());
  expect(body.rotation()).toBe(0);
  expect(pending.size).toBe(0);
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  handle.destroy();
  expect(handle.inspectMotion?.("device")).toBeUndefined();
  expect(pending.size).toBe(0);
});

it("previews a draft locally or across the canvas and drops it on target loss or mode change", () => {
  const { handle, onNodesVisualPatch, onSelectionChange, mouse, hit } = setup();
  const { frame, pending } = manualFrames();
  const rotation = {
    enabled: true,
    direction: "clockwise" as const,
    rpm: 15,
    pivotX: 50,
    pivotY: 50,
  };
  const other = { ...device(), id: "other", motion: { rotation } };
  const nodes = [device(), other, pipe("free"), measuredPipe];
  const original = JSON.stringify(nodes);
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  handle.setNodes(nodes);
  handle.setBindingValues({ "pump:state": 1, "pump:speed": 40 });
  const body = (id: string) =>
    handle.stage.findOne<Konva.Group>("#" + id)!.findOne<Konva.Rect>("Rect")!;
  const draft = {
    nodeId: "device",
    rotation: { ...rotation, rpm: 30 },
    paused: false,
    rate: 1 as const,
  };
  handle.setMotionPreview({ ...draft, scope: "rule" });
  frame(0);
  frame(500);
  expect(body("device").rotation()).toBe(90);
  expect(body("other").rotation()).toBe(0);
  hit.mockReturnValue(body("device"));
  mouse("mousedown");
  mouse("mouseup");
  expect(onSelectionChange).toHaveBeenCalledWith(["device"]);
  handle.setMotionPreview({ ...draft, scope: "object", paused: true });
  expect(pending.size).toBe(0);
  expect(body("device").rotation()).toBe(90);
  handle.setMotionPreview({ ...draft, scope: "canvas", rate: 2 });
  frame(4000);
  frame(4250);
  expect(body("device").rotation()).toBe(180);
  expect(body("other").rotation()).toBe(45);
  expect(handle.inspectMotion?.("free")?.activeEffects).toContain("flow");
  expect(overlay(handle.stage, "free").dashOffset()).toBeCloseTo(12);
  expect(overlay(handle.stage, "measured").dashOffset()).toBe(0);
  handle.setMotionPreview(null);
  expect(body("device").rotation()).toBe(0);
  expect(body("other").rotation()).toBe(0);
  expect(overlay(handle.stage, "free").dashOffset()).toBe(0);
  expect(pending.size).toBe(0);
  handle.setMotionPreview({ ...draft, scope: "canvas" });
  handle.setNodes([other]);
  expect(pending.size).toBe(0);
  handle.setNodes(nodes);
  expect(pending.size).toBe(0);
  handle.setMotionPreview({ ...draft, scope: "canvas" });
  frame(5000);
  frame(5500);
  handle.setMode(EditorMode.PREVIEW);
  expect(body("device").rotation()).toBe(0);
  expect(body("other").rotation()).toBe(0);
  expect(JSON.stringify(nodes)).toBe(original);
  expect(onNodesVisualPatch).not.toHaveBeenCalled();
});

it("preserves paused phase on material refresh and starts a replacement document at zero", () => {
  const { handle, angle } = setup();
  const { frame } = manualFrames();
  const node = device();
  node.motion = {
    rotation: { enabled: true, direction: "clockwise", rpm: 15, pivotX: 50, pivotY: 50 },
  };
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  handle.setNodes([node]);
  handle.setMode(EditorMode.DISPLAY);
  frame(0);
  frame(1000);
  handle.setMotionPaused(true);
  expect(angle()).toBe(90);
  handle.refreshMaterialDependentNodes();
  expect(angle()).toBe(90);
  handle.setNodes([structuredClone(node)]);
  expect(angle()).toBe(0);
});

it("keeps opposite directions identifiable on the individual bodies when paused", () => {
  const { handle } = setup();
  const left = device();
  const right = { ...device(), id: "other" };
  left.motion = {
    rotation: { enabled: true, direction: "counterclockwise", rpm: 15, pivotX: 25, pivotY: 75 },
  };
  right.motion = { rotation: { ...left.motion.rotation!, direction: "clockwise" } };
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  handle.setNodes([left, right]);
  handle.setMode(EditorMode.DISPLAY);
  handle.setMotionPaused(true);
  const direction = (id: string) =>
    handle.stage
      .findOne<Konva.Group>("#" + id)!
      .findOne<Konva.Text>(".rotation-direction")
      ?.text();
  expect(direction("device")).toBe("↺");
  expect(direction("other")).toBe("↻");
  handle.setMode(EditorMode.EDIT);
  expect(direction("device")).toBeUndefined();
});

describe("Stage pipe playback", () => {
  it("keeps signed phase and displays an independent static arrow only with measured flow", () => {
    const { handle } = setup();
    const { frame, pending } = manualFrames();
    handle.setNodes([
      pipe("signed", {
        flowSpeedMode: "signed",
        flowSpeedBinding: { connectionId: "station", deviceId: "pump", propertyId: "speed" },
        signedFlow: { fullScale: 100, start: 2, stop: 1 },
      }),
    ]);
    handle.setMode(EditorMode.DISPLAY);
    const line = overlay(handle.stage, "signed");
    const update = (speed?: number) =>
      handle.setBindingValues({}, undefined, undefined, { signed: { speed } });
    const waiting = () => handle.stage.findOne<Konva.Text>(".pipe-state")?.isVisible();
    expect(waiting()).toBe(true);
    update(0);
    expect(waiting()).toBe(false);
    update(NaN);
    expect(waiting()).toBe(true);
    update(25);
    frame(0);
    frame(100);
    expect(line.dashOffset()).toBeCloseTo(21);
    update(-25);
    expect(line.dashOffset()).toBeCloseTo(21);
    frame(150);
    expect(line.dashOffset()).toBeCloseTo(22.5);
    handle.setMotionViewer({ mode: "static" });
    const arrow = handle.stage.findOne<Konva.Arrow>(".pipe-runtime-arrow")!;
    const label = () => handle.stage.findOne<Konva.Text>(".pipe-state")?.text();
    update(-1.5);
    expect(label()).toContain("反向");
    expect(arrow.visible()).toBe(true);
    expect(arrow.points()[0]).toBeGreaterThan(arrow.points()[2]!);
    expect(handle.stage.findOne<Konva.Arrow>("Arrow")!.pointerAtEnding()).toBe(true);
    update(0);
    expect(label()).toContain("停止");
    expect(arrow.visible()).toBe(false);
    update();
    expect(label()).toContain("等待");
    update(1.5);
    expect(label()).toContain("停止");
    expect(pending.size).toBe(0);
  });
  it("holds the running direction through a zero speed knot above the stop threshold", () => {
    const { handle } = setup();
    handle.setNodes([
      pipe("signed", {
        flowSpeedMode: "signed",
        flowSpeedBinding: { connectionId: "a", deviceId: "pump", propertyId: "speed" },
        signedFlow: { fullScale: 100, start: 60, stop: 1, segments: [{ at: 50, speed: 0 }] },
      }),
    ]);
    handle.setMode(EditorMode.DISPLAY);
    handle.setMotionViewer({ mode: "static" });
    for (const speed of [70, 50, 55]) handle.setBindingValues({ "pump:speed": speed });
    expect(handle.stage.findOne<Konva.Text>(".pipe-state")?.text()).toContain("正向");
  });
  it("does not inherit a running deadband when rebinding the same pipe", () => {
    const { handle } = setup();
    const bind = (connectionId: string) =>
      handle.setNodes([
        pipe("signed", {
          flowSpeedMode: "signed",
          flowSpeedBinding: { connectionId, deviceId: "pump", propertyId: "speed" },
          signedFlow: { fullScale: 100, start: 2, stop: 1 },
        }),
      ]);
    bind("a");
    handle.setMode(EditorMode.DISPLAY);
    handle.setMotionViewer({ mode: "static" });
    handle.setBindingValues({ "pump:speed": 25 });
    handle.setBindingValues({ "pump:speed": 1.5 });
    const status = () => handle.stage.findOne<Konva.Text>(".pipe-state")?.text();
    expect(status()).toContain("正向");
    bind("b");
    expect(status()).toContain("停止");
  });
  it("resets stopped pipe dashOffset when rewinding simulation replay", () => {
    const { handle } = setup();
    handle.setNodes([
      pipe("signed", {
        flowSpeedMode: "signed",
        flowSpeedBinding: { connectionId: "station", deviceId: "meter", propertyId: "flow" },
        signedFlow: { fullScale: 100, start: 2, stop: 1 },
      }),
    ]);
    handle.setMode(EditorMode.PREVIEW);
    const line = overlay(handle.stage, "signed");
    const frames = [
      {
        at: 0,
        frame: {
          nodeBindingValues: {},
          feedbackIssues: {},
          pipeBindingValues: { signed: { speed: 25 } },
        },
      },
      {
        at: 1000,
        frame: {
          nodeBindingValues: {},
          feedbackIssues: {},
          pipeBindingValues: { signed: { speed: 0 } },
        },
      },
    ];
    handle.seekSimulation(frames, 500);
    const offsetAt500 = line.dashOffset();
    expect(offsetAt500).not.toBe(0);
    handle.seekSimulation(frames, 1200);
    handle.seekSimulation(frames, 500);
    expect(line.dashOffset()).toBeCloseTo(offsetAt500);
  });
  it("exports the current preview phase once and stops on an unmatched direction", async () => {
    const { handle } = setup();
    const { frame, pending } = manualFrames();
    const nodes = [measuredPipe];
    const original = JSON.stringify(nodes);
    handle.setNodes(nodes);
    handle.setMode(EditorMode.PREVIEW);
    const send = (flow: number) =>
      handle.setBindingValues({}, undefined, undefined, { measured: { flow, speed: 40 } });
    send(1);
    expect(pending.size).toBe(0);
    handle.setMotionViewer({ previewSource: "live" });
    const line = overlay(handle.stage, "measured");
    frame(0);
    frame(100);
    const canvas = document.createElement("canvas");
    vi.spyOn(canvas, "toBlob").mockImplementation((cb) => cb(new Blob(["png"])));
    vi.spyOn(handle.stage, "toCanvas").mockImplementation(() => {
      expect(line.isVisible()).toBe(true);
      expect(line.dashOffset()).toBeCloseTo(20);
      return canvas;
    });
    await handle.exportPng({ pixelRatio: 2 });
    expect(line.dashOffset()).toBeCloseTo(20);
    expect(pending.size).toBe(1);
    frame(200);
    expect(line.dashOffset()).toBeCloseTo(16);
    send(3);
    expect(pending.size).toBe(0);
    expect(JSON.stringify(nodes)).toBe(original);
  });

  it("advances all pipes from one frame timestamp and preserves phase across speed and direction changes", () => {
    const { handle } = setup();
    const { frame, pending } = manualFrames();
    handle.setNodes([pipe("free"), measuredPipe]);
    handle.setMode(EditorMode.DISPLAY);
    const free = overlay(handle.stage, "free");
    const measured = overlay(handle.stage, "measured");
    const update = (flow: number, speed: number) =>
      handle.setBindingValues({}, undefined, undefined, { measured: { flow, speed } });
    update(1, 40);
    expect(pending.size).toBe(1);
    frame(0);
    expect(free.dashOffset()).toBe(0);
    frame(100);
    expect(free.dashOffset()).toBeCloseTo(12);
    expect(measured.dashOffset()).toBeCloseTo(20);
    update(1, 80);
    frame(150);
    expect(measured.dashOffset()).toBeCloseTo(16);
    update(2, 40);
    frame(200);
    expect(measured.dashOffset()).toBeCloseTo(18);
    expect(pending.size).toBe(1);
  });

  it("pauses only this display, keeps readings live and resumes from the latest input", () => {
    const { handle, text } = setup();
    const other = setup().handle;
    const { frame, pending } = manualFrames();
    const nodes = [device(), measuredPipe];
    const original = JSON.stringify(nodes);
    for (const display of [handle, other]) {
      display.setNodes(nodes);
      display.setMode(EditorMode.DISPLAY);
      display.setBindingValues({ "pump:state": 1, "pump:speed": 40 });
    }
    const line = overlay(handle.stage, "measured");
    frame(0);
    frame(100);
    handle.setMotionPaused(true);
    handle.setBindingValues({ "pump:state": 2, "pump:speed": 20 }, { device: { t: 35 } });
    expect(text.text()).toBe("温度: 35.0 °C");
    expect(line.isVisible()).toBe(true);
    expect(pending.size).toBe(1);
    frame(200);
    expect(overlay(other.stage, "measured").dashOffset()).toBeCloseTo(16);
    other.destroy();
    expect(pending.size).toBe(0);
    handle.setMotionPaused(false);
    frame(10_000);
    expect(line.dashOffset()).toBeCloseTo(20);
    frame(10_100);
    expect(line.dashOffset()).toBeCloseTo(22);
    handle.setMotionPaused(true);
    handle.setBindingValues({ "pump:state": 1, "pump:speed": -25 });
    handle.setMotionPaused(false);
    expect(pending.size).toBe(0);
    expect(line.isVisible()).toBe(true);
    expect(line.dashOffset()).toBeCloseTo(22);
    expect(JSON.stringify(nodes)).toBe(original);
  });

  it("releases idle frames and clears a temporary pause when leaving display", () => {
    const { handle } = setup();
    const { pending } = manualFrames();
    handle.setNodes([measuredPipe]);
    handle.setMode(EditorMode.DISPLAY);
    const line = overlay(handle.stage, "measured");
    expect(line.isVisible()).toBe(true);
    expect(pending.size).toBe(0);
    const values = { "pump:state": 1, "pump:speed": 40 };
    handle.setBindingValues(values);
    expect(pending.size).toBe(1);
    handle.setBindingValues({ "pump:state": 1 });
    expect(pending.size).toBe(0);
    handle.setBindingValues(values);
    handle.setMotionPaused(true);
    handle.setMode(EditorMode.PREVIEW);
    expect(line.isVisible()).toBe(false);
    handle.setMode(EditorMode.DISPLAY);
    expect(pending.size).toBe(1);
    handle.setMode(EditorMode.EDIT);
    expect(pending.size).toBe(0);
    handle.setMode(EditorMode.DISPLAY);
    handle.setNodes([]);
    expect(pending.size).toBe(0);
    handle.setNodes([measuredPipe]);
    expect(pending.size).toBe(1);
    handle.destroy();
    handle.setMotionPaused(false);
    expect(pending.size).toBe(0);
  });

  it("does not replay time spent in a hidden tab", () => {
    const { handle } = setup();
    const { frame, pending } = manualFrames();
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    handle.setMode(EditorMode.DISPLAY);
    handle.setNodes([pipe("free")]);
    frame(0);
    frame(100);
    hidden.mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(pending.size).toBe(0);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    frame(30_050);
    expect(overlay(handle.stage, "free").dashOffset()).toBeCloseTo(12);
  });
});

describe("Stage measurement points", () => {
  it("keeps the badge above the top port direction handle", () => {
    const { handle } = setup();
    const node = device();
    node.visual.rotation = 0;
    node.visual.y = 200;
    node.businessData.dataBindings = [];
    node.connectionPorts = [
      {
        id: "out",
        name: "Out",
        role: "outlet",
        category: "process-piping",
        position: { x: 0.25, y: 0 },
        outward: { x: 0, y: -1 },
      },
    ];
    handle.setNodes([node]);
    handle.setEditBindingOverlays({ nodeDeviceLabels: { device: "Pump" } });
    handle.setSelection(["device"]);
    handle.setConnectionPortEditTarget({ nodeId: "device", selectedPortId: "out" });
    const badge = handle.stage.findOne(".binding-device")!.getClientRect();
    const port = handle.stage.findOne(".connection-port-direction-handle")!.getClientRect();
    expect(badge.y + badge.height + 5).toBeLessThan(port.y);
  });
  it("does not drag a replacement node after clearing the point synchronously replaces the document", () => {
    const { handle, mouse, text, hit, onBindingSelectionChange, onNodesVisualPatch } = setup();
    mouse("mousedown");
    mouse("mouseup");
    onBindingSelectionChange.mockImplementationOnce(() => handle.setNodes([device()]));
    hit.mockReturnValue(text.getParent()!.findOne<Konva.Rect>("Rect")!);
    mouse("mousedown");
    mouse("mousemove", 90, 100);
    mouse("mouseup", 90, 100);
    expect(onNodesVisualPatch).not.toHaveBeenCalled();
  });
  it("discards a drag on destroy and ignores a late window mouseup", () => {
    const { handle, mouse, onBindingPositionCommit } = setup();
    mouse("mousedown");
    mouse("mousemove", 90, 100);
    handle.destroy();
    window.dispatchEvent(new MouseEvent("mouseup", { clientX: 90, clientY: 100 }));
    expect(onBindingPositionCommit).not.toHaveBeenCalled();
  });
  it("restores preview when no host can commit a drag", () => {
    const { mouse, text } = setup(false);
    mouse("mousedown");
    mouse("mousemove", 90, 100);
    mouse("mouseup", 90, 100);
    expect(text.position()).toEqual({ x: 5, y: -20 });
  });
  it("moves the group without changing the point's local position", () => {
    const { mouse, hit, text, onBindingPositionCommit, onNodesVisualPatch } = setup();
    hit.mockReturnValue(text.getParent()!.findOne<Konva.Rect>("Rect")!);
    mouse("mousedown");
    mouse("mousemove", 65, 65);
    expect(text.getParent()!.position()).toEqual({ x: 35, y: 35 });
    expect(text.position()).toEqual({ x: 5, y: -20 });
    mouse("mouseup", 65, 65);
    expect(onNodesVisualPatch).toHaveBeenCalledOnce();
    expect(onBindingPositionCommit).not.toHaveBeenCalled();
  });
  it("preserves precise coordinates when returning to the starting point", () => {
    const { handle, mouse, text, onBindingPositionCommit } = setup();
    const node = device();
    node.businessData.dataBindings[0]!.relativeVisual.x = 5.123;
    handle.setNodes([node]);
    mouse("mousedown");
    mouse("mousemove", 38, 70);
    mouse("mouseup");
    expect(text.x()).toBe(5.123);
    expect(onBindingPositionCommit).not.toHaveBeenCalled();
  });
  it("shows badges on hover or selection and excludes all edit feedback from PNG, preview and display", async () => {
    const { handle, mouse, text } = setup();
    const { stage } = handle;
    handle.setEditBindingOverlays({
      nodeDeviceLabels: { device: "水泵1号" },
      missingBindingIdsByNode: { device: ["temp"] },
    });
    const badge = () => stage.findOne<Konva.Text>(".binding-device");
    expect(badge()).toBeUndefined();
    expect(stage.findOne(".binding-missing")?.isVisible()).toBe(true);
    mouse("mousemove");
    expect(badge()?.text()).toBe("水泵1号");
    mouse("mouseleave");
    expect(badge()).toBeUndefined();
    handle.setSelection(["device"]);
    handle.setSelectedBinding({ nodeId: "device", bindingId: "temp" });
    expect(badge()?.isVisible()).toBe(true);
    const canvas = document.createElement("canvas");
    vi.spyOn(canvas, "toBlob").mockImplementation((cb) => cb(new Blob(["png"])));
    vi.spyOn(stage, "toCanvas").mockImplementation(() => {
      expect(text.isVisible()).toBe(true);
      for (const name of ["device", "missing", "selected"])
        expect(stage.findOne(".binding-" + name)?.isVisible()).toBe(false);
      return canvas;
    });
    await handle.exportPng({ pixelRatio: 1 });
    expect(stage.findOne(".binding-selected")?.isVisible()).toBe(true);
    for (const mode of [EditorMode.PREVIEW, EditorMode.DISPLAY]) {
      handle.setMode(mode);
      mouse("mousemove");
      expect(badge()).toBeUndefined();
      expect(stage.findOne(".binding-missing")).toBeUndefined();
      expect(stage.findOne(".binding-selected")).toBeUndefined();
    }
  });

  it.each(["Escape", "blur", "mode", "tool", "nodes", "ports", "external selection"])(
    "restores a drag on %s and ignores late mouseup",
    (reason) => {
      const { handle, mouse, text, onBindingPositionCommit, onBindingSelectionChange } = setup();
      mouse("mousedown");
      mouse("mousemove", 38, 70);
      expect(text.position()).toEqual({ x: 15, y: -16 });
      const escape = () =>
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
      if (reason === "Escape") escape();
      if (reason === "blur") window.dispatchEvent(new Event("blur"));
      if (reason === "mode") handle.setMode(EditorMode.PREVIEW);
      if (reason === "tool") handle.setTool(EditorTool.DRAW_PIPE);
      if (reason === "nodes") handle.setNodes([device()]);
      if (reason === "external selection") handle.setSelectedBinding(null);
      if (reason === "ports") handle.setConnectionPortEditTarget({ nodeId: "device" });
      mouse("mouseup", 38, 70);
      expect(text.position()).toEqual({ x: 5, y: -20 });
      expect(onBindingPositionCommit).not.toHaveBeenCalled();
      if (reason === "Escape") {
        expect(onBindingSelectionChange).toHaveBeenCalledTimes(1);
        escape();
        expect(onBindingSelectionChange).toHaveBeenLastCalledWith(null);
      }
    },
  );

  it("converts screen deltas to the rotated, scaled owner's local space and commits once", () => {
    const { handle, mouse, text, onBindingPositionCommit, onNodesVisualPatch } = setup();
    handle.zoomBy(2);
    mouse("mousedown");
    handle.setSelectedBinding({ nodeId: "device", bindingId: "temp" });
    mouse("mousemove", 51, 51);
    expect(text.position()).toEqual({ x: 5, y: -20 });
    mouse("mousemove", 38, 70);
    expect(text.position()).toEqual({ x: 10, y: -18 });
    expect(handle.stage.content.style.cursor).toBe("grabbing");
    expect(onBindingPositionCommit).not.toHaveBeenCalled();
    mouse("mouseup", 38, 70);
    expect(onBindingPositionCommit).toHaveBeenCalledExactlyOnceWith({
      nodeId: "device",
      bindingId: "temp",
      x: 10,
      y: -18,
    });
    expect(onNodesVisualPatch).not.toHaveBeenCalled();
  });

  it("selects a visible point without transforming its owner, then returns to the owner", () => {
    const { handle, mouse, hit, text, onBindingSelectionChange, onSelectionChange } = setup();
    mouse("mousemove");
    expect(handle.stage.content.style.cursor).toBe("grab");
    expect(handle.stage.findOne(".binding-hover")).toBeDefined();
    mouse("mousedown");
    mouse("mouseup");
    expect(onSelectionChange).toHaveBeenCalledWith(["device"]);
    expect(onBindingSelectionChange).toHaveBeenCalledWith({ nodeId: "device", bindingId: "temp" });
    const transformer = handle.stage.findOne<Konva.Transformer>("Transformer")!;
    expect(transformer.visible()).toBe(false);
    expect(handle.stage.findOne(".binding-selected")?.getLayer()).toBe(transformer.getLayer());
    hit.mockReturnValue(text.getParent()!.findOne<Konva.Rect>("Rect")!);
    mouse("mousedown");
    mouse("mouseup");
    expect(onBindingSelectionChange).toHaveBeenLastCalledWith(null);
    expect(transformer.visible()).toBe(true);
  });
  it("separates edit/preview samples from display values across label and format changes", () => {
    const { handle, text } = setup();
    expect(text.getAttr("bindingId")).toBe("temp");
    expect(text.getAttr("nodeId")).toBe("device");
    handle.setBindingValues({}, { device: { t: 42 } });
    expect(text.text()).toBe("温度: -- °C");
    handle.setEditBindingOverlays({ editPreviewValues: { device: { t: 26.42 } } });
    expect(text.text()).toBe("温度: 26.4 °C");
    const node = device();
    const binding = node.businessData.dataBindings[0]!;
    binding.format.showLabel = false;
    handle.setNodes([node]);
    expect(text.text()).toBe("26.4 °C");
    handle.setMode(EditorMode.PREVIEW);
    binding.format = { unit: "", precision: 0, prefix: "[", suffix: "]", showLabel: false };
    handle.setNodes([node]);
    handle.setEditBindingOverlays({
      editPreviewValues: { device: { t: 1 } },
      editPreviewEnumLabels: { device: { t: "运行中" } },
    });
    expect(text.text()).toBe("[运行中]");
    handle.setMode(EditorMode.DISPLAY);
    expect(text.text()).toBe("[42]");
  });
});

function trial(options: Partial<RotationTiming>) {
  const { handle, onRotationEnd, angle } = setup();
  const clock = manualFrames();
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  const preview = {
    scope: "rule",
    nodeId: "device",
    paused: false,
    rate: 1,
    rotation: {
      enabled: true,
      rpm: 60,
      direction: "clockwise",
      pivotX: 50,
      pivotY: 50,
      timing: { ...DEFAULT_ROTATION_TIMING, ...options },
    },
  } as const;
  handle.setMotionPreview(preview);
  clock.frame(0);
  return { ...clock, handle, angle, preview, onRotationEnd };
}

it.each(["restart", "ignore"] as const)(
  "pauses a finite trial, handles %s and releases the clock on completion",
  (retrigger) => {
    const { handle, onRotationEnd, frame, angle, preview, pending } = trial({
      iterations: 1,
      retrigger,
      delayMs: 100,
      easing: "quadratic",
    });
    frame(350);
    expect(angle()).toBe(22.5);
    handle.setMotionPreview({ ...preview, paused: true });
    frame(5000);
    expect(angle()).toBe(22.5);
    handle.setMotionPreview(preview, "trigger");
    expect(angle()).toBe(retrigger === "restart" ? 0 : 22.5);
    frame(6000);
    frame(7100);
    expect(angle()).toBe(360);
    expect(onRotationEnd.mock.calls).toEqual([["device", "completed"]]);
    expect(pending.size).toBe(0);
    handle.setMotionPreview(preview, "trigger");
    expect(angle()).toBe(0);
    handle.setMotionPreview(null);
    expect(pending.size).toBe(0);
  },
);

it.each([
  ["hold", 90, 90],
  ["reset", 0, 0],
  ["position", 270, 270],
  ["cycle", 180, 360],
  ["transition", 225, 360],
  ["decelerate", 157.5, 180],
] as const)("stops via %s without reporting completion", (stop, mid, end) => {
  const { handle, frame, angle, preview, pending, onRotationEnd } = trial({
    stop,
    stopPercent: 75,
    stopMs: 500,
  });
  frame(250);
  handle.setMotionPreview(preview, "stop");
  frame(500);
  expect(angle()).toBeCloseTo(mid);
  frame(1000);
  expect(angle()).toBeCloseTo(end);
  expect(pending.size).toBe(0);
  expect(onRotationEnd.mock.calls).toEqual([["device", "stopped"]]);
  handle.setMotionPreview(preview, "trigger");
  frame(1200);
  frame(1450);
  expect(angle()).toBeCloseTo(90);
});

it("interrupts a normal coast immediately on feedback loss and clears its pending frame", () => {
  const { handle, onRotationEnd, angle } = setup();
  const { frame, pending } = manualFrames();
  const node = device();
  node.motion = {
    rotation: {
      enabled: true,
      rpm: 60,
      direction: "clockwise",
      pivotX: 50,
      pivotY: 50,
      feedback: { propertyId: "run", running: true },
      timing: { ...DEFAULT_ROTATION_TIMING, stop: "decelerate" },
    },
  };
  handle.setNodes([node]);
  handle.setMode(EditorMode.DISPLAY);
  const send = (run: boolean | null) => handle.setBindingValues({}, { device: { run } });
  send(true);
  frame(0);
  frame(250);
  send(false);
  frame(500);
  expect(angle()).toBeCloseTo(157.5);
  send(null);
  expect(pending.size).toBe(0);
  expect(onRotationEnd.mock.calls).toEqual([["device", "interrupted"]]);
  send(true);
  frame(9000);
  frame(9250);
  expect(angle()).toBeCloseTo(90);
  handle.destroy();
  expect(pending.size).toBe(0);
});

it("keeps phase when choosing how to stop or retrigger a running trial", () => {
  const { handle, frame, angle, preview } = trial({});
  frame(250);
  const rotation = {
    ...preview.rotation,
    timing: { ...preview.rotation.timing, stop: "hold", retrigger: "ignore" } as const,
  };
  handle.setMotionPreview({ ...preview, rotation }, "trigger");
  expect(angle()).toBe(90);
  handle.setMotionPreview({ ...preview, rotation }, "stop");
  expect(angle()).toBe(90);
});

it("respects stopped feedback on retrigger and rebases on recovery beside a running sibling", () => {
  const { handle, frame, angle, preview } = trial({});
  handle.setMotionPreview(null);
  handle.setNodes([device(), { ...device(), id: "other", motion: { rotation: preview.rotation } }]);
  const active = {
    ...preview,
    scope: "canvas" as const,
    sample: true,
    rotation: { ...preview.rotation, feedback: { propertyId: "run", running: true } },
  };
  handle.setMotionPreview(active);
  frame(0);
  frame(250);
  expect(angle()).toBe(90);
  const stopped = { ...active, sample: false };
  handle.setMotionPreview(stopped);
  handle.setMotionPreview(stopped, "trigger");
  frame(600);
  expect(angle()).toBe(90);
  handle.setMotionPreview(active);
  frame(5000);
  expect(angle()).toBe(0);
  frame(5250);
  expect(angle()).toBe(90);
});

it("coasts gently from the start of an exponential turn", () => {
  const { handle, frame, angle, preview, pending } = trial({
    stop: "decelerate",
    easing: "exponential",
  });
  handle.setMotionPreview(preview, "stop");
  frame(500);
  expect(angle()).toBeCloseTo(0.61);
  expect(pending.size).toBe(0);
});

it("does not create movement on a zero speed stop", () => {
  const { handle, frame, angle, preview, pending } = trial({ stop: "transition" });
  const still = { ...preview, rotation: { ...preview.rotation, rpm: 0 } };
  handle.setMotionPreview(still, "stop");
  frame(250);
  expect(angle()).toBe(0);
  expect(pending.size).toBe(0);
});

it("shows the current direction during the return leg", () => {
  const { handle, frame, angle } = trial({ alternate: true, iterations: 2, intervalMs: 200 });
  const legend = () => handle.stage.findOne<Konva.Text>(".rotation-illustration")!.text();
  frame(1100);
  expect(legend()).toContain("↻");
  frame(1450);
  expect(angle()).toBe(-90);
  expect(legend()).toContain("↺");
});

it("keeps timed preview phase through a speed change, zero and resume", () => {
  const { handle, frame, angle, preview, pending } = trial({
    delayMs: 100,
    intervalMs: 200,
    alternate: true,
  });
  frame(1550);
  expect(angle()).toBe(-90);
  const speed = (rpm: number) =>
    handle.setMotionPreview({ ...preview, rotation: { ...preview.rotation, rpm } });
  speed(30);
  frame(2050);
  expect(angle()).toBe(-180);
  speed(0);
  frame(5000);
  expect(pending.size).toBe(0);
  expect(angle()).toBe(-180);
  speed(60);
  frame(6000);
  frame(6250);
  expect(angle()).toBe(-270);
});

it("breathes on the body only, restores on exit and explicitly fades measurements", () => {
  const { handle, text } = setup();
  const { frame, pending } = manualFrames();
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  const group = handle.stage.findOne<Konva.Group>("#device")!;
  const rect = group.findOne<Konva.Rect>("Rect")!;
  const transform = {
    enabled: true,
    target: "body",
    kind: "breathe",
    periodMs: 2000,
    alternate: true,
  } as const;
  const draft = { nodeId: "device", scope: "rule", rate: 1, paused: false, transform } as const;
  handle.setMotionPreview(draft);
  frame(0);
  frame(1000);
  expect(rect.getAbsoluteOpacity()).toBeCloseTo(0.4);
  expect(text.getAbsoluteOpacity()).toBe(1);
  handle.setMotionPreview(null);
  expect(rect.getAbsoluteOpacity()).toBe(1);
  expect(pending.size).toBe(0);
  handle.setMotionPreview({ ...draft, transform: { ...transform, target: "whole" } });
  frame(2000);
  frame(3000);
  expect(text.getAbsoluteOpacity()).toBeCloseTo(0.4);
  expect(group.opacity()).toBe(1);
  handle.setMotionPreview(null);
  expect(text.getAbsoluteOpacity()).toBe(1);
});

it("reconstructs scale and absolute travel from design geometry on every cycle", () => {
  const { handle, text, onNodesVisualPatch } = setup();
  const { frame } = manualFrames();
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  const group = handle.stage.findOne<Konva.Group>("#device")!;
  const rect = group.findOne<Konva.Rect>("Rect")!;
  const position = text.getAbsolutePosition();
  const designBounds = group.getClientRect();
  const base = { enabled: true, target: "body", periodMs: 2000, alternate: true } as const;
  const draft = { nodeId: "device", scope: "rule", rate: 1, paused: false } as const;
  handle.setMotionPreview({
    ...draft,
    transform: { ...base, kind: "scale", uniform: false, x: 2, y: 0.5, pivotX: 50, pivotY: 50 },
  });
  frame(0);
  frame(1000);
  expect(rect.getAbsoluteScale().x).toBeCloseTo(4);
  expect(group.getClientRect()).toEqual(designBounds);
  expect(rect.getAbsoluteScale().y).toBeCloseTo(1.5);
  expect(rect.getAbsolutePosition().x).toBeCloseTo(-25);
  expect(text.getAbsolutePosition()).toEqual(position);
  handle.setMotionPreview(null);
  handle.setMotionPreview({
    ...draft,
    transform: {
      ...base,
      kind: "move",
      space: "absolute",
      fromX: 20,
      fromY: 20,
      toX: 120,
      toY: 50,
    },
  });
  frame(2000);
  frame(3000);
  frame(203000);
  expect(rect.getAbsolutePosition().x).toBeCloseTo(120);
  expect(rect.getAbsolutePosition().y).toBeCloseTo(50);
  expect(group.position()).toEqual({ x: 20, y: 20 });
  frame(204000);
  expect(rect.getAbsolutePosition()).toEqual({ x: 20, y: 20 });
  expect(onNodesVisualPatch).not.toHaveBeenCalled();
});

it("labels process-only travel on text and the full material, isolating the static design", () => {
  const container = document.createElement("div");
  const handle = createStage(container, {
    resolveMaterialByType: (type) =>
      type === "pump"
        ? {
            type,
            name: type,
            thumbnail: "",
            category: "hvac",
            defaultVisual: { renderType: "image", width: 100, height: 60, src: "" },
          }
        : null,
  });
  onTestFinished(() => handle.destroy());
  const { frame, pending } = manualFrames();
  const transform = {
    kind: "move",
    enabled: true,
    target: "body",
    space: "relative",
    fromX: 0,
    fromY: 0,
    toX: 100,
    toY: 0,
    alternate: true,
    periodMs: 2000,
  } as const;
  const nodes = ["pump", "text_single"].map((type) => ({
    ...device(),
    id: type,
    type,
    businessData: { dataBindings: [] },
    motion: { transform },
  }));
  handle.setNodes(nodes);
  handle.setMode(EditorMode.DISPLAY);
  expect(pending.size).toBe(0);
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  frame(0);
  frame(1000);
  for (const [id, shape] of [
    ["pump", "Image"],
    ["text_single", "Text"],
  ] as const) {
    const group = handle.stage.findOne<Konva.Group>("#" + id)!;
    expect(group.findOne(shape)!.getAbsolutePosition().x).toBeCloseTo(120);
    expect(group.x()).toBe(20);
  }
  expect(handle.stage.findOne<Konva.Text>(".transform-illustration")?.text()).toContain("示意");
  handle.setMode(EditorMode.EDIT);
  expect(pending.size).toBe(0);
});

it("ignores a direct transform preview targeting a connection route", () => {
  const { handle } = setup();
  const { pending } = manualFrames();
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  handle.setNodes([
    {
      ...device(),
      type: "connection_route",
      geometryData: {
        kind: "connection_route",
        connectionId: "link",
        mode: "orthogonal",
        waypoints: [],
        points: [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
        ],
        clearance: 8,
        leadLength: 16,
      },
    },
  ]);
  handle.setMotionPreview({
    nodeId: "device",
    scope: "rule",
    paused: false,
    rate: 1,
    transform: {
      kind: "opacity",
      target: "whole",
      enabled: true,
      periodMs: 1000,
      alternate: true,
      min: 0,
      max: 1,
    },
  });
  expect(
    handle.stage
      .findOne<Konva.Group>("#device")!
      .findOne<Konva.Arrow>("Arrow")!
      .getAbsoluteOpacity(),
  ).toBe(1);
  expect(pending.size).toBe(0);
});

it("isolates paused and static instances while the other stage keeps breathing", () => {
  const first = setup().handle,
    second = setup().handle;
  const { frame, pending } = manualFrames();
  const node = device();
  node.motion = {
    transform: { kind: "breathe", enabled: true, periodMs: 2000, target: "body", alternate: true },
  };
  for (const handle of [first, second]) {
    handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
    handle.setNodes([node]);
    handle.setMode(EditorMode.DISPLAY);
  }
  const opacity = (handle: typeof first) =>
    handle.stage.findOne<Konva.Group>("#device")!.findOne<Konva.Rect>("Rect")!.getAbsoluteOpacity();
  frame(0);
  frame(500);
  first.setMotionPaused(true);
  expect(first.stage.findOne(".transform-illustration")).toBeDefined();
  frame(1000);
  expect(opacity(first)).toBeCloseTo(0.7);
  expect(opacity(second)).toBeCloseTo(0.4);
  first.setMode(EditorMode.EDIT);
  expect(opacity(first)).toBe(1);
  second.destroy();
  expect(pending.size).toBe(0);
});

it("resolves live styles from latest fields, keeping feedback outside hidden paint", () => {
  const { handle } = setup();
  const node = device();
  const run = {
    id: "run",
    name: "Running",
    priority: 50,
    enabled: true,
    propertyId: "run",
    equals: true,
    fill: "#00ff00",
  };
  const hot = { ...run, id: "hot", name: "Hot", priority: 80, propertyId: "hot", fill: "#ff8800" };
  const fault = {
    ...run,
    id: "fault",
    name: "Fault",
    priority: 100,
    propertyId: "fault",
    fill: "#ff0000",
    opacity: 0,
    visible: false,
  };
  node.motion = {
    styles: [run, hot, fault, { ...run, id: "outline", fill: undefined, stroke: "#222222" }],
  };
  handle.setNodes([node]);
  handle.setMode(EditorMode.DISPLAY);
  const body = () => handle.stage.findOne<Konva.Group>("#device")!.findOne<Konva.Rect>("Rect")!;
  handle.setBindingValues({}, { device: { run: true, hot: true, fault: true } });
  expect(body().fill()).toBe("#ff0000");
  expect(body().visible()).toBe(false);
  expect(handle.inspectMotion?.("device")?.styles.find((s) => s.id === "hot")).toMatchObject({
    status: "overridden",
    priority: 80,
    decisions: [{ property: "fill", reason: "priority", winner: "fault", final: "#ff0000" }],
  });
  expect(body().stroke()).toBe("#222222");
  handle.setBindingValues({}, { device: { hot: true, fault: true } });
  const marker = handle.stage.findOne<Konva.Text>(".style-feedback")!;
  expect(marker.isVisible()).toBe(true);
  expect(marker.text()).toContain("Fault");
  expect(marker.text()).toContain("!");
  handle.setBindingValues({}, { device: { run: true, hot: true, fault: false } });
  expect(body().fill()).toBe("#ff8800");
  expect(body().opacity()).toBe(1);
  expect(body().stroke()).toBe("#222222");
  handle.setNodes([{ ...node, motion: { styles: [run] } }]);
  expect(body().fill()).toBe("#00ff00");
  handle.setMode(EditorMode.EDIT);
  expect(body().fill()).toBe("#ffffff");
  expect(node.visual).toEqual(device().visual);
  const { frame } = manualFrames();
  handle.setMotionPreview({
    nodeId: "device",
    scope: "object",
    paused: false,
    rate: 1,
    styles: [{ ...run, alternateWith: "#112233", periodMs: 1000 }],
    styleValues: { run: true },
  });
  frame(0);
  frame(500);
  expect(body().fill()).toBe("#112233");
  expect(handle.inspectMotion?.("device")?.styles[0]).toMatchObject({
    field: { quality: "ok" },
    decisions: [{ final: "#112233" }],
  });
  handle.setMotionPreview(null);
  expect(body().fill()).toBe("#ffffff");
});

it("samples text style gradients without coloring bitmap placeholders or borrowing flat values", () => {
  const { handle } = setup();
  const rule = {
    id: "heat",
    name: "Heat",
    enabled: true,
    propertyId: "t",
    min: 10,
    max: 30,
    priority: 10,
    fill: "#000000",
    gradientTo: "#ffffff",
  };
  const nodes = ["text_single", "pump"].map((type) => ({
    ...device(),
    id: type,
    type,
    businessData: { dataBindings: [] },
    motion: { styles: [rule] },
  }));
  handle.setNodes(nodes);
  handle.setMode(EditorMode.DISPLAY);
  const text = handle.stage.findOne<Konva.Group>("#text_single")!.findOne<Konva.Text>("Text")!;
  handle.setBindingValues({ "pump:t": 20 });
  expect(text.fill()).toBe("#ffffff");
  handle.setBindingValues({}, { text_single: { t: 20 }, pump: { t: 20 } });
  expect(text.fill()).toBe("#808080");
  expect(handle.stage.findOne<Konva.Group>("#pump")!.findOne(".style-feedback")).toBeUndefined();
  handle.setBindingValues({}, { text_single: { t: null } });
  expect(text.fill()).toBe("#ffffff");
});

it("shares an object style preview sample with rotation and keeps monitoring alternation static", () => {
  const { handle, angle } = setup();
  const { frame, pending } = manualFrames();
  const run = {
    id: "run",
    name: "Run",
    enabled: true,
    propertyId: "run",
    equals: true,
    priority: 50,
    fill: "#00ff00",
    alternateWith: "#ffffff",
    periodMs: 1000,
  };
  const rotation = {
    enabled: true,
    direction: "clockwise" as const,
    rpm: 15,
    pivotX: 50,
    pivotY: 50,
    feedback: { propertyId: "run", running: true },
  };
  handle.setNodes([{ ...device(), motion: { rotation } }]);
  handle.setMotionPreview({
    nodeId: "device",
    scope: "object",
    paused: false,
    rate: 1,
    styles: [run],
    styleValues: { run: true },
  });
  frame(0);
  frame(500);
  expect(angle()).toBe(45);
  handle.setMotionPreview(null);
  handle.setNodes([{ ...device(), motion: { styles: [run] } }]);
  handle.setMode(EditorMode.DISPLAY);
  handle.setBindingValues({}, { device: { run: true } });
  expect(pending.size).toBe(0);
  expect(handle.stage.findOne<Konva.Group>("#device")!.findOne<Konva.Rect>("Rect")!.fill()).toBe(
    "#00ff00",
  );
});

it.each(["cycle", "decelerate"] as const)(
  "interrupts %s despite stale feedback while mixed targets keep moving",
  (stop) => {
    const { handle, angle, onRotationEnd } = setup();
    const { frame, pending } = manualFrames();
    handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
    const node = device();
    const base = { enabled: true, periodMs: 2000, alternate: true, target: "body" } as const;
    const scale = {
      ...base,
      kind: "scale",
      uniform: true,
      x: 1.2,
      y: 1,
      pivotX: 50,
      pivotY: 50,
    } as const;
    node.motion = {
      styles: [
        {
          id: "run",
          name: "Running",
          priority: 50,
          enabled: true,
          propertyId: "run",
          equals: true,
          fill: "#00ff00",
        },
        {
          id: "hot",
          name: "Hot",
          priority: 80,
          enabled: true,
          propertyId: "hot",
          equals: true,
          fill: "#ff8800",
        },
      ],
      rotation: {
        enabled: true,
        direction: "clockwise",
        rpm: 60,
        pivotX: 50,
        pivotY: 50,
        feedback: { propertyId: "run", running: true },
        timing: { ...DEFAULT_ROTATION_TIMING, stop },
      },
      transform: {
        ...scale,
        additional: [
          { ...scale, x: 1.1 },
          { ...base, kind: "move", space: "relative", fromX: 0, fromY: 0, toX: 0, toY: 40 },
          { ...base, target: "whole", kind: "opacity", min: 0.2, max: 1 },
        ],
      },
    };
    handle.setNodes([node]);
    handle.setMode(EditorMode.DISPLAY);
    const group = handle.stage.findOne<Konva.Group>("#device")!;
    const body = group.findOne<Konva.Rect>("Rect")!;
    const text = group.findOne<Konva.Text>("Text")!;
    handle.setBindingValues({}, { device: { run: true } });
    frame(0);
    frame(250);
    expect(angle()).toBe(90);
    expect(body.fill()).toBe("#00ff00");
    handle.setBindingValues({}, { device: { run: false, hot: true } });
    frame(500);
    handle.setBindingValues({}, { device: { run: false, hot: true } }, undefined, undefined, {
      device: stop === "decelerate" ? "bad" : "interrupted",
    });
    expect(angle()).toBe(0);
    expect(onRotationEnd.mock.calls).toEqual([["device", "interrupted"]]);
    expect(text.getAbsoluteOpacity()).toBeCloseTo(0.6);
    frame(1000);
    expect(body.getParent()!.scaleX()).toBeCloseTo(1.32);
    expect(body.getParent()!.x()).toBeCloseTo(4);
    expect(body.fill()).toBe("#ff8800");
    expect(text.getParent()!.scaleX()).toBe(1);
    expect(text.getAbsoluteOpacity()).toBeCloseTo(1);
    handle.setNodes([
      { ...node, motion: { styles: node.motion.styles }, visual: { ...node.visual, opacity: 0.7 } },
    ]);
    const restored = handle.stage.findOne<Konva.Group>("#device")!.findOne<Konva.Rect>("Rect")!;
    expect(restored.getAbsoluteOpacity()).toBeCloseTo(0.7);
    expect(restored.fill()).toBe("#ff8800");
    handle.destroy();
    expect(pending.size).toBe(0);
  },
);

it("applies per-object viewer controls on the shared clock and respects system changes", () => {
  const media = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", () => media);
  const { handle, angle } = setup();
  const { frame, pending } = manualFrames();
  const node = device();
  node.motion = {
    rotation: { enabled: true, direction: "clockwise", rpm: 15, pivotX: 50, pivotY: 50 },
  };
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  handle.setNodes([node, pipe("free")]);
  handle.setMode(EditorMode.PREVIEW);
  handle.setMotionViewer({ rate: 2, objects: { device: { paused: true } } });
  frame(0);
  frame(50);
  expect(angle()).toBe(0);
  expect(overlay(handle.stage, "free").dashOffset()).toBeCloseTo(12);
  expect(handle.stage.findOne(".pipe-illustration")).toBeDefined();
  handle.setMotionViewer({ objects: { free: { mode: "static" } } });
  frame(550);
  expect(angle()).toBe(45);
  expect(overlay(handle.stage, "free").dashOffset()).toBeCloseTo(12);
  media.matches = true;
  media.dispatchEvent(new Event("change"));
  expect(pending.size).toBe(0);
  media.matches = false;
  media.dispatchEvent(new Event("change"));
  frame(5000);
  frame(5500);
  expect(angle()).toBe(90);
  handle.setMotionViewer({ mode: "static" });
  expect(pending.size).toBe(0);
  handle.destroy();
  media.dispatchEvent(new Event("change"));
  expect(pending.size).toBe(0);
  vi.unstubAllGlobals();
});

it("opts into live preview, resets feedback on source changes and never resumes a stopped device", () => {
  const { handle, angle, onRotationEnd, text } = setup();
  const { frame, pending } = manualFrames();
  const node = device();
  node.motion = {
    rotation: {
      enabled: true,
      direction: "clockwise",
      rpm: 15,
      pivotX: 50,
      pivotY: 50,
      feedback: { propertyId: "run", running: true },
      timing: { ...DEFAULT_ROTATION_TIMING },
    },
  };
  handle.setNodes([node, measuredPipe]);
  const send = (run: boolean) =>
    handle.setBindingValues({}, { device: { run, t: run ? 23 : 45 } }, undefined, {
      measured: { flow: run ? 1 : 0, speed: 40 },
    });
  send(true);
  handle.setMode(EditorMode.PREVIEW);
  expect(pending.size).toBe(0);
  handle.setMotionViewer({ previewSource: "live", rate: 2 });
  expect(text.text()).toContain("23.0");
  frame(0);
  frame(500);
  expect(angle()).toBe(90);
  expect(overlay(handle.stage, "measured").dashOffset()).toBeCloseTo(8);
  handle.setMotionViewer({});
  expect(onRotationEnd).not.toHaveBeenCalled();
  expect(pending.size).toBe(0);
  expect(text.text()).toContain("--");
  handle.setMotionViewer({ previewSource: "live", paused: true });
  send(false);
  expect(text.text()).toContain("45.0");
  handle.setMotionViewer({ previewSource: "live" });
  expect(pending.size).toBe(0);
  expect(handle.stage.findOne<Konva.Text>(".rotation-feedback")?.text()).toContain("停机");
  handle.setMode(EditorMode.DISPLAY);
  handle.setMotionViewer({ previewSource: "none" });
  send(true);
  expect(pending.size).toBe(1);
});

it("does not replay a feedback stop transition after a host pause", () => {
  const { handle, angle } = setup();
  const { frame, pending } = manualFrames();
  const node = device();
  node.motion = {
    rotation: {
      enabled: true,
      direction: "clockwise",
      rpm: 15,
      pivotX: 50,
      pivotY: 50,
      feedback: { propertyId: "run", running: true },
      timing: { ...DEFAULT_ROTATION_TIMING, stop: "cycle" },
    },
  };
  handle.setNodes([node]);
  handle.setMode(EditorMode.DISPLAY);
  handle.setBindingValues({}, { device: { run: true } });
  frame(0);
  frame(500);
  expect(angle()).toBe(45);
  handle.setMotionPaused(true);
  handle.setBindingValues({}, { device: { run: false } });
  handle.setMotionPaused(false);
  expect(pending.size).toBe(0);
});

it("keeps direction and missing input identifiable on a static pipe without refreshing unrelated badges", () => {
  const { handle } = setup();
  const { pending } = manualFrames();
  handle.setNodes([measuredPipe, pipe("free")]);
  handle.setMode(EditorMode.DISPLAY);
  handle.setMotionViewer({ mode: "static" });
  const marker = handle.stage.findOne(".pipe-illustration");
  const direction = () => handle.stage.findOne<Konva.Text>(".pipe-state")?.text();
  expect(direction()).toContain("等待");
  for (const [flow, label] of [
    [1, "正向"],
    [2, "反向"],
    [0, "停止"],
  ] as const) {
    handle.setBindingValues({}, undefined, undefined, { measured: { flow, speed: 40 } });
    expect(direction()).toContain(label);
    expect(handle.stage.findOne(".pipe-illustration") === marker).toBe(true);
    expect(pending.size).toBe(0);
  }
});

it("rotates only a matching host impeller and retains static feedback on a version mismatch", () => {
  const { handle } = setup(true, (type) => ({
    type,
    name: "custom",
    category: MaterialCategory.HVAC,
    thumbnail: "",
    defaultVisual: { renderType: "image", width: 100, height: 60 },
    impeller: { partId: "shaft", version: "2", pivotX: 30, pivotY: 40, radius: 12 },
  }));
  const { frame, pending } = manualFrames();
  const pump = device();
  pump.type = "custom";
  pump.visual.scaleX = -2;
  pump.connectionPorts = [
    {
      id: "out",
      name: "Out",
      role: "outlet",
      category: "process-piping",
      position: { x: 0.25, y: 0 },
      outward: { x: 0, y: -1 },
    },
  ];
  const rotation = {
    target: { kind: "impeller", partId: "shaft", version: "2" },
    enabled: true,
    direction: "clockwise",
    rpm: 30,
    pivotX: 30,
    pivotY: 40,
    feedback: { propertyId: "run", running: 42, offline: 17 },
    parameter: { source: "direct", target: "rpm", propertyId: "speed", followMs: 0 },
  } as const;
  const neighbor = {
    ...pump,
    id: "neighbor",
    visual: { ...pump.visual, x: 80, y: 40, scaleX: 1, scaleY: 1, rotation: 0 },
  };
  handle.setNodes([{ ...pump, motion: { rotation } }, neighbor]);
  handle.setSelection(["device"]);
  handle.setConnectionPortEditTarget({ nodeId: "device", selectedPortId: "out" });
  const port = () => handle.stage.findOne(".connection-port-direction-handle")!.getClientRect();
  const before = port();
  const move = vi.fn();
  handle.setMotionPreview({
    onPivot: move,
    nodeId: "device",
    rotation,
    sample: 42,
    numericSample: 30,
    scope: "rule",
    paused: false,
    rate: 1,
  });
  frame(0);
  frame(500);
  expect(handle.stage.findOne(".pump-impeller")!.rotation()).toBe(90);
  const grip = handle.stage.findOne(".motion-pivot")!;
  handle.zoomBy(1.5);
  const center = handle.stage.findOne(".pump-impeller")!.getAbsolutePosition();
  expect(grip.getAbsolutePosition().x).toBeCloseTo(center.x);
  expect(grip.getAbsolutePosition().y).toBeCloseTo(center.y);
  handle.zoomBy(1 / 1.5);
  grip.position({ x: 49, y: 1 });
  grip.fire("dragmove");
  grip.fire("dragend");
  expect(move).toHaveBeenCalledWith(50, 0);
  // World guide x=80 corresponds to local y=-20 after the 90° turn.
  grip.position({ x: 49, y: -21 });
  grip.fire("dragmove");
  expect(grip.x()).toBe(50);
  expect(grip.y()).toBeCloseTo(-20);
  handle.setMotionPreview({
    nodeId: "device",
    rotation: { ...rotation, pivotX: -10, pivotY: 120 },
    sample: 42,
    numericSample: 30,
    scope: "rule",
    paused: false,
    rate: 1,
  });
  const blade = handle.stage.findOne(".pump-impeller")!;
  const image = blade.getParent()!.getParent()!.findOne("Image")!;
  const axis = image.getAbsoluteTransform().point({ x: -10, y: 72 });
  expect(blade.getAbsolutePosition().x).toBeCloseTo(axis.x);
  expect(blade.getAbsolutePosition().y).toBeCloseTo(axis.y);
  expect(blade.getParent()?.position()).toEqual({ x: 30, y: 24 });
  const bounds = () => handle.stage.findOne("#device")!.getClientRect();
  const design = bounds();
  frame(1000);
  frame(1500);
  expect(blade.rotation()).not.toBe(0);
  expect(bounds()).toEqual(design);
  expect(port()).toEqual(before);
  handle.setMotionPreview(null);
  expect(handle.stage.findOne(".motion-pivot")).toBeUndefined();
  const packets: Record<string, number>[] = [
    { run: 42, speed: 30 },
    { run: 42, speed: 30 },
    { run: 42, speed: 60 },
    { run: 42 },
    {},
    { run: 17 },
  ];
  const frames = packets.map((device, i) => ({
    at: (i + 1) * 1000,
    frame: { nodeBindingValues: { device }, pipeBindingValues: {}, feedbackIssues: {} },
  }));
  function inspect(time: number) {
    handle.seekSimulation(frames, time);
    return {
      angle: handle.stage.findOne(".pump-impeller")!.rotation(),
      text: handle.stage.findOne<Konva.Text>(".rotation-feedback")!.text(),
    };
  }
  const times = [0, 1000, 2000, 3000, 3250, 4000, 4500, 5000, 6000];
  const forward = times.map(inspect);
  expect(forward[2]?.angle).toBeCloseTo(180);
  expect(forward[4]!.angle % 360).toBeCloseTo(90);
  expect(forward[5]?.text).toContain("运行");
  expect(forward[6]?.angle).toBe(forward[5]?.angle);
  expect(forward[8]?.text).toContain("离线");
  for (let i = times.length - 1; i >= 0; i--) expect(inspect(times[i]!)).toEqual(forward[i]);
  expect(pending.size).toBe(0);
  handle.setMotionSimulation(null);
  handle.setMode(EditorMode.DISPLAY);
  const send = (run: number | null, speed = 30) =>
    handle.setBindingValues({}, { device: { run, speed } });
  const read = () => handle.stage.findOne<Konva.Text>(".rotation-feedback")?.text();
  handle.setBindingValues({}, { device: { run: 42, speed: null } });
  const report = handle.inspectMotion?.("device")?.rotation;
  expect(report).toMatchObject({
    target: "impeller",
    feedback: "running",
    status: "degraded",
    playback: "stopped",
    parameterIssue: "empty",
  });
  expect(report?.inputs[0]).not.toHaveProperty("value");
  expect(pending.size).toBe(0);
  send(42);
  const rotor = handle.stage.findOne(".pump-impeller")!;
  expect(rotor.isListening()).toBe(false);
  const cover = handle.stage.findOne(".pump-cover")!;
  expect(cover.zIndex()).toBeGreaterThan(rotor.zIndex());
  expect(rotor.getParent()?.position()).toEqual({ x: 30, y: 24 });
  const fixed = [cover, handle.stage.findOne("Image")!, handle.stage.findOne("Text")!];
  const positions = () => fixed.map((s) => s.getAbsoluteTransform().getMatrix().slice());
  const initial = positions();
  frame(0);
  frame(1000);
  expect(rotor.rotation()).toBe(180);
  expect(positions()).toEqual(initial);
  frame(2000);
  expect(rotor.rotation() % 360).toBe(0);
  send(42, 0);
  expect(read()).toMatch(/运行.*0 rpm/);
  expect(pending.size).toBe(0);
  handle.setMotionViewer({ mode: "static" });
  for (const [value, label] of [
    [42, "运行"],
    [17, "离线"],
    [null, "未知"],
  ] as const) {
    send(value);
    expect(read()).toContain(label);
  }
  handle.setMotionViewer({});
  handle.setNodes([
    {
      ...pump,
      motion: { rotation: { ...rotation, target: { ...rotation.target, version: "1" } } },
    },
  ]);
  send(42);
  expect(handle.stage.findOne(".pump-impeller")).toBeUndefined();
  expect(handle.inspectMotion?.(pump.id)?.rotation?.status).toBe("missingPart");
  expect(read()).toMatch(/运行.*叶轮/);
  expect(pending.size).toBe(0);
});

it("keeps a legacy image fixed when running with only a marker", () => {
  const { handle } = setup(true, (type) => ({
    type,
    name: "legacy",
    category: MaterialCategory.HVAC,
    thumbnail: "",
    defaultVisual: { renderType: "image", width: 100, height: 60 },
  }));
  const { pending } = manualFrames();
  handle.setNodes([
    {
      ...device(),
      type: "legacy",
      motion: {
        rotation: {
          target: { kind: "marker" },
          enabled: true,
          direction: "clockwise",
          rpm: 30,
          pivotX: 50,
          pivotY: 50,
          feedback: { propertyId: "run", running: 42 },
        },
      },
    },
  ]);
  handle.setMode(EditorMode.DISPLAY);
  handle.setBindingValues({}, { device: { run: 42 } });
  expect(handle.stage.findOne<Konva.Text>(".rotation-feedback")?.text()).toBe("运行");
  expect(handle.stage.findOne("Image")!.rotation()).toBe(0);
  expect(handle.stage.findOne(".pump-impeller")).toBeUndefined();
  expect(pending.size).toBe(0);
});

function setupValve(mode: "limits" | "percent") {
  const valveHandle = { partId: "handle", version: "1", pivotX: 50, pivotY: 25, radius: 20 };
  const { handle } = setup(true, (type) => ({
    type,
    name: type,
    category: MaterialCategory.HVAC,
    thumbnail: "",
    defaultVisual: { renderType: "image", width: 100, height: 60 },
    valveHandle,
  }));
  const clock = manualFrames();
  const node = device();
  node.type = "valve";
  node.motion = {
    rotation: {
      enabled: true,
      direction: "clockwise",
      rpm: 0,
      pivotX: 50,
      pivotY: 25,
      target: {
        kind: "valve",
        mode,
        partId: "handle",
        version: "1",
        ...(mode === "limits" ? { closedPropertyId: "closed" } : {}),
      },
      parameter: {
        source: "linear",
        target: "angle",
        propertyId: "opening",
        inputStart: 0,
        inputEnd: 100,
        outputStart: 0,
        outputEnd: 90,
        followMs: 200,
      },
    },
  };
  handle.setNodes([node]);
  handle.setMode(EditorMode.DISPLAY);
  return {
    ...clock,
    handle,
    lever: () => handle.stage.findOne(".valve-handle")!,
    label: () => handle.stage.findOne<Konva.Text>(".rotation-feedback")!.text(),
  };
}
it("retargets only the valve handle and keeps the raw percentage visible in static mode", () => {
  const { handle, frame, pending, lever, label } = setupValve("percent");
  const send = (opening: number) => handle.setBindingValues({}, { device: { opening } });
  expect(lever().visible()).toBe(false);
  send(20);
  expect(lever().rotation()).toBe(18);
  send(80);
  frame(0);
  frame(100);
  expect(lever().rotation()).toBe(45);
  send(40);
  expect(label()).toContain("40%");
  frame(200);
  expect(lever().rotation()).toBe(40.5);
  frame(300);
  expect(lever().rotation()).toBe(36);
  handle.setMotionViewer({ mode: "static" });
  send(63);
  expect(lever().rotation()).toBeCloseTo(56.7);
  expect(label()).toContain("63%");
  send(123);
  expect(lever().rotation()).toBe(90);
  expect(label()).toMatch(/123%.*越界/);
  expect(handle.stage.findOne("Image")!.rotation()).toBe(0);
  expect(pending.size).toBe(0);
});

it("distinguishes conflicting valve switches, missing data, and unconfirmed travel", () => {
  const { handle, label, lever, pending } = setupValve("limits");
  const send = (opening: boolean | null | string, closed: boolean) =>
    handle.setBindingValues({}, { device: { opening, closed } });
  expect(label()).toContain("等待");
  send(true, false);
  expect(lever().rotation()).toBe(90);
  expect(label()).toContain("开到位");
  send(false, true);
  expect(label()).toContain("关到位");
  send(true, true);
  expect(label()).toContain("矛盾");
  expect(lever().visible()).toBe(false);
  expect(pending.size).toBe(0);
  send(false, false);
  expect(label()).toContain("未确认");
  send(null, true);
  expect(label()).toContain("空值");
  send("false", true);
  expect(label()).toContain("布尔");
  handle.setBindingValues({}, { device: { opening: true } });
  expect(label()).toContain("中断");
  expect(lever().visible()).toBe(false);
});

it("keeps valve selection bounds fixed when the readout changes length", () => {
  const { handle } = setupValve("percent");
  const bounds = () => handle.stage.findOne("#device")!.getClientRect();
  handle.setMode(EditorMode.EDIT);
  const original = bounds();
  handle.setMode(EditorMode.DISPLAY);
  handle.setBindingValues({}, { device: { opening: 123.123456 } });
  expect(bounds()).toEqual(original);
});

it("switches chiller artwork and independent static signals, isolating stale image loads", async () => {
  const images: HTMLImageElement[] = [];
  const NativeImage = globalThis.Image;
  vi.stubGlobal("Image", function () {
    const img = new NativeImage();
    images.push(img);
    return img;
  });
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  const { handle } = setup(true, (type) => ({
    type,
    name: type,
    thumbnail: "",
    category: "hvac",
    defaultVisual: {
      renderType: "image",
      width: 100,
      height: 60,
      src: type + ".svg",
      panelOffSrc: type + ".svg#panel-off",
    },
  }));
  const node = {
    ...device(),
    type: "chiller",
    motion: {
      styles: [
        {
          id: "run",
          enabled: true,
          priority: 1,
          name: "Run",
          propertyId: "run",
          equals: true,
          stateImage: "green",
          lamp: "#00ff00",
          panelVisible: true,
        },
        {
          id: "load",
          enabled: true,
          priority: 1,
          name: "Load",
          propertyId: "kw",
          min: 0,
          max: 100,
          loadPercent: true,
        },
      ],
    },
  };
  handle.setNodes([node]);
  handle.setMode(EditorMode.DISPLAY);
  const group = handle.stage.findOne<Konva.Group>("#device")!;
  const base = group.findOne<Konva.Image>("Image")!;
  const size = group.getClientRect();
  handle.setBindingValues({}, { device: { run: true, kw: 70 } });
  expect(group.findOne<Konva.Text>(".style-feedback")?.text()).toContain("Load 70%");

  expect(group.findOne(".signal-lamp")?.getAttr("fill")).toBe("#00ff00");
  expect(group.getClientRect()).toEqual(size);
  handle.setBindingValues({}, { device: {} }, undefined, undefined, { device: "interrupted" });

  expect(group.findOne<Konva.Text>(".style-feedback")?.text()).toContain("通信中断");
  expect(base.visible()).toBe(true);
  const green = images.find((img) => img.src.endsWith("green.svg"))!;
  green.dispatchEvent(new Event("load"));
  await Promise.resolve();
  expect(base.image()).not.toBe(green);
  handle.setBindingValues({}, { device: { run: true, kw: 75 } });
  expect(base.image()).toBe(green);
  const original = images.find((img) => img.src.endsWith("chiller.svg"))!;
  original.dispatchEvent(new Event("load"));
  await Promise.resolve();
  expect(base.image()).toBe(green);
  handle.setBindingValues({}, { device: { run: false } });
  expect(base.image()).toBe(original);
  const off = {
    id: "off",
    priority: 1,
    enabled: true,
    name: "Off",
    propertyId: "run",
    equals: false,
    panelVisible: false,
  };
  handle.setNodes([{ ...node, motion: { styles: [off] } }]);
  handle.setBindingValues({}, { device: { run: false } });
  const offImage = images.find((img) => img.src.endsWith("chiller.svg#panel-off"))!;
  offImage.dispatchEvent(new Event("load"));
  await Promise.resolve();
  expect(base.image()).toBe(offImage);
  handle.setBindingValues({}, { device: { run: true } });
  expect(base.image()).toBe(original);
  handle.setNodes([
    { ...node, motion: { styles: [{ ...node.motion.styles[0]!, stateImage: "broken" }] } },
  ]);
  handle.setBindingValues({}, { device: { run: true } });
  images.find((img) => img.src.endsWith("broken.svg"))!.dispatchEvent(new Event("error"));
  await Promise.resolve();
  expect(group.findOne<Konva.Text>(".style-feedback")?.text()).toContain("加载失败 · broken");
  expect(base.visible()).toBe(false);
});

it("plays route and pipe independently, follows new bends and releases the route clock", () => {
  const { handle } = setup();
  const { frame, pending } = manualFrames();
  const route = (y: number) => ({
    ...pipe("route"),
    type: "connection_route",
    geometryData: {
      kind: "connection_route" as const,
      connectionId: "link",
      mode: "free" as const,
      waypoints: [],
      clearance: 8,
      leadLength: 16,
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y },
      ],
      flowEnabled: true,
      arrowStart: true,
      flowBinding: { connectionId: "station", deviceId: "pump", propertyId: "state" },
      flowActiveValues: [1],
      flowReverseValues: [2],
      flowSpeed: 40,
    },
  });
  handle.setNodes([measuredPipe, route(40)]);
  handle.setMode(EditorMode.DISPLAY);
  const update = (flow: number) =>
    handle.setBindingValues({}, undefined, undefined, {
      measured: { flow: 1, speed: 40 },
      route: { flow },
    });
  update(2);
  frame(0);
  frame(100);
  expect(overlay(handle.stage, "measured").dashOffset()).toBeCloseTo(20);
  const line = overlay(handle.stage, "route");
  expect(line.dashOffset()).toBeCloseTo(4);
  handle.setNodes([measuredPipe, route(160)]);
  expect(overlay(handle.stage, "route").points()).toEqual([0, 0, 100, 0, 100, 160]);
  expect(overlay(handle.stage, "route").dashOffset()).toBeCloseTo(4);
  handle.setMotionViewer({ mode: "static" });
  const group = handle.stage.findOne<Konva.Group>("#route")!;
  const arrow = group.findOne<Konva.Arrow>(".pipe-runtime-arrow")!;
  expect(arrow.points()).toEqual([100, 90, 100, 70]);
  expect(arrow.visible()).toBe(true);
  update(1);
  expect(arrow.points()).toEqual([100, 70, 100, 90]);
  expect(group.findOne<Konva.Arrow>("Arrow")!.pointerAtBeginning()).toBe(true);
  handle.setMotionViewer({});
  handle.setNodes([]);
  expect(pending.size).toBe(0);
  handle.setNodes([route(160)]);
  expect(overlay(handle.stage, "route").visible()).toBe(true);
  expect(pending.size).toBe(1);
});

it("keeps both static direction arrows clear of a central crossing after rerouting", () => {
  const { handle } = setup();
  const path = (id: string, vertical: boolean) => ({
    ...pipe(id),
    type: "connection_route",
    visual: { ...pipe(id).visual, x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, strokeWidth: 16 },
    geometryData: {
      kind: "connection_route" as const,
      mode: "orthogonal" as const,
      connectionId: id,
      waypoints: [],
      clearance: 8,
      leadLength: 16,
      points: vertical
        ? [
            { x: 100, y: 0 },
            { x: 100, y: 200 },
          ]
        : [
            { x: 0, y: 100 },
            { x: 200, y: 100 },
          ],
      flowEnabled: true,
      flowSpeedMode: "signed" as const,
      flowSpeedBinding: { connectionId: "station", deviceId: "pump", propertyId: "speed" },
    },
  });
  const horizontal = path("horizontal", false);
  handle.setNodes([horizontal]);
  handle.setMode(EditorMode.DISPLAY);
  handle.setMotionViewer({ mode: "static" });
  handle.setBindingValues({ "pump:speed": -25 });
  const arrow = (id: string) =>
    handle.stage.findOne<Konva.Group>("#" + id)!.findOne<Konva.Arrow>(".pipe-runtime-arrow")!;
  expect(arrow("horizontal").points()).toEqual([expect.closeTo(110), 100, 90, 100]);
  handle.setNodes([horizontal, path("vertical", true)]);
  expect(handle.stage.find(".connection-route-crossing")).toHaveLength(1);
  for (const id of ["horizontal", "vertical"]) {
    const a = arrow(id);
    expect(a.visible()).toBe(true);
    const [x, y, endX, endY] = a.points();
    expect(Math.hypot(x! - 100, y! - 100)).toBeGreaterThan(24);
    expect(Math.hypot(endX! - 100, endY! - 100)).toBeGreaterThan(24);
  }
  handle.setNodes([horizontal]);
  expect(arrow("horizontal").points()).toEqual([expect.closeTo(110), 100, 90, 100]);
});

it("switches path styles on one non-listening overlay and restores direction in static mode", () => {
  const { handle } = setup();
  const { frame, pending } = manualFrames();
  handle.setMode(EditorMode.DISPLAY);
  for (const kind of ["particles", "pulse", "glow", "arrows", "dash"] as const) {
    const node = pipe("p", {
      flowSpeed: 40,
      flowStyle: { kind, color: "#ffeedd", width: 5, spacing: 32 },
    });
    handle.setNodes([node]);
    const line = overlay(handle.stage, "p");
    expect(line.stroke()).toBe("#ffeedd");
    expect(line.strokeWidth()).toBe(5);
    expect(line.listening()).toBe(false);
    expect(line.getParent()!.find("Line")).toHaveLength(1);
    expect(line.dash()).toEqual([16, 16]);
    expect(pending.size).toBe(1);
  }
  frame(0);
  frame(100);
  expect(overlay(handle.stage, "p").dashOffset()).toBeCloseTo(28);
  handle.setMotionViewer({ mode: "static" });
  expect(handle.stage.findOne<Konva.Arrow>(".pipe-runtime-arrow")!.points()).toEqual([
    40, 0, 60, 0,
  ]);
  expect(pending.size).toBe(0);
});

it("traces a rectangle from a quarter turn in reverse and shows the full outline when static", () => {
  const { handle } = setup();
  const { frame, pending } = manualFrames();
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  handle.setNodes([
    {
      ...device(),
      motion: {
        trace: { start: 25, progress: 50, length: 0, reverse: true, width: 4, color: "#00aabb" },
      },
    },
  ]);
  handle.setMode(EditorMode.PREVIEW);
  const trace = () => handle.stage.findOne<Konva.Line>(".path-trace")!;
  frame(0);
  frame(100);
  expect(trace().listening()).toBe(false);
  expect(trace().dash()[0]).toBeCloseTo(8);
  expect(trace().dashOffset()).toBeCloseTo(-72);
  handle.setMotionViewer({ paused: true });
  frame(500);
  expect(trace().dash()[0]).toBeCloseTo(8);
  expect(trace().dashOffset()).toBeCloseTo(-72);
  handle.setMotionViewer({ mode: "static" });
  expect(trace().dash()).toEqual([]);
  expect(pending.size).toBe(0);
  handle.setMode(EditorMode.EDIT);
  expect(trace()).toBeUndefined();
});

it("previews an illustrative reverse flow and caps dense particles without changing the design path", () => {
  const { handle } = setup();
  const { frame } = manualFrames();
  const node = pipe("dense", {
    points: [
      { x: 0, y: 0 },
      { x: 6400, y: 0 },
    ],
    flowSpeed: 40,
    flowStyle: { kind: "particles", width: 3, color: "#556677", spacing: 4, reverse: true },
  });
  handle.setNodes([node]);
  handle.setMode(EditorMode.PREVIEW);
  frame(0);
  frame(100);
  const line = overlay(handle.stage, "dense");
  expect(line.dashOffset()).toBeCloseTo(4);
  expect(line.dash()).toEqual([50, 50]);
  expect(node.geometryData?.points[1]?.x).toBe(6400);
});

it("keeps the sign and raw reading visible when particle playback is reduced", () => {
  const { handle } = setup();
  const { frame } = manualFrames();
  handle.setNodes([
    pipe("signed", {
      flowSpeedMode: "signed",
      flowSpeedBinding: { connectionId: "a", deviceId: "pump", propertyId: "speed" },
      flowStyle: { kind: "particles", color: "#38bdf8", width: 4, spacing: 32 },
    }),
  ]);
  handle.setMode(EditorMode.DISPLAY);
  handle.setMotionViewer({ mode: "reduced" });
  handle.setBindingValues({ "pump:speed": -25 });
  frame(0);
  frame(100);
  const label = handle.stage.findOne<Konva.Text>(".pipe-state")!;
  expect(label.isVisible()).toBe(true);
  expect(label.text()).toContain("反向 · -25");
  expect(overlay(handle.stage, "signed").dashOffset()).toBeCloseTo(3);
  handle.setMotionViewer({ mode: "static" });
  expect(handle.stage.findOne<Konva.Arrow>(".pipe-runtime-arrow")!.points()).toEqual([
    60, 0, 40, 0,
  ]);
});

it("shows missing direction and speed during full playback and clears the warning on recovery", () => {
  const { handle } = setup();
  handle.setNodes([
    measuredPipe,
    pipe("speedOnly", {
      flowSpeedMode: "value",
      flowSpeedBinding: { connectionId: "a", deviceId: "pump", propertyId: "speed" },
    }),
  ]);
  handle.setMode(EditorMode.DISPLAY);
  const direction = () => handle.stage.findOne<Konva.Text>(".pipe-state");
  const speed = () => handle.stage.findOne<Konva.Text>(".pipe-illustration")!.text();
  handle.setBindingValues({}, undefined, undefined, { measured: { speed: 40 }, speedOnly: {} });
  expect(direction()?.isVisible()).toBe(true);
  expect(direction()?.text()).toContain("等待");
  expect(speed()).toContain("等待");
  handle.setBindingValues({}, undefined, undefined, {
    measured: { flow: 1, speed: 40 },
    speedOnly: { speed: 42 },
  });
  expect(direction()?.isVisible()).toBe(false);
  expect(speed()).not.toContain("等待");
});

it("keeps a rotating contour on its body and renders the static arrow above a wide trace", () => {
  const { handle } = setup();
  const { frame } = manualFrames();
  const trace = { color: "#ffdd00", width: 32, start: 0, progress: 100, length: 0, reverse: false };
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  handle.setNodes([
    {
      ...device(),
      motion: {
        trace,
        rotation: { enabled: true, direction: "clockwise", rpm: 15, pivotX: 50, pivotY: 50 },
      },
    },
    { ...pipe("wide"), motion: { trace } },
  ]);
  handle.setMode(EditorMode.DISPLAY);
  frame(0);
  frame(1000);
  const body = handle.stage.findOne<Konva.Group>("#device")!;
  const outline = body.findOne<Konva.Line>(".path-trace")!;
  expect(outline.rotation()).toBe(90);
  expect(outline.getAbsoluteTransform().getMatrix()).toEqual(
    body.findOne<Konva.Rect>("Rect")!.getAbsoluteTransform().getMatrix(),
  );
  handle.setMotionViewer({ mode: "static" });
  const path = handle.stage.findOne<Konva.Group>("#wide")!;
  expect(path.findOne(".pipe-runtime-arrow")!.zIndex()).toBeGreaterThan(
    path.findOne(".path-trace")!.zIndex(),
  );
});

it.each(["rect", "circle", "polygon", "path"] as const)(
  "clips only liquid in mirrored local coordinates with %s",
  (kind) => {
    const { handle } = setup();
    const node = device();
    node.visual.scaleX = -2;
    const data = {
      rect: "10 10 80 80",
      circle: "50 50 40",
      polygon: "10 10 90 10 50 90",
      path: "M10 10 H90 Q50 90 10 10 Z",
    }[kind];
    handle.setNodes([
      {
        ...node,
        motion: {
          rangeFill: {
            kind: "level",
            enabled: true,
            propertyId: "v",
            unit: "%",
            min: 0,
            max: 100,
            amplitude: 3,
            speed: 1,
            parts: { wave: { kind, data }, ticks: { kind: "part", data: "wave", hidden: true } },
          },
        },
      },
    ]);
    handle.setMode(EditorMode.DISPLAY);
    for (const v of [5, 50, 95]) {
      handle.setBindingValues({}, { device: { v } });
      const wave = handle.stage.findOne<Konva.Line>(".liquid-wave")!;
      const glass = handle.stage.findOne(".liquid-glass")!;
      expect(wave.getParent()).not.toBe(glass.getParent());
      expect(wave.getAbsoluteTransform().getMatrix()).toEqual(
        glass.getParent()!.getAbsoluteTransform().getMatrix(),
      );
      expect(handle.stage.findOne(".liquid-tick")!.isVisible()).toBe(false);
      const ctx = document.createElement("canvas").getContext("2d")!;
      const draw = vi.fn();
      ctx[
        ({ rect: "rect", circle: "arc", polygon: "moveTo", path: "bezierCurveTo" } as const)[kind]
      ] = draw;
      const parent = wave.getParent()!;
      parent.clipFunc()(ctx, parent);
      expect(draw).toHaveBeenCalled();
      if (kind === "rect") expect(draw).toHaveBeenCalledWith(10, 6, 80, 48);
    }
  },
);
it("clips the wave to the local vessel and keeps static readings distinct from empty", () => {
  const { handle } = setup();
  const { frame, pending } = manualFrames();
  const rangeFill = {
    kind: "volume" as const,
    enabled: true,
    propertyId: "v",
    unit: "%",
    min: 0,
    max: 100,
    amplitude: 3,
    speed: 1,
  };
  handle.setNodes([{ ...device(), motion: { rangeFill } }]);
  handle.setMode(EditorMode.DISPLAY);
  const read = () => handle.stage.findOne<Konva.Text>(".range-feedback")!.text();
  const wave = () => handle.stage.findOne<Konva.Line>(".liquid-wave");
  const set = (v: number | null) => handle.setBindingValues({}, { device: { v } });
  set(null);
  expect(read()).toContain("未知");
  expect(wave()).toBeUndefined();
  set(50);
  expect(read()).toContain("体积");
  expect(wave()!.getParent()!.clipFunc()).toBeTypeOf("function");
  const start = wave()!.points();
  frame(0);
  frame(100);
  expect(wave()!.points()).not.toEqual(start);
  const frozen = wave()!.points();
  handle.setMotionViewer({ paused: true });
  expect(wave()!.points()).toEqual(frozen);
  handle.setMotionViewer({ mode: "static" });
  expect(wave()!.points()[1]).toBe(30);
  set(0);
  expect(wave()!.points()[1]).toBe(60);
  set(100);
  expect(wave()!.points()[1]).toBe(0);
  set(120);
  expect(read()).toContain("120");
  expect(read()).toContain("越界");
  expect(pending.size).toBe(0);
});

it("renders half-scale bars, ring, segments and static receiver pressure without liquid", () => {
  const { handle } = setup(true, (type) => ({
    type,
    name: type,
    thumbnail: "",
    category: "hvac",
    defaultVisual: { renderType: "image", width: 100, height: 60, src: type + ".svg" },
  }));
  handle.setMode(EditorMode.DISPLAY);
  handle.setMotionViewer({ mode: "static" });
  for (const kind of ["horizontal", "vertical", "ring", "segmented", "pressure"] as const) {
    handle.setNodes([
      {
        ...device(),
        type: kind === "pressure" ? "air_receiver_tank" : "rect",
        motion: {
          rangeFill: {
            kind,
            enabled: true,
            propertyId: "p",
            unit: "MPa",
            min: 0,
            max: 2,
            amplitude: 3,
            speed: 1,
          },
        },
      },
    ]);
    handle.setBindingValues({}, { device: { p: 1 } });
    expect(handle.stage.findOne(".liquid-wave")).toBeUndefined();
    if (kind === "ring") expect(handle.stage.findOne<Konva.Arc>(".range-ring")!.angle()).toBe(180);
    else if (kind === "segmented") expect(handle.stage.find(".range-segment")).toHaveLength(5);
    else if (kind === "vertical") expect(handle.stage.findOne(".range-bar")!.height()).toBe(30);
    else expect(handle.stage.findOne(".range-bar")!.width()).toBe(50);
    if (kind === "pressure")
      expect(handle.stage.findOne<Konva.Text>(".range-feedback")!.text()).toContain("压力 · 1 MPa");
  }
});

it("recomputes the local circular mask after changing target and reopening", () => {
  const { handle } = setup();
  const node = device();
  const rangeFill = {
    kind: "level" as const,
    enabled: true,
    propertyId: "h",
    unit: "m",
    min: 0,
    max: 10,
    amplitude: 0,
    speed: 0,
  };
  handle.setNodes([{ ...node, motion: { rangeFill } }]);
  handle.setMode(EditorMode.DISPLAY);
  const next = {
    ...node,
    type: "circle",
    id: "round",
    visual: { ...node.visual, width: 80, height: 80 },
    motion: { rangeFill },
  };
  handle.setNodes([]);
  handle.setNodes([structuredClone(next)]);
  handle.setBindingValues({}, { round: { h: 5 } });
  const wave = handle.stage.findOne<Konva.Line>(".liquid-wave")!;
  expect(wave.points()[1]).toBe(40);
  expect(wave.findAncestor("#round")).toBeTruthy();
  const arc = vi.fn();
  const mask = wave.getParent()!;
  mask
    .clipFunc()
    .call(mask, Object.assign(document.createElement("canvas").getContext("2d")!, { arc }), mask);
  expect(arc).toHaveBeenCalledWith(40, 40, 40, 0, Math.PI * 2);
});

it("rotates the liquid mask with the vessel while keeping the readout upright", () => {
  const { handle } = setup();
  const { frame } = manualFrames();
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  handle.setNodes([
    {
      ...device(),
      motion: {
        rotation: { enabled: true, direction: "clockwise", rpm: 15, pivotX: 50, pivotY: 50 },
        rangeFill: {
          kind: "level",
          enabled: true,
          propertyId: "h",
          unit: "m",
          min: 0,
          max: 10,
          amplitude: 0,
          speed: 0,
        },
      },
    },
  ]);
  handle.setMode(EditorMode.DISPLAY);
  handle.setBindingValues({}, { device: { h: 5 } });
  frame(0);
  frame(1000);
  const body = handle.stage.findOne<Konva.Group>("#device")!;
  expect(body.findOne(".liquid-wave")!.getAbsoluteTransform().getMatrix()).toEqual(
    body.findOne<Konva.Rect>("Rect")!.getAbsoluteTransform().getMatrix(),
  );
  expect(body.findOne(".range-feedback")!.getAbsoluteRotation()).toBeCloseTo(
    body.getAbsoluteRotation(),
  );
});
it("maps both liquid directions to the circle diameter in a tall box", () => {
  const { handle } = setup();
  const node = device();
  handle.setMode(EditorMode.DISPLAY);
  handle.setMotionViewer({ mode: "static" });
  for (const reverse of [false, true]) {
    handle.setNodes([
      {
        ...node,
        type: "circle",
        visual: { ...node.visual, width: 80, height: 160 },
        motion: {
          rangeFill: {
            kind: "level",
            reverse,
            enabled: true,
            propertyId: "h",
            unit: "m",
            min: 0,
            max: 100,
            amplitude: 0,
            speed: 0,
          },
        },
      },
    ]);
    handle.setBindingValues({}, { device: { h: 25 } });
    const wave = handle.stage.findOne<Konva.Line>(".liquid-wave")!;
    const y = wave.points()[1]!;
    expect(y + wave.getParent()!.y()).toBe(reverse ? 60 : 100);
    expect(wave.points().at(-1)).toBe(reverse ? 0 : 80);
  }
});

function setupMeter() {
  return setup(true, (type) => ({
    type,
    name: type,
    category: MaterialCategory.HVAC,
    thumbnail: "",
    defaultVisual: { renderType: "image", width: 100, height: 60, src: "meter.svg" },
  }));
}
it("moves the meter through the signed arc, keeping the exact reading and direction visible", () => {
  const { handle } = setupMeter();
  const { frame } = manualFrames();
  const rangeFill = {
    kind: "meter" as const,
    enabled: true,
    propertyId: "q",
    min: -10,
    max: 10,
    unit: "L/s",
    startAngle: 135,
    endAngle: 405,
    precision: 2,
    durationMs: 200,
  };
  handle.setNodes([{ ...device(), type: "flow_meter", motion: { rangeFill } }]);
  handle.setMode(EditorMode.DISPLAY);
  const set = (q: number | null) => handle.setBindingValues({}, { device: { q } });
  const needle = () => handle.stage.findOne<Konva.Line>(".meter-needle");
  const read = () => handle.stage.findOne<Konva.Text>(".range-feedback")!.text();
  set(-10);
  expect(needle()?.rotation()).toBe(135);
  expect(read()).toContain("←");
  set(10);
  expect(read()).toContain("10.00 L/s");
  frame(0);
  frame(100);
  expect(needle()?.rotation()).toBeCloseTo(270);
  frame(200);
  expect(needle()?.rotation()).toBe(405);
  set(null);
  expect(needle()).toBeUndefined();
  set(0);
  expect(read()).toContain("0.00 L/s");
  expect(needle()?.rotation()).toBe(270);
});

it("keeps independent meter channels and rolls only the selected point alongside its current value", () => {
  const { handle } = setupMeter();
  const { frame } = manualFrames();
  const node = device();
  node.businessData.dataBindings.push({
    ...node.businessData.dataBindings[0]!,
    id: "hum",
    propertyId: "h",
    propertyName: "Humidity",
    format: { precision: 0, unit: "%" },
  });
  const rangeFill = {
    kind: "meter" as const,
    enabled: true,
    propertyId: "t",
    min: 0,
    max: 100,
    unit: "°C",
    startAngle: 135,
    endAngle: -135,
    precision: 1,
    durationMs: 0,
    pointId: "hum",
    bold: true,
    rollMs: 200,
  };
  handle.setNodes([{ ...node, type: "thermo_hygrometer" }]);
  handle.setMotionPreview({
    nodeId: "device",
    scope: "rule",
    paused: false,
    rate: 1,
    sample: 42,
    rangeFill: {
      ...rangeFill,
      propertyId: "h",
      pointPrefix: "Humidity live ",
      pointColor: "#123456",
      pointSize: 21,
      pivotX: 35,
      pivotY: 40,
    },
  });
  const previewText = () =>
    handle.stage.find<Konva.Text>("Text").find((t) => t.text().includes("Humidity"))!;
  expect(previewText().text()).toContain("Humidity live 42 %");
  expect(previewText().fill()).toBe("#123456");
  expect(previewText().fontSize()).toBe(21);
  expect(previewText().fontStyle()).toBe("bold");
  frame(0);
  frame(100);
  expect(previewText().text()).toContain("21 ↑");
  expect(handle.stage.findOne(".meter-needle")!.position()).toEqual({ x: 35, y: 24 });
  handle.setMotionPreview(null);
  expect(previewText().fontStyle()).toBe("normal");
  expect(previewText().fill()).toBe("#222");
  expect(previewText().fontSize()).toBe(14);
  expect(previewText().text()).not.toContain("42");
  handle.setNodes([{ ...node, type: "thermo_hygrometer", motion: { rangeFill } }]);
  handle.setMode(EditorMode.DISPLAY);
  const set = (t: number | null, h: number | null) =>
    handle.setBindingValues({}, { device: { t, h } });
  const point = () =>
    handle.stage.find<Konva.Text>("Text").find((t) => t.text().startsWith("Humidity"))!;
  set(null, 0);
  expect(point().text()).toContain("0 %");
  expect(point().fontStyle()).toBe("bold");
  set(50, 80);
  frame(0);
  frame(100);
  expect(point().text()).toContain("80 %");
  expect(point().text()).toContain("40");
  expect(handle.stage.findOne(".meter-needle")!.rotation()).toBe(0);
  set(0, null);
  expect(point().text()).toContain("--");
  expect(handle.stage.findOne(".meter-needle")!.rotation()).toBe(135);
});

it.each([
  ["pressure_sensor", 120, "120.0 MPa · 超限", 405],
  ["electricity_meter", 65, "65.0 kW · 负载 65%", 310.5],
] as const)("retains the static meter reading on %s", (type, value, text, angle) => {
  const { handle } = setupMeter();
  const rangeFill = {
    kind: "meter" as const,
    enabled: true,
    propertyId: "v",
    min: 0,
    max: 100,
    unit: type === "electricity_meter" ? "kW" : "MPa",
    startAngle: 135,
    endAngle: 405,
    precision: 1,
    durationMs: 200,
  };
  handle.setNodes([{ ...device(), type, motion: { rangeFill } }]);
  handle.setMode(EditorMode.DISPLAY);
  handle.setMotionViewer({ mode: "static" });
  handle.setBindingValues({}, { device: { v: 0 } });
  handle.setBindingValues({}, { device: { v: value } });
  expect(handle.stage.findOne<Konva.Text>(".range-feedback")?.text()).toBe(text);
  expect(handle.stage.findOne(".meter-needle")?.rotation()).toBeCloseTo(angle);
});

it("limits emphasis across the scene and keeps active host alarms independent of playback", () => {
  const { handle } = setup();
  const { frame, pending } = manualFrames();
  const node = {
    ...device(),
    motion: {
      emphasis: {
        kind: "shake",
        color: "#ffaa00",
        frequency: 1,
        count: 1,
        amplitude: 4,
        direction: "horizontal",
      } as const,
    },
  };
  const marker = () => handle.stage.findOne<Konva.Text>(".emphasis")!;
  const alarm = () => handle.stage.findOne<Konva.Text>(".host-alarm")!;
  handle.setNodes([node]);
  handle.setMode(EditorMode.DISPLAY);
  expect(marker().x()).toBe(0);
  expect(pending.size).toBe(0);
  handle.setMotionViewer({}, { device: { active: true, acknowledged: false } });
  expect(alarm().text()).toContain("未确认");
  expect(alarm().getAbsoluteRotation()).toBeCloseTo(0);
  expect(marker().getAbsoluteScale()).toEqual(alarm().getLayer()!.getAbsoluteScale());
  handle.setMotionPaused(true);
  handle.setMotionViewer({}, { device: { active: true, acknowledged: true } });
  expect(alarm().text()).toContain("已确认");
  handle.setMotionPaused(false);
  expect(alarm().text()).toContain("已确认");
  handle.setMotionViewer({ mode: "static" });
  expect(alarm().text()).toContain("已确认");
  handle.setMotionViewer({}, {});
  expect(alarm()).toBeUndefined();
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  handle.setNodes([node, { ...node, id: "second" }]);
  expect(pending.size).toBe(0);
  handle.setNodes([node]);
  frame(0);
  frame(100);
  expect(marker().x()).toBeGreaterThan(0);
  handle.setMotionViewer({ mode: "reduced" });
  expect(marker().x()).toBe(0);
  expect(pending.size).toBe(0);
  handle.setMotionViewer({});
  for (let i = 2; i <= 15; i++) frame(i * 100);
  expect(marker()).toBeUndefined();
  expect(pending.size).toBe(0);
  handle.setMotionViewer({ paused: true });
  expect(marker()).toBeUndefined();
});

it("caps blink speed and replaces active blink and glow on system motion changes", () => {
  const media = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", () => media);
  const { handle } = setup();
  const { frame, pending } = manualFrames();
  const base = { frequency: 1, count: 1, color: "#ff9900" };
  const marker = () => handle.stage.findOne<Konva.Text>(".emphasis")!;
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  handle.setNodes([
    { ...device(), motion: { emphasis: { ...base, kind: "blink", mode: "visibility" } } },
  ]);
  handle.setMode(EditorMode.PREVIEW);
  handle.setMotionViewer({ rate: 2 });
  frame(0);
  frame(300);
  expect(marker().visible()).toBe(true);
  frame(500);
  expect(marker().visible()).toBe(false);
  media.matches = true;
  media.dispatchEvent(new Event("change"));
  expect(marker().visible()).toBe(true);
  expect(pending.size).toBe(0);
  handle.setNodes([
    { ...device(), motion: { emphasis: { ...base, kind: "glow", radius: 14, intensity: 0.8 } } },
  ]);
  media.matches = false;
  media.dispatchEvent(new Event("change"));
  frame(600);
  frame(1100);
  expect(marker().shadowBlur()).toBe(14);
  expect(marker().shadowOpacity()).toBeCloseTo(0.8);
  frame(1600);
  expect(marker()).toBeUndefined();
  expect(pending.size).toBe(0);
  handle.destroy();
});

it("keeps a blink static when another object cycles opacity", () => {
  const { handle } = setup();
  const { frame } = manualFrames();
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  handle.setNodes([
    {
      ...device(),
      motion: {
        emphasis: { kind: "blink", frequency: 1, count: 2, color: "#ffaa00", mode: "visibility" },
      },
    },
    {
      ...device(),
      id: "other",
      motion: {
        transform: {
          kind: "breathe",
          enabled: true,
          periodMs: 2000,
          target: "body",
          alternate: true,
        },
      },
    },
  ]);
  handle.setMode(EditorMode.PREVIEW);
  frame(0);
  frame(500);
  expect(handle.stage.findOne<Konva.Text>(".emphasis")?.visible()).toBe(true);
});

it("shows a fixed glow frame with alternating style colors and restores the body on completion", () => {
  const { handle } = setup();
  const { frame, pending } = manualFrames();
  const emphasis = {
    kind: "glow",
    target: "body",
    frequency: 1,
    count: 1,
    color: "#ff9900",
    radius: 8,
    intensity: 0.6,
  } as const;
  const styles = [
    {
      id: "run",
      name: "Run",
      priority: 1,
      enabled: true,
      propertyId: "run",
      equals: true,
      fill: "#111111",
      alternateWith: "#eeeeee",
      periodMs: 1000,
    },
  ];
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  handle.setNodes([{ ...device(), motion: { emphasis, styles } }]);
  handle.setMode(EditorMode.PREVIEW);
  const border = () => handle.stage.findOne<Konva.Rect>(".emphasis-frame")!;
  expect(border().stroke()).toBe("#ff9900");
  expect(pending.size).toBe(0);
  handle.setNodes([{ ...device(), motion: { emphasis } }]);
  frame(0);
  frame(500);
  expect(border().shadowOpacity()).toBeCloseTo(0.6);
  frame(1000);
  expect(border()).toBeUndefined();
});

it("allows solo emphasis when peers are disabled or paused, and still blocks stacking when unpaused", () => {
  const { handle } = setup();
  const { frame, pending } = manualFrames();
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  const glowNode = {
    ...device(),
    id: "glow",
    motion: {
      emphasis: {
        kind: "glow" as const,
        target: "body" as const,
        frequency: 1,
        count: 2,
        color: "#f59e0b",
        radius: 12,
        intensity: 0.75,
        enabled: true,
      },
    },
  };
  const shakeNode = {
    ...device(),
    id: "shake",
    motion: {
      emphasis: {
        kind: "shake" as const,
        direction: "horizontal" as const,
        amplitude: 4,
        frequency: 1,
        count: 2,
        color: "#f97316",
        enabled: true,
      },
    },
  };
  const opacityNode = {
    ...device(),
    id: "opacity",
    motion: {
      transform: {
        kind: "opacity" as const,
        enabled: true,
        target: "body" as const,
        periodMs: 1200,
        alternate: true,
        min: 0.3,
        max: 1,
      },
    },
  };

  // Disabled emphasis on a peer must not block the sole enabled emphasis.
  handle.setNodes([
    { ...glowNode, motion: { emphasis: { ...glowNode.motion.emphasis, enabled: false } } },
    shakeNode,
  ]);
  handle.setMode(EditorMode.PREVIEW);
  frame(0);
  frame(250);
  const shakeMarker = () => handle.stage.findOne<Konva.Text>(".emphasis")!;
  expect(shakeMarker().x()).toBeCloseTo(4);

  // All enabled and unpaused: strong intrusive effects never auto-stack.
  handle.setNodes([glowNode, shakeNode, opacityNode]);
  const glowFrame = handle.stage.findOne<Konva.Rect>(".emphasis-frame")!;
  expect(glowFrame.stroke()).toBe("#f59e0b");
  expect(glowFrame.shadowBlur()).toBe(0);
  expect(shakeMarker().x()).toBe(0);

  // Solo shake via motionViewer.objects: peers paused, shake plays cleanly.
  // Playback clock stayed running at t=250 because opacityNode was active, so t=500 is +250 ms.
  handle.setMotionViewer({
    mode: "full",
    objects: {
      glow: { paused: true, mode: "static" },
      opacity: { paused: true, mode: "static" },
      shake: { paused: false, mode: "full" },
    },
  });
  frame(500);
  expect(shakeMarker().x()).toBeCloseTo(4);

  // Reduced motion immediately resets shake back to origin.
  handle.setMotionViewer({ mode: "reduced" });
  expect(shakeMarker().x()).toBe(0);
  expect(pending.size).toBe(0);

  // Switching solo from shake to glow animates glow without paused shake overwriting it.
  handle.setMotionViewer({
    mode: "full",
    objects: {
      glow: { paused: false, mode: "full" },
      opacity: { paused: true, mode: "static" },
      shake: { paused: true, mode: "static" },
    },
  });
  frame(600);
  frame(1100);
  expect(handle.stage.findOne<Konva.Rect>(".emphasis-frame")!.shadowOpacity()).toBeCloseTo(0.75);
  expect(shakeMarker().x()).toBe(0);
  handle.destroy();
});

it("reverses belt travel continuously and parks a local arm without feedback", () => {
  const { handle } = setup();
  const { frame, pending } = manualFrames();
  const common = { enabled: true, propertyId: "run", reverse: false };
  handle.setNodes([
    {
      ...device(),
      motion: {
        mechanical: {
          ...common,
          kind: "belt",
          axis: "x",
          texture: "bars",
          spacing: 20,
          speed: 40,
          speedPropertyId: "v",
        },
      },
    },
    {
      ...device(),
      id: "arm",
      motion: {
        mechanical: {
          ...common,
          kind: "swing",
          speed: 1,
          pivotX: 50,
          pivotY: 50,
          amplitude: 30,
          baseAngle: 10,
        },
      },
    },
  ]);
  handle.setMode(EditorMode.DISPLAY);
  const set = (run: boolean | null, v: number) =>
    handle.setBindingValues({}, { device: { run, v }, arm: { run } });
  const belt = () => handle.stage.findOne<Konva.Line>(".belt-texture")!;
  const arm = () => handle.stage.findOne(".swing-arm")!;
  set(true, 40);
  frame(0);
  frame(250);
  expect(arm().rotation()).toBeCloseTo(40);
  expect(belt().dashOffset()).toBeCloseTo(-10);
  const texture = belt();
  handle.setBindingValues(
    {},
    { device: { run: true, v: 40, other: 5 }, arm: { run: true } },
    undefined,
    undefined,
    { device: "missingField" },
  );
  expect(belt().dashOffset()).toBeCloseTo(-10);
  expect(belt() === texture).toBe(true);
  set(true, -40);
  expect(belt().dashOffset()).toBeCloseTo(-10);
  frame(350);
  expect(belt().dashOffset()).toBeCloseTo(-6);
  handle.setMotionViewer({ mode: "static" });
  expect(handle.stage.findOne<Konva.Text>(".mechanical-feedback")!.text()).toContain("←");
  set(false, 0);
  expect(handle.stage.findOne<Konva.Text>(".mechanical-feedback")!.text()).toBe("停机 · ←");
  expect(arm().rotation()).toBe(10);
  expect(belt().dashOffset()).toBeCloseTo(0);
  expect(pending.size).toBe(0);
  handle.setMotionViewer({});
  set(null, 40);
  expect(arm().rotation()).toBe(10);
  expect(belt().dashOffset()).toBeCloseTo(0);
  expect(pending.size).toBe(0);
  handle.destroy();
});

it("keeps compressor load and dryer faults independent in static mode", () => {
  const { handle } = setup(true, (type) => ({
    type,
    name: type,
    thumbnail: "",
    category: "hvac",
    defaultVisual: { renderType: "image", width: 100, height: 60, src: type + ".svg" },
  }));
  handle.setMode(EditorMode.DISPLAY);
  handle.setMotionViewer({ mode: "static" });
  const common = { enabled: true, propertyId: "run" };
  handle.setNodes([
    {
      ...device(),
      type: "air_compressor",
      motion: { mechanical: { ...common, kind: "compressor", loadPropertyId: "load" } },
    },
    {
      ...device(),
      type: "air_dryer",
      id: "dryer",
      motion: { mechanical: { ...common, kind: "dryer", faultPropertyId: "fault" } },
    },
  ]);
  const read = () => handle.stage.find<Konva.Text>(".mechanical-feedback").map((t) => t.text());
  handle.setBindingValues({}, { device: { run: 1, load: 0 }, dryer: { run: false, fault: true } });
  expect(read()).toEqual(["运行 · 卸载", "停机 · ⚠ 故障"]);
  handle.setBindingValues({}, { device: { run: 1, load: 1 }, dryer: { run: true, fault: null } });
  expect(read()).toEqual(["运行 · 加载", "运行 · 故障未知"]);
  handle.setBindingValues(
    {},
    { device: { run: 1, load: 1 }, dryer: { run: false, fault: true } },
    undefined,
    undefined,
    { device: "interrupted", dryer: "missingField" },
  );
  expect(read()).toEqual(["未知 · 通信中断 · 负载未知", "停机 · ⚠ 故障"]);
  handle.setNodes([{ ...device(), type: "air_compressor" }]);
  expect(read()).toEqual([]);
  handle.destroy();
});

it("keeps the belt attached when the rectangular body rotates", () => {
  const { handle } = setup();
  const { frame } = manualFrames();
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  handle.setNodes([
    {
      ...device(),
      motion: {
        rotation: { enabled: true, direction: "clockwise", rpm: 15, pivotX: 50, pivotY: 50 },
        mechanical: {
          kind: "belt",
          enabled: true,
          propertyId: "run",
          axis: "y",
          texture: "dots",
          spacing: 12,
          speed: 24,
          reverse: true,
        },
      },
    },
  ]);
  handle.setMode(EditorMode.DISPLAY);
  handle.setBindingValues({}, { device: { run: false } });
  frame(0);
  frame(1000);
  const body = handle.stage.findOne<Konva.Group>("#device")!;
  expect(body.findOne(".belt-texture")!.getAbsoluteTransform().getMatrix()).toEqual(
    body.findOne<Konva.Rect>("Rect")!.getAbsoluteTransform().getMatrix(),
  );
  expect(body.findOne<Konva.Text>(".mechanical-feedback")!.text()).toContain("↑");
  handle.destroy();
});

it("shows cabinet feedback and preserves each exchanger path when its peer is missing", () => {
  const { handle } = setup(true, (type) => ({
    type,
    name: type,
    thumbnail: "",
    category: "hvac",
    defaultVisual: { renderType: "image", width: 100, height: 60, src: type + ".svg" },
  }));
  const show = (type: string) =>
    handle.setNodes([
      {
        ...device(),
        type,
        motion: {
          styles: deviceStates(type, ROTATION_FEEDBACK_LABELS.en).map((rule, i) => ({
            ...rule,
            id: "copy" + i,
          })),
        },
      },
    ]);
  const feedback = (values: Record<string, boolean>) => {
    handle.setBindingValues({}, { device: values });
    return handle.stage.findOne<Konva.Text>(".style-feedback")?.text();
  };
  show("power_cabinet");
  handle.setMode(EditorMode.DISPLAY);
  expect(feedback({ power: true })).toContain("Power on");
  expect(feedback({ power: false })).toContain("Power off");
  expect(feedback({})).not.toContain("Power off");
  show("group_control_cabinet");
  expect(feedback({ run: true, fault: true })).toMatch(/Running.*Abnormal/);
  const faultX = handle.stage.find(".signal-lamp")[1]!.x();
  feedback({ run: false, fault: true });
  expect(handle.stage.findOne(".signal-lamp")!.x()).toBe(faultX);
  show("plate_heat_exchanger");
  expect(feedback({ hot: true })).toMatch(/→ Hot path.*cold/);
  expect(handle.stage.find(".hot-path")).toHaveLength(1);
  expect(feedback({ cold: true })).toMatch(/← Cold path.*hot/);
  expect(handle.stage.find(".hot-path")).toHaveLength(0);
  expect(handle.stage.find(".cold-path")).toHaveLength(1);
  expect(feedback({ hot: true, cold: true })).toMatch(/Hot path.*Cold path/);
  expect(handle.stage.find(".signal-lamp")).toHaveLength(2);
  handle.destroy();
});

it("stops rotation at the projected deadline without another sample", () => {
  const { handle, angle } = setup();
  const { frame, pending } = manualFrames();
  const node = device();
  const deviceRef = { connectionId: "a", deviceId: "pump" };
  node.motion = {
    rotation: {
      enabled: true,
      direction: "clockwise",
      rpm: 60,
      pivotX: 50,
      pivotY: 50,
      feedback: { device: deviceRef, propertyId: "run", running: true },
    },
  };
  handle.setNodes([node]);
  handle.setMode(EditorMode.DISPLAY);
  const readings = [
    {
      ...deviceRef,
      propertyId: "run",
      value: true,
      sampledAt: 0,
      reporting: "periodic" as const,
      maxAgeMs: 300,
    },
  ];
  const refresh = (now: number) =>
    applyStageBindingValues(
      handle,
      projectDataSourceRuntimeValues({
        now,
        snapshot: { nodes: [node], dataSources: { bindings: {}, connections: {} } },
        hostScopedBindingValues: readings,
      }),
    );
  refresh(0);
  frame(0);
  frame(250);
  expect(angle()).toBeCloseTo(90);
  refresh(300);
  expect(pending.size).toBe(0);
  expect(handle.stage.findOne<Konva.Text>(".rotation-feedback")?.text()).toContain("过期");
  handle.destroy();
});

it("drives an unbound shape from two stations with identical keys and retains valid feedback on speed loss", () => {
  const { handle } = setup();
  const node = device();
  node.businessData.dataBindings = [];
  const run = { connectionId: "a", deviceId: "pump" },
    speed = { connectionId: "b", deviceId: "pump" };
  node.motion = {
    rotation: {
      enabled: true,
      direction: "clockwise",
      rpm: 15,
      pivotX: 50,
      pivotY: 50,
      feedback: { device: run, propertyId: "v", running: true },
      fallback: {
        feedback: { expired: { substitute: true } },
        parameter: { expired: { substitute: 75 } },
      },
      parameter: { device: speed, source: "direct", target: "angle", propertyId: "v", followMs: 0 },
    },
  };
  handle.setNodes([node]);
  handle.setMode(EditorMode.DISPLAY);
  const group = handle.stage.findOne<Konva.Group>("#device")!;
  const send = (value?: number) =>
    applyStageBindingValues(
      handle,
      projectDataSourceRuntimeValues({
        snapshot: { nodes: [node], dataSources: { bindings: {}, connections: {} } },
        hostBindingValues: { "pump:v": 99 },
        hostScopedBindingValues: [
          { ...run, propertyId: "v", value: true },
          ...(value === undefined ? [] : [{ ...speed, propertyId: "v", value }]),
        ],
      }),
    );
  handle.setBindingValues({}, {}, undefined, undefined, { device: "expired" });
  expect(group.findOne<Konva.Rect>("Rect")!.rotation()).toBe(0);
  expect(group.findOne<Konva.Text>(".rotation-feedback")?.text()).toContain("等待首包");
  send(35);
  expect(group.findOne<Konva.Rect>("Rect")!.rotation()).toBe(35);
  send();
  expect(group.findOne<Konva.Text>(".rotation-feedback")?.text()).toContain("运行");
});

it("keeps fallback local to the failed input and never simulates a disconnect", () => {
  const { handle } = setup();
  const { frame, pending } = manualFrames();
  const node = device();
  node.motion = {
    rotation: {
      enabled: true,
      direction: "clockwise",
      rpm: 15,
      pivotX: 50,
      pivotY: 50,
      feedback: { propertyId: "run", running: 1, offline: 0 },
      parameter: { source: "direct", target: "rpm", propertyId: "speed", followMs: 0 },
      fallback: {
        parameter: {
          empty: "hold",
          missingField: { substitute: 15 },
          wrongType: "alert",
          expired: "restore",
        },
        feedback: { unmatched: "stop", missingDevice: "alert" },
      },
    },
  };
  handle.setNodes([node]);
  handle.setMode(EditorMode.DISPLAY);
  const group = handle.stage.findOne<Konva.Group>("#device")!;
  const angle = () => group.findOne<Konva.Rect>("Rect")!.rotation();
  const label = () => group.findOne<Konva.Text>(".rotation-feedback")!.text();
  const send = (speed?: number | null | string, run = 1) =>
    handle.setBindingValues({}, { device: { run, ...(speed === undefined ? {} : { speed }) } });
  expect(label()).not.toContain("替代");
  send(30);
  frame(0);
  frame(1000);
  send(null);
  expect(angle()).toBe(180);
  expect(label()).toMatch(/运行.*空值.*末态.*30/);
  expect(pending.size).toBe(0);
  send();
  expect(label()).toMatch(/运行.*替代.*15/);
  expect(handle.inspectMotion?.("device")?.rotation).toMatchObject({
    status: "degraded",
    playback: "playing",
    fallback: "substitute",
  });
  expect(label()).not.toContain("实测");
  send("bad");
  expect(label()).toContain("异常");
  expect(pending.size).toBe(0);
  send(30, 8);
  expect(handle.inspectMotion?.("device")?.rotation).toMatchObject({
    feedback: "unmatched",
    feedbackFallback: "stop",
    playback: "stopped",
  });
  expect(label()).toContain("停播");
  handle.setBindingValues({}, {}, undefined, undefined, { device: "missingDevice" });
  expect(label()).toContain("缺少设备");
  expect(label()).toContain("异常");
  handle.setBindingValues({}, {}, undefined, undefined, { device: "interrupted" });
  expect(label()).toContain("通信中断");
  expect(label()).not.toMatch(/模拟|停机/);
  send(30);
  expect(label()).toContain("实测");
  send(30, 0);
  expect(label()).toContain("离线");
  expect(pending.size).toBe(0);
});

it("isolates fallback for styles and level even on the same field", () => {
  const { handle } = setup();
  const { pending } = manualFrames();
  handle.setNodes([
    {
      ...device(),
      motion: {
        rangeFill: {
          kind: "volume",
          enabled: true,
          propertyId: "v",
          unit: "%",
          min: 0,
          max: 100,
          amplitude: 3,
          speed: 1,
          fallback: { empty: "hold" },
        },
        styles: [
          {
            id: "hot",
            name: "Hot",
            enabled: true,
            priority: 1,
            propertyId: "v",
            min: 75,
            max: 100,
            fill: "#ff0000",
            fallback: { empty: { substitute: 80 } },
          },
        ],
      },
    },
  ]);
  handle.setMode(EditorMode.DISPLAY);
  handle.setBindingValues({}, { device: { v: 35 } });
  handle.setBindingValues({}, { device: { v: null } });
  expect(handle.stage.findOne<Konva.Text>(".range-feedback")!.text()).toMatch(/末态.*35/);
  expect(handle.stage.findOne<Konva.Text>(".style-feedback")!.text()).toMatch(/替代值.*80.*Hot/);
  expect(pending.size).toBe(0);
});

it("gates rotation on scoped conditions and does not negate a missing sample into a hit", () => {
  const { handle } = setup(),
    node = device();
  const source = { connectionId: "a", deviceId: "pump" };
  node.motion = {
    rotation: {
      enabled: true,
      rpm: 15,
      direction: "clockwise",
      pivotX: 50,
      pivotY: 50,
      parameter: { source: "constant", target: "angle", value: 35 },
      conditions: {
        op: "any",
        children: [
          {
            op: "not",
            children: [
              { op: "eq", device: source, propertyId: "service", type: "boolean", values: [true] },
            ],
          },
          {
            op: "bad",
            device: { connectionId: "b", deviceId: "pump" },
            propertyId: "service",
            type: "boolean",
            values: [],
          },
        ],
      },
    },
  };
  handle.setNodes([node]);
  handle.setMode(EditorMode.DISPLAY);
  const group = handle.stage.findOne<Konva.Group>("#device")!;
  function send(value?: boolean, bad = false) {
    applyStageBindingValues(
      handle,
      projectDataSourceRuntimeValues({
        snapshot: { nodes: [node], dataSources: { bindings: {}, connections: {} } },
        hostScopedBindingValues:
          value === undefined
            ? []
            : [
                { ...source, propertyId: "service", value },
                {
                  connectionId: "b",
                  deviceId: "pump",
                  propertyId: "service",
                  value,
                  quality: bad ? "bad" : "good",
                },
              ],
      }),
    );
    return group.findOne<Konva.Rect>("Rect")!.rotation();
  }
  expect(send(false)).toBe(35);
  expect(send()).toBe(0);
  expect(send(true)).toBe(0);
  expect(send(true, true)).toBe(35);
});

it.each(["continuous", "enter", "delta", "available"] as const)(
  "wakes delayed %s and preserves same-frame edges",
  (mode) => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const { handle } = setup(),
      node = device(),
      deviceRef = { connectionId: "a", deviceId: "pump" };
    node.motion = {
      rotation: {
        enabled: true,
        rpm: 15,
        direction: "clockwise",
        pivotX: 50,
        pivotY: 50,
        parameter: { source: "constant", target: "angle", value: 35 },
        conditions: {
          device: deviceRef,
          propertyId: "v",
          type: "number",
          op: mode === "available" ? "available" : "gt",
          values: mode === "available" ? [] : [80],
        },
        trigger:
          mode === "available"
            ? { mode: "enter" }
            : mode === "delta"
              ? { mode, minDelta: 5, windowSamples: 3 }
              : mode === "continuous"
                ? { mode, enterMs: 3000 }
                : { mode, pulseMs: 400 },
      },
    };
    handle.setNodes([node]);
    handle.setMode(EditorMode.DISPLAY);
    const angle = () =>
      handle.stage.findOne<Konva.Group>("#device")!.findOne<Konva.Rect>("Rect")!.rotation();
    function send(value: number, sequence?: number) {
      applyStageBindingValues(
        handle,
        projectDataSourceRuntimeValues({
          snapshot: { nodes: [node], dataSources: { bindings: {}, connections: {} } },
          hostScopedBindingValues: [{ ...deviceRef, propertyId: "v", value, sequence }],
        }),
      );
    }
    if (mode === "delta") {
      send(75, 1);
      send(75, 1);
      send(82, 2);
      expect(angle()).toBe(0);
      send(83, 3);
      expect(angle()).toBe(35);
      return;
    }
    send(75);
    if (mode === "available") {
      expect(angle()).toBe(0);
      return;
    }
    send(82);
    const feedback = () => handle.stage.findOne<Konva.Text>(".rotation-feedback")!.text();
    expect(feedback()).toContain(ROTATION_FEEDBACK_LABELS.zh.running);
    if (mode === "continuous") {
      vi.advanceTimersByTime(2999);
      expect(angle()).toBe(0);
      vi.advanceTimersByTime(1);
      expect(angle()).toBe(35);
    } else {
      send(85);
      send(76);
      expect(feedback()).toContain(ROTATION_FEEDBACK_LABELS.zh.stopped);
      expect(angle()).toBe(35);
      vi.advanceTimersByTime(400);
      expect(angle()).toBe(0);
    }
  },
);

it.each([false, true])("reverses a mapped rotor without resetting phase (timed %s)", (timed) => {
  const { handle } = setup();
  const { frame } = manualFrames();
  const node = device();
  const speed = { connectionId: "a", deviceId: "pump" },
    direction = { ...speed, connectionId: "b" };
  node.motion = {
    rotation: {
      enabled: true,
      direction: "clockwise",
      rpm: 15,
      pivotX: 50,
      pivotY: 50,
      directionInput: {
        device: direction,
        propertyId: "v",
        source: "piecewise",
        points: "0,1,1;1,2,-1",
      },
      ...(timed
        ? { timing: { ...DEFAULT_ROTATION_TIMING } }
        : {
            parameter: {
              device: speed,
              source: "curve",
              target: "rpm",
              propertyId: "v",
              followMs: 0,
              points: "0,0;100,60",
            },
          }),
    },
  };
  handle.setNodes([node]);
  handle.setMode(EditorMode.DISPLAY);
  const angle = () =>
    handle.stage.findOne<Konva.Group>("#device")!.findOne<Konva.Rect>("Rect")!.rotation();
  const send = (value: number) =>
    applyStageBindingValues(
      handle,
      projectDataSourceRuntimeValues({
        snapshot: { nodes: [node], dataSources: { bindings: {}, connections: {} } },
        hostScopedBindingValues: [
          { ...speed, propertyId: "v", value: 50 },
          { ...direction, propertyId: "v", value },
        ],
      }),
    );
  send(0);
  frame(0);
  frame(1000);
  expect(angle()).toBe(timed ? 90 : 180);
  if (!timed) {
    const inspect = () => handle.inspectMotion?.("device")?.rotation;
    expect(inspect()?.parameter).not.toHaveProperty("value");
    handle.setMotionSources?.({
      canRead: (_id, _property, device) => device?.connectionId === "a",
      readings: [
        {
          ...speed,
          propertyId: "v",
          origin: "host",
          sampledAt: 120,
          receivedAt: 125,
          status: "ok",
          freshness: "fresh",
        },
      ],
    });
    expect(inspect()?.inputs[0]).toMatchObject({
      value: 50,
      sampledAt: 120,
      receivedAt: 125,
      origin: "host",
    });
    expect(inspect()?.parameter).toMatchObject({ value: 30 });
    expect(inspect()?.direction).not.toHaveProperty("value");
    handle.setMotionSources?.({ canRead: () => true });
    expect(inspect()?.direction).toMatchObject({ value: 1, direction: "clockwise" });
    expect(inspect()).toEqual(inspect());
  }
  send(1);
  expect(angle()).toBe(timed ? 90 : 180);
  frame(1500);
  expect(angle()).toBeCloseTo(timed ? 45 : 90);
});

it("eases time independently of the mapping and retargets from the visible angle", () => {
  const { handle } = setup();
  const { frame } = manualFrames();
  const node = device();
  node.motion = {
    rotation: {
      enabled: true,
      direction: "clockwise",
      rpm: 15,
      pivotX: 50,
      pivotY: 50,
      parameter: {
        source: "curve",
        target: "angle",
        propertyId: "v",
        followMs: 1000,
        followEasing: "easeInOut",
        points: "0,0;50,80;100,100",
      },
    },
  };
  handle.setNodes([node]);
  handle.setMode(EditorMode.DISPLAY);
  const angle = () =>
    handle.stage.findOne<Konva.Group>("#device")!.findOne<Konva.Rect>("Rect")!.rotation();
  const send = (v: number) => handle.setBindingValues({}, { device: { v } });
  send(0);
  send(50);
  frame(0);
  frame(250);
  expect(angle()).toBeCloseTo(12.5);
  send(100);
  send(0);
  frame(750);
  expect(angle()).toBeCloseTo(6.25);
  frame(1250);
  expect(angle()).toBe(0);
});

describe.each(["click", "host"] as const)("five %s events", (event) => {
  it.each([
    ["restart", 5, 1, 0],
    ["smooth", 5, 1, 0],
    ["ignore", 1, 1, 4],
    ["queue", 3, 3, 2],
    ["merge", 2, 2, 3],
    ["parallel", 2, 2, 3],
  ] as const)("bounds retriggers with %s", (retrigger, starts, completions, rejections) => {
    const { handle } = setup();
    const { frame } = manualFrames();
    const node = device();
    node.motion = {
      events: [
        {
          id: "pulse",
          event,
          ...(event === "host" ? { name: "locate" } : {}),
          color: "#112233",
          retrigger,
          count: 2,
        },
      ],
    };
    handle.setNodes([node]);
    const log: string[] = [];
    handle.motionEvents.subscribe((e) => log.push(e.reason ?? e.type));
    handle.setMode(EditorMode.DISPLAY);
    for (let i = 0; i < 5; i++) {
      if (event === "host") handle.motionEvents.emit("device", "locate");
      else handle.stage.findOne("#device")!.fire("click");
    }
    frame(0);
    frame(2000);
    frame(4000);
    frame(6000);
    expect(log.filter((t) => t === "start")).toHaveLength(starts);
    expect(log.filter((t) => t === "complete")).toHaveLength(completions);
    expect(log.filter((t) => t === "cycle")).toHaveLength(completions * 2);
    const reason = {
      ignore: "ignored",
      queue: "queue-limit",
      parallel: "parallel-limit",
      merge: "merged",
      restart: "",
      smooth: "",
    }[retrigger];
    expect(log.filter((t) => t === reason)).toHaveLength(rejections);
    expect(handle.stage.find(".motion-event")).toHaveLength(0);
  });
});
it("routes inputs only in playback and terminates cyclic lifecycle links", () => {
  const { handle, onSelectionChange, mouse } = setup();
  const valve = { ...device(), id: "valve" };
  valve.motion = {
    events: [
      { id: "hover", sourceId: "device", event: "enter", color: "#aa0000" },
      { id: "click", sourceId: "device", event: "click", color: "#00aacc" },
      { id: "loop", event: "start", color: "#aaaacc" },
      { id: "key", event: "confirm", sourceId: "device", color: "#123456" },
    ],
  };
  handle.setNodes([device(), valve]);
  const log: string[] = [];
  handle.motionEvents.subscribe((e) => log.push(e.reason ?? e.type));
  mouse("mousedown");
  mouse("mouseup");
  expect(onSelectionChange).toHaveBeenCalled();
  expect(log).toEqual([]);
  handle.setMode(EditorMode.DISPLAY);
  const group = handle.stage.findOne("#device")!;
  group.fire("mouseenter");
  expect(log).toContain("cycle-limit");
  group.fire("mouseleave");
  expect(handle.stage.find(".motion-event")).toHaveLength(1);
  group.fire("click");
  expect(log).toContain("click");
  const key = handle.stage.container().querySelector<HTMLButtonElement>("button")!;
  key.focus();
  key.click();
  key.blur();
  expect(log).toEqual(expect.arrayContaining(["focus", "confirm", "blur"]));
  handle.setMode(EditorMode.EDIT);
  expect(log.filter((t) => t === "scene-exit")).toHaveLength(1);
  expect(handle.stage.find(".motion-event")).toHaveLength(0);
  expect(key.isConnected).toBe(false);
});

it("clears only hover while a hot border and continuous rotation remain", () => {
  const { handle, angle } = setup();
  const { frame } = manualFrames();
  const node = device();
  node.motion = {
    events: [{ id: "hover", event: "enter", color: "#00aacc" }],
    styles: [
      {
        id: "hot",
        name: "Hot",
        priority: 80,
        enabled: true,
        propertyId: "hot",
        equals: true,
        stroke: "#ff8800",
      },
    ],
    rotation: { enabled: true, direction: "clockwise", rpm: 15, pivotX: 50, pivotY: 50 },
  };
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  handle.setNodes([node]);
  handle.setMode(EditorMode.DISPLAY);
  handle.setBindingValues({}, { device: { hot: true } });
  const group = handle.stage.findOne<Konva.Group>("#device")!;
  group.fire("mouseenter");
  frame(0);
  frame(500);
  expect(handle.stage.find(".motion-event")).toHaveLength(1);
  expect(angle()).toBe(45);
  group.fire("mouseleave");
  frame(1000);
  expect(handle.stage.find(".motion-event")).toHaveLength(0);
  expect(angle()).toBe(90);
  expect(group.findOne<Konva.Rect>("Rect")!.stroke()).toBe("#ff8800");
});

it("isolates touch, pointer and host lifecycle across two stages", () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const first = setup().handle,
    second = setup().handle;
  const node = device();
  node.motion = { events: [{ id: "hold", event: "longpress", color: "#aabbcc" }] };
  const log: string[] = [];
  const listen = (e: { type: string }) => log.push(e.type);
  first.motionEvents.subscribe(listen);
  const off = first.motionEvents.subscribe(listen);
  for (const stage of [first, second]) {
    stage.setNodes([node]);
    stage.setMode(EditorMode.DISPLAY);
    stage.setNodes([node]);
  }
  second.motionEvents.emit("device", "locate");
  const group = first.stage.findOne("#device")!;
  group.fire("touchstart");
  vi.advanceTimersByTime(500);
  group.fire("touchend");
  group.fire("tap");
  first.motionEvents.stop("device");
  group.fire("dblclick");
  expect(log).toEqual([
    "scene-enter",
    "press",
    "longpress",
    "start",
    "release",
    "stop",
    "dblclick",
  ]);
  off();
  first.setMode(EditorMode.EDIT);
  expect(log).toHaveLength(7);
});

it("plays scene exit before teardown and releases hover when the source disappears", () => {
  const { handle } = setup();
  const { frame } = manualFrames();
  const valve = { ...device(), id: "valve" };
  valve.motion = {
    events: [
      { id: "hover", event: "enter", sourceId: "device", color: "#112233" },
      { id: "bye", event: "scene-exit", color: "#aa2255" },
    ],
  };
  handle.setNodes([device(), valve]);
  const log: string[] = [];
  handle.motionEvents.subscribe((e) => log.push(e.type));
  handle.setMode(EditorMode.DISPLAY);
  handle.stage.findOne("#device")!.fire("mouseenter");
  handle.setNodes([valve]);
  expect(handle.stage.find(".motion-event")).toHaveLength(0);
  handle.motionEvents.leaveScene();
  frame(0);
  frame(500);
  expect(handle.stage.find(".motion-event")).toHaveLength(1);
  frame(1000);
  expect(log.at(-1)).toBe("complete");
  handle.setMode(EditorMode.EDIT);
  expect(log.filter((e) => e === "scene-exit")).toHaveLength(1);
});

it("isolates a simulated 42 from live 17 across edit, preview and display", () => {
  const { handle, text } = setup();
  handle.setBindingValues({}, { device: { t: 17 } });
  const simulation = {
    nodeBindingValues: { device: { t: 42 } },
    pipeBindingValues: {},
    feedbackIssues: {},
  };
  for (const mode of [EditorMode.EDIT, EditorMode.PREVIEW]) {
    handle.setMode(mode);
    handle.setMotionViewer({ previewSource: "live" });
    handle.setMotionSimulation(simulation);
    handle.setBindingValues({}, { device: { t: 17 } });
    expect(text.text()).toMatch(/模拟.*42\.0/);
    handle.setMotionSimulation(null);
    expect(text.text()).toContain(mode === EditorMode.EDIT ? "--" : "17.0");
  }
  handle.setMotionSimulation(simulation);
  handle.setMode(EditorMode.DISPLAY);
  handle.setMotionSimulation(simulation);
  expect(text.text()).toContain("17.0");
  expect(text.text()).not.toContain("模拟");
});

it("marks mixed illustrations per object and never substitutes them for lost feedback", () => {
  const { handle } = setup();
  const { pending } = manualFrames();
  const node = device();
  const rule = { enabled: true, direction: "clockwise" as const, rpm: 30, pivotX: 50, pivotY: 50 };
  node.motion = { rotation: { ...rule, feedback: { propertyId: "run", running: 42 } } };
  const demo = { ...device(), id: "demo", motion: { rotation: rule } };
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "mixed" } });
  handle.setNodes([
    node,
    demo,
    {
      ...device(),
      id: "blink",
      motion: {
        emphasis: { kind: "blink", mode: "visibility", color: "#ffaa00", frequency: 1, count: 1 },
      },
    },
  ]);
  handle.setMode(EditorMode.PREVIEW);
  handle.setMotionSimulation({
    nodeBindingValues: { device: { run: 42 } },
    pipeBindingValues: {},
    feedbackIssues: {},
  });
  const source = (id: string) =>
    handle.stage
      .findOne<Konva.Group>("#" + id)
      ?.findOne<Konva.Text>(".motion-source")
      ?.text();
  expect(source("demo")).toContain("示意");
  expect(source("blink")).toContain("示意");
  expect(source("device")).toContain("模拟");
  expect(pending.size).toBe(1);
  handle.setMode(EditorMode.DISPLAY);
  handle.setBindingValues({}, {}, undefined, {}, { device: "interrupted" });
  expect(source("device")).not.toContain("模拟");
  expect(handle.stage.findOne<Konva.Text>(".rotation-feedback")?.text()).toContain("中断");
  handle.setCanvasConfig(createDefaultCanvasConfig());
  expect(pending.size).toBe(0);
});

it("locates an unreadable image in the exported frame", async () => {
  const { handle } = setup();
  const image = document.createElement("canvas");
  handle.stage.findOne<Konva.Group>("#device")!.add(new Konva.Image({ image }));
  const denied = new DOMException("tainted", "SecurityError");
  vi.spyOn(handle.stage, "toCanvas").mockImplementation(() => {
    throw denied;
  });
  const context = document.createElement("canvas").getContext("2d")!;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context);
  vi.spyOn(context, "getImageData").mockImplementation(() => {
    throw denied;
  });
  await expect(handle.exportPng({ pixelRatio: 1 })).rejects.toThrow("device");
});
it("cancels PNG while encoding and rejects empty output", async () => {
  const { handle } = setup();
  const canvas = document.createElement("canvas");
  vi.spyOn(handle.stage, "toCanvas").mockReturnValue(canvas);
  const encode = vi.spyOn(canvas, "toBlob").mockImplementation(() => {});
  const abort = new AbortController();
  const result = handle.exportPng({ pixelRatio: 1, signal: abort.signal });
  abort.abort();
  await expect(result).rejects.toMatchObject({ name: "AbortError" });
  encode.mockImplementation((cb) => cb(new Blob()));
  await expect(handle.exportPng({ pixelRatio: 1 })).rejects.toThrow();
});
it("rejects a missing PNG material by node id and honors cancellation", async () => {
  const { handle } = setup(true, () => null);
  handle.setNodes([{ ...device(), type: "missing-material" }]);
  const abort = new AbortController();
  abort.abort();
  await expect(handle.exportPng({ pixelRatio: 1, signal: abort.signal })).rejects.toMatchObject({
    name: "AbortError",
  });
  await expect(handle.exportPng({ pixelRatio: 1, source: "design" })).rejects.toThrow("device");
});

it("seeks across delayed entry and hysteresis on the simulation clock", async () => {
  const { handle } = setup(),
    node = device(),
    source = { connectionId: "a", deviceId: "pump", propertyId: "v" };
  node.motion = {
    rotation: {
      enabled: true,
      rpm: 30,
      direction: "clockwise",
      pivotX: 50,
      pivotY: 50,
      conditions: {
        device: { connectionId: "a", deviceId: "pump" },
        propertyId: "v",
        type: "number",
        op: "gt",
        values: [80],
      },
      trigger: { mode: "continuous", enterMs: 500, exitThreshold: 70 },
    },
  };
  handle.setNodes([node]);
  const frames = [60, 90, 75, 65].map((value, i) => ({
    at: i * 1000,
    frame: projectDataSourceRuntimeValues({
      snapshot: { nodes: [node], dataSources: { bindings: {}, connections: {} } },
      hostScopedBindingValues: [{ ...source, value }],
    }),
  }));
  const angle = () =>
    handle.stage.findOne<Konva.Group>("#device")!.findOne<Konva.Rect>("Rect")!.rotation();
  handle.seekSimulation(frames, 2500);
  expect(angle()).toBeCloseTo(180);
  handle.seekSimulation(frames, 1200);
  expect(handle.inspectMotion?.("device")?.rotation).toMatchObject({
    status: "delayed",
    conditions: [{ path: "1", op: "gt", field: "a / pump / v", result: true }],
  });
  expect(angle()).toBe(0);
  handle.seekSimulation(frames, 2000);
  expect(angle()).toBeCloseTo(90);
  handle.seekSimulation(frames, 2500);
  expect(angle()).toBeCloseTo(180);
  const captured: number[] = [];
  const canvas = document.createElement("canvas");
  vi.spyOn(canvas, "toBlob").mockImplementation((cb) => cb(new Blob(["png"])));
  vi.spyOn(Konva.Stage.prototype, "toCanvas").mockImplementation(function (this: Konva.Stage) {
    captured.push(this.findOne<Konva.Group>("#device")!.findOne<Konva.Rect>("Rect")!.rotation());
    expect(this.getLayers()[0]!.getChildren()[0]!.visible()).toBe(false);
    expect(this.getLayers()[0]!.getChildren()[2]!.visible()).toBe(false);
    return canvas;
  });
  const options = { pixelRatio: 1, transparent: true };
  await handle.exportPng(options);
  await handle.exportPng({ ...options, source: "design" });
  for (let i = 0; i < 2; i++)
    await handle.exportPng({ ...options, source: "simulation", frames, at: 2000 });
  expect(captured.map(Math.round)).toEqual([180, 0, 90, 90]);
  const simulation = { ...options, source: "simulation" as const, frames, at: 1500 };
  const settings = { format: "zip" as const, end: 3000, fps: 2, loops: 1 };
  const abort = new AbortController();
  handle.setSelection(["device"]);
  const selection = () =>
    handle.stage
      .findOne<Konva.Transformer>("Transformer")!
      .nodes()
      .map((n) => n.id());
  const before = selection();
  expect(before).toEqual(["device"]);
  await expect(
    exportFrames({ ...simulation, signal: abort.signal }, settings, handle.exportPng, () =>
      abort.abort(),
    ),
  ).rejects.toMatchObject({ name: "AbortError" });
  expect(selection()).toEqual(before);
  expect(angle()).toBeCloseTo(180);
  expect(handle.stage.getLayers()[0]!.getChildren()[0]!.visible()).toBe(true);
  await expect(
    exportFrames(simulation, { ...settings, format: "webm" }, handle.exportPng),
  ).rejects.toThrow(/PNG ZIP \/ GIF/);
  expect(selection()).toEqual(before);
  expect(angle()).toBeCloseTo(180);
  handle.setMotionSimulation(null);
  expect(angle()).toBe(0);
  for (let i = 0; i < 2; i++) {
    await exportFrames(simulation, settings, handle.exportPng, (done) => {
      if (done === 1) handle.setNodes([]);
    });
    expect(captured.slice(-3).map(Math.round)).toEqual([0, 90, 180]);
    handle.setNodes([node]);
  }
});

it("cancels the player and restores the latest live packet on pause, reset and exit", () => {
  const { handle, text } = setup();
  handle.setMode(EditorMode.PREVIEW);
  handle.setMotionViewer({ previewSource: "live" });
  const { pending, frame } = manualFrames();
  const player = createScenarioPlayer(
    () => handle,
    () => {},
  );
  const source = { connectionId: "station", deviceId: "pump", propertyId: "t" };
  player.load(
    {
      nodes: [device()],
      dataSources: { bindings: { device: { ...source, nodeId: "device" } }, connections: {} },
    },
    {
      name: "Pump",
      frames: [0, 1000, 2000].map((at, i) => ({
        at,
        inputs: [{ ...source, kind: "number", value: 42 + i }],
      })),
    },
  );
  player.configure({ rate: 2 });
  player.play();
  frame(0);
  frame(500);
  expect(text.text()).toContain("43.0");
  handle.setBindingValues({}, { device: { t: 17 } });
  expect(text.text()).toContain("43.0");
  for (const release of [player.pause, player.reset, player.close]) {
    release();
    expect(pending.size).toBe(0);
    expect(text.text()).toContain("17.0");
    if (release !== player.close) player.play();
  }
});

it("reports measured frame intervals and stops only the static viewer", () => {
  const a = setup().handle,
    b = setup().handle;
  const { frame, pending } = manualFrames();
  for (const handle of [a, b]) {
    handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
    handle.setNodes([pipe("one"), pipe("two")]);
    handle.setMode(EditorMode.DISPLAY);
  }
  frame(0);
  frame(21);
  expect(a.getMotionMetrics?.()).toMatchObject({
    activeCount: 2,
    frameIntervalMs: 21,
    level: "high",
  });
  a.setMotionViewer({ quality: "static" });
  expect(a.getMotionMetrics?.()).toMatchObject({
    activeCount: 0,
    level: "static",
    reason: "manual",
  });
  expect(pending.size).toBe(1);
  expect(b.getMotionMetrics?.()?.activeCount).toBe(2);
  b.destroy();
  expect(pending.size).toBe(0);
});

it("simplifies decoration before stopping motion and measures receipt through world draw", () => {
  const { handle } = setup();
  const { frame, pending } = manualFrames();
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  handle.setNodes([
    pipe("one", { flowStyle: { kind: "arrows", width: 4, spacing: 16, color: "#123456" } }),
  ]);
  handle.setMode(EditorMode.DISPLAY);
  const line = overlay(handle.stage, "one");
  expect(line.getAttrs().sceneFunc).toBeTypeOf("function");
  frame(0);
  for (let n = 1; n <= 12; n++) frame(n * 50);
  expect(handle.getMotionMetrics?.()).toMatchObject({
    level: "balanced",
    reason: "slow",
    activeCount: 1,
  });
  expect(line.getAttrs().sceneFunc).toBeUndefined();
  for (let n = 13; n <= 36; n++) frame(n * 50);
  expect(handle.getMotionMetrics?.()).toMatchObject({ level: "transitions", degradations: 3 });
  expect(pending.size).toBe(0);
  handle.setMotionViewer({ quality: "high" });
  expect(line.getAttrs().sceneFunc).toBeTypeOf("function");
  const now = vi.spyOn(performance, "now").mockReturnValue(3000);
  handle.setBindingValues({});
  now.mockReturnValue(3027);
  line.getLayer()!.draw();
  expect(handle.getMotionMetrics?.()?.updateLatencyMs).toBe(27);
});

it("suspends an offscreen canvas and restores the latest reverse state at low zoom", () => {
  let intersect = (visible: boolean) => {
    void visible;
  };
  const disconnect = vi.fn();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        intersect = (visible) => callback([{ isIntersecting: visible }]);
      }
      observe() {}
      disconnect = disconnect;
    },
  );
  const { handle } = setup();
  const { pending } = manualFrames();
  handle.setNodes([measuredPipe]);
  handle.setMode(EditorMode.DISPLAY);
  handle.setBindingValues({ "pump:state": 1, "pump:speed": 20 });
  intersect(false);
  handle.setBindingValues({ "pump:state": 2, "pump:speed": 40 });
  expect(handle.getMotionMetrics?.()).toMatchObject({ activeCount: 0, reason: "offscreen" });
  expect(pending.size).toBe(0);
  handle.zoomBy(0.1);
  intersect(true);
  expect(handle.getMotionMetrics?.()).toMatchObject({ reason: "zoom", activeCount: 1 });
  expect(handle.stage.findOne<Konva.Text>(".pipe-state")?.text()).toContain("40");
  handle.resetView();
  expect(handle.getMotionMetrics?.()?.level).toBe("high");
  handle.destroy();
  expect(disconnect).toHaveBeenCalled();
  vi.unstubAllGlobals();
});

it("delivers the last draw when motion stops inside the observer throttle window", () => {
  const { handle } = setup();
  const { frame, pending } = manualFrames();
  handle.setNodes([measuredPipe]);
  handle.setMode(EditorMode.DISPLAY);
  const layer = overlay(handle.stage, "measured").getLayer()!;
  const now = vi.spyOn(performance, "now").mockReturnValue(100);
  const listener = vi.fn();
  const stop = handle.observeMotionMetrics!(listener);
  handle.setBindingValues({ "pump:state": 1, "pump:speed": 20 });
  layer.draw();
  frame(0);
  frame(16);
  now.mockReturnValue(120);
  handle.setBindingValues({ "pump:state": 0, "pump:speed": 20 });
  now.mockReturnValue(127);
  layer.draw();
  expect(listener).toHaveBeenLastCalledWith(
    expect.objectContaining({ activeCount: 0, updateLatencyMs: 7 }),
  );
  expect(pending.size).toBe(0);
  stop();
  listener.mockClear();
  handle.setMotionViewer({ quality: "high" });
  expect(listener).not.toHaveBeenCalled();
});

it("probes recovery when decorative tracks alone went idle", () => {
  const { handle } = setup();
  const { frame, pending } = manualFrames();
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  handle.setNodes([
    {
      ...device(),
      motion: {
        trace: { start: 25, progress: 50, length: 0, reverse: true, width: 4, color: "#00aabb" },
      },
    },
  ]);
  handle.setMode(EditorMode.DISPLAY);
  const now = vi.spyOn(performance, "now").mockReturnValue(1000);
  for (let n = 0; n <= 12; n++) frame(n * 50);
  expect(handle.getMotionMetrics?.()?.level).toBe("balanced");
  expect(pending.size).toBe(0);
  now.mockReturnValue(6000);
  handle.setBindingValues({});
  expect(handle.getMotionMetrics?.()).toMatchObject({ level: "high", activeCount: 1 });
});

it("counts only effective reductions at low zoom", () => {
  const { handle } = setup();
  const { frame, pending } = manualFrames();
  handle.setNodes([measuredPipe]);
  handle.setMode(EditorMode.DISPLAY);
  handle.zoomBy(0.1);
  handle.setBindingValues({ "pump:state": 1, "pump:speed": 40 });
  for (let i = 0; i <= 12; i++) frame(i * 50);
  expect(handle.getMotionMetrics?.()).toMatchObject({ level: "transitions", degradations: 1 });
  expect(pending.size).toBe(0);
});

it("publishes the last static draw even when packets arrive within 500ms", () => {
  const { handle } = setup();
  handle.setNodes([measuredPipe]);
  handle.setMode(EditorMode.DISPLAY);
  handle.setMotionViewer({ quality: "static" });
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  try {
    const listener = vi.fn();
    handle.observeMotionMetrics!(listener);
    const layer = overlay(handle.stage, "measured").getLayer()!;
    handle.setBindingValues({ "pump:state": 1, "pump:speed": 20 });
    vi.advanceTimersByTime(10);
    layer.draw();
    handle.setBindingValues({ "pump:state": 2, "pump:speed": 30 });
    vi.advanceTimersByTime(23);
    layer.draw();
    vi.advanceTimersByTime(500);
    expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ updateLatencyMs: 23 }));
  } finally {
    vi.useRealTimers();
  }
});

it("hot swaps trusted effects, freezes playback and releases broken players", () => {
  const { handle } = setup();
  const { frame, pending } = manualFrames();
  const node = device();
  node.motion = { custom: { id: "wave", version: "2", params: { speed: 3 } } };
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  handle.setNodes([node]);
  handle.setMode(EditorMode.PREVIEW);
  const marker = () => handle.stage.findOne<Konva.Text>(".custom-effect")?.text();
  expect(marker()).toContain("wave@2");
  const dispose = vi.fn();
  const effect = {
    id: "wave",
    version: "2",
    label: "Wave",
    targets: ["rect"],
    fields: [{ key: "speed", label: "Speed", min: 0, max: 10, initial: 1 }],
    create: () => ({
      frame: (seconds: number, p: Readonly<Record<string, number>>) => String(seconds * p.speed!),
      dispose,
    }),
    staticFrame: () => "still",
  };
  const off = registerMotionEffect(effect);
  try {
    frame(0);
    frame(500);
    expect(marker()).toBe("1.5");
    handle.setMotionViewer({ paused: true });
    expect(pending.size).toBe(0);
    expect(marker()).toBe("1.5");
    handle.setMotionViewer({ mode: "static" });
    expect(marker()).toBe("still");
    off();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(marker()).toContain("wave@2");
    handle.setMotionViewer({});
    const release = vi.fn();
    const remove = registerMotionEffect({
      ...effect,
      create: () => ({
        frame() {
          throw Error("fault");
        },
        dispose: release,
      }),
    });
    try {
      expect(release).toHaveBeenCalledOnce();
      expect(marker()).toContain("wave@2");
      handle.setMotionViewer({ mode: "static" });
      expect(marker()).toBe("still");
      expect(pending.size).toBe(0);
    } finally {
      remove();
    }
  } finally {
    off();
    handle.destroy();
  }
});

it("keeps unbound effects static on monitoring canvases and replaces only the exact version", () => {
  const { handle } = setup();
  const node = device();
  node.motion = { custom: { id: "test", version: "1", params: {} } };
  handle.setNodes([node]);
  handle.setMode(EditorMode.DISPLAY);
  const marker = () => handle.stage.findOne<Konva.Text>(".custom-effect")?.text();
  const create = vi.fn(() => ({ frame: () => "playing", dispose: vi.fn() }));
  const def = {
    id: "test",
    label: "Test",
    version: "1",
    targets: ["rect"],
    fields: [],
    create,
    staticFrame: () => "first",
  };
  const other = registerMotionEffect({ ...def, version: "2" });
  try {
    expect(marker()).toContain("test@1");
    const old = registerMotionEffect(def);
    const stop = registerMotionEffect({
      ...def,
      staticFrame: () => ({ text: "second", x: 150, y: 100, rotation: 30, opacity: 0.4 }),
    });
    try {
      old();
      expect(marker()).toBe("second");
      const label = handle.stage.findOne<Konva.Text>(".custom-effect")!.getParent()!;
      expect(label.position()).toEqual({ x: 150, y: 100 });
      expect(label.opacity()).toBe(0.4);
      expect(label.rotation()).toBe(30);
      expect(label.getClientRect({ relativeTo: label.getParent()! }).width).toBe(0);
      expect(create).not.toHaveBeenCalled();
    } finally {
      old();
      stop();
    }
  } finally {
    other();
    handle.destroy();
  }
});

it("only repaints an extension for its own changed numeric inputs", () => {
  const { handle } = setup();
  const node = device();
  node.motion = {
    custom: { id: "meter", version: "1", params: { value: { propertyId: "level" } } },
  };
  const paint = vi.fn(() => "level");
  const off = registerMotionEffect({
    id: "meter",
    version: "1",
    label: "Meter",
    targets: ["rect"],
    fields: [{ key: "value", bindable: true, label: "Level", min: 0, max: 100, initial: 0 }],
    create: () => ({ frame: paint, dispose() {} }),
    staticFrame: paint,
  });
  try {
    handle.setNodes([node]);
    handle.setMode(EditorMode.DISPLAY);
    handle.setBindingValues({}, { device: { level: 20 } });
    expect(paint).toHaveBeenCalledOnce();
    handle.setBindingValues({}, { device: { level: 20, temp: 4 } });
    expect(paint).toHaveBeenCalledOnce();
    handle.setBindingValues({}, { device: { level: 101 } });
    expect(paint).toHaveBeenCalledOnce();
    const status = () => handle.stage.findOne<Konva.Text>(".custom-effect")?.text();
    expect(status()).toContain("meter@1");
    handle.setBindingValues({}, {}, undefined, undefined, {
      [motionIssueKey("device", { propertyId: "level" })]: "expired",
    });
    expect(status()).toContain("过期");
    handle.setBindingValues({}, { device: { level: null } });
    expect(status()).toContain("空值");
    handle.setBindingValues({}, { device: { level: "20" } });
    expect(status()).toContain("类型错误");
  } finally {
    off();
    handle.destroy();
  }
});

it("previews only the confirmed SVG layer and restores the static original on exit", async () => {
  const NativeImage = globalThis.Image;
  const images: HTMLImageElement[] = [];
  vi.stubGlobal("Image", function () {
    const img = new NativeImage();
    images.push(img);
    return img;
  });
  const material = inspectSvg(
    '<svg><rect width="70" height="40"/><g id="shaft"><path d="M0 0H4"/></g><circle r="3"/></svg>',
  ).confirm("Fan", { index: 0, name: "Blade" });
  const { handle } = setup(true, (type) => (type === material.type ? material : null));
  const { frame } = manualFrames();
  handle.setNodes([{ ...device(), type: material.type }]);
  const original = () =>
    handle.stage.findOne<Konva.Group>("#device")!.findOne<Konva.Image>("Image")!;
  const session = createRotationEditor((p) => handle.setMotionPreview(p));
  session.picker.start("svgRotation", "device", undefined, undefined, material.impeller);
  session.play();
  for (const image of images) image.dispatchEvent(new Event("load"));
  await Promise.resolve();
  await Promise.resolve();
  frame(0);
  frame(500);
  const rotor = handle.stage.findOne<Konva.Image>(".svg-rotor")!;
  expect(rotor.rotation()).toBe(90);
  expect(rotor.isListening()).toBe(false);
  expect((rotor.image() as HTMLImageElement).src).toBe(material.impeller!.svg!.rotor);
  expect(handle.stage.findOne(".svg-front")!.rotation()).toBe(0);
  expect((original().image() as HTMLImageElement).src).toBe(material.impeller!.svg!.before);
  session.exit();
  expect(handle.stage.findOne(".svg-rotor")).toBeUndefined();
  expect((original().image() as HTMLImageElement).src).toBe(material.defaultVisual.src);

  const rotation = {
    ...session.rule()!,
    pivotX: 30,
    enabled: true,
    feedback: { propertyId: "run", running: 42, offline: 17 },
  };
  handle.setNodes([{ ...device(), type: material.type, motion: { rotation } }]);
  handle.setMode(EditorMode.DISPLAY);
  const send = (run: number | null) => handle.setBindingValues({}, { device: { run } });
  send(42);
  frame(1000);
  frame(1500);
  const live = handle.stage.findOne(".svg-rotor")!;
  expect(live.rotation()).toBe(90);
  for (const state of [17, null, 42]) {
    send(state);
    expect(live.offset()).toEqual({ x: 30, y: 30 });
    expect(live.position()).toEqual({ x: -20, y: 0 });
  }
});

it("turns interleaved SVG paths around one external pivot, leaving shell and port fixed", async () => {
  const images: HTMLImageElement[] = [];
  const NativeImage = globalThis.Image;
  vi.stubGlobal("Image", function () {
    const img = new NativeImage();
    images.push(img);
    return img;
  });
  const draft = inspectSvg(
    '<svg><rect width="80" height="50"/><path d="M1 1H5V3Z"/><circle r="3"/><path d="M1 2H8V1Z"/></svg>',
  );
  const material = draft.confirm("Pump");
  const svgPart = { ...draft.define([1, 3], "Rotor"), pivotX: -10 };
  const { handle } = setup(true, () => material);
  const { frame } = manualFrames();
  handle.setNodes([
    {
      ...device(),
      type: material.type,
      svgPart,
      connectionPorts: [
        {
          id: "out",
          name: "out",
          role: "outlet",
          category: "process-piping",
          position: { x: 0.25, y: 0 },
          outward: { x: 0, y: -1 },
        },
      ],
    },
  ]);
  handle.setSelection(["device"]);
  handle.setConnectionPortEditTarget({ nodeId: "device", selectedPortId: "out" });
  const port = () => handle.stage.findOne(".connection-port-direction-handle")!.getClientRect();
  const before = port();
  const session = createRotationEditor((p) => handle.setMotionPreview(p));
  session.picker.start("svgRotation", "device", undefined, undefined, draft.impeller(svgPart));
  session.play();
  images.forEach((img) => img.dispatchEvent(new Event("load")));
  await Promise.resolve();
  await Promise.resolve();
  frame(0);
  frame(500);
  const layers = handle.stage.findOne<Konva.Group>("#device")!.find<Konva.Image>("Image");
  expect(layers.map((l) => l.rotation())).toEqual([0, 90, 0, 90, 0]);
  expect(layers[1]!.offsetX()).toBe(-10);
  expect(layers[3]!.offsetX()).toBe(-10);
  expect(port()).toEqual(before);
  session.exit();
  expect(handle.stage.find(".svg-rotor")).toHaveLength(0);
});

it("composes bitmap layers locally and restores static blades after preview and failed replacement", async () => {
  const NativeImage = globalThis.Image,
    images: HTMLImageElement[] = [];
  vi.stubGlobal("Image", function () {
    const img = new NativeImage();
    images.push(img);
    return img;
  });
  const { handle } = setup(true, (type) =>
    type === "missing"
      ? null
      : {
          type,
          name: type,
          category: MaterialCategory.HVAC,
          thumbnail: "",
          defaultVisual: { renderType: "image", width: 100, height: 60, src: type + ".png" },
        },
  );
  const { frame } = manualFrames();
  const node = device();
  node.type = "fan";
  node.bitmapLayers = [
    { role: "base", type: "back", visible: true, opacity: 1 },
    { role: "blade", type: "wheel", visible: true, opacity: 0.4 },
    { role: "cover", type: "front", visible: true, opacity: 1 },
  ];
  handle.setNodes([node]);
  const session = createRotationEditor((p) => handle.setMotionPreview(p));
  session.picker.start("bitmapRotation", "device", undefined, undefined, {
    partId: "bitmap-blade",
    version: "1",
    pivotX: 50,
    pivotY: 50,
    radius: 50,
  });
  session.play();
  async function decode() {
    for (const img of images.splice(0))
      img.dispatchEvent(new Event(img.src.endsWith("bad.png") ? "error" : "load"));
    await Promise.resolve();
    await Promise.resolve();
  }
  await decode();
  frame(0);
  frame(500);
  const blade = () => handle.stage.findOne<Konva.Image>(".bitmap-blade")!;
  expect(blade().rotation()).toBe(90);
  expect(blade().opacity()).toBe(0.4);
  expect(blade().isListening()).toBe(false);
  const cover = handle.stage.findOne(".bitmap-cover")!;
  expect(cover.zIndex()).toBeGreaterThan(blade().zIndex());
  expect(cover.rotation()).toBe(0);
  session.exit();
  handle.setMotionPreview({
    nodeId: node.id,
    rangeFill: {
      kind: "level",
      enabled: true,
      propertyId: "v",
      unit: "%",
      min: 0,
      max: 100,
      amplitude: 0,
      speed: 0,
    },
    sample: 80,
    scope: "rule",
    rate: 1,
    paused: false,
  });
  const liquid = handle.stage.findOne(".liquid-wave")!.getParent()!;
  expect(liquid.getParent() === cover.getParent()).toBe(true);
  expect(liquid.zIndex()).toBeLessThan(cover.zIndex());
  handle.setMotionPreview(null);
  expect(handle.stage.findOne(".liquid-wave")).toBeUndefined();
  expect(blade().rotation()).toBe(0);
  handle.setNodes([
    {
      ...node,
      bitmapLayers: node.bitmapLayers.map((l) => ({ ...l, visible: l.role !== "blade" })),
      motion: {
        rotation: {
          enabled: true,
          pivotX: 50,
          pivotY: 50,
          rpm: 30,
          direction: "clockwise",
          target: { kind: "impeller", partId: "bitmap-blade", version: "1" },
          feedback: { propertyId: "run", running: 42 },
          fallback: { feedback: { wrongType: "hold" } },
        },
      },
    },
  ]);
  handle.setMode(EditorMode.DISPLAY);
  handle.setBindingValues({}, { device: { run: 42 } });
  frame(1000);
  frame(1500);
  handle.setBindingValues({}, { device: { run: "42" } });
  expect(blade().visible()).toBe(false);
  handle.setMode(EditorMode.EDIT);
  for (const type of ["bad", "missing"]) {
    handle.setNodes([
      {
        ...node,
        bitmapLayers: node.bitmapLayers.map((l) => (l.role === "blade" ? { ...l, type } : l)),
      },
    ]);
    await decode();
    expect(blade()?.isVisible()).toBeFalsy();
    expect(handle.stage.findOne(".bitmap-warning")?.isVisible()).toBe(true);
    expect(handle.stage.findOne<Konva.Group>("#device")!.findOne("Image")!.isVisible()).toBe(true);
  }
  handle.destroy();
});
it("seeks a sprite, restores its cover and releases pending frame loads", async () => {
  const NativeImage = globalThis.Image,
    images: HTMLImageElement[] = [];
  vi.stubGlobal("Image", function () {
    const img = new NativeImage();
    images.push(img);
    return img;
  });
  const { handle } = setup(true, (type) =>
    type === "missing"
      ? null
      : {
          type,
          name: type,
          category: MaterialCategory.HVAC,
          thumbnail: "",
          defaultVisual: { renderType: "image", width: 100, height: 60, src: type + ".png" },
        },
  );
  const { frame, pending } = manualFrames();
  const node = device();
  node.type = "fan";

  node.frameAsset = {
    types: ["sheet"],
    grid: { columns: 2, rows: 2 },
    fps: 4,
    start: 0,
    end: 3,
    cycles: 1,
    direction: "forward",
    stop: 1,
  };
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  handle.setNodes([node]);
  handle.setMode(EditorMode.DISPLAY);
  const sheet = images.find((i) => i.src.endsWith("sheet.png"))!;
  expect(pending.size).toBe(0);
  Object.defineProperties(sheet, { naturalWidth: { value: 100 }, naturalHeight: { value: 60 } });
  sheet.dispatchEvent(new Event("load"));
  frame(0);
  frame(500);
  const shape = handle.stage
    .find("Image")
    .find((i) => (i as Konva.Image).image() instanceof HTMLCanvasElement) as Konva.Image;
  expect(shape.crop()).toEqual({ x: 0, y: 30, width: 50, height: 30 });
  frame(1000);
  expect(shape.crop().x).toBe(50);
  handle.setMotionViewer({ mode: "static" });
  expect(shape.image()).not.toBeInstanceOf(HTMLCanvasElement);
  handle.setMotionViewer({});
  for (const [type, size] of [
    ["broken", 0],
    ["uneven", 51],
    ["huge", 5000],
  ] as const) {
    handle.setNodes([{ ...node, frameAsset: { ...node.frameAsset, types: [type] } }]);
    const bad = images.find((i) => i.src.endsWith(type + ".png"))!;
    Object.defineProperties(bad, { naturalWidth: { value: size }, naturalHeight: { value: size } });
    bad.dispatchEvent(new Event(size ? "load" : "error"));
    expect(handle.stage.findOne(".frame-warning")?.isVisible()).toBe(true);
    expect(bad.getAttribute("src")).toBeNull();
  }
  handle.setMode(EditorMode.EDIT);
  handle.setNodes([
    {
      ...node,
      frameAsset: {
        types: ["one", "two"],
        fps: 4,
        start: 0,
        end: 1,
        cycles: 0,
        stop: "hold",
        direction: "forward",
      },
    },
  ]);
  const snapshots = new Map<string, HTMLCanvasElement>();
  const getContext = vi.mocked(HTMLCanvasElement.prototype.getContext);
  const timeline: Parameters<typeof handle.seekSimulation>[0] = [];
  for (const ms of [250, 0, 250]) {
    handle.seekSimulation(timeline, ms);
    for (const type of ["one", "two"]) {
      const img = images.find((i) => i.onload && i.src.endsWith(type + ".png"));
      if (!img) continue;
      Object.defineProperties(img, { naturalWidth: { value: 20 }, naturalHeight: { value: 10 } });
      const before = getContext.mock.contexts.length;
      img.dispatchEvent(new Event("load"));
      const snapshot = getContext.mock.contexts[before];
      expect(snapshot).toBeInstanceOf(HTMLCanvasElement);
      snapshots.set(type, snapshot as HTMLCanvasElement);
    }
    expect(shape.image()).toBe(snapshots.get(ms ? "two" : "one"));
  }
  handle.setNodes([{ ...node, frameAsset: { ...node.frameAsset, types: ["next"] } }]);
  const next = images.find((i) => i.src.endsWith("next.png"))!;
  handle.destroy();
  expect(next.onload).toBeNull();
  expect(next.getAttribute("src")).toBeNull();
  vi.unstubAllGlobals();
});
it("freezes animated covers and releases sources on failure, page change and destroy", async () => {
  const NativeImage = globalThis.Image,
    images: HTMLImageElement[] = [];
  vi.stubGlobal("Image", function () {
    const img = new NativeImage();
    images.push(img);
    return img;
  });
  const create = () =>
    setup(true, (type) => ({
      type,
      name: type,
      category: MaterialCategory.HVAC,
      thumbnail: "",
      defaultVisual: { renderType: "image", width: 100, height: 60, src: type },
    }));
  const { handle } = create();
  const other = create().handle;
  const open = (type: string) => {
    handle.setNodes([{ ...device(), type }]);
    return images.find((i) => i.getAttribute("src") === type)!;
  };
  handle.setMode(EditorMode.DISPLAY);
  for (const type of ["fan.GIF?v=1", "data:image/webp;base64,AAAA", "blob:local"]) {
    const img = open(type);
    Object.defineProperties(img, { naturalWidth: { value: 20 }, naturalHeight: { value: 10 } });
    img.dispatchEvent(new Event("load"));
    await Promise.resolve();
    expect(img.getAttribute("src")).toBeNull();
    const shape = handle.stage.findOne<Konva.Group>("#device")!.findOne<Konva.Image>("Image")!;
    const cover = shape.image() as HTMLCanvasElement;
    expect(cover).toBeInstanceOf(HTMLCanvasElement);
    for (const mode of ["reduced", "static", "full"] as const) {
      handle.setMotionViewer({ mode });
      expect(shape.image()).toBe(cover);
    }
    handle.setMotionPaused(true);
    expect(shape.image()).toBe(cover);
    handle.setMotionPaused(false);
    handle.setNodes([]);
    expect(cover.width).toBe(0);
  }
  const huge = open("large.webp");
  Object.defineProperties(huge, { naturalWidth: { value: 5000 }, naturalHeight: { value: 5000 } });
  huge.dispatchEvent(new Event("load"));
  await Promise.resolve();
  await Promise.resolve();
  const warning = () => handle.stage.findOne<Konva.Text>(".cover-warning")?.text();
  expect(warning()).toContain("64 MiB");
  expect(huge.getAttribute("src")).toBeNull();
  const broken = open("missing.gif");
  broken.dispatchEvent(new Event("error"));
  await Promise.resolve();
  await Promise.resolve();
  expect(warning()).toContain("加载失败");
  expect(broken.getAttribute("src")).toBeNull();
  const pending = open("late.webp");
  handle.setNodes([]);
  expect(pending.onload).toBeNull();
  const last = open("last.gif");
  other.setNodes([{ ...device(), type: "last.gif" }]);
  const independent = images.find((i) => i !== last && i.getAttribute("src") === "last.gif")!;
  handle.destroy();
  expect(independent.getAttribute("src")).toBe("last.gif");
  other.destroy();
  expect(independent.getAttribute("src")).toBeNull();
  expect(last.getAttribute("src")).toBeNull();
  vi.unstubAllGlobals();
});

it("renders a packaged mask, front cover, sequence and sprite offline at 500 ms", async () => {
  const { createHeadlessEditor, exportProjectPackage, openProjectPackage } =
    await import("../index");
  const { playbackDocument } = await import("./pipePlaybackFixture");
  const doc = playbackDocument(createHeadlessEditor().exportDocument());
  const tank = device();
  tank.type = "fan";
  tank.bitmapLayers = [
    { role: "base", type: "back", visible: true, opacity: 1 },
    { role: "blade", type: "wheel", visible: true, opacity: 0.4 },
    { role: "cover", type: "front", visible: true, opacity: 1 },
  ];
  tank.motion = {
    rangeFill: {
      kind: "level",
      enabled: true,
      propertyId: "v",
      unit: "%",
      min: 0,
      max: 100,
      amplitude: 0,
      speed: 0,
      parts: { wave: { kind: "circle", data: "50 50 40" } },
    },
  };
  const sequence = {
    ...device(),
    id: "seq",
    type: "fan",
    businessData: { dataBindings: [] },
    frameAsset: {
      types: ["back", "front"],
      fps: 2,
      start: 0,
      end: 1,
      cycles: 0,
      direction: "forward" as const,
      stop: "hold" as const,
    },
  };
  doc.nodes = [
    tank,
    sequence,
    {
      ...sequence,
      id: "sprite",
      frameAsset: { ...sequence.frameAsset, types: ["sheet"], grid: { columns: 2, rows: 1 } },
    },
  ];
  doc.canvas.motion = {
    purpose: "process",
    library: [
      {
        name: "Level",
        type: "fan",
        id: "level",
        version: "1",
        kind: "template",
        motion: tank.motion,
      },
    ],
    scenarios: [
      {
        name: "Demo",
        frames: [
          {
            at: 0,
            inputs: [
              {
                connectionId: "station",
                deviceId: "pump",
                propertyId: "v",
                kind: "number",
                value: 50,
              },
            ],
          },
        ],
      },
    ],
  };
  const catalog = ["fan", "back", "wheel", "front", "sheet"].map((type, i) => {
    const src = inspectSvg(
      '<svg width="100" height="60"><rect width="' + (90 + i) + '" height="60"/></svg>',
    ).preview;
    return {
      type,
      name: type,
      category: MaterialCategory.HVAC,
      thumbnail: src,
      defaultVisual: { renderType: "image" as const, width: 100, height: 60, src },
    };
  });
  const file = await exportProjectPackage(doc, catalog);
  catalog.length = 0;
  const opened = openProjectPackage(file);
  expect(opened.document.canvas.motion).toEqual(doc.canvas.motion);
  const NativeImage = globalThis.Image,
    images: HTMLImageElement[] = [];
  vi.stubGlobal("Image", function () {
    const img = new NativeImage();
    images.push(img);
    return img;
  });
  const { handle } = setup(true, (type) => opened.materials.find((m) => m.type === type) ?? null);
  const { frame } = manualFrames();
  handle.setCanvasConfig(opened.document.canvas);
  handle.setNodes(opened.document.nodes);
  handle.setMode(EditorMode.DISPLAY);
  handle.setBindingValues({}, { device: { v: 50 } });
  const snapshots = new Map<string, HTMLCanvasElement>();
  const context = vi.mocked(HTMLCanvasElement.prototype.getContext);
  for (const img of images) {
    Object.defineProperties(img, { naturalWidth: { value: 100 }, naturalHeight: { value: 60 } });
    const src = img.src;
    const before = context.mock.contexts.length;
    img.dispatchEvent(new Event("load"));
    const snapshot = context.mock.contexts[before];
    if (snapshot instanceof HTMLCanvasElement) snapshots.set(src, snapshot);
  }
  await Promise.resolve();
  await Promise.resolve();
  frame(0);
  frame(500);
  const wave = handle.stage.findOne(".liquid-wave")!.getParent()!;
  expect(wave.clipFunc()).toBeTypeOf("function");
  expect(handle.stage.findOne(".bitmap-cover")!.zIndex()).toBeGreaterThan(wave.zIndex());
  expect(
    handle.stage.findOne<Konva.Group>("#sprite")!.findOne<Konva.Image>("Image")!.crop(),
  ).toMatchObject({ x: 50, width: 50 });
  const seq = handle.stage.findOne<Konva.Group>("#seq")!.findOne<Konva.Image>("Image")!;
  expect(seq.image()).toBeInstanceOf(HTMLCanvasElement);
  expect(seq.image()).toBe(
    snapshots.get(opened.materials.find((m) => m.type === "front")!.defaultVisual.src!),
  );
});

it("staggers a scene entrance once, skips to design and holds a separate exit", () => {
  const { handle } = setup();
  const { frame } = manualFrames();
  const node = device();
  node.motion = {
    events: [
      {
        id: "in",
        event: "scene-enter",
        color: "#ffffff",
        effect: "transition",
        delayMs: 200,
        slideX: 40,
        scale: 0.5,
      },
      { id: "out", event: "scene-exit", color: "#ffffff", effect: "transition" },
    ],
  };
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  handle.setNodes([node]);
  handle.setMode(EditorMode.DISPLAY);
  const layer = () => handle.stage.findOne(".scene-transition");
  expect(layer()?.opacity()).toBe(0);
  frame(0);
  frame(700);
  expect(layer()?.opacity()).toBeCloseTo(0.5);
  expect(layer()?.x()).toBe(20);
  expect(layer()?.scaleX()).toBe(0.75);
  handle.motionEvents.skipEntrance();
  handle.setBindingValues({}, { device: { t: 31 } });
  handle.zoomBy(1.2);
  expect(layer()).toBeFalsy();
  handle.motionEvents.leaveScene();
  frame(800);
  frame(1300);
  expect(layer()?.opacity()).toBeCloseTo(0.5);
  frame(1800);
  expect(layer()?.opacity()).toBe(0);
  handle.setMotionViewer({ mode: "reduced" });
  expect(layer()).toBeFalsy();
});

it("clears an angled sweep between passes and never starts it on monitoring data loss", () => {
  const { handle } = setup();
  const { frame } = manualFrames();
  const node = device();
  node.motion = {
    events: [
      {
        id: "light",
        event: "scene-enter",
        effect: "sweep",
        color: "#ffffff",
        angle: 45,
        width: 20,
        intensity: 0.4,
        count: 2,
        intervalMs: 200,
      },
    ],
  };
  handle.setNodes([node]);
  handle.setMode(EditorMode.DISPLAY);
  handle.setBindingValues({}, {});
  const band = () => handle.stage.findOne<Konva.Rect>(".scene-sweep");
  expect(band()).toBeFalsy();
  handle.setMode(EditorMode.EDIT);
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  handle.setMode(EditorMode.DISPLAY);
  frame(0);
  frame(500);
  expect(band()?.opacity()).toBe(0.4);
  expect(band()?.fillLinearGradientEndPointX()).toBeCloseTo(50 + Math.sqrt(50));
  frame(1100);
  expect(band()?.visible()).toBe(false);
  frame(1700);
  expect(band()?.visible()).toBe(true);
  frame(2200);
  expect(band()).toBeFalsy();
  handle.setMode(EditorMode.EDIT);
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "mixed" } });
  handle.setMode(EditorMode.DISPLAY);
  expect(handle.stage.findOne(".motion-source")).toBeTruthy();
  expect(band()).toBeTruthy();
  handle.setMotionViewer({ mode: "static" });
  expect(band()).toBeFalsy();
  handle.setMotionViewer({});
  expect(band()).toBeFalsy();
});

function travelFixture() {
  const target = device();
  const path = (y: number) => ({
    ...pipe("route"),
    type: "connection_route",
    visual: { ...target.visual, x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
    geometryData: {
      kind: "connection_route" as const,
      connectionId: "link",
      mode: "free" as const,
      waypoints: [],
      clearance: 8,
      leadLength: 16,
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y },
      ],
    },
  });
  const common = { pathId: "route", enabled: true, follow: true, offset: 5, end: 100 };
  return { target, path, common };
}
it("path travel follows outgoing bends and retains expired mileage through reroutes", () => {
  const { handle } = setup();
  const { target, path, common } = travelFixture();
  const travel = {
    ...common,
    mode: "measured" as const,
    max: 20,
    device: { connectionId: "station", deviceId: "pump" },
    propertyId: "km",
  };
  target.motion = { travel };
  const nodes = [target, path(100)];
  const original = JSON.stringify(nodes);
  handle.setNodes(nodes);
  handle.setMode(EditorMode.DISPLAY);
  handle.setMotionSources?.({
    readings: [
      {
        ...travel.device,
        propertyId: "km",
        sampledAt: 1000,
        origin: "host",
        status: "ok",
        freshness: "fresh",
      },
    ],
  });
  handle.setBindingValues({}, { device: { [motionFieldKey(travel)]: 10 } });
  const center = () =>
    handle.stage
      .findOne(".path-travel")!
      .getAbsoluteTransform(handle.stage.findOne("#device")!.getParent()!)
      .point({ x: 50, y: 30 });
  expect(center().x).toBeCloseTo(95);
  expect(center().y).toBeCloseTo(0);
  handle.setBindingValues({}, {}, undefined, undefined, {
    [motionIssueKey("device", travel)]: "expired",
  });
  handle.setNodes([target, path(200)]);
  expect(center().y).toBeCloseTo(50);
  expect(handle.stage.findOne<Konva.Text>(".travel-status")!.text()).toContain(
    "1970-01-01T00:00:01",
  );
  expect(JSON.stringify(nodes)).toBe(original);
  handle.setNodes([target]);
  expect(handle.stage.findOne(".path-travel")).toBeUndefined();
  handle.destroy();
});
it("path travel needs an explicit demo on an illustrative canvas and stops at its endpoint", () => {
  const { handle } = setup();
  const { target, path, common } = travelFixture();
  const { frame } = manualFrames();
  target.motion = { travel: { ...common, mode: "demo", durationMs: 1000, loop: false, end: 50 } };
  handle.setCanvasConfig(createDefaultCanvasConfig());
  handle.setNodes([target, path(100)]);
  handle.setMode(EditorMode.DISPLAY);
  expect(handle.stage.findOne(".path-travel")).toBeUndefined();
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  const center = () =>
    handle.stage
      .findOne(".path-travel")!
      .getAbsoluteTransform(handle.stage.findOne("#device")!.getParent()!)
      .point({ x: 50, y: 30 });
  frame(0);
  frame(500);
  expect(center().x).toBeCloseTo(50);
  handle.setMotionViewer?.({ paused: true });
  frame(900);
  expect(center().x).toBeCloseTo(50);
  handle.setMotionViewer?.({});
  frame(1000);
  frame(1700);
  expect(center().x).toBeCloseTo(95);
  handle.setMode(EditorMode.EDIT);
  handle.setNodes([
    { ...target, motion: { travel: { ...common, mode: "demo", durationMs: 1000, loop: true } } },
    path(100),
  ]);
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "mixed" } });
  handle.setMode(EditorMode.DISPLAY);
  frame(2000);
  frame(3250);
  expect(center().x).toBeCloseTo(50);
  handle.setMotionViewer({ mode: "static" });
  expect(handle.stage.findOne(".path-travel")).toBeUndefined();
  handle.setMode(EditorMode.EDIT);
  expect(handle.stage.findOne(".path-travel")).toBeUndefined();
  handle.destroy();
});

it("path travel hides mileage immediately on permission changes and holds the projected sample until recovery", () => {
  const { handle } = setup();
  const { target, path, common } = travelFixture();
  const device = { connectionId: "station", deviceId: "pump" };
  target.motion = { travel: { ...common, mode: "measured", max: 100, device, propertyId: "km" } };
  const nodes = [target, path(100)];
  handle.setNodes(nodes);
  handle.setMode(EditorMode.DISPLAY);
  handle.setMotionSources?.({ canRead: () => true });
  const refresh = (now: number, sampledAt = 1000, value = 37) =>
    applyStageBindingValues(
      handle,
      projectDataSourceRuntimeValues({
        now,
        snapshot: { nodes, dataSources: { bindings: {}, connections: {} } },
        hostScopedBindingValues: [
          { ...device, propertyId: "km", value, sampledAt, reporting: "periodic", maxAgeMs: 200 },
        ],
      }),
    );
  const status = () => handle.stage.findOne<Konva.Text>(".travel-status")!.text();
  refresh(1100);
  expect(status()).toContain("37");
  handle.setMotionSources?.({ canRead: () => false });
  expect(status()).not.toContain("37");
  refresh(1200);
  expect(status()).toContain("1970-01-01T00:00:01");
  refresh(1400, 1400, 42);
  expect(status()).not.toContain("1970");
  expect(status()).not.toContain("42");
});

it("path travel takes the outgoing tangent at a fractional bend", () => {
  const { handle } = setup();
  const { target, path, common } = travelFixture();
  const route = path(71);
  route.geometryData.points = route.geometryData.points.map((p) => ({ ...p, x: p.x ? 29 : 0 }));
  const rule = {
    ...common,
    mode: "measured" as const,
    max: 100,
    device: { connectionId: "station", deviceId: "pump" },
    propertyId: "km",
  };
  target.motion = { travel: rule };
  handle.setNodes([target, route]);
  handle.setMode(EditorMode.DISPLAY);
  handle.setBindingValues({}, { device: { [motionFieldKey(rule)]: 29 } });
  const matrix = handle.stage
    .findOne(".path-travel")!
    .getAbsoluteTransform(handle.stage.findOne("#device")!.getParent()!);
  expect(matrix.point({ x: 50, y: 30 }).x).toBeCloseTo(24);
  expect(matrix.point({ x: 51, y: 30 }).y).toBeCloseTo(2);
});

it("keeps signed power and direction visible across capped energy effects", () => {
  const { handle } = setup();
  const { frame, pending } = manualFrames();
  handle.setMode(EditorMode.DISPLAY);
  for (const kind of ["glow", "particles", "pulse"] as const) {
    handle.setNodes([
      pipe("power", {
        points: [
          { x: 0, y: 0 },
          { x: 6400, y: 0 },
        ],
        flowSpeedMode: "signed",
        flowSpeed: 100,
        flowSpeedBinding: { connectionId: "station", deviceId: "pump", propertyId: "kw" },
        flowStyle: { kind, width: 4, spacing: 4, color: "#ffeedd" },
      }),
    ]);
    handle.setMotionViewer({ mode: "full" });
    handle.setBindingValues({ "pump:kw": 50 });
    const line = overlay(handle.stage, "power");
    expect(line.dash()).toEqual([50, 50]);
    const layer = line.getLayer()!;
    const arc = vi.spyOn(layer.getContext(), "arc");
    line.drawScene();
    expect(arc).toHaveBeenCalledTimes(64);
    arc.mockRestore();
    const label = handle.stage.findOne<Konva.Text>(".pipe-state")!;
    expect(label.isVisible()).toBe(true);
    expect(label.text()).toContain("50");
    frame(0);
    frame(100);
    expect(line.dashOffset()).toBeCloseTo(95);
    handle.setBindingValues({ "pump:kw": -50 });
    frame(200);
    expect(line.dashOffset()).toBeCloseTo(0);
    handle.setMotionViewer({ mode: "static" });
    expect(handle.stage.findOne<Konva.Text>(".pipe-state")!.text()).toContain("-50");
    expect(handle.stage.findOne<Konva.Arrow>(".pipe-runtime-arrow")!.visible()).toBe(true);
    expect(pending.size).toBe(0);
    handle.setBindingValues({});
    expect(handle.stage.findOne<Konva.Text>(".pipe-state")!.text()).not.toContain("50");
  }
});

it("steps through the selected process branch and cancels static and moving overlays", () => {
  const { handle } = setup();
  const { frame, pending } = manualFrames();
  const doc = processDocument(createHeadlessEditor().exportDocument());
  const before = JSON.stringify(doc);
  handle.setNodes(doc.nodes);
  handle.setTopologicalConnections(doc.topologicalConnections);
  handle.setMode(EditorMode.DISPLAY);
  const shown = () =>
    handle.stage
      .find(".process-trace")
      .filter((n) => n.isVisible())
      .map((n) => n.getParent()?.id());
  expect(handle.setProcessTrace!(["ab", "xy"], 500)).toBe(false);
  expect(shown()).toEqual([]);
  for (let i = 0; i < 5; i++) expect(handle.setProcessTrace!(["ab", "bd"], 500)).toBe(true);
  expect(shown()).toEqual(["ab-route"]);
  frame(0);
  frame(499);
  expect(shown()).toEqual(["ab-route"]);
  frame(500);
  expect(shown()).toEqual(["bd-route"]);
  frame(1000);
  expect(handle.stage.find(".process-trace")).toHaveLength(0);
  expect(pending.size).toBe(0);
  handle.setProcessTrace!(["ab", "bd"], 500);
  handle.setMotionViewer({ quality: "performance" });
  expect(shown()).toEqual(["ab-route", "bd-route"]);
  expect(pending.size).toBe(0);
  handle.setProcessTrace!(null);
  expect(shown()).toEqual([]);
  expect(JSON.stringify(doc)).toBe(before);
});

it("keeps each process step visible after a slow frame and clears on topology change", () => {
  const { handle } = setup();
  const { frame, pending } = manualFrames();
  const doc = processDocument(createHeadlessEditor().exportDocument());
  handle.setNodes(doc.nodes);
  handle.setTopologicalConnections(doc.topologicalConnections);
  const play = handle.setProcessTrace!;
  expect(play(["ab", "bc"], 100)).toBe(true);
  frame(0);
  frame(250);
  expect(
    handle.stage.findOne<Konva.Group>("#bc-route")!.findOne(".process-trace")?.isVisible(),
  ).toBe(true);
  handle.setTopologicalConnections([]);
  expect(handle.stage.find(".process-trace")).toHaveLength(0);
  expect(pending.size).toBe(0);
});

it("shares static highlights on a circuit and isolates trace lifetimes by stage", () => {
  const first = setup().handle;
  const second = setup().handle;
  const { pending } = manualFrames();
  const doc = processDocument(createHeadlessEditor().exportDocument());
  doc.topologicalConnections[1]!.target.nodeId = "a";
  for (const handle of [first, second]) {
    handle.setNodes(doc.nodes);
    handle.setTopologicalConnections(doc.topologicalConnections);
    handle.setMode(EditorMode.DISPLAY);
    handle.setProcessTrace!(["ab", "bc", "ab"]);
  }
  expect(pending.size).toBe(2);
  first.setMotionViewer({ mode: "static" });
  expect(first.stage.find(".process-trace")).toHaveLength(2);
  expect(pending.size).toBe(1);
  second.destroy();
  expect(pending.size).toBe(0);
  expect(first.stage.find(".process-trace")).toHaveLength(2);
  first.setMode(EditorMode.EDIT);
  expect(first.stage.find(".process-trace")).toHaveLength(0);
});

it("drives isolated Rive inputs on the stage clock and restores the node cover", () => {
  const { handle } = setup();
  const { frame } = manualFrames();
  const node = device();
  node.motion = {
    custom: { id: "pump", version: "2", params: { state: { propertyId: "mode" }, speed: 12 } },
  };
  handle.setNodes([node, { ...node, id: "other" }]);
  handle.setMode(EditorMode.DISPLAY);
  handle.setBindingValues({}, { device: { mode: 2 }, other: { mode: 0 } });
  const image = () => handle.stage.find<Konva.Image>(".custom-surface");
  expect(image()).toHaveLength(0);
  const create = vi.fn(() => ({
    canvas: document.createElement("canvas"),
    inputs: { Running: { value: false }, RPM: { value: 0 } },
    advanceAndDraw: vi.fn(),
    dispose: vi.fn(),
  }));
  const off = registerRiveEffect({
    id: "pump",
    version: "2",
    label: "Pump",
    targets: ["rect"],
    create,
    fields: [
      {
        key: "state",
        label: "State",
        min: 0,
        max: 2,
        initial: 0,
        bindable: true,
        input: "Running",
        equals: 2,
      },
      { key: "speed", label: "Speed", min: 0, max: 20, initial: 0, input: "RPM" },
    ],
  });
  try {
    frame(0);
    frame(500);
    const a = create.mock.results[0]!.value;
    const b = create.mock.results[1]!.value;
    expect(image().map((i) => i.image())).toEqual([a.canvas, b.canvas]);
    expect(a.inputs).toEqual({ Running: { value: true }, RPM: { value: 12 } });
    expect(b.inputs.Running.value).toBe(false);
    expect(a.advanceAndDraw).toHaveBeenLastCalledWith(0.5);
    handle.setMotionViewer({ paused: true });
    handle.setBindingValues({}, { device: { mode: null }, other: { mode: 0 } });
    expect(image()[0]?.image()).toBe(a.canvas);
    handle.setBindingValues({}, { device: { mode: 0 }, other: { mode: 0 } });
    expect(a.inputs.Running.value).toBe(true);
    handle.setMotionViewer({});
    expect(a.inputs.Running.value).toBe(false);
    handle.setMotionViewer({ mode: "static" });
    expect(image()).toHaveLength(0);
    expect(a.dispose).toHaveBeenCalledOnce();
    expect(b.dispose).toHaveBeenCalledOnce();
    handle.setMotionViewer({});
    handle.setNodes([{ ...node, name: "Replacement" }]);
    expect(create.mock.results[3]!.value.dispose).toHaveBeenCalledOnce();
    expect(create.mock.results[2]!.value.dispose).toHaveBeenCalledOnce();
    expect(create).toHaveBeenCalledTimes(5);
    handle.destroy();
    expect(create.mock.results[4]!.value.dispose).toHaveBeenCalledOnce();
  } finally {
    off();
  }
});

it("isolates Rive playback across stages with identical node IDs", () => {
  const first = setup().handle;
  const second = setup().handle;
  const node = device();
  node.motion = { custom: { id: "fan", version: "1", params: {} } };
  const off = registerRiveEffect({
    id: "fan",
    version: "1",
    label: "Fan",
    targets: ["rect"],
    fields: [],
    create: () => ({
      canvas: document.createElement("canvas"),
      inputs: {},
      advanceAndDraw: vi.fn(),
      dispose: vi.fn(),
    }),
  });
  try {
    for (const stage of [first, second]) {
      stage.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
      stage.setNodes([node]);
      stage.setMode(EditorMode.DISPLAY);
    }
    const surface = () => second.stage.findOne<Konva.Image>(".custom-surface")!.image();
    const canvas = surface();
    expect(first.stage.findOne<Konva.Image>(".custom-surface")!.image()).not.toBe(canvas);
    first.destroy();
    expect(surface()).toBe(canvas);
  } finally {
    off();
  }
});
it("keeps the Rive cover on resource failure and retries on exact registration", () => {
  const { handle } = setup();
  const node = device();
  node.motion = { custom: { id: "pump", version: "1", params: { rpm: 25 } } };
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  handle.setNodes([node]);
  handle.setMode(EditorMode.PREVIEW);
  const def = {
    id: "pump",
    version: "1",
    label: "Pump",
    targets: ["rect"],
    fields: [{ key: "rpm", input: "RPM", label: "Speed", min: 0, max: 50, initial: 0 }],
  };
  const dispose = vi.fn();
  const broken = registerRiveEffect({
    ...def,
    create: () => ({
      inputs: {},
      canvas: document.createElement("canvas"),
      advanceAndDraw: vi.fn(),
      dispose,
    }),
  });
  try {
    expect(dispose).toHaveBeenCalledOnce();
    expect(handle.stage.find(".custom-surface")).toHaveLength(0);
    expect(handle.stage.findOne<Konva.Text>(".custom-effect")?.text()).toContain("pump@1");
    const rpm = { value: 0 };
    const remove = registerRiveEffect({
      ...def,
      create: () => ({
        inputs: { RPM: rpm },
        canvas: document.createElement("canvas"),
        advanceAndDraw: vi.fn(),
        dispose,
      }),
    });
    try {
      broken();
      expect(rpm.value).toBe(25);
      expect(handle.stage.find(".custom-surface")).toHaveLength(1);
    } finally {
      remove();
    }
    expect(dispose).toHaveBeenCalledTimes(2);
    expect(handle.stage.find(".custom-surface")).toHaveLength(0);
  } finally {
    broken();
  }
});

const lottie = {
  id: "flow",
  version: "1",
  label: "Flow",
  targets: ["rect"],
  json: JSON.stringify({
    v: "5.10.0",
    ip: 10,
    op: 60,
    fr: 10,
    w: 80,
    h: 80,
    layers: [{ ty: 4, shapes: [{ ty: "el", s: { a: 0, k: [10, 10] } }] }],
  }),
  create: () => ({ canvas: document.createElement("canvas"), seek: vi.fn(), dispose: vi.fn() }),
};
it("rejects unsafe or unsupported Lottie before creating a player", () => {
  const create = vi.fn(lottie.create);
  for (const [change, reason] of [
    [{ v: undefined }, /version/],
    [{ assets: [{ p: "https://example.org/a.png" }] }, /assets/],
    [{ layers: [{ ty: 4, ks: { o: { x: "alert(1)" } } }] }, /layers.*x/],
    [{ layers: [{ ty: 5 }] }, /layers.*ty/],
    [{ layers: [{ ty: 4, shapes: [{ ty: "gr", it: [{ ty: 99 }] }] }] }, /shapes.*it.*ty/],
    [{ segments: [{ time: 1 }] }, /segments/],
  ] as const) {
    expect(() =>
      registerLottieEffect({
        ...lottie,
        create,
        json: JSON.stringify({ ...JSON.parse(lottie.json), ...change }),
      }),
    ).toThrow(reason);
  }
  expect(create).not.toHaveBeenCalled();
});

it("seeks Lottie progress and loops an independent segment on the stage clock", () => {
  const { handle } = setup();
  const { frame } = manualFrames();
  handle.setCanvasConfig({ ...createDefaultCanvasConfig(), motion: { purpose: "process" } });
  const bound = lottie.create(),
    loop = lottie.create();
  const off = registerLottieEffect({ ...lottie, playback: "progress", create: () => bound });
  const stop = registerLottieEffect({ ...lottie, id: "loop", create: () => loop });
  try {
    const node = device();
    node.motion = {
      custom: { id: "flow", version: "1", params: { progress: { propertyId: "level" } } },
    };
    handle.setNodes([
      node,
      {
        ...device(),
        id: "other",
        motion: { custom: { id: "loop", version: "1", params: { start: 3, end: 8 } } },
      },
    ]);
    handle.setMode(EditorMode.DISPLAY);
    handle.setBindingValues({}, { device: { level: 1 } });
    frame(0);
    expect(bound.seek).toHaveBeenLastCalledWith(49);
    expect(loop.seek).toHaveBeenLastCalledWith(3);
    for (let ms = 100; ms <= 500; ms += 100) frame(ms);
    expect(loop.seek).toHaveBeenLastCalledWith(8);
    handle.setMotionViewer({ paused: true });
    handle.setBindingValues({}, { device: { level: 0 } });
    frame(1000);
    expect(bound.seek).toHaveBeenLastCalledWith(49);
    expect(loop.seek).toHaveBeenLastCalledWith(8);
    handle.setMotionViewer({});
    expect(bound.seek).toHaveBeenLastCalledWith(0);
    frame(1100);
    frame(1200);
    expect(loop.seek).toHaveBeenLastCalledWith(3);
    frame(1300);
    frame(1400);
    expect(loop.seek).toHaveBeenLastCalledWith(5);
    handle.setMotionViewer({ objects: { device: { mode: "static" } } });
    expect(bound.dispose).toHaveBeenCalledOnce();
    expect(handle.stage.find(".custom-surface")).toHaveLength(1);
    handle.destroy();
    expect(loop.dispose).toHaveBeenCalledOnce();
    loop.seek.mockClear();
    frame(1500);
    expect(loop.seek).not.toHaveBeenCalled();
  } finally {
    off();
    stop();
  }
});

it("does not emit stray scene-enter or scene-exit events while seeking simulation or cancelling back to live", () => {
  const { handle } = setup();
  const { frame } = manualFrames();
  const node = {
    ...device(),
    motion: {
      events: [
        {
          id: "in",
          event: "scene-enter" as const,
          effect: "transition" as const,
          color: "#38bdf8",
          durationMs: 400,
          slideX: 20,
        },
        {
          id: "out",
          event: "scene-exit" as const,
          effect: "transition" as const,
          color: "#38bdf8",
          durationMs: 400,
          slideY: 16,
        },
      ],
    },
  };
  handle.setCanvasConfig({
    sizeMode: "fixed",
    fixedSize: { width: 400, height: 300 },
    backgroundColor: "#ffffff",
    grid: { enabled: false, size: 20, color: "#cccccc", opacity: 1, strokeWidth: 1 },
    motion: { purpose: "process" },
  });
  handle.setNodes([node]);
  const frames = [
    {
      at: 0,
      frame: {
        nodeBindingValues: { device: { t: 10 } },
        pipeBindingValues: {},
        feedbackIssues: {},
      },
    },
    {
      at: 1000,
      frame: {
        nodeBindingValues: { device: { t: 50 } },
        pipeBindingValues: {},
        feedbackIssues: {},
      },
    },
  ];
  const log: string[] = [];
  const off = handle.motionEvents.subscribe((ev) => log.push(`${ev.type}:${ev.ruleId ?? ""}`));
  try {
    // Preview mode WITHOUT skipping entrance first: seekSimulation immediately settles unfinished
    // entrance layers so nodes do not freeze invisible, and seeking/cancelling emits ZERO stray events.
    handle.setMode(EditorMode.PREVIEW);
    expect(handle.stage.find(".scene-transition").length).toBeGreaterThan(0);
    log.length = 0;

    handle.seekSimulation(frames, 500);
    expect(handle.stage.find(".scene-transition")).toHaveLength(0);
    handle.seekSimulation(frames, 1000);
    handle.seekSimulation(frames, 200);
    handle.seekSimulation(frames, 1000);
    handle.setMotionSimulation(null);
    frame(0);
    frame(500);
    expect(log).toEqual([]);

    // Edit mode: both seekSimulation and direct setMotionSimulation -> null emit ZERO scene events.
    handle.setMode(EditorMode.EDIT);
    log.length = 0;
    handle.seekSimulation(frames, 500);
    handle.seekSimulation(frames, 1000);
    handle.setMotionSimulation(null);
    handle.setMotionSimulation(frames[0]!.frame);
    handle.setMotionSimulation(null);
    expect(log).toEqual([]);
  } finally {
    off();
    handle.destroy();
  }
});
