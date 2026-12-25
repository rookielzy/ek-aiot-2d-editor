import {
  applyStageBindingValues,
  checkMotionPublish,
  createRuntimeProjector,
  createScenarioPlayer,
  createSetRotationRuleCommand,
  createSetStyleRulesCommand,
  detachMotionTemplate,
  EditorMode,
  motionReferences,
  planMotionCopy,
  planMotionEntry,
  projectDataSourceRuntimeValues,
  type BindingValues,
  type DocumentCommand,
  type EditorDocument,
  type MaterialItem,
  type MotionReport,
  type ScopedBindingValue,
  type SimulationScenario,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";
import {
  createDemoStage,
  findKonvaChildren,
  readKonvaFill,
  readKonvaRotation,
  readKonvaStroke,
  readKonvaText,
  roundToMicro,
} from "./demoStageTestUtils";
import type { DemoLocale } from "./demoControls";
import {
  createFaultLabDeviceLookup,
  FAULT_LAB_IDS,
  FAULT_LAB_MILESTONES_MS,
  faultLabFrames,
  readSingleShotMotionView,
} from "./faultLab";

export interface ManualRafClock {
  readonly pendingCount: () => number;
  readonly advanceTo: (nowMs: number) => void;
  readonly restore: () => void;
}

/**
 * Deterministic fixed-clock rAF driver for replay and smooth-transition tests.
 */
export function createManualRafClock(): ManualRafClock {
  const callbacks = new Map<number, FrameRequestCallback>();
  let nextId = 1;
  const origRaf = window.requestAnimationFrame;
  const origCancel = window.cancelAnimationFrame;

  window.requestAnimationFrame = (cb: FrameRequestCallback): number => {
    const id = nextId++;
    callbacks.set(id, cb);
    return id;
  };
  window.cancelAnimationFrame = (id: number): void => {
    callbacks.delete(id);
  };

  return {
    pendingCount: () => callbacks.size,
    advanceTo(nowMs: number) {
      const batch = [...callbacks.entries()];
      callbacks.clear();
      for (const [, cb] of batch) {
        cb(nowMs);
      }
    },
    restore() {
      callbacks.clear();
      window.requestAnimationFrame = origRaf;
      window.cancelAnimationFrame = origCancel;
    },
  };
}

export function createFaultLabStage(
  materials: readonly MaterialItem[],
  doc: EditorDocument,
  locale: DemoLocale = "zh-CN",
): { handle: StageHandle; container: HTMLDivElement } {
  const result = createDemoStage(materials, doc, locale);
  result.handle.setMotionSources?.({
    bindings: doc.dataSources.bindings,
    canRead: () => true,
  });
  return result;
}

export function applyFaultLabLiveSnapshot(
  handle: StageHandle,
  doc: EditorDocument,
  options: {
    hostBindingValues?: BindingValues;
    hostScopedBindingValues?: readonly ScopedBindingValue[];
    now?: number;
    canRead?: (nodeId: string, propertyId: string) => boolean;
  },
) {
  const projected = projectDataSourceRuntimeValues({
    snapshot: { nodes: doc.nodes, dataSources: doc.dataSources },
    hostBindingValues: options.hostBindingValues,
    hostScopedBindingValues: options.hostScopedBindingValues,
    now: options.now,
  });
  handle.setMotionSources?.({
    bindings: doc.dataSources.bindings,
    readings: projected.readingDiagnostics,
    canRead: options.canRead
      ? (nodeId, propertyId) => options.canRead!(nodeId, propertyId)
      : () => true,
  });
  applyStageBindingValues(handle, projected);
  return projected;
}

export interface FaultLabStageSnapshot {
  readonly stationAText: string | undefined;
  readonly stationAFill: string | undefined;
  readonly stationBText: string | undefined;
  readonly stationBFill: string | undefined;
  readonly conflictFill: string | undefined;
  readonly conflictStroke: string | undefined;
  readonly conflictBadge: string | undefined;
  readonly valveAngle: number | undefined;
  readonly valveReadout: string | undefined;
  readonly valveText: string | undefined;
  readonly rotorAngle: number | undefined;
  readonly rotorFeedback: string | undefined;
  readonly rotorSpeedText: string | undefined;
  readonly rotorReport: MotionReport | undefined;
  readonly conflictReport: MotionReport | undefined;
  readonly rotorExplanation: string | undefined;
  readonly rotorLinkFields: readonly string[];
}

function readNodeMeasurementText(
  handle: StageHandle,
  nodeId: string,
  bindingId: string,
): string | undefined {
  const group = findKonvaChildren(handle.stage, `#${nodeId}`)[0];
  const texts = findKonvaChildren(group, "Text");
  const match = texts.find((node) => node.id() === bindingId) ?? texts[0];
  return readKonvaText(match);
}

export function readFaultLabStageSnapshot(handle: StageHandle, en = false): FaultLabStageSnapshot {
  const { stage } = handle;
  const ids = FAULT_LAB_IDS.nodes;

  const stationAGroup = findKonvaChildren(stage, `#${ids.stationAP01}`)[0];
  const stationBGroup = findKonvaChildren(stage, `#${ids.stationBP01}`)[0];
  const conflictGroup = findKonvaChildren(stage, `#${ids.conflictUnit}`)[0];
  const valveGroup = findKonvaChildren(stage, `#${ids.valve}`)[0];
  const rotorGroup = findKonvaChildren(stage, `#${ids.rotorPump}`)[0];

  const valveRot = readKonvaRotation(findKonvaChildren(valveGroup, ".valve-handle")[0]);
  const rotorRot = readKonvaRotation(findKonvaChildren(rotorGroup, ".pump-impeller")[0]);

  const rotorView = readSingleShotMotionView(handle, ids.rotorPump, en);
  const conflictReport = handle.inspectMotion?.(ids.conflictUnit);

  return {
    stationAText: readNodeMeasurementText(handle, ids.stationAP01, "bind-a-temp"),
    stationAFill: readKonvaFill(findKonvaChildren(stationAGroup, "Rect")[0]),
    stationBText: readNodeMeasurementText(handle, ids.stationBP01, "bind-b-temp"),
    stationBFill: readKonvaFill(findKonvaChildren(stationBGroup, "Rect")[0]),
    conflictFill: readKonvaFill(findKonvaChildren(conflictGroup, "Rect")[0]),
    conflictStroke: readKonvaStroke(findKonvaChildren(conflictGroup, "Rect")[0]),
    conflictBadge: readKonvaText(findKonvaChildren(conflictGroup, ".style-feedback")[0]),
    valveAngle: valveRot === undefined ? undefined : roundToMicro(valveRot),
    valveReadout: readKonvaText(findKonvaChildren(valveGroup, ".rotation-feedback")[0]),
    valveText: readNodeMeasurementText(handle, ids.valve, "bind-valve-opening"),
    rotorAngle: rotorRot === undefined ? undefined : roundToMicro(rotorRot),
    rotorFeedback: readKonvaText(findKonvaChildren(rotorGroup, ".rotation-feedback")[0]),
    rotorSpeedText: readNodeMeasurementText(handle, ids.rotorPump, "bind-rotor-speed"),
    rotorReport: rotorView?.report,
    conflictReport,
    rotorExplanation: rotorView?.text,
    rotorLinkFields: rotorView?.links.map((link) => link.field) ?? [],
  };
}

function assertCondition(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`FaultLab assertion failed: ${message}`);
  }
}

