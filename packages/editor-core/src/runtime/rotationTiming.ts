import type { RotationRule, RotationTiming } from "../types/schema";
import { DEFAULT_ROTATION_TIMING } from "../types/schema";

const curves: Record<RotationTiming["easing"], (x: number) => number> = {
  linear: (x) => x,
  easeIn: (x) => 1 - Math.cos((x * Math.PI) / 2),
  easeOut: (x) => Math.sin((x * Math.PI) / 2),
  easeInOut: (x) => x * x * (3 - 2 * x),
  sine: (x) => (1 - Math.cos(Math.PI * x)) / 2,
  quadratic: (x) => x ** 2,
  cubic: (x) => x ** 3,
  quartic: (x) => x ** 4,
  exponential: (x) => (2 ** (10 * x) - 1) / 1023,
  steps: (x) => Math.floor(x * 10) / 10,
};

export function easeRotation(easing: RotationTiming["easing"], x: number) {
  return x <= 0 ? 0 : x >= 1 ? 1 : curves[easing](x);
}

export function rotationSample(
  rule: Pick<RotationRule, "timing" | "direction" | "rpm">,
  elapsedMs: number,
) {
  const t = rule.timing ?? DEFAULT_ROTATION_TIMING;
  const sign = rule.direction === "clockwise" ? 1 : -1;
  const initial = t.initialPercent / 100;
  const duration = rule.rpm ? 60000 / rule.rpm : Infinity;
  const time = elapsedMs - t.delayMs;
  const first = duration * (1 - initial);
  const stride = duration + t.intervalMs;
  // Measure from the end of the shortened first leg, skipping whole legs in O(1).
  const after = time - first;
  const leg = after < 0 || !Number.isFinite(duration) ? 0 : Math.floor((after + duration) / stride);
  const completed =
    !!t.iterations && (leg >= t.iterations || (leg === t.iterations - 1 && after >= leg * stride));
  const index = completed ? t.iterations - 1 : leg;
  const direction = t.alternate && index % 2 ? -sign : sign;
  const progress = completed
    ? 1
    : leg === 0
      ? Math.min(1, initial + Math.max(0, time) / duration)
      : Math.min(1, (after - (leg - 1) * stride - t.intervalMs) / duration);
  const startDegrees = sign * 360 * easeRotation(t.easing, initial);
  const degrees =
    completed && t.finish === "reset"
      ? startDegrees
      : direction * 360 * easeRotation(t.easing, progress);
  return { leg, degrees: degrees || 0, direction, progress, startDegrees, completed, duration };
}

/** Rebase only travel time. Delay and completed or partial gaps keep their wall time. */
export function retimeRotation(rule: RotationRule, elapsedMs: number, previousRpm: number) {
  if (!rule.timing || !rule.rpm || !previousRpm || previousRpm === rule.rpm) return elapsedMs;
  const { leg, progress, duration } = rotationSample({ ...rule, rpm: previousRpm }, elapsedMs);
  const turns = leg + progress - rule.timing.initialPercent / 100;
  const adjusted = elapsedMs + turns * (60000 / rule.rpm - duration);
  return Number.isFinite(adjusted) ? adjusted : elapsedMs;
}

/** A stop owns only its current leg. It never schedules a later iteration. */
export function rotationStop(rule: RotationRule, elapsedMs: number, from: number) {
  const t = rule.timing ?? DEFAULT_ROTATION_TIMING;
  const { direction, progress, startDegrees, duration } = rotationSample(rule, elapsedMs);
  const end = direction * 360;
  const immediate = (degrees: number) => ({ duration: 0, at: () => degrees });
  const idle = !rule.rpm || progress >= 1 || elapsedMs < t.delayMs;
  if (idle && (t.stop === "cycle" || t.stop === "decelerate" || t.stop === "transition"))
    return immediate(from);
  switch (t.stop) {
    case "hold":
      return immediate(from);
    case "reset":
      return immediate(startDegrees);
    case "position":
      return immediate((end * t.stopPercent) / 100);
    case "transition":
      return { duration: t.stopMs, at: (x: number) => from + (end - from) * x };
    case "cycle":
      return {
        duration: duration * (1 - progress),
        at: (x: number) => end * easeRotation(t.easing, progress + (1 - progress) * x),
      };
    case "decelerate": {
      const step = 1e-6;
      const slope =
        t.easing === "steps"
          ? 0
          : (easeRotation(t.easing, Math.min(1, progress + step)) -
              easeRotation(t.easing, progress)) /
            Math.min(step, 1 - progress);
      const travel = (((end * t.stopMs) / duration) * slope) / 2;
      return { duration: t.stopMs, at: (x: number) => from + travel * x * (2 - x) };
    }
  }
}
