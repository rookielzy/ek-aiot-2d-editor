import type { DeepReadonly } from "../commands/types";
import type { NodeInstance } from "../types/schema";
import {
  hasControlChars,
  hasWhitespaceOrControlChars,
  isPlainRecord,
  isUnsafeObjectKey,
} from "./json";
import { isBindableDeviceNode } from "./bindings";
import { DEFAULT_DATA_CONNECTION_TIMEOUT_MS, isDataConnectionNameTaken } from "./defaults";
import { hasStandardDeviceEndpoints } from "./device-realtime";
import {
  RESERVED_DATA_HEADER_NAMES,
  isValidDataHeaderName,
  reservedDataHeaderNames,
  validateDataHeaders,
} from "./headers";
import { validateDataDeviceEndpointRequest } from "./query-validation";
import {
  DATA_DEVICE_ENDPOINT_KINDS,
  type DataConnection,
  type DataConnectionAuth,
  type DataConnectionDraft,
  type DataConnectionInput,
  type DataConnectionNameEntry,
  type DataConnectionProblem,
  type DataConnectionValidationResult,
  type EditorDataSources,
} from "./types";

/**
 * Durable references that fail to resolve. Structural defects stay in `errors`
 * (the configuration is corrupt); a missing connection, incomplete standard
 * device endpoints, or non-bindable target is a repairable reference issue
 * reported separately so project import can open with non-fatal warnings.
 */
export interface DataReferenceIssue {
  code: "connection-missing" | "connection-endpoints-incomplete" | "target-not-model";
  /** Target node ID when this issue belongs to a specific binding. */
  nodeId?: string;
  /** Human-readable message, also pushed into `errors`. */
  message: string;
}

const ALLOWED_BINDING_KEYS = new Set(["nodeId", "connectionId", "deviceId"]);

function findNodeInCollection(
  nodes: unknown,
  nodeId: string,
): DeepReadonly<NodeInstance> | undefined {
  if (Array.isArray(nodes)) {
    return nodes.find(
      (candidate): candidate is DeepReadonly<NodeInstance> =>
        isPlainRecord(candidate) && candidate.id === nodeId,
    );
  }
  if (isPlainRecord(nodes) && Object.prototype.hasOwnProperty.call(nodes, nodeId)) {
    const candidate = nodes[nodeId];
    return isPlainRecord(candidate)
      ? (candidate as unknown as DeepReadonly<NodeInstance>)
      : undefined;
  }
  return undefined;
}

