import type { ConnectionPortWorldPose } from "./connectionPortProjection";
import type { PipePoint } from "../types/schema";

export const CONNECTION_ROUTER_GEOMETRY_EPSILON = 0.001;
export const DEFAULT_CONNECTION_ROUTE_CLEARANCE = 8;
export const DEFAULT_CONNECTION_ROUTE_LEAD_LENGTH = 16;

export const ConnectionRouteMode = {
  ORTHOGONAL: "orthogonal",
  FREE: "free",
} as const;

export type ConnectionRouteMode = (typeof ConnectionRouteMode)[keyof typeof ConnectionRouteMode];

export interface ConnectionRouteEndpoint extends ConnectionPortWorldPose {
  readonly ownerObstacleId?: string;
}

export interface ConnectionRouteWaypoint {
  readonly id: string;
  readonly position: Readonly<PipePoint>;
}

export interface ConnectionRouteBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface ConnectionRouteHardObstacle {
  readonly id: string;
  readonly bounds: ConnectionRouteBounds;
}

export interface ConnectionRouteSoftRoute {
  readonly connectionId: string;
  readonly points: readonly Readonly<PipePoint>[];
}

export interface ConnectionRoutingOptions {
  readonly clearance?: number;
  readonly leadLength?: number;
}

export interface ConnectionRouteInput {
  readonly source: ConnectionRouteEndpoint;
  readonly target: ConnectionRouteEndpoint;
  readonly mode?: ConnectionRouteMode;
  readonly waypoints: readonly ConnectionRouteWaypoint[];
  readonly hardObstacles: readonly ConnectionRouteHardObstacle[];
  readonly softRoutes: readonly ConnectionRouteSoftRoute[];
  readonly options?: ConnectionRoutingOptions;
}

export interface ConnectionRouteCrossing {
  readonly connectionId: string;
  readonly point: PipePoint;
  readonly routeSegmentIndex: number;
  readonly softRouteSegmentIndex: number;
}

export interface ConnectionRouteDiagnostics {
  readonly length: number;
  readonly bendCount: number;
  readonly crossings: ConnectionRouteCrossing[];
}

export interface ConnectionRouteCrossingInput {
  readonly points: readonly Readonly<PipePoint>[];
  readonly softRoutes: readonly ConnectionRouteSoftRoute[];
}

export interface ConnectionRouteSuccess {
  readonly ok: true;
  readonly points: PipePoint[];
  readonly diagnostics: ConnectionRouteDiagnostics;
}

export interface ConnectionRouteErrorDetails {
  readonly blockingObstacleIds: string[];
  readonly conflictingWaypointIds: string[];
}

export interface ConnectionRouteError {
  readonly code: "invalid_route_input" | "route_not_found";
  readonly message: string;
  readonly details: ConnectionRouteErrorDetails;
}

export interface ConnectionRouteFailure {
  readonly ok: false;
  readonly error: ConnectionRouteError;
}

export type ConnectionRouteResult = ConnectionRouteSuccess | ConnectionRouteFailure;

export interface ConnectionRouter {
  route(input: ConnectionRouteInput): ConnectionRouteResult;
  diagnoseCrossings(input: ConnectionRouteCrossingInput): ConnectionRouteCrossing[];
}

interface ExpandedObstacle {
  id: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function invalidRouteInput(
  message: string,
  blockingObstacleIds: readonly string[] = [],
  conflictingWaypointIds: readonly string[] = [],
): ConnectionRouteFailure {
  return {
    ok: false,
    error: {
      code: "invalid_route_input",
      message,
      details: {
        blockingObstacleIds: [...blockingObstacleIds].sort(),
        conflictingWaypointIds: [...conflictingWaypointIds].sort(),
      },
    },
  };
}

function isFinitePoint(point: Readonly<PipePoint>): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y);
}

function hasDuplicateIds(items: readonly { readonly id: string }[]): boolean {
  return new Set(items.map((item) => item.id)).size !== items.length;
}

