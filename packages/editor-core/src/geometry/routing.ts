import type { PipePoint } from "../types/schema";
import type { LayoutSpacingPreset } from "./layout";
import type { OrthogonalDirection, WorldRect } from "./ports";

export const ORTHOGONAL_ROUTING_ALGORITHM_REVISION = "orthogonal-visibility-v1" as const;

export type OrthogonalRouteEndpoint = {
  readonly point: PipePoint;
  readonly exitDirection: OrthogonalDirection;
  readonly exitBounds?: WorldRect;
};

export type OrthogonalRouteInput = {
  readonly source: OrthogonalRouteEndpoint;
  readonly target: OrthogonalRouteEndpoint;
  readonly obstacles: readonly WorldRect[];
  readonly envelope: WorldRect;
  readonly spacing: LayoutSpacingPreset;
  readonly maxVisited?: number;
};

export type OrthogonalRouteResult =
  | {
      readonly status: "routed";
      readonly algorithmRevision: typeof ORTHOGONAL_ROUTING_ALGORITHM_REVISION;
      readonly points: readonly PipePoint[];
    }
  | { readonly status: "failed"; readonly code: "ROUTE_NOT_FOUND" };

type GraphNeighbor = {
  readonly key: string;
  readonly point: PipePoint;
  readonly direction: OrthogonalDirection;
  readonly distance: number;
};

type SearchItem = {
  readonly stateKey: string;
  readonly pointKey: string;
  readonly point: PipePoint;
  readonly direction: OrthogonalDirection | null;
  readonly distance: number;
  readonly turns: number;
  readonly score: number;
  readonly sequence: number;
};

const CLEARANCE_BY_PRESET: Record<LayoutSpacingPreset, number> = {
  compact: 8,
  normal: 16,
  relaxed: 24,
};

const DIRECTION_ORDER: readonly OrthogonalDirection[] = ["right", "down", "left", "up"];

function pointKey(point: PipePoint): string {
  return `${point.x},${point.y}`;
}

function stateKey(point: PipePoint, direction: OrthogonalDirection | null): string {
  return `${pointKey(point)}|${direction ?? "start"}`;
}

function move(point: PipePoint, direction: OrthogonalDirection, distance: number): PipePoint {
  if (direction === "left") return { x: point.x - distance, y: point.y };
  if (direction === "right") return { x: point.x + distance, y: point.y };
  if (direction === "up") return { x: point.x, y: point.y - distance };
  return { x: point.x, y: point.y + distance };
}

function resolveEndpointStub(endpoint: OrthogonalRouteEndpoint, clearance: number): PipePoint {
  if (!endpoint.exitBounds) return move(endpoint.point, endpoint.exitDirection, clearance);
  const bounds = inflate(endpoint.exitBounds, clearance);
  if (endpoint.exitDirection === "left") return { x: bounds.x, y: endpoint.point.y };
  if (endpoint.exitDirection === "right") {
    return { x: bounds.x + bounds.width, y: endpoint.point.y };
  }
  if (endpoint.exitDirection === "up") return { x: endpoint.point.x, y: bounds.y };
  return { x: endpoint.point.x, y: bounds.y + bounds.height };
}

function inflate(rect: WorldRect, clearance: number): WorldRect {
  return {
    x: rect.x - clearance,
    y: rect.y - clearance,
    width: rect.width + clearance * 2,
    height: rect.height + clearance * 2,
  };
}

function pointInsideEnvelope(point: PipePoint, envelope: WorldRect): boolean {
  return (
    point.x >= envelope.x &&
    point.y >= envelope.y &&
    point.x <= envelope.x + envelope.width &&
    point.y <= envelope.y + envelope.height
  );
}

function pointInsideObstacle(point: PipePoint, obstacle: WorldRect): boolean {
  return (
    point.x > obstacle.x &&
    point.y > obstacle.y &&
    point.x < obstacle.x + obstacle.width &&
    point.y < obstacle.y + obstacle.height
  );
}

function segmentCrossesObstacle(start: PipePoint, end: PipePoint, obstacle: WorldRect): boolean {
  if (start.y === end.y) {
    if (start.y <= obstacle.y || start.y >= obstacle.y + obstacle.height) return false;
    const minX = Math.min(start.x, end.x);
    const maxX = Math.max(start.x, end.x);
    return minX < obstacle.x + obstacle.width && maxX > obstacle.x;
  }
  if (start.x === end.x) {
    if (start.x <= obstacle.x || start.x >= obstacle.x + obstacle.width) return false;
    const minY = Math.min(start.y, end.y);
    const maxY = Math.max(start.y, end.y);
    return minY < obstacle.y + obstacle.height && maxY > obstacle.y;
  }
  return true;
}

