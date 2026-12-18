import type { DeepReadonly } from "../commands/types";
import type { NodeInstance } from "../types/schema";
import type { DataConnectionId, EditorDataSources, NodeDeviceBinding } from "./types";

export interface DataBindingReference {
  nodeId: string;
  nodeName: string;
  nodeType: string;
  connectionId: DataConnectionId;
  deviceId: string;
}

export interface DataPipeBindingReference {
  nodeId: string;
  nodeName: string;
  connectionId: DataConnectionId;
  slot: "flow" | "speed";
  deviceId: string;
  propertyId: string;
}

export interface DataConnectionReferenceModel {
  connectionId: DataConnectionId;
  bindings: readonly DataBindingReference[];
  pipeBindings: readonly DataPipeBindingReference[];
  readonly nodeNames: readonly string[];
}

type BindingSnapshot = { readonly dataSources: DeepReadonly<EditorDataSources> };
type ReferenceSnapshot = {
  readonly dataSources: DeepReadonly<EditorDataSources>;
  readonly nodes: readonly DeepReadonly<NodeInstance>[];
};

/** Look up the durable device binding for one 2D node, if any. */
export function getNodeDeviceBinding(
  snapshot: BindingSnapshot,
  nodeId: string,
): NodeDeviceBinding | null {
  if (!Object.prototype.hasOwnProperty.call(snapshot.dataSources.bindings, nodeId)) {
    return null;
  }
  const binding = snapshot.dataSources.bindings[nodeId];
  return binding
    ? {
        nodeId: binding.nodeId,
        connectionId: binding.connectionId,
        deviceId: binding.deviceId,
      }
    : null;
}

/** List every durable node device binding in deterministic node-ID order. */
export function listNodeDeviceBindings(snapshot: BindingSnapshot): NodeDeviceBinding[] {
  return Object.values(snapshot.dataSources.bindings)
    .map((binding) => ({
      nodeId: binding.nodeId,
      connectionId: binding.connectionId,
      deviceId: binding.deviceId,
    }))
    .sort((left, right) => left.nodeId.localeCompare(right.nodeId));
}

/** Reverse-lookup all node IDs currently bound to one data source device. */
export function findBoundNodeIdsByDevice(
  snapshot: BindingSnapshot,
  connectionId: DataConnectionId,
  deviceId: string,
): string[] {
  return Object.values(snapshot.dataSources.bindings)
    .filter((binding) => binding.connectionId === connectionId && binding.deviceId === deviceId)
    .map((binding) => binding.nodeId)
    .sort((left, right) => left.localeCompare(right));
}

/** Reverse references for one connection: its bound 2D nodes and pipe flow/speed bindings. */
export function buildDataConnectionReferenceModel(
  snapshot: ReferenceSnapshot,
  connectionId: DataConnectionId,
): DataConnectionReferenceModel {
  const nodesById = new Map(snapshot.nodes.map((node) => [node.id, node]));
  const bindings = Object.values(snapshot.dataSources.bindings)
    .filter((binding) => binding.connectionId === connectionId)
    .sort((left, right) => left.nodeId.localeCompare(right.nodeId))
    .map((binding): DataBindingReference => {
      const node = nodesById.get(binding.nodeId);
      return {
        nodeId: binding.nodeId,
        nodeName: node?.name ?? binding.nodeId,
        nodeType: node?.type ?? "unknown",
        connectionId: binding.connectionId,
        deviceId: binding.deviceId,
      };
    });

  const pipeBindings: DataPipeBindingReference[] = [];
  const sortedNodes = [...snapshot.nodes].sort((left, right) => left.id.localeCompare(right.id));
  for (const node of sortedNodes) {
    const geometry = node.geometryData;
    if (!geometry || geometry.kind !== "pipe_path") continue;
    if (geometry.flowBinding?.connectionId === connectionId) {
      pipeBindings.push({
        nodeId: node.id,
        nodeName: node.name || node.id,
        connectionId,
        slot: "flow",
        deviceId: geometry.flowBinding.deviceId,
        propertyId: geometry.flowBinding.propertyId,
      });
    }
    if (geometry.flowSpeedBinding?.connectionId === connectionId) {
      pipeBindings.push({
        nodeId: node.id,
        nodeName: node.name || node.id,
        connectionId,
        slot: "speed",
        deviceId: geometry.flowSpeedBinding.deviceId,
        propertyId: geometry.flowSpeedBinding.propertyId,
      });
    }
  }

  const names = new Map(
    [...bindings, ...pipeBindings].map((binding) => [binding.nodeId, binding.nodeName]),
  );
  return {
    nodeNames: [...names.values()],
    connectionId,
    bindings,
    pipeBindings,
  };
}