function expandObstacle(
  obstacle: ConnectionRouteHardObstacle,
  clearance: number,
): ExpandedObstacle {
  return {
    id: obstacle.id,
    left: obstacle.bounds.x - clearance,
    top: obstacle.bounds.y - clearance,
    right: obstacle.bounds.x + obstacle.bounds.width + clearance,
    bottom: obstacle.bounds.y + obstacle.bounds.height + clearance,
  };
}

function pointInsideObstacle(point: Readonly<PipePoint>, obstacle: ExpandedObstacle): boolean {
  return (
    point.x > obstacle.left + CONNECTION_ROUTER_GEOMETRY_EPSILON &&
    point.x < obstacle.right - CONNECTION_ROUTER_GEOMETRY_EPSILON &&
    point.y > obstacle.top + CONNECTION_ROUTER_GEOMETRY_EPSILON &&
    point.y < obstacle.bottom - CONNECTION_ROUTER_GEOMETRY_EPSILON
  );
}

function validateInput(
  input: ConnectionRouteInput,
  clearance: number,
  leadLength: number,
): ConnectionRouteFailure | null {
  if (!Number.isFinite(clearance) || clearance < 0) {
    return invalidRouteInput("Routing clearance must be a finite non-negative number");
  }
  if (!Number.isFinite(leadLength) || leadLength <= 0) {
    return invalidRouteInput("Routing lead length must be a finite positive number");
  }
  if (input.mode !== undefined && !Object.values(ConnectionRouteMode).includes(input.mode)) {
    return invalidRouteInput("Route mode must be orthogonal or free");
  }

  for (const endpoint of [input.source, input.target]) {
    if (!isFinitePoint(endpoint.position) || !isFinitePoint(endpoint.direction)) {
      return invalidRouteInput("Connection route endpoints must contain finite coordinates");
    }
    if (
      Math.hypot(endpoint.direction.x, endpoint.direction.y) <= CONNECTION_ROUTER_GEOMETRY_EPSILON
    ) {
      return invalidRouteInput("Connection route endpoint directions must be non-zero");
    }
  }

  if (
    input.waypoints.some((waypoint) => waypoint.id.trim().length === 0) ||
    hasDuplicateIds(input.waypoints)
  ) {
    return invalidRouteInput("Routing waypoint IDs must be non-empty and unique");
  }
  const nonFiniteWaypoint = input.waypoints.find((waypoint) => !isFinitePoint(waypoint.position));
  if (nonFiniteWaypoint) {
    return invalidRouteInput(
      "Routing waypoints must contain finite coordinates",
      [],
      [nonFiniteWaypoint.id],
    );
  }

  if (
    input.hardObstacles.some((obstacle) => obstacle.id.trim().length === 0) ||
    hasDuplicateIds(input.hardObstacles)
  ) {
    return invalidRouteInput("Hard obstacle IDs must be non-empty and unique");
  }
  for (const obstacle of input.hardObstacles) {
    const { x, y, width, height } = obstacle.bounds;
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(width) ||
      !Number.isFinite(height) ||
      width <= 0 ||
      height <= 0
    ) {
      return invalidRouteInput("Hard obstacle bounds must be finite with positive dimensions");
    }
  }

  const softRouteIds = input.softRoutes.map((route) => ({ id: route.connectionId }));
  if (softRouteIds.some((route) => route.id.trim().length === 0) || hasDuplicateIds(softRouteIds)) {
    return invalidRouteInput("Soft route connection IDs must be non-empty and unique");
  }
  if (
    input.softRoutes.some(
      (route) => route.points.length < 2 || route.points.some((point) => !isFinitePoint(point)),
    )
  ) {
    return invalidRouteInput("Soft routes must contain at least two finite points");
  }

  const expandedObstacles = input.hardObstacles
    .map((obstacle) => expandObstacle(obstacle, clearance))
    .sort((left, right) => left.id.localeCompare(right.id));
  const blockingObstacleIds = new Set<string>();
  const conflictingWaypointIds = new Set<string>();
  for (const waypoint of input.waypoints) {
    for (const obstacle of expandedObstacles) {
      if (!pointInsideObstacle(waypoint.position, obstacle)) continue;
      blockingObstacleIds.add(obstacle.id);
      conflictingWaypointIds.add(waypoint.id);
    }
  }
  if (conflictingWaypointIds.size > 0) {
    return invalidRouteInput(
      "Routing waypoint lies inside an expanded hard obstacle",
      [...blockingObstacleIds],
      [...conflictingWaypointIds],
    );
  }

  return null;
}