function segmentIsClear(
  start: PipePoint,
  end: PipePoint,
  obstacles: readonly WorldRect[],
): boolean {
  return !obstacles.some((obstacle) => segmentCrossesObstacle(start, end, obstacle));
}

function uniqueSorted(values: Iterable<number>): number[] {
  return [...new Set(values)].sort((left, right) => left - right);
}

function directionBetween(start: PipePoint, end: PipePoint): OrthogonalDirection {
  if (start.x < end.x) return "right";
  if (start.x > end.x) return "left";
  return start.y < end.y ? "down" : "up";
}

function addNeighbor(graph: Map<string, GraphNeighbor[]>, start: PipePoint, end: PipePoint): void {
  const startKey = pointKey(start);
  const endKey = pointKey(end);
  const distance = Math.abs(start.x - end.x) + Math.abs(start.y - end.y);
  graph.get(startKey)?.push({
    key: endKey,
    point: end,
    direction: directionBetween(start, end),
    distance,
  });
  graph.get(endKey)?.push({
    key: startKey,
    point: start,
    direction: directionBetween(end, start),
    distance,
  });
}

function buildVisibilityGraph(params: {
  readonly xs: readonly number[];
  readonly ys: readonly number[];
  readonly envelope: WorldRect;
  readonly obstacles: readonly WorldRect[];
}): Map<string, GraphNeighbor[]> {
  const graph = new Map<string, GraphNeighbor[]>();
  const points = new Map<string, PipePoint>();
  for (const y of params.ys) {
    for (const x of params.xs) {
      const point = { x, y };
      if (!pointInsideEnvelope(point, params.envelope)) continue;
      if (params.obstacles.some((obstacle) => pointInsideObstacle(point, obstacle))) continue;
      points.set(pointKey(point), point);
      graph.set(pointKey(point), []);
    }
  }

  for (const y of params.ys) {
    const row = params.xs
      .map((x) => points.get(pointKey({ x, y })))
      .filter((point): point is PipePoint => point !== undefined);
    for (let index = 1; index < row.length; index += 1) {
      const start = row[index - 1];
      const end = row[index];
      if (start && end && segmentIsClear(start, end, params.obstacles)) {
        addNeighbor(graph, start, end);
      }
    }
  }

  for (const x of params.xs) {
    const column = params.ys
      .map((y) => points.get(pointKey({ x, y })))
      .filter((point): point is PipePoint => point !== undefined);
    for (let index = 1; index < column.length; index += 1) {
      const start = column[index - 1];
      const end = column[index];
      if (start && end && segmentIsClear(start, end, params.obstacles)) {
        addNeighbor(graph, start, end);
      }
    }
  }

  for (const neighbors of graph.values()) {
    neighbors.sort((left, right) => {
      const directionOrder =
        DIRECTION_ORDER.indexOf(left.direction) - DIRECTION_ORDER.indexOf(right.direction);
      return directionOrder || left.point.x - right.point.x || left.point.y - right.point.y;
    });
  }
  return graph;
}

function manhattan(left: PipePoint, right: PipePoint): number {
  return Math.abs(left.x - right.x) + Math.abs(left.y - right.y);
}

function popBest(queue: SearchItem[]): SearchItem | undefined {
  queue.sort(
    (left, right) =>
      left.score - right.score ||
      left.turns - right.turns ||
      left.distance - right.distance ||
      left.sequence - right.sequence,
  );
  return queue.shift();
}

function reconstructPath(
  end: SearchItem,
  parentByState: ReadonlyMap<string, string>,
  itemByState: ReadonlyMap<string, SearchItem>,
): PipePoint[] {
  const points: PipePoint[] = [];
  let current: SearchItem | undefined = end;
  while (current) {
    points.push(current.point);
    const parentKey = parentByState.get(current.stateKey);
    current = parentKey ? itemByState.get(parentKey) : undefined;
  }
  return points.reverse();
}

