import type {
  NodeInstance,
  PipeConnectionData,
  PipeConnectionEndpoint,
  PipePoint,
} from "../types/schema";
import type { LayoutSpacingPreset } from "./layout";
import { resolveNodePortWorldPoint, resolveNodeWorldBounds } from "./ports";
import { routeOrthogonalPath } from "./routing";

export type SemanticConnectionFailureCode =
  | "PORT_NOT_FOUND"
  | "PORT_ALREADY_CONNECTED"
  | "PORT_DIRECTION_INCOMPATIBLE"
  | "PORT_MEDIUM_INCOMPATIBLE"
  | "ROUTE_NOT_FOUND"
  | "TOPOLOGY_INCOMPLETE";

export type RouteSemanticConnectionResult =
  | { readonly status: "routed"; readonly points: readonly PipePoint[] }
  | { readonly status: "failed"; readonly code: SemanticConnectionFailureCode };

function endpointsEqual(left: PipeConnectionEndpoint, right: PipeConnectionEndpoint): boolean {
  return left.nodeId === right.nodeId && left.portId === right.portId;
}

function endpointIsOccupied(
  nodes: readonly NodeInstance[],
  endpoint: PipeConnectionEndpoint,
  excludePipeId: string | undefined,
): boolean {
  return nodes.some((node) => {
    if (node.id === excludePipeId || !node.connectionData) return false;
    return (
      endpointsEqual(node.connectionData.source, endpoint) ||
      endpointsEqual(node.connectionData.target, endpoint)
    );
  });
}

export function routeSemanticConnection(input: {
  readonly nodes: readonly NodeInstance[];
  readonly connection: PipeConnectionData;
  readonly canvas: { readonly width: number; readonly height: number };
  readonly spacing: LayoutSpacingPreset;
  readonly excludePipeId?: string;
}): RouteSemanticConnectionResult {
  if (endpointsEqual(input.connection.source, input.connection.target)) {
    return { status: "failed", code: "TOPOLOGY_INCOMPLETE" };
  }
  const sourceNode = input.nodes.find((node) => node.id === input.connection.source.nodeId);
  const targetNode = input.nodes.find((node) => node.id === input.connection.target.nodeId);
  if (!sourceNode || !targetNode) return { status: "failed", code: "PORT_NOT_FOUND" };

  const source = resolveNodePortWorldPoint(sourceNode, input.connection.source.portId);
  const target = resolveNodePortWorldPoint(targetNode, input.connection.target.portId);
  if (source.status === "failed" || target.status === "failed") {
    return { status: "failed", code: "PORT_NOT_FOUND" };
  }
  if (source.direction === "input" || target.direction === "output") {
    return { status: "failed", code: "PORT_DIRECTION_INCOMPATIBLE" };
  }
  // Port roles feed planner-level circuit semantics. Built-ins deliberately mix specific roles
  // with generic inlet/outlet roles, so core cannot infer a universal role equality rule.
  if (source.medium !== target.medium) {
    return { status: "failed", code: "PORT_MEDIUM_INCOMPATIBLE" };
  }
  if (
    endpointIsOccupied(input.nodes, input.connection.source, input.excludePipeId) ||
    endpointIsOccupied(input.nodes, input.connection.target, input.excludePipeId)
  ) {
    return { status: "failed", code: "PORT_ALREADY_CONNECTED" };
  }

  const obstacles = input.nodes
    .filter((node) => node.type !== "pipe_path")
    .map(resolveNodeWorldBounds);
  const sourceBounds = resolveNodeWorldBounds(sourceNode);
  const targetBounds = resolveNodeWorldBounds(targetNode);
  const routed = routeOrthogonalPath({
    source: {
      point: source.point,
      exitDirection: source.exitDirection,
      exitBounds: sourceBounds,
    },
    target: {
      point: target.point,
      exitDirection: target.exitDirection,
      exitBounds: targetBounds,
    },
    obstacles,
    envelope: { x: 0, y: 0, width: input.canvas.width, height: input.canvas.height },
    spacing: input.spacing,
  });
  return routed.status === "routed"
    ? { status: "routed", points: routed.points }
    : { status: "failed", code: routed.code };
}