function addScaled(
  point: Readonly<PipePoint>,
  direction: Readonly<PipePoint>,
  scale: number,
): PipePoint {
  const length = Math.hypot(direction.x, direction.y);
  return {
    x: point.x + (direction.x / length) * scale,
    y: point.y + (direction.y / length) * scale,
  };
}

function resolveLeadPoint(
  endpoint: ConnectionRouteEndpoint,
  leadLength: number,
  obstacles: readonly ExpandedObstacle[],
): PipePoint {
  const nominalLead = addScaled(endpoint.position, endpoint.direction, leadLength);
  const owner = obstacles.find((obstacle) => obstacle.id === endpoint.ownerObstacleId);
  if (
    !owner ||
    !pointInsideObstacle(endpoint.position, owner) ||
    !pointInsideObstacle(nominalLead, owner)
  ) {
    return nominalLead;
  }

  const directionLength = Math.hypot(endpoint.direction.x, endpoint.direction.y);
  const direction = {
    x: endpoint.direction.x / directionLength,
    y: endpoint.direction.y / directionLength,
  };
  const exitDistances: number[] = [];
  if (direction.x > CONNECTION_ROUTER_GEOMETRY_EPSILON) {
    exitDistances.push((owner.right - endpoint.position.x) / direction.x);
  } else if (direction.x < -CONNECTION_ROUTER_GEOMETRY_EPSILON) {
    exitDistances.push((owner.left - endpoint.position.x) / direction.x);
  }
  if (direction.y > CONNECTION_ROUTER_GEOMETRY_EPSILON) {
    exitDistances.push((owner.bottom - endpoint.position.y) / direction.y);
  } else if (direction.y < -CONNECTION_ROUTER_GEOMETRY_EPSILON) {
    exitDistances.push((owner.top - endpoint.position.y) / direction.y);
  }
  const exitDistance = Math.min(...exitDistances.filter((distance) => distance > 0));
  if (!Number.isFinite(exitDistance)) return nominalLead;
  return addScaled(
    endpoint.position,
    endpoint.direction,
    Math.max(leadLength, exitDistance + CONNECTION_ROUTER_GEOMETRY_EPSILON),
  );
}

function samePoint(left: Readonly<PipePoint>, right: Readonly<PipePoint>): boolean {
  return (
    Math.abs(left.x - right.x) <= CONNECTION_ROUTER_GEOMETRY_EPSILON &&
    Math.abs(left.y - right.y) <= CONNECTION_ROUTER_GEOMETRY_EPSILON
  );
}

function isCollinear(
  previous: Readonly<PipePoint>,
  point: Readonly<PipePoint>,
  next: Readonly<PipePoint>,
): boolean {
  const cross =
    (point.x - previous.x) * (next.y - point.y) - (point.y - previous.y) * (next.x - point.x);
  const scale = Math.max(
    1,
    Math.hypot(point.x - previous.x, point.y - previous.y),
    Math.hypot(next.x - point.x, next.y - point.y),
  );
  return Math.abs(cross) <= CONNECTION_ROUTER_GEOMETRY_EPSILON * scale;
}

function canonicalize(
  points: readonly Readonly<PipePoint>[],
  fixedPoints: readonly Readonly<PipePoint>[],
): PipePoint[] {
  const result: PipePoint[] = [];
  for (const point of points) {
    const previous = result[result.length - 1];
    if (previous && samePoint(previous, point)) continue;
    result.push({ x: point.x, y: point.y });
  }

  let index = 1;
  while (index < result.length - 1) {
    const previous = result[index - 1];
    const point = result[index];
    const next = result[index + 1];
    const isFixed = point && fixedPoints.some((fixedPoint) => samePoint(fixedPoint, point));
    if (previous && point && next && !isFixed && isCollinear(previous, point, next)) {
      result.splice(index, 1);
      continue;
    }
    index += 1;
  }

  return result;
}