function searchVisibilityGraph(params: {
  readonly graph: ReadonlyMap<string, readonly GraphNeighbor[]>;
  readonly start: PipePoint;
  readonly startDirection: OrthogonalDirection;
  readonly target: PipePoint;
  readonly maxVisited: number;
}): PipePoint[] | null {
  const startItem: SearchItem = {
    stateKey: stateKey(params.start, params.startDirection),
    pointKey: pointKey(params.start),
    point: params.start,
    direction: params.startDirection,
    distance: 0,
    turns: 0,
    score: manhattan(params.start, params.target),
    sequence: 0,
  };
  const queue = [startItem];
  const bestByState = new Map([[startItem.stateKey, { distance: 0, turns: 0 }]]);
  const parentByState = new Map<string, string>();
  const itemByState = new Map([[startItem.stateKey, startItem]]);
  let sequence = 1;
  let visited = 0;

  while (queue.length > 0 && visited < params.maxVisited) {
    const current = popBest(queue);
    if (!current) break;
    visited += 1;
    if (current.pointKey === pointKey(params.target)) {
      return reconstructPath(current, parentByState, itemByState);
    }

    for (const neighbor of params.graph.get(current.pointKey) ?? []) {
      const turns =
        current.turns + (current.direction && current.direction !== neighbor.direction ? 1 : 0);
      const distance = current.distance + neighbor.distance;
      const nextStateKey = stateKey(neighbor.point, neighbor.direction);
      const previous = bestByState.get(nextStateKey);
      if (
        previous &&
        (previous.distance < distance ||
          (previous.distance === distance && previous.turns <= turns))
      ) {
        continue;
      }
      const next: SearchItem = {
        stateKey: nextStateKey,
        pointKey: neighbor.key,
        point: neighbor.point,
        direction: neighbor.direction,
        distance,
        turns,
        score: distance + manhattan(neighbor.point, params.target),
        sequence,
      };
      sequence += 1;
      bestByState.set(nextStateKey, { distance, turns });
      parentByState.set(nextStateKey, current.stateKey);
      itemByState.set(nextStateKey, next);
      queue.push(next);
    }
  }
  return null;
}

function compressPath(points: readonly PipePoint[]): PipePoint[] {
  const result: PipePoint[] = [];
  for (const point of points) {
    const previous = result[result.length - 1];
    if (previous && previous.x === point.x && previous.y === point.y) continue;
    const beforePrevious = result[result.length - 2];
    if (
      beforePrevious &&
      previous &&
      ((beforePrevious.x === previous.x && previous.x === point.x) ||
        (beforePrevious.y === previous.y && previous.y === point.y))
    ) {
      result[result.length - 1] = point;
      continue;
    }
    result.push({ x: point.x, y: point.y });
  }
  return result;
}

export function routeOrthogonalPath(input: OrthogonalRouteInput): OrthogonalRouteResult {
  const clearance = CLEARANCE_BY_PRESET[input.spacing];
  const maxVisited = input.maxVisited ?? 4096;
  if (!clearance || !Number.isInteger(maxVisited) || maxVisited <= 0) {
    return { status: "failed", code: "ROUTE_NOT_FOUND" };
  }
  const obstacles = input.obstacles.map((obstacle) => inflate(obstacle, clearance));
  const sourceStub = resolveEndpointStub(input.source, clearance);
  const targetStub = resolveEndpointStub(input.target, clearance);
  if (
    !pointInsideEnvelope(sourceStub, input.envelope) ||
    !pointInsideEnvelope(targetStub, input.envelope) ||
    obstacles.some(
      (obstacle) =>
        pointInsideObstacle(sourceStub, obstacle) || pointInsideObstacle(targetStub, obstacle),
    )
  ) {
    return { status: "failed", code: "ROUTE_NOT_FOUND" };
  }

  const xs = uniqueSorted([
    input.envelope.x,
    input.envelope.x + input.envelope.width,
    sourceStub.x,
    targetStub.x,
    ...obstacles.flatMap((obstacle) => [obstacle.x, obstacle.x + obstacle.width]),
  ]);
  const ys = uniqueSorted([
    input.envelope.y,
    input.envelope.y + input.envelope.height,
    sourceStub.y,
    targetStub.y,
    ...obstacles.flatMap((obstacle) => [obstacle.y, obstacle.y + obstacle.height]),
  ]);
  if (xs.length * ys.length > maxVisited * 4) {
    return { status: "failed", code: "ROUTE_NOT_FOUND" };
  }

  const graph = buildVisibilityGraph({ xs, ys, envelope: input.envelope, obstacles });
  const corePath = searchVisibilityGraph({
    graph,
    start: sourceStub,
    startDirection: input.source.exitDirection,
    target: targetStub,
    maxVisited,
  });
  if (!corePath) return { status: "failed", code: "ROUTE_NOT_FOUND" };

  return {
    status: "routed",
    algorithmRevision: ORTHOGONAL_ROUTING_ALGORITHM_REVISION,
    points: compressPath([input.source.point, ...corePath, input.target.point]),
  };
}
