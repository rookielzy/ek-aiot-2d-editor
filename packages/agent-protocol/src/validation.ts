import Ajv, { type ErrorObject } from "ajv";
import addFormats from "ajv-formats";

import {
  AGENT_PROTOCOL_V1,
  AGENT_PROTOCOL_V2,
  activeContentSnapshotSchema,
  agentCapabilitiesSchema,
  agentCapabilitiesV1Schema,
  agentCommandAcceptanceSchema,
  agentCommandSchema,
  agentEventSubscriptionRequestSchema,
  agentEventSchema,
  agentEditorToolCallSchema,
  agentEditorToolResultSchema,
  agentPlanToolCallSchema,
  canvasUnderlaySummarySchema,
  contentDeltaSchema,
  type AgentCapabilities,
  type AgentCapabilitiesV1,
  type AgentCommand,
  type AgentCommandV1,
  type AgentCommandV2,
  type AgentCommandAcceptance,
  type AgentEventSubscriptionRequest,
  type AgentEvent,
  type AgentEventV1,
  type AgentEventV2,
  type AgentEditorToolCall,
  type AgentEditorToolCallV4,
  type AgentEditorToolCallV5,
  type AgentEditorToolCallV6,
  type AgentEditorToolCallV7,
  type AgentEditorToolCallV8,
  type AgentEditorToolCallV9,
  type AgentEditorToolResult,
  type AgentEditorToolResultV4,
  type AgentEditorToolResultV5,
  type AgentEditorToolResultV6,
  type AgentEditorToolResultV7,
  type AgentEditorToolResultV8,
  type AgentEditorToolResultV9,
  type AgentPlanToolCall,
  type AgentStreamItem,
  type AgentStreamItemV1,
  type AgentStreamItemV2,
  type CanvasUnderlaySummary,
} from "./schemas.js";

type SchemaValidator = {
  (candidate: unknown): boolean;
  errors?: ErrorObject[] | null;
};

const ajv = new Ajv({ allErrors: true, strict: true });
addFormats(ajv, ["date-time"]);

function createLazyValidator(schema: object): () => SchemaValidator {
  let compiled: SchemaValidator | undefined;
  return () => {
    compiled ??= ajv.compile(schema);
    return compiled;
  };
}

function createProtocolVersionValidator(
  protocolVersion: typeof AGENT_PROTOCOL_V1 | typeof AGENT_PROTOCOL_V2,
): () => SchemaValidator {
  return createLazyValidator({
    type: "object",
    properties: { protocolVersion: { const: protocolVersion } },
    required: ["protocolVersion"],
  });
}

function readDiscriminatorValues(
  branch: object,
  discriminatorKey: string,
): readonly string[] | null {
  const properties = (branch as { properties?: Record<string, unknown> }).properties;
  if (!properties || typeof properties !== "object") return null;
  const field = properties[discriminatorKey];
  if (!field || typeof field !== "object") return null;
  const record = field as { const?: unknown; enum?: unknown };
  if (typeof record.const === "string") return [record.const];
  if (
    Array.isArray(record.enum) &&
    record.enum.length > 0 &&
    record.enum.every((item): item is string => typeof item === "string")
  ) {
    return record.enum;
  }
  return null;
}

function flattenAnyOfBranches(branches: readonly object[]): object[] {
  const flattened: object[] = [];
  for (const branch of branches) {
    const record = branch as { anyOf?: unknown };
    const keys = Object.keys(branch);
    if (keys.length === 1 && keys[0] === "anyOf" && Array.isArray(record.anyOf)) {
      flattened.push(...flattenAnyOfBranches(record.anyOf as readonly object[]));
    } else {
      flattened.push(branch);
    }
  }
  return flattened;
}

function createDiscriminatedAnyOfValidator(
  branches: readonly object[],
  discriminatorKey: string,
): SchemaValidator {
  const branchesByDiscriminator = new Map<string, Array<() => SchemaValidator>>();
  for (const branch of flattenAnyOfBranches(branches)) {
    const values = readDiscriminatorValues(branch, discriminatorKey);
    if (!values) {
      throw new Error(
        `Discriminated union branch is missing string discriminator "${discriminatorKey}".`,
      );
    }
    const lazyBranch = createLazyValidator(branch);
    for (const value of values) {
      const existing = branchesByDiscriminator.get(value);
      if (existing) existing.push(lazyBranch);
      else branchesByDiscriminator.set(value, [lazyBranch]);
    }
  }

  const getEnvelopeValidator = createLazyValidator({
    type: "object",
    properties: {
      [discriminatorKey]: { enum: [...branchesByDiscriminator.keys()] },
    },
    required: [discriminatorKey],
  });

  const validate: SchemaValidator = (candidate: unknown): boolean => {
    validate.errors = null;
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
      const envelope = getEnvelopeValidator();
      envelope(candidate);
      validate.errors = envelope.errors ? [...envelope.errors] : [];
      return false;
    }
    const key = (candidate as Record<string, unknown>)[discriminatorKey];
    const matchingBranches = typeof key === "string" ? branchesByDiscriminator.get(key) : undefined;
    if (!matchingBranches) {
      const envelope = getEnvelopeValidator();
      envelope(candidate);
      validate.errors = envelope.errors ? [...envelope.errors] : [];
      return false;
    }
    const errors: ErrorObject[] = [];
    for (const getBranchValidator of matchingBranches) {
      const branchValidator = getBranchValidator();
      if (branchValidator(candidate)) {
        validate.errors = null;
        return true;
      }
      if (branchValidator.errors) errors.push(...branchValidator.errors);
    }
    validate.errors = errors;
    return false;
  };
  return validate;
}