function routeLength(points: readonly Readonly<PipePoint>[]): number {
  let length = 0;
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const point = points[index];
    if (previous && point) length += Math.hypot(point.x - previous.x, point.y - previous.y);
  }
  return length;
}

function countBends(points: readonly Readonly<PipePoint>[]): number {
  let bends = 0;
  for (let index = 1; index < points.length - 1; index += 1) {
    const previous = points[index - 1];
    const point = points[index];
    const next = points[index + 1];
    if (previous && point && next && !isCollinear(previous, point, next)) bends += 1;
  }
  return bends;
}

function segmentEntersObstacle(
  start: Readonly<PipePoint>,
  end: Readonly<PipePoint>,
  obstacle: ExpandedObstacle,
): boolean {
  let lower = 0;
  let upper = 1;
  const axes = [
    { origin: start.x, delta: end.x - start.x, min: obstacle.left, max: obstacle.right },
    { origin: start.y, delta: end.y - start.y, min: obstacle.top, max: obstacle.bottom },
  ];

  for (const axis of axes) {
    const min = axis.min + CONNECTION_ROUTER_GEOMETRY_EPSILON;
    const max = axis.max - CONNECTION_ROUTER_GEOMETRY_EPSILON;
    if (min >= max) return false;
    if (axis.delta === 0) {
      if (axis.origin <= min || axis.origin >= max) return false;
      continue;
    }

    const first = (min - axis.origin) / axis.delta;
    const second = (max - axis.origin) / axis.delta;
    lower = Math.max(lower, Math.min(first, second));
    upper = Math.min(upper, Math.max(first, second));
    if (lower >= upper) return false;
  }

  return lower < upper && upper > 0 && lower < 1;
}

function segmentBlockers(
  start: Readonly<PipePoint>,
  end: Readonly<PipePoint>,
  obstacles: readonly ExpandedObstacle[],
  ignoredObstacleId?: string,
): ExpandedObstacle[] {
  return obstacles.filter(
    (obstacle) => obstacle.id !== ignoredObstacleId && segmentEntersObstacle(start, end, obstacle),
  );
}

interface GraphNode {
  point: PipePoint;
  stableIndex: number;
}

interface SearchState {
  nodeIndex: number;
  previousNodeIndex: number | null;
  crossings: number;
  length: number;
  bends: number;
  path: number[];
  stableKey: string;
}

function comparePoints(left: Readonly<PipePoint>, right: Readonly<PipePoint>): number {
  return left.x - right.x || left.y - right.y;
}

function pointExactKey(point: Readonly<PipePoint>): string {
  return `${point.x}\u0000${point.y}`;
}

function createGraphNodes(
  start: Readonly<PipePoint>,
  end: Readonly<PipePoint>,
  mode: ConnectionRouteMode,
  obstacles: readonly ExpandedObstacle[],
): GraphNode[] {
  const points: PipePoint[] = [];
  if (mode === ConnectionRouteMode.ORTHOGONAL) {
    const xCoordinates = [start.x, end.x];
    const yCoordinates = [start.y, end.y];
    for (const obstacle of obstacles) {
      xCoordinates.push(obstacle.left, obstacle.right);
      yCoordinates.push(obstacle.top, obstacle.bottom);
    }
    for (const x of xCoordinates) {
      for (const y of yCoordinates) points.push({ x, y });
    }
  } else {
    points.push({ x: start.x, y: start.y }, { x: end.x, y: end.y });
    for (const obstacle of obstacles) {
      points.push(
        { x: obstacle.left, y: obstacle.top },
        { x: obstacle.left, y: obstacle.bottom },
        { x: obstacle.right, y: obstacle.top },
        { x: obstacle.right, y: obstacle.bottom },
      );
    }
  }

  const uniquePoints = new Map<string, PipePoint>();
  for (const point of points) uniquePoints.set(pointExactKey(point), point);
  return [...uniquePoints.values()]
    .filter(
      (point) =>
        samePoint(point, start) ||
        samePoint(point, end) ||
        !obstacles.some((obstacle) => pointInsideObstacle(point, obstacle)),
    )
    .sort(comparePoints)
    .map((point, stableIndex) => ({ point, stableIndex }));
}

