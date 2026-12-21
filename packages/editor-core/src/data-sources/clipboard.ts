import { rotationInputs } from "../types/schema";
import type { DeepReadonly } from "../commands/types";
import type { NodeInstance } from "../types/schema";
import { createDataConnectionId, createUniqueDataConnectionName } from "./defaults";
import { isPlainRecord, isUnsafeObjectKey } from "./json";
import type { DataConnection, EditorDataSources, NodeDeviceBinding } from "./types";

export interface ClipboardDataConnectionCandidate {
  readonly sourceConnection: DeepReadonly<DataConnection>;
  readonly candidateConnectionId: string;
}

/**
 * Durable data configuration carried by node clipboards. Bindings are keyed by
 * their source node ID; paste remaps each key onto the pasted node ID.
 */
export function collectClipboardDataSourcesForNodes(
  snapshot: {
    readonly dataSources: DeepReadonly<EditorDataSources>;
    readonly nodes?: readonly DeepReadonly<NodeInstance>[];
  },
  nodeIds: readonly string[],
): EditorDataSources {
  const bindings: Record<string, NodeDeviceBinding> = {};
  const connectionIds = new Set<string>();
  const nodeIdSet = new Set(nodeIds);
  for (const nodeId of [...nodeIds].sort((left, right) => left.localeCompare(right))) {
    if (!Object.prototype.hasOwnProperty.call(snapshot.dataSources.bindings, nodeId)) {
      continue;
    }
    const binding = snapshot.dataSources.bindings[nodeId];
    if (!binding) {
      continue;
    }
    bindings[nodeId] = {
      nodeId: binding.nodeId,
      connectionId: binding.connectionId,
      deviceId: binding.deviceId,
    };
    connectionIds.add(binding.connectionId);
  }

  if (snapshot.nodes) {
    for (const node of snapshot.nodes) {
      if (!nodeIdSet.has(node.id)) continue;
      for (const { device } of rotationInputs(node.motion?.rotation))
        if (device) connectionIds.add(device.connectionId);
      const geometry = node.geometryData;
      if (!geometry) continue;
      if (geometry.flowBinding) connectionIds.add(geometry.flowBinding.connectionId);
      if (geometry.flowSpeedBinding) connectionIds.add(geometry.flowSpeedBinding.connectionId);
    }
  }

  const connections: Record<string, DataConnection> = {};
  for (const connectionId of [...connectionIds].sort((left, right) => left.localeCompare(right))) {
    if (!Object.prototype.hasOwnProperty.call(snapshot.dataSources.connections, connectionId)) {
      continue;
    }
    const connection = snapshot.dataSources.connections[connectionId];
    if (connection) {
      connections[connectionId] = cloneJson(connection) as DataConnection;
    }
  }
  return { connections, bindings };
}

/**
 * Merge a clipboard fragment into the target data sources. Structurally
 * identical target connections (matching URL, auth ref, headers, timeout, and
 * deviceEndpoints) are reused; conflicting definitions receive fresh IDs and
 * unique names. Binding keys are remapped onto the pasted node IDs.
 */
