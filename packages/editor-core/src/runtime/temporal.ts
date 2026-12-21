import type { ConditionDraft } from "./conditionForm";
import type { ConditionResult, MotionCondition } from "./conditions";
export type TemporalTrigger = {
  mode: (typeof modes)[number];
  exitThreshold?: number;
  minDelta?: number;
  windowSamples?: number;
  pulseMs?: number;
  enterMs?: number;
  exitMs?: number;
  holdMs?: number;
  cooldownMs?: number;
};
export function createTemporalTrigger(options: TemporalTrigger, op?: MotionCondition["op"]) {
  const { mode, enterMs = 0, exitMs = 0, holdMs = 0, cooldownMs = 0 } = options;
  let active: boolean | null = null,
    due: number | undefined,
    heldUntil = 0,
    ready = 0;
  const ascending = op === "gte" || op === "gt";
  const history: ConditionResult["value"][] = [];
  function fire(now: number) {
    if (now < ready) return false;
    ready = now + cooldownMs;
    return true;
  }
  function advance(now: number) {
    let fired = false;
    if (due !== undefined && now >= due) {
      active = !active;
      if (active) heldUntil = due + holdMs;
      if (
        mode === (active ? "enter" : "exit") ||
        mode === (active === ascending ? "crossUp" : "crossDown")
      )
        fired = fire(due);
      due = undefined;
    }
    return { active, fired, due };
  }
  let previousSample: string | undefined;
  function sample({ result, value }: ConditionResult, now: number, sampleId?: string) {
    const elapsed = advance(now);
    if (result === null) {
      previousSample = undefined;
      history.length = 0;
      active = null;
      due = undefined;
      heldUntil = ready = 0;
      return { active, due, fired: false };
    }
    if (mode === "change" || mode === "delta") {
      const size = options.windowSamples ?? 2;
      if (sampleId !== undefined && sampleId === previousSample) return elapsed;
      previousSample = sampleId;
      history.push(value);
      if (history.length > size) history.shift();
      const first = history[0],
        last = history[history.length - 2];
      const changed =
        value !== last &&
        value !== first &&
        (options.minDelta === undefined ||
          (typeof value === "number" &&
            typeof first === "number" &&
            Math.abs(value - first) >= options.minDelta));
      active = history.length < size ? null : changed;
      return { active, due, fired: active === true && fire(now) };
    }
    if (active && options.exitThreshold !== undefined && typeof value === "number") {
      result = ascending ? value > options.exitThreshold : value < options.exitThreshold;
    }
    if (active === null) {
      active = result;
      if (active) heldUntil = now + holdMs;
    }
    if (active === result) due = undefined;
    else due ??= result ? now + enterMs : Math.max(now + exitMs, heldUntil);
    const next = advance(now);
    return { ...next, fired: elapsed.fired || next.fired };
  }
  return { sample, advance };
}
export const modes = [
  "continuous",
  "enter",
  "exit",
  "change",
  "delta",
  "crossUp",
  "crossDown",
] as const;
export const fields = [
  "enterMs",
  "exitMs",
  "holdMs",
  "cooldownMs",
  "exitThreshold",
  "minDelta",
  "windowSamples",
  "pulseMs",
] as const;
export function triggerChoices(c: MotionCondition | ConditionDraft, t: TemporalTrigger) {
  const numeric = "type" in c && c.type === "number";
  const threshold = numeric && ["gt", "gte", "lt", "lte"].includes(c.op);
  const raw = t.mode === "change" || t.mode === "delta";
  const options = modes.filter((mode) => {
    if (mode === "crossUp" || mode === "crossDown") return threshold;
    if (mode === "change" || mode === "delta")
      return (
        !("children" in c) &&
        !c.calculation &&
        !["available", "unavailable", "missing", "bad", "expired"].includes(c.op) &&
        (mode === "change" || numeric)
      );
    return true;
  });

  return {
    options,
    keys: fields.filter((k) => {
      if (k === "pulseMs" || k === "cooldownMs") return t.mode !== "continuous";
      if (k === "windowSamples") return t.mode === "delta";
      if (k === "minDelta") return raw && numeric;
      return !raw && (k !== "exitThreshold" || threshold);
    }),
  };
}
export function validTrigger(t: TemporalTrigger, c: MotionCondition) {
  const { options, keys } = triggerChoices(c, t);
  if (!options.includes(t.mode)) return false;
  if (t.mode === "delta" && !t.minDelta) return false;
  return fields.every((key) => {
    const n = t[key];
    if (n === undefined) return true;
    if (!keys.includes(key) || !Number.isFinite(n)) return false;
    if (key === "exitThreshold")
      return (
        "values" in c &&
        typeof c.values[0] === "number" &&
        (["gt", "gte"].includes(c.op) ? n < c.values[0] : n > c.values[0])
      );
    if (key === "minDelta") return n > 0;
    if (key === "windowSamples") return Number.isInteger(n) && n >= 2 && n <= 1024;
    if (key === "pulseMs") return n > 0 && n <= 86400000;
    return n >= 0 && n <= 86400000;
  });
}