function areOrthogonallyAligned(left: Readonly<PipePoint>, right: Readonly<PipePoint>): boolean {
  return left.x === right.x || left.y === right.y;
}

function compareSearchStates(left: SearchState, right: SearchState): number {
  if (left.crossings !== right.crossings) return left.crossings - right.crossings;
  if (Math.abs(left.length - right.length) > CONNECTION_ROUTER_GEOMETRY_EPSILON) {
    return left.length - right.length;
  }
  return left.bends - right.bends || left.stableKey.localeCompare(right.stableKey);
}

function crossProduct(left: Readonly<PipePoint>, right: Readonly<PipePoint>): number {
  return left.x * right.y - left.y * right.x;
}

function findSegmentIntersection(
  routeStart: Readonly<PipePoint>,
  routeEnd: Readonly<PipePoint>,
  softStart: Readonly<PipePoint>,
  softEnd: Readonly<PipePoint>,
): PipePoint | null {
  const routeVector = {
    x: routeEnd.x - routeStart.x,
    y: routeEnd.y - routeStart.y,
  };
  const softVector = {
    x: softEnd.x - softStart.x,
    y: softEnd.y - softStart.y,
  };
  const denominator = crossProduct(routeVector, softVector);
  if (Math.abs(denominator) <= CONNECTION_ROUTER_GEOMETRY_EPSILON) return null;

  const offset = { x: softStart.x - routeStart.x, y: softStart.y - routeStart.y };
  const routeParameter = crossProduct(offset, softVector) / denominator;
  const softParameter = crossProduct(offset, routeVector) / denominator;
  const parameterEpsilon =
    CONNECTION_ROUTER_GEOMETRY_EPSILON /
    Math.max(1, Math.hypot(routeVector.x, routeVector.y), Math.hypot(softVector.x, softVector.y));
  if (
    routeParameter < -parameterEpsilon ||
    routeParameter > 1 + parameterEpsilon ||
    softParameter < -parameterEpsilon ||
    softParameter > 1 + parameterEpsilon
  ) {
    return null;
  }

  return {
    x: routeStart.x + routeVector.x * routeParameter,
    y: routeStart.y + routeVector.y * routeParameter,
  };
}

function segmentCrossingCount(
  start: Readonly<PipePoint>,
  end: Readonly<PipePoint>,
  softRoutes: readonly ConnectionRouteSoftRoute[],
): number {
  let count = 0;
  for (const softRoute of softRoutes) {
    for (let index = 1; index < softRoute.points.length; index += 1) {
      const softStart = softRoute.points[index - 1];
      const softEnd = softRoute.points[index];
      if (!softStart || !softEnd) continue;
      const intersection = findSegmentIntersection(start, end, softStart, softEnd);
      if (!intersection || samePoint(intersection, start)) continue;
      if (index > 1 && samePoint(intersection, softStart)) continue;
      count += 1;
    }
  }
  return count;
}

function directionKey(previous: Readonly<PipePoint> | null, current: Readonly<PipePoint>): string {
  if (!previous) return "start";
  const dx = current.x - previous.x;
  const dy = current.y - previous.y;
  const length = Math.hypot(dx, dy);
  return `${(dx / length).toFixed(12)},${(dy / length).toFixed(12)}`;
}