const getCapabilitiesValidator = createLazyValidator(agentCapabilitiesSchema);
const getCapabilitiesV1Validator = createLazyValidator(agentCapabilitiesV1Schema);
const getCommandAcceptanceValidator = createLazyValidator(agentCommandAcceptanceSchema);
const getEventSubscriptionRequestValidator = createLazyValidator(
  agentEventSubscriptionRequestSchema,
);
const getContentDeltaValidator = createLazyValidator(contentDeltaSchema);
const getActiveContentSnapshotValidator = createLazyValidator(activeContentSnapshotSchema);
const getStreamItemEnvelopeValidator = createLazyValidator({
  type: "object",
  properties: {
    streamItemType: { enum: ["event", "content_delta", "active_content_snapshot"] },
  },
  required: ["streamItemType"],
});
const getProtocolV1Validator = createProtocolVersionValidator(AGENT_PROTOCOL_V1);
const getProtocolV2Validator = createProtocolVersionValidator(AGENT_PROTOCOL_V2);
const getCanvasUnderlaySummaryValidator = createLazyValidator(canvasUnderlaySummarySchema);

const validateCommand = createDiscriminatedAnyOfValidator(agentCommandSchema.anyOf, "commandType");
const validateEvent = createDiscriminatedAnyOfValidator(agentEventSchema.anyOf, "eventType");
const validateEditorToolCall = createDiscriminatedAnyOfValidator(
  agentEditorToolCallSchema.anyOf,
  "name",
);
const validateEditorToolResult = createDiscriminatedAnyOfValidator(
  agentEditorToolResultSchema.anyOf,
  "name",
);
const validatePlanToolCall = createDiscriminatedAnyOfValidator(
  agentPlanToolCallSchema.anyOf,
  "name",
);

const validateStreamItem: SchemaValidator = (candidate: unknown): boolean => {
  validateStreamItem.errors = null;
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    const envelope = getStreamItemEnvelopeValidator();
    envelope(candidate);
    validateStreamItem.errors = envelope.errors ? [...envelope.errors] : [];
    return false;
  }
  const streamItemType = (candidate as Record<string, unknown>).streamItemType;
  const delegate =
    streamItemType === "event"
      ? validateEvent
      : streamItemType === "content_delta"
        ? getContentDeltaValidator()
        : streamItemType === "active_content_snapshot"
          ? getActiveContentSnapshotValidator()
          : undefined;
  if (!delegate) {
    const envelope = getStreamItemEnvelopeValidator();
    envelope(candidate);
    validateStreamItem.errors = envelope.errors ? [...envelope.errors] : [];
    return false;
  }
  if (delegate(candidate)) {
    validateStreamItem.errors = null;
    return true;
  }
  validateStreamItem.errors = delegate.errors ? [...delegate.errors] : [];
  return false;
};

export class AgentProtocolValidationError extends Error {
  readonly errors: readonly ErrorObject[];

  constructor(label: string, errors: readonly ErrorObject[]) {
    super(`${label} is invalid: ${ajv.errorsText([...errors])}`);
    this.name = "AgentProtocolValidationError";
    this.errors = errors;
  }
}

function parseWithSchema<T>(value: unknown, label: string, validate: SchemaValidator): T {
  if (!validate(value)) {
    throw new AgentProtocolValidationError(label, validate.errors ?? []);
  }
  return value as T;
}

function parseWithProtocolVersion<T>(
  value: unknown,
  label: string,
  getVersionValidator: () => SchemaValidator,
  validate: SchemaValidator,
): T {
  const validateVersion = getVersionValidator();
  if (!validateVersion(value)) {
    throw new AgentProtocolValidationError(label, validateVersion.errors ?? []);
  }
  return parseWithSchema(value, label, validate);
}

export function parseAgentCapabilities(value: unknown): AgentCapabilities {
  return parseWithSchema(value, "Agent capabilities", getCapabilitiesValidator());
}

export function parseAgentCapabilitiesV1(value: unknown): AgentCapabilitiesV1 {
  return parseWithSchema(value, "Agent capabilities v1", getCapabilitiesV1Validator());
}

export function parseAgentCommand(value: unknown): AgentCommand {
  return parseWithSchema(value, "Agent command", validateCommand);
}

export function parseAgentCommandV1(value: unknown): AgentCommandV1 {
  return parseWithProtocolVersion(
    value,
    "Agent command v1",
    getProtocolV1Validator,
    validateCommand,
  );
}

