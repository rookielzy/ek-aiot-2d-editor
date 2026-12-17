export type DataConnectionId = string;

export interface DataConnectionAuthNone {
  kind: "none";
}

export interface DataConnectionAuthBearer {
  kind: "bearer";
  credentialRef: string;
}

export interface DataConnectionAuthApiKey {
  kind: "api-key";
  credentialRef: string;
  headerName: string;
}

export type DataConnectionAuth =
  | DataConnectionAuthNone
  | DataConnectionAuthBearer
  | DataConnectionAuthApiKey;

export const DATA_DEVICE_ENDPOINT_KINDS = ["deviceList", "deviceRealtime"] as const;
export type DataDeviceEndpointKind = (typeof DATA_DEVICE_ENDPOINT_KINDS)[number];

export type DataParameterType = "string" | "number" | "boolean";
export type DataParameterValue = string | number | boolean;
export type DataQueryParameterOverrides = Readonly<
  Record<string, DataParameterValue | null | undefined>
>;

export type DataQueryMethod = "GET" | "POST";
export type DataParameterLocation = "path" | "query" | "body";
export type DataParameterLocationInput = DataParameterLocation | "auto";

export interface DataQueryParameterDraft {
  name: string;
  type: DataParameterType;
  /** Omit to require an explicit test value for this parameter. */
  defaultValue?: DataParameterValue;
  /**
   * Where the value is sent. `auto` inserts into the path when a placeholder
   * uses the name, otherwise uses the query string (GET) or JSON body (POST).
   */
  location?: DataParameterLocationInput;
}

export interface DataDeviceEndpointRequest {
  method: DataQueryMethod;
  readOnly: boolean;
  path: string;
  parameters: readonly DataQueryParameterDraft[];
}

export interface DataConnection {
  id: DataConnectionId;
  name: string;
  baseUrl: string;
  auth: DataConnectionAuth;
  headers: Record<string, string>;
  timeoutMs: number;
  deviceEndpoints?: Partial<Record<DataDeviceEndpointKind, DataDeviceEndpointRequest>>;
}

export type DataConnectionDraft = Omit<DataConnection, "id">;

export interface DataConnectionNameEntry {
  id: DataConnectionId;
  name: string;
}

export interface DataConnectionInput extends DataConnectionDraft {
  id?: DataConnectionId;
}

export type DataComparisonOperator = "eq" | "ne" | "gt" | "gte" | "lt" | "lte" | "between";

/**
 * Pure durable association between a bindable 2D node and one device in a
 * configured data source. Never persists transient display fields such as
 * `deviceName`.
 */
export interface NodeDeviceBinding {
  nodeId: string;
  connectionId: DataConnectionId;
  deviceId: string;
}

export type NodeDeviceBindingInput = NodeDeviceBinding;

export type DataBindingProblemField = "node" | "connection" | "device" | "binding";

export type DataBindingProblemCode =
  | "binding-invalid"
  | "binding-not-found"
  | "command-failed"
  | "connection-endpoints-incomplete"
  | "connection-not-found"
  | "device-required"
  | "target-not-found"
  | "target-unsupported";

export interface DataBindingProblem {
  field: DataBindingProblemField;
  code: DataBindingProblemCode;
  message: string;
  targetKind?: string;
}

export interface NodeDeviceBindingValidationResult {
  ok: boolean;
  problems: DataBindingProblem[];
  value?: NodeDeviceBinding;
}

export interface EditorDataSources {
  connections: Record<DataConnectionId, DataConnection>;
  bindings: Record<string, NodeDeviceBinding>;
}

export interface DataCredentialDescriptor {
  ref: string;
  label: string;
  available: boolean;
}

export type DataConnectionField =
  | "name"
  | "baseUrl"
  | "auth"
  | "headers"
  | "timeoutMs"
  | "connection";

export type DataConnectionProblemCode =
  | "auth-invalid"
  | "base-url-credentials"
  | "base-url-invalid"
  | "base-url-query"
  | "base-url-required"
  | "command-failed"
  | "connection-in-use"
  | "connection-not-found"
  | "credential-required"
  | "endpoint-invalid"
  | "header-reserved"
  | "headers-invalid"
  | "name-duplicate"
  | "name-required"
  | "timeout-invalid";

export interface DataConnectionProblem {
  field: DataConnectionField;
  code: DataConnectionProblemCode;
  message: string;
}

export interface DataConnectionValidationResult {
  ok: boolean;
  problems: DataConnectionProblem[];
  value?: DataConnectionDraft;
}

export interface DataConnectionReferenceCounts {
  bindingCount: number;
  pipeBindingCount: number;
}
