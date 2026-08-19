import type {
  ConnectionPort,
  NodeInstance,
  TopologicalConnection,
  TopologicalConnectionEndpoint,
} from "../types/schema";

export const FIRST_ENABLED_CONNECTION_CATEGORY = "process-piping";

export type TopologyConnectionPortAvailability =
  | "available"
  | "occupied"
  | "invalid-direction"
  | "incompatible-category"
  | "incompatible-medium";

export function isTopologyPortOccupied(
  connections: readonly TopologicalConnection[],
  endpoint: TopologicalConnectionEndpoint,
): boolean {
  return connections.some((connection) =>
    [connection.source, connection.target].some(
      (candidate) => candidate.nodeId === endpoint.nodeId && candidate.portId === endpoint.portId,
    ),
  );
}

export function canStartTopologyConnection(port: ConnectionPort): boolean {
  return port.role === "outlet" || port.role === "bidirectional";
}

export function canEndTopologyConnection(port: ConnectionPort): boolean {
  return port.role === "inlet" || port.role === "bidirectional";
}

export function haveCompatibleConnectionCategories(
  source: ConnectionPort,
  target: ConnectionPort,
): boolean {
  return (
    source.category === target.category && source.category === FIRST_ENABLED_CONNECTION_CATEGORY
  );
}

export function haveCompatibleConnectionMedia(
  source: ConnectionPort,
  target: ConnectionPort,
): boolean {
  return !source.medium || !target.medium || source.medium === target.medium;
}

export function classifyTopologyConnectionPort(params: {
  candidate: { node: NodeInstance; port: ConnectionPort };
  connections: readonly TopologicalConnection[];
  source?: { node: NodeInstance; port: ConnectionPort };
}): TopologyConnectionPortAvailability {
  const candidateEndpoint = { nodeId: params.candidate.node.id, portId: params.candidate.port.id };
  if (isTopologyPortOccupied(params.connections, candidateEndpoint)) return "occupied";

  if (!params.source) {
    if (!canStartTopologyConnection(params.candidate.port)) return "invalid-direction";
    return params.candidate.port.category === FIRST_ENABLED_CONNECTION_CATEGORY
      ? "available"
      : "incompatible-category";
  }

  if (
    params.source.node.id === params.candidate.node.id &&
    params.source.port.id === params.candidate.port.id
  ) {
    return "occupied";
  }
  if (
    !canStartTopologyConnection(params.source.port) ||
    !canEndTopologyConnection(params.candidate.port)
  ) {
    return "invalid-direction";
  }
  if (!haveCompatibleConnectionCategories(params.source.port, params.candidate.port)) {
    return "incompatible-category";
  }
  if (!haveCompatibleConnectionMedia(params.source.port, params.candidate.port)) {
    return "incompatible-medium";
  }
  return "available";
}
