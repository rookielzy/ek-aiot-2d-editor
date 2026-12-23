import type { BindingRuntimeValue } from "./runtime";
export const simulationKinds = [
  "number",
  "boolean",
  "string",
  "enum",
  "missing",
  "empty",
  "expired",
  "offline",
  "bad",
] as const;
export type ScenarioInput = { connectionId: string; deviceId: string; propertyId: string } & {
  kind: (typeof simulationKinds)[number];
  value: BindingRuntimeValue;
};
export const sequenceRelations = [
  { name: "same", timeout: false, field: null },
  { name: "start", timeout: false, field: null },
  { name: "finish", timeout: true, field: null },
  { name: "progress", timeout: true, field: "threshold" },
  { name: "cycles", timeout: true, field: "threshold" },
  { name: "condition", timeout: true, field: "signal" },
  { name: "event", timeout: true, field: "signal" },
] as const;
export const curves = {
  linear: "线性",
  easeIn: "缓入",
  easeOut: "缓出",
  easeInOut: "缓入缓出",
  sine: "正弦",
  quad: "二次",
  cubic: "三次",
  quart: "四次",
  expo: "指数",
  back: "回退",
  bounce: "弹跳",
  elastic: "弹性",
  steps: "阶梯",
};
export type Bezier = { x1: number; y1: number; x2: number; y2: number };
export type Easing = keyof typeof curves | Bezier;
export function validEasing(e: unknown): e is Easing {
  if (typeof e === "string") return Object.prototype.hasOwnProperty.call(curves, e);
  if (!record(e, ["x1", "x2", "y1", "y2"])) return false;
  return (
    [e.x1, e.x2].every((x) => typeof x === "number" && x >= 0 && x <= 1) &&
    [e.y1, e.y2].every((y) => typeof y === "number" && Math.abs(y) <= 10)
  );
}
export type SequenceKey = { at: number; value: number; easing?: Easing };
export type SequenceInput = ScenarioInput & { keyframes?: SequenceKey[] };
export type SequenceStep = {
  groups?: string[];
  duration: number;
  inputs: SequenceInput[];
  after?: string;
  cycles?: number;
  relation?: (typeof sequenceRelations)[number]["name"];
  threshold?: number;
  signal?: string;
  timeoutMs?: number;
  onTimeout?: "stop" | "continue";
  delay?: number;
};
export function cloneSequenceStep(
  step: import("../commands/types").DeepReadonly<SequenceStep>,
): SequenceStep {
  const { groups, ...rest } = step;
  return {
    ...rest,
    ...(groups && { groups: [...groups] }),
    inputs: step.inputs.map(({ keyframes, ...input }) => ({
      ...input,
      ...(keyframes && {
        keyframes: keyframes.map((k) => ({
          ...k,
          ...(typeof k.easing === "object" && { easing: { ...k.easing } }),
        })),
      }),
    })),
  };
}
export type ScenarioFrame = { at: number; inputs: readonly ScenarioInput[] };
export type SimulationScenario = { name: string; frames: readonly ScenarioFrame[] };

