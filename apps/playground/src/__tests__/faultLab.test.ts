// @vitest-environment jsdom

import {
  captureScenarioFrame,
  EditorMode,
  parseEditorDocumentJson,
  type SimulationRow,
} from "@ek-aiot/2d-editor-core";
import { createBuiltinMaterials, createEditorStore } from "@ek-aiot/2d-editor";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDemoCase } from "../../../shared/demoCatalog";
import type { DemoShellProps } from "../../../shared/demoControls";
import {
  createCanvasContextStub,
  createGetRequestDescriptor,
} from "../../../shared/demoStageTestUtils";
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

describe("Fault Simulation Center & Fixed-Clock Regression (Vue shell)", () => {
  const cleanups: Array<() => void> = [];

  beforeEach(() => {
    setActivePinia(createPinia());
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

  it("isolates same-name P-01 devices, prevents null fallback to flat 50, flags ambiguous flat-only readings, and distinguishes expired & paused states on Stage (Q20 / Q69 / Scenario C)", () => {
    const doc = createFaultLabDocument();
    const { handle, container } = createFaultLabStage(createBuiltinMaterials(), doc);
    cleanups.push(() => {
      handle.destroy();
      container.remove();
    });
    assertFaultLabIsolationExpiredAndPaused(handle, doc);
  });

  it("resolves rule conflict priorities, preserves independent hover stroke, restores overtemp on fault clear, and protects unauthorized diagnostics (Q26 / Q47 / Scenario D)", () => {
    const doc = createFaultLabDocument();
    const { handle, container } = createFaultLabStage(createBuiltinMaterials(), doc);
    cleanups.push(() => {
      handle.destroy();
      container.remove();
    });
    handle.setMode(EditorMode.DISPLAY);

    // All hit: run (50, green), overtemp (80, orange), fault (100, red), hover-outline (60, stroke blue).
    applyFaultLabLiveSnapshot(handle, doc, {
      hostBindingValues: faultLabFrames.isolatedConflict.flatValues,
      hostScopedBindingValues: faultLabFrames.isolatedConflict.scopedValues,
    });
    const allHit = readFaultLabStageSnapshot(handle);
    expect(allHit.conflictFill).toBe("#dc2626");
    expect(allHit.conflictStroke).toBe("#0284c7");
    expect(allHit.conflictReport?.styles.find((s) => s.id === "fault")?.status).toBe("active");
    expect(allHit.conflictReport?.styles.find((s) => s.id === "overtemp")).toMatchObject({
      status: "overridden",
      priority: 80,
      decisions: [{ property: "fill", reason: "priority", winner: "fault", final: "#dc2626" }],
    });
    expect(allHit.conflictReport?.styles.find((s) => s.id === "run")).toMatchObject({
      status: "overridden",
      decisions: [{ property: "fill", reason: "priority", winner: "fault", final: "#dc2626" }],
    });
    expect(allHit.conflictReport?.styles.find((s) => s.id === "hover-outline")).toMatchObject({
      status: "active",
      decisions: expect.arrayContaining([
        expect.objectContaining({ property: "stroke", reason: "won", final: "#0284c7" }),
      ]),
    });

    // Clear fault -> restores overtemp orange (#f97316) while preserving independent hover stroke.
    applyFaultLabLiveSnapshot(handle, doc, {
      hostBindingValues: faultLabFrames.stationBEmptyFaultCleared.flatValues,
      hostScopedBindingValues: faultLabFrames.stationBEmptyFaultCleared.scopedValues,
    });
    const faultCleared = readFaultLabStageSnapshot(handle);
    expect(faultCleared.conflictFill).toBe("#f97316");
    expect(faultCleared.conflictStroke).toBe("#0284c7");
    expect(faultCleared.conflictReport?.styles.find((s) => s.id === "overtemp")?.status).toBe(
      "active",
    );
    expect(faultCleared.conflictReport?.styles.find((s) => s.id === "run")).toMatchObject({
      status: "overridden",
      decisions: [{ property: "fill", reason: "priority", winner: "overtemp", final: "#f97316" }],
    });

    // Unauthorized read hides sensitive values in diagnostics without altering canvas state.
    applyFaultLabLiveSnapshot(handle, doc, {
      hostBindingValues: faultLabFrames.isolatedConflict.flatValues,
      hostScopedBindingValues: faultLabFrames.isolatedConflict.scopedValues,
      canRead: () => false,
    });
    const hiddenReport = handle.inspectMotion?.(FAULT_LAB_IDS.nodes.conflictUnit);
    expect(hiddenReport?.styles[0]?.field.visible).toBe(false);
    expect(hiddenReport?.styles[0]?.field).not.toHaveProperty("value");

    // Equal-priority tie breaking by rule order ("order").
    const tiedDoc = createFaultLabDocument();
    const conflictNode = tiedDoc.nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.conflictUnit)!;
    conflictNode.motion = {
      styles: conflictNode.motion!.styles!.map((rule) =>
        rule.id === "fault" || rule.id === "overtemp" ? { ...rule, priority: 80 } : rule,
      ),
    };
    handle.setNodes(tiedDoc.nodes);
    applyFaultLabLiveSnapshot(handle, tiedDoc, {
      hostBindingValues: faultLabFrames.isolatedConflict.flatValues,
      hostScopedBindingValues: faultLabFrames.isolatedConflict.scopedValues,
    });
    const tiedReport = handle.inspectMotion?.(FAULT_LAB_IDS.nodes.conflictUnit);
    expect(tiedReport?.styles.find((s) => s.id === "overtemp")?.status).toBe("active");
    expect(tiedReport?.styles.find((s) => s.id === "fault")).toMatchObject({
      status: "overridden",
      decisions: [{ property: "fill", reason: "order", winner: "overtemp", final: "#f97316" }],
    });
  });

  it(
    "matches full playback and forward/reverse seeking across the 0-6s pump sample, valve retargeting, conflict clearing, and single-step diagnostic links (Q20 / Q24 / Q47 / Q65)",
    { timeout: 15_000 },
    () => {
      const doc = createFaultLabDocument();
      const scenario = createFaultLabScenario();
      const { handle, container } = createFaultLabStage(createBuiltinMaterials(), doc);
      cleanups.push(() => {
        handle.destroy();
        container.remove();
      });

      const {
        playbackByTime,
        forwardSeekByTime,
        reverseSeekByTime,
        pendingAfterStop,
        pendingAfterClose,
      } = runFaultLabPlaybackVsSeekParity(handle, doc, scenario, FAULT_LAB_MILESTONES_MS);
      expect(pendingAfterStop).toBe(0);
      expect(pendingAfterClose).toBe(0);

      // 1. Strict parity: full playback === forward seek === reverse seek at every milestone.
      for (const ms of FAULT_LAB_MILESTONES_MS) {
        expect(forwardSeekByTime.get(ms)).toEqual(playbackByTime.get(ms));
        expect(reverseSeekByTime.get(ms)).toEqual(playbackByTime.get(ms));
      }

      // 2. Fixed-clock 0-6s pump verification:
      const s0 = playbackByTime.get(0)!;
      expect(s0.rotorAngle).toBe(0);
      expect(s0.rotorFeedback).toContain("等待首包");
      expect(s0.rotorReport?.rotation).toMatchObject({ status: "waiting", playback: "waiting" });

      const s1000 = playbackByTime.get(1000)!;
      expect(s1000.rotorAngle).toBe(0);
      expect(s1000.rotorFeedback).toContain("运行");
      expect(s1000.rotorFeedback).toContain("30");
      expect(s1000.rotorReport?.rotation).toMatchObject({ status: "playing", feedback: "running" });

      const s2000 = playbackByTime.get(2000)!;
      expect(s2000.rotorAngle).toBeCloseTo(180, 4);

      const s3000 = playbackByTime.get(3000)!;
      expect(s3000.rotorAngle! % 360).toBeCloseTo(0, 4);
      expect(s3000.rotorFeedback).toContain("60");

      const s3250 = playbackByTime.get(3250)!;
      expect(s3250.rotorAngle! % 360).toBeCloseTo(90, 4);

      const s4000 = playbackByTime.get(4000)!;
      const s4500 = playbackByTime.get(4500)!;
      expect(s4000.rotorFeedback).toContain("运行");
      expect(s4000.rotorReport?.rotation).toMatchObject({
        status: "degraded",
        playback: "stopped",
        feedback: "running",
        parameterIssue: "missingField",
      });
      expect(s4000.rotorLinkFields).toContain("parameterField");
      expect(s4000.rotorLinkFields).toContain("parameter-missingField");
      expect(s4500.rotorAngle).toBe(s4000.rotorAngle);

      const s5000 = playbackByTime.get(5000)!;
      expect(s5000.rotorFeedback).toContain("未知");
      expect(s5000.rotorReport?.rotation).toMatchObject({
        status: "degraded",
        inputs: expect.arrayContaining([
          expect.objectContaining({ slot: "feedback", propertyId: "run", quality: "interrupted" }),
        ]),
      });
      expect(s5000.rotorLinkFields).toContain("feedbackField");
      expect(s5000.rotorAngle).toBe(s4000.rotorAngle);

      const s6000 = playbackByTime.get(6000)!;
      expect(s6000.rotorFeedback).toContain("离线");
      expect(s6000.rotorReport?.rotation?.feedback).toBe("offline");
      expect(s6000.rotorAngle).toBe(s4000.rotorAngle);

      // 3. Valve mid-transition retarget verification (20% -> 80% over 200 ms, retarget 40% at 100 ms):
      expect(s0.valveAngle).toBe(18);
      expect(s1000.valveAngle).toBe(18);
      const s1100 = playbackByTime.get(1100)!;
      expect(s1100.valveAngle).toBe(45);
      expect(s1100.valveText).toContain("40");
      const s1200 = playbackByTime.get(1200)!;
      expect(s1200.valveAngle).toBe(40.5);
      const s1300 = playbackByTime.get(1300)!;
      expect(s1300.valveAngle).toBe(36);
      for (const ms of FAULT_LAB_MILESTONES_MS) {
        expect(playbackByTime.get(ms)!.valveAngle!).toBeLessThanOrEqual(45);
      }

      // 4. Conflict & Station B null transition inside replay:
      expect(s0.conflictFill).toBe("#dc2626");
      expect(s0.conflictStroke).toBe("#0284c7");
      expect(s0.stationAFill).toBe("#dcfce7");
      expect(s0.stationBFill).toBe("#f97316");
      expect(s2000.conflictFill).toBe("#f97316");
      expect(s2000.conflictStroke).toBe("#0284c7");
      expect(s2000.stationBText).toContain("--");
      expect(s2000.stationBFill).toBe("#f8fafc");

      // 5. Static mode & dual-stage isolation:
      const stageB = createFaultLabStage(createBuiltinMaterials(), createFaultLabDocument());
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
      const staticAfter = readFaultLabStageSnapshot(handle);
      expect(staticAfter.rotorAngle).toBe(staticBefore.rotorAngle);
      expect(staticAfter.conflictFill).toBe("#dc2626");
      expect(readFaultLabStageSnapshot(stageB.handle).conflictFill).toBe("#f97316");
    },
  );

  it("edits, exports, and reopens scenarios without leaking live telemetry or secrets, with Vue undo/redo and cross-shell replay parity (Q72)", () => {
    const rows: SimulationRow[] = [
      {
        source: { connectionId: "station-a", deviceId: "P-02", propertyId: "run" },
        label: "station-a / P-02 / run",
        kind: "number",
        value: 42,
        sampled: false,
        choices: [],
      },
      {
        source: { connectionId: "station-b", deviceId: "P-01", propertyId: "temperature" },
        label: "station-b / P-01 / temperature",
        kind: "number",
        value: 85,
        sampled: true,
        sample: 85,
        choices: [],
      },
    ];
    const captured = captureScenarioFrame(7000, rows);
    expect(captured.inputs).toHaveLength(1);
    expect(captured.inputs[0]).toMatchObject({ deviceId: "P-02", propertyId: "run", value: 42 });

    const store = createEditorStore("fault-lab-vue-edit")();
    const initialDoc = createFaultLabDocument();
    initialDoc.dataSources.connections[FAULT_LAB_IDS.connections.stationA]!.auth = {
      kind: "bearer",
      credentialRef: "cred-station-a-readonly",
    };
    store.resetDocument(initialDoc, "fault-lab", "replace");

    const cmdResult = store.executeMotionCommand(createCanonicalEditedFaultLabCommand());
    expect(cmdResult.status).toBe("changed");
    expect(store.exportDocument().canvas.motion?.scenarios?.[0]?.frames).toHaveLength(9);

    store.undo();
    expect(store.exportDocument().canvas.motion?.scenarios?.[0]?.frames).toHaveLength(8);
    store.redo();
    const exportedDoc = store.exportDocument();
    expect(exportedDoc.canvas.motion?.scenarios?.[0]?.frames).toHaveLength(9);

    const expectedDoc = createCanonicalEditedFaultLabDocument(initialDoc);
    expect(JSON.stringify(exportedDoc)).toBe(JSON.stringify(expectedDoc));

    const exportedJson = JSON.stringify(exportedDoc);
    expect(exportedJson).not.toContain("Bearer ");
    expect(exportedJson).not.toContain("station-a-gateway");
    expect(exportedJson).not.toContain("P-01:temperature");

    const parsed = parseEditorDocumentJson(exportedJson);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const { handle, container } = createFaultLabStage(createBuiltinMaterials(), parsed.value);
    cleanups.push(() => {
      handle.destroy();
      container.remove();
    });
    const scenario = parsed.value.canvas.motion?.scenarios?.find(
      (s) => s.name === FAULT_LAB_SCENARIO_NAME,
    );
    expect(scenario).toBeDefined();
    if (!scenario) return;
    const { playbackByTime, reverseSeekByTime } = runFaultLabPlaybackVsSeekParity(
      handle,
      parsed.value,
      scenario,
      [0, 6000, 7000],
    );
    const s7000 = playbackByTime.get(7000)!;
    expect(reverseSeekByTime.get(7000)).toEqual(s7000);
    expect(s7000.rotorFeedback).toContain("运行");
    expect(s7000.rotorFeedback).toContain("45");
    expect(s7000.conflictFill).toBe("#16a34a");
    expect(s7000.stationBFill).toBe("#f97316");
    expect(s7000.valveText).toContain("50");
    expect(s7000.valveAngle).toBe(36);
  });

  it("verifies independent preset vs shared template differences after save/reopen, 4-target batch preflight, and publish-check broken binding localization (Q12 / Q47 / Q49 / Q50)", () => {
    const materials = createBuiltinMaterials();
    const roundtrip = parseEditorDocumentJson(JSON.stringify(createFaultLabDocument()));
    expect(roundtrip.ok).toBe(true);
    if (!roundtrip.ok) return;

    const store = createEditorStore("fault-lab-vue-template")();
    store.resetDocument(roundtrip.value, "fault-lab", "replace");

    assertFaultLabTemplatePresetAndPublishChecks(
      {
        exportDocument: () => store.exportDocument(),
        execute: (cmd) => store.executeMotionCommand(cmd),
      },
      materials,
    );
  });

  it("mounts bilingual fault-lab controls with Display->Preview seek transition, override & field single-step locating, live pause, publish check jump, Esc exit, and simulated device isolation", async () => {
    const demoCase = getDemoCase("fault-lab");
    expect(demoCase?.id).toBe("fault-lab");

    for (const lang of ["zh", "en"] as const) {
      window.history.replaceState(
        {},
        "",
        lang === "en" ? "/?demo=fault-lab&lang=en" : "/?demo=fault-lab",
      );
      const doc = createFaultLabDocument();
      const materials = createBuiltinMaterials();
      const { handle, container } = createFaultLabStage(
        materials,
        doc,
        lang === "en" ? "en-US" : "zh-CN",
      );
      handle.setMode(EditorMode.PREVIEW);
      const root = document.createElement("div");
      document.body.append(root);

      const renders: DemoShellProps[] = [];
      const selected: string[] = [];

      const unmount = mountFaultLabControls(
        root,
        doc,
        (props) => {
          renders.push(props);
          // Simulate asynchronous shell prop flush: mode is NOT synchronously set here when jumping from DISPLAY!
          handle.setMotionViewer(props.motionViewer);
          applyFaultLabLiveSnapshot(handle, doc, {
            hostBindingValues: props.bindingValues,
            hostScopedBindingValues: props.scopedBindingValues,
          });
        },
        {
          getStage: () => handle,
          getDocument: () => doc,
          getMaterials: () => materials,
          onSelectNode: (id) => selected.push(id),
        },
      );
      cleanups.push(() => {
        unmount();
        handle.destroy();
        container.remove();
        root.remove();
      });

      expect(renders[0]?.bindingValues).toEqual({ "P-01:temperature": 50 });
      expect(renders[0]?.scopedBindingValues?.length).toBeGreaterThan(0);

      // Switch to DISPLAY mode first, then click milestone 4000 ms directly -> must synchronously switch stage to PREVIEW and seek!
      const modeSelect = document.querySelector<HTMLSelectElement>('select[data-control="mode"]')!;
      modeSelect.value = EditorMode.DISPLAY;
      modeSelect.dispatchEvent(new Event("change"));
      handle.setMode(EditorMode.DISPLAY);

      const btn4000 = document.querySelector<HTMLButtonElement>('button[data-milestone="4000"]')!;
      btn4000.click();
      expect(modeSelect.value).toBe(EditorMode.PREVIEW);
      expect(
        document.querySelector('[data-role="source-badge"]')?.getAttribute("data-source"),
      ).toBe("simulation");
      expect(
        readSingleShotMotionView(handle, FAULT_LAB_IDS.nodes.rotorPump, lang === "en")?.report
          .source,
      ).toBe("simulation");

      const locateParamBtn = document.querySelector<HTMLButtonElement>(
        'button[data-locate="locateInput-parameter"]',
      )!;
      locateParamBtn.click();
      expect(selected).toContain(FAULT_LAB_IDS.nodes.rotorPump);
      expect(
        document.querySelector('[data-role="fault-lab-locate-detail"]')?.textContent,
      ).toContain("parameterField");

      // Inspect conflict-unit at 0 ms -> renders single-step override locate button for overtemp <- fault!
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
      expect(
        document.querySelector('[data-role="fault-lab-locate-detail"]')?.textContent,
      ).toContain("overtemp");

      // Publish check locates intentionally broken binding node.
      const publishBtn = document.querySelector<HTMLButtonElement>(
        'button[data-action="publish-check"]',
      )!;
      publishBtn.click();
      expect(selected).toContain(FAULT_LAB_IDS.nodes.brokenBindingNode);
      const locateErrBtn = document.querySelector<HTMLButtonElement>(
        'button[data-locate-issue="binding"]',
      )!;
      expect(locateErrBtn).not.toBeNull();
      locateErrBtn.click();
      expect(
        document.querySelector('[data-role="fault-lab-locate-detail"]')?.textContent,
      ).toContain(FAULT_LAB_IDS.brokenField);

      // Escape exits simulation back to live; live pause button toggles motionViewer.paused.
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      expect(
        document.querySelector('[data-role="source-badge"]')?.getAttribute("data-source"),
      ).toBe("live");
      expect(
        readSingleShotMotionView(handle, FAULT_LAB_IDS.nodes.rotorPump, lang === "en")?.report
          .source,
      ).toBe("live");

      const livePauseBtn = document.querySelector<HTMLButtonElement>(
        'button[data-action="toggle-live-pause"]',
      )!;
      livePauseBtn.click();
      expect(renders[renders.length - 1]?.motionViewer.paused).toBe(true);

      // Executor lists only simulated devices and returns empty array for realtime endpoint.
      const executor = renders[0]!.dataRequestExecutor;
      const devicesRes = await executor(
        createGetRequestDescriptor("http://127.0.0.1:4310/api/devices"),
      );
      expect(devicesRes.status).toBe(200);
      expect(devicesRes.body).toContain("P-01");
      const realtimeRes = await executor(
        createGetRequestDescriptor("http://127.0.0.1:4310/api/devices/realtime"),
      );
      expect(realtimeRes.body).toBe("[]");

      unmount();
      handle.destroy();
      container.remove();
      root.remove();
      cleanups.pop();
    }
  });
});
