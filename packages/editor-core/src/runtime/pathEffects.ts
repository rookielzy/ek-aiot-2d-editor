import type { FlowStyle, PathTrace } from "../types/schema";
import { isPlainRecord } from "../data-sources/json";

function within(n: unknown, min: number, max: number): n is number {
  return typeof n === "number" && n >= min && n <= max;
}
export function isFlowStyle(value: unknown): value is FlowStyle {
  return (
    isPlainRecord(value) &&
    Object.keys(value).every((key) =>
      ["kind", "color", "spacing", "width", "reverse"].includes(key),
    ) &&
    (value.reverse === undefined || typeof value.reverse === "boolean") &&
    (value.kind === "dash" ||
      value.kind === "arrows" ||
      value.kind === "particles" ||
      value.kind === "pulse" ||
      value.kind === "glow") &&
    typeof value.color === "string" &&
    /^#[a-f0-9]{6}$/i.test(value.color) &&
    within(value.width, 1, 64) &&
    within(value.spacing, 4, 1000)
  );
}

export function supportsTrace(type: string) {
  return ["rect", "circle", "polygon", "pipe_path", "connection_route"].includes(type);
}
export function isPathTrace(value: unknown): value is PathTrace {
  return (
    isPlainRecord(value) &&
    Object.keys(value).length === 6 &&
    typeof value.color === "string" &&
    /^#[a-f0-9]{6}$/i.test(value.color) &&
    within(value.width, 1, 64) &&
    within(value.start, 0, 100) &&
    within(value.progress, 0, 100) &&
    within(value.length, 0, 100) &&
    typeof value.reverse === "boolean"
  );
}

export const flowKinds = ["dash", "arrows", "particles", "pulse", "glow"] as const;
export const defaultTrace: PathTrace = {
  color: "#06b6d4",
  width: 3,
  start: 0,
  progress: 100,
  length: 0,
  reverse: false,
};
export function defaultFlowStyle(strokeWidth: number): FlowStyle {
  return {
    kind: "dash",
    color: "#22c55e",
    width: Math.min(64, Math.max(2, strokeWidth - 2)),
    spacing: 24,
  };
}
export function pathFields(effect: PathTrace | FlowStyle) {
  const width = { key: "width", min: 1, max: 64, value: effect.width } as const;
  return "kind" in effect
    ? [width, { key: "spacing", min: 4, max: 1000, value: effect.spacing } as const]
    : [
        width,
        ...(["start", "progress", "length"] as const).map((key) => ({
          key,
          min: 0,
          max: 100,
          value: effect[key],
        })),
      ];
}
export type PathField = ReturnType<typeof pathFields>[number];
export function pathValue(field: PathField, raw: string) {
  const n = Number(raw);
  return raw.trim() && within(n, field.min, field.max) ? n : null;
}