export function applyClipboardDataSources(
  snapshot: { readonly dataSources: DeepReadonly<EditorDataSources> },
  fragment: DeepReadonly<EditorDataSources>,
  nodeIdMap: Readonly<Record<string, string>>,
): EditorDataSources {
  const connections: Record<string, DataConnection> = cloneConnectionsMap(
    snapshot.dataSources.connections,
  );
  const bindings: Record<string, NodeDeviceBinding> = cloneBindingsMap(
    snapshot.dataSources.bindings,
  );
  const connectionIdMap = new Map<string, string>();

  for (const sourceId of Object.keys(fragment.connections).sort((left, right) =>
    left.localeCompare(right),
  )) {
    assertSafeId(sourceId, "connection");
    const source = fragment.connections[sourceId];
    if (!isPlainRecord(source)) {
      throw new Error(`Clipboard connection ${sourceId} is invalid.`);
    }
    const existingById = Object.prototype.hasOwnProperty.call(connections, sourceId)
      ? connections[sourceId]
      : undefined;
    if (existingById && areDataConnectionsStructurallyEqual(existingById, source)) {
      connectionIdMap.set(sourceId, sourceId);
      continue;
    }
    const existingByStructure = Object.values(connections)
      .sort((left, right) => left.id.localeCompare(right.id))
      .find((candidate) => areDataConnectionsStructurallyEqual(candidate, source));
    if (existingByStructure) {
      connectionIdMap.set(sourceId, existingByStructure.id);
      continue;
    }
    const id = existingById ? createDataConnectionId(connections) : sourceId;
    const name = uniqueConnectionName(connections, source.name);
    connections[id] = { ...(cloneJson(source) as DataConnection), id, name };
    connectionIdMap.set(sourceId, id);
  }

  for (const sourceKey of Object.keys(fragment.bindings).sort((left, right) =>
    left.localeCompare(right),
  )) {
    assertSafeId(sourceKey, "binding");
    const binding = fragment.bindings[sourceKey];
    if (!binding) continue;
    const nodeId = Object.prototype.hasOwnProperty.call(nodeIdMap, sourceKey)
      ? nodeIdMap[sourceKey]
      : undefined;
    if (!nodeId) {
      continue;
    }
    const connectionId = connectionIdMap.get(binding.connectionId);
    if (!connectionId) {
      throw new Error(`Clipboard binding ${sourceKey} references an unknown connection.`);
    }
    bindings[nodeId] = {
      nodeId,
      connectionId,
      deviceId: binding.deviceId,
    };
  }

  return { connections, bindings };
}

/**
 * Deterministic variant for `issueDocumentCommand` paste executors where fresh
 * candidate connection IDs are pre-allocated during command construction.
 */
export function applyClipboardDataSourcesWithCandidates(
  target: DeepReadonly<EditorDataSources>,
  connectionCandidates: readonly ClipboardDataConnectionCandidate[],
  remappedBindings: readonly DeepReadonly<NodeDeviceBinding>[],
): {
  readonly dataSources: EditorDataSources;
  readonly copiedBoundDeviceIds: string[];
  readonly connectionIdMap: Readonly<Record<string, string>>;
} {
  const connections = cloneConnectionsMap(target.connections);
  const bindings = cloneBindingsMap(target.bindings);
  const connectionIdMap = new Map<string, string>();

  const sortedCandidates = [...connectionCandidates].sort((left, right) =>
    left.sourceConnection.id.localeCompare(right.sourceConnection.id),
  );
  for (const { sourceConnection, candidateConnectionId } of sortedCandidates) {
    const sourceId = sourceConnection.id;
    assertSafeId(sourceId, "connection");
    const existingById = Object.prototype.hasOwnProperty.call(connections, sourceId)
      ? connections[sourceId]
      : undefined;
    if (existingById && areDataConnectionsStructurallyEqual(existingById, sourceConnection)) {
      connectionIdMap.set(sourceId, sourceId);
      continue;
    }
    const existingByStructure = Object.values(connections)
      .sort((left, right) => left.id.localeCompare(right.id))
      .find((candidate) => areDataConnectionsStructurallyEqual(candidate, sourceConnection));
    if (existingByStructure) {
      connectionIdMap.set(sourceId, existingByStructure.id);
      continue;
    }
    const finalId = existingById
      ? resolveUniqueCandidateId(connections, candidateConnectionId)
      : sourceId;
    const name = uniqueConnectionName(connections, sourceConnection.name);
    connections[finalId] = {
      ...(cloneJson(sourceConnection) as DataConnection),
      id: finalId,
      name,
    };
    connectionIdMap.set(sourceId, finalId);
  }

  const copiedDeviceIds = new Set<string>();
  const sortedBindings = [...remappedBindings].sort((left, right) =>
    left.nodeId.localeCompare(right.nodeId),
  );
  for (const binding of sortedBindings) {
    assertSafeId(binding.nodeId, "binding");
    const targetConnectionId = connectionIdMap.get(binding.connectionId) ?? binding.connectionId;
    bindings[binding.nodeId] = {
      nodeId: binding.nodeId,
      connectionId: targetConnectionId,
      deviceId: binding.deviceId,
    };
    copiedDeviceIds.add(binding.deviceId);
  }

  const connectionIdMapRecord: Record<string, string> = {};
  for (const [sourceId, targetId] of connectionIdMap.entries()) {
    connectionIdMapRecord[sourceId] = targetId;
  }

  return {
    dataSources: { connections, bindings },
    copiedBoundDeviceIds: [...copiedDeviceIds].sort((left, right) => left.localeCompare(right)),
    connectionIdMap: connectionIdMapRecord,
  };
}

