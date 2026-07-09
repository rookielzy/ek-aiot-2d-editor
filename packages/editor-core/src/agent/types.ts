export type AgentIssueSeverity = "warning" | "error";

export type AgentValidationIssueCode =
  | "agent_runtime_incompatible"
  | "context_budget_exceeded"
  | "empty_target"
  | "coordinate_out_of_target"
  | "device_id_duplicate"
  | "device_info_invalid"
  | "generated_node_ref_conflict"
  | "generated_node_ref_duplicate"
  | "generated_node_ref_missing"
  | "invalid_canvas_target"
  | "invalid_intent_shape"
  | "intent_conflict"
  | "intent_not_allowed"
  | "material_ambiguous"
  | "material_budget_omitted"
  | "material_not_found"
  | "material_type_required"
  | "node_not_found"
  | "node_not_writable"
  | "node_type_not_text"
  | "pipe_crosses_target_boundary"
  | "pipe_endpoint_out_of_scope"
  | "pipe_not_found"
  | "pipe_not_writable"
  | "pipe_points_required"
  | "proposal_apply_failed"
  | "proposal_stale"
  | "unknown_endpoint_relation"
  | "unknown_intent_kind"
  | "unsafe_raw_field"
  | "unsupported_extra_context";

export interface AgentValidationIssue {
  code: AgentValidationIssueCode;
  severity: AgentIssueSeverity;
  safeSummary: string;
  path?: string;
  expected?: string;
  received?: string;
}

export interface AgentUnresolvedItem {
  code: string;
  safeSummary: string;
  targetId?: string;
  targetKind?: "node" | "pipe" | "material" | "context" | "prompt";
}

export interface AgentWorldPoint {
  x: number;
  y: number;
}

export interface AgentWorldRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type CanvasIntent =
  | {
      kind: "create_material_node";
      materialType: string;
      position: AgentWorldPoint;
      clientRef?: string;
    }
  | {
      kind: "move_node";
      nodeId: string;
      position: AgentWorldPoint;
    }
  | {
      kind: "create_pipe";
      points: AgentWorldPoint[];
      endpointNodeIds?: AgentPipeEndpointNodeIds;
    }
  | {
      kind: "reconnect_pipe";
      pipeId: string;
      points?: AgentWorldPoint[];
      endpointNodeIds?: AgentPipeEndpointNodeIds;
    }
  | {
      kind: "set_node_text";
      nodeId: string;
      text: string;
    }
  | {
      kind: "set_node_name";
      nodeId: string;
      name: string;
    }
  | {
      kind: "set_device_info";
      nodeId: string;
      deviceId: string;
      deviceName: string;
    }
  | {
      kind: "unresolved_request";
      code: string;
      safeSummary: string;
    };

export interface AgentPipeEndpointNodeIds {
  from?: string;
  to?: string;
}

export type ValidateCanvasIntentCandidateResult =
  | { ok: true; value: CanvasIntent }
  | { ok: false; issues: AgentValidationIssue[] };

type UnknownRecord = Record<string, unknown>;

const allowedCanvasIntentKinds = new Set([
  "create_material_node",
  "move_node",
  "create_pipe",
  "reconnect_pipe",
  "set_node_text",
  "set_node_name",
  "set_device_info",
  "unresolved_request",
]);

const disallowedCanvasIntentKinds = new Set([
  "delete_node",
  "delete_pipe",
  "patch_runtime_dataset",
  "set_runtime_dataset",
  "runtime_dataset",
  "set_binding_values",
  "binding_values",
  "raw_json_patch",
  "json_patch",
  "konva_mutation",
  "pinia_mutation",
  "react_state_mutation",
  "store_mutation",
]);

const unsafeRawFieldNames = new Set([
  "raw",
  "rawPrompt",
  "prompt",
  "sourceText",
  "rawSourceText",
  "rawProviderResponse",
  "rawResponse",
  "providerPayload",
  "reasoning",
  "chainOfThought",
  "authorization",
  "cookie",
  "cookies",
  "apiKey",
]);

