import {
  DEFAULT_ROTATION_TIMING,
  ROTATION_STOPS,
  ROTATION_EASINGS,
  type RotationTiming,
} from "../types/schema";
import { easeRotation } from "./rotationTiming";

export type TimingValues = Pick<RotationTiming, "finish" | "stop" | "retrigger" | "easing"> & {
  timingMode: "simple" | "custom";
  speedUnit: "perMinute" | "rps" | "seconds";
  repeat: "once" | "count" | "forever";
  alternate: "yes" | "no";
  rpm: string;
  delayMs: string;
  intervalMs: string;
  initialPercent: string;
  rate: string;
  iterations: string;
  stopPercent: string;
  stopMs: string;
};

export function timingFields(saved?: RotationTiming): Omit<TimingValues, "rpm"> {
  const t = saved ?? DEFAULT_ROTATION_TIMING;
  return {
    ...t,
    timingMode: saved ? "custom" : "simple",
    speedUnit: "perMinute",
    repeat: t.iterations === 0 ? "forever" : t.iterations === 1 ? "once" : "count",
    alternate: t.alternate ? "yes" : "no",
    delayMs: String(t.delayMs),
    intervalMs: String(t.intervalMs),
    initialPercent: String(t.initialPercent),
    rate: String(t.rate),
    iterations: String(t.iterations || 2),
    stopPercent: String(t.stopPercent),
    stopMs: String(t.stopMs),
  };
}

export function readSpeed({ rpm, speedUnit }: TimingValues) {
  const n = Number(rpm);
  if (!rpm.trim() || n < 0 || !Number.isFinite(n)) return null;
  const value = speedUnit === "seconds" ? (n ? 60 / n : 0) : speedUnit === "rps" ? n * 60 : n;
  return value <= Number.MAX_SAFE_INTEGER ? value : null;
}
export function convertSpeed(v: TimingValues, unit: TimingValues["speedUnit"]) {
  const speed = readSpeed(v);
  if (speed === null) return "";
  if (!speed) return "0";
  return String(unit === "seconds" ? 60 / speed : unit === "rps" ? speed / 60 : speed);
}

export function readTiming(v: TimingValues): RotationTiming | null | undefined {
  if (v.timingMode === "simple") return undefined;
  const num = (s: string) => (s.trim() ? Number(s) : NaN);
  const iterations = v.repeat === "count" ? num(v.iterations) : v.repeat === "once" ? 1 : 0;
  const stopMs =
    v.stop === "decelerate" || v.stop === "transition"
      ? num(v.stopMs)
      : DEFAULT_ROTATION_TIMING.stopMs;
  const stopPercent = v.stop === "position" ? num(v.stopPercent) : 0;
  const initialPercent = num(v.initialPercent);
  const delayMs = num(v.delayMs),
    intervalMs = num(v.intervalMs),
    rate = num(v.rate);
  if (
    ![delayMs, intervalMs, initialPercent, rate, stopMs, stopPercent, iterations].every(
      (n) => n >= 0 && n <= Number.MAX_SAFE_INTEGER,
    ) ||
    !Number.isSafeInteger(iterations) ||
    (v.repeat === "count" && iterations === 0) ||
    initialPercent > 100 ||
    stopPercent > 100 ||
    !rate ||
    !stopMs
  )
    return null;
  return {
    iterations,
    delayMs,
    intervalMs,
    initialPercent,
    rate,
    alternate: v.alternate === "yes",
    stopMs,
    stopPercent,
    easing: v.easing,
    stop: v.stop,
    finish: v.finish,
    retrigger: v.retrigger,
  };
}

type Labels = typeof import("./rotation").ROTATION_FEEDBACK_LABELS.zh;
export type RotationControl<K extends string> = {
  key: K;
  label: string;
  choices?: { key: string; label: string }[];
};
export function timingControls(v: TimingValues, l: Labels) {
  const controls: RotationControl<keyof TimingValues>[] = [];
  function select(key: Exclude<keyof TimingValues, "rpm">, keys: readonly (keyof Labels)[]) {
    controls.push({
      key,
      label: l[key],
      choices: keys.map((k) => ({ key: k, label: k === "linear" ? l.uniform : l[k] })),
    });
  }
  const input = (key: keyof TimingValues) => controls.push({ key, label: l[key] });
  select("speedUnit", ["perMinute", "rps", "seconds"]);
  controls.push({ key: "rpm", label: v.speedUnit === "seconds" ? l.period : l.speed });
  select("timingMode", ["simple", "custom"]);
  if (v.timingMode === "custom") {
    select("repeat", ["once", "count", "forever"]);
    if (v.repeat === "count") input("iterations");
    select("alternate", ["no", "yes"]);
    input("delayMs");
    input("intervalMs");
    input("initialPercent");
    input("rate");
    select("easing", ROTATION_EASINGS);
    select("finish", ["hold", "reset"]);
    select("stop", ROTATION_STOPS);
    if (v.stop === "position") input("stopPercent");
    if (v.stop === "decelerate" || v.stop === "transition") input("stopMs");
    select("retrigger", ["restart", "ignore"]);
  }
  return controls;
}

export function curvePoints(easing: RotationTiming["easing"]) {
  return Array.from(
    { length: 101 },
    (_, i) => i + "," + (40 - 40 * easeRotation(easing, i / 100)),
  ).join(" ");
}
