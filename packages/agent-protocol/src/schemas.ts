import type { FromSchema, JSONSchema } from "json-schema-to-ts";

import {
  clarificationDataSchema,
  worldBoundsSchema,
  worldPointSchema,
  writeLeaseFencingTokenSchema,
} from "./schema-primitives.js";
import {
  MOTION_AUDIT_AGENT_TOOL_CATALOG_VERSION,
  MOTION_PERSISTENT_CANVAS_TOOL_NAMES,
  MOTION_READ_ONLY_EDITOR_TOOL_NAMES,
  motionAgentEditorToolResultSchema,
  motionModelToolCallSchema,
} from "./motion-schemas.js";
import {
  TOPOLOGY_PERSISTENT_CANVAS_TOOL_NAMES,
  TOPOLOGY_READ_ONLY_EDITOR_TOOL_NAMES,
  activeTopologyAgentEditorToolCallSchema,
  topologyAgentEditorToolResultSchema,
} from "./topology-schemas.js";

export {
  clarificationCandidateSchema,
  clarificationDataSchema,
  worldBoundsSchema,
  worldPointSchema,
} from "./schema-primitives.js";

export const AGENT_PROTOCOL_V1 = 1 as const;
export const AGENT_PROTOCOL_V2 = 2 as const;
/** @deprecated Use AGENT_PROTOCOL_V1 for v1-only boundaries or a negotiated protocol version. */
export const AGENT_PROTOCOL_VERSION = AGENT_PROTOCOL_V1;
export const SUPPORTED_AGENT_PROTOCOL_VERSIONS = [AGENT_PROTOCOL_V1, AGENT_PROTOCOL_V2] as const;
type SupportedAgentProtocolVersion = (typeof SUPPORTED_AGENT_PROTOCOL_VERSIONS)[number];
type WithAgentProtocolVersion<T, Version extends SupportedAgentProtocolVersion> = T extends {
  protocolVersion: unknown;
}
  ? Omit<T, "protocolVersion"> & { protocolVersion: Version }
  : never;
export const AGENT_TOOL_CATALOG_VERSION = MOTION_AUDIT_AGENT_TOOL_CATALOG_VERSION;
export const PERSISTENT_CANVAS_TOOL_NAMES = [
  "nodes.create",
  "pipes.create",
  "nodes.duplicate",
  "nodes.delete",
  "nodes.move",
  "nodes.transform",
  "nodes.set_name",
  "nodes.set_text",
  "nodes.set_appearance",
  "nodes.set_visibility",
  "nodes.reorder",
  "nodes.align",
  "nodes.distribute",
  "canvas.update_settings",
  "history.undo",
  "history.redo",
  ...TOPOLOGY_PERSISTENT_CANVAS_TOOL_NAMES,
  ...MOTION_PERSISTENT_CANVAS_TOOL_NAMES,
] as const;
export const READ_ONLY_EDITOR_TOOL_NAMES = [
  "workspace.get_summary",
  "canvas.get_settings",
  "nodes.find",
  "nodes.get",
  "selection.get",
  "materials.list",
  "history.get_summary",
  ...TOPOLOGY_READ_ONLY_EDITOR_TOOL_NAMES,
  ...MOTION_READ_ONLY_EDITOR_TOOL_NAMES,
] as const;
export const DEFAULT_MODEL_CONTINUATIONS = 50 as const;
export const DEFAULT_TOOL_CALLS = 200 as const;
export const DEFAULT_RUNTIME_MS = 600_000 as const;

