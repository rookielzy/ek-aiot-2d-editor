import type { DeepReadonly, ReadonlyEditorDocument } from "../commands/types";
import { createPlaybackClock } from "../stage/createStage/playbackClock";
import { cloneSequenceStep, type SequenceStep } from "../types/scenario";
import { planSequence } from "./sequence";
import { simulationLabels } from "./simulation";

export type TimelineLocale = "zh-CN" | "en-US";
export type TimelineHandleKind = "move" | "start" | "end";

export interface TimelineTrack {
  readonly id: string;
  readonly name: string;
  readonly start: number;
  readonly end: number;
  readonly step: DeepReadonly<SequenceStep>;
  readonly numericChannelIndices: readonly number[];
}

export interface TimelineLayout {
  readonly tracks: readonly TimelineTrack[];
  readonly duration: number;
  readonly starts: ReadonlyMap<string, number>;
}

export interface TimelineGroupSummary {
  readonly id: string;
  readonly label: string;
}

export interface TimelineTreeItem {
  readonly id: string;
  readonly name: string;
  readonly groupIds: readonly string[];
  readonly pathLabel: string;
  readonly dependencyLabel: string;
}

export interface TimelineGroupsProjection {
  readonly groups: readonly TimelineGroupSummary[];
  readonly items: readonly TimelineTreeItem[];
}

export interface TimelineRulerProjection {
  readonly width: number;
  readonly ticks: readonly number[];
}

export interface TimelineStepAdvanceResult {
  readonly position: number;
  readonly reachedEnd: boolean;
}

export const TIMELINE_MIN_SCALE = 0.0125;
export const TIMELINE_MAX_SCALE = 2;
export const TIMELINE_DEFAULT_SCALE = 0.1;

export function createTimelinePlaybackClock(advance: (seconds: number) => void) {
  return createPlaybackClock(advance);
}

export function layoutTimeline(doc: ReadonlyEditorDocument): TimelineLayout | null {
  const plan = planSequence(doc);
  if (plan.error || !plan.duration || !Number.isFinite(plan.duration) || plan.issues.length) {
    return null;
  }
  const tracks: TimelineTrack[] = doc.nodes.flatMap(({ id, name, sequence }) => {
    if (!sequence) return [];
    const start = plan.starts.get(id);
    if (start === undefined) return [];
    const numericChannelIndices = sequence.inputs.flatMap((input, index) =>
      input.kind === "number" ? [index] : [],
    );
    return [
      {
        id,
        name,
        start,
        end: start + sequence.duration * (sequence.cycles ?? 1),
        step: sequence,
        numericChannelIndices,
      },
    ];
  });
  return { tracks, duration: plan.duration, starts: plan.starts };
}

export function retimeTimelineTrack(
  track: Pick<TimelineTrack, "step">,
  handle: TimelineHandleKind,
  deltaMs: number,
): SequenceStep {
  const step = cloneSequenceStep(track.step);
  const minimum = Math.max(
    1,
    ...step.inputs.map((input) => input.keyframes?.[input.keyframes.length - 1]?.at ?? 0),
  );
  const count = step.cycles ?? 1;
  const delay = step.delay ?? 0;
  if (handle === "end") {
    step.duration = Math.max(minimum, step.duration + Math.round(deltaMs / count));
    return step;
  }
  if (step.relation === "same") return step;
  let effectiveDelta = deltaMs;
  if (handle === "start") {
    const cyclesDelta = Math.min(
      step.duration - minimum,
      Math.max(-Math.floor(delay / count), Math.round(deltaMs / count)),
    );
    step.duration -= cyclesDelta;
    effectiveDelta = cyclesDelta * count;
  }
  const nextDelay = Math.max(0, delay + effectiveDelta);
  if (nextDelay === 0) delete step.delay;
  else step.delay = nextDelay;
  return step;
}

export function snapTimelineDelta(
  boundMs: number,
  rawOffsetPx: number,
  scale: number,
  snap: boolean,
  snapPoints: readonly number[],
): number {
  if (Math.abs(rawOffsetPx) < 2) return 0;
  const raw = boundMs + Math.round(rawOffsetPx / scale);
  if (!snap) return raw - boundMs;
  let closest = Math.round(raw / 100) * 100;
  for (const point of snapPoints) {
    if (Math.abs(point - raw) < Math.abs(closest - raw)) closest = point;
  }
  return closest - boundMs;
}

export function filterVisibleTimelineStarts(
  starts: ReadonlyMap<string, number>,
  muted: ReadonlySet<string>,
  solo: ReadonlySet<string>,
): Map<string, number> {
  return new Map([...starts].filter(([id]) => !muted.has(id) && (solo.size === 0 || solo.has(id))));
}

export function computeTimelineRulerTicks(
  duration: number,
  scale: number,
): TimelineRulerProjection {
  const width = Math.max(300, duration * scale + 150);
  const interval = (Math.max(1, Math.ceil(width / 50000)) * 100) / scale;
  const ticks: number[] = [];
  for (let at = 0; at * scale < width; at += interval) {
    ticks.push(Math.round(at));
  }
  return { width, ticks };
}

export function advanceTimelinePosition(
  position: number,
  elapsedMs: number,
  duration: number,
  loop: boolean,
  loopStart: number,
  loopEnd?: number,
): TimelineStepAdvanceResult {
  const next = position + elapsedMs;
  const end = Math.min(loopEnd ?? duration, duration);
  if (loop && loopStart < end && next >= end) {
    return {
      position: loopStart + ((next - loopStart) % (end - loopStart)),
      reachedEnd: false,
    };
  }
  if (next >= duration) {
    return {
      position: duration,
      reachedEnd: true,
    };
  }
  return {
    position: Math.max(0, next),
    reachedEnd: false,
  };
}

export function buildTimelineGroups(
  doc: ReadonlyEditorDocument,
  locale: TimelineLocale,
): TimelineGroupsProjection {
  const zh = locale === "zh-CN";
  const labels = simulationLabels[locale];
  const groupNumbers = new Map<string, number>();
  const groupName = (id: string) => (zh ? "组 " : "Group ") + String(groupNumbers.get(id)!);
  const items: TimelineTreeItem[] = [];

  for (const { id, name, sequence } of doc.nodes) {
    if (!sequence) continue;
    const groupIds = sequence.groups ?? [];
    for (const key of groupIds) {
      if (!groupNumbers.has(key)) groupNumbers.set(key, groupNumbers.size + 1);
    }
    const relation = sequence.relation;
    const wait = relation
      ? [
          labels[relation === "start" ? "afterStart" : relation],
          sequence.threshold ?? sequence.signal,
          sequence.after,
        ]
      : [labels.root];
    items.push({
      id,
      name: name || id,
      groupIds: [...groupIds],
      pathLabel: [...groupIds.map(groupName), id].join(" › "),
      dependencyLabel: wait.filter(Boolean).join(" "),
    });
  }

  const groups: TimelineGroupSummary[] = [...groupNumbers.keys()].map((id) => ({
    id,
    label: groupName(id),
  }));

  return { groups, items };
}
