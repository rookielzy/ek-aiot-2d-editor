import type { Emphasis } from "../types/schema";
export const emphasisDefaults = {
  glow: { kind: "glow", target: "marker", radius: 8, intensity: 0.7 },
  blink: { kind: "blink", mode: "visibility" },
  shake: { kind: "shake", direction: "horizontal", amplitude: 3 },
} as const;
export const emphasisLimits = {
  frequency: [0.25, 2, 0.25],
  count: [1, 10, 1],
  radius: [1, 20, 1],
  intensity: [0, 1, 0.05],
  amplitude: [1, 6, 1],
} as const;
function isKind(kind: unknown): kind is Emphasis["kind"] {
  return typeof kind === "string" && Object.prototype.hasOwnProperty.call(emphasisDefaults, kind);
}
export function isEmphasis(value: unknown): value is Emphasis {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  const { kind, color } = v;
  if (!isKind(kind)) return false;
  if (v.enabled !== undefined && typeof v.enabled !== "boolean") return false;
  const keys = ["enabled", "frequency", "count", "color", ...Object.keys(emphasisDefaults[kind])];
  if (
    Object.keys(v).some((k) => !keys.includes(k)) ||
    typeof color !== "string" ||
    !/^#[0-9a-f]{6}$/i.test(color)
  )
    return false;
  for (const [key, [min, max]] of Object.entries(emphasisLimits)) {
    if (!keys.includes(key)) continue;
    const n = v[key];
    if (typeof n !== "number" || !Number.isFinite(n) || n < min || n > max) return false;
  }
  if (!Number.isInteger(v.count)) return false;
  if (kind === "blink") return v.mode === "visibility" || v.mode === "color";
  if (kind === "glow")
    return (
      v.target === undefined ||
      v.target === "marker" ||
      v.target === "body" ||
      v.target === "outline"
    );
  return v.direction === "horizontal" || v.direction === "vertical" || v.direction === "random";
}

export const emphasisKinds = {
  off: "emphasisOff",
  glow: "localGlow",
  blink: "blink",
  shake: "shake",
} as const;
export function emphasisFields(rule: Emphasis) {
  const names = {
    count: "cycles",
    frequency: "frequency",
    radius: "glowRadius",
    intensity: "intensity",
    amplitude: "shakeAmplitude",
  } as const;
  const keys = Object.keys(emphasisLimits) as (keyof typeof emphasisLimits)[];
  return keys.flatMap((key) => {
    const value = (rule as Partial<Record<keyof typeof emphasisLimits, number>>)[key];
    if (typeof value !== "number") return [];
    const [min, max, step] = emphasisLimits[key];
    return [{ key, label: names[key], value, min, max, step }];
  });
}
export function emphasisOptions(rule: Emphasis) {
  if (rule.kind === "glow")
    return {
      key: "target",
      value: rule.target ?? "marker",
      options: [
        ["marker", "glowMarker"],
        ["body", "glowBody"],
        ["outline", "glowOutline"],
      ],
    } as const;
  if (rule.kind === "blink")
    return {
      key: "mode",
      value: rule.mode,
      options: [
        ["visibility", "blinkVisibility"],
        ["color", "blinkColor"],
      ],
    } as const;
  if (rule.kind === "shake")
    return {
      key: "direction",
      value: rule.direction,
      options: [
        ["horizontal", "shakeX"],
        ["vertical", "shakeY"],
        ["random", "shakeRandom"],
      ],
    } as const;
  return null;
}
export function changeEmphasis(rule: Emphasis | undefined, key: string, value: string) {
  if (key === "kind") {
    if (!isKind(value)) return null;
    return {
      ...emphasisDefaults[value],
      frequency: rule?.frequency ?? 1,
      count: rule?.count ?? 3,
      color: rule?.color ?? "#ff9900",
    };
  }
  const next = {
    ...rule,
    [key]: Object.prototype.hasOwnProperty.call(emphasisLimits, key) ? Number(value) : value,
  };
  return isEmphasis(next) ? next : (rule ?? null);
}
