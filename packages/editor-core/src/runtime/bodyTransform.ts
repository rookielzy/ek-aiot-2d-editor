import type { DeepReadonly } from "../commands/types";
import { transformModes } from "../types/schema";
import type { BodyTransform, NodeInstance, RotationRule, TransformEffect } from "../types/schema";

export function transformEffects(transform?: DeepReadonly<BodyTransform>): TransformEffect[] {
  if (!transform) return [];
  const { additional, ...first } = transform;
  return [first, ...(additional ?? [])];
}

export function evaluateBodyTransform(
  node: NodeInstance,
  elapsedMs: number,
  transform = node.motion?.transform,
  wholeOnly = false,
) {
  return composeFrame(
    node,
    elapsedMs,
    resolveTransforms(transform, node.motion?.rotation),
    wholeOnly,
  );
}

export function resolveTransforms(
  transform?: DeepReadonly<BodyTransform>,
  rotation?: RotationRule,
) {
  return resolveTransformEffects(transformEffects(transform), rotation);
}

export function resolveTransformEffects(effects: TransformEffect[], rotation?: RotationRule) {
  const precise = rotation?.enabled && rotation.parameter?.target === "angle";
  const active = effects.filter(
    (rule) =>
      !(precise && rule.kind === "turn") &&
      rule.enabled &&
      Number.isFinite(rule.periodMs) &&
      rule.periodMs >= 1,
  );
  const winners = new Map<string, TransformEffect>();
  const property = (rule: TransformEffect) =>
    rule.target + ":" + (rule.kind === "breathe" ? "opacity" : rule.kind);
  const replaces = (rule: TransformEffect) =>
    (rule.composition ??
      transformModes(rule.kind, rule.kind === "move" ? rule.space : undefined)[0]) === "replace";
  for (const rule of active) {
    if (!replaces(rule)) continue;
    const key = property(rule),
      winner = winners.get(key);
    if (!winner || (rule.priority ?? 0) > (winner.priority ?? 0)) winners.set(key, rule);
  }
  return active.filter((rule) => {
    const winner = winners.get(property(rule));
    if (!winner || winner === rule) return true;
    return (
      !replaces(rule) &&
      winner.kind !== "turn" &&
      !(winner.kind === "move" && winner.space === "absolute")
    );
  });
}
export function composeFrame(
  node: NodeInstance,
  elapsedMs: number,
  rules: TransformEffect[],
  wholeOnly = false,
) {
  const result = { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, opacity: 1 };
  let dx = 0,
    dy = 0;
  for (const rule of rules) {
    if (!rule.enabled || (wholeOnly && rule.target !== "whole")) continue;
    const frame = sample(node, elapsedMs, rule);
    if (rule.kind === "scale") {
      result.x = result.x * frame.scaleX + frame.x;
      result.y = result.y * frame.scaleY + frame.y;
      result.scaleX *= frame.scaleX;
      result.scaleY *= frame.scaleY;
    } else {
      dx += frame.x;
      dy += frame.y;
      result.opacity *= frame.opacity;
      result.rotation += frame.rotation;
    }
  }
  // A product of valid finite factors can overflow. Drop only the scale and its pivot.
  if (![result.x, result.y, result.scaleX, result.scaleY].every(Number.isFinite)) {
    result.x = result.y = 0;
    result.scaleX = result.scaleY = 1;
  }
  const radians = (result.rotation * Math.PI) / 180;
  const x = result.x - node.visual.width / 2,
    y = result.y - node.visual.height / 2;
  result.x += dx + x * (Math.cos(radians) - 1) - y * Math.sin(radians);
  result.y += dy + y * (Math.cos(radians) - 1) + x * Math.sin(radians);
  return result;
}
function sample(node: NodeInstance, elapsedMs: number, rule: TransformEffect) {
  const frame = { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, opacity: 1 };

  const phase = (elapsedMs % rule.periodMs) / rule.periodMs;
  const progress = rule.alternate ? 1 - Math.abs(phase * 2 - 1) : phase;
  if (rule.kind === "breathe") frame.opacity = 0.7 + 0.3 * Math.cos(phase * 2 * Math.PI);
  if (rule.kind === "opacity")
    frame.opacity = Math.max(0, Math.min(1, rule.min + (rule.max - rule.min) * progress));
  if (rule.kind === "turn") frame.rotation = rule.degrees * progress;
  const v = node.visual;
  if (rule.kind === "scale") {
    frame.scaleX = 1 + (rule.x - 1) * progress;
    frame.scaleY = rule.uniform ? frame.scaleX : 1 + (rule.y - 1) * progress;
    frame.x = ((1 - frame.scaleX) * v.width * rule.pivotX) / 100;
    frame.y = ((1 - frame.scaleY) * v.height * rule.pivotY) / 100;
  }
  if (rule.kind === "move") {
    const dx =
      rule.fromX + (rule.toX - rule.fromX) * progress - (rule.space === "absolute" ? v.x : 0);
    const dy =
      rule.fromY + (rule.toY - rule.fromY) * progress - (rule.space === "absolute" ? v.y : 0);
    // Canvas displacement expressed in the node's rotated and mirrored axes.
    const angle = (v.rotation * Math.PI) / 180;
    if (v.scaleX) frame.x = (dx * Math.cos(angle) + dy * Math.sin(angle)) / v.scaleX;
    if (v.scaleY) frame.y = (dy * Math.cos(angle) - dx * Math.sin(angle)) / v.scaleY;
  }
  return frame;
}
