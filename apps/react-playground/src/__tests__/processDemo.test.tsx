import {
  attachTimeline,
  checkMotionPublish,
  createScenarioPlayer,
  createSequenceGroupCommand,
  createSetTravelCommand,
  EditorMode,
  parseEditorDocumentJson,
  planSequence,
  sequenceFrames,
  type CanvasPurpose,
  type MotionNotice,
} from "@ek-aiot/2d-editor-core";
import { createBuiltinMaterials, createEditorController } from "@ek-aiot/2d-editor-react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createManualFrames } from "../../../shared/basicMotionWallTestUtils";
import { getDemoCase } from "../../../shared/demoCatalog";
import type { DemoShellProps } from "../../../shared/demoControls";
import { createCanvasContextStub, createDemoStage } from "../../../shared/demoStageTestUtils";
import {
  PROCESS_DEMO_CONDITION_SIGNAL,
  PROCESS_TRACE_BRANCHES,
  createProcessDemoDocument,
  processDemoFrames,
} from "../../../shared/processDemo";
import { mountProcessDemoControls } from "../../../shared/processDemoControls";
import {
  applyProcessLiveValues,
  collectProcessSequenceReplaySamples,
  createCanonicalEditedProcessDemoJson,
  getProcessDemoCanonicalEdits,
  readProcessStageState,
} from "../../../shared/processDemoTestUtils";

