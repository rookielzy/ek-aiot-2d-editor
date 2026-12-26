import { describe, expect, it } from "vitest";
import type { DataConnection } from "../../data-sources/types";
import type { NodeGeometryData } from "../../types/schema";
import {
  CANVAS_PURPOSE_VALUES,
  canvasPurposeBadgeTone,
  hasConfiguredPipeFlow,
  isCanvasPurpose,
  isIllustrativeRotation,
  projectPipeDataSummary,
} from "../motionPolicySummary";

function readyConnection(id: string, name: string): DataConnection {
  return {
    id,
    name,
    baseUrl: `https://${id}.test`,
    auth: { kind: "none" },
    headers: {},
    timeoutMs: 5000,
    deviceEndpoints: {
      deviceList: { method: "GET", readOnly: true, path: "/devices", parameters: [] },
      deviceRealtime: { method: "GET", readOnly: true, path: "/realtime", parameters: [] },
    },
  };
}

function incompleteConnection(id: string, name: string): DataConnection {
  return {
    id,
    name,
    baseUrl: `https://${id}.test`,
    auth: { kind: "none" },
    headers: {},
    timeoutMs: 5000,
  };
}

function basePipe(overrides: Partial<Extract<NodeGeometryData, { kind: "pipe_path" }>> = {}) {
  return {
    kind: "pipe_path" as const,
    points: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ],
    cornerRadius: 0,
    dashed: false,
    arrowStart: false,
    arrowEnd: false,
    flowEnabled: false,
    ...overrides,
  };
}

describe("motionPolicySummary", () => {
  it("classifies canvas purpose values and badge tones", () => {
    expect(CANVAS_PURPOSE_VALUES).toEqual(["monitoring", "process", "training", "mixed"]);
    expect(isCanvasPurpose("monitoring")).toBe(true);
    expect(isCanvasPurpose("process")).toBe(true);
    expect(isCanvasPurpose("invalid")).toBe(false);
    expect(isCanvasPurpose(123)).toBe(false);

    expect(canvasPurposeBadgeTone("monitoring")).toBe("live");
    expect(canvasPurposeBadgeTone("process")).toBe("simulated");
    expect(canvasPurposeBadgeTone("training")).toBe("simulated");
    expect(canvasPurposeBadgeTone("mixed")).toBe("secondary");
  });

  it("distinguishes illustrative rotation rules and configured pipe flows", () => {
    expect(
      isIllustrativeRotation({
        enabled: true,
        direction: "clockwise",
        rpm: 30,
        pivotX: 50,
        pivotY: 50,
      }),
    ).toBe(true);
    expect(
      isIllustrativeRotation({
        enabled: true,
        direction: "clockwise",
        rpm: 30,
        pivotX: 50,
        pivotY: 50,
        feedback: { propertyId: "running", running: true },
      }),
    ).toBe(false);

    expect(hasConfiguredPipeFlow(undefined)).toBe(false);
    expect(hasConfiguredPipeFlow(basePipe({ flowEnabled: false }))).toBe(false);
    expect(hasConfiguredPipeFlow(basePipe({ flowEnabled: true }))).toBe(true);
    expect(
      hasConfiguredPipeFlow(
        basePipe({
          flowEnabled: false,
          flowBinding: { connectionId: "c1", deviceId: "d1", propertyId: "p1" },
        }),
      ),
    ).toBe(true);
  });

  it("ignores preserved flowSpeedBinding in fixed mode and hidden flowBinding in signed mode (ADR-0086/0087)", () => {
    const connOk = readyConnection("c-ok", "Plant A");
    const connBroken = incompleteConnection("c-bad", "Broken");

    // Fixed speed + preserved flowSpeedBinding (and no flowBinding) must stay illustrative, NOT live
    const preservedFixed = projectPipeDataSummary({
      geometry: basePipe({
        flowEnabled: true,
        flowSpeedMode: "fixed",
        flowSpeedBinding: { connectionId: "c-bad", deviceId: "meter", propertyId: "flow" },
      }),
      connections: [connOk, connBroken],
      runningStatusLabel: "运行状态",
    });
    expect(preservedFixed.overallStatus).toBe("illustrative");
    expect(preservedFixed.speed).toEqual({
      mode: "bound",
      targetText: "Broken / meter / flow",
      status: "missing_source",
      preservedInFixed: true,
    });

    // Signed mode + broken hidden flowBinding + valid speed binding must stay live, NOT issue
    const signedWithHiddenBrokenDir = projectPipeDataSummary({
      geometry: basePipe({
        flowEnabled: true,
        flowSpeedMode: "signed",
        flowBinding: { connectionId: "c-bad", deviceId: "pump", propertyId: "state" },
        flowSpeedBinding: { connectionId: "c-ok", deviceId: "meter", propertyId: "power" },
      }),
      connections: [connOk, connBroken],
      runningStatusLabel: "运行状态",
    });
    expect(signedWithHiddenBrokenDir.overallStatus).toBe("live");
    expect(signedWithHiddenBrokenDir.direction).toEqual({ mode: "signed" });
    expect(signedWithHiddenBrokenDir.speed).toEqual({
      mode: "bound",
      targetText: "Plant A / meter / power",
      status: "ok",
      preservedInFixed: false,
    });
  });

  it("reports issue, flow_off, pending, and default speed cleanly", () => {
    const connOk = readyConnection("c-ok", "Plant A");
    const connBroken = incompleteConnection("c-bad", "Broken");

    const flowOff = projectPipeDataSummary({
      geometry: basePipe({ flowEnabled: false }),
      connections: [connOk],
      runningStatusLabel: "运行状态",
    });
    expect(flowOff.overallStatus).toBe("flow_off");
    expect(flowOff.speed).toEqual({ mode: "fixed", speedPx: 120 });

    const pendingSpeed = projectPipeDataSummary({
      geometry: basePipe({ flowEnabled: true, flowSpeedMode: "value" }),
      connections: [connOk],
      runningStatusLabel: "运行状态",
    });
    expect(pendingSpeed.overallStatus).toBe("pending");
    expect(pendingSpeed.speed).toEqual({ mode: "pending" });

    const brokenActive = projectPipeDataSummary({
      geometry: basePipe({
        flowEnabled: true,
        flowSpeedMode: "value",
        flowSpeedBinding: { connectionId: "c-bad", deviceId: "m1", propertyId: "flow" },
      }),
      connections: [connBroken],
      runningStatusLabel: "运行状态",
    });
    expect(brokenActive.overallStatus).toBe("issue");
  });
});
