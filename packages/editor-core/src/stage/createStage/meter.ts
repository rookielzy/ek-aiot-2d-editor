import Konva from "konva";
import type { MeterRule } from "../../types/schema";
import type { evaluateRangeFill } from "../../runtime/rangeFill";
import type { ROTATION_FEEDBACK_LABELS } from "../../runtime/rotation";

type Reading = ReturnType<typeof evaluateRangeFill>;
export function meterText(
  type: string,
  rule: MeterRule,
  reading: Reading,
  labels: typeof ROTATION_FEEDBACK_LABELS.zh,
) {
  if (!reading) return labels.unknownSignal;
  const { value, ratio, outside } = reading;
  const direction = type === "flow_meter" ? (value < 0 ? "← " : value > 0 ? "→ +" : "") : "";
  const load =
    type === "electricity_meter"
      ? " · " + labels.meterLoad + " " + Math.round(ratio * 100) + "%"
      : "";
  return (
    direction +
    value.toFixed(rule.precision) +
    " " +
    rule.unit +
    load +
    (outside ? " · " + labels.meterLimit : "")
  );
}

export function createTransitions() {
  const states = new Map<
    string,
    { key: string; value: number; target: number; remaining: number }
  >();
  const moving = new Map<string, (seconds: number) => boolean>();
  const seen = new Set<string>();
  function follow(
    id: string,
    key: string,
    target: number,
    durationMs: number,
    speed: number,
    paint: (value: number, active: boolean) => void,
    initial = target,
  ) {
    seen.add(id);
    const old = states.get(id);
    const state = old?.key === key ? old : { key, value: initial, target: initial, remaining: 0 };
    if (state.target !== target) {
      state.target = target;
      state.remaining = durationMs / 1000;
    }
    if (!durationMs || !state.remaining) {
      state.value = target;
      state.remaining = 0;
    }
    states.set(id, state);
    paint(state.value, state.remaining > 0);
    if (speed && state.remaining)
      moving.set(id, (seconds) => {
        const dt = seconds * speed;
        const t = Math.min(1, dt / state.remaining);
        state.value = t === 1 ? target : state.value * (1 - t) + target * t;
        state.remaining = Math.max(0, state.remaining - dt);
        paint(state.value, state.remaining > 0);
        return !state.remaining;
      });
  }
  return {
    follow,
    reset() {
      moving.clear();
      seen.clear();
    },
    clear() {
      states.clear();
      moving.clear();
      seen.clear();
    },
    finish() {
      for (const id of states.keys()) if (!seen.has(id)) states.delete(id);
    },
    count: () => moving.size,
    active: () => moving.size > 0,
    advance(seconds: number) {
      for (const [id, step] of moving) if (step(seconds)) moving.delete(id);
    },
  };
}
export function createMeters() {
  const transitions = createTransitions();
  function draw(
    id: string,
    rule: MeterRule,
    reading: Reading,
    group: Konva.Group,
    w: number,
    h: number,
    speed: number,
    still: boolean,
  ) {
    const x = (w * (rule.pivotX ?? 50)) / 100,
      y = (h * (rule.pivotY ?? 50)) / 100,
      r = Math.min(x, y, w - x, h - y) * 0.88;
    const span = rule.endAngle - rule.startAngle;
    group.add(
      new Konva.Circle({ x, y, radius: r, fill: "#0f172a" }),
      new Konva.Arc({
        x,
        y,
        innerRadius: r * 0.8,
        outerRadius: r * 0.9,
        rotation: Math.min(rule.startAngle, rule.endAngle),
        angle: Math.abs(span),
        fill: "#67e8f9",
      }),
    );
    if (!reading) return;
    const target = rule.startAngle + span * reading.ratio;
    const needle = new Konva.Line({
      name: "meter-needle",
      x,
      y,
      points: [0, 0, r * 0.86, 0],
      stroke: reading.outside ? "#fb7185" : "#fbbf24",
      strokeWidth: Math.max(2, r * 0.09),
      lineCap: "round",
    });
    group.add(needle, new Konva.Circle({ x, y, radius: r * 0.12, fill: "#fff" }));
    transitions.follow(
      id,
      JSON.stringify(rule),
      target,
      still ? 0 : rule.durationMs,
      speed,
      (value) => needle.rotation(value),
    );
  }
  return { ...transitions, draw };
}
