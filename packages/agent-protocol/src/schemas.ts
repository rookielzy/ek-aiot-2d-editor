import type { FromSchema, JSONSchema } from "json-schema-to-ts";

export const AGENT_PROTOCOL_VERSION = 1 as const;
export const AGENT_TOOL_CATALOG_VERSION = 1 as const;
export const DEFAULT_MODEL_CONTINUATIONS = 24 as const;
export const DEFAULT_TOOL_CALLS = 60 as const;
export const DEFAULT_RUNTIME_MS = 600_000 as const;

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

export const agentAutonomyBudgetSchema = {
  type: "object",
  properties: {
    modelContinuations: {
      type: "integer",
      minimum: 1,
      maximum: DEFAULT_MODEL_CONTINUATIONS,
    },
    toolCalls: { type: "integer", minimum: 1, maximum: DEFAULT_TOOL_CALLS },
    runtimeMs: { type: "integer", minimum: 1, maximum: DEFAULT_RUNTIME_MS },
  },
  required: ["modelContinuations", "toolCalls", "runtimeMs"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export type AgentAutonomyBudget = FromSchema<typeof agentAutonomyBudgetSchema>;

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

export const turnContinueCommandSchema = {
  type: "object",
  properties: {
    ...commandEnvelopeProperties,
    commandType: { const: "turn.continue" },
    payload: {
      type: "object",
      properties: {
        turnId: turnTargetSchema,
        batchId: { type: "string", minLength: 1 },
        budget: agentAutonomyBudgetSchema,
      },
      required: ["turnId", "budget"],
      additionalProperties: false,
    },
  },
  required: commandEnvelopeRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

const planStepStatusSchema = {
  enum: ["pending", "in_progress", "completed", "skipped"],
} as const;

export const planStepSchema = {
  type: "object",
  properties: {
    stepId: { type: "string", minLength: 1 },
    title: { type: "string", minLength: 1, pattern: "\\S" },
    status: planStepStatusSchema,
  },
  required: ["stepId", "title", "status"],
  additionalProperties: false,
} as const;

export type AgentPlanStep = FromSchema<typeof planStepSchema>;

export const planReplaceToolCallSchema = {
  type: "object",
  properties: {
    toolCallId: { type: "string", minLength: 1 },
    name: { const: "plan.replace" },
    arguments: {
      type: "object",
      properties: {
        steps: { type: "array", minItems: 1, items: planStepSchema },
      },
      required: ["steps"],
      additionalProperties: false,
    },
  },
  required: ["toolCallId", "name", "arguments"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const planUpdateStepToolCallSchema = {
  type: "object",
  properties: {
    toolCallId: { type: "string", minLength: 1 },
    name: { const: "plan.update_step" },
    arguments: {
      type: "object",
      properties: {
        stepId: { type: "string", minLength: 1 },
        status: planStepStatusSchema,
      },
      required: ["stepId", "status"],
      additionalProperties: false,
    },
  },
  required: ["toolCallId", "name", "arguments"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const agentPlanToolCallSchema = {
  anyOf: [planReplaceToolCallSchema, planUpdateStepToolCallSchema],
} as const satisfies JSONSchema;

export type AgentPlanToolCall = FromSchema<typeof agentPlanToolCallSchema>;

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
    turnContinueCommandSchema,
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

const turnWaitingForInputEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "turn.waiting" },
    payload: {
      type: "object",
      properties: {
        status: {
          enum: ["awaiting_approval", "awaiting_clarification"],
        },
      },
      required: ["status"],
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "turnId", "payload"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const turnWaitingForContinueEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "turn.waiting" },
    payload: {
      type: "object",
      properties: {
        status: { const: "awaiting_continue" },
        budget: {
          type: "object",
          properties: {
            exhausted: { enum: ["model_continuations", "tool_calls", "runtime_ms"] },
            used: { type: "integer", minimum: 0 },
            limit: { type: "integer", minimum: 1 },
          },
          required: ["exhausted", "used", "limit"],
          additionalProperties: false,
        },
        continueBudget: agentAutonomyBudgetSchema,
        summary: { type: "string" },
      },
      required: ["status", "budget", "continueBudget", "summary"],
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "turnId", "payload"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const turnContinuedEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "turn.continued" },
    payload: {
      type: "object",
      properties: {
        status: { const: "queued" },
        budget: agentAutonomyBudgetSchema,
      },
      required: ["status", "budget"],
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "turnId", "payload"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const planCreatedEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "plan.created" },
    payload: {
      type: "object",
      properties: {
        planId: { type: "string", minLength: 1 },
        version: { const: 1 },
        change: { const: "created" },
        steps: { type: "array", minItems: 1, items: planStepSchema },
      },
      required: ["planId", "version", "change", "steps"],
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "turnId", "payload"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const planUpdatedEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "plan.updated" },
    payload: {
      type: "object",
      properties: {
        planId: { type: "string", minLength: 1 },
        version: { type: "integer", minimum: 2 },
        previousVersion: { type: "integer", minimum: 1 },
        change: { enum: ["replanned", "step_updated"] },
        steps: { type: "array", minItems: 1, items: planStepSchema },
      },
      required: ["planId", "version", "previousVersion", "change", "steps"],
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
    turnWaitingForInputEventSchema,
    turnWaitingForContinueEventSchema,
    turnContinuedEventSchema,
    planCreatedEventSchema,
    planUpdatedEventSchema,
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
    batchId: { type: "string", minLength: 1 },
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
