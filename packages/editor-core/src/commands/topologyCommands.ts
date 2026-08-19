import { projectConnectionPortPose } from "../geometry/connectionPortProjection";
import {
  ConnectionRouteMode,
  DEFAULT_CONNECTION_ROUTE_CLEARANCE,
  DEFAULT_CONNECTION_ROUTE_LEAD_LENGTH,
  connectionRouter,
  type ConnectionRouteHardObstacle,
  type ConnectionRouteSoftRoute,
  type ConnectionRouteWaypoint,
} from "../geometry/connectionRouter";
import type {
  ConnectionPort,
  NodeInstance,
  PipePoint,
  TopologicalConnectionEndpoint,
} from "../types/schema";
import { issueDocumentCommand } from "./commandIssuer";
import { allocateCommandIdentity } from "./contentCommandSupport";
import { normalizePipeWorldPoints } from "./pipeCommands";
import type { DocumentCommand } from "./types";

const FIRST_ENABLED_CONNECTION_CATEGORY = "process-piping";

export interface CreateTopologyConnectionCommandInput {
  readonly source: TopologicalConnectionEndpoint;
  readonly target: TopologicalConnectionEndpoint;
  readonly routeMode?: "orthogonal" | "free";
  readonly waypoints?: readonly ConnectionRouteWaypoint[];
}

export type CreateTopologyConnectionCommandOutput = {
  readonly connectionId: string;
  readonly routeNodeId: string;
  readonly affectedNodeIds: string[];
  readonly affectedConnectionIds: string[];
  readonly affectedRouteNodeIds: string[];
};

type TopologyEndpointIntent = {
  readonly nodeId: string;
  readonly portId: string;
};

type TopologyWaypointIntent = {
  readonly id: string;
  readonly position: { readonly x: number; readonly y: number };
};

type CreateTopologyConnectionIntent = {
  readonly connectionId: string;
  readonly routeNodeId: string;
  readonly source: TopologyEndpointIntent;
  readonly target: TopologyEndpointIntent;
  readonly routeMode: "orthogonal" | "free";
  readonly waypoints: TopologyWaypointIntent[];
};

function findPort(
  nodes: readonly NodeInstance[],
  endpoint: TopologicalConnectionEndpoint,
): { node: NodeInstance; port: ConnectionPort } | undefined {
  const node = nodes.find((candidate) => candidate.id === endpoint.nodeId);
  const port = node?.connectionPorts?.find((candidate) => candidate.id === endpoint.portId);
  return node && port ? { node, port } : undefined;
}

function findOccupyingConnectionId(
  connections: readonly {
    readonly id: string;
    readonly source: TopologicalConnectionEndpoint;
    readonly target: TopologicalConnectionEndpoint;
  }[],
  endpoint: TopologicalConnectionEndpoint,
): string | undefined {
  return connections.find((connection) =>
    [connection.source, connection.target].some(
      (candidate) => candidate.nodeId === endpoint.nodeId && candidate.portId === endpoint.portId,
    ),
  )?.id;
}

function domainError(code: string, message: string, details: { [key: string]: string | string[] }) {
  return { domainError: { code, message, details } };
}

function rotate(point: Readonly<PipePoint>, degrees: number): PipePoint {
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return {
    x: point.x * cos - point.y * sin,
    y: point.x * sin + point.y * cos,
  };
}

function projectNodePoint(node: NodeInstance, point: Readonly<PipePoint>): PipePoint {
  const projected = rotate(
    { x: point.x * node.visual.scaleX, y: point.y * node.visual.scaleY },
    node.visual.rotation,
  );
  return { x: node.visual.x + projected.x, y: node.visual.y + projected.y };
}

