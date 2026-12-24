import type { FromSchema, JSONSchema } from "json-schema-to-ts";

import { clarificationDataSchema } from "./schema-primitives.js";

export const MOTION_INSPECT_AGENT_TOOL_CATALOG_VERSION = 5 as const;

export const MOTION_READ_ONLY_EDITOR_TOOL_NAMES = [
  "motion.inspect",
  "motion.rules.find",
  "motion.fields.list",
  "motion.templates.list",
] as const;

const nonEmptyStringSchema = { type: "string", minLength: 1 } as const;
const documentRevisionSchema = { type: "integer", minimum: 0 } as const;
const toolCallProperties = {
  toolCallId: nonEmptyStringSchema,
} as const;
const toolCallRequired = ["toolCallId", "name", "arguments"] as const;
const paginationProperties = {
  cursor: nonEmptyStringSchema,
  limit: { type: "integer", minimum: 1, maximum: 50 },
} as const;

const nodeTargetQuerySchema = {
  type: "object",
  properties: {
    name: nonEmptyStringSchema,
    nameMatch: { enum: ["exact", "contains"] },
    types: {
      type: "array",
      minItems: 1,
      maxItems: 20,
      uniqueItems: true,
      items: nonEmptyStringSchema,
    },
    selected: { type: "boolean" },
  },
  additionalProperties: false,
} as const satisfies JSONSchema;

const motionRuleKindSchema = {
  enum: [
    "rotation",
    "styles",
    "rangeFill",
    "mechanical",
    "transform",
    "emphasis",
    "travel",
    "trace",
    "events",
    "custom",
    "flow",
  ],
} as const satisfies JSONSchema;

const motionRuleStatusSchema = {
  enum: ["pending", "error", "enabled", "disabled", "active"],
} as const satisfies JSONSchema;

