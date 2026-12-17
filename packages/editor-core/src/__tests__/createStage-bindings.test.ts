import Konva from "konva";
import { onTestFinished, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createStage } from "../createStage";
import { EditorMode, EditorTool } from "../types/interaction";
import type { NodeInstance } from "../types/schema";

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
