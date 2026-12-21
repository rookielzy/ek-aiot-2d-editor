import { mechanicalProperties } from "../runtime/mechanical";
import type { DataDeviceReadResult } from "./service";
import { rotationInputs } from "../types/schema";
import type { DeepReadonly } from "../commands/types";
import type { NodeInstance } from "../types/schema";
import type { DataConnectionId, EditorDataSources, NodeDeviceBinding } from "./types";

export interface DataBindingReference {
  motionFields?: readonly string[];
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
      const motionFields = node ? motionBindingFields(node) : [];
      return {
        ...(motionFields.length ? { motionFields } : {}),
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
    for (const { device, propertyId, slot } of rotationInputs(node.motion?.rotation)) {
      if (device?.connectionId === connectionId)
        bindings.push({
          nodeId: node.id,
          nodeName: node.name,
          nodeType: node.type,
          connectionId,
          deviceId: device.deviceId,
          motionFields: [slot + " · " + (propertyId ?? "")],
        });
    }
    const geometry = node.geometryData;
    if (!geometry) continue;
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

export function motionBindingFields(
  node: DeepReadonly<NodeInstance>,
  disabledOnly = false,
): string[] {
  const rotation = node.motion?.rotation;
  const fields = new Set<string>();
  if (rotation && (!disabledOnly || !rotation.enabled)) {
    for (const { device, propertyId } of rotationInputs(rotation))
      if (!device && propertyId) fields.add(propertyId);
  }
  const mechanical = node.motion?.mechanical;
  if (mechanical && (!disabledOnly || !mechanical.enabled))
    for (const id of mechanicalProperties(mechanical)) fields.add(id);
  const fill = node.motion?.rangeFill;
  if (fill && (!disabledOnly || !fill.enabled)) fields.add(fill.propertyId);
  for (const rule of node.motion?.styles ?? [])
    if (!disabledOnly || !rule.enabled) fields.add(rule.propertyId);
  return [...fields];
}

export function connectionUsage(snapshot: ReferenceSnapshot, connectionId: string) {
  const model = buildDataConnectionReferenceModel(snapshot, connectionId);
  const links = model.bindings.map(({ nodeId, nodeName, deviceId, motionFields }) => ({
    nodeId,
    nodeName,
    deviceId,
    slot: "deviceUsage" as const,
    fields: motionFields?.join(", ") ?? "",
  }));
  return {
    nodeNames: model.nodeNames,
    links: [
      ...links,
      ...model.pipeBindings.map(({ nodeId, nodeName, deviceId, slot, propertyId }) => ({
        nodeId,
        nodeName,
        deviceId,
        slot: slot === "flow" ? ("directionUsage" as const) : ("speedUsage" as const),
        fields: propertyId,
      })),
    ],
  };
}

export function deviceBindingComparison(
  binding: NodeDeviceBinding | null,
  deviceId: string,
  source: DataDeviceReadResult<"deviceRealtime"> | undefined,
  destination: DataDeviceReadResult<"deviceRealtime"> | undefined,
) {
  if (!binding || !source?.ok || !destination?.ok) return {};
  const previous = source.records.find((item) => item.deviceId === binding.deviceId);
  const target = destination.records.find((item) => item.deviceId === deviceId);
  return previous && target
    ? { comparison: { previousConnectionId: binding.connectionId, previous, target } }
    : {};
}