function findRouteLeg(
  start: Readonly<PipePoint>,
  end: Readonly<PipePoint>,
  mode: ConnectionRouteMode,
  obstacles: readonly ExpandedObstacle[],
  softRoutes: readonly ConnectionRouteSoftRoute[],
): PipePoint[] | null {
  if (samePoint(start, end)) return [{ x: start.x, y: start.y }];
  const nodes = createGraphNodes(start, end, mode, obstacles);
  const startIndex = nodes.findIndex((node) => samePoint(node.point, start));
  const endIndex = nodes.findIndex((node) => samePoint(node.point, end));
  if (startIndex < 0 || endIndex < 0) return null;

  const initialState: SearchState = {
    nodeIndex: startIndex,
    previousNodeIndex: null,
    crossings: 0,
    length: 0,
    bends: 0,
    path: [startIndex],
    stableKey: String(nodes[startIndex]?.stableIndex ?? startIndex).padStart(8, "0"),
  };
  const queue = [initialState];
  const bestByState = new Map<string, SearchState>();

  while (queue.length > 0) {
    queue.sort(compareSearchStates);
    const current = queue.shift();
    if (!current) break;
    if (current.nodeIndex === endIndex) {
      return current.path.flatMap((nodeIndex) => {
        const point = nodes[nodeIndex]?.point;
        return point ? [{ x: point.x, y: point.y }] : [];
      });
    }

    const currentNode = nodes[current.nodeIndex];
    if (!currentNode) continue;
    for (let nextIndex = 0; nextIndex < nodes.length; nextIndex += 1) {
      if (nextIndex === current.nodeIndex) continue;
      const nextNode = nodes[nextIndex];
      if (!nextNode) continue;
      if (
        mode === ConnectionRouteMode.ORTHOGONAL &&
        !areOrthogonallyAligned(currentNode.point, nextNode.point)
      ) {
        continue;
      }
      if (segmentBlockers(currentNode.point, nextNode.point, obstacles).length > 0) continue;

      const previousNode =
        current.previousNodeIndex === null ? null : nodes[current.previousNodeIndex];
      const addsBend =
        previousNode && !isCollinear(previousNode.point, currentNode.point, nextNode.point) ? 1 : 0;
      const nextPath = [...current.path, nextIndex];
      const nextState: SearchState = {
        nodeIndex: nextIndex,
        previousNodeIndex: current.nodeIndex,
        crossings:
          current.crossings + segmentCrossingCount(currentNode.point, nextNode.point, softRoutes),
        length:
          current.length +
          Math.hypot(
            nextNode.point.x - currentNode.point.x,
            nextNode.point.y - currentNode.point.y,
          ),
        bends: current.bends + addsBend,
        path: nextPath,
        stableKey: `${current.stableKey},${String(nextNode.stableIndex).padStart(8, "0")}`,
      };
      const stateKey = `${nextIndex}|${directionKey(currentNode.point, nextNode.point)}`;
      const previousBest = bestByState.get(stateKey);
      if (previousBest && compareSearchStates(previousBest, nextState) <= 0) continue;
      bestByState.set(stateKey, nextState);
      queue.push(nextState);
    }
  }

  return null;
}

function findBlockingObstacleIds(
  start: Readonly<PipePoint>,
  end: Readonly<PipePoint>,
  mode: ConnectionRouteMode,
  obstacles: readonly ExpandedObstacle[],
): string[] {
  let blockingObstacles = [...obstacles];
  for (const obstacle of obstacles) {
    const reducedObstacles = blockingObstacles.filter((candidate) => candidate.id !== obstacle.id);
    if (findRouteLeg(start, end, mode, reducedObstacles, []) === null) {
      blockingObstacles = reducedObstacles;
    }
  }
  return blockingObstacles.map((obstacle) => obstacle.id);
}

function collectCrossings(
  points: readonly Readonly<PipePoint>[],
  softRoutes: readonly ConnectionRouteSoftRoute[],
): ConnectionRouteCrossing[] {
  const crossings: ConnectionRouteCrossing[] = [];
  const sortedSoftRoutes = [...softRoutes].sort((left, right) =>
    left.connectionId.localeCompare(right.connectionId),
  );
  for (let routeSegmentIndex = 1; routeSegmentIndex < points.length; routeSegmentIndex += 1) {
    const routeStart = points[routeSegmentIndex - 1];
    const routeEnd = points[routeSegmentIndex];
    if (!routeStart || !routeEnd) continue;
    for (const softRoute of sortedSoftRoutes) {
      for (
        let softRouteSegmentIndex = 1;
        softRouteSegmentIndex < softRoute.points.length;
        softRouteSegmentIndex += 1
      ) {
        const softStart = softRoute.points[softRouteSegmentIndex - 1];
        const softEnd = softRoute.points[softRouteSegmentIndex];
        if (!softStart || !softEnd) continue;
        const point = findSegmentIntersection(routeStart, routeEnd, softStart, softEnd);
        if (!point) continue;
        const duplicate = crossings.some(
          (crossing) =>
            crossing.connectionId === softRoute.connectionId && samePoint(crossing.point, point),
        );
        if (duplicate) continue;
        crossings.push({
          connectionId: softRoute.connectionId,
          point,
          routeSegmentIndex: routeSegmentIndex - 1,
          softRouteSegmentIndex: softRouteSegmentIndex - 1,
        });
      }
    }
  }
  return crossings;
}

