import {
  DATA_DEVICE_RUNNING_STATUS_KEY,
  DATA_QUERY_PROBLEM_MESSAGE_KEYS,
  DATA_QUERY_RUN_STATUS_MESSAGE_KEYS,
  PARAMETER_TYPE_MESSAGE_KEYS,
  dataQueryProblemMessageValues,
  type BindingValues,
  type DataBindingProblem,
  type DataBindingProblemCode,
  type DataConnectionProblemCode,
  type DataDeviceRealtimeItem,
  type DataParameterType,
  type DataQueryProblem,
  type DataQueryRunStatus,
} from "@ek-aiot/2d-editor-core";

import type { EditorMessages } from "../../../types/ui";

export type DataSourcesMessages = EditorMessages["dataSources"];

export function formatMessage(
  template: string,
  values?: Readonly<Record<string, string | number>>,
): string {
  if (!values) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = values[key];
    return value === undefined ? match : String(value);
  });
}

const QUERY_PROBLEM_KEY_TO_FIELD = {
  "dataSources.request.problem.connectionNotFound": "requestProblemConnectionNotFound",
  "dataSources.request.problem.credentialUnavailable": "requestProblemCredentialUnavailable",
  "dataSources.request.problem.executorUnavailable": "requestProblemExecutorUnavailable",
  "dataSources.request.problem.headerInvalid": "requestProblemHeaderInvalid",
  "dataSources.request.problem.headerReserved": "requestProblemHeaderReserved",
  "dataSources.request.problem.methodInvalid": "requestProblemMethodInvalid",
  "dataSources.request.problem.parameterDefinitionInvalid":
    "requestProblemParameterDefinitionInvalid",
  "dataSources.request.problem.parameterDuplicate": "requestProblemParameterDuplicate",
  "dataSources.request.problem.parameterLocationInvalid": "requestProblemParameterLocationInvalid",
  "dataSources.request.problem.parameterMissing": "requestProblemParameterMissing",
  "dataSources.request.problem.parameterType": "requestProblemParameterType",
  "dataSources.request.problem.pathAbsolute": "requestProblemPathAbsolute",
  "dataSources.request.problem.pathInvalid": "requestProblemPathInvalid",
  "dataSources.request.problem.pathParameterMissing": "requestProblemPathParameterMissing",
  "dataSources.request.problem.pathProtocolRelative": "requestProblemPathProtocolRelative",
  "dataSources.request.problem.pathRequired": "requestProblemPathRequired",
  "dataSources.request.problem.pathTraversal": "requestProblemPathTraversal",
  "dataSources.request.problem.postReadOnlyRequired": "requestProblemPostReadOnlyRequired",
  "dataSources.request.problem.requestAborted": "requestProblemRequestAborted",
  "dataSources.request.problem.requestFailed": "requestProblemRequestFailed",
  "dataSources.request.problem.requestTimeout": "requestProblemRequestTimeout",
  "dataSources.request.problem.responseAuth": "requestProblemResponseAuth",
  "dataSources.request.problem.deviceContract": "requestProblemDeviceContract",
  "dataSources.request.problem.responseHttp": "requestProblemResponseHttp",
  "dataSources.request.problem.responseInvalid": "requestProblemResponseInvalid",
  "dataSources.request.problem.responseJsonInvalid": "requestProblemResponseJsonInvalid",
  "dataSources.request.problem.responseNotJson": "requestProblemResponseNotJson",
  "dataSources.request.problem.responseTooLarge": "requestProblemResponseTooLarge",
  "dataSources.request.problem.serviceDisposed": "requestProblemServiceDisposed",
} as const satisfies Record<
  (typeof DATA_QUERY_PROBLEM_MESSAGE_KEYS)[keyof typeof DATA_QUERY_PROBLEM_MESSAGE_KEYS],
  keyof DataSourcesMessages
>;

const RUN_STATUS_KEY_TO_FIELD = {
  "dataSources.request.status.running": "requestStatusRunning",
  "dataSources.request.status.success": "requestStatusSuccess",
  "dataSources.request.status.error": "requestStatusError",
  "dataSources.request.status.cancelled": "requestStatusCancelled",
} as const satisfies Record<
  (typeof DATA_QUERY_RUN_STATUS_MESSAGE_KEYS)[keyof typeof DATA_QUERY_RUN_STATUS_MESSAGE_KEYS],
  keyof DataSourcesMessages
>;

const PARAMETER_TYPE_KEY_TO_FIELD = {
  "dataSources.request.type.string": "requestTypeString",
  "dataSources.request.type.number": "requestTypeNumber",
  "dataSources.request.type.boolean": "requestTypeBoolean",
} as const satisfies Record<
  (typeof PARAMETER_TYPE_MESSAGE_KEYS)[keyof typeof PARAMETER_TYPE_MESSAGE_KEYS],
  keyof DataSourcesMessages
