import type { RangeFill } from "../types/schema";
import { isPlainRecord } from "../data-sources/json";
export function fillKinds(type: string): RangeFill["kind"][] {
  if (type === "air_receiver_tank") return ["pressure"];
  return type === "rect" || type === "circle"
    ? ["level", "volume", "horizontal", "vertical", "ring", "segmented"]
    : [];
}
export function isRangeFill(type: string, v: unknown): v is RangeFill {
  return (
    isPlainRecord(v) &&
    Object.keys(v).length === (v.reverse === undefined ? 8 : 9) &&
    (v.reverse === undefined ||
      ((v.kind === "level" || v.kind === "volume") && typeof v.reverse === "boolean")) &&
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
    typeof v.amplitude === "number" &&
    v.amplitude >= 0 &&
    v.amplitude <= 20 &&
    typeof v.speed === "number" &&
    v.speed >= 0 &&
    v.speed <= 5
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
  return {
    reverse: saved?.reverse ?? false,
    kind: saved?.kind ?? (pressure ? "pressure" : "level"),
    propertyId: saved?.propertyId ?? "",
    unit: saved?.unit ?? (pressure ? "MPa" : "%"),
    min: String(saved?.min ?? 0),
    max: String(saved?.max ?? (pressure ? 1 : 100)),
    amplitude: String(saved?.amplitude ?? 3),
    speed: String(saved?.speed ?? 1),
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
    amplitude: liquid ? numeric(d.amplitude) : 0,
    speed: liquid ? numeric(d.speed) : 0,
  };
  return isRangeFill(type, rule) ? rule : null;
}