describe("react playground process orchestration demo parity (#78)", () => {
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

  it("edits timeline keyframes and path travel in React controller to match Vue canonical JSON, reopens, and replays sequence + scenario identically without altering live feedback (Q51, Q65, Q72)", () => {
    const initialDocument = createProcessDemoDocument();
    const materials = createBuiltinMaterials();
    expect(checkMotionPublish(initialDocument, { materials }).canPublish).toBe(true);

    const controller = createEditorController({ initialDocument });
    const edits = getProcessDemoCanonicalEdits(initialDocument);

    expect(controller.actions.setSequenceStep("valve-a", edits.valveAStep).status).toBe("changed");
    expect(
      controller.actions.execute(createSetTravelCommand("carrier-measured", edits.carrierTravel))
        .status,
    ).toBe("changed");

    const editedJson = JSON.stringify(controller.exportDocument());
    expect(editedJson).toBe(createCanonicalEditedProcessDemoJson());

    // Undo / redo integrity.
    controller.actions.undo();
    controller.actions.undo();
    expect(controller.exportDocument()).toEqual(initialDocument);
    controller.actions.redo();
    controller.actions.redo();
    expect(JSON.stringify(controller.exportDocument())).toBe(editedJson);

    // Cross-shell reopen from exported JSON and deterministic replay.
    const parsed = parseEditorDocumentJson(editedJson);
    if (!parsed.ok) throw new Error(parsed.error);
    const reopened = createEditorController({ initialDocument: parsed.value });
    expect(reopened.exportDocument()).toEqual(controller.exportDocument());

    const { handle, container } = createDemoStage(materials, reopened.exportDocument(), "en-US");
    try {
      handle.setMode(EditorMode.PREVIEW);
      handle.setMotionViewer({ mode: "full", previewSource: "live" });
      handle.setMotionSources?.({ canRead: () => true });
      const liveValues = { ...processDemoFrames.runningB.values };
      applyProcessLiveValues(handle, reopened.exportDocument(), liveValues);
      handle.motionEvents.skipEntrance();

      const times = [0, 600, 1100, 1600, 2600] as const;
      const forward = collectProcessSequenceReplaySamples(handle, reopened.exportDocument(), times);
      const reversed = collectProcessSequenceReplaySamples(
        handle,
        reopened.exportDocument(),
        [...times].reverse(),
      ).reverse();
      expect(forward).toEqual(reversed);

      expect(forward[2]?.valveAHandleAngle).toBeCloseTo(72);
      expect(forward[2]?.valveASource).toBe("simulation");
      expect(forward[4]?.routeA2PipeState).toBe("Forward");
      expect(forward[4]?.carrierMeasuredStatus).toBe("Simulated");
      expect(forward[4]?.carrierMeasuredPos?.x).toBeCloseTo(498);
      expect(forward[4]?.carrierMeasuredPos?.y).toBeCloseTo(138);
      expect(forward[4]?.valveBHandleAngle).toBe(0);

      // Built-in scenario replay (`工艺编排工况`) parity.
      const reopenedDoc = reopened.exportDocument();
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

      // Cancel simulation and verify live field feedback was never rewritten.
      const liveState = readProcessStageState(handle);
      expect(liveState.valveASource).toBe("live");
      expect(liveState.valveAHandleAngle).toBe(0);
      expect(liveState.valveBHandleAngle).toBeCloseTo(67.5);
      expect(liveValues).toEqual(processDemoFrames.runningB.values);
    } finally {
      handle.destroy();
      container.remove();
    }
  });

  it("supports timeline keyframe drag + undo/redo, ungroup/undo, jump-to-end without pre-skipping entrance, DISPLAY switch, Branch A/B/performance trace, and condition wait pause/continue/timeout-stop in React shell (Q10, Q30, Q51)", () => {
    const { pending, frame } = createManualFrames(vi.stubGlobal.bind(vi));
    const initialDocument = createProcessDemoDocument();
    const controller = createEditorController({ initialDocument });
    const materials = createBuiltinMaterials();
    const { handle, container } = createDemoStage(materials, controller.exportDocument(), "en-US");
    const timelineHost = document.createElement("div");
    document.body.append(timelineHost);
    const events: MotionNotice[] = [];
    const unsub = handle.motionEvents.subscribe((ev) => events.push(ev));

    try {
      handle.setMode(EditorMode.PREVIEW);
      handle.setMotionViewer({ mode: "full", previewSource: "live" });
      applyProcessLiveValues(
        handle,
        controller.exportDocument(),
        processDemoFrames.runningB.values,
      );
      // Do not call skipEntrance(): verify timeline settles active entrance silently with 0 stray events.
      expect(readProcessStageState(handle).sceneTransitionCount).toBe(6);
      events.length = 0;

      const timeline = attachTimeline(
        timelineHost,
        "en-US",
        () => handle,
        (id, step) => {
          controller.actions.setSequenceStep(id, step);
          const next = controller.exportDocument();
          handle.setNodes(next.nodes);
          timeline.render(next);
        },
        (command) => {
          controller.actions.execute(command);
          const next = controller.exportDocument();
          handle.setNodes(next.nodes);
          timeline.render(next);
        },
      );
      timeline.render(controller.exportDocument());
      expect(readProcessStageState(handle).sceneTransitionCount).toBe(0);

      const seekTo = (ms: number) => {
        const bar = timelineHost.querySelector<HTMLInputElement>('input[name="timelineSeek"]')!;
        bar.value = String(ms);
        bar.dispatchEvent(new Event("input"));
      };
      seekTo(1100);
      const beforeDragAngle = readProcessStageState(handle).valveAHandleAngle!;

      // Drag keyframe on #valve-a from 1000 ms -> 500 ms, verify reproducible seek + undo/redo.
      timelineHost.querySelector<HTMLButtonElement>('button[name="keys-valve-a"]')!.click();
      const key = timelineHost.querySelector<HTMLButtonElement>('button[name="key-1000"]')!;
      key.dispatchEvent(new MouseEvent("pointerdown", { button: 0, clientX: 200 }));
      key.dispatchEvent(new MouseEvent("pointermove", { button: 0, clientX: 150 }));
      key.dispatchEvent(new MouseEvent("pointerup", { button: 0, clientX: 150 }));

      seekTo(1100);
      expect(readProcessStageState(handle).valveAHandleAngle).toBeCloseTo(72);
      controller.actions.undo();
      timeline.render(controller.exportDocument());
      seekTo(1100);
      expect(readProcessStageState(handle).valveAHandleAngle).toBeCloseTo(beforeDragAngle);
      controller.actions.redo();
      timeline.render(controller.exportDocument());
      seekTo(1100);
      expect(readProcessStageState(handle).valveAHandleAngle).toBeCloseTo(72);

      // Nested group ungroup + undo preserves group structure.
      controller.actions.execute(createSequenceGroupCommand({ ungroup: "branch-a-stage" }));
      expect(
        controller.exportDocument().nodes.find((n) => n.id === "valve-a")?.sequence?.groups,
      ).toEqual(["process-startup"]);
      controller.actions.undo();
      expect(
        controller.exportDocument().nodes.find((n) => n.id === "valve-a")?.sequence?.groups,
      ).toEqual(["process-startup", "branch-a-stage"]);
      timeline.render(controller.exportDocument());

      // Jump to end & destroy timeline: zero stray motion events, live Branch B restored.
      timelineHost.querySelector<HTMLButtonElement>('button[name="timelineEnd"]')!.click();
      expect(readProcessStageState(handle).valveASource).toBe("simulation");
      expect(readProcessStageState(handle).routeA2PipeState).toBe("Forward");
      timeline.destroy();
      expect(readProcessStageState(handle).valveASource).toBe("live");
      expect(readProcessStageState(handle).valveBHandleAngle).toBeCloseTo(67.5);
      expect(events).toEqual([]);

      // Switch to DISPLAY mode preserves live readings cleanly.
      handle.setMode(EditorMode.DISPLAY);
      handle.motionEvents.skipEntrance();
      applyProcessLiveValues(
        handle,
        controller.exportDocument(),
        processDemoFrames.runningB.values,
      );
      expect(readProcessStageState(handle).valveBHandleAngle).toBeCloseTo(67.5);

      // Explicit Branch A, Branch B, crossing rejection, and performance static trace.
      handle.setMode(EditorMode.PREVIEW);
      handle.setMotionViewer({ mode: "full", previewSource: "live" });
      handle.motionEvents.skipEntrance();
      expect(
        handle.setProcessTrace!(PROCESS_TRACE_BRANCHES.crossingBroken.connectionIds, 500),
      ).toBe(false);
      expect(handle.setProcessTrace!(PROCESS_TRACE_BRANCHES.branchA.connectionIds, 500)).toBe(true);
      expect(readProcessStageState(handle).visibleTraceRouteIds).toEqual(["route-main"]);
      let time = 0;
      frame(time);
      time += 500;
      frame(time);
      expect(readProcessStageState(handle).visibleTraceRouteIds).toEqual(["route-a1"]);
      handle.setProcessTrace!(null);

      handle.setMotionViewer({ mode: "full", quality: "performance", previewSource: "live" });
      expect(handle.setProcessTrace!(PROCESS_TRACE_BRANCHES.branchB.connectionIds, 500)).toBe(true);
      expect(readProcessStageState(handle).visibleTraceRouteIds).toEqual([
        "route-main",
        "route-b1",
        "route-b2",
      ]);
      handle.setProcessTrace!(null);

      // Condition wait: pause freeze + continue release + timeout-stop.
      handle.setMotionViewer({ mode: "full", previewSource: "live" });
      const continueDoc = createProcessDemoDocument("condition-continue");
      handle.setNodes(continueDoc.nodes);
      handle.setTopologicalConnections(continueDoc.topologicalConnections);
      applyProcessLiveValues(handle, continueDoc, processDemoFrames.idle.values);
      let outcome = "";
      const player = createScenarioPlayer(
        () => handle,
        (s) => {
          outcome = s.outcome;
        },
      );
      player.playSequence(continueDoc);
      time += 100;
      frame(time);
      time += 300;
      frame(time);
      player.pauseSequence();
      player.setSequenceCondition(PROCESS_DEMO_CONDITION_SIGNAL, true);
      expect(outcome).toBe("paused");
      player.resumeSequence();
      frame(time);
      time += 100;
      frame(time);
      expect(readProcessStageState(handle).valveAHandleAngle).toBe(0);
      player.setSequenceCondition(PROCESS_DEMO_CONDITION_SIGNAL, true);
      time += 1000;
      frame(time);
      expect(readProcessStageState(handle).valveAHandleAngle).toBeCloseTo(72);
      time += 1000;
      frame(time);
      expect(outcome).toBe("completed");

      const stopDoc = createProcessDemoDocument("condition-timeout-stop");
      handle.setNodes(stopDoc.nodes);
      handle.setTopologicalConnections(stopDoc.topologicalConnections);
      applyProcessLiveValues(handle, stopDoc, processDemoFrames.idle.values);
      player.playSequence(stopDoc);
      time += 100;
      frame(time);
      time += 800;
      frame(time);
      expect(outcome).toBe("timedOut");
      expect(readProcessStageState(handle).valveAHandleAngle).toBe(0);
      expect(readProcessStageState(handle).valveASource).toBe("live");
      player.setSequenceCondition(PROCESS_DEMO_CONDITION_SIGNAL, true);
      expect(outcome).toBe("timedOut");
      player.close();
      handle.setMotionViewer({ mode: "static", previewSource: "live" });
      expect(pending.size).toBe(0);
    } finally {
      unsub();
      handle.destroy();
      timelineHost.remove();
      container.remove();
    }
  });

  it("verifies all 4 canvas purposes, static/reduced alternatives, leaveScene, dual-stage isolation, and bilingual ?demo=process controls in React shell (Q7, Q65, Q70)", () => {
    expect(getDemoCase("process")?.id).toBe("process");
    const { frame } = createManualFrames(vi.stubGlobal.bind(vi));
    const materials = createBuiltinMaterials();

    // All 4 CanvasPurpose values with disconnected live inputs.
    for (const [purpose, allowsDemo] of [
      ["monitoring", false],
      ["training", false],
      ["process", true],
      ["mixed", true],
    ] as Array<[CanvasPurpose, boolean]>) {
      const doc = createProcessDemoDocument("timeline", purpose);
      const { handle, container } = createDemoStage(materials, doc, "en-US");
      try {
        handle.setMode(EditorMode.DISPLAY);
        handle.setMotionSources?.({ canRead: () => true });
        applyProcessLiveValues(handle, doc, processDemoFrames.disconnected.values);
        const state = readProcessStageState(handle);
        expect(state.carrierDemoHasLayer).toBe(allowsDemo);
        expect(state.sceneSweepCount).toBe(allowsDemo ? 1 : 0);
        expect(state.sceneTransitionCount).toBe(allowsDemo ? 6 : 0);
        expect(state.pumpSource).toBe("live");
      } finally {
        handle.destroy();
        container.remove();
      }
    }

    // Dual-stage isolation + static/reduced + leaveScene.
    const doc = createProcessDemoDocument();
    const stageA = createDemoStage(materials, doc, "en-US");
    const stageB = createDemoStage(materials, doc, "zh-CN");
    try {
      stageA.handle.setMode(EditorMode.PREVIEW);
      stageB.handle.setMode(EditorMode.PREVIEW);
      stageA.handle.setMotionViewer({ mode: "full", previewSource: "live" });
      stageB.handle.setMotionViewer({ mode: "full", previewSource: "live" });
      stageA.handle.setMotionSources?.({ canRead: () => true });
      applyProcessLiveValues(stageA.handle, doc, processDemoFrames.runningA.values);
      applyProcessLiveValues(stageB.handle, doc, processDemoFrames.idle.values);
      stageA.handle.motionEvents.skipEntrance();
      stageB.handle.motionEvents.skipEntrance();

      const plan = planSequence(doc);
      if (plan.error) throw new Error(`Unexpected sequence error: ${plan.error}`);
      stageB.handle.seekSimulation(sequenceFrames(doc, plan.starts), 2600);
      expect(readProcessStageState(stageB.handle).valveASource).toBe("simulation");
      expect(readProcessStageState(stageA.handle).valveASource).toBe("live");

      stageA.handle.setMotionViewer({ mode: "static", previewSource: "live" });
      expect(readProcessStageState(stageA.handle).carrierDemoHasLayer).toBe(false);
      expect(readProcessStageState(stageA.handle).valveAHandleAngle).toBeCloseTo(72);

      stageA.handle.setMotionViewer({ mode: "full", previewSource: "live" });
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

    // Bilingual ?demo=process controls (zh-CN and en-US) including purpose edit preservation & mode cancel.
    for (const [query, expectedLocale, expectedDisabled] of [
      ["?demo=process", "zh-CN", "禁用示意"],
      ["?demo=process&lang=en", "en-US", "illustration disabled"],
    ] as const) {
      history.replaceState(null, "", `/${query}`);
      const root = document.createElement("div");
      document.body.append(root);
      const controller = createEditorController({ initialDocument: createProcessDemoDocument() });
      const { handle, container } = createDemoStage(
        materials,
        controller.exportDocument(),
        expectedLocale,
      );
      const rendered: DemoShellProps[] = [];
      const dispose = mountProcessDemoControls(
        root,
        controller.exportDocument(),
        (props) => {
          rendered.push(props);
          handle.setMode(props.mode);
          handle.setMotionViewer(props.motionViewer);
        },
        {
          getStage: () => handle,
          getDocument: () => controller.exportDocument(),
          onResetDocument: (next) => {
            controller.resetDocument(next, { lifecycleType: "replace", reason: "process" });
            handle.setCanvasConfig(next.canvas);
            handle.setNodes(next.nodes);
            handle.setTopologicalConnections(next.topologicalConnections);
          },
          onSetPurpose: (purpose) => {
            controller.actions.setCanvasPurpose(purpose);
            handle.setCanvasConfig(controller.exportDocument().canvas);
          },
        },
      );

      try {
        expect(rendered[rendered.length - 1]?.locale).toBe(expectedLocale);
        const edits = getProcessDemoCanonicalEdits(controller.exportDocument());
        controller.actions.setSequenceStep("valve-a", edits.valveAStep);

        const purposeSelect = document.querySelector<HTMLSelectElement>(
          'select[data-control="purpose"]',
        )!;
        purposeSelect.value = "monitoring";
        purposeSelect.dispatchEvent(new Event("change"));
        expect(controller.exportDocument().canvas.motion?.purpose).toBe("monitoring");
        // Switching purpose via controller.actions.setCanvasPurpose preserves authored keyframes!
        expect(
          controller.exportDocument().nodes.find((n) => n.id === "valve-a")?.sequence?.inputs[0]
            ?.keyframes?.[0]?.at,
        ).toBe(500);
        expect(document.querySelector('[data-role="source-badge"]')?.textContent).toContain(
          expectedDisabled,
        );
      } finally {
        dispose();
        handle.destroy();
        container.remove();
        root.remove();
      }
    }
  });
});