export interface FaultLabPlaybackParityResult {
  readonly playbackByTime: ReadonlyMap<number, FaultLabStageSnapshot>;
  readonly forwardSeekByTime: ReadonlyMap<number, FaultLabStageSnapshot>;
  readonly reverseSeekByTime: ReadonlyMap<number, FaultLabStageSnapshot>;
  readonly pendingAfterStop: number;
  readonly pendingAfterClose: number;
}

/**
 * Plays through the full scenario on a deterministic fixed-clock rAF timeline, then
 * scrubs forward and backward to every milestone so callers can assert strict parity
 * between continuous playback and direct scrubbing.
 */
export function runFaultLabPlaybackVsSeekParity(
  handle: StageHandle,
  doc: EditorDocument,
  scenario: SimulationScenario,
  milestones: readonly number[] = FAULT_LAB_MILESTONES_MS,
): FaultLabPlaybackParityResult {
  handle.setMode(EditorMode.PREVIEW);
  const clock = createManualRafClock();
  const playbackByTime = new Map<number, FaultLabStageSnapshot>();
  const forwardSeekByTime = new Map<number, FaultLabStageSnapshot>();
  const reverseSeekByTime = new Map<number, FaultLabStageSnapshot>();
  let pendingAfterStop = -1;
  let pendingAfterClose = -1;

  const player = createScenarioPlayer(
    () => handle,
    () => undefined,
  );
  try {
    player.load({ nodes: doc.nodes, dataSources: doc.dataSources }, scenario);
    player.play();

    // Seed playbackClock baseline at t = 0 ms, then advance cleanly across all milestones.
    clock.advanceTo(0);
    let current = 0;
    for (const target of milestones) {
      while (current < target) {
        current = Math.min(target, current + 100);
        clock.advanceTo(current);
      }
      playbackByTime.set(target, readFaultLabStageSnapshot(handle));
    }
    player.stopClock();
    pendingAfterStop = clock.pendingCount();

    // Direct forward seek
    for (const target of milestones) {
      player.seek(target);
      forwardSeekByTime.set(target, readFaultLabStageSnapshot(handle));
    }

    // Direct reverse seek (proves scrubbing backward rebuilds exact state & diagnostics)
    for (let i = milestones.length - 1; i >= 0; i--) {
      const target = milestones[i]!;
      player.seek(target);
      reverseSeekByTime.set(target, readFaultLabStageSnapshot(handle));
    }
  } finally {
    player.close();
    pendingAfterClose = clock.pendingCount();
    clock.restore();
  }

  return {
    playbackByTime,
    forwardSeekByTime,
    reverseSeekByTime,
    pendingAfterStop,
    pendingAfterClose,
  };
}

