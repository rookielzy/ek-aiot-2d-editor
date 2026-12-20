// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { PipeGeometryData } from "../../types/schema";
import { resolvePipeFlowState, resolvePipeFlowVelocity } from "../pipeFlow";

const pipe: PipeGeometryData = {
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
};
const binding = { connectionId: "station", deviceId: "pump", propertyId: "state" };

it("maps signed readings and holds direction only while inside the running deadband", () => {
  const signed: PipeGeometryData = {
    ...pipe,
    flowSpeedMode: "signed",
    flowSpeedBinding: binding,
    flowBinding: binding,
    signedFlow: { fullScale: 100, start: 2, stop: 1 },
  };
  let direction = 0;
  expect(
    [50, 1.5, 0.8, -1.5, -25, -200, 200].map((speed) => {
      const state = resolvePipeFlowState(signed, { speed }, direction);
      direction = state.direction;
      return state.velocity;
    }),
  ).toEqual([60, expect.closeTo(1.8), 0, 0, -30, -120, 120]);
});

it("interpolates between speed knots and caps the result", () => {
  const signed: PipeGeometryData = {
    ...pipe,
    flowSpeedMode: "signed",
    flowSpeedBinding: binding,
    signedFlow: { fullScale: 100, start: 0, stop: 0, segments: [{ at: 50, speed: 80 }] },
  };
  expect([-25, 75, 125].map((speed) => resolvePipeFlowVelocity(signed, { speed }))).toEqual([
    -40, 100, 120,
  ]);
});

it("keeps a running direction independent of interpolated zero velocity", () => {
  const signed: PipeGeometryData = {
    ...pipe,
    flowSpeedMode: "signed",
    flowSpeedBinding: binding,
    signedFlow: { fullScale: 100, start: 60, stop: 1, segments: [{ at: 50, speed: 0 }] },
  };
  const running = resolvePipeFlowState(signed, { speed: 70 });
  const knot = resolvePipeFlowState(signed, { speed: 50 }, running.direction);
  expect(knot).toEqual({ direction: 1, velocity: 0 });
  expect(resolvePipeFlowState(signed, { speed: 55 }, knot.direction).velocity).toBe(12);
});

describe("v5 pipe flow in canvas pixels per second", () => {
  it("defaults to forward, matches raw values strictly and prefers reverse on overlap", () => {
    expect(resolvePipeFlowVelocity(pipe, {})).toBe(120);
    const bound = {
      ...pipe,
      flowBinding: binding,
      flowActiveValues: [1, true],
      flowReverseValues: [1],
    };
    expect(resolvePipeFlowVelocity(bound, { flow: 1 })).toBe(-120);
    expect(resolvePipeFlowVelocity(bound, { flow: true })).toBe(120);
    expect(resolvePipeFlowVelocity(bound, { flow: "1" })).toBe(0);
    expect(resolvePipeFlowVelocity(bound, {})).toBe(0);
  });

  it("limits fixed and measured speed without interpreting a negative reading as reverse", () => {
    const measured: PipeGeometryData = {
      ...pipe,
      flowSpeedMode: "value",
      flowSpeedBinding: { ...binding, propertyId: "speed" },
    };
    expect(resolvePipeFlowVelocity({ ...pipe, flowSpeed: 3000 }, {})).toBe(2000);
    expect(resolvePipeFlowVelocity({ ...pipe, flowSpeed: 0 }, {})).toBe(0);
    expect(resolvePipeFlowVelocity({ ...pipe, flowEnabled: false }, {})).toBe(0);
    expect(resolvePipeFlowVelocity(measured, { speed: 200 })).toBe(120);
    expect(resolvePipeFlowVelocity(measured, { speed: 35 })).toBe(35);
    expect(resolvePipeFlowVelocity({ ...measured, flowSpeed: 3000 }, { speed: 4000 })).toBe(2000);
    expect(
      resolvePipeFlowVelocity({ ...measured, flowSpeedBinding: undefined }, { speed: 35 }),
    ).toBe(0);
    for (const speed of [undefined, null, -25, 0, NaN, Infinity, "35", true]) {
      expect(resolvePipeFlowVelocity(measured, { speed })).toBe(0);
    }
  });
});
