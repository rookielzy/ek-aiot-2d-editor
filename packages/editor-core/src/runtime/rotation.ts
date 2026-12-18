import type { CanvasConfig, NodeInstance, RotationRule } from "../types/schema";
import type { DeepReadonly } from "../commands/types";

export const DEFAULT_ROTATION: Readonly<RotationRule> = Object.freeze({
  enabled: true,
  direction: "clockwise",
  rpm: 15,
  pivotX: 50,
  pivotY: 50,
});

/** Local rotation of the body, independent of the design transform and telemetry. */
export function evaluateRotation(
  canvas: DeepReadonly<CanvasConfig>,
  node: DeepReadonly<NodeInstance>,
  seconds: number,
) {
  const rule = node.motion?.rotation;
  if (
    canvas.motion?.purpose !== "process" ||
    node.type !== "rect" ||
    !node.visual.visible ||
    !rule?.enabled
  )
    return null;
  const angle = (seconds * rule.rpm * 6) % 360;
  return {
    degrees: angle && rule.direction === "counterclockwise" ? -angle : angle,
    pivotX: (node.visual.width * rule.pivotX) / 100,
    pivotY: (node.visual.height * rule.pivotY) / 100,
  };
}
