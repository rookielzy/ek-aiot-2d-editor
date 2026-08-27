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
  ConnectionRouteGeometryData,
  ConnectionPort,
  EditorDocument,
  MaterialItem,
  NodeInstance,
  PipePoint,
  TopologicalConnection,
  TopologicalConnectionEndpoint,
} from "../types/schema";
import { issueDocumentCommand } from "./commandIssuer";
import {
  allocateCommandIdentity,
  commandInputTypeError,
  type JsonIntentProjection,
} from "./contentCommandSupport";
import {
  buildNodeFromProjectedMaterial,
  projectNodeDropWorld,
  projectNodeMaterial,
} from "./nodeCommands";
import { normalizePipeWorldPoints } from "./pipeCommands";
import type { DocumentCommand } from "./types";
import {
  canEndTopologyConnection,
  canStartTopologyConnection,
  haveCompatibleConnectionCategories,
  haveCompatibleConnectionMedia,
} from "./topologyCompatibility";

type TopologyProjectionDocument = Pick<EditorDocument, "nodes" | "topologicalConnections">;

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

export type TopologyBranchEndpointInput =
  | {
      readonly kind: "fitting";
      readonly portId: string;
    }
  | {
      readonly kind: "external";
      readonly nodeId: string;
      readonly portId: string;
    };

export interface CreateTopologyBranchConnectionInput {
  readonly source: TopologyBranchEndpointInput;
  readonly target: TopologyBranchEndpointInput;
  readonly routeMode?: "orthogonal" | "free";
  readonly waypoints?: readonly ConnectionRouteWaypoint[];
}

export interface CreateTopologyBranchCommandInput {
  readonly fittingMaterial: MaterialItem;
  readonly dropWorld: Readonly<PipePoint>;
  readonly connections: readonly CreateTopologyBranchConnectionInput[];
}

export type CreateTopologyBranchCommandOutput = {
  readonly fittingNodeId: string;
  readonly connectionIds: string[];
  readonly routeNodeIds: string[];
  readonly affectedNodeIds: string[];
  readonly affectedConnectionIds: string[];
  readonly affectedRouteNodeIds: string[];
};

export interface PromoteVisualConnectionCommandInput extends CreateTopologyConnectionCommandInput {
  readonly visualPipeNodeId: string;
}

export type PromoteVisualConnectionCommandOutput = CreateTopologyConnectionCommandOutput & {
  readonly visualPipeNodeId: string;
  readonly removedNodeIds: string[];
};

export interface ReconnectTopologyConnectionCommandInput {
  readonly connectionId: string;
  readonly endpoint: "source" | "target";
  readonly replacement: TopologicalConnectionEndpoint;
  readonly routeMode?: ConnectionRouteMode;
  readonly waypoints?: readonly ConnectionRouteWaypoint[];
}

export interface RerouteConnectionCommandInput {
  readonly connectionId: string;
  readonly routeMode?: "orthogonal" | "free";
  readonly waypoints?: readonly ConnectionRouteWaypoint[];
}

