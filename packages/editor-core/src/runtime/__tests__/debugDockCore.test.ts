import { describe, expect, it } from "vitest";
import {
  EditorSchemaVersion,
  createDefaultCanvasConfig,
  type EditorDocument,
  type SequenceStep,
} from "../../index";
import { inspectMotion } from "../motionDiagnostics";
import { projectMotionDiagnosticsView, summarizeCanvasDiagnosticIssues } from "../motionInspector";
import {
  DEFAULT_BEZIER_POINTS,
  computeKeyframeCycleTime,
  createKeyframeDraft,
  deleteSequenceKeyframe,
  moveSequenceKeyframe,
  sampleEasingCurvePoints,
  upsertSequenceKeyframe,
  validateKeyframeDraft,
  withChannelKeyframes,
} from "../keyframeEditor";
import {
  advanceTimelinePosition,
  buildTimelineGroups,
  computeTimelineRulerTicks,
  filterVisibleTimelineStarts,
  layoutTimeline,
  retimeTimelineTrack,
  snapTimelineDelta,
} from "../timeline";

function createTimelineDoc(steps: Record<string, SequenceStep | undefined>): EditorDocument {
  const nodes: EditorDocument["nodes"] = Object.keys(steps).map((id, idx) => ({
    id,
    type: "rect",
    name: `Node ${id}`,
    visual: {
      x: 0,
      y: 0,
      width: 80,
      height: 40,
      rotation: 0,
      zIndex: idx + 1,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#fff",
      stroke: "#000",
      strokeWidth: 1,
    },
    businessData: {
      dataBindings: [
        {
          id: `${id}-b1`,
          propertyId: "speed",
          propertyName: "Speed",
          format: { unit: "", precision: 1 },
          relativeVisual: {
            x: 0,
            y: 0,
            fontSize: 12,
            fill: "#111",
            align: "left",
            fontFamily: "Arial",
            visible: true,
          },
        },
      ],
    },
    ...(steps[id] ? { sequence: steps[id] } : {}),
  }));
  const bindings: EditorDocument["dataSources"]["bindings"] = {};
  for (const id of Object.keys(steps)) {
    bindings[id] = { nodeId: id, connectionId: "conn-1", deviceId: `dev-${id}` };
  }
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: createDefaultCanvasConfig(),
    nodes,
    topologicalConnections: [],
    dataSources: {
      connections: {
        "conn-1": {
          id: "conn-1",
          name: "Station A",
          baseUrl: "http://localhost:3000",
          auth: { kind: "none" },
          headers: {},
          timeoutMs: 3000,
        },
      },
      bindings,
    },
  };
}

