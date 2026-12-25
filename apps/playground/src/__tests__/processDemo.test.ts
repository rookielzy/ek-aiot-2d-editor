import { createBuiltinMaterials, createEditorStore } from "@ek-aiot/2d-editor";
import {
  attachTimeline,
  checkMotionPublish,
  collectRequiredBindingSources,
  createScenarioPlayer,
  createSequenceGroupCommand,
  createSetTravelCommand,
  EditorMode,
  parseEditorDocumentJson,
  planProcessTrace,
  planSequence,
  sequenceFrames,
  validateEditorDocument,
  type CanvasPurpose,
  type EditorDocument,
  type MotionNotice,
} from "@ek-aiot/2d-editor-core";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createManualFrames } from "../../../shared/basicMotionWallTestUtils";
import { getDemoCase } from "../../../shared/demoCatalog";
import type { DemoShellProps } from "../../../shared/demoControls";
import {
  createCanvasContextStub,
  createDemoStage,
  createGetRequestDescriptor,
} from "../../../shared/demoStageTestUtils";
import {
  PROCESS_DEMO_CONDITION_SIGNAL,
  PROCESS_DEMO_SCENARIO_NAME,
  PROCESS_TRACE_BRANCHES,
  createProcessDemoDocument,
  createProcessDemoScenario,
  formatProcessDemoSummary,
  processDemoFrames,
} from "../../../shared/processDemo";
import { mountProcessDemoControls } from "../../../shared/processDemoControls";
import {
  applyProcessLiveValues,
  collectProcessSequenceReplaySamples,
  createCanonicalEditedProcessDemoJson,
  createProcessDemoStage,
  getProcessDemoCanonicalEdits,
  readProcessStageState,
} from "../../../shared/processDemoTestUtils";