export function areDataConnectionsStructurallyEqual(
  left: DeepReadonly<DataConnection>,
  right: DeepReadonly<DataConnection>,
): boolean {
  return structuresEqual(
    {
      baseUrl: left.baseUrl,
      auth: left.auth,
      headers: left.headers,
      timeoutMs: left.timeoutMs,
      deviceEndpoints: normalizeDeviceEndpoints(left.deviceEndpoints),
    },
    {
      baseUrl: right.baseUrl,
      auth: right.auth,
      headers: right.headers,
      timeoutMs: right.timeoutMs,
      deviceEndpoints: normalizeDeviceEndpoints(right.deviceEndpoints),
    },
  );
}

function resolveUniqueCandidateId(
  connections: Readonly<Record<string, DataConnection>>,
  candidateId: string,
): string {
  assertSafeId(candidateId, "connection");
  if (!Object.prototype.hasOwnProperty.call(connections, candidateId)) {
    return candidateId;
  }
  let suffix = 2;
  let next = `${candidateId}-${suffix}`;
  while (Object.prototype.hasOwnProperty.call(connections, next)) {
    suffix += 1;
    next = `${candidateId}-${suffix}`;
  }
  return next;
}

function cloneConnectionsMap(
  source: DeepReadonly<Record<string, DataConnection>>,
): Record<string, DataConnection> {
  const result: Record<string, DataConnection> = {};
  for (const key of Object.keys(source).sort((left, right) => left.localeCompare(right))) {
    const connection = source[key];
    if (connection) {
      result[key] = cloneJson(connection) as DataConnection;
    }
  }
  return result;
}

function cloneBindingsMap(
  source: DeepReadonly<Record<string, NodeDeviceBinding>>,
): Record<string, NodeDeviceBinding> {
  const result: Record<string, NodeDeviceBinding> = {};
  for (const key of Object.keys(source).sort((left, right) => left.localeCompare(right))) {
    const binding = source[key];
    if (binding) {
      result[key] = {
        nodeId: binding.nodeId,
        connectionId: binding.connectionId,
        deviceId: binding.deviceId,
      };
    }
  }
  return result;
}

function uniqueConnectionName(
  connections: Readonly<Record<string, DataConnection>>,
  desiredName: string,
): string {
  return createUniqueDataConnectionName(
    Object.values(connections).map((connection) => connection.name),
    desiredName,
  );
}

function normalizeDeviceEndpoints(
  endpoints: DeepReadonly<DataConnection["deviceEndpoints"]>,
): Record<string, unknown> {
  if (!endpoints) {
    return {};
  }
  const normalized: Record<string, unknown> = {};
  if (endpoints.deviceList !== undefined) {
    normalized.deviceList = endpoints.deviceList;
  }
  if (endpoints.deviceRealtime !== undefined) {
    normalized.deviceRealtime = endpoints.deviceRealtime;
  }
  return normalized;
}

function structuresEqual(left: unknown, right: unknown): boolean {
  if (left === right) {
    return true;
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((entry, index) => structuresEqual(entry, right[index]))
    );
  }
  if (isPlainRecord(left) && isPlainRecord(right)) {
    const leftKeys = Object.keys(left).filter((key) => left[key] !== undefined);
    const rightKeys = Object.keys(right).filter((key) => right[key] !== undefined);
    if (leftKeys.length !== rightKeys.length) {
      return false;
    }
    return leftKeys.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(right, key) && structuresEqual(left[key], right[key]),
    );
  }
  return false;
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function assertSafeId(id: string, kind: "connection" | "binding"): void {
  if (!id || isUnsafeObjectKey(id)) {
    throw new Error(`Clipboard ${kind} id is invalid.`);
  }
}
