import { describe, expect, it } from "vitest";

import type { NodeInstance, PipeGeometryData } from "../../types/schema";
import { createHeadlessState, patchPipeGeometryStyle } from "../index";

function buildPipeNode(params: { id: string; geometry?: Partial<PipeGeometryData> }): NodeInstance {
  return {
    id: params.id,
    type: "pipe_path",
    name: "Pipe",
    visual: {
      x: 0,
      y: 0,
      width: 100,
      height: 40,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#000000",
      stroke: "#0f172a",
      strokeWidth: 4,
    },
    geometryData: {
      kind: "pipe_path",
      points: [
        { x: 0, y: 0 },
        { x: 80, y: 0 },
      ],
      cornerRadius: 0,
      dashed: false,
      arrowStart: false,
      arrowEnd: false,
      ...params.geometry,
    },
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

describe("headless pipe style actions", () => {
  it("field-level normalization + checkpoint history", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [
          buildPipeNode({
            id: "pipe-1",
            geometry: {
              flowEnabled: false,
              flowSpeedMode: "value",
              flowSpeed: 100,
              flowSpeedBindingKey: "speed",
            },
          }),
        ],
      },
    });

    patchPipeGeometryStyle(state, {
      id: "pipe-1",
      patch: {
        cornerRadius: 2,
        dashed: true,
        arrowStart: true,
        flowBindingKey: "   ",
        flowActiveValues: ["", "  ON  ", Number.NaN, 1],
        flowSpeedMode: "fixed",
        flowSpeed: 2500,
      },
    });

    const geometry = state.nodes[0]!.geometryData!;
    expect(geometry.cornerRadius).toBe(1);
    expect(geometry.dashed).toBe(true);
    expect(geometry.arrowStart).toBe(true);
    expect(geometry.flowBindingKey).toBeUndefined();
    expect(geometry.flowActiveValues).toEqual(["ON", 1]);
    expect(geometry.flowSpeedMode).toBeUndefined();
    expect(geometry.flowSpeed).toBe(2000);
    expect(state.history.past.length).toBe(1);
  });

  it("no-op patch does not checkpoint history", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [buildPipeNode({ id: "pipe-1", geometry: { dashed: true } })],
      },
    });

    patchPipeGeometryStyle(state, { id: "pipe-1", patch: { dashed: true } });
    expect(state.history.past.length).toBe(0);
  });

  it("invalid id / non-pipe node are no-op", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [
          {
            id: "rect-1",
            type: "rect",
            name: "Rect",
            visual: {
              x: 0,
              y: 0,
              width: 100,
              height: 40,
              rotation: 0,
              zIndex: 0,
              scaleX: 1,
              scaleY: 1,
              opacity: 1,
              visible: true,
              fill: "#0f172a",
              stroke: "#000000",
              strokeWidth: 0,
            },
            businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
          },
        ],
      },
    });

    patchPipeGeometryStyle(state, { id: "missing", patch: { dashed: true } });
    patchPipeGeometryStyle(state, { id: "rect-1", patch: { dashed: true } });
    expect(state.history.past.length).toBe(0);
  });

  it("empty optional values are removed while absent fields stay unchanged", () => {
    const state = createHeadlessState({
      initialState: {
        nodes: [
          buildPipeNode({
            id: "pipe-1",
            geometry: {
              dashed: true,
              flowBindingKey: "status",
              flowActiveValues: ["ON"],
              flowSpeedMode: "value",
              flowSpeed: 100,
              flowSpeedBindingKey: "speed",
            },
          }),
        ],
      },
    });

    patchPipeGeometryStyle(state, {
      id: "pipe-1",
      patch: {
        flowBindingKey: " ",
        flowActiveValues: [],
        flowSpeedMode: undefined,
        flowSpeed: Number.NaN,
        flowSpeedBindingKey: " ",
      },
    });

    const geometry = state.nodes[0]!.geometryData!;
    expect(geometry.dashed).toBe(true);
    for (const key of [
      "flowBindingKey",
      "flowActiveValues",
      "flowSpeedMode",
      "flowSpeed",
      "flowSpeedBindingKey",
    ]) {
      expect(geometry).not.toHaveProperty(key);
    }
    expect(state.history.past).toHaveLength(1);
  });
});
