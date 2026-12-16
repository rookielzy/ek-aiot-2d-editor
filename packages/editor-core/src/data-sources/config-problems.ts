import type { DeepReadonly } from "../commands/types";
import type { NodeInstance } from "../types/schema";
import { isBindableDeviceNode } from "./bindings";
import { hasStandardDeviceEndpoints } from "./device-realtime";
import type { DataCredentialDescriptor, EditorDataSources } from "./types";

const CONFIG_PROBLEM_DEFINITIONS = {
  "config-connection-missing": {
    title: "Device binding points to a missing data source",
    detail:
      "The binding on node {nodeId} references connection {connectionId}, which is not part of the saved data configuration.",
    severity: "error" as const,
  },
  "config-connection-endpoints-incomplete": {
    title: "Device binding data source is missing standard device endpoints",
    detail:
      "The binding on node {nodeId} references connection {connectionId}, which must configure both deviceList and deviceRealtime endpoints.",
    severity: "warning" as const,
  },
  "config-target-not-model": {
    title: "Device binding target is not a bindable node",
    detail:
      "The binding targets node {nodeId}, which does not exist or cannot carry a device binding.",
    severity: "error" as const,
  },
} as const;

export type DataConfigProblemCode = keyof typeof CONFIG_PROBLEM_DEFINITIONS;

export const DATA_CONFIG_PROBLEM_CODES: readonly DataConfigProblemCode[] = Object.freeze(
  Object.keys(CONFIG_PROBLEM_DEFINITIONS) as DataConfigProblemCode[],
);

export type DataConfigProblemSeverity = "error" | "warning";

export interface DataConfigProblem {
  readonly id: string;
  readonly severity: DataConfigProblemSeverity;
  readonly code: DataConfigProblemCode;
  readonly nodeId: string;
  readonly connectionId: string;
  readonly title: string;
  readonly detail: string;
  readonly message: string;
}

export type DataRestoreOutcomeKind = "none" | "reconnect" | "config-error";

export interface DataRestoreOutcome {
  readonly kind: DataRestoreOutcomeKind;
  readonly configProblems: readonly DataConfigProblem[];
  readonly missingCredentialCount: number;
}

export function isDataConfigProblemCode(code: string): code is DataConfigProblemCode {
  return Object.prototype.hasOwnProperty.call(CONFIG_PROBLEM_DEFINITIONS, code);
}

/**
 * Derive problems for durable data configuration that cannot resolve on its
 * own. Runtime gaps such as a missing executor, credential, network, or an
 * offline device field are recoverable and deliberately absent here.
 */
export function buildDataConfigProblems(snapshot: {
  readonly nodes: readonly DeepReadonly<NodeInstance>[];
  readonly dataSources: DeepReadonly<EditorDataSources>;
}): DataConfigProblem[] {
  const nodesById = new Map(snapshot.nodes.map((node) => [node.id, node]));
  const problems: DataConfigProblem[] = [];

  for (const binding of Object.values(snapshot.dataSources.bindings)) {
    const node = nodesById.get(binding.nodeId);
    const connection = Object.prototype.hasOwnProperty.call(
      snapshot.dataSources.connections,
      binding.connectionId,
    )
      ? snapshot.dataSources.connections[binding.connectionId]
      : undefined;

    if (!connection) {
      problems.push(
        createConfigProblem("config-connection-missing", binding.nodeId, binding.connectionId),
      );
    } else if (!hasStandardDeviceEndpoints(connection)) {
      problems.push(
        createConfigProblem(
          "config-connection-endpoints-incomplete",
          binding.nodeId,
          binding.connectionId,
        ),
      );
    }

    if (!isBindableDeviceNode(node)) {
      problems.push(
        createConfigProblem("config-target-not-model", binding.nodeId, binding.connectionId),
      );
    }
  }

  return problems.sort((left, right) => left.id.localeCompare(right.id));
}

/**
 * Decide how a restored configuration stands against the current host. A
 * configuration error is damage the user must edit; a missing credential is
 * only a reconnect that keeps the configuration editable.
 */
export function classifyDataConfigProblems(
  snapshot: {
    readonly nodes: readonly DeepReadonly<NodeInstance>[];
    readonly dataSources: DeepReadonly<EditorDataSources>;
  },
  credentials: readonly DataCredentialDescriptor[],
): DataRestoreOutcome {
  const configProblems = buildDataConfigProblems(snapshot);
  const available = new Set(
    credentials.filter((credential) => credential.available).map((credential) => credential.ref),
  );
  const missingCredentialCount = Object.values(snapshot.dataSources.connections).filter(
    (connection) =>
      connection.auth.kind !== "none" && !available.has(connection.auth.credentialRef),
  ).length;

  return {
    kind:
      configProblems.length > 0
        ? "config-error"
        : missingCredentialCount > 0
          ? "reconnect"
          : "none",
    configProblems,
    missingCredentialCount,
  };
}

function createConfigProblem(
  code: DataConfigProblemCode,
  nodeId: string,
  connectionId: string,
): DataConfigProblem {
  const definition = CONFIG_PROBLEM_DEFINITIONS[code];
  const detail = definition.detail
    .replace(/\{nodeId\}/g, () => nodeId)
    .replace(/\{connectionId\}/g, () => connectionId);
  return Object.freeze({
    id: `data:config:node:${nodeId}:${code}`,
    severity: definition.severity,
    code,
    nodeId,
    connectionId,
    title: definition.title,
    detail,
    message: detail,
  });
}
