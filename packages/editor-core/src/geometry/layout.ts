import type { NodeInstance } from "../types/schema";
import { resolveNodeWorldBounds, type WorldRect } from "./ports";

export const LAYERED_GRID_ALGORITHM_REVISION = "layered-grid-v1" as const;

export type LayoutDirection = "row" | "column";
export type LayoutSpacingPreset = "compact" | "normal" | "relaxed";
export type LayoutRegion = "canvas" | "top" | "center" | "bottom" | "left" | "right";

export type LayeredGridLayoutInput = {
  readonly nodes: readonly NodeInstance[];
  readonly obstacles: readonly NodeInstance[];
  readonly canvas: { readonly width: number; readonly height: number };
  readonly direction: LayoutDirection;
  readonly spacing: LayoutSpacingPreset;
  readonly region: LayoutRegion;
};

export type LayeredGridLayoutResult =
  | {
      readonly status: "laid-out";
      readonly algorithmRevision: typeof LAYERED_GRID_ALGORITHM_REVISION;
      readonly positions: readonly {
        readonly id: string;
        readonly x: number;
        readonly y: number;
      }[];
    }
  | { readonly status: "failed"; readonly code: "LAYOUT_NOT_FOUND" };

const SPACING_BY_PRESET: Record<LayoutSpacingPreset, number> = {
  compact: 16,
  normal: 32,
  relaxed: 64,
};

function compareIdentity(left: NodeInstance, right: NodeInstance): number {
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

function resolveRegionBounds(
  canvas: LayeredGridLayoutInput["canvas"],
  region: LayoutRegion,
  padding: number,
): WorldRect | null {
  if (
    !Number.isFinite(canvas.width) ||
    !Number.isFinite(canvas.height) ||
    canvas.width <= padding * 2 ||
    canvas.height <= padding * 2
  ) {
    return null;
  }

  const inner = {
    x: padding,
    y: padding,
    width: canvas.width - padding * 2,
    height: canvas.height - padding * 2,
  };
  if (region === "canvas") return inner;
  if (region === "top") return { ...inner, height: inner.height / 2 };
  if (region === "bottom") {
    return { ...inner, y: inner.y + inner.height / 2, height: inner.height / 2 };
  }
  if (region === "left") return { ...inner, width: inner.width / 2 };
  if (region === "right") {
    return { ...inner, x: inner.x + inner.width / 2, width: inner.width / 2 };
  }
  return {
    x: inner.x + inner.width / 4,
    y: inner.y + inner.height / 4,
    width: inner.width / 2,
    height: inner.height / 2,
  };
}

function overlapsWithGap(candidate: WorldRect, obstacle: WorldRect, gap: number): boolean {
  return (
    candidate.x < obstacle.x + obstacle.width + gap &&
    candidate.x + candidate.width + gap > obstacle.x &&
    candidate.y < obstacle.y + obstacle.height + gap &&
    candidate.y + candidate.height + gap > obstacle.y
  );
}

function isInside(candidate: WorldRect, region: WorldRect): boolean {
  return (
    candidate.x >= region.x &&
    candidate.y >= region.y &&
    candidate.x + candidate.width <= region.x + region.width &&
    candidate.y + candidate.height <= region.y + region.height
  );
}

function sortedCoordinates(values: Iterable<number>): number[] {
  return [...new Set(values)].sort((left, right) => left - right);
}

function findPosition(params: {
  readonly bounds: WorldRect;
  readonly occupied: readonly WorldRect[];
  readonly region: WorldRect;
  readonly gap: number;
  readonly direction: LayoutDirection;
}): WorldRect | null {
  const xs = sortedCoordinates([
    params.region.x,
    ...params.occupied.map((rect) => rect.x + rect.width + params.gap),
  ]);
  const ys = sortedCoordinates([
    params.region.y,
    ...params.occupied.map((rect) => rect.y + rect.height + params.gap),
  ]);
  const outerCoordinates = params.direction === "row" ? ys : xs;
  const innerCoordinates = params.direction === "row" ? xs : ys;

  for (const outerCoordinate of outerCoordinates) {
    for (const innerCoordinate of innerCoordinates) {
      const candidate: WorldRect =
        params.direction === "row"
          ? {
              x: innerCoordinate,
              y: outerCoordinate,
              width: params.bounds.width,
              height: params.bounds.height,
            }
          : {
              x: outerCoordinate,
              y: innerCoordinate,
              width: params.bounds.width,
              height: params.bounds.height,
            };
      if (!isInside(candidate, params.region)) continue;
      if (params.occupied.some((rect) => overlapsWithGap(candidate, rect, params.gap))) continue;
      return candidate;
    }
  }
  return null;
}

export function layoutLayeredGrid(input: LayeredGridLayoutInput): LayeredGridLayoutResult {
  const gap = SPACING_BY_PRESET[input.spacing];
  if (!gap) return { status: "failed", code: "LAYOUT_NOT_FOUND" };
  const region = resolveRegionBounds(input.canvas, input.region, gap);
  if (!region) return { status: "failed", code: "LAYOUT_NOT_FOUND" };

  const occupied = input.obstacles.map(resolveNodeWorldBounds);
  const positions: Array<{ id: string; x: number; y: number }> = [];
  for (const node of [...input.nodes].sort(compareIdentity)) {
    const bounds = resolveNodeWorldBounds(node);
    const placement = findPosition({ bounds, occupied, region, gap, direction: input.direction });
    if (!placement) return { status: "failed", code: "LAYOUT_NOT_FOUND" };
    positions.push({
      id: node.id,
      x: node.visual.x + placement.x - bounds.x,
      y: node.visual.y + placement.y - bounds.y,
    });
    occupied.push(placement);
  }

  return { status: "laid-out", algorithmRevision: LAYERED_GRID_ALGORITHM_REVISION, positions };
}
