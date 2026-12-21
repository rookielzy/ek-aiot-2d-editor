import type { RangeFill } from "../types/schema";
import { isPlainRecord } from "../data-sources/json";
export function fillKinds(type: string): RangeFill["kind"][] {
  if (["flow_meter", "pressure_sensor", "thermo_hygrometer", "electricity_meter"].includes(type))
    return ["meter"];
  if (type === "air_receiver_tank") return ["pressure"];
  return type === "rect" || type === "circle"
    ? ["level", "volume", "horizontal", "vertical", "ring", "segmented"]
    : [];
}
export function isRangeFill(type: string, v: unknown): v is RangeFill {
  return (
    isPlainRecord(v) &&
    fillKinds(type).some((k) => k === v.kind) &&
    typeof v.enabled === "boolean" &&
    typeof v.propertyId === "string" &&
    !!v.propertyId.trim() &&
    v.propertyId === v.propertyId.trim() &&
    typeof v.min === "number" &&
    typeof v.max === "number" &&
    v.max > v.min &&
    Number.isFinite(v.max - v.min) &&
    typeof v.unit === "string" &&
    v.unit.length <= 24 &&
    (v.kind !== "pressure" || !!v.unit.trim()) &&
    (v.kind === "meter"
      ? (v.pointId === undefined
          ? Object.keys(v).length === 10
          : Object.keys(v).length === 13 &&
            typeof v.pointId === "string" &&
            !!v.pointId.trim() &&
            typeof v.bold === "boolean" &&
            typeof v.rollMs === "number" &&
            v.rollMs >= 0 &&
            v.rollMs <= 10000) &&
        !!v.unit.trim() &&
        typeof v.startAngle === "number" &&
        Math.abs(v.startAngle) <= 720 &&
        typeof v.endAngle === "number" &&
        Math.abs(v.endAngle) <= 720 &&
        v.startAngle !== v.endAngle &&
        Math.abs(v.startAngle - v.endAngle) <= 360 &&
        typeof v.precision === "number" &&
        Number.isInteger(v.precision) &&
        v.precision >= 0 &&
        v.precision <= 6 &&
        typeof v.durationMs === "number" &&
        v.durationMs >= 0 &&
        v.durationMs <= 10000
      : Object.keys(v).length === (v.reverse === undefined ? 8 : 9) &&
        (v.reverse === undefined ||
          ((v.kind === "level" || v.kind === "volume") && typeof v.reverse === "boolean")) &&
        typeof v.amplitude === "number" &&
        v.amplitude >= 0 &&
        v.amplitude <= 20 &&
        typeof v.speed === "number" &&
        v.speed >= 0 &&
        v.speed <= 5)
  );
}
export function evaluateRangeFill(
  rule: RangeFill,
  value: import("../types/runtime").BindingRuntimeValue | undefined,
) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return {
    value,
    ratio: Math.max(0, Math.min(1, (value - rule.min) / (rule.max - rule.min))),
    outside: value < rule.min || value > rule.max,
  };
}
export function fillDraft(type: string, saved?: RangeFill) {
  const pressure = type === "air_receiver_tank";
  const meter = saved?.kind === "meter" ? saved : undefined;
  const fill = saved?.kind === "meter" ? undefined : saved;
  const unit =
    type === "flow_meter"
      ? "m³/h"
      : type === "electricity_meter"
        ? "kW"
        : type === "thermo_hygrometer"
          ? "°C"
          : type === "pressure_sensor" || pressure
            ? "MPa"
            : "%";
  return {
    pointId: meter?.pointId ?? "",
    bold: meter?.bold ?? false,
    rollMs: String(meter?.rollMs ?? 0),
    startAngle: String(meter?.startAngle ?? 135),
    endAngle: String(meter?.endAngle ?? 405),
    precision: String(meter?.precision ?? 1),
    durationMs: String(meter?.durationMs ?? 300),
    reverse: fill?.reverse ?? false,
    kind: saved?.kind ?? fillKinds(type)[0] ?? "level",
    propertyId: saved?.propertyId ?? "",
    unit: saved?.unit ?? unit,
    min: String(saved?.min ?? 0),
    max: String(saved?.max ?? (pressure ? 1 : 100)),
    amplitude: String(fill?.amplitude ?? 3),
    speed: String(fill?.speed ?? 1),
    sample: pressure ? "0.5" : "50",
  };
}
type Draft = ReturnType<typeof fillDraft>;
export function fillInputs(kind: RangeFill["kind"]) {
  return [
    { key: "propertyId", label: "parameterField", type: "text" },
    { key: "unit", label: "fillUnit", type: "text" },
    { key: "min", label: "fillMin", type: "number" },
    { key: "max", label: "fillMax", type: "number" },
    ...(kind === "meter"
      ? ([
          { key: "startAngle", label: "meterStart", type: "number" },
          { key: "endAngle", label: "meterEnd", type: "number" },
          { key: "precision", label: "meterPrecision", type: "number" },
          { key: "durationMs", label: "meterDuration", type: "number" },
        ] as const)
      : []),
    ...(kind === "volume" || kind === "level"
      ? ([
          { key: "amplitude", label: "waveHeight", type: "number" },
          { key: "speed", label: "waveSpeed", type: "number" },
        ] as const)
      : []),
    { key: "sample", label: "simulated", type: "number" },
  ] as const;
}
export function decodeFill(type: string, d: Draft) {
  const numeric = (s: string) => (s.trim() ? Number(s) : NaN);
  const liquid = d.kind === "level" || d.kind === "volume";
  const rule = {
    kind: d.kind,
    ...(liquid && d.reverse ? { reverse: true } : {}),
    enabled: true,
    propertyId: d.propertyId.trim() || "preview",
    unit: d.unit.trim(),
    min: numeric(d.min),
    max: numeric(d.max),
    ...(d.kind === "meter"
      ? {
          ...(d.pointId ? { pointId: d.pointId, bold: d.bold, rollMs: numeric(d.rollMs) } : {}),
          startAngle: numeric(d.startAngle),
          endAngle: numeric(d.endAngle),
          precision: numeric(d.precision),
          durationMs: numeric(d.durationMs),
        }
      : { amplitude: liquid ? numeric(d.amplitude) : 0, speed: liquid ? numeric(d.speed) : 0 }),
  };
  return isRangeFill(type, rule) ? rule : null;
}