export function validateDataSources(
  value: unknown,
  nodes: unknown,
  errors: string[],
  danglingReferences: DataReferenceIssue[] = [],
): void {
  if (!isPlainRecord(value)) {
    errors.push("Snapshot dataSources must be a plain object.");
    return;
  }

  if ("queries" in value && value.queries !== undefined) {
    errors.push("Snapshot dataSources must not include legacy queries.");
  }

  const connections = isPlainRecord(value.connections) ? value.connections : null;
  const bindings = isPlainRecord(value.bindings) ? value.bindings : null;

  if (!connections) {
    errors.push("Snapshot dataSources.connections must be a plain object map.");
  }
  if (!bindings) {
    errors.push("Snapshot dataSources.bindings must be a plain object map.");
  }

  const validConnections = new Map<string, DataConnection>();
  if (connections) {
    const existing: DataConnectionNameEntry[] = [];
    for (const [connectionId, connection] of Object.entries(connections)) {
      if (isUnsafeObjectKey(connectionId)) {
        errors.push(`Data connection ${connectionId} uses an unsafe key.`);
        continue;
      }
      if (!isPlainRecord(connection)) {
        errors.push(`Data connection ${connectionId} must be a plain object.`);
        continue;
      }
      if (
        connection.id !== connectionId ||
        typeof connection.id !== "string" ||
        connection.id.trim().length === 0 ||
        connection.id !== connection.id.trim()
      ) {
        errors.push(`Data connection ${connectionId} must use a matching non-empty id.`);
      }
      if (!isPlainRecord(connection.auth)) {
        errors.push(`Data connection ${connectionId} must include an auth object.`);
      }
      if (!isPlainRecord(connection.headers)) {
        errors.push(`Data connection ${connectionId} must include a headers object.`);
      }
      if (typeof connection.timeoutMs !== "number") {
        errors.push(`Data connection ${connectionId} must include a numeric timeoutMs.`);
      }
      const result = validateConnectionFields(connection, {
        existing,
        connectionId,
      });
      for (const problem of result.problems) {
        errors.push(`Data connection ${connectionId} ${problem.code}: ${problem.message}`);
      }
      if (result.value) {
        if (
          result.value.deviceEndpoints &&
          !matchesNormalizedValue(connection.deviceEndpoints, result.value.deviceEndpoints, true)
        ) {
          errors.push(
            `Data connection ${connectionId} must contain normalized device endpoint settings.`,
          );
        }
        validConnections.set(connectionId, { id: connectionId, ...result.value });
      }
      if (typeof connection.name === "string") {
        existing.push({ id: connectionId, name: connection.name });
      }
    }
  }

  if (bindings) {
    for (const [nodeId, binding] of Object.entries(bindings)) {
      if (isUnsafeObjectKey(nodeId)) {
        errors.push(`Data binding ${nodeId} uses an unsafe key.`);
        continue;
      }
      if (!isPlainRecord(binding)) {
        errors.push(`Data binding ${nodeId} must be a plain object.`);
        continue;
      }
      if (
        typeof binding.nodeId !== "string" ||
        binding.nodeId !== nodeId ||
        binding.nodeId.trim().length === 0 ||
        binding.nodeId !== binding.nodeId.trim()
      ) {
        errors.push(`Data binding ${nodeId} must use a matching non-empty nodeId.`);
      }
      const keys = Object.keys(binding);
      if (keys.some((key) => !ALLOWED_BINDING_KEYS.has(key))) {
        errors.push(`Data binding ${nodeId} must contain only nodeId, connectionId, and deviceId.`);
      }
      if (
        typeof binding.connectionId !== "string" ||
        binding.connectionId.trim().length === 0 ||
        binding.connectionId !== binding.connectionId.trim() ||
        isUnsafeObjectKey(binding.connectionId)
      ) {
        errors.push(`Data binding ${nodeId} must include a non-empty connectionId.`);
      } else {
        const connection = validConnections.get(binding.connectionId);
        if (!connection) {
          const message = `Data binding ${nodeId} connection ${binding.connectionId} must exist in dataSources.connections.`;
          errors.push(message);
          danglingReferences.push({ code: "connection-missing", nodeId, message });
        } else if (!hasStandardDeviceEndpoints(connection)) {
          const message = `Data binding ${nodeId} connection ${binding.connectionId} must configure both deviceList and deviceRealtime endpoints.`;
          errors.push(message);
          danglingReferences.push({ code: "connection-endpoints-incomplete", nodeId, message });
        }
      }
      if (
        typeof binding.deviceId !== "string" ||
        binding.deviceId.trim().length === 0 ||
        binding.deviceId !== binding.deviceId.trim() ||
        hasControlChars(binding.deviceId)
      ) {
        errors.push(`Data binding ${nodeId} must include a valid non-empty deviceId.`);
      }

      const node = findNodeInCollection(nodes, nodeId);
      if (!isBindableDeviceNode(node)) {
        const message = `Data binding ${nodeId} target must be an existing bindable node.`;
        errors.push(message);
        danglingReferences.push({ code: "target-not-model", nodeId, message });
      }
    }
  }
}

function matchesNormalizedValue(value: unknown, normalized: unknown, strict = false): boolean {
  if (value === normalized) {
    return true;
  }
  if (Array.isArray(normalized)) {
    return (
      Array.isArray(value) &&
      value.length === normalized.length &&
      normalized.every((entry, index) => matchesNormalizedValue(value[index], entry, strict))
    );
  }
  if (isPlainRecord(normalized)) {
    if (!isPlainRecord(value)) {
      return false;
    }
    const normalizedKeys = Object.keys(normalized);
    if (strict && normalizedKeys.length !== Object.keys(value).length) {
      return false;
    }
    return normalizedKeys.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(value, key) &&
        matchesNormalizedValue(value[key], normalized[key], strict),
    );
  }
  return false;
}

