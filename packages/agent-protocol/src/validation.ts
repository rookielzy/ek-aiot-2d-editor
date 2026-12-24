import Ajv, { type ErrorObject } from "ajv";
import addFormats from "ajv-formats";

import {
  agentCapabilitiesSchema,
  agentCapabilitiesV1Schema,
  agentCommandAcceptanceSchema,
  agentCommandSchema,
  agentCommandV1Schema,
  agentCommandV2Schema,
  agentEventSubscriptionRequestSchema,
  agentEventSchema,
  agentEventV1Schema,
  agentEventV2Schema,
  agentEditorToolCallSchema,
  agentEditorToolCallV4Schema,
  agentEditorToolCallV5Schema,
  agentEditorToolCallV6Schema,
  agentEditorToolCallV7Schema,
  agentEditorToolCallV8Schema,
  agentEditorToolCallV9Schema,
  agentEditorToolResultSchema,
  agentEditorToolResultV4Schema,
  agentEditorToolResultV5Schema,
  agentEditorToolResultV6Schema,
  agentEditorToolResultV7Schema,
  agentEditorToolResultV8Schema,
  agentEditorToolResultV9Schema,
  agentPlanToolCallSchema,
  agentStreamItemSchema,
  agentStreamItemV1Schema,
  agentStreamItemV2Schema,
  canvasUnderlaySummarySchema,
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

const ajv = new Ajv({ allErrors: true, strict: true });
addFormats(ajv, ["date-time"]);
const validateCapabilities = ajv.compile(agentCapabilitiesSchema);
const validateCapabilitiesV1 = ajv.compile(agentCapabilitiesV1Schema);
const validateCommandAcceptance = ajv.compile(agentCommandAcceptanceSchema);
const validateCommand = ajv.compile(agentCommandSchema);
const validateCommandV1 = ajv.compile(agentCommandV1Schema);
const validateCommandV2 = ajv.compile(agentCommandV2Schema);
const validateEventSubscriptionRequest = ajv.compile(agentEventSubscriptionRequestSchema);
const validateEvent = ajv.compile(agentEventSchema);
const validateEventV1 = ajv.compile(agentEventV1Schema);
const validateEventV2 = ajv.compile(agentEventV2Schema);
const validateEditorToolCall = ajv.compile(agentEditorToolCallSchema);
const validateEditorToolResult = ajv.compile(agentEditorToolResultSchema);
const validateEditorToolCallV4 = ajv.compile(agentEditorToolCallV4Schema);
const validateEditorToolResultV4 = ajv.compile(agentEditorToolResultV4Schema);
const validateEditorToolCallV5 = ajv.compile(agentEditorToolCallV5Schema);
const validateEditorToolResultV5 = ajv.compile(agentEditorToolResultV5Schema);
const validateEditorToolCallV6 = ajv.compile(agentEditorToolCallV6Schema);
const validateEditorToolResultV6 = ajv.compile(agentEditorToolResultV6Schema);
const validateEditorToolCallV7 = ajv.compile(agentEditorToolCallV7Schema);
const validateEditorToolResultV7 = ajv.compile(agentEditorToolResultV7Schema);
const validateEditorToolCallV8 = ajv.compile(agentEditorToolCallV8Schema);
const validateEditorToolResultV8 = ajv.compile(agentEditorToolResultV8Schema);
const validateEditorToolCallV9 = ajv.compile(agentEditorToolCallV9Schema);
const validateEditorToolResultV9 = ajv.compile(agentEditorToolResultV9Schema);
const validatePlanToolCall = ajv.compile(agentPlanToolCallSchema);
const validateStreamItem = ajv.compile(agentStreamItemSchema);
const validateStreamItemV1 = ajv.compile(agentStreamItemV1Schema);
const validateStreamItemV2 = ajv.compile(agentStreamItemV2Schema);
const validateCanvasUnderlaySummary = ajv.compile(canvasUnderlaySummarySchema);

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

export function parseAgentCapabilitiesV1(value: unknown): AgentCapabilitiesV1 {
  return parseWithSchema(value, "Agent capabilities v1", validateCapabilitiesV1);
}

export function parseAgentCommand(value: unknown): AgentCommand {
  return parseWithSchema(value, "Agent command", validateCommand);
}

export function parseAgentCommandV1(value: unknown): AgentCommandV1 {
  return parseWithSchema(value, "Agent command v1", validateCommandV1);
}

export function parseAgentCommandV2(value: unknown): AgentCommandV2 {
  return parseWithSchema(value, "Agent command v2", validateCommandV2);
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

export function parseAgentEventV1(value: unknown): AgentEventV1 {
  return parseWithSchema(value, "Agent event v1", validateEventV1);
}

export function parseAgentEventV2(value: unknown): AgentEventV2 {
  return parseWithSchema(value, "Agent event v2", validateEventV2);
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

export function parseAgentEditorToolCallV5(value: unknown): AgentEditorToolCallV5 {
  return parseWithSchema(value, "Agent editor tool call v5", validateEditorToolCallV5);
}

export function parseAgentEditorToolResultV5(value: unknown): AgentEditorToolResultV5 {
  return parseWithSchema(value, "Agent editor tool result v5", validateEditorToolResultV5);
}

export function parseAgentEditorToolCallV6(value: unknown): AgentEditorToolCallV6 {
  return parseWithSchema(value, "Agent editor tool call v6", validateEditorToolCallV6);
}

export function parseAgentEditorToolResultV6(value: unknown): AgentEditorToolResultV6 {
  return parseWithSchema(value, "Agent editor tool result v6", validateEditorToolResultV6);
}

export function parseAgentEditorToolCallV7(value: unknown): AgentEditorToolCallV7 {
  return parseWithSchema(value, "Agent editor tool call v7", validateEditorToolCallV7);
}

export function parseAgentEditorToolResultV7(value: unknown): AgentEditorToolResultV7 {
  return parseWithSchema(value, "Agent editor tool result v7", validateEditorToolResultV7);
}

export function parseAgentEditorToolCallV8(value: unknown): AgentEditorToolCallV8 {
  return parseWithSchema(value, "Agent editor tool call v8", validateEditorToolCallV8);
}

export function parseAgentEditorToolResultV8(value: unknown): AgentEditorToolResultV8 {
  return parseWithSchema(value, "Agent editor tool result v8", validateEditorToolResultV8);
}

export function parseAgentEditorToolCallV9(value: unknown): AgentEditorToolCallV9 {
  return parseWithSchema(value, "Agent editor tool call v9", validateEditorToolCallV9);
}

export function parseAgentEditorToolResultV9(value: unknown): AgentEditorToolResultV9 {
  return parseWithSchema(value, "Agent editor tool result v9", validateEditorToolResultV9);
}

export function parseAgentPlanToolCall(value: unknown): AgentPlanToolCall {
  return parseWithSchema(value, "Agent plan tool call", validatePlanToolCall);
}

export function parseAgentStreamItem(value: unknown): AgentStreamItem {
  return parseWithSchema(value, "Agent stream item", validateStreamItem);
}

export function parseAgentStreamItemV1(value: unknown): AgentStreamItemV1 {
  return parseWithSchema(value, "Agent stream item v1", validateStreamItemV1);
}

export function parseAgentStreamItemV2(value: unknown): AgentStreamItemV2 {
  return parseWithSchema(value, "Agent stream item v2", validateStreamItemV2);
}

export function parseCanvasUnderlaySummary(value: unknown): CanvasUnderlaySummary {
  return parseWithSchema(value, "Canvas underlay summary", validateCanvasUnderlaySummary);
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
  return validateCanvasUnderlaySummary(projected) ? (projected as CanvasUnderlaySummary) : null;
}
