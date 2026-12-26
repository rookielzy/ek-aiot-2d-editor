import { createUuid } from "@ek-aiot/uuid";
import type { DeepReadonly, ReadonlyEditorDocument } from "../commands/types";
import { supportsBodyTransform, type NodeInstance } from "../types/schema";
import { isTextNodeType } from "../utils/nodeTypes";
import { validMotionEvents, type MotionEventRule } from "./motionEvents";

export type SceneEventTrigger = "scene-enter" | "scene-exit";
export type SceneEventEffectKind = "transition" | "sweep";
export type SceneTransitionTarget = "body" | "whole" | "text" | "icon";

export interface SceneEventDraft {
  existingId?: string;
  event: SceneEventTrigger;
  effect: SceneEventEffectKind;
  delayMs: number;
  durationMs: number;
  color: string;
  target: SceneTransitionTarget;
  fade: boolean;
  slideX: number;
  slideY: number;
  scale: number;
  angle: number;
  width: number;
  intensity: number;
  intervalMs: number;
  count: number;
  maskLeft: number;
  maskRight: number;
  maskTop: number;
  maskBottom: number;
}

export type SceneEventDraftErrorCode =
  | "rule_limit"
  | "invalid_delay"
  | "invalid_duration"
  | "invalid_color"
  | "invalid_slide"
  | "invalid_scale"
  | "invalid_angle"
  | "invalid_width"
  | "invalid_intensity"
  | "invalid_interval"
  | "invalid_count"
  | "invalid_mask"
  | "invalid_rule";

export type BuildSceneEventRulesResult =
  | { ok: true; rule: MotionEventRule; rules: MotionEventRule[] }
  | { ok: false; errors: readonly SceneEventDraftErrorCode[] };

export function listSceneEditorNodes(
  doc: ReadonlyEditorDocument,
): readonly DeepReadonly<NodeInstance>[] {
  return doc.nodes.filter((node) => supportsBodyTransform(node.type));
}

export function sceneTransitionTargets(node: DeepReadonly<NodeInstance>): SceneTransitionTarget[] {
  const targets: SceneTransitionTarget[] = ["body", "whole"];
  if (isTextNodeType(node.type) || node.businessData.dataBindings.length > 0) {
    targets.push("text");
  }
  if (
    !isTextNodeType(node.type) &&
    node.type !== "rect" &&
    node.type !== "circle" &&
    node.type !== "polygon"
  ) {
    targets.push("icon");
  }
  return targets;
}

export function createSceneEventDraft(
  node: DeepReadonly<NodeInstance>,
  event: SceneEventTrigger,
  effect: SceneEventEffectKind,
): SceneEventDraft {
  const prior = node.motion?.events?.find((rule) => rule.event === event && rule.effect === effect);
  return {
    existingId: prior?.id,
    event,
    effect,
    delayMs: prior?.delayMs ?? 0,
    durationMs: prior?.durationMs ?? 1000,
    color: prior?.color ?? "#ffffff",
    target: prior?.target ?? "body",
    fade: prior?.fade ?? true,
    slideX: prior?.slideX ?? 0,
    slideY: prior?.slideY ?? 0,
    scale: prior?.scale ?? 1,
    angle: prior?.angle ?? 0,
    width: prior?.width ?? 32,
    intensity: prior?.intensity ?? 0.6,
    intervalMs: prior?.intervalMs ?? 0,
    count: prior?.count ?? 1,
    maskLeft: prior?.maskLeft ?? 0,
    maskRight: prior?.maskRight ?? 0,
    maskTop: prior?.maskTop ?? 0,
    maskBottom: prior?.maskBottom ?? 0,
  };
}

