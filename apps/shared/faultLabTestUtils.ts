import {
  applyStageBindingValues,
  createScenarioPlayer,
  EditorMode,
  observeMotion,
  projectDataSourceRuntimeValues,
  type BindingValues,
  type EditorDocument,
  type InspectorView,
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
import { FAULT_LAB_IDS, FAULT_LAB_MILESTONES_MS } from "./faultLab";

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

export function readMotionView(
  handle: StageHandle,
  nodeId: string,
  en = false,
): InspectorView | undefined {
  let captured: InspectorView | undefined;
  const stop = observeMotion(handle, nodeId, en, (view) => {
    captured = view;
  });
  stop();
  return captured;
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

  const rotorView = readMotionView(handle, ids.rotorPump, en);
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
): {
  readonly playbackByTime: ReadonlyMap<number, FaultLabStageSnapshot>;
  readonly forwardSeekByTime: ReadonlyMap<number, FaultLabStageSnapshot>;
  readonly reverseSeekByTime: ReadonlyMap<number, FaultLabStageSnapshot>;
} {
  handle.setMode(EditorMode.PREVIEW);
  const clock = createManualRafClock();
  const playbackByTime = new Map<number, FaultLabStageSnapshot>();
  const forwardSeekByTime = new Map<number, FaultLabStageSnapshot>();
  const reverseSeekByTime = new Map<number, FaultLabStageSnapshot>();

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
    clock.restore();
  }

  return { playbackByTime, forwardSeekByTime, reverseSeekByTime };
}