function issue(params: {
  code: AgentValidationIssueCode;
  safeSummary: string;
  path?: string;
  expected?: string;
  received?: string;
}): AgentValidationIssue {
  return {
    code: params.code,
    severity: "error",
    safeSummary: params.safeSummary,
    path: params.path,
    expected: params.expected,
    received: params.received,
  };
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getString(record: UnknownRecord, key: string): string | undefined {
  const value = record[key];
  if (typeof value !== "string") return undefined;
  return value;
}

function parseOptionalNonEmptyString(
  record: UnknownRecord,
  key: string,
): string | AgentValidationIssue | undefined {
  if (record[key] === undefined) return undefined;
  const value = getString(record, key);
  if (value === undefined || value.trim().length === 0) {
    return issue({
      code: "invalid_intent_shape",
      path: key,
      expected: "non-empty string",
      received: typeof record[key],
      safeSummary: `Intent field "${key}" must be a non-empty string when provided.`,
    });
  }
  return value;
}

function requireNonEmptyString(record: UnknownRecord, key: string): string | AgentValidationIssue {
  const value = getString(record, key);
  if (value === undefined || value.trim().length === 0) {
    return issue({
      code: "invalid_intent_shape",
      path: key,
      expected: "non-empty string",
      received: typeof record[key],
      safeSummary: `Intent field "${key}" must be a non-empty string.`,
    });
  }
  return value;
}

function parsePoint(value: unknown, path: string): AgentWorldPoint | AgentValidationIssue {
  if (!isRecord(value)) {
    return issue({
      code: "invalid_intent_shape",
      path,
      expected: "world point object",
      received: typeof value,
      safeSummary: `Intent field "${path}" must be a world point.`,
    });
  }

  const x = value.x;
  const y = value.y;
  if (typeof x !== "number" || !Number.isFinite(x)) {
    return issue({
      code: "invalid_intent_shape",
      path: `${path}.x`,
      expected: "finite number",
      received: typeof x,
      safeSummary: `Intent field "${path}.x" must be a finite number.`,
    });
  }
  if (typeof y !== "number" || !Number.isFinite(y)) {
    return issue({
      code: "invalid_intent_shape",
      path: `${path}.y`,
      expected: "finite number",
      received: typeof y,
      safeSummary: `Intent field "${path}.y" must be a finite number.`,
    });
  }

  return { x, y };
}

function parsePoints(value: unknown, path: string): AgentWorldPoint[] | AgentValidationIssue {
  if (!Array.isArray(value)) {
    return issue({
      code: "invalid_intent_shape",
      path,
      expected: "array of world points",
      received: typeof value,
      safeSummary: `Intent field "${path}" must be an array of world points.`,
    });
  }
  if (value.length < 2) {
    return issue({
      code: "invalid_intent_shape",
      path,
      expected: "at least two world points",
      received: `${value.length}`,
      safeSummary: `Intent field "${path}" must contain at least two points.`,
    });
  }

  const points: AgentWorldPoint[] = [];
  for (const [index, item] of value.entries()) {
    const point = parsePoint(item, `${path}[${index}]`);
    if ("code" in point) return point;
    points.push(point);
  }
  return points;
}

function parseOptionalEndpointNodeIds(
  value: unknown,
  path: string,
): AgentPipeEndpointNodeIds | AgentValidationIssue | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) {
    return issue({
      code: "invalid_intent_shape",
      path,
      expected: "endpoint node id object",
      received: typeof value,
      safeSummary: `Intent field "${path}" must be an endpoint node id object.`,
    });
  }

  const result: AgentPipeEndpointNodeIds = {};
  for (const key of ["from", "to"] as const) {
    const raw = value[key];
    if (raw === undefined) continue;
    if (typeof raw !== "string" || raw.trim().length === 0) {
      return issue({
        code: "invalid_intent_shape",
        path: `${path}.${key}`,
        expected: "non-empty string",
        received: typeof raw,
        safeSummary: `Intent field "${path}.${key}" must be a non-empty node id.`,
      });
    }
    result[key] = raw;
  }
  return result;
}