describe("process orchestration demo (#78)", () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      return createCanvasContextStub(this);
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    history.replaceState(null, "", "/");
  });

  it("registers a valid v6 process orchestration document with nested parallel/sequential keyframes, explicit branches, path travel, scene entrance, and clean publish checks", () => {
    const processCase = getDemoCase("process");
    expect(processCase?.id).toBe("process");
    expect(processCase?.defaultFrame).toBe("runningA");

    const doc = createProcessDemoDocument();
    expect(validateEditorDocument(doc)).toMatchObject({ ok: true });
    expect(doc.schemaVersion).toBe(6);
    expect(doc.canvas.motion?.purpose).toBe("process");
    expect(doc.canvas.motion?.scenarios).toEqual([createProcessDemoScenario()]);
    expect(doc.canvas.motion?.scenarios?.[0]?.name).toBe(PROCESS_DEMO_SCENARIO_NAME);

    // Explicit branch topology: Branch A and Branch B are valid; crossing decoy fails at step 1.
    expect(planProcessTrace(doc, PROCESS_TRACE_BRANCHES.branchA.connectionIds)).toEqual({
      routes: ["route-main", "route-a1", "route-a2"],
    });
    expect(planProcessTrace(doc, PROCESS_TRACE_BRANCHES.branchB.connectionIds)).toEqual({
      routes: ["route-main", "route-b1", "route-b2"],
    });
    expect(planProcessTrace(doc, PROCESS_TRACE_BRANCHES.crossingBroken.connectionIds)).toEqual({
      brokenAt: 1,
    });

    // Finite default sequence: nested groups, sequential + parallel steps, keyframes + Bezier easing.
    const plan = planSequence(doc);
    if (plan.error) throw new Error(`Unexpected sequence error: ${plan.error}`);
    expect(plan.issues).toEqual([]);
    expect(Number.isFinite(plan.duration)).toBe(true);
    expect(plan.duration).toBe(2600);
    expect(plan.starts.get("pump")).toBe(0);
    expect(plan.starts.get("route-main")).toBe(200);
    expect(plan.starts.get("valve-a")).toBe(600);
    expect(plan.starts.get("carrier-measured")).toBe(600);
    expect(plan.starts.get("route-a1")).toBe(1600);
    expect(plan.starts.get("tank-a")).toBe(1600);

    // Verify nested groups on timeline tracks.
    expect(doc.nodes.find((n) => n.id === "pump")?.sequence?.groups).toEqual([
      "process-startup",
      "supply-stage",
    ]);
    expect(doc.nodes.find((n) => n.id === "valve-a")?.sequence?.groups).toEqual([
      "process-startup",
      "branch-a-stage",
    ]);

    // Verify keyframe + custom cubic Bezier easing interpolation at mid-step (1100 ms = 500 ms into valve-a).
    const frames = sequenceFrames(doc, plan.starts);
    const valvePacket = frames.find((f) => f.at === 600);
    expect(valvePacket?.sample).toBeTypeOf("function");
    const midFrame = valvePacket!.sample!(1100);
    const midOpening = midFrame.nodeBindingValues["valve-a"]?.opening;
    expect(typeof midOpening).toBe("number");
    // Custom Bezier { x1: 0.25, y1: 0.1, x2: 0.25, y2: 1 } eases faster than linear 50% (40).
    expect(midOpening as number).toBeGreaterThan(55);
    expect(midOpening as number).toBeLessThan(75);

    // Verify I08 measured & demo path travel + B11/B12 scene events exist on the document.
    expect(doc.nodes.find((n) => n.id === "carrier-measured")?.motion?.travel?.mode).toBe(
      "measured",
    );
    expect(doc.nodes.find((n) => n.id === "carrier-demo")?.motion?.travel?.mode).toBe("demo");
    expect(doc.nodes.find((n) => n.id === "pump")?.motion?.events?.map((ev) => ev.effect)).toEqual([
      "transition",
      "sweep",
      "transition",
    ]);

    // Condition-wait & timeout variants validate cleanly and carry the waiting signal.
    const waitContinueDoc = createProcessDemoDocument("condition-continue");
    expect(validateEditorDocument(waitContinueDoc).ok).toBe(true);
    const waitContinueStep = waitContinueDoc.nodes.find((n) => n.id === "valve-a")?.sequence;
    expect(waitContinueStep?.relation).toBe("condition");
    expect(waitContinueStep?.signal).toBe("pressureReady");
    expect(waitContinueStep?.timeoutMs).toBe(800);
    expect(waitContinueStep?.onTimeout).toBe("continue");

    const waitStopDoc = createProcessDemoDocument("condition-timeout-stop");
    expect(validateEditorDocument(waitStopDoc).ok).toBe(true);
    const waitStopStep = waitStopDoc.nodes.find((n) => n.id === "valve-a")?.sequence;
    expect(waitStopStep?.relation).toBe("condition");
    expect(waitStopStep?.signal).toBe("pressureReady");
    expect(waitStopStep?.timeoutMs).toBe(800);
    expect(waitStopStep?.onTimeout).toBe("stop");

    // Clean required binding sources, publish checks, JSON round-trip, and summary formatting.
    const sources = collectRequiredBindingSources(doc);
    expect(sources.map((s) => `${s.deviceId}:${s.propertyId}`).sort()).toEqual([
      "branch-a:flow",
      "branch-b:flow",
      "carrier:distance",
      "pump:flow",
      "pump:rpm",
      "pump:run",
      "tank-a:level",
      "tank-b:level",
      "valve-a:opening",
      "valve-b:opening",
    ]);

    const materials = createBuiltinMaterials();
    const report = checkMotionPublish(doc, { materials });
    expect(report.canPublish).toBe(true);
    expect(report.issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(report.issues.filter((i) => i.code === "flash")).toEqual([]);

    const parsed = parseEditorDocumentJson(JSON.stringify(doc));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.value).toEqual(doc);

    expect(formatProcessDemoSummary(processDemoFrames.runningA.values, "zh-CN")).toContain(
      "支路 A",
    );
    expect(formatProcessDemoSummary(processDemoFrames.runningA.values, "en-US")).toContain(
      "Branch A",
    );
  });

  it("mounts bilingual process orchestration controls with branch trace, crossing rejection, sequence jump/cancel, source badges, and mock-only device requests", async () => {
    for (const [query, expectedTitle, expectedBroken] of [
      ["?demo=process", "工艺编排演示", "第 2 步断路"],
      ["?demo=process&lang=en", "Process Orchestration", "broken at step 2"],
    ] as const) {
      history.replaceState(null, "", `/${query}`);
      const root = document.createElement("div");
      document.body.append(root);
      let currentDoc = createProcessDemoDocument();
      const { handle, container } = createDemoStage(
        createBuiltinMaterials(),
        currentDoc,
        query.includes("lang=en") ? "en-US" : "zh-CN",
      );
      const rendered: DemoShellProps[] = [];
      const dispose = mountProcessDemoControls(
        root,
        currentDoc,
        (props) => {
          rendered.push(props);
          handle.setMode(props.mode);
          handle.setMotionViewer(props.motionViewer);
        },
        {
          getStage: () => handle,
          getDocument: () => currentDoc,
          onResetDocument: (next) => {
            currentDoc = next;
            handle.setCanvasConfig(next.canvas);
            handle.setNodes(next.nodes);
            handle.setTopologicalConnections(next.topologicalConnections);
          },
        },
      );

      try {
        expect(document.querySelector(".process-demo-controls")?.textContent).toContain(
          expectedTitle,
        );
        expect(rendered[rendered.length - 1]?.mode).toBe(EditorMode.PREVIEW);

        const sourceBadge = document.querySelector<HTMLElement>('[data-role="source-badge"]')!;
        const statusOutput = document.querySelector<HTMLElement>('[data-role="process-status"]')!;
        const branchSelect = document.querySelector<HTMLSelectElement>(
          'select[data-control="branch"]',
        )!;
        const traceBtn = document.querySelector<HTMLButtonElement>(
          'button[data-action="play-trace"]',
        )!;
        const stopTraceBtn = document.querySelector<HTMLButtonElement>(
          'button[data-action="stop-trace"]',
        )!;
        const jumpEndBtn = document.querySelector<HTMLButtonElement>(
          'button[data-action="jump-end"]',
        )!;
        const cancelLiveBtn = document.querySelector<HTMLButtonElement>(
          'button[data-action="cancel-live"]',
        )!;

        // Explicit Branch A trace highlights Branch A routes only; crossing check is rejected cleanly.
        branchSelect.value = "branchA";
        traceBtn.click();
        expect(handle.stage.find(".process-trace")).toHaveLength(3);
        stopTraceBtn.click();
        expect(handle.stage.find(".process-trace")).toHaveLength(0);

        branchSelect.value = "crossingBroken";
        traceBtn.click();
        expect(handle.stage.find(".process-trace")).toHaveLength(0);
        expect(statusOutput.textContent).toContain(expectedBroken);

        // Jump to end switches source badge to simulation, cancel returns cleanly to live.
        jumpEndBtn.click();
        expect(sourceBadge.dataset.source).toBe("simulation");
        cancelLiveBtn.click();
        expect(sourceBadge.dataset.source).toBe("live");

        // Mock-only device executor lists bound devices and returns [] for realtime endpoints.
        const executor = rendered[rendered.length - 1]!.dataRequestExecutor;
        const devResp = await executor(
          createGetRequestDescriptor("http://127.0.0.1:4310/api/devices"),
        );
        const devices = JSON.parse(devResp.body) as Array<{ deviceId: string }>;
        expect(devices.map((d) => d.deviceId).sort()).toEqual([
          "pump",
          "tank-a",
          "tank-b",
          "valve-a",
          "valve-b",
        ]);
        const liveResp = await executor(
          createGetRequestDescriptor("http://127.0.0.1:4310/api/devices/pump/realtime"),
        );
        expect(liveResp.body).toBe("[]");
      } finally {
        dispose();
        handle.destroy();
        container.remove();
        root.remove();
      }
      expect(document.querySelector(".process-demo-controls")).toBeNull();
    }
  });

  it("executes condition wait release, timeout-continue, timeout-stop, pause freeze, and rejects cycles and infinite-loop waits (Q30, Q10)", () => {
    const { pending, frame } = createManualFrames(vi.stubGlobal.bind(vi));
    const materials = createBuiltinMaterials();

    // 1) Reject dependency cycles and waiting on infinite loops.
    const cycleDoc = createProcessDemoDocument();
    cycleDoc.nodes.find((n) => n.id === "pump")!.sequence = {
      ...structuredClone(cycleDoc.nodes.find((n) => n.id === "pump")!.sequence!),
      after: "valve-a",
      relation: "start",
    };
    expect(planSequence(cycleDoc).error).toBe("cycle");

    const infiniteWaitDoc = createProcessDemoDocument();
    infiniteWaitDoc.nodes.find((n) => n.id === "pump")!.sequence!.cycles = 0;
    infiniteWaitDoc.nodes.find((n) => n.id === "valve-a")!.sequence = {
      ...structuredClone(infiniteWaitDoc.nodes.find((n) => n.id === "valve-a")!.sequence!),
      after: "pump",
      relation: "finish",
      threshold: undefined,
    };
    expect(planSequence(infiniteWaitDoc).error).toBe("unreachable");

    // 2) Condition wait released at 400 ms before 800 ms timeout; pause freezes wait & ignores signals.
    const continueDoc = createProcessDemoDocument("condition-continue");
    const { handle, container } = createProcessDemoStage(materials, continueDoc, "zh-CN");
    try {
      handle.setMode(EditorMode.PREVIEW);
      handle.setMotionViewer({ mode: "full", previewSource: "live" });
      handle.setMotionSources?.({ canRead: () => true });
      applyProcessLiveValues(handle, continueDoc, processDemoFrames.idle.values);
      handle.motionEvents.skipEntrance();

      const outcomes: string[] = [];
      const player = createScenarioPlayer(
        () => handle,
        (state) => outcomes.push(state.outcome),
      );
      let time = 0;
      player.playSequence(continueDoc);
      frame(time);

      // Advance 300 ms, then pause and emit condition while paused (must be ignored).
      time += 300;
      frame(time);
      expect(readProcessStageState(handle).valveAHandleAngle).toBe(0);
      player.pauseSequence();
      player.setSequenceCondition(PROCESS_DEMO_CONDITION_SIGNAL, true);
      expect(outcomes[outcomes.length - 1]).toBe("paused");

      // Resume and advance 100 ms (total 400 ms): valve-a still waiting because paused signal was ignored.
      player.resumeSequence();
      frame(time);
      time += 100;
      frame(time);
      expect(readProcessStageState(handle).valveAHandleAngle).toBe(0);

      // Now release condition at 400 ms: valve-a reaches 72° at 1400 ms and sequence finishes at 2400 ms.
      player.setSequenceCondition(PROCESS_DEMO_CONDITION_SIGNAL, true);
      time += 1000;
      frame(time);
      expect(readProcessStageState(handle).valveAHandleAngle).toBeCloseTo(72);
      expect(readProcessStageState(handle).valveASource).toBe("simulation");

      time += 1000;
      frame(time);
      expect(outcomes[outcomes.length - 1]).toBe("completed");
      // Restored live idle telemetry (valve-a back to 0°, live source) and no lingering sequence clock.
      expect(readProcessStageState(handle).valveAHandleAngle).toBe(0);
      expect(readProcessStageState(handle).valveASource).toBe("live");

      // 3) Timeout -> continue (no condition signal -> continues automatically at 800 ms, finishes at 2800 ms).
      outcomes.length = 0;
      player.playSequence(continueDoc);
      time += 100;
      frame(time);
      time += 800;
      frame(time);
      expect(outcomes[outcomes.length - 1]).toBe("playing");
      time += 1000;
      frame(time);
      expect(readProcessStageState(handle).valveAHandleAngle).toBeCloseTo(72);
      time += 1000;
      frame(time);
      expect(outcomes[outcomes.length - 1]).toBe("completed");

      // 4) Timeout -> stop (no condition signal -> stops at 800 ms, valve-a never opens, restores live).
      const stopDoc = createProcessDemoDocument("condition-timeout-stop");
      handle.setNodes(stopDoc.nodes);
      handle.setTopologicalConnections(stopDoc.topologicalConnections);
      applyProcessLiveValues(handle, stopDoc, processDemoFrames.idle.values);
      outcomes.length = 0;
      player.playSequence(stopDoc);
      time += 100;
      frame(time);
      time += 800;
      frame(time);
      expect(outcomes[outcomes.length - 1]).toBe("timedOut");
      expect(readProcessStageState(handle).valveAHandleAngle).toBe(0);
      expect(readProcessStageState(handle).valveASource).toBe("live");

      // Sending signals after timeout/stop is a no-op and creates no stray frames.
      player.setSequenceCondition(PROCESS_DEMO_CONDITION_SIGNAL, true);
      expect(outcomes[outcomes.length - 1]).toBe("timedOut");
      player.close();
      handle.setMotionViewer({ mode: "static", previewSource: "live" });
      expect(pending.size).toBe(0);
    } finally {
      handle.destroy();
      container.remove();
    }
  });

  it("traces only the explicitly selected branch (I12), rejects crossing links, and supports static/reduced simultaneous highlight (Q7, Q10)", () => {
    const { pending, frame } = createManualFrames(vi.stubGlobal.bind(vi));
    const doc = createProcessDemoDocument();
    const { handle, container } = createProcessDemoStage(createBuiltinMaterials(), doc, "zh-CN");
    try {
      handle.setMode(EditorMode.PREVIEW);
      handle.setMotionViewer({ mode: "full", previewSource: "live" });
      handle.motionEvents.skipEntrance();
      const connectionsBefore = JSON.stringify(doc.topologicalConnections);

      // Crossing decoy fails cleanly and leaves zero overlays.
      expect(
        handle.setProcessTrace!(PROCESS_TRACE_BRANCHES.crossingBroken.connectionIds, 500),
      ).toBe(false);
      expect(readProcessStageState(handle).processTraceCount).toBe(0);

      // Branch A highlights route-main -> route-a1 -> route-a2 only; Branch B untouched.
      let endCount = 0;
      expect(
        handle.setProcessTrace!(PROCESS_TRACE_BRANCHES.branchA.connectionIds, 500, () => {
          endCount += 1;
        }),
      ).toBe(true);
      let time = 0;
      expect(readProcessStageState(handle).visibleTraceRouteIds).toEqual(["route-main"]);
      expect(readProcessStageState(handle).processTraceCount).toBe(3);

      frame(time);
      time += 500;
      frame(time);
      expect(readProcessStageState(handle).visibleTraceRouteIds).toEqual(["route-a1"]);

      time += 500;
      frame(time);
      expect(readProcessStageState(handle).visibleTraceRouteIds).toEqual(["route-a2"]);

      time += 500;
      frame(time);
      expect(readProcessStageState(handle).processTraceCount).toBe(0);
      expect(endCount).toBe(1);

      // Branch B highlights route-main -> route-b1 -> route-b2 only; Branch A untouched.
      expect(handle.setProcessTrace!(PROCESS_TRACE_BRANCHES.branchB.connectionIds, 500)).toBe(true);
      expect(readProcessStageState(handle).visibleTraceRouteIds).toEqual(["route-main"]);
      time += 100;
      frame(time);
      time += 500;
      frame(time);
      expect(readProcessStageState(handle).visibleTraceRouteIds).toEqual(["route-b1"]);
      handle.setProcessTrace!(null);
      expect(readProcessStageState(handle).processTraceCount).toBe(0);

      // Performance / static mode shows all selected routes statically at once and clears on stop.
      handle.setMotionViewer({ mode: "full", quality: "performance", previewSource: "live" });
      expect(handle.setProcessTrace!(PROCESS_TRACE_BRANCHES.branchA.connectionIds, 500)).toBe(true);
      const perfState = readProcessStageState(handle);
      expect(perfState.visibleTraceRouteIds).toEqual(["route-main", "route-a1", "route-a2"]);
      expect(perfState.traceDashEnabled.every((v) => !v)).toBe(true);
      handle.setProcessTrace!(null);
      expect(readProcessStageState(handle).processTraceCount).toBe(0);
      expect(JSON.stringify(doc.topologicalConnections)).toBe(connectionsBefore);
      handle.setMotionViewer({ mode: "static", previewSource: "live" });
      expect(pending.size).toBe(0);
    } finally {
      handle.destroy();
      container.remove();
    }
  });

  it("supports timeline keyframe dragging, reproducible seeking, nested ungroup/undo, jump-to-end, cancel, and live switch with zero stray events (Q51, Q10, Q30)", () => {
    setActivePinia(createPinia());
    const store = createEditorStore("process-timeline-vue")();
    store.resetDocument(createProcessDemoDocument(), "process", "replace");

    const { pending, frame } = createManualFrames(vi.stubGlobal.bind(vi));
    const { handle, container } = createProcessDemoStage(
      createBuiltinMaterials(),
      store.exportDocument(),
      "zh-CN",
    );
    const timelineHost = document.createElement("div");
    document.body.append(timelineHost);

    const motionNotifications: MotionNotice[] = [];
    const unsubEvents = handle.motionEvents.subscribe((ev) => motionNotifications.push(ev));

    try {
      handle.setMode(EditorMode.PREVIEW);
      handle.setMotionViewer({ mode: "full", previewSource: "live" });
      handle.setMotionSources?.({ canRead: () => true });
      const liveValues = { ...processDemoFrames.runningB.values };
      applyProcessLiveValues(handle, store.exportDocument(), liveValues);
      // Clear initial entrance events before measuring timeline actions.
      handle.motionEvents.skipEntrance();
      motionNotifications.length = 0;

      const timeline = attachTimeline(
        timelineHost,
        "zh-CN",
        () => handle,
        (id, step) => {
          store.setSequenceStep(id, step);
          const next = store.exportDocument();
          handle.setNodes(next.nodes);
          timeline.render(next);
        },
        (command) => {
          store.executeMotionCommand(command);
          const next = store.exportDocument();
          handle.setNodes(next.nodes);
          timeline.render(next);
        },
      );
      timeline.render(store.exportDocument());

      // Baseline at t = 1100 ms (500 ms into valve-a's 1000 ms Bezier keyframe): strictly < 72°.
      const seekBar = timelineHost.querySelector<HTMLInputElement>('input[name="timelineSeek"]')!;
      const seekTo = (ms: number) => {
        seekBar.value = String(ms);
        seekBar.dispatchEvent(new Event("input"));
      };
      seekTo(1100);
      const beforeDragAngle = readProcessStageState(handle).valveAHandleAngle!;
      expect(beforeDragAngle).toBeGreaterThan(50);
      expect(beforeDragAngle).toBeLessThan(70);

      // Open keyframe editor for valve-a and drag keyframe diamond from 1000 ms -> 500 ms via pointer drag.
      timelineHost.querySelector<HTMLButtonElement>('button[name="keys-valve-a"]')!.click();
      const keyMarker = timelineHost.querySelector<HTMLButtonElement>('button[name="key-1000"]')!;
      expect(keyMarker).not.toBeNull();
      // Default timeline scale is 0.1 px/ms, so -50 px moves keyframe by -500 ms (1000 -> 500 ms).
      keyMarker.dispatchEvent(new MouseEvent("pointerdown", { button: 0, clientX: 200 }));
      keyMarker.dispatchEvent(new MouseEvent("pointermove", { button: 0, clientX: 150 }));
      keyMarker.dispatchEvent(new MouseEvent("pointerup", { button: 0, clientX: 150 }));

      expect(
        store.exportDocument().nodes.find((n) => n.id === "valve-a")?.sequence?.inputs[0]
          ?.keyframes?.[0]?.at,
      ).toBe(500);

      // Re-seeking to t = 1100 ms after dragging away reproduces the exact same 72° angle every time.
      const seekBarAfter = timelineHost.querySelector<HTMLInputElement>(
        'input[name="timelineSeek"]',
      )!;
      const seekAfter = (ms: number) => {
        seekBarAfter.value = String(ms);
        seekBarAfter.dispatchEvent(new Event("input"));
      };
      seekAfter(1100);
      expect(readProcessStageState(handle).valveAHandleAngle).toBeCloseTo(72);
      seekAfter(200);
      expect(readProcessStageState(handle).valveAHandleAngle).toBe(0);
      seekAfter(1100);
      expect(readProcessStageState(handle).valveAHandleAngle).toBeCloseTo(72);

      // Undo restores exact pre-drag Bezier interpolation at t = 1100 ms; redo restores 72°.
      store.undo();
      timeline.render(store.exportDocument());
      const seekUndo = timelineHost.querySelector<HTMLInputElement>('input[name="timelineSeek"]')!;
      seekUndo.value = "1100";
      seekUndo.dispatchEvent(new Event("input"));
      expect(readProcessStageState(handle).valveAHandleAngle).toBeCloseTo(beforeDragAngle);

      store.redo();
      timeline.render(store.exportDocument());
      const seekRedo = timelineHost.querySelector<HTMLInputElement>('input[name="timelineSeek"]')!;
      seekRedo.value = "1100";
      seekRedo.dispatchEvent(new Event("input"));
      expect(readProcessStageState(handle).valveAHandleAngle).toBeCloseTo(72);

      // Nested group ungroup + undo preserves keyframe timing and group structure.
      store.executeMotionCommand(createSequenceGroupCommand({ ungroup: "branch-a-stage" }));
      expect(
        store.exportDocument().nodes.find((n) => n.id === "valve-a")?.sequence?.groups,
      ).toEqual(["process-startup"]);
      store.undo();
      expect(
        store.exportDocument().nodes.find((n) => n.id === "valve-a")?.sequence?.groups,
      ).toEqual(["process-startup", "branch-a-stage"]);
      timeline.render(store.exportDocument());

      // Jump to end (2600 ms): reaches final state with ZERO stray motion events!
      timelineHost.querySelector<HTMLButtonElement>('button[name="timelineEnd"]')!.click();
      const endState = readProcessStageState(handle);
      expect(endState.valveAHandleAngle).toBeCloseTo(72);
      expect(endState.valveASource).toBe("simulation");
      expect(endState.carrierMeasuredStatus).toBe("模拟");
      expect(endState.carrierMeasuredPos?.x).toBeCloseTo(540);
      expect(endState.carrierMeasuredPos?.y).toBeCloseTo(130);
      expect(motionNotifications).toEqual([]);

      // Cancel / destroy timeline (stays in PREVIEW live telemetry): zero stray events!
      timeline.destroy();
      frame(50);
      const previewLiveState = readProcessStageState(handle);
      expect(previewLiveState.valveASource).toBe("live");
      expect(previewLiveState.valveAHandleAngle).toBe(0);
      expect(previewLiveState.valveBHandleAngle).toBeCloseTo(67.5); // 75% * 0.9
      expect(liveValues).toEqual(processDemoFrames.runningB.values);
      expect(motionNotifications).toEqual([]);

      // Switch to production DISPLAY mode: live Branch B readings persist and no simulation remains.
      handle.setMode(EditorMode.DISPLAY);
      handle.motionEvents.skipEntrance();
      applyProcessLiveValues(handle, store.exportDocument(), liveValues);
      motionNotifications.length = 0;
      frame(100);
      const displayLiveState = readProcessStageState(handle);
      expect(displayLiveState.valveASource).toBe("live");
      expect(displayLiveState.valveAHandleAngle).toBe(0);
      expect(displayLiveState.valveBHandleAngle).toBeCloseTo(67.5);
      expect(motionNotifications).toEqual([]);
      handle.setMotionViewer({ mode: "static", previewSource: "live" });
      expect(pending.size).toBe(0);
    } finally {
      unsubEvents();
      handle.destroy();
      timelineHost.remove();
      container.remove();
    }
  });

  it("verifies I08 measured & demo travel, B11/B12 entrance/exit, all 4 canvas purposes without disconnect fallback, and dual-stage isolation (Q7, Q65, Q70)", () => {
    const { frame } = createManualFrames(vi.stubGlobal.bind(vi));
    const materials = createBuiltinMaterials();

    // Verify all 4 CanvasPurpose values: only "process" and "mixed" allow illustration (carrier-demo + sweep/entrance).
    const expectations: Array<[CanvasPurpose, boolean]> = [
      ["monitoring", false],
      ["training", false],
      ["process", true],
      ["mixed", true],
    ];
    for (const [purpose, allowsDemo] of expectations) {
      const doc = createProcessDemoDocument("timeline", purpose);
      const { handle, container } = createProcessDemoStage(materials, doc, "zh-CN");
      try {
        handle.setMode(EditorMode.DISPLAY);
        handle.setMotionSources?.({ canRead: () => true });
        // Disconnect live inputs (all null): production monitoring/training must NEVER fall back to illustration or simulation.
        applyProcessLiveValues(handle, doc, processDemoFrames.disconnected.values);
        const state = readProcessStageState(handle);
        expect(state.carrierDemoHasLayer).toBe(allowsDemo);
        expect(state.sceneSweepCount).toBe(allowsDemo ? 1 : 0);
        // 3 SVG devices (pump, manifold, valve-a) x 2 wrapped shapes (primary + image) = 6 layers.
        expect(state.sceneTransitionCount).toBe(allowsDemo ? 6 : 0);
        expect(state.carrierMeasuredStatus).toBe("未知 · 空值");
        expect(state.pumpSource).toBe("live");
        if (allowsDemo) {
          expect(state.carrierDemoStatus).toBe("示意");
          const startX = state.carrierDemoPos!.x;
          frame(0);
          frame(500);
          expect(readProcessStageState(handle).carrierDemoPos!.x).toBeGreaterThan(startX);
          handle.motionEvents.skipEntrance();
          expect(readProcessStageState(handle).sceneSweepCount).toBe(0);
          expect(readProcessStageState(handle).sceneTransitionCount).toBe(0);
        }
      } finally {
        handle.destroy();
        container.remove();
      }
    }

    // Dual Stage instance isolation (Q65) + B12 leaveScene completion + I08 measured live reading.
    const doc = createProcessDemoDocument();
    const stageA = createProcessDemoStage(materials, doc, "zh-CN");
    const stageB = createProcessDemoStage(materials, doc, "en-US");
    try {
      stageA.handle.setMode(EditorMode.PREVIEW);
      stageB.handle.setMode(EditorMode.PREVIEW);
      stageA.handle.setMotionViewer({ mode: "full", previewSource: "live" });
      stageB.handle.setMotionViewer({ mode: "full", previewSource: "live" });
      stageA.handle.setMotionSources?.({ canRead: () => true });
      stageB.handle.setMotionSources?.({ canRead: () => true });

      applyProcessLiveValues(stageA.handle, doc, processDemoFrames.runningA.values);
      applyProcessLiveValues(stageB.handle, doc, processDemoFrames.idle.values);
      stageA.handle.motionEvents.skipEntrance();
      stageB.handle.motionEvents.skipEntrance();

      expect(readProcessStageState(stageA.handle).carrierMeasuredStatus).toBe("实测 · 65");
      expect(readProcessStageState(stageB.handle).carrierMeasuredStatus).toBe("Measured · 0");

      // Seeking simulation & tracing Branch A on stageB must NOT affect stageA!
      const plan = planSequence(doc);
      if (plan.error) throw new Error(`Unexpected sequence error: ${plan.error}`);
      stageB.handle.seekSimulation(sequenceFrames(doc, plan.starts), 2600);
      stageB.handle.setProcessTrace!(PROCESS_TRACE_BRANCHES.branchA.connectionIds, 500);

      expect(readProcessStageState(stageB.handle).valveASource).toBe("simulation");
      expect(readProcessStageState(stageB.handle).processTraceCount).toBe(3);
      expect(readProcessStageState(stageA.handle).valveASource).toBe("live");
      expect(readProcessStageState(stageA.handle).processTraceCount).toBe(0);
      expect(readProcessStageState(stageA.handle).carrierMeasuredStatus).toBe("实测 · 65");

      // Verify B12 leaveScene fires complete on pump-exit.
      const exitEvents: MotionNotice[] = [];
      stageA.handle.motionEvents.subscribe((ev) => exitEvents.push(ev));
      stageA.handle.motionEvents.leaveScene();
      frame(0);
      frame(400);
      expect(exitEvents.some((ev) => ev.type === "complete" && ev.ruleId === "pump-exit")).toBe(
        true,
      );
    } finally {
      stageA.handle.destroy();
      stageB.handle.destroy();
      stageA.container.remove();
      stageB.container.remove();
    }
  });

  it("edits timeline keyframes and path travel in Vue store with undo/redo, canonical JSON export, and cross-reopen deterministic replay (Q51, Q65, Q72)", () => {
    setActivePinia(createPinia());
    const store = createEditorStore("process-authoring-vue")();
    const initial = createProcessDemoDocument();
    store.resetDocument(initial, "process", "replace");

    const edits = getProcessDemoCanonicalEdits(initial);
    store.setSequenceStep("valve-a", edits.valveAStep);
    store.executeMotionCommand(createSetTravelCommand("carrier-measured", edits.carrierTravel));

    const exportedJson = JSON.stringify(store.exportDocument());
    expect(exportedJson).toBe(createCanonicalEditedProcessDemoJson());

    // Undo twice restores original document; redo twice restores edited document.
    store.undo();
    store.undo();
    expect(store.exportDocument()).toEqual(initial);
    store.redo();
    store.redo();
    expect(JSON.stringify(store.exportDocument())).toBe(exportedJson);

    // Re-import exported JSON and replay deterministically at identical timestamps.
    const parsed = parseEditorDocumentJson(exportedJson);
    if (!parsed.ok) throw new Error(parsed.error);
    const reopenedDoc: EditorDocument = parsed.value;
    store.resetDocument(reopenedDoc, "process-reopen", "replace");

    const { handle, container } = createProcessDemoStage(
      createBuiltinMaterials(),
      store.exportDocument(),
      "zh-CN",
    );
    try {
      handle.setMode(EditorMode.PREVIEW);
      handle.setMotionViewer({ mode: "full", previewSource: "live" });
      handle.setMotionSources?.({ canRead: () => true });
      applyProcessLiveValues(handle, reopenedDoc, processDemoFrames.runningB.values);
      handle.motionEvents.skipEntrance();

      const times = [0, 600, 1100, 1600, 2600] as const;
      const forward = collectProcessSequenceReplaySamples(handle, reopenedDoc, times);
      const reversed = collectProcessSequenceReplaySamples(
        handle,
        reopenedDoc,
        [...times].reverse(),
      ).reverse();
      expect(forward).toEqual(reversed);

      // Edited keyframe hits 80% (72°) at 1100 ms; edited I08 travel ends at 80% with offset 8.
      expect(forward[2]?.valveAHandleAngle).toBeCloseTo(72);
      expect(forward[2]?.valveASource).toBe("simulation");
      expect(forward[4]?.carrierMeasuredStatus).toBe("模拟");
      // route-a1 length = 60 + 90 + 60 = 210 px; 80% = 168 px => 18 px into final horizontal segment (x=480+18=498, y=130+8=138).
      expect(forward[4]?.carrierMeasuredPos?.x).toBeCloseTo(498);
      expect(forward[4]?.carrierMeasuredPos?.y).toBeCloseTo(138);
      expect(forward[4]?.valveBHandleAngle).toBe(0);

      // Built-in scenario replay also works deterministically.
      const player = createScenarioPlayer(
        () => handle,
        () => undefined,
      );
      player.load(
        { nodes: reopenedDoc.nodes, dataSources: reopenedDoc.dataSources },
        reopenedDoc.canvas.motion?.scenarios?.[0],
      );
      player.seek(1000);
      expect(readProcessStageState(handle).valveAHandleAngle).toBeCloseTo(72);
      expect(readProcessStageState(handle).valveASource).toBe("simulation");
      player.close();

      // Returning to live leaves Branch B field feedback untouched.
      expect(readProcessStageState(handle).valveASource).toBe("live");
      expect(readProcessStageState(handle).valveBHandleAngle).toBeCloseTo(67.5);
    } finally {
      handle.destroy();
      container.remove();
    }
  });
});
