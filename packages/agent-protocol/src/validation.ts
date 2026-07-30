import Ajv, { type ErrorObject } from "ajv";
import addFormats from "ajv-formats";

import {
  agentCapabilitiesSchema,
  agentCommandSchema,
  agentStreamItemSchema,
  type AgentCapabilities,
  type AgentCommand,
  type AgentStreamItem,
} from "./schemas";

const ajv = new Ajv({ allErrors: true, strict: true });
addFormats(ajv, ["date-time"]);
const validateCapabilities = ajv.compile(agentCapabilitiesSchema);
const validateCommand = ajv.compile(agentCommandSchema);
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

export function parseAgentStreamItem(value: unknown): AgentStreamItem {
  return parseWithSchema(value, "Agent stream item", validateStreamItem);
}
