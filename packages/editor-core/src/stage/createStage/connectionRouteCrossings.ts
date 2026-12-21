import Konva from "konva";

import {
  CONNECTION_ROUTER_GEOMETRY_EPSILON,
  connectionRouter,
} from "../../geometry/connectionRouter";
import type { NodeInstance, PipePoint, TopologicalConnection } from "../../types/schema";

const CROSSING_BRIDGE_HALF_LENGTH = 8;
const CROSSING_BRIDGE_HEIGHT = 6;
const CROSSING_GAP_PADDING = 4;

interface RenderableConnectionRoute {
  connectionId: string;
  nodeId: string;
  points: PipePoint[];
  stroke: string;
  strokeWidth: number;
  opacity: number;
}

export interface ConnectionRouteCrossingRendererHandle {
  readonly cuts: ReadonlyMap<string, ReadonlyMap<number, readonly number[]>>;
  sync: (nodes: readonly NodeInstance[], connections: readonly TopologicalConnection[]) => void;
}

function projectPoint(node: NodeInstance, point: Readonly<PipePoint>): PipePoint {
  const radians = (node.visual.rotation * Math.PI) / 180;
  const scaledX = point.x * node.visual.scaleX;
  const scaledY = point.y * node.visual.scaleY;
  return {
    x: node.visual.x + scaledX * Math.cos(radians) - scaledY * Math.sin(radians),
    y: node.visual.y + scaledX * Math.sin(radians) + scaledY * Math.cos(radians),
  };
}

function toRenderableRoute(node: NodeInstance): RenderableConnectionRoute | null {
  const geometry = node.geometryData;
  if (
    node.type !== "connection_route" ||
    geometry?.kind !== "connection_route" ||
    !node.visual.visible ||
    node.visual.opacity <= 0 ||
    geometry.points.length < 2
  ) {
    return null;
  }

  const points = geometry.points.map((point) => projectPoint(node, point));
  if (points.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))) return null;

  return {
    connectionId: geometry.connectionId,
    nodeId: node.id,
    points,
    stroke: node.visual.stroke,
    strokeWidth: node.visual.strokeWidth,
    opacity: node.visual.opacity,
  };
}

function compareRoutes(left: RenderableConnectionRoute, right: RenderableConnectionRoute): number {
  return (
    left.connectionId.localeCompare(right.connectionId) || left.nodeId.localeCompare(right.nodeId)
  );
}

function samePoint(left: Readonly<PipePoint>, right: Readonly<PipePoint>): boolean {
  return (
    Math.abs(left.x - right.x) <= CONNECTION_ROUTER_GEOMETRY_EPSILON &&
    Math.abs(left.y - right.y) <= CONNECTION_ROUTER_GEOMETRY_EPSILON
  );
}

function connectionEndpoints(
  route: RenderableConnectionRoute,
  connection: TopologicalConnection,
): Array<{ nodeId: string; point: PipePoint }> {
  const first = route.points[0];
  const last = route.points[route.points.length - 1];
  if (!first || !last) return [];
  return [
    { nodeId: connection.source.nodeId, point: first },
    { nodeId: connection.target.nodeId, point: last },
  ];
}

function isExplicitSharedEndpointCrossing(
  leftRoute: RenderableConnectionRoute,
  leftConnection: TopologicalConnection | undefined,
  rightRoute: RenderableConnectionRoute,
  rightConnection: TopologicalConnection | undefined,
  crossing: Readonly<PipePoint>,
): boolean {
  if (!leftConnection || !rightConnection) return false;
  const rightEndpoints = connectionEndpoints(rightRoute, rightConnection);
  return connectionEndpoints(leftRoute, leftConnection).some((leftEndpoint) =>
    rightEndpoints.some(
      (rightEndpoint) =>
        leftEndpoint.nodeId === rightEndpoint.nodeId &&
        (samePoint(leftEndpoint.point, crossing) || samePoint(rightEndpoint.point, crossing)),
    ),
  );
}

function segmentBridgeOffsets(
  start: Readonly<PipePoint>,
  end: Readonly<PipePoint>,
  crossing: Readonly<PipePoint>,
): { start: number; end: number; rotation: number } | null {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  if (!Number.isFinite(length) || length === 0) return null;

  const distanceFromStart = Math.hypot(crossing.x - start.x, crossing.y - start.y);
  const distanceToEnd = Math.hypot(end.x - crossing.x, end.y - crossing.y);
  return {
    start: -Math.min(CROSSING_BRIDGE_HALF_LENGTH, distanceFromStart),
    end: Math.min(CROSSING_BRIDGE_HALF_LENGTH, distanceToEnd),
    rotation: (Math.atan2(dy, dx) * 180) / Math.PI,
  };
}

