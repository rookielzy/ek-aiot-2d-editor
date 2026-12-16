import type { DeepReadonly } from "../commands/types";
import { isPlainRecord } from "./json";
import {
  buildDataQueryRequest,
  resolveDataParameterLocations,
  validateDataQueryParameterDefinitions,
} from "./query";
import type {
  DataConnection,
  DataDeviceEndpointRequest,
  DataParameterType,
  DataParameterValue,
  DataQueryMethod,
  DataQueryParameterDraft,
  EditorDataSources,
} from "./types";

export type DataDeviceEndpointValidationResult =
  | { ok: true; value: DataDeviceEndpointRequest }
  | { ok: false; message: string };

export function validateDataDeviceEndpointRequest(
  input: unknown,
  connection: DeepReadonly<DataConnection>,
): DataDeviceEndpointValidationResult {
  if (!isPlainRecord(input)) {
    return { ok: false, message: "Endpoint request must be an object." };
  }

  const messages: string[] = [];
  const method = validateMethod(input.method, messages);
  const readOnly = validateReadOnly(input.readOnly, method, messages);
  const parameters = validateParameters(input.parameters, connection.id, messages);
  const path = typeof input.path === "string" ? input.path.trim() : "";

  if (messages.length === 0 && method && readOnly && parameters) {
    const locations = resolveDataParameterLocations(parameters, method, path, connection.id);
    if (!locations.ok) {
      for (const problem of locations.problems) {
        messages.push(problem.message);
      }
    } else {
      const normalizedParameters = parameters.map((parameter) => ({
        ...parameter,
        location: locations.locations[parameter.name.trim()],
      }));
      const request = buildDataQueryRequest(
        fakeSnapshot(connection),
        {
          connectionId: connection.id,
          method,
          readOnly,
          path,
          parameters: normalizedParameters,
        },
        { overrides: sampleParameterValues(normalizedParameters) },
      );
      if (!request.ok) {
        for (const problem of request.problems) {
          if (problem.code !== "connection-not-found") {
            messages.push(problem.message);
          }
        }
      }
    }
  }

  if (messages.length > 0 || !method || !readOnly || !parameters) {
    return { ok: false, message: messages.join(" ") };
  }

  return {
    ok: true,
    value: {
      method,
      readOnly,
      path,
      parameters,
    },
  };
}

function validateMethod(value: unknown, messages: string[]): DataQueryMethod | null {
  if (value === undefined) {
    return "GET";
  }
  if (value !== "GET" && value !== "POST") {
    messages.push("A request method must be GET or POST.");
    return null;
  }
  return value;
}

function validateReadOnly(
  value: unknown,
  method: DataQueryMethod | null,
  messages: string[],
): true | null {
  if (value === undefined) {
    if (method === "POST") {
      messages.push("A POST request must be explicitly confirmed as read-only.");
      return null;
    }
    return true;
  }
  if (value !== true) {
    messages.push(
      method === "POST"
        ? "A POST request must be explicitly confirmed as read-only."
        : "Only read-only data requests are supported.",
    );
    return null;
  }
  return true;
}

function validateParameters(
  input: unknown,
  connectionId: string,
  messages: string[],
): DataQueryParameterDraft[] | null {
  if (!Array.isArray(input)) {
    messages.push("Request parameters must be an array.");
    return null;
  }

  const normalized: DataQueryParameterDraft[] = [];
  for (const parameter of input) {
    if (!isPlainRecord(parameter)) {
      messages.push("Each parameter must be a plain object.");
      continue;
    }
    const entry: DataQueryParameterDraft = {
      name: typeof parameter.name === "string" ? parameter.name.trim() : "",
      type: parameter.type as DataParameterType,
    };
    if (parameter.location !== undefined) {
      entry.location = parameter.location as DataQueryParameterDraft["location"];
    }
    if (
      Object.prototype.hasOwnProperty.call(parameter, "defaultValue") &&
      parameter.defaultValue !== undefined
    ) {
      entry.defaultValue = parameter.defaultValue as DataParameterValue;
    }
    normalized.push(entry);
  }

  for (const problem of validateDataQueryParameterDefinitions(normalized, connectionId)) {
    messages.push(problem.message);
  }
  return normalized;
}

function sampleParameterValues(
  parameters: readonly DataQueryParameterDraft[],
): Record<string, DataParameterValue> {
  const values: Record<string, DataParameterValue> = {};
  for (const parameter of parameters) {
    values[parameter.name] = Object.prototype.hasOwnProperty.call(parameter, "defaultValue")
      ? (parameter.defaultValue as DataParameterValue)
      : sampleParameterValue(parameter.type);
  }
  return values;
}

function sampleParameterValue(type: DataParameterType): DataParameterValue {
  switch (type) {
    case "number":
      return 0;
    case "boolean":
      return false;
    default:
      return "sample";
  }
}

function fakeSnapshot(connection: DeepReadonly<DataConnection>): {
  readonly dataSources: DeepReadonly<EditorDataSources>;
} {
  return {
    dataSources: {
      connections: { [connection.id]: connection },
      bindings: {},
    },
  };
}
