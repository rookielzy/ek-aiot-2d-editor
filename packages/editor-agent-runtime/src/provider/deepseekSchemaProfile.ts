export type DeepSeekSchemaMode = "json" | "strict_tool";

export const DEEPSEEK_STRICT_TOOL_NAME = "submit_canvas_proposal";

export interface DeepSeekJsonObjectResponseFormat {
  type: "json_object";
}

export interface DeepSeekStrictToolDefinition {
  type: "function";
  function: {
    name: typeof DEEPSEEK_STRICT_TOOL_NAME;
    description: string;
    strict: true;
    parameters: unknown;
  };
}

export interface DeepSeekSchemaProfile {
  mode: DeepSeekSchemaMode;
  systemInstruction: string;
  responseFormat?: DeepSeekJsonObjectResponseFormat;
  tool?: DeepSeekStrictToolDefinition;
}

export interface CreateDeepSeekSchemaProfileOptions {
  mode?: DeepSeekSchemaMode;
  strictSchema?: unknown;
}

export type ValidateDeepSeekStrictSchemaResult =
  | { ok: true }
  | { ok: false; code: "unsupported_strict_schema" };

type JsonRecord = Record<string, unknown>;

const jsonOnlySystemInstruction = [
  "Return only one JSON object for the canvas proposal envelope.",
  "Do not include Markdown, prose, reasoning, or fields outside candidateIntents and unresolved.",
  'Example: {"candidateIntents":[],"unresolved":[]}.',
  "Allowed candidate intent kinds are create_material_node, move_node, create_pipe, reconnect_pipe, set_node_text, set_node_name, set_device_info, and unresolved_request.",
  "For create_material_node, use a materialType from context.materials and world-coordinate position inside context.target when applicable.",
  "For edits or moves, use nodeId only from context.writableNodes; never change context.readonlyNodes.",
  "For reconnect_pipe, use pipeId only from writable context.affectedPipes; use world-coordinate points and context IDs for pipe endpoints.",
  "When required scope or context is unavailable, add an unresolved entry with code and safeSummary instead of guessing.",
].join(" ");

const strictToolSystemInstruction = [
  "Call the selected tool exactly once with the canvas proposal envelope.",
  "Supply every required tool field and use neutral placeholders for fields irrelevant to the selected kind.",
  "Do not include prose or reasoning outside the tool arguments.",
].join(" ");

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function objectSchema(properties: JsonRecord): JsonRecord {
  return {
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  };
}

function arraySchema(items: JsonRecord): JsonRecord {
  return { type: "array", items };
}

function stringSchema(): JsonRecord {
  return { type: "string" };
}

function numberSchema(): JsonRecord {
  return { type: "number" };
}

function createDefaultStrictSchema(): JsonRecord {
  const point = objectSchema({ x: numberSchema(), y: numberSchema() });
  const endpointNodeIds = objectSchema({ from: stringSchema(), to: stringSchema() });
  const candidate = objectSchema({
    kind: {
      type: "string",
      enum: [
        "create_material_node",
        "move_node",
        "create_pipe",
        "reconnect_pipe",
        "set_node_text",
        "set_node_name",
        "set_device_info",
        "unresolved_request",
      ],
    },
    materialType: stringSchema(),
    position: point,
    clientRef: stringSchema(),
    nodeId: stringSchema(),
    points: arraySchema(point),
    endpointNodeIds,
    pipeId: stringSchema(),
    text: stringSchema(),
    name: stringSchema(),
    deviceId: stringSchema(),
    deviceName: stringSchema(),
    code: stringSchema(),
    safeSummary: stringSchema(),
  });
  const unresolved = objectSchema({ code: stringSchema(), safeSummary: stringSchema() });

  return objectSchema({
    candidateIntents: arraySchema(candidate),
    unresolved: arraySchema(unresolved),
  });
}

function hasSupportedKeys(value: JsonRecord, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

function hasRequiredProperties(value: JsonRecord, properties: JsonRecord): boolean {
  if (!Array.isArray(value.required)) return false;
  if (!value.required.every((key) => typeof key === "string")) return false;
  const required = new Set(value.required);
  const propertyNames = Object.keys(properties);
  return required.size === propertyNames.length && propertyNames.every((key) => required.has(key));
}

function isValidEnum(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        typeof item === "string" ||
        typeof item === "number" ||
        typeof item === "boolean" ||
        item === null,
    )
  );
}

function isSupportedSchema(value: unknown): boolean {
  if (!isRecord(value) || typeof value.type !== "string") return false;

  switch (value.type) {
    case "object": {
      if (
        !hasSupportedKeys(value, [
          "type",
          "description",
          "properties",
          "required",
          "additionalProperties",
        ])
      ) {
        return false;
      }
      if (!isRecord(value.properties) || value.additionalProperties !== false) return false;
      if (!hasRequiredProperties(value, value.properties)) return false;
      return Object.values(value.properties).every((property) => isSupportedSchema(property));
    }
    case "array":
      return (
        hasSupportedKeys(value, ["type", "description", "items"]) &&
        Object.hasOwn(value, "items") &&
        isSupportedSchema(value.items)
      );
    case "string":
    case "number":
    case "integer":
    case "boolean":
    case "null":
      return (
        hasSupportedKeys(value, ["type", "description", "enum"]) &&
        (value.enum === undefined || isValidEnum(value.enum))
      );
    default:
      return false;
  }
}

export function validateDeepSeekStrictSchema(schema: unknown): ValidateDeepSeekStrictSchemaResult {
  return isSupportedSchema(schema)
    ? { ok: true }
    : { ok: false, code: "unsupported_strict_schema" };
}

export function createDeepSeekSchemaProfile(
  options: CreateDeepSeekSchemaProfileOptions = {},
): DeepSeekSchemaProfile {
  const mode = options.mode ?? "json";
  if (mode === "json") {
    return {
      mode,
      systemInstruction: jsonOnlySystemInstruction,
      responseFormat: { type: "json_object" },
    };
  }

  return {
    mode,
    systemInstruction: strictToolSystemInstruction,
    tool: {
      type: "function",
      function: {
        name: DEEPSEEK_STRICT_TOOL_NAME,
        description: "Submit candidate canvas intents and unresolved requests.",
        strict: true,
        parameters: options.strictSchema ?? createDefaultStrictSchema(),
      },
    },
  };
}
