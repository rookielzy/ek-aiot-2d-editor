import { DEFAULT_SIGNED_FLOW } from "./signedFlow";
import type { DeepReadonly } from "../commands/types";
import type { PipeRuntimeValues } from "../types/runtime";
import type { NodeGeometryData } from "../types/schema";

/** Signed canvas px/s. Use resolvePipeFlowState for successive readings with hysteresis. */
export function resolvePipeFlowVelocity(
  geometry: DeepReadonly<NodeGeometryData>,
  inputs: PipeRuntimeValues,
  previousDirection = 0,
): number {
  return resolvePipeFlowState(geometry, inputs, previousDirection).velocity;
}

export const DEFAULT_PIPE_FLOW_SPEED = 120;

const stopped = { direction: 0, velocity: 0 } as const;

/** Feed direction back on the next sample, even at a zero-speed interpolation knot. */
export function resolvePipeFlowState(
  geometry: DeepReadonly<NodeGeometryData>,
  inputs: PipeRuntimeValues,
  previousDirection = 0,
) {
  if (!geometry.flowEnabled) return stopped;
  const configured = geometry.flowSpeed;
  const limit = Math.min(
    2000,
    configured !== undefined && Number.isFinite(configured) ? configured : DEFAULT_PIPE_FLOW_SPEED,
  );
  if (geometry.flowSpeedMode !== "signed") {
    const velocity = legacyVelocity(geometry, inputs, limit);
    return { direction: Math.sign(velocity), velocity };
  }
  const { speed } = inputs;
  if (!geometry.flowSpeedBinding || typeof speed !== "number" || !Number.isFinite(speed))
    return stopped;
  const mapping = geometry.signedFlow ?? DEFAULT_SIGNED_FLOW;
  const magnitude = Math.abs(speed);
  const direction = Math.sign(speed);
  if (
    magnitude <= mapping.stop ||
    (magnitude < mapping.start && Math.sign(previousDirection) !== direction)
  )
    return stopped;
  const pixels = interpolateSpeed(mapping, magnitude, Math.max(0, limit));
  return { direction, velocity: pixels === 0 ? 0 : direction * pixels };
}

function interpolateSpeed(
  { fullScale, segments }: DeepReadonly<NonNullable<NodeGeometryData["signedFlow"]>>,
  magnitude: number,
  limit: number,
) {
  let from = 0;
  let base = 0;
  for (const { at, speed } of segments ?? []) {
    const capped = Math.min(limit, speed);
    if (magnitude <= at) return base + ((magnitude - from) / (at - from)) * (capped - base);
    from = at;
    base = capped;
  }
  return base + Math.min(1, (magnitude - from) / (fullScale - from)) * (limit - base);
}

function legacyVelocity(
  geometry: DeepReadonly<NodeGeometryData>,
  { flow, speed }: PipeRuntimeValues,
  velocity: number,
) {
  if (geometry.flowSpeedMode === "value") {
    if (!geometry.flowSpeedBinding || typeof speed !== "number" || !Number.isFinite(speed))
      return 0;
    velocity = Math.min(velocity, speed);
  }
  if (velocity <= 0) return 0;
  if (!geometry.flowBinding) return geometry.flowStyle?.reverse ? -velocity : velocity;
  if (flow == null || (typeof flow === "number" && !Number.isFinite(flow))) return 0;
  if (geometry.flowReverseValues?.includes(flow)) return -velocity;
  return geometry.flowActiveValues?.includes(flow) ? velocity : 0;
}
