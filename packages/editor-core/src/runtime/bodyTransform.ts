import type { NodeInstance } from "../types/schema";

export function evaluateBodyTransform(
  node: NodeInstance,
  elapsedMs: number,
  rule = node.motion?.transform,
) {
  const frame = { x: 0, y: 0, scaleX: 1, scaleY: 1, opacity: 1 };
  if (!rule?.enabled) return frame;
  const phase = (elapsedMs % rule.periodMs) / rule.periodMs;
  const progress = rule.alternate ? 1 - Math.abs(phase * 2 - 1) : phase;
  if (rule.kind === "breathe") frame.opacity = 0.7 + 0.3 * Math.cos(phase * 2 * Math.PI);
  if (rule.kind === "opacity")
    frame.opacity = Math.max(0, Math.min(1, rule.min + (rule.max - rule.min) * progress));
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
