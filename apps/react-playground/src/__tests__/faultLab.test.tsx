// @vitest-environment jsdom

import { EditorMode, parseEditorDocumentJson } from "@ek-aiot/2d-editor-core";
import { createBuiltinMaterials, createEditorController } from "@ek-aiot/2d-editor-react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDemoCase } from "../../../shared/demoCatalog";
import type { DemoShellProps } from "../../../shared/demoControls";
import { createCanvasContextStub } from "../../../shared/demoStageTestUtils";
import {
  createCanonicalEditedFaultLabCommand,
  createCanonicalEditedFaultLabDocument,
  createFaultLabDocument,
  createFaultLabScenario,
  FAULT_LAB_IDS,
  FAULT_LAB_MILESTONES_MS,
  FAULT_LAB_SCENARIO_NAME,
  faultLabFrames,
  readSingleShotMotionView,
} from "../../../shared/faultLab";
import { mountFaultLabControls } from "../../../shared/faultLabControls";
import {
  applyFaultLabLiveSnapshot,
  assertFaultLabIsolationExpiredAndPaused,
  assertFaultLabTemplatePresetAndPublishChecks,
  createFaultLabStage,
  createManualRafClock,
  readFaultLabStageSnapshot,
  runFaultLabPlaybackVsSeekParity,
} from "../../../shared/faultLabTestUtils";