function projectNodeBounds(node: NodeInstance): ConnectionRouteHardObstacle["bounds"] {
  const corners = [
    { x: 0, y: 0 },
    { x: node.visual.width, y: 0 },
    { x: node.visual.width, y: node.visual.height },
    { x: 0, y: node.visual.height },
  ].map((point) => projectNodePoint(node, point));
  const xs = corners.map((point) => point.x);
  const ys = corners.map((point) => point.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return {
    x,
    y,
    width: Math.max(...xs) - x,
    height: Math.max(...ys) - y,
  };
}

function collectHardObstacles(nodes: readonly NodeInstance[]): ConnectionRouteHardObstacle[] {
  return nodes
    .filter(
      (node) =>
        node.visual.visible && node.type !== "pipe_path" && node.type !== "connection_route",
    )
    .map((node) => ({ id: node.id, bounds: projectNodeBounds(node) }));
}

function collectSoftRoutes(nodes: readonly NodeInstance[]): ConnectionRouteSoftRoute[] {
  return nodes.flatMap((node) => {
    const geometry = node.geometryData;
    if (node.type !== "connection_route" || geometry?.kind !== "connection_route") return [];
    return [
      {
        connectionId: geometry.connectionId,
        points: geometry.points.map((point) => projectNodePoint(node, point)),
      },
    ];
  });
}

function buildRouteNode(params: {
  readonly routeNodeId: string;
  readonly connectionId: string;
  readonly routeMode: "orthogonal" | "free";
  readonly waypoints: readonly ConnectionRouteWaypoint[];
  readonly points: readonly PipePoint[];
  readonly zIndex: number;
}): NodeInstance | undefined {
  const projected = normalizePipeWorldPoints(params.points);
  if (!projected) return undefined;
  return {
    id: params.routeNodeId,
    type: "connection_route",
    name: "Connection Route",
    visual: {
      ...projected.visual,
      rotation: 0,
      zIndex: params.zIndex,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#000000",
      stroke: "#0f172a",
      strokeWidth: 4,
    },
    geometryData: {
      kind: "connection_route",
      connectionId: params.connectionId,
      mode: params.routeMode,
      waypoints: params.waypoints.map((waypoint) => ({
        id: waypoint.id,
        position: { ...waypoint.position },
      })),
      points: projected.localPoints.map((point) => ({ ...point })),
      clearance: DEFAULT_CONNECTION_ROUTE_CLEARANCE,
      leadLength: DEFAULT_CONNECTION_ROUTE_LEAD_LENGTH,
    },
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

export function createTopologyConnectionCommand(
  input: CreateTopologyConnectionCommandInput,
): DocumentCommand<CreateTopologyConnectionCommandOutput> {
  const intent: CreateTopologyConnectionIntent = {
    connectionId: allocateCommandIdentity("Topology connection ID"),
    routeNodeId: allocateCommandIdentity("Connection route node ID"),
    source: { ...input.source },
    target: { ...input.target },
    routeMode: input.routeMode ?? ConnectionRouteMode.ORTHOGONAL,
    waypoints:
      input.waypoints?.map((waypoint) => ({
        id: waypoint.id,
        position: { ...waypoint.position },
      })) ?? [],
  };

  return issueDocumentCommand({ type: "topology.connection.create" }, intent, (draft, value) => {
    const source = findPort(draft.nodes, value.source);
    const target = findPort(draft.nodes, value.target);
    if (!source || !target) {
      const endpoint = source ? "target" : "source";
      const missing = source ? value.target : value.source;
      return domainError("endpoint_not_found", `Topology ${endpoint} endpoint was not found`, {
        endpoint,
        nodeId: missing.nodeId,
        portId: missing.portId,
      });
    }

    for (const [endpointName, endpoint] of [
      ["source", value.source],
      ["target", value.target],
    ] as const) {
      const occupiedByConnectionId = findOccupyingConnectionId(
        draft.topologicalConnections,
        endpoint,
      );
      if (occupiedByConnectionId) {
        return domainError("port_occupied", `Topology ${endpointName} port is already occupied`, {
          endpoint: endpointName,
          nodeId: endpoint.nodeId,
          portId: endpoint.portId,
          occupiedByConnectionId,
        });
      }
    }
    if (
      value.source.nodeId === value.target.nodeId &&
      value.source.portId === value.target.portId
    ) {
      return domainError("port_occupied", "Topology target port is already used as the source", {
        endpoint: "target",
        nodeId: value.target.nodeId,
        portId: value.target.portId,
      });
    }

    if (source.port.role !== "outlet" && source.port.role !== "bidirectional") {
      return domainError("invalid_port_direction", "Topology source port cannot be a source", {
        endpoint: "source",
        nodeId: source.node.id,
        portId: source.port.id,
        role: source.port.role,
      });
    }
    if (target.port.role !== "inlet" && target.port.role !== "bidirectional") {
      return domainError("invalid_port_direction", "Topology target port cannot be a target", {
        endpoint: "target",
        nodeId: target.node.id,
        portId: target.port.id,
        role: target.port.role,
      });
    }
    if (
      source.port.category !== target.port.category ||
      source.port.category !== FIRST_ENABLED_CONNECTION_CATEGORY
    ) {
      return domainError(
        "incompatible_connection_category",
        "Topology endpoint connection categories are incompatible",
        {
          sourceCategory: source.port.category,
          targetCategory: target.port.category,
        },
      );
    }
    if (source.port.medium && target.port.medium && source.port.medium !== target.port.medium) {
      return domainError("incompatible_medium", "Topology endpoint media are incompatible", {
        sourceMedium: source.port.medium,
        targetMedium: target.port.medium,
      });
    }

    let sourcePose;
    let targetPose;
    try {
      sourcePose = projectConnectionPortPose(source.port, source.node.visual);
      targetPose = projectConnectionPortPose(target.port, target.node.visual);
    } catch {
      const endpoint = (() => {
        try {
          projectConnectionPortPose(source.port, source.node.visual);
          return "target";
        } catch {
          return "source";
        }
      })();
      const invalid = endpoint === "source" ? source : target;
      return domainError("invalid_route_input", "Connection port transform is not routable", {
        endpoint,
        nodeId: invalid.node.id,
        portId: invalid.port.id,
        blockingObstacleIds: [],
        conflictingWaypointIds: [],
      });
    }

    const route = connectionRouter.route({
      source: { ...sourcePose, ownerObstacleId: source.node.id },
      target: { ...targetPose, ownerObstacleId: target.node.id },
      mode: value.routeMode,
      waypoints: value.waypoints,
      hardObstacles: collectHardObstacles(draft.nodes),
      softRoutes: collectSoftRoutes(draft.nodes),
      options: {
        clearance: DEFAULT_CONNECTION_ROUTE_CLEARANCE,
        leadLength: DEFAULT_CONNECTION_ROUTE_LEAD_LENGTH,
      },
    });
    if (!route.ok) {
      return domainError(route.error.code, route.error.message, {
        blockingObstacleIds: route.error.details.blockingObstacleIds,
        conflictingWaypointIds: route.error.details.conflictingWaypointIds,
      });
    }

    const routeNode = buildRouteNode({
      routeNodeId: value.routeNodeId,
      connectionId: value.connectionId,
      routeMode: value.routeMode,
      waypoints: value.waypoints,
      points: route.points,
      zIndex: draft.nodes.reduce((maximum, node) => Math.max(maximum, node.visual.zIndex), -1) + 1,
    });
    if (!routeNode) {
      return domainError("invalid_route_input", "Connection route did not contain a usable path", {
        blockingObstacleIds: [],
        conflictingWaypointIds: [],
      });
    }

    draft.topologicalConnections.push({
      id: value.connectionId,
      source: { ...value.source },
      target: { ...value.target },
      routeNodeId: value.routeNodeId,
    });
    draft.nodes.push(routeNode);
    const selectionHint = { kind: "replace" as const, nodeIds: [value.routeNodeId] };
    return {
      output: {
        connectionId: value.connectionId,
        routeNodeId: value.routeNodeId,
        affectedNodeIds: [value.source.nodeId, value.target.nodeId, value.routeNodeId],
        affectedConnectionIds: [value.connectionId],
        affectedRouteNodeIds: [value.routeNodeId],
      },
      selectionHint,
      redoSelectionHint: selectionHint,
    };
  });
}