/**
 * Shared verification helper exercising same-name device isolation, explicit null non-fallback,
 * flat-only ambiguity, late packet rejection, expired reading on Stage, and live pause on Stage
 * (Q20 / Q69 / Scenario C) identically across Vue and React shells.
 */
export function assertFaultLabIsolationExpiredAndPaused(
  handle: StageHandle,
  doc: EditorDocument,
): void {
  handle.setMode(EditorMode.DISPLAY);

  // 1. Station A = 35, Station B = 85, flat = 50, threshold = 80 -> only Station B overtemp.
  const iso = applyFaultLabLiveSnapshot(handle, doc, {
    hostBindingValues: faultLabFrames.isolatedConflict.flatValues,
    hostScopedBindingValues: faultLabFrames.isolatedConflict.scopedValues,
  });
  assertCondition(
    JSON.stringify(iso.ambiguousBindingKeys) ===
      JSON.stringify([{ key: "P-01:temperature", connectionIds: ["station-a", "station-b"] }]),
    "expected P-01:temperature to be flagged ambiguous across station-a and station-b",
  );
  const snap1 = readFaultLabStageSnapshot(handle);
  assertCondition(snap1.stationAText?.includes("35.0"), "station A text should show 35.0");
  assertCondition(snap1.stationAFill === "#dcfce7", "station A fill should be normal green");
  assertCondition(snap1.stationBText?.includes("85.0"), "station B text should show 85.0");
  assertCondition(snap1.stationBFill === "#f97316", "station B fill should be overtemp orange");
  assertCondition(
    handle.inspectMotion?.(FAULT_LAB_IDS.nodes.stationBP01)?.styles.find((s) => s.id === "overtemp")
      ?.status === "active",
    "station B overtemp rule should be active",
  );
  assertCondition(
    handle.inspectMotion?.(FAULT_LAB_IDS.nodes.stationAP01)?.styles.find((s) => s.id === "overtemp")
      ?.status === "unmatched",
    "station A overtemp rule should be unmatched",
  );

  // 2. Station B explicitly reports null while flat 50 is still present -> must NOT fall back to 50.
  applyFaultLabLiveSnapshot(handle, doc, {
    hostBindingValues: faultLabFrames.stationBEmptyFaultCleared.flatValues,
    hostScopedBindingValues: faultLabFrames.stationBEmptyFaultCleared.scopedValues,
  });
  const snap2 = readFaultLabStageSnapshot(handle);
  assertCondition(snap2.stationAText?.includes("35.0"), "station A should remain 35.0");
  assertCondition(snap2.stationAFill === "#dcfce7", "station A fill should remain green");
  assertCondition(
    Boolean(snap2.stationBText?.includes("--") && !snap2.stationBText.includes("50")),
    "station B explicit null must render -- and not borrow flat 50",
  );
  assertCondition(snap2.stationBFill === "#f8fafc", "station B fill should restore to default");
  const stationBReport2 = handle.inspectMotion?.(FAULT_LAB_IDS.nodes.stationBP01);
  assertCondition(
    stationBReport2?.styles.find((s) => s.id === "overtemp")?.field.quality === "empty",
    "station B overtemp field quality should be empty",
  );
  assertCondition(
    stationBReport2?.styles.find((s) => s.id === "normal-temp")?.status === "degraded",
    "station B normal-temp status should be degraded on null",
  );

  // 3. Flat 50 only (no scoped readings for P-01) -> flagged ambiguous, neither station borrows 50.
  const ambig = applyFaultLabLiveSnapshot(handle, doc, {
    hostBindingValues: faultLabFrames.ambiguousFlatOnly.flatValues,
    hostScopedBindingValues: faultLabFrames.ambiguousFlatOnly.scopedValues,
  });
  assertCondition(
    JSON.stringify(ambig.ambiguousBindingKeys) ===
      JSON.stringify([{ key: "P-01:temperature", connectionIds: ["station-a", "station-b"] }]),
    "flat-only reading must flag P-01:temperature as ambiguous",
  );
  const tempDiags = ambig.readingDiagnostics.filter((d) => d.propertyId === "temperature");
  assertCondition(
    tempDiags.length === 2 && tempDiags.every((d) => d.status === "ambiguous"),
    "both station temperature diagnostics must be ambiguous",
  );
  const snap3 = readFaultLabStageSnapshot(handle);
  assertCondition(
    Boolean(snap3.stationAText?.includes("--") && snap3.stationBText?.includes("--")),
    "neither station may borrow flat 50 when ambiguous",
  );

  // 4. Expired reading on Stage (Q20): distinct from stopped/offline.
  applyFaultLabLiveSnapshot(handle, doc, {
    hostBindingValues: faultLabFrames.pumpExpired.flatValues,
    hostScopedBindingValues: faultLabFrames.pumpExpired.scopedValues,
    now: 1_700_000_000_600,
  });
  const expiredSnap = readFaultLabStageSnapshot(handle);
  assertCondition(
    Boolean(
      expiredSnap.rotorFeedback?.includes("过期") && !expiredSnap.rotorFeedback.includes("离线"),
    ),
    `expired pump feedback should show 过期 instead of 离线, got: ${expiredSnap.rotorFeedback}`,
  );
  assertCondition(
    expiredSnap.rotorReport?.rotation?.status === "degraded" &&
      expiredSnap.rotorReport.rotation.feedbackIssue === "expired",
    "expired pump report must show degraded + feedbackIssue expired",
  );
  assertCondition(
    expiredSnap.rotorLinkFields.includes("feedback-expired"),
    "expired pump report must include feedback-expired locate link",
  );

  // 5. Paused viewer on Stage (Q20 / Q29): rotation pauses while live status/fault updates still arrive.
  const clock = createManualRafClock();
  try {
    applyFaultLabLiveSnapshot(handle, doc, {
      hostBindingValues: faultLabFrames.isolatedConflict.flatValues,
      hostScopedBindingValues: faultLabFrames.isolatedConflict.scopedValues,
    });
    handle.setMotionPaused(true);
    const pausedBefore = readFaultLabStageSnapshot(handle);
    assertCondition(
      pausedBefore.rotorReport?.paused === true &&
        pausedBefore.rotorReport.rotation?.playback === "paused",
      "paused viewer must report paused playback",
    );
    clock.advanceTo(0);
    clock.advanceTo(500);
    applyFaultLabLiveSnapshot(handle, doc, {
      hostBindingValues: faultLabFrames.stationBEmptyFaultCleared.flatValues,
      hostScopedBindingValues: faultLabFrames.stationBEmptyFaultCleared.scopedValues,
    });
    const pausedAfter = readFaultLabStageSnapshot(handle);
    assertCondition(
      pausedAfter.rotorAngle === pausedBefore.rotorAngle,
      "paused viewer must freeze impeller angle",
    );
    assertCondition(
      pausedAfter.conflictFill === "#f97316",
      "paused viewer must still reflect live fault clearing",
    );
    handle.setMotionPaused(false);
  } finally {
    clock.restore();
  }

  // 6. Authoritative source & late packet rejection by sequence via createRuntimeProjector.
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
  assertCondition(
    p1.nodeBindingValues[FAULT_LAB_IDS.nodes.stationBP01]?.temperature === 88,
    "authoritative host reading should project 88",
  );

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
  assertCondition(
    p2.nodeBindingValues[FAULT_LAB_IDS.nodes.stationBP01]?.temperature === 88,
    "late sequence packet must be ignored and keep 88",
  );
  assertCondition(
    p2.readingDiagnostics.find(
      (d) =>
        d.connectionId === FAULT_LAB_IDS.connections.stationB && d.propertyId === "temperature",
    )?.rejected === "late",
    "late sequence packet must be marked rejected: late",
  );
}

