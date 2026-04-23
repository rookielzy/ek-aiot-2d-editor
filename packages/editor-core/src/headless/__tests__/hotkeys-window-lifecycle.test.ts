import { describe, expect, it } from "vitest";

import type { NodeInstance } from "../../types/schema";
import { createWindowHotkeysController } from "../hotkeys";
import { setSelectedNodeIds } from "../selection";
import { createHeadlessState } from "../state";

function buildNode(id: string): NodeInstance {
  return {
    id,
    type: "rect",
    name: id,
    visual: {
      x: 0,
      y: 0,
      width: 120,
      height: 80,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#0ea5e9",
      stroke: "#000000",
      strokeWidth: 0,
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
  };
}

describe("headless hotkeys window lifecycle", () => {
  it("start 后可响应，stop 后立即停止响应", () => {
    const state = createHeadlessState({
      initialState: { nodes: [buildNode("n-1"), buildNode("n-2")] },
    });
    setSelectedNodeIds(state, ["n-1"]);

    const controller = createWindowHotkeysController({ state });
    controller.start();

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", cancelable: true }));
    expect(state.nodes.map((node) => node.id)).toEqual(["n-2"]);

    setSelectedNodeIds(state, ["n-2"]);
    controller.stop();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", cancelable: true }));
    expect(state.nodes.map((node) => node.id)).toEqual(["n-2"]);
  });

  it("重复 start/stop 不会重复监听，也不会抛异常", () => {
    const state = createHeadlessState({
      initialState: { nodes: [buildNode("n-1")] },
    });
    setSelectedNodeIds(state, ["n-1"]);

    const controller = createWindowHotkeysController({ state });
    controller.start();
    controller.start();

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", cancelable: true }));
    expect(state.nodes[0]?.visual.x).toBe(2);

    controller.stop();
    controller.stop();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", cancelable: true }));
    expect(state.nodes[0]?.visual.x).toBe(2);
  });

  it("enabled=false 时监听可存在但动作被短路", () => {
    const state = createHeadlessState({
      initialState: { nodes: [buildNode("n-1")] },
    });
    setSelectedNodeIds(state, ["n-1"]);

    let enabled = false;
    const controller = createWindowHotkeysController({
      state,
      enabled: () => enabled,
    });
    controller.start();

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", cancelable: true }));
    expect(state.nodes).toHaveLength(1);

    enabled = true;
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", cancelable: true }));
    expect(state.nodes).toHaveLength(0);
  });

  it("无 window 场景安全退化", () => {
    const state = createHeadlessState();
    const controller = createWindowHotkeysController({
      state,
      window: null,
    });

    expect(controller.isActive()).toBe(false);
    controller.start();
    expect(controller.isActive()).toBe(false);
    controller.stop();
    expect(controller.isActive()).toBe(false);
  });
});