function findUnsafeRawField(value: unknown, path = ""): string | null {
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      const match = findUnsafeRawField(item, `${path}[${index}]`);
      if (match) return match;
    }
    return null;
  }

  if (!isRecord(value)) return null;

  for (const [key, child] of Object.entries(value)) {
    const childPath = path.length > 0 ? `${path}.${key}` : key;
    if (unsafeRawFieldNames.has(key)) return childPath;
    const match = findUnsafeRawField(child, childPath);
    if (match) return match;
  }
  return null;
}

function parseCreateMaterialNode(record: UnknownRecord): CanvasIntent | AgentValidationIssue {
  const materialType = requireNonEmptyString(record, "materialType");
  if (typeof materialType !== "string") return materialType;
  const position = parsePoint(record.position, "position");
  if ("code" in position) return position;
  const clientRef = parseOptionalNonEmptyString(record, "clientRef");
  if (clientRef && typeof clientRef !== "string") return clientRef;
  return clientRef === undefined
    ? { kind: "create_material_node", materialType, position }
    : { kind: "create_material_node", materialType, position, clientRef };
}

function parseMoveNode(record: UnknownRecord): CanvasIntent | AgentValidationIssue {
  const nodeId = requireNonEmptyString(record, "nodeId");
  if (typeof nodeId !== "string") return nodeId;
  const position = parsePoint(record.position, "position");
  if ("code" in position) return position;
  return { kind: "move_node", nodeId, position };
}

function parseCreatePipe(record: UnknownRecord): CanvasIntent | AgentValidationIssue {
  const points = parsePoints(record.points, "points");
  if ("code" in points) return points;
  const endpointNodeIds = parseOptionalEndpointNodeIds(record.endpointNodeIds, "endpointNodeIds");
  if (endpointNodeIds && "code" in endpointNodeIds) return endpointNodeIds;
  return endpointNodeIds === undefined
    ? { kind: "create_pipe", points }
    : { kind: "create_pipe", points, endpointNodeIds };
}

function parseReconnectPipe(record: UnknownRecord): CanvasIntent | AgentValidationIssue {
  const pipeId = requireNonEmptyString(record, "pipeId");
  if (typeof pipeId !== "string") return pipeId;

  const rawPoints = record.points;
  const points = rawPoints === undefined ? undefined : parsePoints(rawPoints, "points");
  if (points && "code" in points) return points;
  const endpointNodeIds = parseOptionalEndpointNodeIds(record.endpointNodeIds, "endpointNodeIds");
  if (endpointNodeIds && "code" in endpointNodeIds) return endpointNodeIds;

  if (points === undefined && endpointNodeIds === undefined) {
    return issue({
      code: "invalid_intent_shape",
      path: "points",
      expected: "points or endpointNodeIds",
      received: "undefined",
      safeSummary: "Reconnect pipe intent must include points or endpoint node ids.",
    });
  }

  return {
    kind: "reconnect_pipe",
    pipeId,
    ...(points === undefined ? {} : { points }),
    ...(endpointNodeIds === undefined ? {} : { endpointNodeIds }),
  };
}

function parseSetNodeText(record: UnknownRecord): CanvasIntent | AgentValidationIssue {
  const nodeId = requireNonEmptyString(record, "nodeId");
  if (typeof nodeId !== "string") return nodeId;
  const text = getString(record, "text");
  if (text === undefined) {
    return issue({
      code: "invalid_intent_shape",
      path: "text",
      expected: "string",
      received: typeof record.text,
      safeSummary: "Set node text intent must include string text.",
    });
  }
  return { kind: "set_node_text", nodeId, text };
}