describe("pure timeline core helpers (Ticket 09)", () => {
  it("computes layout, group hierarchy, and dependency labels", () => {
    const stepA: SequenceStep = {
      groups: ["g-main"],
      duration: 1000,
      inputs: [
        {
          connectionId: "conn-1",
          deviceId: "dev-a",
          propertyId: "speed",
          kind: "number",
          value: 42,
        },
      ],
    };
    const stepB: SequenceStep = {
      groups: ["g-main", "g-sub"],
      after: "a",
      relation: "start",
      delay: 400,
      duration: 800,
      cycles: 2,
      inputs: [
        {
          connectionId: "conn-1",
          deviceId: "dev-b",
          propertyId: "speed",
          kind: "number",
          value: 10,
        },
      ],
    };
    const doc = createTimelineDoc({ a: stepA, b: stepB });

    const layout = layoutTimeline(doc);
    expect(layout).not.toBeNull();
    expect(layout!.duration).toBe(2000);
    expect(layout!.tracks).toHaveLength(2);
    expect(layout!.tracks[0]).toMatchObject({ id: "a", start: 0, end: 1000 });
    expect(layout!.tracks[1]).toMatchObject({ id: "b", start: 400, end: 2000 });

    const treeZh = buildTimelineGroups(doc, "zh-CN");
    expect(treeZh.groups).toEqual([
      { id: "g-main", label: "组 1" },
      { id: "g-sub", label: "组 2" },
    ]);
    expect(treeZh.items[0]?.pathLabel).toBe("组 1 › a");
    expect(treeZh.items[1]?.pathLabel).toBe("组 1 › 组 2 › b");
    expect(treeZh.items[1]?.dependencyLabel).toContain("开始后");
    expect(treeZh.items[1]?.dependencyLabel).toContain("a");

    const treeEn = buildTimelineGroups(doc, "en-US");
    expect(treeEn.groups[0]?.label).toBe("Group 1");
    expect(treeEn.items[0]?.dependencyLabel).toBe("From beginning");
  });

  it("returns null layout when sequence is open-ended or invalid", () => {
    const infiniteStep: SequenceStep = {
      duration: 1000,
      cycles: 0,
      inputs: [
        {
          connectionId: "conn-1",
          deviceId: "dev-a",
          propertyId: "speed",
          kind: "number",
          value: 10,
        },
      ],
    };
    expect(layoutTimeline(createTimelineDoc({ a: infiniteStep }))).toBeNull();
    expect(layoutTimeline(createTimelineDoc({ a: undefined }))).toBeNull();
  });

  it("retimes tracks for move, start, and end handles respecting keyframes, cycles, and 'same' relation", () => {
    const baseStep: SequenceStep = {
      duration: 1000,
      delay: 400,
      cycles: 2,
      inputs: [
        {
          connectionId: "conn-1",
          deviceId: "dev-a",
          propertyId: "speed",
          kind: "number",
          value: 10,
          keyframes: [{ at: 600, value: 80 }],
        },
      ],
    };

    const moved = retimeTimelineTrack({ step: baseStep }, "move", 300);
    expect(moved.delay).toBe(700);
    expect(moved.duration).toBe(1000);

    const movedFloor = retimeTimelineTrack({ step: baseStep }, "move", -900);
    expect(movedFloor.delay).toBeUndefined();

    // Trimming end cannot shrink below last keyframe (600)
    const trimmedEnd = retimeTimelineTrack({ step: baseStep }, "end", -1200);
    expect(trimmedEnd.duration).toBe(600);

    // Trimming start moves delay and adjusts duration symmetrically by cycles
    const trimmedStart = retimeTimelineTrack({ step: baseStep }, "start", 200);
    expect(trimmedStart.duration).toBe(900);
    expect(trimmedStart.delay).toBe(600);

    // Relation "same" blocks move and start trim, but allows end trim
    const sameStep: SequenceStep = { ...baseStep, after: "x", relation: "same", delay: undefined };
    expect(retimeTimelineTrack({ step: sameStep }, "move", 200)).toEqual(sameStep);
    expect(retimeTimelineTrack({ step: sameStep }, "start", 200)).toEqual(sameStep);
    expect(retimeTimelineTrack({ step: sameStep }, "end", -200).duration).toBe(900);
  });

  it("snaps pointer drag deltas to 100 ms grid and nearby markers/track edges", () => {
    expect(snapTimelineDelta(0, 1, 0.1, true, [])).toBe(0); // < 2px deadzone
    expect(snapTimelineDelta(0, 23, 0.1, true, [])).toBe(200); // 230ms -> 200ms
    expect(snapTimelineDelta(0, 23, 0.1, true, [240])).toBe(240); // closer to marker 240
    expect(snapTimelineDelta(0, 23, 0.1, false, [240])).toBe(230); // snap off
  });

  it("filters visible starts by mute and solo sets and computes ruler ticks & loop step", () => {
    const starts = new Map([
      ["a", 0],
      ["b", 500],
      ["c", 1000],
    ]);
    expect([...filterVisibleTimelineStarts(starts, new Set(["b"]), new Set()).keys()]).toEqual([
      "a",
      "c",
    ]);
    expect([...filterVisibleTimelineStarts(starts, new Set(), new Set(["b"])).keys()]).toEqual([
      "b",
    ]);
    expect([...filterVisibleTimelineStarts(starts, new Set(["b"]), new Set(["b"])).keys()]).toEqual(
      [],
    );

    const ruler = computeTimelineRulerTicks(1000, 0.1);
    expect(ruler.width).toBe(300);
    expect(ruler.ticks).toEqual([0, 1000, 2000]);

    expect(advanceTimelinePosition(200, 550, 1300, true, 200, 700)).toEqual({
      position: 250,
      reachedEnd: false,
    });
    expect(advanceTimelinePosition(1200, 200, 1300, false, 0, undefined)).toEqual({
      position: 1300,
      reachedEnd: true,
    });
  });
});

