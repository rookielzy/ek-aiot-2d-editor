import { rotationInputs } from "../types/schema";
import type { DeepReadonly } from "../commands/types";
import type { NodeInstance } from "../types/schema";
import { hasStandardDeviceEndpoints } from "./device-realtime";
import type {
  DataConnectionAuth,
  DataConnectionReferenceCounts,
  DataCredentialDescriptor,
  EditorDataSources,
} from "./types";

export interface DataConnectionListItem {
  id: string;
  name: string;
  baseUrl: string;
  authKind: DataConnectionAuth["kind"];
  credentialRef: string | null;
  credentialHeaderName: string | null;
  credentialLabel: string | null;
  credentialAvailable: boolean | null;
  timeoutMs: number;
  headerCount: number;
  hasStandardDeviceEndpoints: boolean;
  bindingCount: number;
  pipeBindingCount: number;
  referenced: boolean;
  missingCredential: boolean;
}

export interface DataSourcesWorkspaceModel {
  connections: DataConnectionListItem[];
  totalCount: number;
  empty: boolean;
  referencedCount: number;
  missingCredentialCount: number;
}

export interface BuildDataSourcesWorkspaceOptions {
  credentials?: readonly DataCredentialDescriptor[];
}

export interface FilterDataConnectionsOptions {
  query?: string;
}

export function buildDataSourcesWorkspaceModel(
  snapshot: {
    readonly dataSources: DeepReadonly<EditorDataSources>;
    readonly nodes?: readonly DeepReadonly<NodeInstance>[];
  },
  options: BuildDataSourcesWorkspaceOptions = {},
): DataSourcesWorkspaceModel {
  const credentialsByRef = new Map(
    (options.credentials ?? []).map((credential) => [credential.ref, credential]),
  );
  const connections = Object.values(snapshot.dataSources.connections)
    .map((connection): DataConnectionListItem => {
      const counts = countDataConnectionReferences(
        snapshot.dataSources,
        connection.id,
        snapshot.nodes,
      );
      const credentialRef = connection.auth.kind === "none" ? null : connection.auth.credentialRef;
      const credential = credentialRef ? credentialsByRef.get(credentialRef) : undefined;
      const credentialAvailable = credentialRef ? Boolean(credential?.available) : null;

      return {
        id: connection.id,
        name: connection.name,
        baseUrl: connection.baseUrl,
        authKind: connection.auth.kind,
        credentialRef,
        credentialHeaderName:
          connection.auth.kind === "api-key" ? connection.auth.headerName : null,
        credentialLabel: credential?.label ?? null,
        credentialAvailable,
        timeoutMs: connection.timeoutMs,
        headerCount: Object.keys(connection.headers).length,
        hasStandardDeviceEndpoints: hasStandardDeviceEndpoints(connection),
        bindingCount: counts.bindingCount,
        pipeBindingCount: counts.pipeBindingCount,
        referenced: counts.bindingCount > 0 || counts.pipeBindingCount > 0,
        missingCredential: credentialRef !== null && !credentialAvailable,
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name));

  return {
    connections,
    totalCount: connections.length,
    empty: connections.length === 0,
    referencedCount: connections.filter((connection) => connection.referenced).length,
    missingCredentialCount: connections.filter((connection) => connection.missingCredential).length,
  };
}

export function countDataConnectionReferences(
  dataSources: DeepReadonly<Pick<EditorDataSources, "bindings">>,
  connectionId: string,
  nodes?: readonly DeepReadonly<NodeInstance>[],
): DataConnectionReferenceCounts {
  let bindingCount = Object.values(dataSources.bindings).filter(
    (binding) => binding.connectionId === connectionId,
  ).length;
  let pipeBindingCount = 0;
  if (nodes) {
    for (const node of nodes) {
      for (const { device } of rotationInputs(node.motion?.rotation))
        if (device?.connectionId === connectionId) bindingCount++;
      const geometry = node.geometryData;
      if (!geometry) continue;
      if (geometry.flowBinding?.connectionId === connectionId) pipeBindingCount += 1;
      if (geometry.flowSpeedBinding?.connectionId === connectionId) pipeBindingCount += 1;
    }
  }
  return {
    bindingCount,
    pipeBindingCount,
  };
}

export function filterDataConnectionItems(
  connections: readonly DataConnectionListItem[],
  options: FilterDataConnectionsOptions = {},
): DataConnectionListItem[] {
  const query = options.query?.trim().toLowerCase() ?? "";
  if (!query) {
    return [...connections];
  }
  return connections.filter((connection) =>
    [
      connection.name,
      connection.baseUrl,
      connection.credentialRef ?? "",
      connection.credentialHeaderName ?? "",
      connection.credentialLabel ?? "",
      connection.authKind,
    ].some((value) => value.toLowerCase().includes(query)),
  );
}
