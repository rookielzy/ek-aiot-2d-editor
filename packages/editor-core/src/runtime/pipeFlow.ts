import type { DeepReadonly } from "../commands/types";
import type { PipeRuntimeValues } from "../types/runtime";
import type { PipeGeometryData } from "../types/schema";

/** Signed canvas px/s along the design path. A stopped pipe retains its overlay. */
export function resolvePipeFlowVelocity(
  geometry: DeepReadonly<PipeGeometryData>,
  { flow, speed }: PipeRuntimeValues,
  previousVelocity = 0,
): number {
  if (!geometry.flowEnabled) return 0;
  const configured = geometry.flowSpeed;
  let velocity = Math.min(
    2000,
    configured !== undefined && Number.isFinite(configured) ? configured : 120,
  );
  if (geometry.flowSpeedMode === "signed") {
    if (
      !geometry.flowSpeedBinding ||
      typeof speed !== "number" ||
      !Number.isFinite(speed) ||
      velocity <= 0
    )
      return 0;
    const { fullScale = 100, start = 0, stop = 0 } = geometry.signedFlow ?? {};
    const magnitude = Math.abs(speed);
    if (
      magnitude <= stop ||
      (magnitude < start && Math.sign(previousVelocity) !== Math.sign(speed))
    )
      return 0;
    let from = 0,
      base = 0;
    for (const { at, speed: target } of geometry.signedFlow?.segments ?? []) {
      const capped = Math.min(velocity, target);
      if (magnitude <= at)
        return Math.sign(speed) * (base + ((magnitude - from) / (at - from)) * (capped - base));
      from = at;
      base = capped;
    }
    return (
      Math.sign(speed) *
      (base + Math.min(1, (magnitude - from) / (fullScale - from)) * (velocity - base))
    );
  }
  if (geometry.flowSpeedMode === "value") {
    if (!geometry.flowSpeedBinding || typeof speed !== "number" || !Number.isFinite(speed))
      return 0;
    velocity = Math.min(velocity, speed);
  }
  if (velocity <= 0) return 0;
  if (!geometry.flowBinding) return velocity;
  if (flow == null || (typeof flow === "number" && !Number.isFinite(flow))) return 0;
  if (geometry.flowReverseValues?.includes(flow)) return -velocity;
  return geometry.flowActiveValues?.includes(flow) ? velocity : 0;
}
