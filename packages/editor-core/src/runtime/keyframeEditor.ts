import type { DeepReadonly } from "../commands/types";
import {
  cloneSequenceStep,
  curves,
  validEasing,
  type Bezier,
  type Easing,
  type SequenceKey,
  type SequenceStep,
} from "../types/scenario";
import { ease } from "./easing";

export type KeyframeCurveId = keyof typeof curves | "bezier";

export interface KeyframeCurveOption {
  readonly id: KeyframeCurveId;
  readonly labelZh: string;
  readonly labelEn: string;
}

export const DEFAULT_BEZIER_POINTS: Readonly<Bezier> = {
  x1: 0.25,
  y1: 0.1,
  x2: 0.25,
  y2: 1,
};

export const KEYFRAME_CURVE_OPTIONS: readonly KeyframeCurveOption[] = [
  ...(Object.entries(curves) as Array<[keyof typeof curves, string]>).map(([id, labelZh]) => ({
    id,
    labelZh,
    labelEn: id,
  })),
  { id: "bezier", labelZh: "贝塞尔", labelEn: "bezier" },
];

export interface KeyframeDraft {
  readonly at: string;
  readonly value: string;
  readonly curve: KeyframeCurveId;
  readonly x1: string;
  readonly y1: string;
  readonly x2: string;
  readonly y2: string;
}

export type KeyframeValidationResult =
  | { readonly ok: true; readonly key: SequenceKey }
  | { readonly ok: false; readonly error: string };

export function createKeyframeDraft(
  at: number,
  value: number,
  easing: Easing = "linear",
): KeyframeDraft {
  const bezier = typeof easing === "object" ? easing : DEFAULT_BEZIER_POINTS;
  return {
    at: String(at),
    value: String(value),
    curve: typeof easing === "string" ? easing : "bezier",
    x1: String(bezier.x1),
    y1: String(bezier.y1),
    x2: String(bezier.x2),
    y2: String(bezier.y2),
  };
}

export function resolveKeyframeEasing(
  draft: Pick<KeyframeDraft, "curve" | "x1" | "y1" | "x2" | "y2">,
): Easing | undefined {
  const candidate =
    draft.curve === "bezier"
      ? {
          x1: Number(draft.x1),
          y1: Number(draft.y1),
          x2: Number(draft.x2),
          y2: Number(draft.y2),
        }
      : draft.curve;
  return validEasing(candidate) ? candidate : undefined;
}

export function validateKeyframeDraft(
  draft: {
    readonly at: number | string;
    readonly value: number | string;
    readonly curve: KeyframeCurveId;
    readonly x1: number | string;
    readonly y1: number | string;
    readonly x2: number | string;
    readonly y2: number | string;
  },
  duration: number,
  locale: "zh-CN" | "en-US",
): KeyframeValidationResult {
  const zh = locale === "zh-CN";
  const easing = resolveKeyframeEasing({
    curve: draft.curve,
    x1: String(draft.x1),
    y1: String(draft.y1),
    x2: String(draft.x2),
    y2: String(draft.y2),
  });
  if (!easing) {
    return { ok: false, error: "0 ≤ x ≤ 1, −10 ≤ y ≤ 10" };
  }
  const atRaw = String(draft.at).trim();
  const valueRaw = String(draft.value).trim();
  const at = Number(atRaw);
  const value = Number(valueRaw);
  if (
    !atRaw ||
    !valueRaw ||
    !Number.isSafeInteger(at) ||
    at < 0 ||
    at > duration ||
    !Number.isFinite(value)
  ) {
    return {
      ok: false,
      error: `0 – ${duration} ms · ${zh ? "请输入数值" : "Enter a value"}`,
    };
  }
  return { ok: true, key: { at, value, easing } };
}

export function upsertSequenceKeyframe(
  keys: readonly DeepReadonly<SequenceKey>[],
  nextKey: SequenceKey,
): SequenceKey[] {
  const cloned: SequenceKey[] = keys
    .filter((k) => k.at !== nextKey.at)
    .map((k) => ({
      at: k.at,
      value: k.value,
      ...(k.easing !== undefined
        ? { easing: typeof k.easing === "object" ? { ...k.easing } : k.easing }
        : {}),
    }));
  cloned.push({
    at: nextKey.at,
    value: nextKey.value,
    ...(nextKey.easing !== undefined
      ? {
          easing: typeof nextKey.easing === "object" ? { ...nextKey.easing } : nextKey.easing,
        }
      : {}),
  });
  return cloned.sort((a, b) => a.at - b.at);
}

export function deleteSequenceKeyframe(
  keys: readonly DeepReadonly<SequenceKey>[],
  at: number,
): SequenceKey[] {
  return keys
    .filter((k) => k.at !== at)
    .map((k) => ({
      at: k.at,
      value: k.value,
      ...(k.easing !== undefined
        ? { easing: typeof k.easing === "object" ? { ...k.easing } : k.easing }
        : {}),
    }));
}

export function moveSequenceKeyframe(
  keys: readonly DeepReadonly<SequenceKey>[],
  index: number,
  targetAt: number,
  duration: number,
): { readonly at: number; readonly keys: SequenceKey[] } {
  const prev = keys[index - 1]?.at ?? -1;
  const next = keys[index + 1]?.at ?? duration + 1;
  const clamped = Math.min(next - 1, Math.max(prev + 1, Math.round(targetAt)));
  const updated: SequenceKey[] = keys.map((k, idx) => ({
    at: idx === index ? clamped : k.at,
    value: k.value,
    ...(k.easing !== undefined
      ? { easing: typeof k.easing === "object" ? { ...k.easing } : k.easing }
      : {}),
  }));
  return { at: clamped, keys: updated };
}

export function withChannelKeyframes(
  step: DeepReadonly<SequenceStep>,
  channelIndex: number,
  nextKeys: readonly SequenceKey[],
): SequenceStep {
  const cloned = cloneSequenceStep(step);
  const target = cloned.inputs[channelIndex];
  if (!target) return cloned;
  if (nextKeys.length > 0) {
    target.keyframes = nextKeys.map((k) => ({
      at: k.at,
      value: k.value,
      ...(k.easing !== undefined
        ? { easing: typeof k.easing === "object" ? { ...k.easing } : k.easing }
        : {}),
    }));
  } else {
    delete target.keyframes;
  }
  return cloned;
}

export function sampleEasingCurvePoints(easing: Easing | undefined, samples = 100): string {
  if (!easing || samples < 1) return "";
  return Array.from({ length: samples + 1 }, (_, i) => {
    const t = i / samples;
    const x = Math.round(t * 1000) / 10;
    const y = Math.round((100 - 100 * ease(easing, t)) * 10) / 10;
    return `${x},${y}`;
  }).join(" ");
}

export function computeKeyframeCycleTime(
  position: number,
  trackStart: number,
  trackEnd: number,
  duration: number,
): { readonly cycleStart: number; readonly localMs: number } {
  const elapsed = Math.round(Math.max(0, position - trackStart));
  const localMs = position >= trackEnd ? duration : elapsed % duration;
  // Earlier cycle boundaries already show the next initial value.
  return {
    cycleStart: trackEnd - duration,
    localMs,
  };
}
