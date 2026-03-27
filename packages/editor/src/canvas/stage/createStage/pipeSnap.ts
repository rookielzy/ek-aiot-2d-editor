import type { CanvasConfig, PipePoint } from "../../../types/schema";
import type { SnappingConfig } from "../../../types/interaction";

import { resolveSnapOffset, type SnapReferenceRect, type SnapResult } from "../snapping";

export interface PipeSnapHandle {
  resolvePointSnap: (params: {
    point: PipePoint;
    referenceRects: SnapReferenceRect[];
  }) => { point: PipePoint; snap: SnapResult };
  toAxisSnap: (params: { snap: SnapResult; axis: "x" | "y" }) => SnapResult;
}

export function createPipeSnap(params: {
  getSnappingConfig: () => SnappingConfig;
  getCanvasConfig: () => CanvasConfig;
  getWorldScale: () => number;
}): PipeSnapHandle {
  function resolvePointSnapParams(): { gridSize: number | null; thresholdWorld: number } | null {
    const snappingConfig = params.getSnappingConfig();
    if (!snappingConfig.enabled) return null;

    const scale = params.getWorldScale();
    if (!Number.isFinite(scale) || scale <= 0) return null;

    const thresholdWorld = snappingConfig.thresholdPx / scale;
    if (!Number.isFinite(thresholdWorld) || thresholdWorld <= 0) return null;

    const grid = params.getCanvasConfig().grid;
    const gridSize = grid.enabled && Number.isFinite(grid.size) && grid.size > 0 ? grid.size : null;

    return { gridSize, thresholdWorld };
  }

  function resolvePointSnap(input: {
    point: PipePoint;
    referenceRects: SnapReferenceRect[];
  }): { point: PipePoint; snap: SnapResult } {
    const point = input.point;
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return { point, snap: EMPTY_SNAP };

    const snapParams = resolvePointSnapParams();
    if (!snapParams) return { point, snap: EMPTY_SNAP };

    const snap = resolveSnapOffset({
      dragRect: { x: point.x, y: point.y, width: 0, height: 0 },
      referenceRects: input.referenceRects,
      gridSize: snapParams.gridSize,
      thresholdWorld: snapParams.thresholdWorld,
    });

    return { point: { x: point.x + snap.dx, y: point.y + snap.dy }, snap };
  }

  function toAxisSnap(input: { snap: SnapResult; axis: "x" | "y" }): SnapResult {
    if (input.axis === "x") return { ...input.snap, dy: 0, matchY: null };
    return { ...input.snap, dx: 0, matchX: null };
  }

  const EMPTY_SNAP: SnapResult = {
    dx: 0,
    dy: 0,
    matchX: null,
    matchY: null,
  };

  return { resolvePointSnap, toAxisSnap };
}