function routeNotFound(
  blockingObstacleIds: readonly string[],
  conflictingWaypointIds: readonly string[] = [],
): ConnectionRouteFailure {
  return {
    ok: false,
    error: {
      code: "route_not_found",
      message: "No feasible connection route was found",
      details: {
        blockingObstacleIds: [...new Set(blockingObstacleIds)].sort(),
        conflictingWaypointIds: [...new Set(conflictingWaypointIds)].sort(),
      },
    },
  };
}

function findRoute(
  input: ConnectionRouteInput,
  mode: ConnectionRouteMode,
  clearance: number,
  leadLength: number,
): ConnectionRouteResult {
  const obstacles = input.hardObstacles
    .map((obstacle) => expandObstacle(obstacle, clearance))
    .sort((left, right) => left.id.localeCompare(right.id));
  const sourceLead = resolveLeadPoint(input.source, leadLength, obstacles);
  const targetLead = resolveLeadPoint(input.target, leadLength, obstacles);
  const sourceLeadBlockers = segmentBlockers(
    input.source.position,
    sourceLead,
    obstacles,
    input.source.ownerObstacleId,
  );
  const targetLeadBlockers = segmentBlockers(
    targetLead,
    input.target.position,
    obstacles,
    input.target.ownerObstacleId,
  );
  const leadBlockers = [...sourceLeadBlockers, ...targetLeadBlockers];
  if (leadBlockers.length > 0) return routeNotFound(leadBlockers.map((obstacle) => obstacle.id));

  const anchors = [sourceLead, ...input.waypoints.map((waypoint) => waypoint.position), targetLead];
  const bodyPoints: PipePoint[] = [];
  for (let index = 1; index < anchors.length; index += 1) {
    const start = anchors[index - 1];
    const end = anchors[index];
    if (!start || !end) continue;
    const leg = findRouteLeg(start, end, mode, obstacles, input.softRoutes);
    if (!leg) {
      const waypointIds = input.waypoints
        .slice(Math.max(0, index - 2), index)
        .map((waypoint) => waypoint.id);
      return routeNotFound(findBlockingObstacleIds(start, end, mode, obstacles), waypointIds);
    }
    if (bodyPoints.length > 0) leg.shift();
    bodyPoints.push(...leg);
  }

  const fixedPoints = [
    input.source.position,
    sourceLead,
    ...input.waypoints.map((waypoint) => waypoint.position),
    targetLead,
    input.target.position,
  ];
  const points = canonicalize(
    [input.source.position, ...bodyPoints, input.target.position],
    fixedPoints,
  );
  return {
    ok: true,
    points,
    diagnostics: {
      length: routeLength(points),
      bendCount: countBends(points),
      crossings: collectCrossings(points, input.softRoutes),
    },
  };
}

export const connectionRouter: ConnectionRouter = {
  route(input) {
    const clearance = input.options?.clearance ?? DEFAULT_CONNECTION_ROUTE_CLEARANCE;
    const leadLength = input.options?.leadLength ?? DEFAULT_CONNECTION_ROUTE_LEAD_LENGTH;
    const invalidInput = validateInput(input, clearance, leadLength);
    if (invalidInput) return invalidInput;

    return findRoute(input, input.mode ?? ConnectionRouteMode.ORTHOGONAL, clearance, leadLength);
  },
  diagnoseCrossings(input) {
    return collectCrossings(input.points, input.softRoutes);
  },
};