export function createConnectionRouteCrossingRenderer(params: {
  group: Konva.Group;
  getBackgroundColor: () => string;
}): ConnectionRouteCrossingRendererHandle {
  // Fractions along each segment are identical in world and node-local coordinates.
  const cuts = new Map<string, Map<number, number[]>>();
  function recordCut(route: RenderableConnectionRoute, index: number, point: PipePoint): void {
    const a = route.points[index],
      b = route.points[index + 1];
    if (!a || !b) return;
    const fraction = Math.hypot(point.x - a.x, point.y - a.y) / Math.hypot(b.x - a.x, b.y - a.y);
    if (!(fraction > 0 && fraction < 1)) return;
    const segments = cuts.get(route.nodeId) ?? new Map<number, number[]>();
    const offsets = segments.get(index) ?? [];
    offsets.push(fraction);
    segments.set(index, offsets);
    cuts.set(route.nodeId, segments);
  }

  function appendCrossing(paramsForCrossing: {
    route: RenderableConnectionRoute;
    crossedRoute: RenderableConnectionRoute;
    point: PipePoint;
    routeSegmentIndex: number;
  }): void {
    const start = paramsForCrossing.route.points[paramsForCrossing.routeSegmentIndex];
    const end = paramsForCrossing.route.points[paramsForCrossing.routeSegmentIndex + 1];
    if (!start || !end) return;
    const offsets = segmentBridgeOffsets(start, end, paramsForCrossing.point);
    if (!offsets || offsets.start === offsets.end) return;

    const marker = new Konva.Group({
      name: "connection-route-crossing",
      x: paramsForCrossing.point.x,
      y: paramsForCrossing.point.y,
      rotation: offsets.rotation,
      connectionId: paramsForCrossing.route.connectionId,
      crossedConnectionId: paramsForCrossing.crossedRoute.connectionId,
      listening: false,
    });
    const gap = new Konva.Line({
      name: "connection-route-crossing-gap",
      points: [offsets.start, 0, offsets.end, 0],
      stroke: params.getBackgroundColor(),
      strokeWidth:
        Math.max(paramsForCrossing.route.strokeWidth, paramsForCrossing.crossedRoute.strokeWidth) +
        CROSSING_GAP_PADDING,
      lineCap: "round",
      listening: false,
    });
    const bridge = new Konva.Line({
      name: "connection-route-crossing-bridge",
      points: [
        offsets.start,
        0,
        offsets.start / 2,
        -CROSSING_BRIDGE_HEIGHT,
        offsets.end / 2,
        -CROSSING_BRIDGE_HEIGHT,
        offsets.end,
        0,
      ],
      stroke: paramsForCrossing.route.stroke,
      strokeWidth: paramsForCrossing.route.strokeWidth,
      opacity: paramsForCrossing.route.opacity,
      lineCap: "round",
      lineJoin: "round",
      bezier: true,
      listening: false,
    });
    marker.add(gap);
    marker.add(bridge);
    params.group.add(marker);
  }

  function sync(
    nodes: readonly NodeInstance[],
    connections: readonly TopologicalConnection[],
  ): void {
    cuts.clear();
    params.group.destroyChildren();
    const routes = nodes.flatMap((node) => {
      const route = toRenderableRoute(node);
      return route ? [route] : [];
    });
    routes.sort(compareRoutes);

    const connectionById = new Map(connections.map((connection) => [connection.id, connection]));
    const routeByConnectionId = new Map(routes.map((route) => [route.connectionId, route]));
    for (const [routeIndex, route] of routes.entries()) {
      const previousRoutes = routes.slice(0, routeIndex);
      const crossings = connectionRouter.diagnoseCrossings({
        points: route.points,
        softRoutes: previousRoutes.map((previousRoute) => ({
          connectionId: previousRoute.connectionId,
          points: previousRoute.points,
        })),
      });
      for (const crossing of crossings) {
        const crossedRoute = routeByConnectionId.get(crossing.connectionId);
        if (!crossedRoute) continue;
        if (
          isExplicitSharedEndpointCrossing(
            route,
            connectionById.get(route.connectionId),
            crossedRoute,
            connectionById.get(crossedRoute.connectionId),
            crossing.point,
          )
        ) {
          continue;
        }
        recordCut(route, crossing.routeSegmentIndex, crossing.point);
        recordCut(crossedRoute, crossing.softRouteSegmentIndex, crossing.point);
        appendCrossing({
          route,
          crossedRoute,
          point: crossing.point,
          routeSegmentIndex: crossing.routeSegmentIndex,
        });
      }
    }
    for (const segments of cuts.values())
      for (const offsets of segments.values()) offsets.sort((a, b) => a - b);
  }

  return { sync, cuts };
}