function record(value: unknown, keys: string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).every((k) => keys.includes(k))
  );
}
function identifier(value: unknown) {
  return typeof value === "string" && !!value.trim();
}
function validInputs(inputs: unknown, duration?: number) {
  const seen = new Set<string>();
  return (
    Array.isArray(inputs) &&
    inputs.every((input: unknown) => {
      if (!record(input, ["connectionId", "deviceId", "propertyId", "kind", "value", "keyframes"]))
        return false;
      if (input.keyframes !== undefined) {
        let last = -1;
        if (
          !duration ||
          input.kind !== "number" ||
          !Array.isArray(input.keyframes) ||
          !input.keyframes.length ||
          !input.keyframes.every((k: unknown) => {
            if (
              !record(k, ["at", "value", "easing"]) ||
              (k.easing !== undefined && !validEasing(k.easing)) ||
              typeof k.at !== "number" ||
              !Number.isSafeInteger(k.at) ||
              k.at <= last ||
              k.at > duration ||
              !Number.isFinite(k.value)
            )
              return false;
            last = k.at;
            return true;
          })
        )
          return false;
      }
      const { connectionId, deviceId, propertyId, kind, value } = input;
      const id = JSON.stringify([connectionId, deviceId, propertyId]);
      if (
        ![connectionId, deviceId, propertyId].every(identifier) ||
        seen.has(id) ||
        !simulationKinds.some((k) => k === kind)
      )
        return false;
      seen.add(id);
      if (typeof value === "number" && !Number.isFinite(value)) return false;
      if (kind === "enum")
        return value === null || ["number", "boolean", "string"].includes(typeof value);
      return kind === "number" || kind === "boolean" || kind === "string"
        ? typeof value === kind
        : value === null;
    })
  );
}
export function validSequenceStep(value: unknown): value is SequenceStep {
  if (
    !record(value, [
      "inputs",
      "duration",
      "groups",
      "after",
      "delay",
      "relation",
      "cycles",
      "threshold",
      "signal",
      "timeoutMs",
      "onTimeout",
    ])
  )
    return false;
  const groups = value.groups;
  if (
    groups !== undefined &&
    (!Array.isArray(groups) ||
      !groups.length ||
      !groups.every(identifier) ||
      new Set(groups).size !== groups.length)
  )
    return false;
  const { duration, inputs, after, delay, relation } = value;
  if (
    typeof duration !== "number" ||
    !Number.isSafeInteger(duration) ||
    duration <= 0 ||
    !Array.isArray(inputs) ||
    !inputs.length ||
    !validInputs(inputs, duration)
  )
    return false;
  const { cycles, threshold, signal, timeoutMs, onTimeout } = value;
  if (
    cycles !== undefined &&
    (typeof cycles !== "number" || !Number.isSafeInteger(cycles) || cycles < 0)
  )
    return false;
  const mode = sequenceRelations.find((m) => m.name === relation);
  if (mode?.field === "threshold") {
    if (
      typeof threshold !== "number" ||
      !Number.isSafeInteger(threshold) ||
      threshold < 1 ||
      (relation === "progress" && threshold > 100)
    )
      return false;
  } else if (threshold !== undefined) return false;
  if (mode?.field === "signal") {
    if (!identifier(signal)) return false;
  } else if (signal !== undefined) return false;
  if (timeoutMs !== undefined) {
    if (
      !mode?.timeout ||
      typeof timeoutMs !== "number" ||
      !Number.isSafeInteger(timeoutMs) ||
      timeoutMs <= 0 ||
      (onTimeout !== "stop" && onTimeout !== "continue")
    )
      return false;
  } else if (onTimeout !== undefined) return false;
  if (
    delay !== undefined &&
    (typeof delay !== "number" || !Number.isSafeInteger(delay) || delay < 0 || relation === "same")
  )
    return false;
  return after === undefined ? relation === undefined : identifier(after) && !!mode;
}
export function validScenarios(list: unknown): list is SimulationScenario[] {
  const names = new Set<string>();
  return (
    Array.isArray(list) &&
    list.every((item: unknown) => {
      if (
        !record(item, ["name", "frames"]) ||
        typeof item.name !== "string" ||
        !identifier(item.name) ||
        names.has(item.name)
      )
        return false;
      names.add(item.name);
      let last = -1;
      return (
        Array.isArray(item.frames) &&
        item.frames.length > 0 &&
        item.frames.every((frame: unknown) => {
          if (
            !record(frame, ["at", "inputs"]) ||
            typeof frame.at !== "number" ||
            !Number.isSafeInteger(frame.at) ||
            frame.at <= last ||
            !validInputs(frame.inputs)
          )
            return false;
          last = frame.at;
          return true;
        })
      );
    })
  );
}