export function validateDataConnectionDraft(
  snapshot: { readonly dataSources: DeepReadonly<EditorDataSources> },
  draft: DeepReadonly<DataConnectionInput | DataConnectionDraft>,
  options: { connectionId?: string | null } = {},
): DataConnectionValidationResult {
  const existing = Object.entries(snapshot.dataSources.connections).map(([id, connection]) => ({
    id,
    name: connection.name,
  }));
  const connectionId = options.connectionId ?? null;
  return validateConnectionFields(draft, {
    existing,
    connectionId,
    deviceEndpoints:
      connectionId &&
      Object.prototype.hasOwnProperty.call(snapshot.dataSources.connections, connectionId)
        ? snapshot.dataSources.connections[connectionId]?.deviceEndpoints
        : undefined,
  });
}

export function validateConnectionFields(
  input: unknown,
  context: {
    existing: ReadonlyArray<DataConnectionNameEntry>;
    connectionId?: string | null;
    deviceEndpoints?: DeepReadonly<DataConnection["deviceEndpoints"]>;
  },
): DataConnectionValidationResult {
  const problems: DataConnectionProblem[] = [];
  if (!isPlainRecord(input)) {
    return {
      ok: false,
      problems: [
        {
          field: "connection",
          code: "command-failed",
          message: "Connection must be a plain object.",
        },
      ],
    };
  }

  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name) {
    problems.push({
      field: "name",
      code: "name-required",
      message: "Connection name is required.",
    });
  } else if (
    isDataConnectionNameTaken(context.existing, name, { connectionId: context.connectionId })
  ) {
    problems.push({
      field: "name",
      code: "name-duplicate",
      message: `Connection name "${name}" is already in use.`,
    });
  }

  const baseUrl = validateBaseUrl(input.baseUrl, problems);
  const auth = validateAuth(input.auth, problems);
  const headers = validateHeaders(input.headers, auth, problems);
  const timeoutMs = validateTimeout(input.timeoutMs, problems);

  if (
    problems.length > 0 ||
    baseUrl === null ||
    auth === null ||
    headers === null ||
    timeoutMs === null
  ) {
    return { ok: false, problems };
  }

  const connection: DataConnection = {
    id: context.connectionId ?? "",
    name,
    baseUrl,
    auth,
    headers,
    timeoutMs,
  };
  const inputEndpoints =
    input.deviceEndpoints === undefined ? context.deviceEndpoints : input.deviceEndpoints;
  const deviceEndpoints: NonNullable<DataConnection["deviceEndpoints"]> = {};
  if (inputEndpoints !== undefined) {
    if (
      !isPlainRecord(inputEndpoints) ||
      Object.keys(inputEndpoints).some(
        (key) => !DATA_DEVICE_ENDPOINT_KINDS.some((kind) => kind === key),
      )
    ) {
      return {
        ok: false,
        problems: [
          {
            field: "connection",
            code: "endpoint-invalid",
            message: "Invalid device endpoint configuration.",
          },
        ],
      };
    }
    for (const kind of DATA_DEVICE_ENDPOINT_KINDS) {
      if (!Object.prototype.hasOwnProperty.call(inputEndpoints, kind)) continue;
      if (inputEndpoints[kind] === undefined) continue;
      const result = validateDataDeviceEndpointRequest(inputEndpoints[kind], connection);
      if (!result.ok) {
        problems.push({
          field: "connection",
          code: "endpoint-invalid",
          message: `${kind}: ${result.message}`,
        });
        continue;
      }
      deviceEndpoints[kind] = result.value;
    }
  }
  if (problems.length > 0) return { ok: false, problems };
  const hasEndpoints = Object.keys(deviceEndpoints).length > 0;
  return {
    ok: true,
    problems: [],
    value: {
      name,
      baseUrl,
      auth,
      headers,
      timeoutMs,
      ...(hasEndpoints ? { deviceEndpoints } : {}),
    },
  };
}

