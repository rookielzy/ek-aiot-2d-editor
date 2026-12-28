import type { ReadonlyEditorDocument } from "../commands/types";
import { sequenceRelations, validSequenceStep, type SequenceStep } from "../types/scenario";
import { sequenceTargets } from "./sequence";
import type { SimulationRow } from "./simulation";

export type SequenceRelationKind = (typeof sequenceRelations)[number]["name"];

export interface SequenceStepDraft {
  nodeId: string;
  after: string;
  relation: SequenceRelationKind;
  delay: number;
  duration: number;
  repeats: number;
  progress: number;
  cycles: number;
  signal: string;
  timeoutMs: number;
  onTimeout: "stop" | "continue";
}

export interface SequenceDraftVisibility {
  relationEnabled: boolean;
  delayEnabled: boolean;
  showProgress: boolean;
  showCycles: boolean;
  showSignal: boolean;
  showTimeout: boolean;
  showOnTimeout: boolean;
}

export interface SequenceAfterOption {
  id: string;
  name: string;
  missing: boolean;
}

export interface SequenceStepDraftModel {
  draft: SequenceStepDraft;
  afterOptions: readonly SequenceAfterOption[];
  hasStep: boolean;
  visibility: SequenceDraftVisibility;
  existingInputsSummary: string;
}

export type SequenceStepBuildError =
  | { code: "missing_inputs" }
  | { code: "invalid_duration" }
  | { code: "invalid_delay" }
  | { code: "invalid_repeats" }
  | { code: "invalid_threshold" }
  | { code: "missing_signal" }
  | { code: "invalid_timeout" }
  | { code: "keyframe_exceeds_duration"; minDuration: number }
  | { code: "invalid_step" };

export type BuildSequenceStepResult =
  | { ok: true; step: SequenceStep }
  | { ok: false; error: SequenceStepBuildError };

export function resolveSequenceDraftVisibility(
  draft: Pick<SequenceStepDraft, "after" | "relation" | "timeoutMs">,
): SequenceDraftVisibility {
  const hasAfter = Boolean(draft.after);
  const mode = hasAfter ? draft.relation : "";
  const config = sequenceRelations.find((item) => item.name === mode);
  const showTimeout = Boolean(config?.timeout);
  return {
    relationEnabled: hasAfter,
    delayEnabled: !(hasAfter && draft.relation === "same"),
    showProgress: mode === "progress",
    showCycles: mode === "cycles",
    showSignal: config?.field === "signal",
    showTimeout,
    showOnTimeout: showTimeout && draft.timeoutMs > 0,
  };
}

export function createSequenceStepDraft(
  doc: ReadonlyEditorDocument,
  nodeId: string,
  rows: SimulationRow[] = [],
): SequenceStepDraftModel {
  const targets = sequenceTargets(doc, rows);
  const current = targets.find((target) => target.id === nodeId);
  const step = current?.step;

  const afterOptions: SequenceAfterOption[] = targets
    .filter((item) => item.id !== nodeId && Boolean(item.step))
    .map((item) => ({ id: item.id, name: item.name, missing: false }));

  if (step?.after && !afterOptions.some((option) => option.id === step.after)) {
    afterOptions.push({ id: step.after, name: step.after, missing: true });
  }

  const draft: SequenceStepDraft = {
    nodeId,
    after: step?.after ?? "",
    relation: step?.relation ?? "same",
    delay: step?.delay ?? 0,
    duration: step?.duration ?? 1000,
    repeats: step?.cycles ?? 1,
    progress: step?.relation === "progress" && step.threshold !== undefined ? step.threshold : 50,
    cycles: step?.relation === "cycles" && step.threshold !== undefined ? step.threshold : 1,
    signal: step?.signal ?? "",
    timeoutMs: step?.timeoutMs ?? 0,
    onTimeout: step?.onTimeout ?? "stop",
  };

  return {
    draft,
    afterOptions,
    hasStep: Boolean(step),
    visibility: resolveSequenceDraftVisibility(draft),
    existingInputsSummary:
      step?.inputs.map((input) => `${input.propertyId} = ${String(input.value)}`).join(", ") ?? "",
  };
}