describe("Fault Simulation Center & Fixed-Clock Regression (React shell)", () => {
  const cleanups: Array<() => void> = [];

  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      return createCanvasContextStub(this);
    });
  });

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()?.();
    }
    vi.restoreAllMocks();
    window.history.replaceState({}, "", "/");
    document.body.innerHTML = "";
  });

  it(
    "matches Vue parity on P-01 isolation, explicit null, ambiguous flat-only, expired & paused Stage states, conflict override + unauthorized hide, valve retarget, static/dual-stage isolation, and 0-6s fixed-clock replay (Q20 / Q24 / Q26 / Q47 / Q65 / Q69)",
    { timeout: 15_000 },
    () => {
      const doc = createFaultLabDocument();
      const materials = createBuiltinMaterials();
      const { handle, container } = createFaultLabStage(materials, doc);
      cleanups.push(() => {
        handle.destroy();
        container.remove();
      });

      // 1. Scoped isolation, explicit null, ambiguous flat-only, expired, paused, late-packet rejection
      assertFaultLabIsolationExpiredAndPaused(handle, doc);

      // 2. Rule conflict override, fault clear, and unauthorized diagnostics protection
      applyFaultLabLiveSnapshot(handle, doc, {
        hostBindingValues: faultLabFrames.isolatedConflict.flatValues,
        hostScopedBindingValues: faultLabFrames.isolatedConflict.scopedValues,
      });
      const liveConflict = readFaultLabStageSnapshot(handle);
      expect(liveConflict.conflictFill).toBe("#dc2626");
      expect(liveConflict.conflictStroke).toBe("#0284c7");
      expect(liveConflict.conflictReport?.styles.find((s) => s.id === "overtemp")).toMatchObject({
        status: "overridden",
        decisions: [{ property: "fill", reason: "priority", winner: "fault", final: "#dc2626" }],
      });

      applyFaultLabLiveSnapshot(handle, doc, {
        hostBindingValues: faultLabFrames.isolatedConflict.flatValues,
        hostScopedBindingValues: faultLabFrames.isolatedConflict.scopedValues,
        canRead: () => false,
      });
      expect(
        handle.inspectMotion?.(FAULT_LAB_IDS.nodes.conflictUnit)?.styles[0]?.field.visible,
      ).toBe(false);

      // 3. Deterministic 0-6s full playback vs direct forward/reverse seek parity
      const scenario = createFaultLabScenario();
      const {
        playbackByTime,
        forwardSeekByTime,
        reverseSeekByTime,
        pendingAfterStop,
        pendingAfterClose,
      } = runFaultLabPlaybackVsSeekParity(handle, doc, scenario, FAULT_LAB_MILESTONES_MS);
      expect(pendingAfterStop).toBe(0);
      expect(pendingAfterClose).toBe(0);

      for (const ms of FAULT_LAB_MILESTONES_MS) {
        expect(forwardSeekByTime.get(ms)).toEqual(playbackByTime.get(ms));
        expect(reverseSeekByTime.get(ms)).toEqual(playbackByTime.get(ms));
      }

      expect(playbackByTime.get(0)?.rotorFeedback).toContain("等待首包");
      expect(playbackByTime.get(1000)?.rotorFeedback).toContain("30");
      expect(playbackByTime.get(2000)?.rotorAngle).toBeCloseTo(180, 4);
      expect(playbackByTime.get(3250)!.rotorAngle! % 360).toBeCloseTo(90, 4);
      expect(playbackByTime.get(4000)?.rotorReport?.rotation).toMatchObject({
        status: "degraded",
        playback: "stopped",
        feedback: "running",
        parameterIssue: "missingField",
      });
      expect(playbackByTime.get(4500)?.rotorAngle).toBe(playbackByTime.get(4000)?.rotorAngle);
      expect(playbackByTime.get(5000)?.rotorFeedback).toContain("未知");
      expect(playbackByTime.get(6000)?.rotorFeedback).toContain("离线");
      expect(playbackByTime.get(6000)?.rotorAngle).toBe(playbackByTime.get(4000)?.rotorAngle);

      // Valve mid-transition retarget: 18 -> 45 -> 40.5 -> 36 (never reaches 72)
      expect(playbackByTime.get(0)?.valveAngle).toBe(18);
      expect(playbackByTime.get(1100)?.valveAngle).toBe(45);
      expect(playbackByTime.get(1200)?.valveAngle).toBe(40.5);
      expect(playbackByTime.get(1300)?.valveAngle).toBe(36);

      // 4. Static mode & dual-stage isolation parity
      const stageB = createFaultLabStage(materials, createFaultLabDocument());
      cleanups.push(() => {
        stageB.handle.destroy();
        stageB.container.remove();
      });
      handle.setMode(EditorMode.DISPLAY);
      stageB.handle.setMode(EditorMode.DISPLAY);
      applyFaultLabLiveSnapshot(handle, doc, {
        hostBindingValues: faultLabFrames.isolatedConflict.flatValues,
        hostScopedBindingValues: faultLabFrames.isolatedConflict.scopedValues,
      });
      applyFaultLabLiveSnapshot(stageB.handle, doc, {
        hostBindingValues: faultLabFrames.stationBEmptyFaultCleared.flatValues,
        hostScopedBindingValues: faultLabFrames.stationBEmptyFaultCleared.scopedValues,
      });
      handle.setMotionViewer({ mode: "static" });
      const clock = createManualRafClock();
      cleanups.push(() => clock.restore());
      const staticBefore = readFaultLabStageSnapshot(handle);
      clock.advanceTo(0);
      clock.advanceTo(500);
      expect(readFaultLabStageSnapshot(handle).rotorAngle).toBe(staticBefore.rotorAngle);
      expect(readFaultLabStageSnapshot(stageB.handle).conflictFill).toBe("#f97316");
    },
  );

  it("edits, exports, and reopens fault-lab scenarios, and verifies full template/preset detach parity & publish checks in React controller (Q12 / Q47 / Q49 / Q50 / Q72)", () => {
    const materials = createBuiltinMaterials();
    const controller = createEditorController({ initialDocument: createFaultLabDocument() });

    expect(controller.actions.execute(createCanonicalEditedFaultLabCommand()).status).toBe(
      "changed",
    );
    expect(controller.exportDocument().canvas.motion?.scenarios?.[0]?.frames).toHaveLength(9);
    controller.actions.undo();
    expect(controller.exportDocument().canvas.motion?.scenarios?.[0]?.frames).toHaveLength(8);
    controller.actions.redo();

    const exportedJson = JSON.stringify(controller.exportDocument());
    expect(exportedJson).toBe(JSON.stringify(createCanonicalEditedFaultLabDocument()));
    expect(exportedJson).not.toContain("P-01:temperature");
    expect(exportedJson).not.toContain("station-a-gateway");

    const parsed = parseEditorDocumentJson(exportedJson);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const reopened = createEditorController({ initialDocument: parsed.value });
    const reopenedDoc = reopened.exportDocument();
    const { handle, container } = createFaultLabStage(materials, reopenedDoc);
    cleanups.push(() => {
      handle.destroy();
      container.remove();
    });
    const scenario = reopenedDoc.canvas.motion?.scenarios?.find(
      (s) => s.name === FAULT_LAB_SCENARIO_NAME,
    );
    expect(scenario).toBeDefined();
    if (!scenario) return;
    const { playbackByTime } = runFaultLabPlaybackVsSeekParity(
      handle,
      reopenedDoc,
      scenario,
      [0, 6000, 7000],
    );
    expect(playbackByTime.get(7000)?.rotorFeedback).toContain("45");
    expect(playbackByTime.get(7000)?.valveText).toContain("50");
    expect(playbackByTime.get(7000)?.valveAngle).toBe(36);
    expect(playbackByTime.get(7000)?.conflictFill).toBe("#16a34a");

    // Full shared template sync + detach + second publish + 4-target preflight + publish-check repair
    assertFaultLabTemplatePresetAndPublishChecks(
      {
        exportDocument: () => reopened.exportDocument(),
        execute: (cmd) => reopened.actions.execute(cmd),
      },
      materials,
    );
  });

  it("mounts fault-lab controls in React shell with Display->Preview seek transition, override locate, publish check jump, and Esc exit", () => {
    expect(getDemoCase("fault-lab")?.id).toBe("fault-lab");
    window.history.replaceState({}, "", "/?demo=fault-lab&lang=en");
    const doc = createFaultLabDocument();
    const materials = createBuiltinMaterials();
    const controller = createEditorController({ initialDocument: doc });
    const { handle, container } = createFaultLabStage(materials, doc, "en-US");
    handle.setMode(EditorMode.DISPLAY);
    const root = document.createElement("div");
    document.body.append(root);

    const renders: DemoShellProps[] = [];
    const unmount = mountFaultLabControls(
      root,
      doc,
      (props) => {
        renders.push(props);
        handle.setMotionViewer(props.motionViewer);
        applyFaultLabLiveSnapshot(handle, doc, {
          hostBindingValues: props.bindingValues,
          hostScopedBindingValues: props.scopedBindingValues,
        });
      },
      {
        getStage: () => handle,
        getDocument: () => controller.exportDocument(),
        getMaterials: () => materials,
        onSelectNode: (id) => controller.actions.setSelectedNodeIds([id]),
        onResetDocument: (next) =>
          controller.resetDocument(next, { lifecycleType: "replace", reason: "fault-lab" }),
        onSetPurpose: (purpose) => controller.actions.setCanvasPurpose(purpose),
      },
    );
    cleanups.push(() => {
      unmount();
      handle.destroy();
      container.remove();
      root.remove();
    });

    expect(renders[0]?.locale).toBe("en-US");

    // Switch mode to DISPLAY then jump directly to 5000 ms -> must switch Stage to PREVIEW synchronously and enter simulation.
    const modeSelect = document.querySelector<HTMLSelectElement>('select[data-control="mode"]')!;
    modeSelect.value = EditorMode.DISPLAY;
    modeSelect.dispatchEvent(new Event("change"));
    handle.setMode(EditorMode.DISPLAY);

    document.querySelector<HTMLButtonElement>('button[data-milestone="5000"]')?.click();
    expect(document.querySelector('[data-role="source-badge"]')?.getAttribute("data-source")).toBe(
      "simulation",
    );
    expect(
      readSingleShotMotionView(handle, FAULT_LAB_IDS.nodes.rotorPump, true)?.report.source,
    ).toBe("simulation");

    // Override locate on conflict-unit at 0 ms
    document.querySelector<HTMLButtonElement>('button[data-milestone="0"]')?.click();
    const inspectSelect = document.querySelector<HTMLSelectElement>(
      'select[data-control="inspect-node"]',
    )!;
    inspectSelect.value = FAULT_LAB_IDS.nodes.conflictUnit;
    inspectSelect.dispatchEvent(new Event("change"));
    const overrideBtn = document.querySelector<HTMLButtonElement>(
      'button[data-locate-override="overtemp"]',
    )!;
    expect(overrideBtn).not.toBeNull();
    overrideBtn.click();
    expect(controller.getSnapshot().selectedNodeIds).toEqual([FAULT_LAB_IDS.nodes.conflictUnit]);

    document.querySelector<HTMLButtonElement>('button[data-action="publish-check"]')?.click();
    expect(controller.getSnapshot().selectedNodeIds).toEqual([
      FAULT_LAB_IDS.nodes.brokenBindingNode,
    ]);

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(document.querySelector('[data-role="source-badge"]')?.getAttribute("data-source")).toBe(
      "live",
    );
  });
});