function validateBaseUrl(value: unknown, problems: DataConnectionProblem[]): string | null {
  if (typeof value !== "string" || value.trim().length === 0) {
    problems.push({
      field: "baseUrl",
      code: "base-url-required",
      message: "Service URL is required.",
    });
    return null;
  }

  const trimmed = value.trim();
  if (hasWhitespaceOrControlChars(trimmed)) {
    problems.push({
      field: "baseUrl",
      code: "base-url-invalid",
      message: "Service URL must not contain whitespace or control characters.",
    });
    return null;
  }
  if (trimmed.includes("?") || trimmed.includes("#")) {
    problems.push({
      field: "baseUrl",
      code: "base-url-query",
      message: "Service URL must not include a query string or fragment.",
    });
    return null;
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    problems.push({
      field: "baseUrl",
      code: "base-url-invalid",
      message: "Service URL must be an absolute HTTP or HTTPS URL.",
    });
    return null;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    problems.push({
      field: "baseUrl",
      code: "base-url-invalid",
      message: "Service URL must use HTTP or HTTPS.",
    });
    return null;
  }
  if (url.username || url.password) {
    problems.push({
      field: "baseUrl",
      code: "base-url-credentials",
      message: "Service URL must not embed credentials.",
    });
    return null;
  }
  if (!url.hostname) {
    problems.push({
      field: "baseUrl",
      code: "base-url-invalid",
      message: "Service URL must include a host.",
    });
    return null;
  }

  return trimmed.replace(/\/+$/, "");
}

function validateAuth(
  value: unknown,
  problems: DataConnectionProblem[],
): DataConnectionAuth | null {
  if (value === undefined) {
    return { kind: "none" };
  }
  if (
    !isPlainRecord(value) ||
    (value.kind !== "none" && value.kind !== "bearer" && value.kind !== "api-key")
  ) {
    problems.push({
      field: "auth",
      code: "auth-invalid",
      message: "Authentication must be none, bearer, or an API key header.",
    });
    return null;
  }
  const allowedKeys =
    value.kind === "none"
      ? ["kind"]
      : value.kind === "bearer"
        ? ["kind", "credentialRef"]
        : ["kind", "credentialRef", "headerName"];
  if (Object.keys(value).some((key) => !allowedKeys.includes(key))) {
    problems.push({
      field: "auth",
      code: "auth-invalid",
      message: "Authentication contains unsupported fields.",
    });
    return null;
  }
  if (value.kind === "none") {
    return { kind: "none" };
  }

  const credentialRef = typeof value.credentialRef === "string" ? value.credentialRef.trim() : "";
  if (!credentialRef) {
    problems.push({
      field: "auth",
      code: "credential-required",
      message:
        value.kind === "bearer"
          ? "Bearer authentication requires a credential reference."
          : "API key authentication requires a credential reference.",
    });
    return null;
  }
  if (value.kind === "bearer") {
    return { kind: "bearer", credentialRef };
  }

  const headerName = typeof value.headerName === "string" ? value.headerName.trim() : "";
  if (
    !headerName ||
    !isValidDataHeaderName(headerName) ||
    isUnsafeObjectKey(headerName.toLowerCase())
  ) {
    problems.push({
      field: "auth",
      code: "auth-invalid",
      message: "API key authentication requires a valid header name.",
    });
    return null;
  }
  if (RESERVED_DATA_HEADER_NAMES.includes(headerName.toLowerCase())) {
    problems.push({
      field: "auth",
      code: "header-reserved",
      message: `Header "${headerName}" is reserved for another authentication scheme.`,
    });
    return null;
  }
  return { kind: "api-key", credentialRef, headerName };
}

function validateHeaders(
  value: unknown,
  auth: DataConnectionAuth | null,
  problems: DataConnectionProblem[],
): Record<string, string> | null {
  const result = validateDataHeaders(value, { reserved: reservedDataHeaderNames(auth) });
  for (const problem of result.problems) {
    problems.push({
      field: "headers",
      code: problem.code === "reserved" ? "header-reserved" : "headers-invalid",
      message: problem.message,
    });
  }
  return result.headers;
}

function validateTimeout(value: unknown, problems: DataConnectionProblem[]): number | null {
  if (value === undefined) {
    return DEFAULT_DATA_CONNECTION_TIMEOUT_MS;
  }
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
    problems.push({
      field: "timeoutMs",
      code: "timeout-invalid",
      message: "Timeout must be a positive whole number of milliseconds.",
    });
    return null;
  }
  return value;
}