function isIntInRange(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

function isFiniteInRange(value: number, min: number, max: number): boolean {
  return Number.isFinite(value) && value >= min && value <= max;
}

export function buildSceneEventRules(
  existingRules: readonly DeepReadonly<MotionEventRule>[],
  draft: SceneEventDraft,
  createId: () => string = createUuid,
): BuildSceneEventRulesResult {
  const errors: SceneEventDraftErrorCode[] = [];
  const cloned = existingRules.map((rule) => ({ ...rule }));
  const priorIndex = draft.existingId
    ? cloned.findIndex((rule) => rule.id === draft.existingId)
    : cloned.findIndex((rule) => rule.event === draft.event && rule.effect === draft.effect);

  if (priorIndex < 0 && cloned.length >= 32) {
    errors.push("rule_limit");
  }
  if (!isIntInRange(draft.delayMs, 0, 60000)) errors.push("invalid_delay");
  if (!isIntInRange(draft.durationMs, 100, 60000)) errors.push("invalid_duration");
  if (!/^#[0-9a-f]{6}$/i.test(draft.color)) errors.push("invalid_color");

  if (draft.effect === "sweep") {
    if (!isIntInRange(draft.angle, -360, 360)) errors.push("invalid_angle");
    if (!isIntInRange(draft.width, 1, 4096)) errors.push("invalid_width");
    if (!isFiniteInRange(draft.intensity, 0, 1)) errors.push("invalid_intensity");
    if (!isIntInRange(draft.intervalMs, 0, 60000)) errors.push("invalid_interval");
    if (!isIntInRange(draft.count, 1, 10)) errors.push("invalid_count");
    const masksValid =
      isIntInRange(draft.maskLeft, 0, 99) &&
      isIntInRange(draft.maskRight, 0, 99) &&
      isIntInRange(draft.maskTop, 0, 99) &&
      isIntInRange(draft.maskBottom, 0, 99) &&
      draft.maskLeft + draft.maskRight < 100 &&
      draft.maskTop + draft.maskBottom < 100;
    if (!masksValid) errors.push("invalid_mask");
  } else {
    if (!isIntInRange(draft.slideX, -10000, 10000) || !isIntInRange(draft.slideY, -10000, 10000)) {
      errors.push("invalid_slide");
    }
    if (!isFiniteInRange(draft.scale, 0, 10)) errors.push("invalid_scale");
  }

  if (errors.length > 0) return { ok: false, errors };

  const prior = priorIndex >= 0 ? cloned[priorIndex] : undefined;
  const id = prior?.id ?? draft.existingId ?? createId();
  const preservedMeta: Partial<MotionEventRule> = {
    ...(prior?.enabled !== undefined ? { enabled: prior.enabled } : {}),
    ...(prior?.limit !== undefined ? { limit: prior.limit } : {}),
    ...(prior?.retrigger !== undefined ? { retrigger: prior.retrigger } : {}),
  };

  const rule: MotionEventRule =
    draft.effect === "sweep"
      ? {
          ...preservedMeta,
          id,
          event: draft.event,
          effect: "sweep",
          color: draft.color,
          delayMs: draft.delayMs,
          durationMs: draft.durationMs,
          angle: draft.angle,
          width: draft.width,
          intensity: draft.intensity,
          intervalMs: draft.intervalMs,
          count: draft.count,
          maskLeft: draft.maskLeft,
          maskRight: draft.maskRight,
          maskTop: draft.maskTop,
          maskBottom: draft.maskBottom,
        }
      : {
          ...preservedMeta,
          ...(prior?.count !== undefined ? { count: prior.count } : {}),
          id,
          event: draft.event,
          effect: "transition",
          color: draft.color,
          delayMs: draft.delayMs,
          durationMs: draft.durationMs,
          target: draft.target,
          fade: draft.fade,
          slideX: draft.slideX,
          slideY: draft.slideY,
          scale: draft.scale,
        };

  if (priorIndex >= 0) cloned[priorIndex] = rule;
  else cloned.push(rule);

  if (!validMotionEvents(cloned)) {
    return { ok: false, errors: ["invalid_rule"] };
  }
  return { ok: true, rule, rules: cloned };
}