export type UpdateTopologyConnectionCommandOutput = {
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

type PromoteVisualConnectionIntent = CreateTopologyConnectionIntent & {
  readonly visualPipeNodeId: string;
};

type TopologyBranchEndpointIntent =
  | {
      readonly kind: "fitting";
      readonly portId: string;
    }
  | {
      readonly kind: "external";
      readonly nodeId: string;
      readonly portId: string;
    };

type CreateTopologyBranchConnectionIntent = {
  readonly connectionId: string;
  readonly routeNodeId: string;
  readonly source: TopologyBranchEndpointIntent;
  readonly target: TopologyBranchEndpointIntent;
  readonly routeMode: "orthogonal" | "free";
  readonly waypoints: TopologyWaypointIntent[];
};

type CreateTopologyBranchIntent = {
  readonly fittingNodeId: string;
  readonly fittingMaterial: JsonIntentProjection<ReturnType<typeof projectNodeMaterial>>;
  readonly dropWorld: ReturnType<typeof projectNodeDropWorld>;
  readonly connections: CreateTopologyBranchConnectionIntent[];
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

function collectSoftRoutes(
  nodes: readonly NodeInstance[],
  excludedConnectionId?: string,
): ConnectionRouteSoftRoute[] {
  return nodes.flatMap((node) => {
    const geometry = node.geometryData;
    if (
      node.type !== "connection_route" ||
      geometry?.kind !== "connection_route" ||
      geometry.connectionId === excludedConnectionId
    ) {
      return [];
    }
    return [
      {
        connectionId: geometry.connectionId,
        points: geometry.points.map((point) => projectNodePoint(node, point)),
      },
    ];
  });
}

function routeConnection(params: {
  readonly document: TopologyProjectionDocument;
  readonly source: { readonly node: NodeInstance; readonly port: ConnectionPort };
  readonly target: { readonly node: NodeInstance; readonly port: ConnectionPort };
  readonly connectionId?: string;
  readonly routeMode: "orthogonal" | "free";
  readonly waypoints: readonly ConnectionRouteWaypoint[];
  readonly clearance: number;
  readonly leadLength: number;
}) {
  let sourcePose;
  let targetPose;
  try {
    sourcePose = projectConnectionPortPose(params.source.port, params.source.node.visual);
    targetPose = projectConnectionPortPose(params.target.port, params.target.node.visual);
  } catch {
    const endpoint = (() => {
      try {
        projectConnectionPortPose(params.source.port, params.source.node.visual);
        return "target";
      } catch {
        return "source";
      }
    })();
    const invalid = endpoint === "source" ? params.source : params.target;
    return domainError("invalid_route_input", "Connection port transform is not routable", {
      endpoint,
      nodeId: invalid.node.id,
      portId: invalid.port.id,
      blockingObstacleIds: [],
      conflictingWaypointIds: [],
    });
  }

  const route = connectionRouter.route({
    source: { ...sourcePose, ownerObstacleId: params.source.node.id },
    target: { ...targetPose, ownerObstacleId: params.target.node.id },
    mode: params.routeMode,
    waypoints: params.waypoints,
    hardObstacles: collectHardObstacles(params.document.nodes),
    softRoutes: collectSoftRoutes(params.document.nodes, params.connectionId),
    options: { clearance: params.clearance, leadLength: params.leadLength },
  });
  if (!route.ok) {
    return domainError(route.error.code, route.error.message, {
      blockingObstacleIds: route.error.details.blockingObstacleIds,
      conflictingWaypointIds: route.error.details.conflictingWaypointIds,
    });
  }
  return { route };
}

function validateTopologyEndpoints(params: {
  readonly document: TopologyProjectionDocument;
  readonly sourceEndpoint: TopologicalConnectionEndpoint;
  readonly targetEndpoint: TopologicalConnectionEndpoint;
  readonly ignoredConnectionId?: string;
}) {
  const source = findPort(params.document.nodes, params.sourceEndpoint);
  const target = findPort(params.document.nodes, params.targetEndpoint);
  if (!source || !target) {
    const endpoint = source ? "target" : "source";
    const missing = source ? params.targetEndpoint : params.sourceEndpoint;
    return domainError("endpoint_not_found", `Topology ${endpoint} endpoint was not found`, {
      endpoint,
      nodeId: missing.nodeId,
      portId: missing.portId,
    });
  }

  for (const [endpointName, endpoint] of [
    ["source", params.sourceEndpoint],
    ["target", params.targetEndpoint],
  ] as const) {
    const occupiedByConnectionId = findOccupyingConnectionId(
      params.document.topologicalConnections.filter(
        (connection) => connection.id !== params.ignoredConnectionId,
      ),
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
    params.sourceEndpoint.nodeId === params.targetEndpoint.nodeId &&
    params.sourceEndpoint.portId === params.targetEndpoint.portId
  ) {
    return domainError("port_occupied", "Topology target port is already used as the source", {
      endpoint: "target",
      nodeId: params.targetEndpoint.nodeId,
      portId: params.targetEndpoint.portId,
    });
  }
  if (!canStartTopologyConnection(source.port)) {
    return domainError("invalid_port_direction", "Topology source port cannot be a source", {
      endpoint: "source",
      nodeId: source.node.id,
      portId: source.port.id,
      role: source.port.role,
    });
  }
  if (!canEndTopologyConnection(target.port)) {
    return domainError("invalid_port_direction", "Topology target port cannot be a target", {
      endpoint: "target",
      nodeId: target.node.id,
      portId: target.port.id,
      role: target.port.role,
    });
  }
  if (!haveCompatibleConnectionCategories(source.port, target.port)) {
    return domainError(
      "incompatible_connection_category",
      "Topology endpoint connection categories are incompatible",
      {
        sourceCategory: source.port.category,
        targetCategory: target.port.category,
      },
    );
  }
  if (!haveCompatibleConnectionMedia(source.port, target.port)) {
    return domainError("incompatible_medium", "Topology endpoint media are incompatible", {
      sourceMedium: source.port.medium ?? "any",
      targetMedium: target.port.medium ?? "any",
    });
  }
  return { source, target };
}

function findConnectionRoute(
  document: TopologyProjectionDocument,
  connectionId: string,
):
  | {
      connection: TopologicalConnection;
      routeNode: NodeInstance;
      geometry: ConnectionRouteGeometryData;
    }
  | ReturnType<typeof domainError> {
  const connection = document.topologicalConnections.find(
    (candidate) => candidate.id === connectionId,
  );
  if (!connection) {
    return domainError("connection_not_found", "Topology connection was not found", {
      connectionId,
    });
  }
  const routeNode = document.nodes.find((node) => node.id === connection.routeNodeId);
  if (
    !routeNode ||
    routeNode.type !== "connection_route" ||
    routeNode.geometryData?.kind !== "connection_route" ||
    routeNode.geometryData.connectionId !== connection.id
  ) {
    return domainError(
      "route_not_found_for_connection",
      "Connection route was not found for topology connection",
      { connectionId, routeNodeId: connection.routeNodeId },
    );
  }
  return { connection, routeNode, geometry: routeNode.geometryData };
}

function updateRouteNode(params: {
  readonly routeNode: NodeInstance;
  readonly geometry: ConnectionRouteGeometryData;
  readonly routeMode: "orthogonal" | "free";
  readonly waypoints: readonly ConnectionRouteWaypoint[];
  readonly points: readonly PipePoint[];
}): NodeInstance | undefined {
  const projected = normalizePipeWorldPoints(params.points);
  if (!projected) return undefined;
  return {
    ...params.routeNode,
    visual: { ...params.routeNode.visual, ...projected.visual },
    geometryData: {
      ...params.geometry,
      mode: params.routeMode,
      waypoints: params.waypoints.map((waypoint) => ({
        id: waypoint.id,
        position: { ...waypoint.position },
      })),
      points: projected.localPoints.map((point) => ({ ...point })),
    },
  };
}

function replaceNode(document: EditorDocument, node: NodeInstance): void {
  const index = document.nodes.findIndex((candidate) => candidate.id === node.id);
  if (index >= 0) document.nodes[index] = node;
}

function resolveExistingConnectionRoute(params: {
  readonly document: TopologyProjectionDocument;
  readonly connection: TopologicalConnection;
  readonly routeNode: NodeInstance;
  readonly geometry: ConnectionRouteGeometryData;
  readonly routeMode: "orthogonal" | "free";
  readonly waypoints: readonly ConnectionRouteWaypoint[];
}) {
  const endpoints = validateTopologyEndpoints({
    document: params.document,
    sourceEndpoint: params.connection.source,
    targetEndpoint: params.connection.target,
    ignoredConnectionId: params.connection.id,
  });
  if ("domainError" in endpoints) return endpoints;

  const routed = routeConnection({
    document: params.document,
    source: endpoints.source,
    target: endpoints.target,
    connectionId: params.connection.id,
    routeMode: params.routeMode,
    waypoints: params.waypoints,
    clearance: params.geometry.clearance,
    leadLength: params.geometry.leadLength,
  });
  if ("domainError" in routed) return routed;
  const nextRouteNode = updateRouteNode({
    routeNode: params.routeNode,
    geometry: params.geometry,
    routeMode: params.routeMode,
    waypoints: params.waypoints,
    points: routed.route.points,
  });
  if (!nextRouteNode) {
    return domainError("invalid_route_input", "Connection route did not contain a usable path", {
      blockingObstacleIds: [],
      conflictingWaypointIds: [],
    });
  }
  return { nextRouteNode };
}

export type ConnectionPortGeometryRoutePreviewResult =
  | { status: "unoccupied" }
  | {
      status: "valid";
      connectionId: string;
      routeNodeId: string;
      points: PipePoint[];
    }
  | {
      status: "invalid";
      connectionId: string;
      routeNodeId: string;
      points: PipePoint[];
      domainError: ReturnType<typeof domainError>["domainError"];
    };

function connectionRouteWorldPoints(routeNode: NodeInstance): PipePoint[] {
  if (routeNode.geometryData?.kind !== "connection_route") return [];
  return routeNode.geometryData.points.map((point) => projectNodePoint(routeNode, point));
}

export function previewConnectionRouteForPortGeometry(params: {
  readonly nodes: readonly NodeInstance[];
  readonly topologicalConnections: readonly TopologicalConnection[];
  readonly endpoint: TopologicalConnectionEndpoint;
  readonly patch: { readonly position?: PipePoint; readonly outward?: PipePoint };
}): ConnectionPortGeometryRoutePreviewResult {
  const connection = params.topologicalConnections.find(
    (candidate) =>
      (candidate.source.nodeId === params.endpoint.nodeId &&
        candidate.source.portId === params.endpoint.portId) ||
      (candidate.target.nodeId === params.endpoint.nodeId &&
        candidate.target.portId === params.endpoint.portId),
  );
  if (!connection) return { status: "unoccupied" };

  const canonicalDocument: TopologyProjectionDocument = {
    nodes: [...params.nodes],
    topologicalConnections: [...params.topologicalConnections],
  };
  const located = findConnectionRoute(canonicalDocument, connection.id);
  if ("domainError" in located) {
    return {
      status: "invalid",
      connectionId: connection.id,
      routeNodeId: connection.routeNodeId,
      points: [],
      domainError: located.domainError,
    };
  }

  const nodeIndex = canonicalDocument.nodes.findIndex(
    (candidate) => candidate.id === params.endpoint.nodeId,
  );
  const node = canonicalDocument.nodes[nodeIndex];
  const portIndex = node?.connectionPorts?.findIndex(
    (candidate) => candidate.id === params.endpoint.portId,
  );
  const port = portIndex === undefined ? undefined : node?.connectionPorts?.[portIndex];
  if (!node || portIndex === undefined || portIndex < 0 || !port) {
    return {
      status: "invalid",
      connectionId: connection.id,
      routeNodeId: connection.routeNodeId,
      points: connectionRouteWorldPoints(located.routeNode),
      domainError: domainError("invalid_route_input", "Connection port was not found", {
        nodeId: params.endpoint.nodeId,
        portId: params.endpoint.portId,
      }).domainError,
    };
  }

  const nextPorts = [...(node.connectionPorts ?? [])];
  nextPorts.splice(portIndex, 1, {
    ...port,
    ...(params.patch.position ? { position: { ...params.patch.position } } : {}),
    ...(params.patch.outward ? { outward: { ...params.patch.outward } } : {}),
  });
  const nextNodes = [...canonicalDocument.nodes];
  nextNodes.splice(nodeIndex, 1, { ...node, connectionPorts: nextPorts });
  const projectedDocument: TopologyProjectionDocument = {
    nodes: nextNodes,
    topologicalConnections: canonicalDocument.topologicalConnections,
  };
  const rerouted = resolveExistingConnectionRoute({
    document: projectedDocument,
    connection: located.connection,
    routeNode: located.routeNode,
    geometry: located.geometry,
    routeMode: located.geometry.mode,
    waypoints: located.geometry.waypoints,
  });
  if ("domainError" in rerouted) {
    return {
      status: "invalid",
      connectionId: connection.id,
      routeNodeId: connection.routeNodeId,
      points: connectionRouteWorldPoints(located.routeNode),
      domainError: rerouted.domainError,
    };
  }
  return {
    status: "valid",
    connectionId: connection.id,
    routeNodeId: connection.routeNodeId,
    points: connectionRouteWorldPoints(rerouted.nextRouteNode),
  };
}

export function rerouteConnectionsForTransformedNodes(
  document: EditorDocument,
  transformedNodeIds: readonly string[],
): ReturnType<typeof domainError> | undefined {
  const transformedNodeIdSet = new Set(transformedNodeIds);
  const affectedConnections = document.topologicalConnections.filter(
    (connection) =>
      transformedNodeIdSet.has(connection.source.nodeId) ||
      transformedNodeIdSet.has(connection.target.nodeId),
  );

  for (const connection of affectedConnections) {
    const located = findConnectionRoute(document, connection.id);
    if ("domainError" in located) return located;
    const { routeNode, geometry } = located;
    const rerouted = resolveExistingConnectionRoute({
      document,
      connection,
      routeNode,
      geometry,
      routeMode: geometry.mode,
      waypoints: geometry.waypoints,
    });
    if ("domainError" in rerouted) return rerouted;
    replaceNode(document, rerouted.nextRouteNode);
  }
  return undefined;
}

export function rerouteConnectionForEndpoint(
  document: EditorDocument,
  endpoint: TopologicalConnectionEndpoint,
):
  | { affectedConnectionIds: string[]; affectedRouteNodeIds: string[] }
  | ReturnType<typeof domainError> {
  const connection = document.topologicalConnections.find(
    (candidate) =>
      (candidate.source.nodeId === endpoint.nodeId &&
        candidate.source.portId === endpoint.portId) ||
      (candidate.target.nodeId === endpoint.nodeId && candidate.target.portId === endpoint.portId),
  );
  if (!connection) return { affectedConnectionIds: [], affectedRouteNodeIds: [] };

  const located = findConnectionRoute(document, connection.id);
  if ("domainError" in located) return located;
  const { routeNode, geometry } = located;
  const rerouted = resolveExistingConnectionRoute({
    document,
    connection,
    routeNode,
    geometry,
    routeMode: geometry.mode,
    waypoints: geometry.waypoints,
  });
  if ("domainError" in rerouted) return rerouted;
  replaceNode(document, rerouted.nextRouteNode);
  return {
    affectedConnectionIds: [connection.id],
    affectedRouteNodeIds: [connection.routeNodeId],
  };
}

function uniqueIds(ids: readonly string[]): string[] {
  return [...new Set(ids)];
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

function resolveTopologyBranchEndpoint(
  endpoint: TopologyBranchEndpointIntent,
  fittingNodeId: string,
): TopologicalConnectionEndpoint {
  return endpoint.kind === "fitting"
    ? { nodeId: fittingNodeId, portId: endpoint.portId }
    : { nodeId: endpoint.nodeId, portId: endpoint.portId };
}

export function createTopologyBranchCommand(
  input: CreateTopologyBranchCommandInput,
): DocumentCommand<CreateTopologyBranchCommandOutput> {
  if (input.connections.length === 0) {
    throw commandInputTypeError("topology branch connections", "expected at least one connection");
  }
  const intent: CreateTopologyBranchIntent = {
    fittingNodeId: allocateCommandIdentity("Topology fitting node ID"),
    fittingMaterial: projectNodeMaterial(input.fittingMaterial),
    dropWorld: projectNodeDropWorld(input.dropWorld),
    connections: input.connections.map((connection) => ({
      connectionId: allocateCommandIdentity("Topology branch connection ID"),
      routeNodeId: allocateCommandIdentity("Topology branch route node ID"),
      source: { ...connection.source },
      target: { ...connection.target },
      routeMode: connection.routeMode ?? ConnectionRouteMode.ORTHOGONAL,
      waypoints:
        connection.waypoints?.map((waypoint) => ({
          id: waypoint.id,
          position: { ...waypoint.position },
        })) ?? [],
    })),
  };

  return issueDocumentCommand({ type: "topology.branch.create" }, intent, (draft, value) => {
    if (value.dropWorld.x === null || value.dropWorld.y === null) {
      return domainError("invalid_route_input", "Topology fitting placement is not finite", {
        fittingMaterialType: value.fittingMaterial.type,
        blockingObstacleIds: [],
        conflictingWaypointIds: [],
      });
    }

    const fittingNode = buildNodeFromProjectedMaterial({
      nodeId: value.fittingNodeId,
      material: value.fittingMaterial,
      dropWorld: { x: value.dropWorld.x, y: value.dropWorld.y },
      zIndex: draft.nodes.reduce((maximum, node) => Math.max(maximum, node.visual.zIndex), -1) + 1,
      textMultiFallback: "Multiline Text",
    });
    const plannedDocument: EditorDocument = {
      ...draft,
      nodes: [...draft.nodes, fittingNode],
      topologicalConnections: [...draft.topologicalConnections],
    };
    const routeNodeIds: string[] = [];
    const connectionIds: string[] = [];
    const externalNodeIds: string[] = [];

    for (const [connectionIndex, connection] of value.connections.entries()) {
      if (connection.source.kind === connection.target.kind) {
        return domainError(
          "invalid_topology_document",
          "A topology branch connection must join the fitting to an external endpoint",
          { connectionIndex: String(connectionIndex) },
        );
      }
      const sourceEndpoint = resolveTopologyBranchEndpoint(connection.source, value.fittingNodeId);
      const targetEndpoint = resolveTopologyBranchEndpoint(connection.target, value.fittingNodeId);
      const endpoints = validateTopologyEndpoints({
        document: plannedDocument,
        sourceEndpoint,
        targetEndpoint,
      });
      if ("domainError" in endpoints) return endpoints;

      const routed = routeConnection({
        document: plannedDocument,
        source: endpoints.source,
        target: endpoints.target,
        routeMode: connection.routeMode,
        waypoints: connection.waypoints,
        clearance: DEFAULT_CONNECTION_ROUTE_CLEARANCE,
        leadLength: DEFAULT_CONNECTION_ROUTE_LEAD_LENGTH,
      });
      if ("domainError" in routed) return routed;

      const routeNode = buildRouteNode({
        routeNodeId: connection.routeNodeId,
        connectionId: connection.connectionId,
        routeMode: connection.routeMode,
        waypoints: connection.waypoints,
        points: routed.route.points,
        zIndex:
          plannedDocument.nodes.reduce(
            (maximum, node) => Math.max(maximum, node.visual.zIndex),
            -1,
          ) + 1,
      });
      if (!routeNode) {
        return domainError(
          "invalid_route_input",
          "Connection route did not contain a usable path",
          { blockingObstacleIds: [], conflictingWaypointIds: [] },
        );
      }

      plannedDocument.topologicalConnections.push({
        id: connection.connectionId,
        source: sourceEndpoint,
        target: targetEndpoint,
        routeNodeId: connection.routeNodeId,
      });
      plannedDocument.nodes.push(routeNode);
      connectionIds.push(connection.connectionId);
      routeNodeIds.push(connection.routeNodeId);
      if (connection.source.kind === "external") externalNodeIds.push(connection.source.nodeId);
      if (connection.target.kind === "external") externalNodeIds.push(connection.target.nodeId);
    }

    draft.nodes = plannedDocument.nodes;
    draft.topologicalConnections = plannedDocument.topologicalConnections;
    const selectionHint = {
      kind: "replace" as const,
      nodeIds: [value.fittingNodeId, ...routeNodeIds],
    };
    return {
      output: {
        fittingNodeId: value.fittingNodeId,
        connectionIds,
        routeNodeIds,
        affectedNodeIds: uniqueIds([value.fittingNodeId, ...externalNodeIds, ...routeNodeIds]),
        affectedConnectionIds: connectionIds,
        affectedRouteNodeIds: routeNodeIds,
      },
      selectionHint,
      redoSelectionHint: selectionHint,
    };
  });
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

    if (!canStartTopologyConnection(source.port)) {
      return domainError("invalid_port_direction", "Topology source port cannot be a source", {
        endpoint: "source",
        nodeId: source.node.id,
        portId: source.port.id,
        role: source.port.role,
      });
    }
    if (!canEndTopologyConnection(target.port)) {
      return domainError("invalid_port_direction", "Topology target port cannot be a target", {
        endpoint: "target",
        nodeId: target.node.id,
        portId: target.port.id,
        role: target.port.role,
      });
    }
    if (!haveCompatibleConnectionCategories(source.port, target.port)) {
      return domainError(
        "incompatible_connection_category",
        "Topology endpoint connection categories are incompatible",
        {
          sourceCategory: source.port.category,
          targetCategory: target.port.category,
        },
      );
    }
    if (!haveCompatibleConnectionMedia(source.port, target.port)) {
      return domainError("incompatible_medium", "Topology endpoint media are incompatible", {
        sourceMedium: source.port.medium ?? "any",
        targetMedium: target.port.medium ?? "any",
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

export function createPromoteVisualConnectionCommand(
  input: PromoteVisualConnectionCommandInput,
): DocumentCommand<PromoteVisualConnectionCommandOutput> {
  const intent: PromoteVisualConnectionIntent = {
    visualPipeNodeId: input.visualPipeNodeId,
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

  return issueDocumentCommand({ type: "topology.connection.promote" }, intent, (draft, value) => {
    const visualPipe = draft.nodes.find((node) => node.id === value.visualPipeNodeId);
    if (
      !visualPipe ||
      visualPipe.type !== "pipe_path" ||
      visualPipe.geometryData?.kind !== "pipe_path"
    ) {
      return domainError("visual_pipe_not_found", "Visual pipe was not found", {
        visualPipeNodeId: value.visualPipeNodeId,
      });
    }

    const endpoints = validateTopologyEndpoints({
      document: draft,
      sourceEndpoint: value.source,
      targetEndpoint: value.target,
    });
    if ("domainError" in endpoints) return endpoints;

    const routed = routeConnection({
      document: draft,
      source: endpoints.source,
      target: endpoints.target,
      routeMode: value.routeMode,
      waypoints: value.waypoints,
      clearance: DEFAULT_CONNECTION_ROUTE_CLEARANCE,
      leadLength: DEFAULT_CONNECTION_ROUTE_LEAD_LENGTH,
    });
    if ("domainError" in routed) return routed;

    const routeNode = buildRouteNode({
      routeNodeId: value.routeNodeId,
      connectionId: value.connectionId,
      routeMode: value.routeMode,
      waypoints: value.waypoints,
      points: routed.route.points,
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
    draft.nodes = draft.nodes.filter((node) => node.id !== value.visualPipeNodeId);
    draft.nodes.push(routeNode);
    const selectionHint = { kind: "replace" as const, nodeIds: [value.routeNodeId] };
    return {
      output: {
        visualPipeNodeId: value.visualPipeNodeId,
        connectionId: value.connectionId,
        routeNodeId: value.routeNodeId,
        affectedNodeIds: uniqueIds([
          value.visualPipeNodeId,
          value.source.nodeId,
          value.target.nodeId,
          value.routeNodeId,
        ]),
        affectedConnectionIds: [value.connectionId],
        affectedRouteNodeIds: [value.routeNodeId],
        removedNodeIds: [value.visualPipeNodeId],
      },
      selectionHint,
      redoSelectionHint: selectionHint,
    };
  });
}

export function createReconnectTopologyConnectionCommand(
  input: ReconnectTopologyConnectionCommandInput,
): DocumentCommand<UpdateTopologyConnectionCommandOutput> {
  const intent = {
    connectionId: input.connectionId,
    endpoint: input.endpoint,
    replacement: { ...input.replacement },
    routeMode: input.routeMode ?? null,
    waypoints:
      input.waypoints?.map((waypoint) => ({
        id: waypoint.id,
        position: { ...waypoint.position },
      })) ?? null,
  };

  return issueDocumentCommand({ type: "topology.connection.reconnect" }, intent, (draft, value) => {
    const located = findConnectionRoute(draft, value.connectionId);
    if ("domainError" in located) return located;
    const { connection, routeNode, geometry } = located;
    const sourceEndpoint =
      value.endpoint === "source" ? value.replacement : { ...connection.source };
    const targetEndpoint =
      value.endpoint === "target" ? value.replacement : { ...connection.target };
    const routeMode = value.routeMode ?? geometry.mode;
    const waypoints = value.waypoints ?? geometry.waypoints;
    const endpoints = validateTopologyEndpoints({
      document: draft,
      sourceEndpoint,
      targetEndpoint,
      ignoredConnectionId: connection.id,
    });
    if ("domainError" in endpoints) return endpoints;

    const routed = routeConnection({
      document: draft,
      source: endpoints.source,
      target: endpoints.target,
      connectionId: connection.id,
      routeMode,
      waypoints,
      clearance: geometry.clearance,
      leadLength: geometry.leadLength,
    });
    if ("domainError" in routed) return routed;
    const nextRouteNode = updateRouteNode({
      routeNode,
      geometry,
      routeMode,
      waypoints,
      points: routed.route.points,
    });
    if (!nextRouteNode) {
      return domainError("invalid_route_input", "Connection route did not contain a usable path", {
        blockingObstacleIds: [],
        conflictingWaypointIds: [],
      });
    }

    const previousEndpoint = connection[value.endpoint];
    connection[value.endpoint] = { ...value.replacement };
    replaceNode(draft, nextRouteNode);
    const selectionHint = { kind: "replace" as const, nodeIds: [connection.routeNodeId] };
    return {
      output: {
        connectionId: connection.id,
        routeNodeId: connection.routeNodeId,
        affectedNodeIds: uniqueIds([
          previousEndpoint.nodeId,
          value.replacement.nodeId,
          sourceEndpoint.nodeId,
          targetEndpoint.nodeId,
          connection.routeNodeId,
        ]),
        affectedConnectionIds: [connection.id],
        affectedRouteNodeIds: [connection.routeNodeId],
      },
      selectionHint,
      redoSelectionHint: selectionHint,
    };
  });
}

export function createRerouteConnectionCommand(
  input: RerouteConnectionCommandInput,
): DocumentCommand<UpdateTopologyConnectionCommandOutput> {
  const intent = {
    connectionId: input.connectionId,
    routeMode: input.routeMode ?? null,
    waypoints:
      input.waypoints?.map((waypoint) => ({
        id: waypoint.id,
        position: { ...waypoint.position },
      })) ?? null,
  };

  return issueDocumentCommand({ type: "topology.connection.reroute" }, intent, (draft, value) => {
    const located = findConnectionRoute(draft, value.connectionId);
    if ("domainError" in located) return located;
    const { connection, routeNode, geometry } = located;
    const routeMode = value.routeMode ?? geometry.mode;
    const waypoints = value.waypoints ?? geometry.waypoints;
    const rerouted = resolveExistingConnectionRoute({
      document: draft,
      connection,
      routeNode,
      geometry,
      routeMode,
      waypoints,
    });
    if ("domainError" in rerouted) return rerouted;
    replaceNode(draft, rerouted.nextRouteNode);
    const selectionHint = { kind: "replace" as const, nodeIds: [connection.routeNodeId] };
    return {
      output: {
        connectionId: connection.id,
        routeNodeId: connection.routeNodeId,
        affectedNodeIds: uniqueIds([
          connection.source.nodeId,
          connection.target.nodeId,
          connection.routeNodeId,
        ]),
        affectedConnectionIds: [connection.id],
        affectedRouteNodeIds: [connection.routeNodeId],
      },
      selectionHint,
      redoSelectionHint: selectionHint,
    };
  });
}
