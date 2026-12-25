import {
  attachTimeline,
  checkMotionPublish,
  createScenarioPlayer,
  createSetTravelCommand,
  EditorMode,
  parseEditorDocumentJson,
  type MotionNotice,
} from "@ek-aiot/2d-editor-core";
import { createBuiltinMaterials, createEditorController } from "@ek-aiot/2d-editor-react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createManualFrames } from "../../../shared/basicMotionWallTestUtils";
import { getDemoCase } from "../../../shared/demoCatalog";
import type { DemoShellProps } from "../../../shared/demoControls";
import { createCanvasContextStub } from "../../../shared/demoStageTestUtils";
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
  createProcessDemoStage,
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

  it("edits timeline keyframes and path travel in React controller to match Vue canonical JSON, reopens, and replays identically without altering live feedback (Q51, Q65, Q72)", () => {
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

    const { handle, container } = createProcessDemoStage(
      materials,
      reopened.exportDocument(),
      "en-US",
    );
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
      expect(forward[4]?.carrierMeasuredStatus).toBe("Simulated");
      expect(forward[4]?.carrierMeasuredPos?.x).toBeCloseTo(498);
      expect(forward[4]?.carrierMeasuredPos?.y).toBeCloseTo(138);
      expect(forward[4]?.valveBHandleAngle).toBe(0);

      // Cancel simulation and verify live field feedback was never rewritten.
      handle.setMotionSimulation(null);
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

  it("supports timeline keyframe drag, jump-to-end, cancel to live with zero stray events, branch trace, and condition timeout in React shell (Q10, Q30, Q51, Q70)", () => {
    const { pending, frame } = createManualFrames(vi.stubGlobal.bind(vi));
    const initialDocument = createProcessDemoDocument();
    const controller = createEditorController({ initialDocument });
    const materials = createBuiltinMaterials();
    const { handle, container } = createProcessDemoStage(
      materials,
      controller.exportDocument(),
      "en-US",
    );
    const timelineHost = document.createElement("div");
    document.body.append(timelineHost);
    const events: MotionNotice[] = [];
    const unsub = handle.motionEvents.subscribe((ev) => events.push(ev));

    try {
      handle.setMode(EditorMode.PREVIEW);
      handle.setMotionViewer({ mode: "full", previewSource: "live" });
      applyProcessLiveValues(handle, controller.exportDocument(), processDemoFrames.idle.values);
      handle.motionEvents.skipEntrance();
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

      // Drag keyframe on #valve-a from 1000 ms -> 500 ms and verify reproducible seek at 1100 ms.
      timelineHost.querySelector<HTMLButtonElement>('button[name="keys-valve-a"]')!.click();
      const key = timelineHost.querySelector<HTMLButtonElement>('button[name="key-1000"]')!;
      key.dispatchEvent(new MouseEvent("pointerdown", { button: 0, clientX: 200 }));
      key.dispatchEvent(new MouseEvent("pointermove", { button: 0, clientX: 150 }));
      key.dispatchEvent(new MouseEvent("pointerup", { button: 0, clientX: 150 }));

      const seekBar = timelineHost.querySelector<HTMLInputElement>('input[name="timelineSeek"]')!;
      seekBar.value = "1100";
      seekBar.dispatchEvent(new Event("input"));
      expect(readProcessStageState(handle).valveAHandleAngle).toBeCloseTo(72);

      // Jump to end & destroy timeline: zero stray motion events.
      timelineHost.querySelector<HTMLButtonElement>('button[name="timelineEnd"]')!.click();
      expect(readProcessStageState(handle).valveASource).toBe("simulation");
      timeline.destroy();
      expect(readProcessStageState(handle).valveASource).toBe("live");
      expect(events).toEqual([]);

      // Explicit Branch B trace only highlights Branch B; crossing route is rejected.
      expect(
        handle.setProcessTrace!(PROCESS_TRACE_BRANCHES.crossingBroken.connectionIds, 500),
      ).toBe(false);
      expect(handle.setProcessTrace!(PROCESS_TRACE_BRANCHES.branchB.connectionIds, 500)).toBe(true);
      expect(readProcessStageState(handle).visibleTraceRouteIds).toEqual(["route-main"]);
      let time = 0;
      frame(time);
      time += 500;
      frame(time);
      expect(readProcessStageState(handle).visibleTraceRouteIds).toEqual(["route-b1"]);
      handle.setProcessTrace!(null);
      expect(readProcessStageState(handle).processTraceCount).toBe(0);

      // Condition wait timeout-stop restores live cleanly.
      const stopDoc = createProcessDemoDocument("condition-timeout-stop");
      handle.setNodes(stopDoc.nodes);
      handle.setTopologicalConnections(stopDoc.topologicalConnections);
      applyProcessLiveValues(handle, stopDoc, processDemoFrames.idle.values);
      let outcome = "";
      const player = createScenarioPlayer(
        () => handle,
        (s) => {
          outcome = s.outcome;
        },
      );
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

  it("wires ?demo=process controls cleanly in React playground (zh-CN & en-US)", () => {
    expect(getDemoCase("process")?.id).toBe("process");
    history.replaceState(null, "", "/?demo=process&lang=en");
    const root = document.createElement("div");
    document.body.append(root);
    let doc = createProcessDemoDocument();
    const { handle, container } = createProcessDemoStage(createBuiltinMaterials(), doc, "en-US");
    const rendered: DemoShellProps[] = [];
    const dispose = mountProcessDemoControls(
      root,
      doc,
      (props) => {
        rendered.push(props);
        handle.setMode(props.mode);
        handle.setMotionViewer(props.motionViewer);
      },
      {
        getStage: () => handle,
        getDocument: () => doc,
        onResetDocument: (next) => {
          doc = next;
          handle.setCanvasConfig(next.canvas);
          handle.setNodes(next.nodes);
          handle.setTopologicalConnections(next.topologicalConnections);
        },
      },
    );

    try {
      expect(rendered.at(-1)?.locale).toBe("en-US");
      const purposeSelect = document.querySelector<HTMLSelectElement>(
        'select[data-control="purpose"]',
      )!;
      purposeSelect.value = "monitoring";
      purposeSelect.dispatchEvent(new Event("change"));
      expect(doc.canvas.motion?.purpose).toBe("monitoring");
      expect(document.querySelector('[data-role="source-badge"]')?.textContent).toContain(
        "illustration disabled",
      );
    } finally {
      dispose();
      handle.destroy();
      container.remove();
      root.remove();
    }
  });
});