export function parseAgentCommandV2(value: unknown): AgentCommandV2 {
  return parseWithProtocolVersion(
    value,
    "Agent command v2",
    getProtocolV2Validator,
    validateCommand,
  );
}

export function parseAgentCommandAcceptance(value: unknown): AgentCommandAcceptance {
  return parseWithSchema(value, "Agent command acceptance", getCommandAcceptanceValidator());
}

export function parseAgentEventSubscriptionRequest(value: unknown): AgentEventSubscriptionRequest {
  return parseWithSchema(
    value,
    "Agent event subscription request",
    getEventSubscriptionRequestValidator(),
  );
}

export function parseAgentEvent(value: unknown): AgentEvent {
  return parseWithSchema(value, "Agent event", validateEvent);
}

export function parseAgentEventV1(value: unknown): AgentEventV1 {
  return parseWithProtocolVersion(value, "Agent event v1", getProtocolV1Validator, validateEvent);
}

export function parseAgentEventV2(value: unknown): AgentEventV2 {
  return parseWithProtocolVersion(value, "Agent event v2", getProtocolV2Validator, validateEvent);
}

export function parseAgentEditorToolCall(value: unknown): AgentEditorToolCall {
  return parseWithSchema(value, "Agent editor tool call", validateEditorToolCall);
}

export function parseAgentEditorToolResult(value: unknown): AgentEditorToolResult {
  return parseWithSchema(value, "Agent editor tool result", validateEditorToolResult);
}

export function parseAgentEditorToolCallV4(value: unknown): AgentEditorToolCallV4 {
  return parseWithSchema(value, "Agent editor tool call v4", validateEditorToolCall);
}

export function parseAgentEditorToolResultV4(value: unknown): AgentEditorToolResultV4 {
  return parseWithSchema(value, "Agent editor tool result v4", validateEditorToolResult);
}

export function parseAgentEditorToolCallV5(value: unknown): AgentEditorToolCallV5 {
  return parseWithSchema(value, "Agent editor tool call v5", validateEditorToolCall);
}

export function parseAgentEditorToolResultV5(value: unknown): AgentEditorToolResultV5 {
  return parseWithSchema(value, "Agent editor tool result v5", validateEditorToolResult);
}

export function parseAgentEditorToolCallV6(value: unknown): AgentEditorToolCallV6 {
  return parseWithSchema(value, "Agent editor tool call v6", validateEditorToolCall);
}

export function parseAgentEditorToolResultV6(value: unknown): AgentEditorToolResultV6 {
  return parseWithSchema(value, "Agent editor tool result v6", validateEditorToolResult);
}

export function parseAgentEditorToolCallV7(value: unknown): AgentEditorToolCallV7 {
  return parseWithSchema(value, "Agent editor tool call v7", validateEditorToolCall);
}

export function parseAgentEditorToolResultV7(value: unknown): AgentEditorToolResultV7 {
  return parseWithSchema(value, "Agent editor tool result v7", validateEditorToolResult);
}

export function parseAgentEditorToolCallV8(value: unknown): AgentEditorToolCallV8 {
  return parseWithSchema(value, "Agent editor tool call v8", validateEditorToolCall);
}

export function parseAgentEditorToolResultV8(value: unknown): AgentEditorToolResultV8 {
  return parseWithSchema(value, "Agent editor tool result v8", validateEditorToolResult);
}

export function parseAgentEditorToolCallV9(value: unknown): AgentEditorToolCallV9 {
  return parseWithSchema(value, "Agent editor tool call v9", validateEditorToolCall);
}

export function parseAgentEditorToolResultV9(value: unknown): AgentEditorToolResultV9 {
  return parseWithSchema(value, "Agent editor tool result v9", validateEditorToolResult);
}

export function parseAgentPlanToolCall(value: unknown): AgentPlanToolCall {
  return parseWithSchema(value, "Agent plan tool call", validatePlanToolCall);
}

export function parseAgentStreamItem(value: unknown): AgentStreamItem {
  return parseWithSchema(value, "Agent stream item", validateStreamItem);
}

export function parseAgentStreamItemV1(value: unknown): AgentStreamItemV1 {
  return parseWithProtocolVersion(
    value,
    "Agent stream item v1",
    getProtocolV1Validator,
    validateStreamItem,
  );
}

export function parseAgentStreamItemV2(value: unknown): AgentStreamItemV2 {
  return parseWithProtocolVersion(
    value,
    "Agent stream item v2",
    getProtocolV2Validator,
    validateStreamItem,
  );
}

export function parseCanvasUnderlaySummary(value: unknown): CanvasUnderlaySummary {
  return parseWithSchema(value, "Canvas underlay summary", getCanvasUnderlaySummaryValidator());
}

export function projectCanvasUnderlaySummary(value: unknown): CanvasUnderlaySummary | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const candidate = value as Record<string, unknown>;
  const projected = {
    kind: candidate.kind,
    width: candidate.width,
    height: candidate.height,
    page: candidate.page,
    visible: candidate.visible,
  };
  return getCanvasUnderlaySummaryValidator()(projected)
    ? (projected as CanvasUnderlaySummary)
    : null;
}
