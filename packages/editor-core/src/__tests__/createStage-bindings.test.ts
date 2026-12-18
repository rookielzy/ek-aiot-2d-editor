import Konva from "konva";
import { onTestFinished, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createStage } from "../createStage";
import { EditorMode, EditorTool } from "../types/interaction";
import type { NodeInstance, PipeGeometryData } from "../types/schema";

beforeEach(() => {
  const pixels = new Uint8ClampedArray(400);
  pixels.fill(255);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    const context: Partial<CanvasRenderingContext2D> = {
      canvas: this,
      getImageData: () => ({ data: pixels, width: 10, height: 10, colorSpace: "srgb" }),
      measureText: () => ({ width: 40 }) as TextMetrics,
    };
    return new Proxy(context, {
      get: (target, property) => Reflect.get(target, property) ?? vi.fn(),
    }) as CanvasRenderingContext2D;
  });
});

function device(): NodeInstance {
  return {
    id: "device",
    type: "rect",
    name: "Device",
    visual: {
      x: 20,
      y: 20,
      width: 100,
      height: 60,
      rotation: 90,
      zIndex: 0,
      scaleX: 2,
      scaleY: 3,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#0f172a",
      strokeWidth: 2,
    },

    businessData: {
      dataBindings: [
        {
          id: "temp",
          propertyId: "t",
          propertyName: "温度",
          format: { unit: "°C", precision: 1 },
          relativeVisual: {
            x: 5,
            y: -20,
            fontSize: 14,
            fill: "#222",
            align: "left",
            fontFamily: "Arial",
            visible: true,
          },
        },
      ],
    },
  };
}

function setup(withCommit = true) {
  const container = document.createElement("div");
  document.body.append(container);
  const onSelectionChange = vi.fn(),
    onBindingSelectionChange = vi.fn(),
    onBindingPositionCommit = vi.fn(),
    onNodesVisualPatch = vi.fn();
  const handle = createStage(container, {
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

function manualFrames() {
  const pending = new Map<number, FrameRequestCallback>();
  let nextId = 0;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    const id = nextId++;
    pending.set(id, callback);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => pending.delete(id));
  return {
    pending,
    frame(time: number) {
      const callbacks = [...pending.values()];
      pending.clear();
      for (const callback of callbacks) callback(time);
    },
  };
}

function pipe(id: string, overrides: Partial<PipeGeometryData> = {}): NodeInstance {
  return {
    ...device(),
    id,
    type: "pipe_path",
    businessData: { dataBindings: [] },
    geometryData: {
      kind: "pipe_path",
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      cornerRadius: 0,
      dashed: false,
      arrowStart: false,
      arrowEnd: true,
      flowEnabled: true,
      ...overrides,
    },
  };
}

const measuredPipe = pipe("measured", {
  flowBinding: { connectionId: "station", deviceId: "pump", propertyId: "state" },
  flowActiveValues: [1],
  flowReverseValues: [2],
  flowSpeedMode: "value",
  flowSpeedBinding: { connectionId: "station", deviceId: "pump", propertyId: "speed" },
});

function overlay(stage: Konva.Stage, id: string) {
  return stage.findOne<Konva.Group>("#" + id)!.findOne<Konva.Line>("Line")!;
}

describe("Stage pipe playback", () => {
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
    vi.spyOn(canvas, "toBlob").mockImplementation((cb) => cb(new Blob()));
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
