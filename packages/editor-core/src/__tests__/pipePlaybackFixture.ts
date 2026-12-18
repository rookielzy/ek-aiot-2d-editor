import Konva from "konva";
import { vi, expect } from "vitest";
import type { NodeInstance, PipeGeometryData, EditorDocument } from "../types/schema";
import type { BindingValues } from "../types/runtime";

export function stubCanvas() {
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
}

export function device(): NodeInstance {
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

export function manualFrames() {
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

export function pipe(id: string, overrides: Partial<PipeGeometryData> = {}): NodeInstance {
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

export const measuredPipe = pipe("measured", {
  flowBinding: { connectionId: "station", deviceId: "pump", propertyId: "state" },
  flowActiveValues: [1],
  flowReverseValues: [2],
  flowSpeedMode: "value",
  flowSpeedBinding: { connectionId: "station", deviceId: "pump", propertyId: "speed" },
});

export function overlay(stage: Konva.Stage, id: string) {
  return stage.findOne<Konva.Group>("#" + id)!.findOne<Konva.Line>("Line")!;
}

export function playbackDocument(doc: EditorDocument): EditorDocument {
  return {
    ...doc,
    nodes: [device(), measuredPipe],
    topologicalConnections: [],
    dataSources: {
      bindings: { device: { nodeId: "device", connectionId: "station", deviceId: "pump" } },
      connections: {
        station: {
          id: "station",
          name: "Station",
          baseUrl: "https://station.test/api",
          auth: { kind: "none" },
          timeoutMs: 5000,
          headers: {},
          deviceEndpoints: {
            deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
            deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] },
          },
        },
      },
    },
  };
}

export async function verifyPipePlayback(
  container: HTMLElement,
  display: (motionPaused: boolean, bindingValues: BindingValues) => Promise<void>,
) {
  const { frame } = manualFrames();
  const findStage = () => Konva.stages.find((stage) => container.contains(stage.container()))!;
  const forward = { "pump:state": 1, "pump:speed": 40, "pump:t": 25 };
  const reverse = { "pump:state": 2, "pump:speed": 20, "pump:t": 35 };
  await display(false, forward);
  const stage = findStage();
  const offset = () => overlay(stage, "measured").dashOffset();
  frame(0);
  frame(100);
  expect(offset()).toBeCloseTo(20);
  await display(true, forward);
  await display(true, reverse);
  frame(250);
  expect(findStage()).toBe(stage);
  expect(offset()).toBeCloseTo(20);
  expect(stage.findOne<Konva.Group>("#device")!.findOne<Konva.Text>("Text")!.text()).toContain(
    "35.0",
  );
  await display(false, reverse);
  frame(10000);
  frame(10100);
  expect(findStage()).toBe(stage);
  expect(offset()).toBeCloseTo(22);
}