export interface FaultLabCommandShellAdapter {
  readonly exportDocument: () => EditorDocument;
  readonly execute: (command: DocumentCommand) => { status: string };
}

/**
 * Shared verification helper exercising independent preset vs shared template sync, detach + re-publish,
 * 4-target batch preflight, and publish-check broken binding locate + repair identically across
 * Vue store and React controller (Q12 / Q47 / Q49 / Q50).
 */
export function assertFaultLabTemplatePresetAndPublishChecks(
  shell: FaultLabCommandShellAdapter,
  materials: readonly MaterialItem[],
): void {
  const lookup = createFaultLabDeviceLookup();

  const refs = motionReferences(shell.exportDocument());
  assertCondition(
    JSON.stringify(refs.map((r) => [r.nodeId, r.status])) ===
      JSON.stringify([
        [FAULT_LAB_IDS.nodes.templatePump1, "linked"],
        [FAULT_LAB_IDS.nodes.templatePump2, "linked"],
      ]),
    "only templatePump1 and templatePump2 should initially link to shared template",
  );

  const p1 = shell.exportDocument().nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.templatePump1)!;
  assertCondition(
    shell.execute(
      createSetRotationRuleCommand(FAULT_LAB_IDS.nodes.templatePump1, {
        ...p1.motion!.rotation!,
        rpm: 48,
        direction: "counterclockwise",
      }),
    ).status === "changed",
    "updating templatePump1 rotation should succeed",
  );
  const publishPlan = planMotionEntry(
    shell.exportDocument(),
    FAULT_LAB_IDS.library.sharedTemplateId,
    materials,
    lookup,
    FAULT_LAB_IDS.nodes.templatePump1,
  );
  assertCondition(
    publishPlan.rows.every((r) => r.issues.length === 0),
    "template publish plan should have zero issues",
  );
  assertCondition(
    shell.execute(publishPlan.command()).status === "changed",
    "template publish command should succeed",
  );

  const afterPublish = shell.exportDocument();
  assertCondition(
    afterPublish.nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.templatePump1)?.motion?.rotation
      ?.rpm === 48 &&
      afterPublish.nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.templatePump2)?.motion?.rotation
        ?.rpm === 48 &&
      afterPublish.nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.templatePump2)?.motion?.rotation
        ?.direction === "counterclockwise",
    "template publish must sync templatePump1 and templatePump2 to 48 rpm counterclockwise",
  );
  assertCondition(
    afterPublish.nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.presetPump3)?.motion?.rotation
      ?.rpm === 30 &&
      afterPublish.nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.presetPump3)?.motion?.rotation
        ?.direction === "clockwise",
    "independent presetPump3 must remain unchanged at 30 rpm clockwise",
  );

  assertCondition(
    shell.execute(detachMotionTemplate(FAULT_LAB_IDS.nodes.templatePump2)).status === "changed",
    "detaching templatePump2 should succeed",
  );
  assertCondition(
    shell.execute(
      createSetRotationRuleCommand(FAULT_LAB_IDS.nodes.templatePump1, {
        ...afterPublish.nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.templatePump1)!.motion!
          .rotation!,
        rpm: 55,
      }),
    ).status === "changed",
    "updating templatePump1 to 55 rpm should succeed",
  );
  const publishPlan2 = planMotionEntry(
    shell.exportDocument(),
    FAULT_LAB_IDS.library.sharedTemplateId,
    materials,
    lookup,
    FAULT_LAB_IDS.nodes.templatePump1,
  );
  assertCondition(
    shell.execute(publishPlan2.command()).status === "changed",
    "second template publish should succeed",
  );
  const afterDetachPublish = shell.exportDocument();
  assertCondition(
    afterDetachPublish.nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.templatePump1)?.motion
      ?.rotation?.rpm === 55 &&
      afterDetachPublish.nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.templatePump2)?.motion
        ?.rotation?.rpm === 48 &&
      afterDetachPublish.nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.presetPump3)?.motion
        ?.rotation?.rpm === 30,
    "detached templatePump2 must stop syncing while templatePump1 updates to 55 rpm",
  );

  const batchPlan = planMotionCopy(
    shell.exportDocument(),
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
  assertCondition(
    targetRows[0]?.issues.length === 0 && targetRows[1]?.issues.length === 0,
    "first two pumps must preflight cleanly",
  );
  assertCondition(
    Boolean(targetRows[2]?.issues.some((i) => i.code === "missing" && i.detail === "speed")),
    "missingFieldPump must report missing speed field",
  );
  assertCondition(
    Boolean(targetRows[3]?.issues.some((i) => i.code === "part" && i.detail === "impeller")),
    "missingPartPanel must report missing impeller part",
  );
  assertCondition(
    shell.execute(
      batchPlan.command([FAULT_LAB_IDS.nodes.templatePump1, FAULT_LAB_IDS.nodes.templatePump2]),
    ).status === "changed",
    "applying batch copy to selected compatible pumps should succeed",
  );
  assertCondition(
    shell.exportDocument().nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.missingFieldPump)
      ?.motion === undefined,
    "incompatible missingFieldPump must remain untouched",
  );

  const beforeFix = checkMotionPublish(shell.exportDocument(), { materials, lookup });
  const expectedDetail = `${FAULT_LAB_IDS.connections.stationA} / ${FAULT_LAB_IDS.devices.conflictUnit} / ${FAULT_LAB_IDS.brokenField}`;
  assertCondition(!beforeFix.canPublish, "broken binding must block publish");
  assertCondition(
    beforeFix.issues.some(
      (i) =>
        i.code === "binding" &&
        i.severity === "error" &&
        i.nodeId === FAULT_LAB_IDS.nodes.brokenBindingNode &&
        i.detail === expectedDetail,
    ),
    `publish check must locate broken binding on ${FAULT_LAB_IDS.nodes.brokenBindingNode}`,
  );

  const brokenNode = shell
    .exportDocument()
    .nodes.find((n) => n.id === FAULT_LAB_IDS.nodes.brokenBindingNode)!;
  const brokenRule = brokenNode.motion!.styles![0]!;
  assertCondition(
    shell.execute(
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
    ).status === "changed",
    "repairing broken binding rule should succeed",
  );

  const afterFix = checkMotionPublish(shell.exportDocument(), { materials, lookup });
  assertCondition(
    afterFix.issues.filter((i) => i.severity === "error").length === 0 && afterFix.canPublish,
    "repairing broken binding must clear all publish errors",
  );
}