describe("pure keyframe editor helpers (Ticket 09)", () => {
  it("validates drafts, upserts/deletes/moves keyframes, and samples easing curve points", () => {
    const draft = createKeyframeDraft(600, 82, "linear");
    const valid = validateKeyframeDraft(draft, 900, "zh-CN");
    expect(valid).toEqual({ ok: true, key: { at: 600, value: 82, easing: "linear" } });

    const badBezier = validateKeyframeDraft(
      { ...draft, curve: "bezier", ...DEFAULT_BEZIER_POINTS, x1: 2 },
      900,
      "en-US",
    );
    expect(badBezier.ok).toBe(false);
    if (!badBezier.ok) expect(badBezier.error).toContain("0 ≤ x ≤ 1");

    const outOfRange = validateKeyframeDraft({ ...draft, at: 1200 }, 900, "en-US");
    expect(outOfRange.ok).toBe(false);

    const list1 = upsertSequenceKeyframe([], { at: 600, value: 82, easing: "linear" });
    const list2 = upsertSequenceKeyframe(list1, { at: 300, value: 50, easing: "easeIn" });
    expect(list2.map((k) => k.at)).toEqual([300, 600]);

    const moved = moveSequenceKeyframe(list2, 1, 200, 900);
    expect(moved.at).toBe(301); // strictly clamped > prev key at 300
    expect(moved.keys[1]?.at).toBe(301);

    const deleted = deleteSequenceKeyframe(list2, 300);
    expect(deleted.map((k) => k.at)).toEqual([600]);

    const points = sampleEasingCurvePoints("linear", 4);
    expect(points).toBe("0,100 25,75 50,50 75,25 100,0");
    expect(sampleEasingCurvePoints(undefined, 4)).toBe("");

    expect(computeKeyframeCycleTime(700, 400, 2200, 900)).toEqual({
      cycleStart: 1300,
      localMs: 300,
    });

    const step: SequenceStep = {
      duration: 900,
      inputs: [
        {
          connectionId: "conn-1",
          deviceId: "dev-a",
          propertyId: "speed",
          kind: "number",
          value: 42,
        },
      ],
    };
    const updated = withChannelKeyframes(step, 0, [{ at: 600, value: 82 }]);
    expect(updated.inputs[0]?.keyframes).toEqual([{ at: 600, value: 82 }]);
    const cleared = withChannelKeyframes(updated, 0, []);
    expect(cleared.inputs[0]?.keyframes).toBeUndefined();
  });
});

describe("structured motion diagnostics view & issue summary (Ticket 09)", () => {
  it("projects structured rotation + style diagnostic cards and summarizes canvas issues", () => {
    const doc = createTimelineDoc({ a: undefined });
    const node = doc.nodes[0]!;
    node.motion = {
      rotation: {
        enabled: true,
        direction: "clockwise",
        rpm: 12,
        pivotX: 50,
        pivotY: 50,
        feedback: { propertyId: "running", running: true },
        parameter: {
          source: "linear",
          propertyId: "speed",
          target: "rpm",
          followMs: 200,
          inputStart: 0,
          inputEnd: 100,
          outputStart: 0,
          outputEnd: 60,
        },
      },
      styles: [
        {
          id: "s-run",
          name: "Running",
          enabled: true,
          priority: 50,
          propertyId: "status",
          equals: "run",
          fill: "#16a34a",
        },
        {
          id: "s-fault",
          name: "Fault",
          enabled: true,
          priority: 100,
          propertyId: "status",
          equals: "fault",
          fill: "#dc2626",
        },
      ],
    };

    const report = inspectMotion(
      node,
      {
        target: {
          value: true,
          issue: undefined,
          numeric: undefined,
          numericIssue: "missingField",
          directionValue: undefined,
          part: true,
          delayed: false,
        },
        body: {
          moving: true,
          angle: false,
          degrees: 45,
          current: 12,
          elapsedMs: 1500,
          ended: undefined,
        },
      },
      {
        style: { fill: "#dc2626" },
        signals: [],
        stateImage: undefined,
        panelVisible: undefined,
        moving: false,
        names: ["Fault"],
        missing: ["s-run"],
        decisions: [
          { id: "s-fault", property: "fill", reason: "won", winner: "s-fault" },
          { id: "s-run", property: "fill", reason: "priority", winner: "s-fault" },
        ],
      },
      { status: "fault" },
      {},
      {
        bindings: doc.dataSources.bindings,
        canRead: () => true,
      },
      "simulation",
      false,
      "full",
      ["rotation"],
    );

    const view = projectMotionDiagnosticsView(report, "zh-CN");
    expect(view.nodeId).toBe("a");
    expect(view.source).toBe("simulation");
    expect(view.sourceBadgeVariant).toBe("simulated");
    expect(view.hasIssues).toBe(true);
    expect(view.issueCount).toBe(2); // 1 degraded rotation + 1 degraded style (s-run missing)
    expect(view.rotation?.status).toBe("degraded");
    expect(view.rotation?.statusVariant).toBe("error");
    expect(view.rotation?.inputs.map((i) => i.slot)).toEqual(["feedback", "parameter"]);
    expect(view.rotation?.inputs[1]?.qualityVariant).toBe("error");
    expect(view.rotation?.locateLinks.some((l) => l.name === "locateInput-parameter")).toBe(true);
    expect(view.styles).toHaveLength(2);
    expect(view.styles[0]?.status).toBe("degraded");
    expect(view.styles[0]?.decisions[0]).toMatchObject({
      property: "fill",
      isWinner: false,
      winner: "s-fault",
    });
    expect(view.styles[1]?.status).toBe("active");
    expect(view.styles[1]?.decisions[0]).toMatchObject({
      property: "fill",
      isWinner: true,
      finalValue: "#dc2626",
    });

    const summary = summarizeCanvasDiagnosticIssues(doc, (id) => (id === "a" ? report : undefined));
    expect(summary).toEqual({
      diagnosticNodeIds: ["a"],
      issueCount: 2,
      firstIssueNodeId: "a",
    });
  });
});
