import Ajv, { type ErrorObject } from "ajv";
import addFormats from "ajv-formats";

import {
  agentCapabilitiesSchema,
  agentCommandAcceptanceSchema,
  agentCommandSchema,
  agentEventSubscriptionRequestSchema,
  agentEventSchema,
  agentEditorToolCallSchema,
  agentEditorToolResultSchema,
  agentPlanToolCallSchema,
  agentStreamItemSchema,
  type AgentCapabilities,
  type AgentCommand,
  type AgentCommandAcceptance,
  type AgentEventSubscriptionRequest,
  type AgentEvent,
  type AgentEditorToolCall,
  type AgentEditorToolResult,
  type AgentPlanToolCall,
  type AgentStreamItem,
} from "./schemas.js";
import {
  agentEditorToolCallV4Schema,
  agentEditorToolResultV4Schema,
  type AgentEditorToolCallV4,
  type AgentEditorToolResultV4,
} from "./topology-schemas.js";

const ajv = new Ajv({ allErrors: true, strict: true });
addFormats(ajv, ["date-time"]);
const validateCapabilities = ajv.compile(agentCapabilitiesSchema);
const validateCommandAcceptance = ajv.compile(agentCommandAcceptanceSchema);
const validateCommand = ajv.compile(agentCommandSchema);
const validateEventSubscriptionRequest = ajv.compile(agentEventSubscriptionRequestSchema);
const validateEvent = ajv.compile(agentEventSchema);
const validateEditorToolCall = ajv.compile(agentEditorToolCallSchema);
const validateEditorToolResult = ajv.compile(agentEditorToolResultSchema);
const validateEditorToolCallV4 = ajv.compile(agentEditorToolCallV4Schema);
const validateEditorToolResultV4 = ajv.compile(agentEditorToolResultV4Schema);
const validatePlanToolCall = ajv.compile(agentPlanToolCallSchema);
const validateStreamItem = ajv.compile(agentStreamItemSchema);

export class AgentProtocolValidationError extends Error {
  readonly errors: readonly ErrorObject[];

  constructor(label: string, errors: readonly ErrorObject[]) {
    super(`${label} is invalid: ${ajv.errorsText([...errors])}`);
    this.name = "AgentProtocolValidationError";
    this.errors = errors;
  }
}

function parseWithSchema<T>(
  value: unknown,
  label: string,
  validate: { (candidate: unknown): boolean; errors?: ErrorObject[] | null },
): T {
  if (!validate(value)) {
    throw new AgentProtocolValidationError(label, validate.errors ?? []);
  }
  return value as T;
}

export function parseAgentCapabilities(value: unknown): AgentCapabilities {
  return parseWithSchema(value, "Agent capabilities", validateCapabilities);
}

export function parseAgentCommand(value: unknown): AgentCommand {
  return parseWithSchema(value, "Agent command", validateCommand);
}

export function parseAgentCommandAcceptance(value: unknown): AgentCommandAcceptance {
  return parseWithSchema(value, "Agent command acceptance", validateCommandAcceptance);
}

export function parseAgentEventSubscriptionRequest(value: unknown): AgentEventSubscriptionRequest {
  return parseWithSchema(
    value,
    "Agent event subscription request",
    validateEventSubscriptionRequest,
  );
}

export function parseAgentEvent(value: unknown): AgentEvent {
  return parseWithSchema(value, "Agent event", validateEvent);
}

export function parseAgentEditorToolCall(value: unknown): AgentEditorToolCall {
  return parseWithSchema(value, "Agent editor tool call", validateEditorToolCall);
}

export function parseAgentEditorToolResult(value: unknown): AgentEditorToolResult {
  return parseWithSchema(value, "Agent editor tool result", validateEditorToolResult);
}

export function parseAgentEditorToolCallV4(value: unknown): AgentEditorToolCallV4 {
  return parseWithSchema(value, "Agent editor tool call v4", validateEditorToolCallV4);
}

export function parseAgentEditorToolResultV4(value: unknown): AgentEditorToolResultV4 {
  return parseWithSchema(value, "Agent editor tool result v4", validateEditorToolResultV4);
}

export function parseAgentPlanToolCall(value: unknown): AgentPlanToolCall {
  return parseWithSchema(value, "Agent plan tool call", validatePlanToolCall);
}

export function parseAgentStreamItem(value: unknown): AgentStreamItem {
  return parseWithSchema(value, "Agent stream item", validateStreamItem);
}
