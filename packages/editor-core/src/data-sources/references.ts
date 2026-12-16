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

export interface DataDisplayReference {
  nodeId: string;
  name: string;
  deviceId: string;
  fieldKey: string | null;
}

export interface DataConnectionReferenceModel {
  connectionId: DataConnectionId;
  bindings: readonly DataBindingReference[];
  dataDisplays: readonly DataDisplayReference[];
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

/** Reverse references for one connection: its bound 2D nodes. */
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

  return {
    connectionId,
    bindings,
    dataDisplays: [],
  };
}
