import type { DeepReadonly } from "../commands/types";
import type { NodeInstance } from "../types/schema";
import { hasControlChars, isPlainRecord, isUnsafeObjectKey } from "./json";
import { hasStandardDeviceEndpoints } from "./device-realtime";
import type {
  DataBindingProblem,
  EditorDataSources,
  NodeDeviceBindingValidationResult,
} from "./types";

export function isBindableDeviceNode(node: DeepReadonly<NodeInstance> | null | undefined): boolean {
  return Boolean(node && node.type !== "pipe_path" && node.type !== "connection_route");
}

export function validateNodeDeviceBindingInput(
  snapshot: {
    readonly dataSources: DeepReadonly<EditorDataSources>;
    readonly nodes: readonly DeepReadonly<NodeInstance>[];
  },
  input: unknown,
): NodeDeviceBindingValidationResult {
  if (!isPlainRecord(input)) {
    return {
      ok: false,
      problems: [
        {
          field: "binding",
          code: "binding-invalid",
          message: "A device binding must be a plain object.",
        },
      ],
    };
  }

  const problems: DataBindingProblem[] = [];

  const nodeId = typeof input.nodeId === "string" ? input.nodeId.trim() : "";
  if (!nodeId || isUnsafeObjectKey(nodeId)) {
    problems.push({
      field: "node",
      code: "target-not-found",
      message: "A device binding must target a bindable node.",
    });
  } else {
    const node = snapshot.nodes.find((candidate) => candidate.id === nodeId);
    if (!node) {
      problems.push({
        field: "node",
        code: "target-not-found",
        message: `Node ${nodeId} does not exist.`,
      });
    } else if (!isBindableDeviceNode(node)) {
      problems.push({
        field: "node",
        code: "target-unsupported",
        targetKind: node.type,
        message: `Node ${nodeId} is a ${node.type} and cannot carry a device binding.`,
      });
    }
  }

  const connectionId = typeof input.connectionId === "string" ? input.connectionId.trim() : "";
  const connection =
    connectionId &&
    !isUnsafeObjectKey(connectionId) &&
    Object.prototype.hasOwnProperty.call(snapshot.dataSources.connections, connectionId)
      ? (snapshot.dataSources.connections[connectionId] ?? null)
      : null;
  if (!connection) {
    problems.push({
      field: "connection",
      code: "connection-not-found",
      message: connectionId
        ? `Connection ${connectionId} does not exist.`
        : "Select a configured data source for this device binding.",
    });
  } else if (!hasStandardDeviceEndpoints(connection)) {
    problems.push({
      field: "connection",
      code: "connection-endpoints-incomplete",
      message: `Connection ${connectionId} must configure both deviceList and deviceRealtime endpoints.`,
    });
  }

  const rawDeviceId = typeof input.deviceId === "string" ? input.deviceId : "";
  const deviceId = rawDeviceId.trim();
  if (!deviceId || hasControlChars(rawDeviceId)) {
    problems.push({
      field: "device",
      code: "device-required",
      message: "Select a device for this binding.",
    });
  }

  if (problems.length > 0) {
    return { ok: false, problems };
  }

  return {
    ok: true,
    problems: [],
    value: {
      nodeId,
      connectionId,
      deviceId,
    },
  };
}
