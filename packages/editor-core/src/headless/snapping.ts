import type { SnappingConfig } from "../types/interaction";

import {
  invalidateHeadlessSessionSnapshot,
  type HeadlessSessionMutableState,
} from "./sessionInternals";

const DEFAULT_SNAPPING_THRESHOLD_PX = 6;
const MIN_SNAPPING_THRESHOLD_PX = 1;
const MAX_SNAPPING_THRESHOLD_PX = 32;

export function createDefaultSnappingConfig(): SnappingConfig {
  return Object.freeze({
    enabled: false,
    thresholdPx: DEFAULT_SNAPPING_THRESHOLD_PX,
  });
}

export function normalizeSnappingConfig(snapping: SnappingConfig | undefined): SnappingConfig {
  const defaults = createDefaultSnappingConfig();
  if (!snapping) return defaults;

  const thresholdPx =
    typeof snapping.thresholdPx === "number" && Number.isFinite(snapping.thresholdPx)
      ? Math.max(
          MIN_SNAPPING_THRESHOLD_PX,
          Math.min(MAX_SNAPPING_THRESHOLD_PX, Math.trunc(snapping.thresholdPx)),
        )
      : defaults.thresholdPx;

  return Object.freeze({
    enabled: typeof snapping.enabled === "boolean" ? snapping.enabled : defaults.enabled,
    thresholdPx,
  });
}

export function setSnappingEnabled(state: HeadlessSessionMutableState, enabled: boolean): boolean {
  if (typeof enabled !== "boolean") return false;
  if (enabled === state.snapping.enabled) return false;
  state.snapping = Object.freeze({ ...state.snapping, enabled });
  invalidateHeadlessSessionSnapshot(state);
  return true;
}

export function setSnappingThresholdPx(
  state: HeadlessSessionMutableState,
  thresholdPx: number,
): boolean {
  if (!Number.isFinite(thresholdPx)) return false;
  const nextThresholdPx = Math.max(
    MIN_SNAPPING_THRESHOLD_PX,
    Math.min(MAX_SNAPPING_THRESHOLD_PX, Math.trunc(thresholdPx)),
  );
  if (nextThresholdPx === state.snapping.thresholdPx) return false;
  state.snapping = Object.freeze({ ...state.snapping, thresholdPx: nextThresholdPx });
  invalidateHeadlessSessionSnapshot(state);
  return true;
}