export const agentCapabilitiesV1Schema = {
  type: "object",
  properties: {
    protocolVersion: { const: AGENT_PROTOCOL_V1 },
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

export const agentThinkingModeSchema = {
  enum: ["enabled", "disabled"],
} as const satisfies JSONSchema;

export const agentReasoningEffortSchema = {
  enum: ["low", "high", "max"],
} as const satisfies JSONSchema;

export const agentThinkingCapabilitySchema = {
  type: "object",
  properties: {
    supportedModes: {
      type: "array",
      items: agentThinkingModeSchema,
      minItems: 1,
      uniqueItems: true,
    },
    supportedEfforts: {
      type: "array",
      items: agentReasoningEffortSchema,
      minItems: 1,
      uniqueItems: true,
    },
    defaultMode: agentThinkingModeSchema,
    defaultEffort: agentReasoningEffortSchema,
  },
  required: ["supportedModes", "supportedEfforts", "defaultMode", "defaultEffort"],
  additionalProperties: false,
  allOf: [
    {
      if: { properties: { defaultMode: { const: "enabled" } }, required: ["defaultMode"] },
      then: {
        properties: { supportedModes: { type: "array", contains: { const: "enabled" } } },
      },
    },
    {
      if: { properties: { defaultMode: { const: "disabled" } }, required: ["defaultMode"] },
      then: {
        properties: { supportedModes: { type: "array", contains: { const: "disabled" } } },
      },
    },
    {
      if: { properties: { defaultEffort: { const: "low" } }, required: ["defaultEffort"] },
      then: {
        properties: { supportedEfforts: { type: "array", contains: { const: "low" } } },
      },
    },
    {
      if: { properties: { defaultEffort: { const: "high" } }, required: ["defaultEffort"] },
      then: {
        properties: { supportedEfforts: { type: "array", contains: { const: "high" } } },
      },
    },
    {
      if: { properties: { defaultEffort: { const: "max" } }, required: ["defaultEffort"] },
      then: {
        properties: { supportedEfforts: { type: "array", contains: { const: "max" } } },
      },
    },
  ],
} as const satisfies JSONSchema;

export const agentCapabilitiesV2Schema = {
  type: "object",
  properties: {
    protocolVersion: { const: AGENT_PROTOCOL_V2 },
    toolCatalogVersion: { const: AGENT_TOOL_CATALOG_VERSION },
    capabilities: {
      type: "object",
      properties: {
        rawReasoning: { type: "boolean" },
        thinking: agentThinkingCapabilitySchema,
      },
      additionalProperties: false,
      allOf: [
        {
          if: {
            properties: {
              thinking: {
                type: "object",
                properties: {
                  supportedModes: { type: "array", contains: { const: "enabled" } },
                },
                required: ["supportedModes"],
              },
            },
            required: ["thinking"],
          },
          then: {
            properties: { rawReasoning: { const: true } },
            required: ["rawReasoning"],
          },
        },
      ],
    },
  },
  required: ["protocolVersion", "toolCatalogVersion", "capabilities"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const agentCapabilitiesSchema = {
  anyOf: [agentCapabilitiesV1Schema, agentCapabilitiesV2Schema],
} as const satisfies JSONSchema;

export type AgentCapabilitiesV1 = FromSchema<typeof agentCapabilitiesV1Schema>;
export type AgentCapabilitiesV2 = FromSchema<typeof agentCapabilitiesV2Schema>;
export type AgentCapabilities = FromSchema<typeof agentCapabilitiesSchema>;
export type AgentThinkingCapability = FromSchema<typeof agentThinkingCapabilitySchema>;
export type AgentThinkingMode = FromSchema<typeof agentThinkingModeSchema>;
export type AgentReasoningEffort = FromSchema<typeof agentReasoningEffortSchema>;

const commandEnvelopeProperties = {
  protocolVersion: { enum: SUPPORTED_AGENT_PROTOCOL_VERSIONS },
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

export const agentConversationSettingsSchema = {
  type: "object",
  properties: {
    thinkingMode: agentThinkingModeSchema,
    reasoningEffort: agentReasoningEffortSchema,
    // Optional for backwards-compatible v2 clients. Servers persist effective
    // values and apply their own hard budget limits when a turn starts.
    modelContinuations: {
      type: "integer",
      minimum: 1,
      maximum: DEFAULT_MODEL_CONTINUATIONS,
    },
    toolCalls: { type: "integer", minimum: 1, maximum: DEFAULT_TOOL_CALLS },
  },
  required: ["thinkingMode", "reasoningEffort"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export type AgentConversationSettings = FromSchema<typeof agentConversationSettingsSchema>;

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

export const conversationSettingsUpdateCommandSchema = {
  type: "object",
  properties: {
    ...commandEnvelopeProperties,
    protocolVersion: { const: AGENT_PROTOCOL_V2 },
    commandType: { const: "conversation.settings.update" },
    payload: agentConversationSettingsSchema,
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

export const turnInterruptCommandSchema = {
  type: "object",
  properties: {
    ...commandEnvelopeProperties,
    commandType: { const: "turn.interrupt" },
    payload: {
      type: "object",
      properties: {
        turnId: turnTargetSchema,
        previousDocumentRevision: { type: "integer", minimum: 0 },
        documentRevision: { type: "integer", minimum: 0 },
        reason: { const: "document_revision_changed" },
      },
      required: ["turnId", "previousDocumentRevision", "documentRevision", "reason"],
      additionalProperties: false,
    },
  },
  required: commandEnvelopeRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const turnResumeCommandSchema = {
  type: "object",
  properties: {
    ...commandEnvelopeProperties,
    commandType: { const: "turn.resume" },
    payload: {
      type: "object",
      properties: {
        turnId: turnTargetSchema,
        documentRevision: { type: "integer", minimum: 0 },
      },
      required: ["turnId", "documentRevision"],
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
      anyOf: [
        {
          type: "object",
          properties: {
            turnId: turnTargetSchema,
            batchId: { type: "string", minLength: 1 },
            budget: agentAutonomyBudgetSchema,
          },
          required: ["turnId", "budget"],
          additionalProperties: false,
        },
        {
          type: "object",
          properties: {
            turnId: turnTargetSchema,
            batchId: { type: "string", minLength: 1 },
            content: { type: "string", minLength: 1, pattern: "\\S" },
          },
          required: ["turnId", "batchId", "content"],
          additionalProperties: false,
        },
      ],
    },
  },
  required: commandEnvelopeRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

const writeLeaseOwnerIdSchema = { type: "string", minLength: 1 } as const;
export const writeLeaseSchema = {
  type: "object",
  properties: {
    ownerId: writeLeaseOwnerIdSchema,
    fencingToken: writeLeaseFencingTokenSchema,
    renewedAt: { type: "string", format: "date-time" },
    expiresAt: { type: "string", format: "date-time" },
  },
  required: ["ownerId", "fencingToken", "renewedAt", "expiresAt"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export type AgentWriteLease = FromSchema<typeof writeLeaseSchema>;

export const writeLeaseAcquireCommandSchema = {
  type: "object",
  properties: {
    ...commandEnvelopeProperties,
    commandType: { const: "write_lease.acquire" },
    payload: {
      type: "object",
      properties: { ownerId: writeLeaseOwnerIdSchema },
      required: ["ownerId"],
      additionalProperties: false,
    },
  },
  required: commandEnvelopeRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const writeLeaseRenewCommandSchema = {
  type: "object",
  properties: {
    ...commandEnvelopeProperties,
    commandType: { const: "write_lease.renew" },
    payload: {
      type: "object",
      properties: {
        ownerId: writeLeaseOwnerIdSchema,
        fencingToken: writeLeaseFencingTokenSchema,
      },
      required: ["ownerId", "fencingToken"],
      additionalProperties: false,
    },
  },
  required: commandEnvelopeRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const writeLeaseReleaseCommandSchema = {
  type: "object",
  properties: {
    ...commandEnvelopeProperties,
    commandType: { const: "write_lease.release" },
    payload: {
      type: "object",
      properties: {
        ownerId: writeLeaseOwnerIdSchema,
        fencingToken: writeLeaseFencingTokenSchema,
      },
      required: ["ownerId", "fencingToken"],
      additionalProperties: false,
    },
  },
  required: commandEnvelopeRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const writeLeaseTakeoverCommandSchema = {
  type: "object",
  properties: {
    ...commandEnvelopeProperties,
    commandType: { const: "write_lease.takeover" },
    payload: {
      type: "object",
      properties: { ownerId: writeLeaseOwnerIdSchema },
      required: ["ownerId"],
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

const editorToolCallProperties = {
  toolCallId: { type: "string", minLength: 1 },
} as const;

const editorToolCallRequired = ["toolCallId", "name", "arguments"] as const;

const projectedFieldsSchema = (fields: readonly string[]) =>
  ({
    type: "array",
    minItems: 1,
    uniqueItems: true,
    items: { enum: fields },
  }) as const satisfies JSONSchema;

const paginationProperties = {
  cursor: { type: "string", minLength: 1 },
  limit: { type: "integer", minimum: 1, maximum: 50 },
} as const;

export const workspaceGetSummaryToolCallSchema = {
  type: "object",
  properties: {
    ...editorToolCallProperties,
    name: { const: "workspace.get_summary" },
    arguments: emptyPayloadSchema,
  },
  required: editorToolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const canvasGetSettingsToolCallSchema = {
  type: "object",
  properties: {
    ...editorToolCallProperties,
    name: { const: "canvas.get_settings" },
    arguments: {
      type: "object",
      properties: {
        fields: projectedFieldsSchema([
          "sizeMode",
          "fixedSize",
          "backgroundColor",
          "grid",
          "snapping",
          "underlay",
        ]),
      },
      additionalProperties: false,
    },
  },
  required: editorToolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

const nodeSummaryFields = ["id", "name", "type", "bounds", "visible"] as const;
const nodeDetailFields = [
  ...nodeSummaryFields,
  "visual",
  "geometryData",
  "businessData",
  "connectionPorts",
] as const;

export const nodesFindToolCallSchema = {
  type: "object",
  properties: {
    ...editorToolCallProperties,
    name: { const: "nodes.find" },
    arguments: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: {
            ids: {
              type: "array",
              minItems: 1,
              maxItems: 50,
              uniqueItems: true,
              items: { type: "string", minLength: 1 },
            },
            name: { type: "string", minLength: 1 },
            nameMatch: { enum: ["exact", "contains"] },
            types: {
              type: "array",
              minItems: 1,
              maxItems: 20,
              uniqueItems: true,
              items: { type: "string", minLength: 1 },
            },
            selected: { type: "boolean" },
            intersects: worldBoundsSchema,
          },
          additionalProperties: false,
        },
        resolveTarget: { type: "boolean" },
        fields: projectedFieldsSchema(nodeSummaryFields),
        ...paginationProperties,
      },
      additionalProperties: false,
    },
  },
  required: editorToolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const nodesGetToolCallSchema = {
  type: "object",
  properties: {
    ...editorToolCallProperties,
    name: { const: "nodes.get" },
    arguments: {
      type: "object",
      properties: {
        targetIds: {
          type: "array",
          minItems: 1,
          maxItems: 50,
          uniqueItems: true,
          items: { type: "string", minLength: 1 },
        },
        fields: projectedFieldsSchema(nodeDetailFields),
        ...paginationProperties,
      },
      required: ["targetIds"],
      additionalProperties: false,
    },
  },
  required: editorToolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const selectionGetToolCallSchema = {
  type: "object",
  properties: {
    ...editorToolCallProperties,
    name: { const: "selection.get" },
    arguments: {
      type: "object",
      properties: {
        fields: projectedFieldsSchema(nodeSummaryFields),
        ...paginationProperties,
      },
      additionalProperties: false,
    },
  },
  required: editorToolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const materialsListToolCallSchema = {
  type: "object",
  properties: {
    ...editorToolCallProperties,
    name: { const: "materials.list" },
    arguments: {
      type: "object",
      properties: {
        category: { type: "string", minLength: 1 },
        fields: projectedFieldsSchema(["type", "name", "category", "thumbnail", "defaultVisual"]),
        ...paginationProperties,
      },
      additionalProperties: false,
    },
  },
  required: editorToolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const historyGetSummaryToolCallSchema = {
  type: "object",
  properties: {
    ...editorToolCallProperties,
    name: { const: "history.get_summary" },
    arguments: emptyPayloadSchema,
  },
  required: editorToolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const selectionSetToolCallSchema = {
  type: "object",
  properties: {
    ...editorToolCallProperties,
    name: { const: "selection.set" },
    arguments: {
      type: "object",
      properties: {
        targetIds: {
          type: "array",
          maxItems: 50,
          uniqueItems: true,
          items: { type: "string", minLength: 1 },
        },
        expectedRevision: { type: "integer", minimum: 0 },
      },
      required: ["targetIds", "expectedRevision"],
      additionalProperties: false,
    },
  },
  required: editorToolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const nodesCreateToolCallSchema = {
  type: "object",
  properties: {
    ...editorToolCallProperties,
    name: { const: "nodes.create" },
    arguments: {
      type: "object",
      properties: {
        materialType: { type: "string", minLength: 1 },
        worldPosition: {
          type: "object",
          properties: {
            x: { type: "number" },
            y: { type: "number" },
          },
          required: ["x", "y"],
          additionalProperties: false,
        },
        initial: {
          type: "object",
          properties: {
            text: { type: "string" },
          },
          additionalProperties: false,
        },
        expectedRevision: { type: "integer", minimum: 0 },
        fencingToken: writeLeaseFencingTokenSchema,
      },
      required: ["materialType", "worldPosition", "expectedRevision", "fencingToken"],
      additionalProperties: false,
    },
  },
  required: editorToolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const pipesCreateToolCallSchema = {
  type: "object",
  properties: {
    ...editorToolCallProperties,
    name: { const: "pipes.create" },
    arguments: {
      type: "object",
      properties: {
        points: {
          type: "array",
          minItems: 2,
          maxItems: 50,
          items: {
            type: "object",
            properties: {
              x: { type: "number" },
              y: { type: "number" },
            },
            required: ["x", "y"],
            additionalProperties: false,
          },
        },
        name: { type: "string", minLength: 1 },
        expectedRevision: { type: "integer", minimum: 0 },
        fencingToken: writeLeaseFencingTokenSchema,
      },
      required: ["points", "expectedRevision", "fencingToken"],
      additionalProperties: false,
    },
  },
  required: editorToolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

const persistentTargetIdsSchema = {
  type: "array",
  minItems: 1,
  maxItems: 50,
  uniqueItems: true,
  items: { type: "string", minLength: 1 },
} as const satisfies JSONSchema;

const persistentTargetArguments = {
  targetIds: persistentTargetIdsSchema,
  expectedRevision: { type: "integer", minimum: 0 },
  fencingToken: writeLeaseFencingTokenSchema,
} as const;

const appearanceSchema = {
  type: "object",
  properties: {
    fill: { type: "string", minLength: 1 },
    stroke: { type: "string", minLength: 1 },
    opacity: { type: "number", minimum: 0, maximum: 1 },
  },
  minProperties: 1,
  additionalProperties: false,
} as const satisfies JSONSchema;

const historyTargetSchema = {
  type: "object",
  properties: {
    kind: { enum: ["entry", "batch"] },
    id: { type: "string", minLength: 1 },
    commandType: { type: "string", minLength: 1 },
  },
  required: ["kind", "id", "commandType"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const nodesDuplicateToolCallSchema = {
  type: "object",
  properties: {
    ...editorToolCallProperties,
    name: { const: "nodes.duplicate" },
    arguments: {
      type: "object",
      properties: persistentTargetArguments,
      required: ["targetIds", "expectedRevision", "fencingToken"],
      additionalProperties: false,
    },
  },
  required: editorToolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const nodesDeleteToolCallSchema = {
  type: "object",
  properties: {
    ...editorToolCallProperties,
    name: { const: "nodes.delete" },
    arguments: {
      type: "object",
      properties: persistentTargetArguments,
      required: ["targetIds", "expectedRevision", "fencingToken"],
      additionalProperties: false,
    },
  },
  required: editorToolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const nodesMoveToolCallSchema = {
  type: "object",
  properties: {
    ...editorToolCallProperties,
    name: { const: "nodes.move" },
    arguments: {
      type: "object",
      properties: {
        ...persistentTargetArguments,
        delta: {
          type: "object",
          properties: { x: { type: "number" }, y: { type: "number" } },
          required: ["x", "y"],
          additionalProperties: false,
        },
      },
      required: ["targetIds", "delta", "expectedRevision", "fencingToken"],
      additionalProperties: false,
    },
  },
  required: editorToolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const nodesTransformToolCallSchema = {
  type: "object",
  properties: {
    ...editorToolCallProperties,
    name: { const: "nodes.transform" },
    arguments: {
      type: "object",
      properties: {
        ...persistentTargetArguments,
        transform: {
          type: "object",
          properties: {
            x: { type: "number" },
            y: { type: "number" },
            width: { type: "number", exclusiveMinimum: 0 },
            height: { type: "number", exclusiveMinimum: 0 },
            scaleX: { type: "number", exclusiveMinimum: 0 },
            scaleY: { type: "number", exclusiveMinimum: 0 },
            rotation: { type: "number" },
          },
          minProperties: 1,
          additionalProperties: false,
        },
      },
      required: ["targetIds", "transform", "expectedRevision", "fencingToken"],
      additionalProperties: false,
    },
  },
  required: editorToolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const nodesSetTextToolCallSchema = {
  type: "object",
  properties: {
    ...editorToolCallProperties,
    name: { const: "nodes.set_text" },
    arguments: {
      type: "object",
      properties: { ...persistentTargetArguments, text: { type: "string" } },
      required: ["targetIds", "text", "expectedRevision", "fencingToken"],
      additionalProperties: false,
    },
  },
  required: editorToolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const nodesSetNameToolCallSchema = {
  type: "object",
  properties: {
    ...editorToolCallProperties,
    name: { const: "nodes.set_name" },
    arguments: {
      type: "object",
      properties: { ...persistentTargetArguments, name: { type: "string" } },
      required: ["targetIds", "name", "expectedRevision", "fencingToken"],
      additionalProperties: false,
    },
  },
  required: editorToolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const nodesSetAppearanceToolCallSchema = {
  type: "object",
  properties: {
    ...editorToolCallProperties,
    name: { const: "nodes.set_appearance" },
    arguments: {
      type: "object",
      properties: { ...persistentTargetArguments, appearance: appearanceSchema },
      required: ["targetIds", "appearance", "expectedRevision", "fencingToken"],
      additionalProperties: false,
    },
  },
  required: editorToolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const nodesSetVisibilityToolCallSchema = {
  type: "object",
  properties: {
    ...editorToolCallProperties,
    name: { const: "nodes.set_visibility" },
    arguments: {
      type: "object",
      properties: { ...persistentTargetArguments, visible: { type: "boolean" } },
      required: ["targetIds", "visible", "expectedRevision", "fencingToken"],
      additionalProperties: false,
    },
  },
  required: editorToolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const canvasUpdateSettingsToolCallSchema = {
  type: "object",
  properties: {
    ...editorToolCallProperties,
    name: { const: "canvas.update_settings" },
    arguments: {
      type: "object",
      properties: {
        settings: {
          type: "object",
          properties: {
            backgroundColor: { type: "string", minLength: 1 },
            fixedSize: {
              type: "object",
              properties: {
                width: { type: "integer", minimum: 1, maximum: 16384 },
                height: { type: "integer", minimum: 1, maximum: 16384 },
              },
              required: ["width", "height"],
              additionalProperties: false,
            },
            grid: {
              type: "object",
              properties: {
                enabled: { type: "boolean" },
                size: { type: "integer", minimum: 4, maximum: 512 },
                color: { type: "string", minLength: 1 },
                opacity: { type: "number", minimum: 0, maximum: 1 },
                strokeWidth: { type: "integer", minimum: 1, maximum: 8 },
              },
              minProperties: 1,
              additionalProperties: false,
            },
            snapping: {
              type: "object",
              properties: { enabled: { type: "boolean" } },
              required: ["enabled"],
              additionalProperties: false,
            },
          },
          minProperties: 1,
          additionalProperties: false,
        },
        expectedRevision: { type: "integer", minimum: 0 },
        fencingToken: writeLeaseFencingTokenSchema,
      },
      required: ["settings", "expectedRevision", "fencingToken"],
      additionalProperties: false,
    },
  },
  required: editorToolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

const historyNavigationArgumentsSchema = {
  type: "object",
  properties: {
    target: historyTargetSchema,
    expectedRevision: { type: "integer", minimum: 0 },
    fencingToken: writeLeaseFencingTokenSchema,
  },
  required: ["target", "expectedRevision", "fencingToken"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const historyUndoToolCallSchema = {
  type: "object",
  properties: {
    ...editorToolCallProperties,
    name: { const: "history.undo" },
    arguments: historyNavigationArgumentsSchema,
  },
  required: editorToolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const historyRedoToolCallSchema = {
  type: "object",
  properties: {
    ...editorToolCallProperties,
    name: { const: "history.redo" },
    arguments: historyNavigationArgumentsSchema,
  },
  required: editorToolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const nodesReorderToolCallSchema = {
  type: "object",
  properties: {
    ...editorToolCallProperties,
    name: { const: "nodes.reorder" },
    arguments: {
      type: "object",
      properties: {
        ...persistentTargetArguments,
        kind: { enum: ["front", "back", "forward", "backward"] },
      },
      required: ["targetIds", "kind", "expectedRevision", "fencingToken"],
      additionalProperties: false,
    },
  },
  required: editorToolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const nodesAlignToolCallSchema = {
  type: "object",
  properties: {
    ...editorToolCallProperties,
    name: { const: "nodes.align" },
    arguments: {
      type: "object",
      properties: {
        ...persistentTargetArguments,
        targetIds: { ...persistentTargetIdsSchema, minItems: 2 },
        kind: { enum: ["left", "right", "top", "bottom", "hcenter", "vcenter"] },
      },
      required: ["targetIds", "kind", "expectedRevision", "fencingToken"],
      additionalProperties: false,
    },
  },
  required: editorToolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const nodesDistributeToolCallSchema = {
  type: "object",
  properties: {
    ...editorToolCallProperties,
    name: { const: "nodes.distribute" },
    arguments: {
      type: "object",
      properties: {
        ...persistentTargetArguments,
        targetIds: { ...persistentTargetIdsSchema, minItems: 3 },
        kind: { enum: ["hspace", "vspace"] },
      },
      required: ["targetIds", "kind", "expectedRevision", "fencingToken"],
      additionalProperties: false,
    },
  },
  required: editorToolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const agentEditorToolCallSchema = {
  anyOf: [
    workspaceGetSummaryToolCallSchema,
    canvasGetSettingsToolCallSchema,
    nodesFindToolCallSchema,
    nodesGetToolCallSchema,
    selectionGetToolCallSchema,
    materialsListToolCallSchema,
    historyGetSummaryToolCallSchema,
    selectionSetToolCallSchema,
    nodesCreateToolCallSchema,
    pipesCreateToolCallSchema,
    nodesDuplicateToolCallSchema,
    nodesDeleteToolCallSchema,
    nodesMoveToolCallSchema,
    nodesTransformToolCallSchema,
    nodesSetNameToolCallSchema,
    nodesSetTextToolCallSchema,
    nodesSetAppearanceToolCallSchema,
    nodesSetVisibilityToolCallSchema,
    nodesReorderToolCallSchema,
    nodesAlignToolCallSchema,
    nodesDistributeToolCallSchema,
    canvasUpdateSettingsToolCallSchema,
    historyUndoToolCallSchema,
    historyRedoToolCallSchema,
    ...activeTopologyAgentEditorToolCallSchema.anyOf,
    ...motionModelToolCallSchema.anyOf,
  ],
} as const satisfies JSONSchema;

export type AgentEditorToolCall = FromSchema<typeof agentEditorToolCallSchema>;
export const agentEditorToolCallV4Schema = agentEditorToolCallSchema;
export type AgentEditorToolCallV4 = AgentEditorToolCall;
export const agentEditorToolCallV5Schema = agentEditorToolCallSchema;
export type AgentEditorToolCallV5 = AgentEditorToolCall;
export const agentEditorToolCallV6Schema = agentEditorToolCallSchema;
export type AgentEditorToolCallV6 = AgentEditorToolCall;
export const agentEditorToolCallV7Schema = agentEditorToolCallSchema;
export type AgentEditorToolCallV7 = AgentEditorToolCall;
export const agentEditorToolCallV8Schema = agentEditorToolCallSchema;
export type AgentEditorToolCallV8 = AgentEditorToolCall;
export const agentEditorToolCallV9Schema = agentEditorToolCallSchema;
export type AgentEditorToolCallV9 = AgentEditorToolCall;
export type ReadOnlyEditorToolName = (typeof READ_ONLY_EDITOR_TOOL_NAMES)[number];
export type ReadOnlyEditorToolCall = Extract<AgentEditorToolCall, { name: ReadOnlyEditorToolName }>;
export type PersistentCanvasToolName = (typeof PERSISTENT_CANVAS_TOOL_NAMES)[number];
export type PersistentCanvasToolCall = Extract<
  AgentEditorToolCall,
  { name: PersistentCanvasToolName }
>;

export function isPersistentCanvasToolName(
  name: AgentEditorToolCall["name"],
): name is PersistentCanvasToolName {
  return (PERSISTENT_CANVAS_TOOL_NAMES as readonly string[]).includes(name);
}

export function isReadOnlyEditorToolCall(
  toolCall: AgentEditorToolCall,
): toolCall is ReadOnlyEditorToolCall {
  return (READ_ONLY_EDITOR_TOOL_NAMES as readonly string[]).includes(toolCall.name);
}

export function isPersistentCanvasToolCall(
  toolCall: AgentEditorToolCall,
): toolCall is PersistentCanvasToolCall {
  return isPersistentCanvasToolName(toolCall.name);
}

export const connectionPortProjectionSchema = {
  type: "object",
  properties: {
    nodeId: { type: "string", minLength: 1 },
    portId: { type: "string", minLength: 1 },
    name: { type: "string", minLength: 1 },
    description: { type: "string" },
    role: { enum: ["inlet", "outlet", "bidirectional"] },
    category: { type: "string", minLength: 1 },
    medium: { type: "string", minLength: 1 },
    worldPosition: worldPointSchema,
    worldDirection: worldPointSchema,
    occupied: { type: "boolean" },
    occupiedByConnectionId: { type: "string", minLength: 1 },
  },
  required: [
    "nodeId",
    "portId",
    "name",
    "role",
    "category",
    "worldPosition",
    "worldDirection",
    "occupied",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

const nodeProjectionSchema = {
  type: "object",
  properties: {
    id: { type: "string", minLength: 1 },
    name: { type: "string" },
    type: { type: "string", minLength: 1 },
    bounds: worldBoundsSchema,
    visible: { type: "boolean" },
    visual: { type: "object", additionalProperties: true },
    geometryData: { type: "object", additionalProperties: true },
    businessData: { type: "object", additionalProperties: true },
    connectionPorts: {
      type: "array",
      items: connectionPortProjectionSchema,
    },
  },
  additionalProperties: false,
} as const satisfies JSONSchema;

const materialProjectionSchema = {
  type: "object",
  properties: {
    type: { type: "string", minLength: 1 },
    name: { type: "string" },
    category: { type: "string" },
    thumbnail: { type: "string" },
    defaultVisual: { type: "object", additionalProperties: true },
  },
  additionalProperties: false,
} as const satisfies JSONSchema;

const pagedNodeResultDataSchema = {
  type: "object",
  properties: {
    documentRevision: { type: "integer", minimum: 0 },
    items: { type: "array", maxItems: 50, items: nodeProjectionSchema },
    total: { type: "integer", minimum: 0 },
    nextCursor: { type: "string", minLength: 1 },
  },
  required: ["documentRevision", "items", "total"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const editorToolErrorDataSchema = {
  type: "object",
  properties: {
    documentRevision: { type: "integer", minimum: 0 },
    error: {
      type: "object",
      properties: {
        code: { type: "string", minLength: 1 },
        message: { type: "string", minLength: 1, maxLength: 500 },
      },
      required: ["code", "message"],
      additionalProperties: false,
    },
  },
  required: ["documentRevision", "error"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const canvasUnderlaySummarySchema = {
  type: "object",
  properties: {
    kind: { const: "pdf" },
    width: { type: "integer", minimum: 1, maximum: 16384 },
    height: { type: "integer", minimum: 1, maximum: 16384 },
    page: { type: "integer", minimum: 1 },
    visible: { type: "boolean" },
  },
  required: ["kind", "width", "height", "page", "visible"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export type CanvasUnderlaySummary = FromSchema<typeof canvasUnderlaySummarySchema>;

const nullableCanvasUnderlaySummarySchema = {
  anyOf: [canvasUnderlaySummarySchema, { type: "null" }],
} as const satisfies JSONSchema;

const editorToolResultDataSchema = {
  anyOf: [
    {
      type: "object",
      properties: {
        documentRevision: { type: "integer", minimum: 0 },
        snapshotRevision: { type: "integer", minimum: 0 },
        nodeCount: { type: "integer", minimum: 0 },
        selectedCount: { type: "integer", minimum: 0 },
        materialCount: { type: "integer", minimum: 0 },
        underlay: nullableCanvasUnderlaySummarySchema,
      },
      required: [
        "documentRevision",
        "snapshotRevision",
        "nodeCount",
        "selectedCount",
        "materialCount",
      ],
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        documentRevision: { type: "integer", minimum: 0 },
        settings: {
          type: "object",
          properties: {
            sizeMode: { type: "string" },
            fixedSize: {
              type: "object",
              properties: { width: { type: "number" }, height: { type: "number" } },
              required: ["width", "height"],
              additionalProperties: false,
            },
            backgroundColor: { type: "string" },
            grid: { type: "object", additionalProperties: true },
            snapping: {
              type: "object",
              properties: { enabled: { type: "boolean" } },
              required: ["enabled"],
              additionalProperties: false,
            },
            underlay: nullableCanvasUnderlaySummarySchema,
          },
          additionalProperties: false,
        },
      },
      required: ["documentRevision", "settings"],
      additionalProperties: false,
    },
    pagedNodeResultDataSchema,
    {
      type: "object",
      properties: {
        documentRevision: { type: "integer", minimum: 0 },
        items: { type: "array", maxItems: 50, items: materialProjectionSchema },
        total: { type: "integer", minimum: 0 },
        nextCursor: { type: "string", minLength: 1 },
      },
      required: ["documentRevision", "items", "total"],
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        documentRevision: { type: "integer", minimum: 0 },
        canUndo: { type: "boolean" },
        canRedo: { type: "boolean" },
        undoTarget: historyTargetSchema,
        redoTarget: historyTargetSchema,
      },
      required: ["documentRevision", "canUndo", "canRedo"],
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        documentRevision: { type: "integer", minimum: 0 },
        previousDocumentRevision: { type: "integer", minimum: 0 },
        targetIds: {
          type: "array",
          maxItems: 50,
          uniqueItems: true,
          items: { type: "string", minLength: 1 },
        },
        resolvedPorts: {
          type: "array",
          maxItems: 50,
          uniqueItems: true,
          items: {
            type: "object",
            properties: {
              nodeId: { type: "string", minLength: 1 },
              portId: { type: "string", minLength: 1 },
            },
            required: ["nodeId", "portId"],
            additionalProperties: false,
          },
        },
        selectionHint: {
          type: "object",
          properties: {
            kind: { const: "replace" },
            targetIds: {
              type: "array",
              maxItems: 50,
              uniqueItems: true,
              items: { type: "string", minLength: 1 },
            },
          },
          required: ["kind", "targetIds"],
          additionalProperties: false,
        },
      },
      required: ["documentRevision", "targetIds"],
      additionalProperties: false,
    },
    clarificationDataSchema,
    editorToolErrorDataSchema,
  ],
} as const satisfies JSONSchema;

const legacyAgentEditorToolResultSchema = {
  type: "object",
  properties: {
    toolCallId: { type: "string", minLength: 1 },
    name: {
      enum: [
        "workspace.get_summary",
        "canvas.get_settings",
        "nodes.find",
        "nodes.get",
        "selection.get",
        "materials.list",
        "history.get_summary",
        "selection.set",
        ...PERSISTENT_CANVAS_TOOL_NAMES,
      ],
    },
    status: {
      enum: [
        "changed",
        "noop",
        "failed",
        "rejected",
        "revision_conflict",
        "needs_clarification",
        "reconciliation_required",
      ],
    },
    summary: { type: "string", maxLength: 500 },
    data: editorToolResultDataSchema,
  },
  required: ["toolCallId", "name", "status", "summary", "data"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const agentEditorToolResultSchema = {
  anyOf: [
    legacyAgentEditorToolResultSchema,
    ...topologyAgentEditorToolResultSchema.anyOf,
    ...motionAgentEditorToolResultSchema.anyOf,
  ],
} as const satisfies JSONSchema;

export type AgentEditorToolResult = FromSchema<typeof agentEditorToolResultSchema>;
export const agentEditorToolResultV4Schema = agentEditorToolResultSchema;
export type AgentEditorToolResultV4 = AgentEditorToolResult;
export const agentEditorToolResultV5Schema = agentEditorToolResultSchema;
export type AgentEditorToolResultV5 = AgentEditorToolResult;
export const agentEditorToolResultV6Schema = agentEditorToolResultSchema;
export type AgentEditorToolResultV6 = AgentEditorToolResult;
export const agentEditorToolResultV7Schema = agentEditorToolResultSchema;
export type AgentEditorToolResultV7 = AgentEditorToolResult;
export const agentEditorToolResultV8Schema = agentEditorToolResultSchema;
export type AgentEditorToolResultV8 = AgentEditorToolResult;
export const agentEditorToolResultV9Schema = agentEditorToolResultSchema;
export type AgentEditorToolResultV9 = AgentEditorToolResult;

export const actionProposalSchema = {
  type: "object",
  properties: {
    proposalId: { type: "string", minLength: 1 },
    toolCallId: { type: "string", minLength: 1 },
    toolName: { enum: PERSISTENT_CANVAS_TOOL_NAMES },
    arguments: { type: "object", additionalProperties: true },
    targetIds: {
      type: "array",
      maxItems: 50,
      uniqueItems: true,
      items: { type: "string", minLength: 1 },
    },
    impact: {
      type: "object",
      properties: {
        affectedObjectCount: { type: "integer", minimum: 0 },
        documentObjectCount: { type: "integer", minimum: 0 },
        documentFraction: { type: "number", minimum: 0, maximum: 1 },
        summary: { type: "string", minLength: 1, maxLength: 500 },
      },
      required: ["affectedObjectCount", "documentObjectCount", "documentFraction", "summary"],
      additionalProperties: false,
    },
    documentRevision: { type: "integer", minimum: 0 },
  },
  required: [
    "proposalId",
    "toolCallId",
    "toolName",
    "arguments",
    "targetIds",
    "impact",
    "documentRevision",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

export type ActionProposal = FromSchema<typeof actionProposalSchema>;

export const agentExecutionReceiptSchema = {
  type: "object",
  properties: {
    documentRef: { type: "string", minLength: 1 },
    toolCallId: { type: "string", minLength: 1 },
    batchId: { type: "string", minLength: 1 },
    fencingToken: writeLeaseFencingTokenSchema,
    argumentsHash: { type: "string", pattern: "^[a-f0-9]{64}$" },
    expectedRevision: { type: "integer", minimum: 0 },
    beforeRevision: { type: "integer", minimum: 0 },
    afterRevision: { type: "integer", minimum: 0 },
    result: agentEditorToolResultSchema,
    commit: {
      type: "object",
      properties: {
        commitId: { type: "string", minLength: 1 },
        revision: { type: "integer", minimum: 0 },
      },
      required: ["commitId", "revision"],
      additionalProperties: false,
    },
  },
  required: [
    "documentRef",
    "toolCallId",
    "batchId",
    "fencingToken",
    "argumentsHash",
    "expectedRevision",
    "beforeRevision",
    "afterRevision",
    "result",
    "commit",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

export type AgentExecutionReceipt = FromSchema<typeof agentExecutionReceiptSchema>;

export const toolResultCommandSchema = {
  type: "object",
  properties: {
    ...commandEnvelopeProperties,
    commandType: { const: "tool.result" },
    payload: {
      type: "object",
      properties: {
        turnId: turnTargetSchema,
        result: agentEditorToolResultSchema,
      },
      required: ["turnId", "result"],
      additionalProperties: false,
    },
  },
  required: commandEnvelopeRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const toolReceiptCommandSchema = {
  type: "object",
  properties: {
    ...commandEnvelopeProperties,
    commandType: { const: "tool.receipt" },
    payload: {
      type: "object",
      properties: {
        turnId: turnTargetSchema,
        receipt: agentExecutionReceiptSchema,
      },
      required: ["turnId", "receipt"],
      additionalProperties: false,
    },
  },
  required: commandEnvelopeRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const toolResolveClarificationCommandSchema = {
  type: "object",
  properties: {
    ...commandEnvelopeProperties,
    commandType: { const: "tool.resolve_clarification" },
    payload: {
      type: "object",
      properties: {
        turnId: turnTargetSchema,
        toolCallId: { type: "string", minLength: 1 },
        candidateId: { type: "string", minLength: 1 },
        documentRevision: { type: "integer", minimum: 0 },
      },
      required: ["turnId", "toolCallId", "candidateId"],
      additionalProperties: false,
    },
  },
  required: commandEnvelopeRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const toolRequestApprovalCommandSchema = {
  type: "object",
  properties: {
    ...commandEnvelopeProperties,
    commandType: { const: "tool.request_approval" },
    payload: {
      type: "object",
      properties: {
        turnId: turnTargetSchema,
        proposal: actionProposalSchema,
      },
      required: ["turnId", "proposal"],
      additionalProperties: false,
    },
  },
  required: commandEnvelopeRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const toolResolveApprovalCommandSchema = {
  type: "object",
  properties: {
    ...commandEnvelopeProperties,
    commandType: { const: "tool.resolve_approval" },
    payload: {
      type: "object",
      properties: {
        turnId: turnTargetSchema,
        proposalId: { type: "string", minLength: 1 },
        decision: { enum: ["approved", "rejected", "expired"] },
        documentRevision: { type: "integer", minimum: 0 },
      },
      required: ["turnId", "proposalId", "decision", "documentRevision"],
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
    conversationSettingsUpdateCommandSchema,
    turnStartCommandSchema,
    turnSteerCommandSchema,
    turnStopCommandSchema,
    turnStopAndStartCommandSchema,
    turnInterruptCommandSchema,
    turnResumeCommandSchema,
    turnContinueCommandSchema,
    writeLeaseAcquireCommandSchema,
    writeLeaseRenewCommandSchema,
    writeLeaseReleaseCommandSchema,
    writeLeaseTakeoverCommandSchema,
    toolResultCommandSchema,
    toolReceiptCommandSchema,
    toolResolveClarificationCommandSchema,
    toolRequestApprovalCommandSchema,
    toolResolveApprovalCommandSchema,
  ],
} as const satisfies JSONSchema;
export type AgentCommand = FromSchema<typeof agentCommandSchema>;

export const agentCommandV1Schema = {
  allOf: [
    agentCommandSchema,
    {
      type: "object",
      properties: { protocolVersion: { const: AGENT_PROTOCOL_V1 } },
      required: ["protocolVersion"],
    },
  ],
} as const satisfies JSONSchema;
export const agentCommandV2Schema = {
  allOf: [
    agentCommandSchema,
    {
      type: "object",
      properties: { protocolVersion: { const: AGENT_PROTOCOL_V2 } },
      required: ["protocolVersion"],
    },
  ],
} as const satisfies JSONSchema;
export type AgentCommandV1 = WithAgentProtocolVersion<
  Exclude<AgentCommand, { commandType: "conversation.settings.update" }>,
  typeof AGENT_PROTOCOL_V1
>;
export type AgentCommandV2 = WithAgentProtocolVersion<AgentCommand, typeof AGENT_PROTOCOL_V2>;

const eventEnvelopeProperties = {
  streamItemType: { const: "event" },
  protocolVersion: { enum: SUPPORTED_AGENT_PROTOCOL_VERSIONS },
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

const conversationCreatedEventV1Schema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    protocolVersion: { const: AGENT_PROTOCOL_V1 },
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

const conversationCreatedEventV2Schema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    protocolVersion: { const: AGENT_PROTOCOL_V2 },
    eventType: { const: "conversation.created" },
    payload: {
      type: "object",
      properties: {
        title: { type: "string", minLength: 1, maxLength: 160, pattern: "\\S" },
        settings: agentConversationSettingsSchema,
      },
      required: ["title", "settings"],
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "payload"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const conversationSettingsUpdatedEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    protocolVersion: { const: AGENT_PROTOCOL_V2 },
    eventType: { const: "conversation.settings_updated" },
    payload: agentConversationSettingsSchema,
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

const turnReconciliationRequiredEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "turn.reconciliation_required" },
    payload: {
      type: "object",
      properties: {
        status: { const: "reconciliation_required" },
        toolCallId: { type: "string", minLength: 1 },
        summary: { type: "string", minLength: 1, maxLength: 500 },
      },
      required: ["status", "toolCallId", "summary"],
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "turnId", "payload"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const executionBatchEffectSchema = {
  type: "object",
  properties: {
    toolCallId: { type: "string", minLength: 1 },
    name: {
      enum: [
        "workspace.get_summary",
        "canvas.get_settings",
        "nodes.find",
        "nodes.get",
        "selection.get",
        "materials.list",
        "history.get_summary",
        "selection.set",
        ...PERSISTENT_CANVAS_TOOL_NAMES,
      ],
    },
    summary: { type: "string", maxLength: 500 },
  },
  required: ["toolCallId", "name", "summary"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const batchEffectCommittedEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "batch.effect_committed" },
    payload: {
      type: "object",
      properties: {
        effect: executionBatchEffectSchema,
        committedEffectCount: { type: "integer", minimum: 1 },
      },
      required: ["effect", "committedEffectCount"],
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "turnId", "batchId", "payload"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const turnPartiallyCompletedEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "turn.partially_completed" },
    payload: {
      type: "object",
      properties: {
        status: { const: "partially_completed" },
        completed: {
          type: "array",
          minItems: 1,
          uniqueItems: true,
          items: executionBatchEffectSchema,
        },
        incomplete: {
          type: "array",
          minItems: 1,
          uniqueItems: true,
          items: executionBatchEffectSchema,
        },
        error: {
          type: "object",
          properties: {
            code: { type: "string", minLength: 1 },
            message: { type: "string", minLength: 1, maxLength: 500 },
          },
          required: ["code", "message"],
          additionalProperties: false,
        },
      },
      required: ["status", "completed", "incomplete", "error"],
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "turnId", "batchId", "payload"],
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

const turnInterruptedEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "turn.interrupted" },
    payload: {
      type: "object",
      properties: {
        status: { const: "interrupted" },
        reason: { const: "document_revision_changed" },
        previousDocumentRevision: { type: "integer", minimum: 0 },
        documentRevision: { type: "integer", minimum: 0 },
      },
      required: ["status", "reason", "previousDocumentRevision", "documentRevision"],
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
          enum: [
            "awaiting_approval",
            "awaiting_clarification",
            "awaiting_tool_result",
            "awaiting_write_lease",
          ],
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
      anyOf: [
        {
          type: "object",
          properties: {
            status: { const: "queued" },
            budget: agentAutonomyBudgetSchema,
          },
          required: ["status", "budget"],
          additionalProperties: false,
        },
        {
          type: "object",
          properties: {
            status: { const: "queued" },
            reason: { const: "partial_correction" },
          },
          required: ["status", "reason"],
          additionalProperties: false,
        },
        {
          type: "object",
          properties: {
            status: { const: "queued" },
            reason: { const: "revision_resume" },
            documentRevision: { type: "integer", minimum: 0 },
          },
          required: ["status", "reason", "documentRevision"],
          additionalProperties: false,
        },
      ],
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

const toolRequestedEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "tool_call.requested" },
    payload: {
      type: "object",
      properties: {
        summary: { type: "string", maxLength: 500 },
        toolCall: agentEditorToolCallSchema,
        argumentsHash: { type: "string", pattern: "^[a-f0-9]{64}$" },
        approvedProposalId: { type: "string", minLength: 1 },
      },
      required: ["summary", "toolCall"],
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "turnId", "payload"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const toolApprovalRequestedEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "tool_call.approval_requested" },
    payload: {
      type: "object",
      properties: { proposal: actionProposalSchema },
      required: ["proposal"],
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "turnId", "payload"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const toolApprovalResolvedEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "tool_call.approval_resolved" },
    payload: {
      type: "object",
      properties: {
        proposalId: { type: "string", minLength: 1 },
        toolCallId: { type: "string", minLength: 1 },
        decision: { enum: ["approved", "rejected", "expired"] },
        reason: { type: "string", minLength: 1, maxLength: 500 },
      },
      required: ["proposalId", "toolCallId", "decision"],
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "turnId", "payload"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const toolClarificationEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "tool_call.needs_clarification" },
    payload: {
      type: "object",
      properties: {
        summary: { type: "string", maxLength: 500 },
        result: agentEditorToolResultSchema,
      },
      required: ["summary", "result"],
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

const editorToolExecutionEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { enum: ["tool_call.completed", "tool_call.failed"] },
    payload: {
      type: "object",
      properties: {
        summary: { type: "string", maxLength: 500 },
        result: agentEditorToolResultSchema,
      },
      required: ["summary", "result"],
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "turnId", "payload"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const writeLeaseActiveEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { enum: ["write_lease.acquired", "write_lease.renewed"] },
    payload: writeLeaseSchema,
  },
  required: [...eventEnvelopeRequired, "payload"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const writeLeaseLostEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "write_lease.lost" },
    payload: {
      type: "object",
      properties: {
        ownerId: writeLeaseOwnerIdSchema,
        fencingToken: writeLeaseFencingTokenSchema,
        reason: { enum: ["expired", "taken_over", "document_revision_changed"] },
        lostAt: { type: "string", format: "date-time" },
      },
      required: ["ownerId", "fencingToken", "reason", "lostAt"],
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "payload"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const writeLeaseReleasedEventSchema = {
  type: "object",
  properties: {
    ...eventEnvelopeProperties,
    eventType: { const: "write_lease.released" },
    payload: {
      type: "object",
      properties: {
        ownerId: writeLeaseOwnerIdSchema,
        fencingToken: writeLeaseFencingTokenSchema,
        releasedAt: { type: "string", format: "date-time" },
      },
      required: ["ownerId", "fencingToken", "releasedAt"],
      additionalProperties: false,
    },
  },
  required: [...eventEnvelopeRequired, "payload"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const agentEventSchema = {
  anyOf: [
    conversationCreatedEventV1Schema,
    conversationCreatedEventV2Schema,
    conversationSettingsUpdatedEventSchema,
    conversationTitleUpdatedEventSchema,
    conversationLifecycleEventSchema,
    userMessageEventSchema,
    steeringMessageEventSchema,
    turnQueuedEventSchema,
    turnStartedEventSchema,
    turnCompletedEventSchema,
    turnFailedEventSchema,
    turnReconciliationRequiredEventSchema,
    turnPartiallyCompletedEventSchema,
    turnStopRequestedEventSchema,
    turnStoppedEventSchema,
    turnInterruptedEventSchema,
    turnWaitingForInputEventSchema,
    turnWaitingForContinueEventSchema,
    turnContinuedEventSchema,
    planCreatedEventSchema,
    planUpdatedEventSchema,
    contentBlockCompletedEventSchema,
    toolRequestedEventSchema,
    toolApprovalRequestedEventSchema,
    toolApprovalResolvedEventSchema,
    toolClarificationEventSchema,
    editorToolExecutionEventSchema,
    toolExecutionEventSchema,
    batchEffectCommittedEventSchema,
    writeLeaseActiveEventSchema,
    writeLeaseLostEventSchema,
    writeLeaseReleasedEventSchema,
  ],
} as const satisfies JSONSchema;

export type AgentEvent = FromSchema<typeof agentEventSchema>;

export const agentEventV1Schema = {
  allOf: [
    agentEventSchema,
    {
      type: "object",
      properties: { protocolVersion: { const: AGENT_PROTOCOL_V1 } },
      required: ["protocolVersion"],
    },
  ],
} as const satisfies JSONSchema;
export const agentEventV2Schema = {
  allOf: [
    agentEventSchema,
    {
      type: "object",
      properties: { protocolVersion: { const: AGENT_PROTOCOL_V2 } },
      required: ["protocolVersion"],
    },
  ],
} as const satisfies JSONSchema;
export type AgentEventV1 = WithAgentProtocolVersion<
  Exclude<AgentEvent, { protocolVersion: typeof AGENT_PROTOCOL_V2 }>,
  typeof AGENT_PROTOCOL_V1
>;
export type AgentEventV2 = WithAgentProtocolVersion<
  Exclude<AgentEvent, { protocolVersion: typeof AGENT_PROTOCOL_V1 }>,
  typeof AGENT_PROTOCOL_V2
>;

export const contentDeltaSchema = {
  type: "object",
  properties: {
    streamItemType: { const: "content_delta" },
    protocolVersion: { enum: SUPPORTED_AGENT_PROTOCOL_VERSIONS },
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
    protocolVersion: { enum: SUPPORTED_AGENT_PROTOCOL_VERSIONS },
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

export const agentStreamItemV1Schema = {
  allOf: [
    agentStreamItemSchema,
    {
      type: "object",
      properties: { protocolVersion: { const: AGENT_PROTOCOL_V1 } },
      required: ["protocolVersion"],
    },
  ],
} as const satisfies JSONSchema;
export const agentStreamItemV2Schema = {
  allOf: [
    agentStreamItemSchema,
    {
      type: "object",
      properties: { protocolVersion: { const: AGENT_PROTOCOL_V2 } },
      required: ["protocolVersion"],
    },
  ],
} as const satisfies JSONSchema;
export type AgentStreamItemV1 = WithAgentProtocolVersion<
  Exclude<AgentStreamItem, { protocolVersion: typeof AGENT_PROTOCOL_V2 }>,
  typeof AGENT_PROTOCOL_V1
>;
export type AgentStreamItemV2 = WithAgentProtocolVersion<
  Exclude<AgentStreamItem, { protocolVersion: typeof AGENT_PROTOCOL_V1 }>,
  typeof AGENT_PROTOCOL_V2
>;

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
    writeLease: writeLeaseSchema,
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
