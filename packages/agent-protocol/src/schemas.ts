import type { FromSchema, JSONSchema } from "json-schema-to-ts";

export const AGENT_PROTOCOL_VERSION = 1 as const;
export const AGENT_TOOL_CATALOG_VERSION = 1 as const;

export const agentCapabilitiesSchema = {
  type: "object",
  properties: {
    protocolVersion: { const: AGENT_PROTOCOL_VERSION },
    toolCatalogVersion: { const: AGENT_TOOL_CATALOG_VERSION },
    capabilities: {
      type: "object",
      properties: {
        rawReasoning: { const: true },
      },
      required: ["rawReasoning"],
      additionalProperties: false,
    },
  },
  required: ["protocolVersion", "toolCatalogVersion", "capabilities"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export type AgentCapabilities = FromSchema<typeof agentCapabilitiesSchema>;

export const conversationCreateCommandSchema = {
  type: "object",
  properties: {
    protocolVersion: { const: AGENT_PROTOCOL_VERSION },
    commandId: { type: "string", minLength: 1 },
    commandType: { const: "conversation.create" },
    documentRef: { type: "string", minLength: 1 },
    conversationId: { type: "string", minLength: 1 },
    payload: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  required: [
    "protocolVersion",
    "commandId",
    "commandType",
    "documentRef",
    "conversationId",
    "payload",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const turnStartCommandSchema = {
  type: "object",
  properties: {
    protocolVersion: { const: AGENT_PROTOCOL_VERSION },
    commandId: { type: "string", minLength: 1 },
    commandType: { const: "turn.start" },
    documentRef: { type: "string", minLength: 1 },
    conversationId: { type: "string", minLength: 1 },
    payload: {
      type: "object",
      properties: {
        content: { type: "string", minLength: 1 },
      },
      required: ["content"],
      additionalProperties: false,
    },
  },
  required: [
    "protocolVersion",
    "commandId",
    "commandType",
    "documentRef",
    "conversationId",
    "payload",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const agentCommandSchema = {
  anyOf: [conversationCreateCommandSchema, turnStartCommandSchema],
} as const satisfies JSONSchema;
export type AgentCommand = FromSchema<typeof agentCommandSchema>;

const eventEnvelopeProperties = {
  streamItemType: { const: "event" },
  protocolVersion: { const: AGENT_PROTOCOL_VERSION },
  eventId: { type: "string", minLength: 1 },
  cursor: { type: "string", minLength: 1 },
  documentRef: { type: "string", minLength: 1 },
  conversationId: { type: "string", minLength: 1 },
  turnId: { type: "string", minLength: 1 },
  batchId: { type: "string", minLength: 1 },
  occurredAt: { type: "string", format: "date-time" },
  causationId: { type: "string", minLength: 1 },
  correlationId: { type: "string", minLength: 1 },
} as const;

const eventEnvelopeRequired = [
  "streamItemType",
  "protocolVersion",
  "eventId",
  "cursor",
  "eventType",
  "documentRef",
  "conversationId",
  "occurredAt",
  "causationId",
  "correlationId",
] as const;

const conversationCreatedEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "conversation.created" },
    payload: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "payload"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const userMessageEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "user_message.created" },
    payload: {
      type: "object",
      properties: {
        messageId: { type: "string", minLength: 1 },
        content: { type: "string" },
      },
      required: ["messageId", "content"],
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "payload"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const turnQueuedEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "turn.queued" },
    payload: {
      type: "object",
      properties: {
        messageId: { type: "string", minLength: 1 },
        status: { const: "queued" },
      },
      required: ["messageId", "status"],
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "turnId", "payload"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const contentBlockCompletedEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "content_block.completed" },
    payload: {
      type: "object",
      properties: {
        blockId: { type: "string", minLength: 1 },
        kind: { enum: ["reasoning", "assistant"] },
        text: { type: "string" },
      },
      required: ["blockId", "kind", "text"],
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "payload"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const toolExecutionEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: {
      enum: ["tool_call.execution_started", "tool_call.completed", "tool_call.failed"],
    },
    payload: {
      type: "object",
      properties: {
        toolCallId: { type: "string", minLength: 1 },
        name: { type: "string", minLength: 1 },
        summary: { type: "string" },
      },
      required: ["toolCallId", "name", "summary"],
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "payload"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const agentEventSchema = {
  anyOf: [
    conversationCreatedEventSchema,
    userMessageEventSchema,
    turnQueuedEventSchema,
    contentBlockCompletedEventSchema,
    toolExecutionEventSchema,
  ],
} as const satisfies JSONSchema;

export type AgentEvent = FromSchema<typeof agentEventSchema>;

export const agentStreamItemSchema = agentEventSchema;
export type AgentStreamItem = FromSchema<typeof agentStreamItemSchema>;

export const agentCommandAcceptanceSchema = {
  type: "object",
  properties: {
    status: { enum: ["accepted", "duplicate", "rejected"] },
    commandId: { type: "string", minLength: 1 },
    outcome: { enum: ["accepted", "rejected"] },
    conversationId: { type: "string", minLength: 1 },
    turnId: { type: "string", minLength: 1 },
    messageId: { type: "string", minLength: 1 },
    reason: { type: "string" },
  },
  required: ["status"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export type AgentCommandAcceptance = FromSchema<typeof agentCommandAcceptanceSchema>;

export const agentEventSubscriptionRequestSchema = {
  type: "object",
  properties: {
    documentRef: { type: "string", minLength: 1 },
    afterCursor: { type: "string", minLength: 1 },
  },
  required: ["documentRef"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export type AgentEventSubscriptionRequest = FromSchema<typeof agentEventSubscriptionRequestSchema>;
