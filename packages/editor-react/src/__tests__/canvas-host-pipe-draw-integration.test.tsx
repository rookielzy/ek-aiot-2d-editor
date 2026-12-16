import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  EditorMode,
  EditorSchemaVersion,
  EditorTool,
  createDefaultCanvasConfig,
  createEmptyDataSources,
  type EditorDocument,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import { CanvasHost } from "../CanvasHost";
import { createEditorController } from "../controller/editorController";
import { EditorControllerProvider } from "../controller/editorControllerContext";

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

function createCanvasContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const gradient = { addColorStop: vi.fn() };
  const pixels = new Uint8ClampedArray(4);
  const target: Record<PropertyKey, unknown> = {
    canvas,
    createLinearGradient: () => gradient,
    createPattern: () => null,
    createRadialGradient: () => gradient,
    getImageData: () => ({ data: pixels }),
    getLineDash: () => [],
    isPointInPath: () => false,
    isPointInStroke: () => false,
    measureText: () => ({ width: 40 }),
  };
  return new Proxy(target, {
    get(current, property) {
      if (property in current) return current[property];
      const method = vi.fn();
      current[property] = method;
      return method;
    },
    set(current, property, value) {
      current[property] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

function createEmptyDocument(): EditorDocument {
  return {
    schemaVersion: EditorSchemaVersion,
    topologicalConnections: [],
    canvas: createDefaultCanvasConfig(),
    nodes: [],
    dataSources: createEmptyDataSources(),
  };
}

function createConnectableNode(params: {
  id: string;
  x: number;
  role: "inlet" | "outlet";
  portX: 0 | 1;
}): NodeInstance {
  return {
    id: params.id,
    type: "rect",
    name: params.id,
    visual: {
      x: params.x,
      y: 100,
      width: 40,
      height: 40,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#111827",
      strokeWidth: 1,
    },
    connectionPorts: [
      {
        id: "port",
        name: `${params.id} port`,
        role: params.role,
        category: "process-piping",
        medium: "water",
        position: { x: params.portX, y: 0.5 },
        outward: { x: params.portX === 1 ? 1 : -1, y: 0 },
      },
    ],
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

function createTopologyDocument(): EditorDocument {
  return {
    ...createEmptyDocument(),
    nodes: [
      createConnectableNode({ id: "source", x: 50, role: "outlet", portX: 1 }),
      createConnectableNode({ id: "target", x: 300, role: "inlet", portX: 0 }),
    ],
  };
}

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    return createCanvasContext(this);
  });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(640);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(480);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: 640,
    bottom: 480,
    width: 640,
    height: 480,
    toJSON: () => ({}),
  });
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    callback(0);
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("CanvasHost pipe drawing integration", () => {
  it("commits a valid pipe when the stage requests SELECT after Enter", async () => {
    const controller = createEditorController({
      initialDocument: createEmptyDocument(),
      initialMode: EditorMode.EDIT,
    });
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <EditorControllerProvider controller={controller}>
          <CanvasHost />
        </EditorControllerProvider>,
      );
    });

    await act(async () => {
      controller.actions.setActiveTool(EditorTool.DRAW_PIPE);
    });

    const content = container.querySelector(".konvajs-content");
    expect(content).toBeInstanceOf(HTMLDivElement);

    await act(async () => {
      content?.dispatchEvent(
        new MouseEvent("mousedown", { bubbles: true, button: 0, clientX: 120, clientY: 140 }),
      );
      content?.dispatchEvent(
        new MouseEvent("mousedown", { bubbles: true, button: 0, clientX: 360, clientY: 260 }),
      );
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    });

    const snapshot = controller.getSnapshot();
    expect(snapshot.document.nodes).toHaveLength(1);
    expect(snapshot.document.nodes[0]?.type).toBe("pipe_path");
    expect(snapshot.session.activeTool).toBe(EditorTool.SELECT);

    await act(async () => {
      root.unmount();
    });
  });

  it("commits a topology fact and dedicated connection route from stable port hits", async () => {
    const controller = createEditorController({
      initialDocument: createTopologyDocument(),
      initialMode: EditorMode.EDIT,
    });
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <EditorControllerProvider controller={controller}>
          <CanvasHost />
        </EditorControllerProvider>,
      );
    });
    await act(async () => {
      controller.actions.setActiveTool(EditorTool.CONNECT_TOPOLOGY);
    });

    const content = container.querySelector(".konvajs-content");
    expect(content).toBeInstanceOf(HTMLDivElement);
    await act(async () => {
      content?.dispatchEvent(
        new MouseEvent("mousedown", { bubbles: true, button: 0, clientX: 90, clientY: 120 }),
      );
      content?.dispatchEvent(
        new MouseEvent("mousemove", { bubbles: true, button: 0, clientX: 300, clientY: 120 }),
      );
      content?.dispatchEvent(
        new MouseEvent("mousedown", { bubbles: true, button: 0, clientX: 300, clientY: 120 }),
      );
    });

    const snapshot = controller.getSnapshot();
    expect(snapshot.document.topologicalConnections).toHaveLength(1);
    expect(snapshot.document.topologicalConnections[0]).toMatchObject({
      source: { nodeId: "source", portId: "port" },
      target: { nodeId: "target", portId: "port" },
    });
    const route = snapshot.document.nodes.find((node) => node.type === "connection_route");
    expect(route?.geometryData).toMatchObject({ kind: "connection_route", mode: "orthogonal" });
    expect(snapshot.session.selectedNodeIds).toEqual([route?.id]);
    expect(snapshot.session.activeTool).toBe(EditorTool.SELECT);

    await act(async () => {
      root.unmount();
    });
  });
});
