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

describe("headless hotkeys single-instance assumption", () => {
  it("不做多实例仲裁：同一 window 上多个 controller 会各自响应", () => {
    const stateA = createHeadlessState({
      initialState: { nodes: [buildNode("a-1")] },
    });
    const stateB = createHeadlessState({
      initialState: { nodes: [buildNode("b-1")] },
    });
    setSelectedNodeIds(stateA, ["a-1"]);
    setSelectedNodeIds(stateB, ["b-1"]);

    const controllerA = createWindowHotkeysController({ state: stateA });
    const controllerB = createWindowHotkeysController({ state: stateB });

    controllerA.start();
    controllerB.start();

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", cancelable: true }));

    expect(stateA.nodes).toHaveLength(0);
    expect(stateB.nodes).toHaveLength(0);

    controllerA.stop();
    controllerB.stop();
  });
});