export function buildSequenceStep(
  doc: ReadonlyEditorDocument,
  draft: SequenceStepDraft,
  options: { keepExistingInputs: boolean; rows?: SimulationRow[] },
): BuildSequenceStepResult {
  const visibility = resolveSequenceDraftVisibility(draft);
  if (!Number.isSafeInteger(draft.duration) || draft.duration < 1) {
    return { ok: false, error: { code: "invalid_duration" } };
  }
  if (visibility.delayEnabled && (!Number.isSafeInteger(draft.delay) || draft.delay < 0)) {
    return { ok: false, error: { code: "invalid_delay" } };
  }
  if (!Number.isSafeInteger(draft.repeats) || draft.repeats < 0) {
    return { ok: false, error: { code: "invalid_repeats" } };
  }
  if (
    visibility.showProgress &&
    (!Number.isSafeInteger(draft.progress) || draft.progress < 1 || draft.progress > 100)
  ) {
    return { ok: false, error: { code: "invalid_threshold" } };
  }
  if (visibility.showCycles && (!Number.isSafeInteger(draft.cycles) || draft.cycles < 1)) {
    return { ok: false, error: { code: "invalid_threshold" } };
  }
  if (visibility.showSignal && !draft.signal.trim()) {
    return { ok: false, error: { code: "missing_signal" } };
  }
  if (visibility.showTimeout && (!Number.isSafeInteger(draft.timeoutMs) || draft.timeoutMs < 0)) {
    return { ok: false, error: { code: "invalid_timeout" } };
  }

  const current = sequenceTargets(doc, options.rows ?? []).find(
    (target) => target.id === draft.nodeId,
  );
  const rawInputs = options.keepExistingInputs ? current?.step?.inputs : current?.inputs;
  if (!rawInputs?.length) {
    return { ok: false, error: { code: "missing_inputs" } };
  }

  const step: SequenceStep = {
    ...(current?.step?.groups ? { groups: [...current.step.groups] } : {}),
    duration: draft.duration,
    inputs: rawInputs.map(({ connectionId, deviceId, propertyId, kind, value }) => ({
      connectionId,
      deviceId,
      propertyId,
      kind,
      value,
    })),
  };

  for (const input of step.inputs) {
    const prior = current?.step?.inputs.find(
      (candidate) =>
        candidate.connectionId === input.connectionId &&
        candidate.deviceId === input.deviceId &&
        candidate.propertyId === input.propertyId,
    );
    if (prior?.keyframes && input.kind === "number") {
      const lastAt = prior.keyframes[prior.keyframes.length - 1]!.at;
      if (lastAt > step.duration) {
        return {
          ok: false,
          error: { code: "keyframe_exceeds_duration", minDuration: lastAt },
        };
      }
      input.keyframes = prior.keyframes.map((keyframe) => ({
        ...keyframe,
        ...(typeof keyframe.easing === "object" ? { easing: { ...keyframe.easing } } : {}),
      }));
    }
  }

  if (draft.repeats !== 1) step.cycles = draft.repeats;
  if (draft.after) {
    step.after = draft.after;
    step.relation = sequenceRelations.find((item) => item.name === draft.relation)?.name;
    if (visibility.showProgress) step.threshold = draft.progress;
    if (visibility.showCycles) step.threshold = draft.cycles;
    if (visibility.showSignal) step.signal = draft.signal.trim();
    if (visibility.showTimeout && draft.timeoutMs > 0) {
      step.timeoutMs = draft.timeoutMs;
      step.onTimeout = draft.onTimeout;
    }
  }
  if (visibility.delayEnabled && draft.delay > 0) {
    step.delay = draft.delay;
  }

  if (!validSequenceStep(step)) {
    return { ok: false, error: { code: "invalid_step" } };
  }
  return { ok: true, step };
}

export function formatSequenceStepError(
  error: SequenceStepBuildError,
  labels: { readonly input: string; readonly signal: string; readonly timeError: string },
): string {
  if (error.code === "missing_inputs") return labels.input;
  if (error.code === "keyframe_exceeds_duration") {
    return `${labels.timeError} ≥ ${error.minDuration} ms`;
  }
  if (error.code === "missing_signal") return labels.signal;
  return labels.timeError;
}
