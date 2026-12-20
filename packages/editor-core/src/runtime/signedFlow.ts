import type { PipeGeometryData } from "../types/schema";
import type { DeepReadonly } from "../commands/types";

type Mapping = NonNullable<PipeGeometryData["signedFlow"]>;
export const DEFAULT_SIGNED_FLOW = { fullScale: 100, start: 0, stop: 0 } as const;
function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function parseSignedFlow(value: unknown): Mapping | null {
  if (
    !value ||
    typeof value !== "object" ||
    !("fullScale" in value) ||
    !("start" in value) ||
    !("stop" in value)
  )
    return null;
  const { fullScale, start, stop } = value;
  if (
    !finite(fullScale) ||
    fullScale <= 0 ||
    !finite(start) ||
    !finite(stop) ||
    stop < 0 ||
    start < stop ||
    start > fullScale
  )
    return null;
  const result: Mapping = { fullScale, start, stop };
  if ("segments" in value && value.segments !== undefined) {
    if (!Array.isArray(value.segments)) return null;
    let last = 0;
    result.segments = [];
    for (const point of value.segments as unknown[]) {
      if (!point || typeof point !== "object" || !("at" in point) || !("speed" in point))
        return null;
      const { at, speed } = point;
      if (
        !finite(at) ||
        at <= last ||
        at >= fullScale ||
        !finite(speed) ||
        speed < 0 ||
        speed > 2000
      )
        return null;
      result.segments.push({ at, speed });
      last = at;
    }
  }
  return result;
}

export function cloneSignedFlow(value: DeepReadonly<Mapping>): Mapping {
  const { segments, ...rest } = value;
  return { ...rest, ...(segments ? { segments: segments.map((point) => ({ ...point })) } : {}) };
}

export function signedFlowFields(current: DeepReadonly<Mapping> = DEFAULT_SIGNED_FLOW) {
  return (["fullScale", "start", "stop", "segments"] as const).map((key) => ({
    key,
    value:
      key === "segments"
        ? (current.segments?.map((p) => p.at + "=" + p.speed).join(", ") ?? "")
        : String(current[key]),
    parse(raw: string) {
      const text = raw.trim();
      if (key !== "segments")
        return text ? parseSignedFlow({ ...current, [key]: Number(text) }) : null;
      const segments = [];
      if (text)
        for (const pair of text.split(/[,，]/)) {
          const parts = pair.split("=");
          if (parts.length !== 2 || parts.some((v) => !v.trim())) return null;
          segments.push({ at: Number(parts[0]), speed: Number(parts[1]) });
        }
      return parseSignedFlow({ ...current, segments });
    },
  }));
}