function parseSetNodeName(record: UnknownRecord): CanvasIntent | AgentValidationIssue {
  const nodeId = requireNonEmptyString(record, "nodeId");
  if (typeof nodeId !== "string") return nodeId;
  const name = getString(record, "name");
  if (name === undefined) {
    return issue({
      code: "invalid_intent_shape",
      path: "name",
      expected: "string",
      received: typeof record.name,
      safeSummary: "Set node name intent must include string name.",
    });
  }
  return { kind: "set_node_name", nodeId, name };
}

function parseSetDeviceInfo(record: UnknownRecord): CanvasIntent | AgentValidationIssue {
  const nodeId = requireNonEmptyString(record, "nodeId");
  if (typeof nodeId !== "string") return nodeId;
  const deviceId = getString(record, "deviceId");
  const deviceName = getString(record, "deviceName");
  if (deviceId === undefined || deviceName === undefined) {
    return issue({
      code: "invalid_intent_shape",
      path: deviceId === undefined ? "deviceId" : "deviceName",
      expected: "string",
      received: deviceId === undefined ? typeof record.deviceId : typeof record.deviceName,
      safeSummary: "Set device info intent must include string device id and device name.",
    });
  }
  return { kind: "set_device_info", nodeId, deviceId, deviceName };
}

function parseUnresolvedRequest(record: UnknownRecord): CanvasIntent | AgentValidationIssue {
  const unsafeRawField = findUnsafeRawField(record);
  if (unsafeRawField) {
    return issue({
      code: "unsafe_raw_field",
      path: unsafeRawField,
      safeSummary: `Unresolved requests cannot carry raw field "${unsafeRawField}".`,
    });
  }

  const code = requireNonEmptyString(record, "code");
  if (typeof code !== "string") return code;
  const safeSummary = requireNonEmptyString(record, "safeSummary");
  if (typeof safeSummary !== "string") return safeSummary;
  return { kind: "unresolved_request", code, safeSummary };
}

export function validateCanvasIntentCandidate(input: unknown): ValidateCanvasIntentCandidateResult {
  if (!isRecord(input)) {
    return {
      ok: false,
      issues: [
        issue({
          code: "invalid_intent_shape",
          expected: "object",
          received: typeof input,
          safeSummary: "Candidate intent must be an object.",
        }),
      ],
    };
  }

  const kind = getString(input, "kind");
  if (kind === undefined || kind.trim().length === 0) {
    return {
      ok: false,
      issues: [
        issue({
          code: "invalid_intent_shape",
          path: "kind",
          expected: "non-empty string",
          received: typeof input.kind,
          safeSummary: "Candidate intent kind must be a non-empty string.",
        }),
      ],
    };
  }

  if (disallowedCanvasIntentKinds.has(kind)) {
    return {
      ok: false,
      issues: [
        issue({
          code: "intent_not_allowed",
          path: "kind",
          expected: "v1 safe canvas intent",
          received: kind,
          safeSummary: `Intent kind "${kind}" is not allowed in the v1 agent action surface.`,
        }),
      ],
    };
  }

  if (!allowedCanvasIntentKinds.has(kind)) {
    return {
      ok: false,
      issues: [
        issue({
          code: "unknown_intent_kind",
          path: "kind",
          expected: "known v1 canvas intent kind",
          received: kind,
          safeSummary: `Intent kind "${kind}" is unknown.`,
        }),
      ],
    };
  }

  let parsed: CanvasIntent | AgentValidationIssue;
  switch (kind) {
    case "create_material_node":
      parsed = parseCreateMaterialNode(input);
      break;
    case "move_node":
      parsed = parseMoveNode(input);
      break;
    case "create_pipe":
      parsed = parseCreatePipe(input);
      break;
    case "reconnect_pipe":
      parsed = parseReconnectPipe(input);
      break;
    case "set_node_text":
      parsed = parseSetNodeText(input);
      break;
    case "set_node_name":
      parsed = parseSetNodeName(input);
      break;
    case "set_device_info":
      parsed = parseSetDeviceInfo(input);
      break;
    default:
      parsed = parseUnresolvedRequest(input);
      break;
  }

  if ("severity" in parsed) return { ok: false, issues: [parsed] };
  return { ok: true, value: parsed };
}
