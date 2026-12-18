import type { CanvasConfig, NodeInstance, RotationFeedback, RotationRule } from "../types/schema";
import type { BindingRuntimeValue } from "../types/runtime";
import type { DeepReadonly } from "../commands/types";

export const DEFAULT_ROTATION: Readonly<RotationRule> = Object.freeze({
  enabled: true,
  direction: "clockwise",
  rpm: 15,
  pivotX: 50,
  pivotY: 50,
});

export const ROTATION_FEEDBACK_LABELS = {
  zh: {
    simulated: "模拟",
    ambiguous: "来源不明",
    authPaused: "认证暂停",
    missingDevice: "缺少设备",
    missingField: "缺少字段",
    waiting: "等待首包",
    empty: "未知 · 空值",
    interrupted: "未知 · 通信中断",
    running: "运行",
    offline: "离线",
    stopped: "停机",
    unmatched: "未匹配",
  },
  en: {
    simulated: "Simulated",
    ambiguous: "Ambiguous source",
    authPaused: "Authentication paused",
    missingDevice: "Missing device",
    missingField: "Missing field",
    waiting: "Waiting for data",
    empty: "Unknown · Null value",
    interrupted: "Unknown · Connection lost",
    running: "Running",
    offline: "Offline",
    stopped: "Stopped",
    unmatched: "Unmatched",
  },
};

export function evaluateRotationFeedback(
  feedback: RotationFeedback,
  value: BindingRuntimeValue | undefined,
) {
  if (value === undefined) return "waiting";
  if (value === null) return "empty";
  if (value === feedback.running) return "running";
  if (value === feedback.offline) return "offline";
  if (typeof value === "boolean" && typeof feedback.running === "boolean") return "stopped";
  return "unmatched";
}

export function rotationDegrees(rule: RotationRule, seconds: number) {
  const angle = (seconds * rule.rpm * 6) % 360;
  return angle && rule.direction === "counterclockwise" ? -angle : angle;
}

/** Local rotation relative to the design transform, in seconds of active playback. */
export function evaluateRotation(
  canvas: DeepReadonly<CanvasConfig>,
  node: DeepReadonly<NodeInstance>,
  seconds: number,
  value?: BindingRuntimeValue,
) {
  const rule = node.motion?.rotation;
  if (
    (rule?.feedback
      ? evaluateRotationFeedback(rule.feedback, value) !== "running"
      : canvas.motion?.purpose !== "process") ||
    node.type !== "rect" ||
    !node.visual.visible ||
    !rule?.enabled
  )
    return null;
  return {
    degrees: rotationDegrees(rule, seconds),
    pivotX: (node.visual.width * rule.pivotX) / 100,
    pivotY: (node.visual.height * rule.pivotY) / 100,
  };
}