>;

const CONNECTION_PROBLEM_FIELD = {
  "auth-invalid": "problemAuthInvalid",
  "base-url-credentials": "problemBaseUrlCredentials",
  "base-url-invalid": "problemBaseUrlInvalid",
  "base-url-query": "problemBaseUrlQuery",
  "base-url-required": "problemBaseUrlRequired",
  "command-failed": "problemCommandFailed",
  "connection-in-use": "problemConnectionInUse",
  "connection-not-found": "problemConnectionNotFound",
  "credential-required": "problemCredentialRequired",
  "endpoint-invalid": "problemEndpointInvalid",
  "header-reserved": "problemHeaderReserved",
  "headers-invalid": "problemHeadersInvalid",
  "name-duplicate": "problemNameDuplicate",
  "name-required": "problemNameRequired",
  "timeout-invalid": "problemTimeoutInvalid",
} as const satisfies Record<DataConnectionProblemCode, keyof DataSourcesMessages>;

const BINDING_PROBLEM_FIELD = {
  "target-not-found": "bindingProblemTargetNotFound",
  "target-unsupported": "bindingProblemTargetUnsupported",
  "connection-not-found": "bindingProblemConnectionNotFound",
  "connection-endpoints-incomplete": "bindingProblemConnectionEndpointsIncomplete",
  "device-required": "bindingProblemDeviceRequired",
  "binding-invalid": "bindingProblemInvalid",
  "binding-not-found": "bindingProblemNotFound",
  "command-failed": "bindingProblemCommandFailed",
} as const satisfies Record<DataBindingProblemCode, keyof DataSourcesMessages>;

export function formatDataQueryProblem(
  messages: DataSourcesMessages,
  problem: DataQueryProblem,
): string {
  const key = DATA_QUERY_PROBLEM_MESSAGE_KEYS[problem.code];
  const field = QUERY_PROBLEM_KEY_TO_FIELD[key];
  return formatMessage(messages[field], dataQueryProblemMessageValues(problem));
}

export function formatDataQueryRunStatus(
  messages: DataSourcesMessages,
  status: Exclude<DataQueryRunStatus, "stale">,
): string {
  const key = DATA_QUERY_RUN_STATUS_MESSAGE_KEYS[status];
  return messages[RUN_STATUS_KEY_TO_FIELD[key]];
}

export function formatParameterType(
  messages: DataSourcesMessages,
  type: DataParameterType,
): string {
  const key = PARAMETER_TYPE_MESSAGE_KEYS[type];
  return messages[PARAMETER_TYPE_KEY_TO_FIELD[key]];
}

export function formatDataConnectionProblem(
  messages: DataSourcesMessages,
  problem: { readonly code: DataConnectionProblemCode; readonly message: string },
): string {
  return formatMessage(messages[CONNECTION_PROBLEM_FIELD[problem.code]], {
    detail: problem.message,
  });
}

export function formatDataBindingProblem(
  messages: DataSourcesMessages,
  problem: Pick<DataBindingProblem, "code" | "message">,
): string {
  return formatMessage(messages[BINDING_PROBLEM_FIELD[problem.code]], {
    detail: problem.message,
  });
}

export function extractObservedBindingValuesFromRealtime(json: unknown): BindingValues {
  if (!Array.isArray(json)) return {};
  const values: BindingValues = {};
  for (const item of json as readonly DataDeviceRealtimeItem[]) {
    if (!item || typeof item !== "object" || typeof item.deviceId !== "string") continue;
    const deviceId = item.deviceId.trim();
    if (!deviceId || deviceId.includes(":")) continue;
    if (typeof item.runningStatus === "number" && Number.isFinite(item.runningStatus)) {
      Object.defineProperty(values, `${deviceId}:${DATA_DEVICE_RUNNING_STATUS_KEY}`, {
        value: item.runningStatus,
        enumerable: true,
        configurable: true,
        writable: true,
      });
    }
    if (!Array.isArray(item.data)) continue;
    for (const field of item.data) {
      if (!field || typeof field !== "object" || typeof field.key !== "string") continue;
      const key = field.key.trim();
      if (!key || key === DATA_DEVICE_RUNNING_STATUS_KEY || key.includes(":")) continue;
      if (
        field.value === null ||
        typeof field.value === "string" ||
        typeof field.value === "number" ||
        typeof field.value === "boolean"
      ) {
        Object.defineProperty(values, `${deviceId}:${key}`, {
          value: field.value,
          enumerable: true,
          configurable: true,
          writable: true,
        });
      }
    }
  }
  return values;
}
