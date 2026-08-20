import type { ConnectionPort, NodeInstance, TopologicalConnectionEndpoint } from "../types/schema";

export const FIRST_ENABLED_CONNECTION_CATEGORY = "process-piping";

export type TopologyConnectionPortAvailability =
  | "available"
  | "occupied"
  | "invalid-direction"
  | "incompatible-category"
  | "incompatible-medium";

export type TopologyConnectionPortDescriptor = Readonly<
  Pick<ConnectionPort, "id" | "role" | "category" | "medium">
>;

export type TopologyConnectionPortCandidate = {
  readonly node: Readonly<Pick<NodeInstance, "id">>;
  readonly port: TopologyConnectionPortDescriptor;
};

type TopologyConnectionOccupancy = {
  readonly source: Readonly<TopologicalConnectionEndpoint>;
  readonly target: Readonly<TopologicalConnectionEndpoint>;
};

export function isTopologyPortOccupied(
  connections: readonly TopologyConnectionOccupancy[],
  endpoint: Readonly<TopologicalConnectionEndpoint>,
): boolean {
  return connections.some((connection) =>
    [connection.source, connection.target].some(
      (candidate) => candidate.nodeId === endpoint.nodeId && candidate.portId === endpoint.portId,
    ),
  );
}

export function canStartTopologyConnection(port: TopologyConnectionPortDescriptor): boolean {
  return port.role === "outlet" || port.role === "bidirectional";
}

export function canEndTopologyConnection(port: TopologyConnectionPortDescriptor): boolean {
  return port.role === "inlet" || port.role === "bidirectional";
}

export function haveCompatibleConnectionCategories(
  source: TopologyConnectionPortDescriptor,
  target: TopologyConnectionPortDescriptor,
): boolean {
  return (
    source.category === target.category && source.category === FIRST_ENABLED_CONNECTION_CATEGORY
  );
}

export function haveCompatibleConnectionMedia(
  source: TopologyConnectionPortDescriptor,
  target: TopologyConnectionPortDescriptor,
): boolean {
  return !source.medium || !target.medium || source.medium === target.medium;
}

export function classifyTopologyConnectionPort(params: {
  candidate: TopologyConnectionPortCandidate;
  connections: readonly TopologyConnectionOccupancy[];
  source?: TopologyConnectionPortCandidate;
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
