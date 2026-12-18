import { rotationProperty } from "../types/schema";
import type {
  CanvasConfig,
  NodeInstance,
  RotationParameter,
  RotationFeedback,
  RotationRule,
} from "../types/schema";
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
    rotation: "旋转",
    rotationTarget: "控制参数",
    rpm: "连续转速 (rpm)",
    angle: "绝对角度 (°)",
    parameterSource: "数值来源",
    constant: "常量",
    direct: "直接绑定",
    linear: "线性量程",
    parameterField: "当前设备数值",
    inputStart: "输入起点",
    inputEnd: "输入终点",
    outputStart: "输出起点",
    outputEnd: "输出终点",
    follow: "跟随方式",
    instant: "即时",
    smooth: "线性平滑",
    followMs: "过渡时长 (ms)",
    numericSample: "模拟数值",
    invalidDuration: "过渡时长须大于 0 ms",
    invalidNumber: "请填写有限数值，检查量程",
    chooseNumeric: "请绑定设备并选择数值字段",
    zeroSpan: "输入终点不能等于起点，会导致除零",
    ungated: "无需运行条件",
    simulated: "模拟",
    measured: "实测",
    illustrated: "示意",
    clamped: "越界已限位",
    wrongType: "类型错误，需有限数值",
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
    rotation: "Rotation",
    rotationTarget: "Parameter",
    rpm: "Speed (rpm)",
    angle: "Absolute angle (°)",
    parameterSource: "Value source",
    constant: "Constant",
    direct: "Direct binding",
    linear: "Linear range",
    parameterField: "Device number",
    inputStart: "Input start",
    inputEnd: "Input end",
    outputStart: "Output start",
    outputEnd: "Output end",
    follow: "Follow",
    instant: "Instant",
    smooth: "Linear transition",
    followMs: "Duration (ms)",
    numericSample: "Simulated value",
    invalidDuration: "Duration must exceed 0 ms",
    invalidNumber: "Enter finite values and check the range",
    chooseNumeric: "Bind a device and select a numeric field",
    zeroSpan: "Input end must differ from start to avoid division by zero",
    ungated: "No run condition",
    simulated: "Simulated",
    measured: "Measured",
    illustrated: "Illustrative",
    clamped: "Out of range · Clamped",
    wrongType: "Expected a finite number",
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

export function evaluateRotationParameter(parameter: RotationParameter, raw?: BindingRuntimeValue) {
  if (parameter.source === "constant") return { value: parameter.value, clamped: false };
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  if (parameter.source === "direct") return { raw, value: raw, clamped: false };
  const { inputStart, inputEnd, outputStart, outputEnd } = parameter;
  const span = inputEnd - inputStart;
  if (!span || !Number.isFinite(span)) return null;
  const ratio = (raw - inputStart) / span;
  const value =
    ratio <= 0
      ? outputStart
      : ratio >= 1
        ? outputEnd
        : outputStart + (outputEnd - outputStart) * ratio;
  return Number.isFinite(value) ? { raw, value, clamped: ratio < 0 || ratio > 1 } : null;
}

function phaseDelta(rpm: number, seconds: number) {
  const rpmSeconds = seconds * rpm;
  // For extreme finite readings reduce the elapsed time before multiplying.
  if (!Number.isFinite(rpmSeconds)) return (seconds % (60 / rpm)) * rpm * 6;
  return (rpmSeconds % 60) * 6;
}

export function rotationDegrees(rule: RotationRule, seconds: number) {
  const angle = phaseDelta(rule.rpm, seconds);
  return angle && rule.direction === "counterclockwise" ? -angle : angle;
}

/** Local rotation relative to the design transform, in seconds of active playback. */
export function evaluateRotation(
  canvas: DeepReadonly<CanvasConfig>,
  node: DeepReadonly<NodeInstance>,
  seconds: number,
  value?: BindingRuntimeValue,
  numericValue?: BindingRuntimeValue,
) {
  const rule = node.motion?.rotation;
  if (
    (rule?.feedback
      ? evaluateRotationFeedback(rule.feedback, value) !== "running"
      : !rotationProperty(rule) && canvas.motion?.purpose !== "process") ||
    node.type !== "rect" ||
    !node.visual.visible ||
    !rule?.enabled
  )
    return null;
  const parameter = rule.parameter && evaluateRotationParameter(rule.parameter, numericValue);
  if (parameter === null) return null;
  const degrees =
    rule.parameter?.target === "angle" && parameter
      ? parameter.value
      : rotationDegrees(parameter ? { ...rule, rpm: parameter.value } : rule, seconds);
  if (!Number.isFinite(degrees)) return null;
  return {
    ...(parameter ? { parameter } : {}),
    degrees,
    pivotX: (node.visual.width * rule.pivotX) / 100,
    pivotY: (node.visual.height * rule.pivotY) / 100,
  };
}

/** Per-playback state. Only the latest destination and the visible value are retained. */
export interface RotationState {
  angle: boolean;
  degrees: number;
  current: number;
  goal: number;
  remaining: number;
}

export function retargetRotation(
  rule: RotationRule,
  value: number,
  previous?: RotationState,
): RotationState {
  const angle = rule.parameter?.target === "angle";
  const goal = angle || rule.direction === "clockwise" ? value : -value;
  const duration =
    rule.parameter && rule.parameter.source !== "constant" ? rule.parameter.followMs / 1000 : 0;
  const start = previous?.angle === angle ? previous : undefined;
  const remaining =
    !start || start.current === goal || !duration
      ? 0
      : start.goal === goal
        ? start.remaining
        : duration;
  const current = remaining && start ? start.current : goal;
  return { angle, current, goal, remaining, degrees: angle ? current : (start?.degrees ?? 0) };
}

export function advanceRotation(state: RotationState, seconds: number) {
  const before = state.current;
  const ramp = Math.min(seconds, state.remaining);
  if (ramp) {
    const t = ramp / state.remaining;
    state.current = t === 1 ? state.goal : before * (1 - t) + state.goal * t;
    state.remaining -= ramp;
  }
  if (state.angle) state.degrees = state.current;
  else {
    // Integrate the linear ramp and any constant-speed tail in the same frame.
    const transition = phaseDelta(before / 2 + state.current / 2, ramp);
    const steady = phaseDelta(state.current, seconds - ramp);
    state.degrees = (state.degrees + transition + steady) % 360;
  }
}
