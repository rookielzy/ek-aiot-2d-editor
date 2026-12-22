import type { Mechanical } from "../types/schema";
import { isPlainRecord } from "../data-sources/json";
export function mechanicalKinds(type: string): Mechanical["kind"][] {
  return type === "rect"
    ? ["swing", "belt"]
    : type === "air_compressor"
      ? ["compressor"]
      : type === "air_dryer"
        ? ["dryer"]
        : [];
}
export function mechanicalProperties(rule: Mechanical) {
  const secondary =
    rule.kind === "compressor"
      ? rule.loadPropertyId
      : rule.kind === "dryer"
        ? rule.faultPropertyId
        : rule.kind === "belt"
          ? rule.speedPropertyId
          : undefined;
  return secondary ? [rule.propertyId, secondary] : [rule.propertyId];
}
export function isMechanical(type: string, v: unknown): v is Mechanical {
  if (
    !isPlainRecord(v) ||
    !mechanicalKinds(type).some((k) => k === v.kind) ||
    typeof v.enabled !== "boolean"
  )
    return false;
  const field = (s: unknown) =>
    typeof s === "string" && (!!s || v.enabled === false) && s.trim() === s;
  const within = (x: unknown, min: number, max: number) =>
    typeof x === "number" && x >= min && x <= max;
  if (!field(v.propertyId)) return false;
  const count = Object.keys(v).length;
  if (v.kind === "compressor" || v.kind === "dryer") {
    const id = v.kind === "compressor" ? v.loadPropertyId : v.faultPropertyId;
    return count === 4 && field(id) && (id !== v.propertyId || id === "");
  }
  if (typeof v.reverse !== "boolean") return false;
  if (v.kind === "swing")
    return (
      count === 9 &&
      within(v.pivotX, 0, 100) &&
      within(v.pivotY, 0, 100) &&
      within(v.baseAngle, -360, 360) &&
      within(v.amplitude, 0, 180) &&
      within(v.speed, 0, 5)
    );
  return (
    count === (v.speedPropertyId === undefined ? 8 : 9) &&
    (v.speedPropertyId === undefined ||
      (field(v.speedPropertyId) &&
        (v.speedPropertyId !== v.propertyId || v.speedPropertyId === ""))) &&
    within(v.spacing, 4, 512) &&
    within(v.speed, 0, 2000) &&
    (v.axis === "x" || v.axis === "y") &&
    (v.texture === "bars" || v.texture === "dots")
  );
}

export function mechanicalDraft(type: string, saved?: Mechanical) {
  const arm = saved?.kind === "swing" ? saved : undefined;
  const belt = saved?.kind === "belt" ? saved : undefined;
  return {
    device: saved?.device,
    kind: saved?.kind ?? mechanicalKinds(type)[0] ?? "swing",
    propertyId: saved?.propertyId ?? "",
    loadPropertyId: saved?.kind === "compressor" ? saved.loadPropertyId : "",
    faultPropertyId: saved?.kind === "dryer" ? saved.faultPropertyId : "",
    speedPropertyId: belt?.speedPropertyId ?? "",
    reverse: arm?.reverse ?? belt?.reverse ?? false,
    axis: belt?.axis ?? "x",
    texture: belt?.texture ?? "bars",
    spacing: String(belt?.spacing ?? 20),
    beltSpeed: String(belt?.speed ?? 40),
    pivotX: String(arm?.pivotX ?? 50),
    pivotY: String(arm?.pivotY ?? 50),
    baseAngle: String(arm?.baseAngle ?? 0),
    amplitude: String(arm?.amplitude ?? 30),
    frequency: String(arm?.speed ?? 1),
  };
}
type Draft = ReturnType<typeof mechanicalDraft>;
export function mechanicalFields(d: Draft) {
  return [
    "propertyId",
    ...(d.kind === "compressor"
      ? (["loadPropertyId"] as const)
      : d.kind === "dryer"
        ? (["faultPropertyId"] as const)
        : d.kind === "swing"
          ? (["pivotX", "pivotY", "baseAngle", "amplitude", "frequency"] as const)
          : (["spacing", "beltSpeed", "speedPropertyId"] as const)),
  ] as const;
}
export function decodeMechanical(type: string, d: Draft) {
  const number = (s: string) => (s.trim() ? Number(s) : NaN);
  const common = { enabled: true, propertyId: d.propertyId.trim() || "preview", kind: d.kind };
  const rule =
    d.kind === "compressor"
      ? { ...common, loadPropertyId: d.loadPropertyId.trim() || "preview-load" }
      : d.kind === "dryer"
        ? { ...common, faultPropertyId: d.faultPropertyId.trim() || "preview-fault" }
        : d.kind === "swing"
          ? {
              ...common,
              reverse: d.reverse,
              pivotX: number(d.pivotX),
              pivotY: number(d.pivotY),
              baseAngle: number(d.baseAngle),
              amplitude: number(d.amplitude),
              speed: number(d.frequency),
            }
          : {
              ...common,
              reverse: d.reverse,
              axis: d.axis,
              texture: d.texture,
              spacing: number(d.spacing),
              speed: number(d.beltSpeed),
              ...(d.speedPropertyId.trim() ? { speedPropertyId: d.speedPropertyId.trim() } : {}),
            };
  return isMechanical(type, rule) ? { ...rule, ...(d.device ? { device: d.device } : {}) } : null;
}
export function mechanicalReady(d: Draft) {
  return (
    !!d.propertyId.trim() &&
    (d.kind !== "compressor" || !!d.loadPropertyId.trim()) &&
    (d.kind !== "dryer" || !!d.faultPropertyId.trim())
  );
}
