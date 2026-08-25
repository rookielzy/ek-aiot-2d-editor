import { beforeEach, describe, expect, it, vi } from "vitest";

import { createStage } from "../createStage";
import { EditorMode, EditorTool } from "../types/interaction";
import type { NodeInstance } from "../types/schema";

beforeEach(() => {
  const pixels = new Uint8ClampedArray(400);
  pixels.fill(255);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    return new Proxy(
      {
        canvas: this,
        getImageData: vi.fn(() => ({ data: pixels })),
        measureText: vi.fn(() => ({ width: 40 })),
      },
      { get: (target, property) => Reflect.get(target, property) ?? vi.fn() },
    ) as unknown as CanvasRenderingContext2D;
  });
});

function createPortNode(): NodeInstance {
  return {
    id: "device",
    type: "rect",
    name: "Device",
    visual: {
      x: 20,
      y: 20,
      width: 100,
      height: 60,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#0f172a",
      strokeWidth: 2,
    },
    connectionPorts: [
      {
        id: "outlet",
        name: "Outlet",
        role: "outlet",
        category: "process-piping",
        position: { x: 1, y: 0.5 },
        outward: { x: 1, y: 0 },
      },
    ],
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

describe("real createStage port-edit lifecycle", () => {
  it("clears handles before exit callbacks and rejects reentry, readonly targets, and post-destroy calls", () => {
    const container = document.createElement("div");
    document.body.append(container);
    const intents: unknown[] = [];
    const stage = createStage(container, {
      mode: EditorMode.EDIT,
      onConnectionPortEditIntent: (intent) => {
        intents.push(intent);
        expect(stage.stage.findOne(".connection-port-direction-handle")).toBeUndefined();
        stage.setConnectionPortEditTarget({ nodeId: "device", selectedPortId: "outlet" });
      },
    });
    stage.setNodes([createPortNode()]);
    stage.setSelection(["device"]);
    stage.setConnectionPortEditTarget({ nodeId: "device", selectedPortId: "outlet" });
    expect(stage.stage.findOne(".connection-port-direction-handle")).not.toBeUndefined();

    stage.setSelection([]);

    expect(intents).toEqual([{ kind: "exit", nodeId: "device", reason: "selection-change" }]);
    expect(stage.stage.findOne(".connection-port-direction-handle")).toBeUndefined();

    stage.setMode(EditorMode.DISPLAY);
    stage.setTool(EditorTool.SELECT);
    stage.setConnectionPortEditTarget({ nodeId: "device", selectedPortId: "outlet" });
    expect(stage.stage.findOne(".connection-port-direction-handle")).toBeUndefined();

    stage.destroy();
    expect(container.children).toHaveLength(0);
    expect(() => stage.setNodes([createPortNode()])).not.toThrow();
  });

  it.each([
    {
      reason: "escape" as const,
      terminate: (stage: ReturnType<typeof createStage>) => {
        stage.stage.content.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true }));
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
      },
    },
    {
      reason: "tool-change" as const,
      terminate: (stage: ReturnType<typeof createStage>) => stage.setTool(EditorTool.DRAW_PIPE),
    },
    {
      reason: "mode-change" as const,
      terminate: (stage: ReturnType<typeof createStage>) => stage.setMode(EditorMode.DISPLAY),
    },
    {
      reason: "target-lost" as const,
      terminate: (stage: ReturnType<typeof createStage>) => stage.setNodes([]),
    },
  ])("clears real overlay state before $reason notification", ({ reason, terminate }) => {
    const container = document.createElement("div");
    document.body.append(container);
    const intents: unknown[] = [];
    const stage = createStage(container, {
      mode: EditorMode.EDIT,
      onConnectionPortEditIntent: (intent) => {
        expect(stage.stage.findOne(".connection-port-direction-handle")).toBeUndefined();
        intents.push(intent);
      },
    });
    stage.setNodes([createPortNode()]);
    stage.setSelection(["device"]);
    stage.setConnectionPortEditTarget({ nodeId: "device", selectedPortId: "outlet" });

    terminate(stage);

    expect(intents).toEqual([{ kind: "exit", nodeId: "device", reason }]);
    expect(stage.stage.findOne(".connection-port-direction-handle")).toBeUndefined();
    stage.destroy();
  });

  it("cancels the active gesture without ending the enclosing port-edit session", () => {
    const container = document.createElement("div");
    document.body.append(container);
    const onConnectionPortEditIntent = vi.fn();
    const stage = createStage(container, {
      mode: EditorMode.EDIT,
      onConnectionPortEditIntent,
    });
    stage.setNodes([createPortNode()]);
    stage.setSelection(["device"]);
    stage.setConnectionPortEditTarget({ nodeId: "device", selectedPortId: "outlet" });

    stage.cancelActivePreview();

    expect(onConnectionPortEditIntent).not.toHaveBeenCalled();
    expect(stage.stage.findOne(".connection-port-direction-handle")).not.toBeUndefined();
    stage.destroy();
  });
});
