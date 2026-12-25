// @vitest-environment jsdom

import {
  captureScenarioFrame,
  checkMotionPublish,
  createRuntimeProjector,
  createSetRotationRuleCommand,
  createSetStyleRulesCommand,
  detachMotionTemplate,
  EditorMode,
  motionReferences,
  parseEditorDocumentJson,
  planMotionCopy,
  planMotionEntry,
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
  createFaultLabDeviceLookup,
  createFaultLabDocument,
  createFaultLabScenario,
  FAULT_LAB_IDS,
  FAULT_LAB_MILESTONES_MS,
  FAULT_LAB_SCENARIO_NAME,
  faultLabFrames,
} from "../../../shared/faultLab";
import { mountFaultLabControls } from "../../../shared/faultLabControls";
import {
  applyFaultLabLiveSnapshot,
  createFaultLabStage,
  createManualRafClock,
  readFaultLabStageSnapshot,
  readMotionView,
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

  it("isolates same-name P-01 devices across Station A/B, prevents null fallback to flat 50, and flags ambiguous flat-only readings (Q69 / Scenario C)", () => {
    const doc = createFaultLabDocument();
    const { handle, container } = createFaultLabStage(createBuiltinMaterials(), doc);
    cleanups.push(() => {
      handle.destroy();
      container.remove();
    });
    handle.setMode(EditorMode.DISPLAY);

    // 1. Station A = 35, Station B = 85, flat = 50, threshold = 80 -> only Station B overtemp.
    const iso = applyFaultLabLiveSnapshot(handle, doc, {
      hostBindingValues: faultLabFrames.isolatedConflict.flatValues,
      hostScopedBindingValues: faultLabFrames.isolatedConflict.scopedValues,
    });
    expect(iso.ambiguousBindingKeys).toEqual([
      { key: "P-01:temperature", connectionIds: ["station-a", "station-b"] },
    ]);
    const snap1 = readFaultLabStageSnapshot(handle);
    expect(snap1.stationAText).toContain("35.0");
    expect(snap1.stationAFill).toBe("#dcfce7");
    expect(snap1.stationBText).toContain("85.0");
    expect(snap1.stationBFill).toBe("#f97316");
    const stationBReport1 = handle.inspectMotion?.(FAULT_LAB_IDS.nodes.stationBP01);
    expect(stationBReport1?.styles.find((s) => s.id === "overtemp")?.status).toBe("active");
    expect(
      handle
        .inspectMotion?.(FAULT_LAB_IDS.nodes.stationAP01)
        ?.styles.find((s) => s.id === "overtemp")?.status,
    ).toBe("unmatched");

    // 2. Station B explicitly reports null while flat 50 is still present -> must NOT fall back to 50.
    applyFaultLabLiveSnapshot(handle, doc, {
      hostBindingValues: faultLabFrames.stationBEmptyFaultCleared.flatValues,
      hostScopedBindingValues: faultLabFrames.stationBEmptyFaultCleared.scopedValues,
    });
    const snap2 = readFaultLabStageSnapshot(handle);
    expect(snap2.stationAText).toContain("35.0");
    expect(snap2.stationAFill).toBe("#dcfce7");
    expect(snap2.stationBText).toContain("--");
    expect(snap2.stationBText).not.toContain("50");
    expect(snap2.stationBFill).toBe("#f8fafc");
    const stationBReport2 = handle.inspectMotion?.(FAULT_LAB_IDS.nodes.stationBP01);
    expect(stationBReport2?.styles.find((s) => s.id === "overtemp")?.field.quality).toBe("empty");
    expect(stationBReport2?.styles.find((s) => s.id === "normal-temp")?.status).toBe("degraded");

    // 3. Flat 50 only (no scoped readings for P-01) -> flagged ambiguous, neither station borrows 50.
    const ambig = applyFaultLabLiveSnapshot(handle, doc, {
      hostBindingValues: faultLabFrames.ambiguousFlatOnly.flatValues,
      hostScopedBindingValues: faultLabFrames.ambiguousFlatOnly.scopedValues,
    });
    expect(ambig.ambiguousBindingKeys).toEqual([
      { key: "P-01:temperature", connectionIds: ["station-a", "station-b"] },
    ]);
    const tempDiags = ambig.readingDiagnostics.filter((d) => d.propertyId === "temperature");
    expect(tempDiags).toHaveLength(2);
    expect(tempDiags.every((d) => d.status === "ambiguous")).toBe(true);
    const snap3 = readFaultLabStageSnapshot(handle);
    expect(snap3.stationAText).toContain("--");
    expect(snap3.stationBText).toContain("--");

    // 4. Authoritative source, late packet rejection by sequence, and expiry (maxAgeMs).
    const projector = createRuntimeProjector();
    const t0 = 1_700_000_000_000;
    const p1 = projector({
      now: t0 + 100,
      snapshot: { nodes: doc.nodes, dataSources: doc.dataSources },
      hostScopedBindingValues: [
        {
          connectionId: FAULT_LAB_IDS.connections.stationB,
          deviceId: "P-01",
          propertyId: "temperature",
          value: 88,
          authority: "host",
          sourceId: "gw-b",
          sequence: 10,
          reporting: "periodic",
          sampledAt: t0,
          maxAgeMs: 500,
        },
      ],
    });
    expect(p1.nodeBindingValues[FAULT_LAB_IDS.nodes.stationBP01]?.temperature).toBe(88);

    // Late packet (sequence 9 < 10) is rejected and keeps 88.
    const p2 = projector({
      now: t0 + 200,
      snapshot: { nodes: doc.nodes, dataSources: doc.dataSources },
      hostScopedBindingValues: [
        {
          connectionId: FAULT_LAB_IDS.connections.stationB,
          deviceId: "P-01",
          propertyId: "temperature",
          value: 40,
          authority: "host",
          sourceId: "gw-b",
          sequence: 9,
          reporting: "periodic",
          sampledAt: t0,
          maxAgeMs: 500,
        },
      ],
    });
    expect(p2.nodeBindingValues[FAULT_LAB_IDS.nodes.stationBP01]?.temperature).toBe(88);
    expect(
      p2.readingDiagnostics.find(
        (d) =>
          d.connectionId === FAULT_LAB_IDS.connections.stationB && d.propertyId === "temperature",
      )?.rejected,
    ).toBe("late");

    // After maxAgeMs (t0 + 600 >= t0 + 500), reading expires.
    const p3 = projector({
      now: t0 + 600,
      snapshot: { nodes: doc.nodes, dataSources: doc.dataSources },
      hostScopedBindingValues: [
        {
          connectionId: FAULT_LAB_IDS.connections.stationB,
          deviceId: "P-01",
          propertyId: "temperature",
          value: 88,
          authority: "host",
          sourceId: "gw-b",
          sequence: 10,
          reporting: "periodic",
          sampledAt: t0,
          maxAgeMs: 500,
        },
      ],
    });
    expect(
      p3.readingDiagnostics.find(
        (d) =>
          d.connectionId === FAULT_LAB_IDS.connections.stationB && d.propertyId === "temperature",
      )?.status,
    ).toBe("expired");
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

      const { playbackByTime, forwardSeekByTime, reverseSeekByTime } =
        runFaultLabPlaybackVsSeekParity(handle, doc, scenario, FAULT_LAB_MILESTONES_MS);

      // 1. Strict parity: full playback === forward seek === reverse seek at every milestone!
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

      // 3.25s: continuous phase at 60 rpm (360 deg/s * 0.25s = +90 deg without jumping back to 0).
      const s3250 = playbackByTime.get(3250)!;
      expect(s3250.rotorAngle! % 360).toBeCloseTo(90, 4);

      // 4s: missing speed while still running -> stops rotating, keeps running feedback, single-step locate links.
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

      // 5s: disconnected -> unknown, angle stays frozen, single-step feedback locate links.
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

      // 6s: reconnected first packet offline -> offline label, NO catch-up replay.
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
      // Never reaches 72 deg at any milestone!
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
    // 1. captureScenarioFrame excludes sampled live rows so live snapshots never enter scenarios.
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

    // 2. Edit scenario in Vue store, verify undo/redo and export hygiene.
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

    // 3. Reopen exported JSON in a fresh parser & stage and verify 7000 ms recovery frame replays.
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
    // At 7000 ms the new 50% opening updates the readout immediately while smooth follow (200 ms) starts from 36°.
    expect(s7000.valveText).toContain("50");
    expect(s7000.valveAngle).toBe(36);
  });

  it("verifies independent preset vs shared template differences after save/reopen, 4-target batch preflight, and publish-check broken binding localization (Q12 / Q47 / Q49 / Q50)", () => {
    const materials = createBuiltinMaterials();
    const lookup = createFaultLabDeviceLookup();

    // Save & reopen before running template/preset & publish-check flows.
    const roundtrip = parseEditorDocumentJson(JSON.stringify(createFaultLabDocument()));
    expect(roundtrip.ok).toBe(true);
    if (!roundtrip.ok) return;

    const store = createEditorStore("fault-lab-vue-template")();
    store.resetDocument(roundtrip.value, "fault-lab", "replace");

    // 1. Check initial references: template-pump-1 & template-pump-2 linked; preset-pump-3 independent.
    const refs = motionReferences(store.exportDocument());
    expect(refs.map((r) => [r.nodeId, r.status])).toEqual([
      [FAULT_LAB_IDS.nodes.templatePump1, "linked"],
      [FAULT_LAB_IDS.nodes.templatePump2, "linked"],
    ]);

    // 2. Edit template-pump-1 & publish template update -> syncs #1 & #2, leaves preset-pump-3 unchanged.
    const p1 = store
      .exportDocument()
      .nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.templatePump1)!;
    expect(
      store.executeMotionCommand(
        createSetRotationRuleCommand(FAULT_LAB_IDS.nodes.templatePump1, {
          ...p1.motion!.rotation!,
          rpm: 48,
          direction: "counterclockwise",
        }),
      ).status,
    ).toBe("changed");
    const publishPlan = planMotionEntry(
      store.exportDocument(),
      FAULT_LAB_IDS.library.sharedTemplateId,
      materials,
      lookup,
      FAULT_LAB_IDS.nodes.templatePump1,
    );
    expect(publishPlan.rows.every((r) => r.issues.length === 0)).toBe(true);
    expect(store.executeMotionCommand(publishPlan.command()).status).toBe("changed");

    const afterPublish = store.exportDocument();
    expect(
      afterPublish.nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.templatePump1)?.motion?.rotation
        ?.rpm,
    ).toBe(48);
    expect(
      afterPublish.nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.templatePump2)?.motion?.rotation
        ?.rpm,
    ).toBe(48);
    expect(
      afterPublish.nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.templatePump2)?.motion?.rotation
        ?.direction,
    ).toBe("counterclockwise");
    expect(
      afterPublish.nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.presetPump3)?.motion?.rotation
        ?.rpm,
    ).toBe(30);
    expect(
      afterPublish.nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.presetPump3)?.motion?.rotation
        ?.direction,
    ).toBe("clockwise");

    // Detach template-pump-2 -> subsequent publish updates only #1.
    expect(
      store.executeMotionCommand(detachMotionTemplate(FAULT_LAB_IDS.nodes.templatePump2)).status,
    ).toBe("changed");
    expect(
      store.executeMotionCommand(
        createSetRotationRuleCommand(FAULT_LAB_IDS.nodes.templatePump1, {
          ...afterPublish.nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.templatePump1)!.motion!
            .rotation!,
          rpm: 55,
        }),
      ).status,
    ).toBe("changed");
    const publishPlan2 = planMotionEntry(
      store.exportDocument(),
      FAULT_LAB_IDS.library.sharedTemplateId,
      materials,
      lookup,
      FAULT_LAB_IDS.nodes.templatePump1,
    );
    expect(store.executeMotionCommand(publishPlan2.command()).status).toBe("changed");
    const afterDetachPublish = store.exportDocument();
    expect(
      afterDetachPublish.nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.templatePump1)?.motion
        ?.rotation?.rpm,
    ).toBe(55);
    expect(
      afterDetachPublish.nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.templatePump2)?.motion
        ?.rotation?.rpm,
    ).toBe(48);
    expect(
      afterDetachPublish.nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.presetPump3)?.motion
        ?.rotation?.rpm,
    ).toBe(30);

    // 3. Batch preflight on 4 targets (Q49): 2 compatible, 1 missing field, 1 missing part.
    const batchPlan = planMotionCopy(
      store.exportDocument(),
      FAULT_LAB_IDS.nodes.rotorPump,
      materials,
      lookup,
      { mode: "adapt", merge: "replace" },
    );
    const fourTargets = [
      FAULT_LAB_IDS.nodes.templatePump1,
      FAULT_LAB_IDS.nodes.templatePump2,
      FAULT_LAB_IDS.nodes.missingFieldPump,
      FAULT_LAB_IDS.nodes.missingPartPanel,
    ];
    const targetRows = fourTargets.map((id) => batchPlan.rows.find((r) => r.id === id)!);
    expect(targetRows[0]?.issues).toEqual([]);
    expect(targetRows[1]?.issues).toEqual([]);
    expect(targetRows[2]?.issues).toContainEqual({ code: "missing", detail: "speed" });
    expect(targetRows[3]?.issues).toContainEqual({ code: "part", detail: "impeller" });
    expect(
      store.executeMotionCommand(
        batchPlan.command([FAULT_LAB_IDS.nodes.templatePump1, FAULT_LAB_IDS.nodes.templatePump2]),
      ).status,
    ).toBe("changed");
    expect(
      store.exportDocument().nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.missingFieldPump)
        ?.motion,
    ).toBeUndefined();

    // 4. Publish checks locate intentionally broken binding and clear after repair (Q47 / Q50).
    const beforeFix = checkMotionPublish(store.exportDocument(), { materials, lookup });
    expect(beforeFix.canPublish).toBe(false);
    expect(beforeFix.issues).toContainEqual(
      expect.objectContaining({
        code: "binding",
        severity: "error",
        nodeId: FAULT_LAB_IDS.nodes.brokenBindingNode,
        detail: `${FAULT_LAB_IDS.connections.stationA} / ${FAULT_LAB_IDS.devices.conflictUnit} / ${FAULT_LAB_IDS.brokenField}`,
      }),
    );

    const brokenNode = store
      .exportDocument()
      .nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.brokenBindingNode)!;
    const brokenRule = brokenNode.motion!.styles![0]!;
    expect(
      store.executeMotionCommand(
        createSetStyleRulesCommand(FAULT_LAB_IDS.nodes.brokenBindingNode, [
          {
            id: brokenRule.id,
            name: brokenRule.name,
            enabled: brokenRule.enabled,
            priority: brokenRule.priority,
            fill: brokenRule.fill,
            propertyId: "run",
            equals: true,
            device: {
              connectionId: FAULT_LAB_IDS.connections.stationA,
              deviceId: FAULT_LAB_IDS.devices.conflictUnit,
            },
          },
        ]),
      ).status,
    ).toBe("changed");

    const afterFix = checkMotionPublish(store.exportDocument(), { materials, lookup });
    expect(afterFix.issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(afterFix.canPublish).toBe(true);
  });

  it("mounts bilingual fault-lab controls with milestone jumps, diagnostics single-step locating, publish check jump, Esc exit, and simulated device isolation", async () => {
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
      const located: Array<[string, string]> = [];

      const unmount = mountFaultLabControls(
        root,
        doc,
        (props) => {
          renders.push(props);
          handle.setMode(props.mode);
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
          onLocateField: (id, field) => located.push([id, field]),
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

      // Jump to 4000 ms (missing speed while running) -> simulation badge + single-step locate buttons.
      const btn4000 = document.querySelector<HTMLButtonElement>('button[data-milestone="4000"]')!;
      btn4000.click();
      expect(
        document.querySelector('[data-role="source-badge"]')?.getAttribute("data-source"),
      ).toBe("simulation");
      const diagText =
        document.querySelector('[data-role="fault-lab-diagnostics"]')?.textContent ?? "";
      expect(diagText).toContain("speed");

      const locateParamBtn = document.querySelector<HTMLButtonElement>(
        'button[data-locate="locateInput-parameter"]',
      )!;
      locateParamBtn.click();
      expect(selected).toContain(FAULT_LAB_IDS.nodes.rotorPump);
      expect(located).toContainEqual([FAULT_LAB_IDS.nodes.rotorPump, "parameterField"]);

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
      expect(located.some(([id]) => id === FAULT_LAB_IDS.nodes.brokenBindingNode)).toBe(true);

      // Escape exits simulation back to live.
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      expect(
        document.querySelector('[data-role="source-badge"]')?.getAttribute("data-source"),
      ).toBe("live");
      expect(
        readMotionView(handle, FAULT_LAB_IDS.nodes.rotorPump, lang === "en")?.report.source,
      ).toBe("live");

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
