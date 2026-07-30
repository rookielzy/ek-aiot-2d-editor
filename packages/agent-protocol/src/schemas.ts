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

const commandEnvelopeProperties = {
  protocolVersion: { const: AGENT_PROTOCOL_VERSION },
  commandId: { type: "string", minLength: 1 },
  documentRef: { type: "string", minLength: 1 },
  conversationId: { type: "string", minLength: 1 },
} as const;

const commandEnvelopeRequired = [
  "protocolVersion",
  "commandId",
  "commandType",
  "documentRef",
  "conversationId",
  "payload",
] as const;

const emptyPayloadSchema = {
  type: "object",
  properties: {},
  additionalProperties: false,
} as const;

export const conversationCreateCommandSchema = {
  type: "object",
  properties: {
    ...commandEnvelopeProperties,
    commandType: { const: "conversation.create" },
    payload: emptyPayloadSchema,
  },
  required: commandEnvelopeRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const conversationSelectCommandSchema = {
  type: "object",
  properties: {
    ...commandEnvelopeProperties,
    commandType: { const: "conversation.select" },
    payload: emptyPayloadSchema,
  },
  required: commandEnvelopeRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const conversationRenameCommandSchema = {
  type: "object",
  properties: {
    ...commandEnvelopeProperties,
    commandType: { const: "conversation.rename" },
    payload: {
      type: "object",
      properties: {
        title: { type: "string", minLength: 1, maxLength: 160, pattern: "\\S" },
      },
      required: ["title"],
      additionalProperties: false,
    },
  },
  required: commandEnvelopeRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const conversationArchiveCommandSchema = {
  type: "object",
  properties: {
    ...commandEnvelopeProperties,
    commandType: { const: "conversation.archive" },
    payload: emptyPayloadSchema,
  },
  required: commandEnvelopeRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const conversationRestoreCommandSchema = {
  type: "object",
  properties: {
    ...commandEnvelopeProperties,
    commandType: { const: "conversation.restore" },
    payload: emptyPayloadSchema,
  },
  required: commandEnvelopeRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const conversationDeleteCommandSchema = {
  type: "object",
  properties: {
    ...commandEnvelopeProperties,
    commandType: { const: "conversation.delete" },
    payload: emptyPayloadSchema,
  },
  required: commandEnvelopeRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const turnStartCommandSchema = {
  type: "object",
  properties: {
    ...commandEnvelopeProperties,
    commandType: { const: "turn.start" },
    payload: {
      type: "object",
      properties: {
        content: { type: "string", minLength: 1, pattern: "\\S" },
      },
      required: ["content"],
      additionalProperties: false,
    },
  },
  required: commandEnvelopeRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

const turnTargetSchema = { type: "string", minLength: 1 } as const;

export const turnSteerCommandSchema = {
  type: "object",
  properties: {
    ...commandEnvelopeProperties,
    commandType: { const: "turn.steer" },
    payload: {
      type: "object",
      properties: {
        turnId: turnTargetSchema,
        content: { type: "string", minLength: 1, pattern: "\\S" },
      },
      required: ["turnId", "content"],
      additionalProperties: false,
    },
  },
  required: commandEnvelopeRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const turnStopCommandSchema = {
  type: "object",
  properties: {
    ...commandEnvelopeProperties,
    commandType: { const: "turn.stop" },
    payload: {
      type: "object",
      properties: { turnId: turnTargetSchema },
      required: ["turnId"],
      additionalProperties: false,
    },
  },
  required: commandEnvelopeRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const turnStopAndStartCommandSchema = {
  type: "object",
  properties: {
    ...commandEnvelopeProperties,
    commandType: { const: "turn.stop_and_start" },
    payload: {
      type: "object",
      properties: {
        turnId: turnTargetSchema,
        content: { type: "string", minLength: 1, pattern: "\\S" },
      },
      required: ["turnId", "content"],
      additionalProperties: false,
    },
  },
  required: commandEnvelopeRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const agentCommandSchema = {
  anyOf: [
    conversationCreateCommandSchema,
    conversationSelectCommandSchema,
    conversationRenameCommandSchema,
    conversationArchiveCommandSchema,
    conversationRestoreCommandSchema,
    conversationDeleteCommandSchema,
    turnStartCommandSchema,
    turnSteerCommandSchema,
    turnStopCommandSchema,
    turnStopAndStartCommandSchema,
  ],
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
      properties: {
        title: { type: "string", minLength: 1, maxLength: 160, pattern: "\\S" },
      },
      required: ["title"],
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "payload"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const conversationTitleUpdatedEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "conversation.title_updated" },
    payload: {
      type: "object",
      properties: {
        title: { type: "string", minLength: 1, maxLength: 160, pattern: "\\S" },
      },
      required: ["title"],
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "payload"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const conversationLifecycleEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: {
      enum: [
        "conversation.selected",
        "conversation.archived",
        "conversation.restored",
        "conversation.deleted",
      ],
    },
    payload: emptyPayloadSchema,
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

const steeringMessageEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "steering_message.created" },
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
  required: [...eventEnvelopeRequired, "turnId", "payload"],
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

const turnStartedEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "turn.started" },
    payload: {
      type: "object",
      properties: {
        status: { const: "running" },
      },
      required: ["status"],
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "turnId", "payload"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const turnCompletedEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "turn.completed" },
    payload: {
      type: "object",
      properties: {
        status: { const: "completed" },
      },
      required: ["status"],
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "turnId", "payload"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const turnFailedEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "turn.failed" },
    payload: {
      type: "object",
      properties: {
        status: { const: "failed" },
        error: {
          type: "object",
          properties: {
            code: { type: "string", minLength: 1 },
            message: { type: "string", minLength: 1 },
          },
          required: ["code", "message"],
          additionalProperties: false,
        },
      },
      required: ["status", "error"],
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "turnId", "payload"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const turnStopRequestedEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "turn.stop_requested" },
    payload: {
      type: "object",
      properties: { status: { const: "stopping" } },
      required: ["status"],
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "turnId", "payload"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const turnStoppedEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "turn.stopped" },
    payload: {
      type: "object",
      properties: { status: { const: "stopped" } },
      required: ["status"],
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "turnId", "payload"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const turnWaitingEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "turn.waiting" },
    payload: {
      type: "object",
      properties: {
        status: {
          enum: ["awaiting_approval", "awaiting_clarification", "awaiting_continue"],
        },
      },
      required: ["status"],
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
        attemptId: { type: "string", minLength: 1 },
        kind: { enum: ["reasoning", "assistant"] },
        text: { type: "string" },
      },
      required: ["blockId", "attemptId", "kind", "text"],
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "turnId", "payload"],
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
    conversationTitleUpdatedEventSchema,
    conversationLifecycleEventSchema,
    userMessageEventSchema,
    steeringMessageEventSchema,
    turnQueuedEventSchema,
    turnStartedEventSchema,
    turnCompletedEventSchema,
    turnFailedEventSchema,
    turnStopRequestedEventSchema,
    turnStoppedEventSchema,
    turnWaitingEventSchema,
    contentBlockCompletedEventSchema,
    toolExecutionEventSchema,
  ],
} as const satisfies JSONSchema;

export type AgentEvent = FromSchema<typeof agentEventSchema>;

export const contentDeltaSchema = {
  type: "object",
  properties: {
    streamItemType: { const: "content_delta" },
    protocolVersion: { const: AGENT_PROTOCOL_VERSION },
    documentRef: { type: "string", minLength: 1 },
    conversationId: { type: "string", minLength: 1 },
    turnId: { type: "string", minLength: 1 },
    blockId: { type: "string", minLength: 1 },
    attemptId: { type: "string", minLength: 1 },
    kind: { enum: ["reasoning", "assistant"] },
    offset: { type: "integer", minimum: 0 },
    text: { type: "string", minLength: 1 },
  },
  required: [
    "streamItemType",
    "protocolVersion",
    "documentRef",
    "conversationId",
    "turnId",
    "blockId",
    "attemptId",
    "kind",
    "offset",
    "text",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

const activeContentBlockSchema = {
  type: "object",
  properties: {
    conversationId: { type: "string", minLength: 1 },
    turnId: { type: "string", minLength: 1 },
    blockId: { type: "string", minLength: 1 },
    attemptId: { type: "string", minLength: 1 },
    kind: { enum: ["reasoning", "assistant"] },
    text: { type: "string" },
  },
  required: ["conversationId", "turnId", "blockId", "attemptId", "kind", "text"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const activeContentSnapshotSchema = {
  type: "object",
  properties: {
    streamItemType: { const: "active_content_snapshot" },
    protocolVersion: { const: AGENT_PROTOCOL_VERSION },
    documentRef: { type: "string", minLength: 1 },
    blocks: { type: "array", items: activeContentBlockSchema },
  },
  required: ["streamItemType", "protocolVersion", "documentRef", "blocks"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export type ContentDelta = FromSchema<typeof contentDeltaSchema>;
export type ActiveContentSnapshot = FromSchema<typeof activeContentSnapshotSchema>;
export type ActiveContentBlock = ActiveContentSnapshot["blocks"][number];

export const agentStreamItemSchema = {
  anyOf: [agentEventSchema, contentDeltaSchema, activeContentSnapshotSchema],
} as const satisfies JSONSchema;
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
