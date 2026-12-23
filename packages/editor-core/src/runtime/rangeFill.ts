import { liquidPartsError } from "./liquidParts";
import { policyDraft, numericPolicy } from "./policyForm";
import { supportsBodyTransform, type RangeFill } from "../types/schema";
import { isPlainRecord } from "../data-sources/json";
export function fillKinds(type: string): RangeFill["kind"][] {
  if (["flow_meter", "pressure_sensor", "thermo_hygrometer", "electricity_meter"].includes(type))
    return ["meter"];
  if (type === "air_receiver_tank") return ["pressure"];
  return type === "rect" || type === "circle"
    ? ["level", "volume", "horizontal", "vertical", "ring", "segmented"]
    : supportsBodyTransform(type) &&
        ![
          "text_single",
          "text_multi",
          "chiller",
          "pump",
          "cooling_tower",
          "plate_heat_exchanger",
          "air_compressor",
          "air_dryer",
          "valve",
          "power_cabinet",
          "group_control_cabinet",
        ].includes(type)
      ? ["level", "volume"]
      : [];
}
const meterKeys = [
  "kind",
  "propertyId",
  "enabled",
  "min",
  "max",
  "unit",
  "pivotX",
  "pivotY",
  "startAngle",
  "endAngle",
  "precision",
  "durationMs",
];
const pointKeys = ["pointId", "rollMs", "bold", "pointPrefix", "pointSize", "pointColor"];
function validPoint(v: Record<string, unknown>) {
  const hasPoint = v.pointId !== undefined;
  if (
    !Object.keys(v).every((key) => meterKeys.includes(key) || (hasPoint && pointKeys.includes(key)))
  )
    return false;
  return (
    !hasPoint ||
    (typeof v.pointId === "string" &&
      !!v.pointId.trim() &&
      (v.bold === undefined || typeof v.bold === "boolean") &&
      (v.rollMs === undefined ||
        (typeof v.rollMs === "number" && v.rollMs >= 0 && v.rollMs <= 10000)) &&
      (v.pointPrefix === undefined ||
        (typeof v.pointPrefix === "string" && v.pointPrefix.length <= 80)) &&
      (v.pointColor === undefined ||
        (typeof v.pointColor === "string" && /^#[a-f0-9]{6}$/i.test(v.pointColor))) &&
      (v.pointSize === undefined ||
        (typeof v.pointSize === "number" && v.pointSize >= 8 && v.pointSize <= 128)))
  );
}
export const meterPointInputs = [
  { key: "pointPrefix", label: "meterPrefix", type: "text" },
  { key: "pointColor", label: "meterColor", type: "text" },
  { key: "pointSize", label: "meterSize", type: "number" },
] as const;
export function isRangeFill(type: string, v: unknown): v is RangeFill {
  return (
    isPlainRecord(v) &&
    fillKinds(type).some((k) => k === v.kind) &&
    typeof v.enabled === "boolean" &&
    typeof v.propertyId === "string" &&
    (!!v.propertyId.trim() || v.enabled === false) &&
    v.propertyId === v.propertyId.trim() &&
    typeof v.min === "number" &&
    typeof v.max === "number" &&
    v.max > v.min &&
    Number.isFinite(v.max - v.min) &&
    typeof v.unit === "string" &&
    v.unit.length <= 24 &&
    (v.kind !== "pressure" || !!v.unit.trim()) &&
    (v.kind === "meter"
      ? validPoint(v) &&
        [v.pivotX, v.pivotY].every(
          (axis) => axis === undefined || (typeof axis === "number" && axis > 0 && axis < 100),
        ) &&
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
      : Object.keys(v).filter((k) => k !== "parts").length === (v.reverse === undefined ? 8 : 9) &&
        (v.parts === undefined ||
          ((v.kind === "level" || v.kind === "volume") && !liquidPartsError(v.parts))) &&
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
    parts: fill?.parts ?? {},
    pointColor: meter?.pointColor ?? "",
    pointPrefix: meter?.pointPrefix ?? "",
    pointSize: String(meter?.pointSize ?? ""),
    pointId: meter?.pointId ?? "",
    bold: meter?.bold ?? false,
    rollMs: String(meter?.rollMs ?? 0),
    pivotX: String(meter?.pivotX ?? 50),
    pivotY: String(meter?.pivotY ?? 50),
    startAngle: String(meter?.startAngle ?? 135),
    endAngle: String(meter?.endAngle ?? 405),
    precision: String(meter?.precision ?? 1),
    durationMs: String(meter?.durationMs ?? 300),
    reverse: fill?.reverse ?? false,
    kind: saved?.kind ?? fillKinds(type)[0] ?? "level",
    device: saved?.device,
    policies: policyDraft({ parameter: saved?.fallback }),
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
          { key: "pivotX", label: "pivotX", type: "number" },
          { key: "pivotY", label: "pivotY", type: "number" },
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
    ...(liquid && Object.keys(d.parts).length ? { parts: d.parts } : {}),
    ...(liquid && d.reverse ? { reverse: true } : {}),
    enabled: true,
    propertyId: d.propertyId.trim() || "preview",
    unit: d.unit.trim(),
    min: numeric(d.min),
    max: numeric(d.max),
    ...(d.kind === "meter"
      ? {
          ...(d.pointId
            ? {
                pointId: d.pointId,
                bold: d.bold,
                rollMs: numeric(d.rollMs),
                ...(d.pointPrefix ? { pointPrefix: d.pointPrefix } : {}),
                ...(d.pointColor ? { pointColor: d.pointColor } : {}),
                ...(d.pointSize ? { pointSize: numeric(d.pointSize) } : {}),
              }
            : {}),
          pivotX: numeric(d.pivotX),
          pivotY: numeric(d.pivotY),
          startAngle: numeric(d.startAngle),
          endAngle: numeric(d.endAngle),
          precision: numeric(d.precision),
          durationMs: numeric(d.durationMs),
        }
      : { amplitude: liquid ? numeric(d.amplitude) : 0, speed: liquid ? numeric(d.speed) : 0 }),
  };
  const { invalid, fallback } = numericPolicy(d.policies);
  if (invalid || !isRangeFill(type, rule)) return null;
  return {
    ...rule,
    ...(d.device ? { device: d.device } : {}),
    ...(fallback?.parameter ? { fallback: fallback.parameter } : {}),
  };
}
