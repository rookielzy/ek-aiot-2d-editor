import type { DataQueryProblem, DataQueryProblemCode } from "./query";
import type { DataQueryRunStatus } from "./service";
import type { DataParameterType } from "./types";

/**
 * Workbench message keys for standard device request problems.
 *
 * Core owns the copy descriptors so every adapter resolves the same key for the
 * same core problem code; the dictionaries stay adapter-owned.
 */
export const DATA_QUERY_PROBLEM_MESSAGE_KEYS = {
  "connection-not-found": "dataSources.request.problem.connectionNotFound",
  "credential-unavailable": "dataSources.request.problem.credentialUnavailable",
  "executor-unavailable": "dataSources.request.problem.executorUnavailable",
  "header-invalid": "dataSources.request.problem.headerInvalid",
  "header-reserved": "dataSources.request.problem.headerReserved",
  "method-invalid": "dataSources.request.problem.methodInvalid",
  "parameter-definition-invalid": "dataSources.request.problem.parameterDefinitionInvalid",
  "parameter-duplicate": "dataSources.request.problem.parameterDuplicate",
  "parameter-location-invalid": "dataSources.request.problem.parameterLocationInvalid",
  "parameter-missing": "dataSources.request.problem.parameterMissing",
  "parameter-type": "dataSources.request.problem.parameterType",
  "path-absolute": "dataSources.request.problem.pathAbsolute",
  "path-invalid": "dataSources.request.problem.pathInvalid",
  "path-parameter-missing": "dataSources.request.problem.pathParameterMissing",
  "path-protocol-relative": "dataSources.request.problem.pathProtocolRelative",
  "path-required": "dataSources.request.problem.pathRequired",
  "path-traversal": "dataSources.request.problem.pathTraversal",
  "post-read-only-required": "dataSources.request.problem.postReadOnlyRequired",
  "request-aborted": "dataSources.request.problem.requestAborted",
  "request-failed": "dataSources.request.problem.requestFailed",
  "request-timeout": "dataSources.request.problem.requestTimeout",
  "response-auth": "dataSources.request.problem.responseAuth",
  "response-device-contract": "dataSources.request.problem.deviceContract",
  "response-http": "dataSources.request.problem.responseHttp",
  "response-invalid": "dataSources.request.problem.responseInvalid",
  "response-json-invalid": "dataSources.request.problem.responseJsonInvalid",
  "response-not-json": "dataSources.request.problem.responseNotJson",
  "response-too-large": "dataSources.request.problem.responseTooLarge",
  "service-disposed": "dataSources.request.problem.serviceDisposed",
} as const satisfies Record<DataQueryProblemCode, string>;

export const DATA_QUERY_RUN_STATUS_MESSAGE_KEYS = {
  running: "dataSources.request.status.running",
  success: "dataSources.request.status.success",
  error: "dataSources.request.status.error",
  cancelled: "dataSources.request.status.cancelled",
} as const satisfies Record<Exclude<DataQueryRunStatus, "stale">, string>;

export const PARAMETER_TYPE_MESSAGE_KEYS = {
  string: "dataSources.request.type.string",
  number: "dataSources.request.type.number",
  boolean: "dataSources.request.type.boolean",
} as const satisfies Record<DataParameterType, string>;

/**
 * Interpolation values every data request problem message understands.
 */
export function dataQueryProblemMessageValues(problem: DataQueryProblem): Record<string, string> {
  return {
    parameterName: problem.parameterName ?? "",
    status: problem.status === undefined ? "" : String(problem.status),
    credentialRef: problem.credentialRef ?? "",
    ...(problem.responsePath ? { path: problem.responsePath } : {}),
    detail: problem.message,
  };
}