export const motionInspectToolCallSchema = {
  type: "object",
  properties: {
    ...toolCallProperties,
    name: { const: "motion.inspect" },
    arguments: {
      type: "object",
      properties: {
        targetId: nonEmptyStringSchema,
        query: nodeTargetQuerySchema,
      },
      additionalProperties: false,
    },
  },
  required: toolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionRulesFindToolCallSchema = {
  type: "object",
  properties: {
    ...toolCallProperties,
    name: { const: "motion.rules.find" },
    arguments: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: {
            nodeIds: {
              type: "array",
              minItems: 1,
              maxItems: 50,
              uniqueItems: true,
              items: nonEmptyStringSchema,
            },
            kinds: {
              type: "array",
              minItems: 1,
              maxItems: 11,
              uniqueItems: true,
              items: motionRuleKindSchema,
            },
            connectionId: nonEmptyStringSchema,
            deviceId: nonEmptyStringSchema,
            propertyId: nonEmptyStringSchema,
            statuses: {
              type: "array",
              minItems: 1,
              maxItems: 5,
              uniqueItems: true,
              items: motionRuleStatusSchema,
            },
            templateId: nonEmptyStringSchema,
          },
          additionalProperties: false,
        },
        ...paginationProperties,
      },
      additionalProperties: false,
    },
  },
  required: toolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionFieldsListToolCallSchema = {
  type: "object",
  properties: {
    ...toolCallProperties,
    name: { const: "motion.fields.list" },
    arguments: {
      type: "object",
      properties: {
        targetId: nonEmptyStringSchema,
        query: nodeTargetQuerySchema,
        connectionId: nonEmptyStringSchema,
        deviceId: nonEmptyStringSchema,
        includeConnections: { type: "boolean" },
        ...paginationProperties,
      },
      additionalProperties: false,
    },
  },
  required: toolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionTemplatesListToolCallSchema = {
  type: "object",
  properties: {
    ...toolCallProperties,
    name: { const: "motion.templates.list" },
    arguments: {
      type: "object",
      properties: {
        kind: { enum: ["preset", "template"] },
        name: nonEmptyStringSchema,
        templateId: nonEmptyStringSchema,
        nodeId: nonEmptyStringSchema,
        ...paginationProperties,
      },
      additionalProperties: false,
    },
  },
  required: toolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionModelToolCallSchema = {
  anyOf: [
    motionInspectToolCallSchema,
    motionRulesFindToolCallSchema,
    motionFieldsListToolCallSchema,
    motionTemplatesListToolCallSchema,
  ],
} as const satisfies JSONSchema;

export type MotionModelToolCall = FromSchema<typeof motionModelToolCallSchema>;

const scalarValueSchema = {
  anyOf: [{ type: "string" }, { type: "number" }, { type: "boolean" }, { type: "null" }],
} as const satisfies JSONSchema;

const nonNullScalarValueSchema = {
  anyOf: [{ type: "string" }, { type: "number" }, { type: "boolean" }],
} as const satisfies JSONSchema;

export const motionDeviceSummarySchema = {
  type: "object",
  properties: {
    connectionId: nonEmptyStringSchema,
    connectionName: { type: "string" },
    deviceId: nonEmptyStringSchema,
    deviceName: { type: "string" },
  },
  required: ["connectionId", "deviceId"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionTemplateRefSchema = {
  type: "object",
  properties: {
    id: nonEmptyStringSchema,
    version: nonEmptyStringSchema,
    name: { type: "string" },
    kind: { enum: ["preset", "template"] },
    libraryVersion: nonEmptyStringSchema,
    versionMismatch: { type: "boolean" },
    missing: { type: "boolean" },
  },
  required: ["id", "version"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionPartObservationSchema = {
  type: "object",
  properties: {
    kind: { enum: ["body", "marker", "impeller", "valve"] },
    partId: nonEmptyStringSchema,
    version: nonEmptyStringSchema,
    available: { type: "boolean" },
    pivotX: { type: "number" },
    pivotY: { type: "number" },
    source: { enum: ["builtin", "material", "svg_part", "bitmap_layers", "configured_missing"] },
  },
  required: ["kind", "available"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionInputSourceObservationSchema = {
  type: "object",
  properties: {
    slot: {
      enum: [
        "feedback",
        "parameter",
        "direction",
        "condition",
        "style",
        "rangeFill",
        "mechanical",
        "travel",
        "flow",
        "flowSpeed",
      ],
    },
    ruleKind: {
      enum: ["rotation", "styles", "rangeFill", "mechanical", "travel", "flow"],
    },
    ruleId: nonEmptyStringSchema,
    propertyId: { type: "string" },
    device: { anyOf: [motionDeviceSummarySchema, { type: "null" }] },
    inheritedFromOwner: { type: "boolean" },
    origin: { type: "string" },
    sourceId: { type: "string" },
    sampledAt: { type: "number" },
    receivedAt: { type: "number" },
    quality: nonEmptyStringSchema,
    valueVisible: { type: "boolean" },
    value: scalarValueSchema,
    authorizedSummary: { type: "string" },
  },
  required: [
    "slot",
    "ruleKind",
    "propertyId",
    "device",
    "inheritedFromOwner",
    "quality",
    "valueVisible",
    "authorizedSummary",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionDiagnosticReasonSchema = {
  type: "object",
  properties: {
    code: {
      enum: [
        "missing_speed",
        "rule_overridden",
        "playback_paused",
        "static_mode",
        "reduced_motion",
        "design_mode",
        "rule_disabled",
        "missing_part",
        "condition_delayed",
        "waiting_for_data",
        "feedback_offline",
        "feedback_stopped",
        "feedback_issue",
        "style_degraded",
        "rule_unmatched",
        "auth_paused",
        "value_redacted",
      ],
    },
    severity: { enum: ["info", "warning", "error"] },
    message: nonEmptyStringSchema,
    ruleKind: { type: "string" },
    ruleId: { type: "string" },
    ruleName: { type: "string" },
    slot: { type: "string" },
    propertyId: { type: "string" },
    issue: { type: "string" },
    fallback: { type: "string" },
    property: { type: "string" },
    overriddenBy: { enum: ["priority", "order"] },
    winnerRuleId: { type: "string" },
    winnerRuleName: { type: "string" },
  },
  required: ["code", "severity", "message"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionRepairSuggestionSchema = {
  type: "object",
  properties: {
    code: nonEmptyStringSchema,
    message: nonEmptyStringSchema,
    targetSlot: { type: "string" },
    ruleId: { type: "string" },
    propertyId: { type: "string" },
  },
  required: ["code", "message"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const motionRuleSummarySchema = {
  type: "object",
  properties: {
    key: nonEmptyStringSchema,
    kind: motionRuleKindSchema,
    ruleId: nonEmptyStringSchema,
    name: { type: "string" },
    detail: { type: "string" },
    enabled: { type: "boolean" },
    priority: { type: "number" },
    status: motionRuleStatusSchema,
    playback: { type: "string" },
    target: { type: "string" },
    templateRef: {
      type: "object",
      properties: {
        id: nonEmptyStringSchema,
        version: nonEmptyStringSchema,
      },
      required: ["id", "version"],
      additionalProperties: false,
    },
  },
  required: ["key", "kind", "detail", "enabled", "status"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const motionStyleDecisionSchema = {
  type: "object",
  properties: {
    property: nonEmptyStringSchema,
    id: nonEmptyStringSchema,
    winner: nonEmptyStringSchema,
    reason: { enum: ["won", "order", "priority"] },
    final: nonNullScalarValueSchema,
  },
  required: ["property", "id", "winner", "reason"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const motionRotationDiagnosticSchema = {
  type: "object",
  properties: {
    status: nonEmptyStringSchema,
    playback: nonEmptyStringSchema,
    target: nonEmptyStringSchema,
    feedback: { type: "string" },
    feedbackIssue: { type: "string" },
    feedbackFallback: { type: "string" },
    effectiveFeedback: { type: "string" },
    parameterIssue: { type: "string" },
    fallback: { type: "string" },
    parameter: {
      type: "object",
      properties: {
        source: nonEmptyStringSchema,
        target: nonEmptyStringSchema,
        value: { type: "number" },
        clamped: { type: "boolean" },
      },
      required: ["source", "target"],
      additionalProperties: false,
    },
    direction: {
      type: "object",
      properties: {
        source: nonEmptyStringSchema,
        value: scalarValueSchema,
        direction: { type: "string" },
      },
      required: ["source"],
      additionalProperties: false,
    },
    conditions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          path: nonEmptyStringSchema,
          op: nonEmptyStringSchema,
          field: { type: "string" },
          result: { anyOf: [{ type: "boolean" }, { type: "null" }] },
        },
        required: ["path", "op", "result"],
        additionalProperties: false,
      },
    },
    elapsedMs: { type: "number" },
    degrees: { type: "number" },
    current: { type: "number" },
  },
  required: ["status", "playback", "target"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionInspectResultDataSchema = {
  type: "object",
  properties: {
    documentRevision: documentRevisionSchema,
    resolvedTarget: {
      type: "object",
      properties: {
        id: nonEmptyStringSchema,
        name: { type: "string" },
        type: nonEmptyStringSchema,
        visible: { type: "boolean" },
        materialType: nonEmptyStringSchema,
        templateRef: motionTemplateRefSchema,
      },
      required: ["id", "name", "type", "visible", "materialType"],
      additionalProperties: false,
    },
    parts: {
      type: "array",
      items: motionPartObservationSchema,
    },
    effectiveSources: {
      type: "object",
      properties: {
        ownerDevice: { anyOf: [motionDeviceSummarySchema, { type: "null" }] },
        inputs: {
          type: "array",
          items: motionInputSourceObservationSchema,
        },
      },
      required: ["ownerDevice", "inputs"],
      additionalProperties: false,
    },
    rules: {
      type: "array",
      items: motionRuleSummarySchema,
    },
    diagnostics: {
      type: "object",
      properties: {
        available: { type: "boolean" },
        source: { enum: ["live", "simulation", "design", "illustration"] },
        mode: { enum: ["full", "reduced", "static"] },
        paused: { type: "boolean" },
        activeEffects: {
          type: "array",
          items: { type: "string" },
        },
        redactedInputCount: { type: "integer", minimum: 0 },
        rotation: motionRotationDiagnosticSchema,
        styles: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: nonEmptyStringSchema,
              name: { type: "string" },
              priority: { type: "number" },
              status: nonEmptyStringSchema,
              decisions: {
                type: "array",
                items: motionStyleDecisionSchema,
              },
            },
            required: ["id", "name", "priority", "status", "decisions"],
            additionalProperties: false,
          },
        },
        reasons: {
          type: "array",
          items: motionDiagnosticReasonSchema,
        },
        suggestions: {
          type: "array",
          items: motionRepairSuggestionSchema,
        },
      },
      required: [
        "available",
        "source",
        "mode",
        "paused",
        "activeEffects",
        "redactedInputCount",
        "styles",
        "reasons",
        "suggestions",
      ],
      additionalProperties: false,
    },
  },
  required: [
    "documentRevision",
    "resolvedTarget",
    "parts",
    "effectiveSources",
    "rules",
    "diagnostics",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionRulesFindResultDataSchema = {
  type: "object",
  properties: {
    documentRevision: documentRevisionSchema,
    items: {
      type: "array",
      maxItems: 50,
      items: {
        type: "object",
        properties: {
          key: nonEmptyStringSchema,
          nodeId: nonEmptyStringSchema,
          nodeName: { type: "string" },
          nodeType: nonEmptyStringSchema,
          layer: { type: "string" },
          kind: motionRuleKindSchema,
          ruleId: nonEmptyStringSchema,
          detail: { type: "string" },
          enabled: { type: "boolean" },
          status: motionRuleStatusSchema,
          playback: { type: "string" },
          templateRef: {
            type: "object",
            properties: {
              id: nonEmptyStringSchema,
              version: nonEmptyStringSchema,
            },
            required: ["id", "version"],
            additionalProperties: false,
          },
          sources: {
            type: "array",
            items: {
              type: "object",
              properties: {
                connectionId: { type: "string" },
                deviceId: { type: "string" },
                propertyId: { type: "string" },
              },
              required: ["connectionId", "deviceId", "propertyId"],
              additionalProperties: false,
            },
          },
          devices: {
            type: "array",
            items: {
              type: "object",
              properties: {
                connectionId: { type: "string" },
                deviceId: { type: "string" },
              },
              required: ["connectionId", "deviceId"],
              additionalProperties: false,
            },
          },
        },
        required: [
          "key",
          "nodeId",
          "nodeName",
          "nodeType",
          "layer",
          "kind",
          "detail",
          "enabled",
          "status",
          "sources",
          "devices",
        ],
        additionalProperties: false,
      },
    },
    total: { type: "integer", minimum: 0 },
    nextCursor: nonEmptyStringSchema,
  },
  required: ["documentRevision", "items", "total"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionFieldsListResultDataSchema = {
  type: "object",
  properties: {
    documentRevision: documentRevisionSchema,
    resolvedTarget: {
      type: "object",
      properties: {
        id: nonEmptyStringSchema,
        name: { type: "string" },
        type: nonEmptyStringSchema,
      },
      required: ["id", "name", "type"],
      additionalProperties: false,
    },
    ownerDevice: { anyOf: [motionDeviceSummarySchema, { type: "null" }] },
    effectiveSources: {
      type: "array",
      items: {
        type: "object",
        properties: {
          device: motionDeviceSummarySchema,
          origin: { type: "string" },
          sourceId: { type: "string" },
          sampledAt: { type: "number" },
          receivedAt: { type: "number" },
          quality: nonEmptyStringSchema,
          valueVisible: { type: "boolean" },
          authorizedSummary: { type: "string" },
        },
        required: ["device", "quality", "valueVisible", "authorizedSummary"],
        additionalProperties: false,
      },
    },
    fields: {
      type: "array",
      maxItems: 50,
      items: {
        type: "object",
        properties: {
          propertyId: nonEmptyStringSchema,
          label: { type: "string" },
          source: { enum: ["runningStatus", "data"] },
          valueType: nonEmptyStringSchema,
          unit: { anyOf: [{ type: "string" }, { type: "null" }] },
          enumEntries: {
            type: "array",
            items: {
              type: "object",
              properties: {
                value: nonNullScalarValueSchema,
                desc: { type: "string" },
              },
              required: ["value", "desc"],
              additionalProperties: false,
            },
          },
          device: motionDeviceSummarySchema,
          quality: nonEmptyStringSchema,
          valueVisible: { type: "boolean" },
          value: scalarValueSchema,
          authorizedSummary: { type: "string" },
        },
        required: [
          "propertyId",
          "label",
          "source",
          "valueType",
          "unit",
          "enumEntries",
          "device",
          "quality",
          "valueVisible",
          "authorizedSummary",
        ],
        additionalProperties: false,
      },
    },
    connections: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: nonEmptyStringSchema,
          name: { type: "string" },
          enabled: { type: "boolean" },
        },
        required: ["id", "name", "enabled"],
        additionalProperties: false,
      },
    },
    total: { type: "integer", minimum: 0 },
    nextCursor: nonEmptyStringSchema,
  },
  required: ["documentRevision", "effectiveSources", "fields", "total"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionTemplatesListResultDataSchema = {
  type: "object",
  properties: {
    documentRevision: documentRevisionSchema,
    items: {
      type: "array",
      maxItems: 50,
      items: {
        type: "object",
        properties: {
          id: nonEmptyStringSchema,
          version: nonEmptyStringSchema,
          name: { type: "string" },
          kind: { enum: ["preset", "template"] },
          materialType: { type: "string" },
          ruleKinds: {
            type: "array",
            items: { type: "string" },
          },
          referenceCount: { type: "integer", minimum: 0 },
          referencedBy: {
            type: "array",
            items: {
              type: "object",
              properties: {
                nodeId: nonEmptyStringSchema,
                nodeName: { type: "string" },
                version: nonEmptyStringSchema,
                versionMismatch: { type: "boolean" },
              },
              required: ["nodeId", "nodeName", "version", "versionMismatch"],
              additionalProperties: false,
            },
          },
        },
        required: [
          "id",
          "version",
          "name",
          "kind",
          "materialType",
          "ruleKinds",
          "referenceCount",
          "referencedBy",
        ],
        additionalProperties: false,
      },
    },
    missingReferences: {
      type: "array",
      items: {
        type: "object",
        properties: {
          nodeId: nonEmptyStringSchema,
          nodeName: { type: "string" },
          templateId: nonEmptyStringSchema,
          version: nonEmptyStringSchema,
        },
        required: ["nodeId", "nodeName", "templateId", "version"],
        additionalProperties: false,
      },
    },
    total: { type: "integer", minimum: 0 },
    nextCursor: nonEmptyStringSchema,
  },
  required: ["documentRevision", "items", "missingReferences", "total"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const motionErrorDataSchema = {
  type: "object",
  properties: {
    documentRevision: documentRevisionSchema,
    error: {
      type: "object",
      properties: {
        code: nonEmptyStringSchema,
        message: { type: "string", minLength: 1, maxLength: 500 },
      },
      required: ["code", "message"],
      additionalProperties: false,
    },
  },
  required: ["documentRevision", "error"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const motionResolvedTargetIdsDataSchema = {
  type: "object",
  properties: {
    documentRevision: documentRevisionSchema,
    targetIds: {
      type: "array",
      maxItems: 50,
      uniqueItems: true,
      items: nonEmptyStringSchema,
    },
  },
  required: ["documentRevision", "targetIds"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const motionResultEnvelopeProperties = {
  toolCallId: nonEmptyStringSchema,
  summary: { type: "string", maxLength: 500 },
} as const;
const motionResultRequired = ["toolCallId", "name", "status", "summary", "data"] as const;
const motionFailureStatuses = [
  "failed",
  "rejected",
  "revision_conflict",
  "reconciliation_required",
] as const;

export const motionInspectToolResultSchema = {
  anyOf: [
    {
      type: "object",
      properties: {
        ...motionResultEnvelopeProperties,
        name: { const: "motion.inspect" },
        status: { const: "noop" },
        data: { anyOf: [motionInspectResultDataSchema, motionResolvedTargetIdsDataSchema] },
      },
      required: motionResultRequired,
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        ...motionResultEnvelopeProperties,
        name: { const: "motion.inspect" },
        status: { const: "needs_clarification" },
        data: clarificationDataSchema,
      },
      required: motionResultRequired,
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        ...motionResultEnvelopeProperties,
        name: { const: "motion.inspect" },
        status: { enum: motionFailureStatuses },
        data: motionErrorDataSchema,
      },
      required: motionResultRequired,
      additionalProperties: false,
    },
  ],
} as const satisfies JSONSchema;

export const motionRulesFindToolResultSchema = {
  anyOf: [
    {
      type: "object",
      properties: {
        ...motionResultEnvelopeProperties,
        name: { const: "motion.rules.find" },
        status: { const: "noop" },
        data: motionRulesFindResultDataSchema,
      },
      required: motionResultRequired,
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        ...motionResultEnvelopeProperties,
        name: { const: "motion.rules.find" },
        status: { enum: motionFailureStatuses },
        data: motionErrorDataSchema,
      },
      required: motionResultRequired,
      additionalProperties: false,
    },
  ],
} as const satisfies JSONSchema;

export const motionFieldsListToolResultSchema = {
  anyOf: [
    {
      type: "object",
      properties: {
        ...motionResultEnvelopeProperties,
        name: { const: "motion.fields.list" },
        status: { const: "noop" },
        data: { anyOf: [motionFieldsListResultDataSchema, motionResolvedTargetIdsDataSchema] },
      },
      required: motionResultRequired,
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        ...motionResultEnvelopeProperties,
        name: { const: "motion.fields.list" },
        status: { const: "needs_clarification" },
        data: clarificationDataSchema,
      },
      required: motionResultRequired,
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        ...motionResultEnvelopeProperties,
        name: { const: "motion.fields.list" },
        status: { enum: motionFailureStatuses },
        data: motionErrorDataSchema,
      },
      required: motionResultRequired,
      additionalProperties: false,
    },
  ],
} as const satisfies JSONSchema;

export const motionTemplatesListToolResultSchema = {
  anyOf: [
    {
      type: "object",
      properties: {
        ...motionResultEnvelopeProperties,
        name: { const: "motion.templates.list" },
        status: { const: "noop" },
        data: motionTemplatesListResultDataSchema,
      },
      required: motionResultRequired,
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        ...motionResultEnvelopeProperties,
        name: { const: "motion.templates.list" },
        status: { enum: motionFailureStatuses },
        data: motionErrorDataSchema,
      },
      required: motionResultRequired,
      additionalProperties: false,
    },
  ],
} as const satisfies JSONSchema;

export const motionAgentEditorToolResultSchema = {
  anyOf: [
    motionInspectToolResultSchema,
    motionRulesFindToolResultSchema,
    motionFieldsListToolResultSchema,
    motionTemplatesListToolResultSchema,
  ],
} as const satisfies JSONSchema;

export type MotionAgentEditorToolResult = FromSchema<typeof motionAgentEditorToolResultSchema>;
export type MotionInspectResultData = FromSchema<typeof motionInspectResultDataSchema>;
export type MotionRulesFindResultData = FromSchema<typeof motionRulesFindResultDataSchema>;
export type MotionFieldsListResultData = FromSchema<typeof motionFieldsListResultDataSchema>;
export type MotionTemplatesListResultData = FromSchema<typeof motionTemplatesListResultDataSchema>;
export type MotionDeviceSummary = FromSchema<typeof motionDeviceSummarySchema>;
export type MotionTemplateRef = FromSchema<typeof motionTemplateRefSchema>;
export type MotionPartObservation = FromSchema<typeof motionPartObservationSchema>;
export type MotionInputSourceObservation = FromSchema<typeof motionInputSourceObservationSchema>;
export type MotionDiagnosticReason = FromSchema<typeof motionDiagnosticReasonSchema>;
export type MotionRepairSuggestion = FromSchema<typeof motionRepairSuggestionSchema>;
