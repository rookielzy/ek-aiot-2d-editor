import type { FromSchema, JSONSchema } from "json-schema-to-ts";

import { clarificationDataSchema, writeLeaseFencingTokenSchema } from "./schema-primitives.js";

export const MOTION_INSPECT_AGENT_TOOL_CATALOG_VERSION = 5 as const;
export const MOTION_EDIT_AGENT_TOOL_CATALOG_VERSION = 6 as const;
export const MOTION_BATCH_AGENT_TOOL_CATALOG_VERSION = 7 as const;
export const MOTION_SCENARIO_AGENT_TOOL_CATALOG_VERSION = 8 as const;
export const MOTION_AUDIT_AGENT_TOOL_CATALOG_VERSION = 9 as const;

export const MOTION_READ_ONLY_EDITOR_TOOL_NAMES = [
  "motion.inspect",
  "motion.rules.find",
  "motion.fields.list",
  "motion.templates.list",
  "motion.batch.preview",
  "motion.scenario.preview",
  "motion.audit",
] as const;

export const MOTION_PERSISTENT_CANVAS_TOOL_NAMES = [
  "motion.rotation.set",
  "motion.style.upsert",
  "motion.preset.apply",
  "motion.rule.delete",
  "motion.preset.save",
  "motion.batch.apply",
  "motion.sequence.apply",
  "motion.scenario.save",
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

export const motionDeviceInputSchema = {
  type: "object",
  properties: {
    connectionId: nonEmptyStringSchema,
    deviceId: nonEmptyStringSchema,
  },
  required: ["connectionId", "deviceId"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const dataParameterValueSchema = {
  anyOf: [{ type: "string" }, { type: "number" }, { type: "boolean" }],
} as const satisfies JSONSchema;

const motionCalculationInputSchema = {
  type: "object",
  properties: {
    device: motionDeviceInputSchema,
    propertyId: nonEmptyStringSchema,
    unit: { type: "string" },
  },
  required: ["device", "propertyId", "unit"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionCalculationSchema = {
  type: "object",
  properties: {
    expression: { type: "string", minLength: 1, maxLength: 512 },
    unit: { type: "string" },
    inputs: {
      type: "array",
      maxItems: 7,
      items: motionCalculationInputSchema,
    },
  },
  required: ["expression", "unit", "inputs"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const motionConditionOperatorSchema = {
  enum: [
    "eq",
    "ne",
    "gt",
    "gte",
    "lt",
    "lte",
    "inside",
    "outside",
    "oneOf",
    "noneOf",
    "contains",
    "excludes",
    "starts",
    "ends",
    "available",
    "unavailable",
    "missing",
    "bad",
    "expired",
  ],
} as const satisfies JSONSchema;

const motionConditionLeafSchema = {
  type: "object",
  properties: {
    device: motionDeviceInputSchema,
    propertyId: nonEmptyStringSchema,
    type: { enum: ["number", "string", "boolean"] },
    op: motionConditionOperatorSchema,
    values: {
      type: "array",
      maxItems: 128,
      items: dataParameterValueSchema,
    },
    openLeft: { type: "boolean" },
    openRight: { type: "boolean" },
    calculation: motionCalculationSchema,
  },
  required: ["device", "propertyId", "type", "op", "values"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const motionConditionGroupSchema = {
  type: "object",
  properties: {
    op: { enum: ["all", "any", "not"] },
    children: {
      type: "array",
      minItems: 1,
      maxItems: 32,
      items: { type: "object", additionalProperties: true },
    },
  },
  required: ["op", "children"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionConditionSchema = {
  anyOf: [motionConditionLeafSchema, motionConditionGroupSchema],
} as const satisfies JSONSchema;

export const motionTemporalTriggerSchema = {
  type: "object",
  properties: {
    mode: { enum: ["continuous", "enter", "exit", "change", "delta", "crossUp", "crossDown"] },
    exitThreshold: { type: "number" },
    minDelta: { type: "number" },
    windowSamples: { type: "integer", minimum: 2, maximum: 1024 },
    pulseMs: { type: "number", exclusiveMinimum: 0, maximum: 86_400_000 },
    enterMs: { type: "number", minimum: 0, maximum: 86_400_000 },
    exitMs: { type: "number", minimum: 0, maximum: 86_400_000 },
    holdMs: { type: "number", minimum: 0, maximum: 86_400_000 },
    cooldownMs: { type: "number", minimum: 0, maximum: 86_400_000 },
  },
  required: ["mode"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionFallbackActionSchema = {
  anyOf: [
    { enum: ["stop", "restore", "hold", "alert"] },
    {
      type: "object",
      properties: {
        substitute: dataParameterValueSchema,
      },
      required: ["substitute"],
      additionalProperties: false,
    },
  ],
} as const satisfies JSONSchema;

export const motionInputFallbackSchema = {
  type: "object",
  properties: {
    missingDevice: motionFallbackActionSchema,
    missingField: motionFallbackActionSchema,
    empty: motionFallbackActionSchema,
    wrongType: motionFallbackActionSchema,
    expired: motionFallbackActionSchema,
    unmatched: motionFallbackActionSchema,
  },
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionRotationFallbackSchema = {
  type: "object",
  properties: {
    feedback: motionInputFallbackSchema,
    parameter: motionInputFallbackSchema,
  },
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionRotationTimingSchema = {
  type: "object",
  properties: {
    delayMs: { type: "number", minimum: 0 },
    intervalMs: { type: "number", minimum: 0 },
    rate: { type: "number", exclusiveMinimum: 0 },
    initialPercent: { type: "number", minimum: 0, maximum: 100 },
    iterations: { type: "number", minimum: 0 },
    alternate: { type: "boolean" },
    easing: {
      enum: [
        "linear",
        "easeIn",
        "easeOut",
        "easeInOut",
        "sine",
        "quadratic",
        "cubic",
        "quartic",
        "exponential",
        "steps",
      ],
    },
    finish: { enum: ["hold", "reset"] },
    stop: { enum: ["hold", "reset", "decelerate", "cycle", "position", "transition"] },
    stopPercent: { type: "number", minimum: 0, maximum: 100 },
    stopMs: { type: "number", exclusiveMinimum: 0 },
    retrigger: { enum: ["restart", "ignore"] },
  },
  required: [
    "delayMs",
    "intervalMs",
    "rate",
    "initialPercent",
    "iterations",
    "alternate",
    "easing",
    "finish",
    "stop",
    "stopPercent",
    "stopMs",
    "retrigger",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionRotationTargetSchema = {
  anyOf: [
    {
      type: "object",
      properties: { kind: { const: "marker" } },
      required: ["kind"],
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        kind: { const: "impeller" },
        partId: nonEmptyStringSchema,
        version: nonEmptyStringSchema,
      },
      required: ["kind", "partId", "version"],
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        kind: { const: "valve" },
        partId: nonEmptyStringSchema,
        version: nonEmptyStringSchema,
        mode: { enum: ["limits", "percent"] },
        device: motionDeviceInputSchema,
        closedPropertyId: nonEmptyStringSchema,
      },
      required: ["kind", "partId", "version", "mode"],
      additionalProperties: false,
    },
  ],
} as const satisfies JSONSchema;

export const motionRotationFeedbackSchema = {
  type: "object",
  properties: {
    device: motionDeviceInputSchema,
    propertyId: nonEmptyStringSchema,
    running: dataParameterValueSchema,
    offline: dataParameterValueSchema,
  },
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionRotationParameterSchema = {
  anyOf: [
    {
      type: "object",
      properties: {
        source: { const: "constant" },
        target: { const: "angle" },
        value: { type: "number" },
      },
      required: ["source", "target", "value"],
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        source: { const: "direct" },
        target: { enum: ["angle", "rpm"] },
        device: motionDeviceInputSchema,
        propertyId: nonEmptyStringSchema,
        followMs: { type: "number", minimum: 0 },
        followEasing: { const: "easeInOut" },
      },
      required: ["source", "target", "propertyId", "followMs"],
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        source: { const: "linear" },
        target: { enum: ["angle", "rpm"] },
        device: motionDeviceInputSchema,
        propertyId: nonEmptyStringSchema,
        followMs: { type: "number", minimum: 0 },
        followEasing: { const: "easeInOut" },
        inputStart: { type: "number" },
        inputEnd: { type: "number" },
        outputStart: { type: "number" },
        outputEnd: { type: "number" },
      },
      required: [
        "source",
        "target",
        "propertyId",
        "followMs",
        "inputStart",
        "inputEnd",
        "outputStart",
        "outputEnd",
      ],
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        source: { enum: ["piecewise", "curve"] },
        target: { enum: ["angle", "rpm"] },
        device: motionDeviceInputSchema,
        propertyId: nonEmptyStringSchema,
        followMs: { type: "number", minimum: 0 },
        followEasing: { const: "easeInOut" },
        points: { type: "string", minLength: 1, maxLength: 2048 },
      },
      required: ["source", "target", "propertyId", "followMs", "points"],
      additionalProperties: false,
    },
  ],
} as const satisfies JSONSchema;

export const motionDirectionInputSchema = {
  type: "object",
  properties: {
    device: motionDeviceInputSchema,
    propertyId: nonEmptyStringSchema,
    source: { enum: ["direct", "linear", "curve", "piecewise"] },
    points: { type: "string", maxLength: 2048 },
  },
  required: ["device", "propertyId", "source", "points"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionRotationRulePatchSchema = {
  type: "object",
  properties: {
    enabled: { type: "boolean" },
    direction: { enum: ["clockwise", "counterclockwise"] },
    rpm: { type: "number", minimum: 0 },
    pivotX: { type: "number" },
    pivotY: { type: "number" },
    target: motionRotationTargetSchema,
    feedback: motionRotationFeedbackSchema,
    conditions: motionConditionSchema,
    trigger: motionTemporalTriggerSchema,
    parameter: motionRotationParameterSchema,
    parameterPending: { const: true },
    directionInput: motionDirectionInputSchema,
    timing: motionRotationTimingSchema,
    fallback: motionRotationFallbackSchema,
  },
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionStyleRuleInputSchema = {
  type: "object",
  properties: {
    id: nonEmptyStringSchema,
    name: nonEmptyStringSchema,
    priority: { type: "number" },
    enabled: { type: "boolean" },
    device: motionDeviceInputSchema,
    propertyId: nonEmptyStringSchema,
    equals: dataParameterValueSchema,
    min: { type: "number" },
    max: { type: "number" },
    fill: { type: "string" },
    stroke: { type: "string" },
    strokeWidth: { type: "number", minimum: 0 },
    opacity: { type: "number", minimum: 0, maximum: 1 },
    visible: { type: "boolean" },
    gradientTo: { type: "string" },
    alternateWith: { type: "string" },
    periodMs: { type: "number", minimum: 1 },
    lamp: { type: "string" },
    signalText: { type: "string" },
    signalIcon: { type: "string" },
    signalSlot: { enum: ["hot", "cold", "running", "abnormal"] },
    stateImage: { type: "string" },
    panelVisible: { type: "boolean" },
    loadPercent: { type: "boolean" },
    fallback: motionInputFallbackSchema,
  },
  required: ["id", "name", "priority", "enabled", "propertyId"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const motionPresetFieldMappingItemSchema = {
  type: "object",
  properties: {
    from: nonEmptyStringSchema,
    to: nonEmptyStringSchema,
  },
  required: ["from", "to"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionPresetApplySourceSchema = {
  anyOf: [
    {
      type: "object",
      properties: {
        kind: { const: "builtin" },
        preset: { enum: ["pump", "tower", "marker", "valve_percent", "valve_limits"] },
        enabled: { type: "boolean" },
        direction: { enum: ["clockwise", "counterclockwise"] },
        rpm: { type: "number", minimum: 0 },
        pivotX: { type: "number" },
        pivotY: { type: "number" },
        feedback: motionRotationFeedbackSchema,
        parameter: motionRotationParameterSchema,
      },
      required: ["kind", "preset"],
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        kind: { const: "library" },
        entryId: nonEmptyStringSchema,
        mode: { enum: ["adapt", "visual", "full"] },
        merge: { enum: ["append", "replace", "overwrite"] },
        fieldMapping: {
          type: "array",
          maxItems: 50,
          items: motionPresetFieldMappingItemSchema,
        },
      },
      required: ["kind", "entryId"],
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        kind: { const: "detach_template" },
      },
      required: ["kind"],
      additionalProperties: false,
    },
  ],
} as const satisfies JSONSchema;

const motionWriteCommonArguments = {
  expectedRevision: documentRevisionSchema,
  fencingToken: writeLeaseFencingTokenSchema,
} as const;

export const motionRotationSetToolCallSchema = {
  type: "object",
  properties: {
    ...toolCallProperties,
    name: { const: "motion.rotation.set" },
    arguments: {
      type: "object",
      properties: {
        targetId: nonEmptyStringSchema,
        operation: { enum: ["create", "replace", "update"] },
        rule: motionRotationRulePatchSchema,
        clearFields: {
          type: "array",
          minItems: 1,
          maxItems: 9,
          uniqueItems: true,
          items: {
            enum: [
              "target",
              "feedback",
              "conditions",
              "trigger",
              "parameter",
              "parameterPending",
              "directionInput",
              "timing",
              "fallback",
            ],
          },
        },
        ...motionWriteCommonArguments,
      },
      required: ["targetId", "operation", "rule", "expectedRevision", "fencingToken"],
      additionalProperties: false,
    },
  },
  required: toolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionStyleUpsertToolCallSchema = {
  type: "object",
  properties: {
    ...toolCallProperties,
    name: { const: "motion.style.upsert" },
    arguments: {
      type: "object",
      properties: {
        targetId: nonEmptyStringSchema,
        rule: motionStyleRuleInputSchema,
        ...motionWriteCommonArguments,
      },
      required: ["targetId", "rule", "expectedRevision", "fencingToken"],
      additionalProperties: false,
    },
  },
  required: toolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionPresetApplyToolCallSchema = {
  type: "object",
  properties: {
    ...toolCallProperties,
    name: { const: "motion.preset.apply" },
    arguments: {
      type: "object",
      properties: {
        targetId: nonEmptyStringSchema,
        source: motionPresetApplySourceSchema,
        ...motionWriteCommonArguments,
      },
      required: ["targetId", "source", "expectedRevision", "fencingToken"],
      additionalProperties: false,
    },
  },
  required: toolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionRuleDeleteToolCallSchema = {
  type: "object",
  properties: {
    ...toolCallProperties,
    name: { const: "motion.rule.delete" },
    arguments: {
      type: "object",
      properties: {
        targetId: nonEmptyStringSchema,
        ruleKind: motionRuleKindSchema,
        ruleId: nonEmptyStringSchema,
        ...motionWriteCommonArguments,
      },
      required: ["targetId", "ruleKind", "expectedRevision", "fencingToken"],
      additionalProperties: false,
    },
  },
  required: toolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionBatchSourceSchema = {
  anyOf: [
    {
      type: "object",
      properties: {
        kind: { const: "node" },
        nodeId: nonEmptyStringSchema,
      },
      required: ["kind", "nodeId"],
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        kind: { const: "library" },
        entryId: nonEmptyStringSchema,
      },
      required: ["kind", "entryId"],
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        kind: { const: "template_publish" },
        entryId: nonEmptyStringSchema,
        sourceNodeId: nonEmptyStringSchema,
      },
      required: ["kind", "entryId", "sourceNodeId"],
      additionalProperties: false,
    },
  ],
} as const satisfies JSONSchema;

const motionBatchTargetIdsSchema = {
  type: "array",
  minItems: 1,
  maxItems: 50,
  uniqueItems: true,
  items: nonEmptyStringSchema,
} as const satisfies JSONSchema;

export const motionBatchPreviewToolCallSchema = {
  type: "object",
  properties: {
    ...toolCallProperties,
    name: { const: "motion.batch.preview" },
    arguments: {
      type: "object",
      properties: {
        source: motionBatchSourceSchema,
        targetIds: motionBatchTargetIdsSchema,
        targetQuery: nodeTargetQuerySchema,
        mode: { enum: ["adapt", "visual", "full"] },
        merge: { enum: ["append", "replace", "overwrite"] },
        fieldMapping: {
          type: "array",
          maxItems: 50,
          items: motionPresetFieldMappingItemSchema,
        },
      },
      required: ["source"],
      additionalProperties: false,
    },
  },
  required: toolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionPresetSaveToolCallSchema = {
  type: "object",
  properties: {
    ...toolCallProperties,
    name: { const: "motion.preset.save" },
    arguments: {
      type: "object",
      properties: {
        sourceNodeId: nonEmptyStringSchema,
        name: { type: "string", minLength: 1, maxLength: 120, pattern: "\\S" },
        kind: { enum: ["preset", "template"] },
        ...motionWriteCommonArguments,
      },
      required: ["sourceNodeId", "name", "kind", "expectedRevision", "fencingToken"],
      additionalProperties: false,
    },
  },
  required: toolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionBatchApplyToolCallSchema = {
  type: "object",
  properties: {
    ...toolCallProperties,
    name: { const: "motion.batch.apply" },
    arguments: {
      type: "object",
      properties: {
        source: motionBatchSourceSchema,
        targetIds: motionBatchTargetIdsSchema,
        mode: { enum: ["adapt", "visual", "full"] },
        merge: { enum: ["append", "replace", "overwrite"] },
        fieldMapping: {
          type: "array",
          maxItems: 50,
          items: motionPresetFieldMappingItemSchema,
        },
        skippedSubscribers: { enum: ["reject", "keep_previous"] },
        ...motionWriteCommonArguments,
      },
      required: ["source", "targetIds", "expectedRevision", "fencingToken"],
      additionalProperties: false,
    },
  },
  required: toolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionSimulationKindSchema = {
  enum: ["number", "boolean", "string", "enum", "missing", "empty", "expired", "offline", "bad"],
} as const satisfies JSONSchema;

export const motionScenarioInputValueSchema = {
  anyOf: [{ type: "string" }, { type: "number" }, { type: "boolean" }, { type: "null" }],
} as const satisfies JSONSchema;

export const motionScenarioInputSchema = {
  type: "object",
  properties: {
    connectionId: nonEmptyStringSchema,
    deviceId: nonEmptyStringSchema,
    propertyId: nonEmptyStringSchema,
    kind: motionSimulationKindSchema,
    value: motionScenarioInputValueSchema,
  },
  required: ["connectionId", "deviceId", "propertyId", "kind", "value"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionSequenceEasingSchema = {
  anyOf: [
    {
      enum: [
        "linear",
        "easeIn",
        "easeOut",
        "easeInOut",
        "sine",
        "quad",
        "cubic",
        "quart",
        "expo",
        "back",
        "bounce",
        "elastic",
        "steps",
      ],
    },
    {
      type: "object",
      properties: {
        x1: { type: "number", minimum: 0, maximum: 1 },
        y1: { type: "number", minimum: -10, maximum: 10 },
        x2: { type: "number", minimum: 0, maximum: 1 },
        y2: { type: "number", minimum: -10, maximum: 10 },
      },
      required: ["x1", "y1", "x2", "y2"],
      additionalProperties: false,
    },
  ],
} as const satisfies JSONSchema;

export const motionSequenceKeySchema = {
  type: "object",
  properties: {
    at: { type: "integer", minimum: 0 },
    value: { type: "number" },
    easing: motionSequenceEasingSchema,
  },
  required: ["at", "value"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionSequenceInputSchema = {
  type: "object",
  properties: {
    connectionId: nonEmptyStringSchema,
    deviceId: nonEmptyStringSchema,
    propertyId: nonEmptyStringSchema,
    kind: motionSimulationKindSchema,
    value: motionScenarioInputValueSchema,
    keyframes: {
      type: "array",
      minItems: 1,
      maxItems: 64,
      items: motionSequenceKeySchema,
    },
  },
  required: ["connectionId", "deviceId", "propertyId", "kind", "value"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionSequenceRelationSchema = {
  enum: ["same", "start", "finish", "progress", "cycles", "condition", "event"],
} as const satisfies JSONSchema;

export const motionSequenceStepInputSchema = {
  type: "object",
  properties: {
    targetId: nonEmptyStringSchema,
    duration: { type: "integer", minimum: 1 },
    inputs: {
      type: "array",
      minItems: 1,
      maxItems: 50,
      items: motionSequenceInputSchema,
    },
    groups: {
      type: "array",
      minItems: 1,
      maxItems: 16,
      uniqueItems: true,
      items: nonEmptyStringSchema,
    },
    after: nonEmptyStringSchema,
    cycles: { type: "integer", minimum: 0 },
    relation: motionSequenceRelationSchema,
    threshold: { type: "integer", minimum: 1 },
    signal: nonEmptyStringSchema,
    timeoutMs: { type: "integer", minimum: 1 },
    onTimeout: { enum: ["stop", "continue"] },
    delay: { type: "integer", minimum: 0 },
  },
  required: ["targetId", "duration", "inputs"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionScenarioFrameInputSchema = {
  type: "object",
  properties: {
    at: { type: "integer", minimum: 0 },
    inputs: {
      type: "array",
      minItems: 1,
      maxItems: 128,
      items: motionScenarioInputSchema,
    },
  },
  required: ["at", "inputs"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const motionSequencePlanTargetIdsSchema = {
  type: "array",
  minItems: 1,
  maxItems: 50,
  uniqueItems: true,
  items: nonEmptyStringSchema,
} as const satisfies JSONSchema;

const motionScenarioNameSchema = {
  type: "string",
  minLength: 1,
  maxLength: 120,
  pattern: "\\S",
} as const satisfies JSONSchema;

export const motionScenarioPreviewToolCallSchema = {
  type: "object",
  properties: {
    ...toolCallProperties,
    name: { const: "motion.scenario.preview" },
    arguments: {
      type: "object",
      properties: {
        plan: {
          anyOf: [
            {
              type: "object",
              properties: {
                kind: { const: "sequence" },
                steps: {
                  type: "array",
                  minItems: 1,
                  maxItems: 50,
                  items: motionSequenceStepInputSchema,
                },
                clearTargetIds: motionSequencePlanTargetIdsSchema,
              },
              required: ["kind", "steps"],
              additionalProperties: false,
            },
            {
              type: "object",
              properties: {
                kind: { const: "scenario" },
                name: motionScenarioNameSchema,
                frames: {
                  type: "array",
                  minItems: 1,
                  maxItems: 128,
                  items: motionScenarioFrameInputSchema,
                },
                overwriteExisting: { type: "boolean" },
              },
              required: ["kind", "name", "frames"],
              additionalProperties: false,
            },
          ],
        },
      },
      required: ["plan"],
      additionalProperties: false,
    },
  },
  required: toolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionSequenceApplyToolCallSchema = {
  type: "object",
  properties: {
    ...toolCallProperties,
    name: { const: "motion.sequence.apply" },
    arguments: {
      type: "object",
      properties: {
        steps: {
          type: "array",
          minItems: 1,
          maxItems: 50,
          items: motionSequenceStepInputSchema,
        },
        clearTargetIds: motionSequencePlanTargetIdsSchema,
        ...motionWriteCommonArguments,
      },
      required: ["steps", "expectedRevision", "fencingToken"],
      additionalProperties: false,
    },
  },
  required: toolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionScenarioSaveToolCallSchema = {
  type: "object",
  properties: {
    ...toolCallProperties,
    name: { const: "motion.scenario.save" },
    arguments: {
      type: "object",
      properties: {
        name: motionScenarioNameSchema,
        frames: {
          type: "array",
          minItems: 1,
          maxItems: 128,
          items: motionScenarioFrameInputSchema,
        },
        overwriteExisting: { type: "boolean" },
        ...motionWriteCommonArguments,
      },
      required: ["name", "frames", "expectedRevision", "fencingToken"],
      additionalProperties: false,
    },
  },
  required: toolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionAuditCategorySchema = {
  enum: [
    "conflict",
    "binding",
    "static_alternative",
    "package_resource",
    "performance",
    "safety",
    "sequence",
    "target",
    "illustration",
    "fallback",
  ],
} as const satisfies JSONSchema;

export const motionAuditSeveritySchema = {
  enum: ["error", "warning"],
} as const satisfies JSONSchema;

export const motionAuditSourceSchema = {
  enum: [
    "manager",
    "publish_check",
    "project_package",
    "performance_metrics",
    "performance_estimate",
  ],
} as const satisfies JSONSchema;

export const motionAuditRepairToolSchema = {
  enum: [
    "motion.rotation.set",
    "motion.style.upsert",
    "motion.preset.apply",
    "motion.rule.delete",
    "motion.batch.apply",
    "motion.sequence.apply",
  ],
} as const satisfies JSONSchema;

export const motionAuditPreflightKindSchema = {
  enum: [
    "missing_material_resource",
    "missing_motion_part",
    "missing_custom_effect",
    "missing_template_reference",
    "template_version_mismatch",
    "invalid_frame_asset",
    "invalid_svg_part",
    "unsafe_svg_resource",
    "unsafe_underlay_src",
    "unsafe_connection_url",
    "unsafe_endpoint_path",
    "package_budget_exceeded",
  ],
} as const satisfies JSONSchema;

export const motionAuditToolCallSchema = {
  type: "object",
  properties: {
    ...toolCallProperties,
    name: { const: "motion.audit" },
    arguments: {
      type: "object",
      properties: {
        targetIds: {
          type: "array",
          minItems: 1,
          maxItems: 50,
          uniqueItems: true,
          items: nonEmptyStringSchema,
        },
        categories: {
          type: "array",
          minItems: 1,
          maxItems: 10,
          uniqueItems: true,
          items: motionAuditCategorySchema,
        },
        severities: {
          type: "array",
          minItems: 1,
          maxItems: 2,
          uniqueItems: true,
          items: motionAuditSeveritySchema,
        },
        limit: { type: "integer", minimum: 1, maximum: 200 },
      },
      additionalProperties: false,
    },
  },
  required: toolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionPersistentModelToolCallSchema = {
  anyOf: [
    motionRotationSetToolCallSchema,
    motionStyleUpsertToolCallSchema,
    motionPresetApplyToolCallSchema,
    motionRuleDeleteToolCallSchema,
    motionPresetSaveToolCallSchema,
    motionBatchApplyToolCallSchema,
    motionSequenceApplyToolCallSchema,
    motionScenarioSaveToolCallSchema,
  ],
} as const satisfies JSONSchema;

export const motionModelToolCallSchema = {
  anyOf: [
    motionInspectToolCallSchema,
    motionRulesFindToolCallSchema,
    motionFieldsListToolCallSchema,
    motionTemplatesListToolCallSchema,
    motionBatchPreviewToolCallSchema,
    motionScenarioPreviewToolCallSchema,
    motionAuditToolCallSchema,
    ...motionPersistentModelToolCallSchema.anyOf,
  ],
} as const satisfies JSONSchema;

export type MotionPersistentModelToolCall = FromSchema<typeof motionPersistentModelToolCallSchema>;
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
        details: { type: "object", additionalProperties: true },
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

export const motionMutationResultDataSchema = {
  type: "object",
  properties: {
    previousDocumentRevision: documentRevisionSchema,
    documentRevision: documentRevisionSchema,
    targetId: nonEmptyStringSchema,
    ruleKind: motionRuleKindSchema,
    ruleId: nonEmptyStringSchema,
    appliedSource: nonEmptyStringSchema,
    templateRef: { anyOf: [motionTemplateRefSchema, { type: "null" }] },
  },
  required: ["previousDocumentRevision", "documentRevision", "targetId"],
  additionalProperties: false,
} as const satisfies JSONSchema;

function createMotionMutationToolResultSchema<
  const Name extends string,
  const DataSchema extends JSONSchema,
>(name: Name, dataSchema: DataSchema) {
  return {
    anyOf: [
      {
        type: "object",
        properties: {
          ...motionResultEnvelopeProperties,
          name: { const: name },
          status: { enum: ["changed", "noop"] },
          data: dataSchema,
        },
        required: motionResultRequired,
        additionalProperties: false,
      },
      {
        type: "object",
        properties: {
          ...motionResultEnvelopeProperties,
          name: { const: name },
          status: { enum: motionFailureStatuses },
          data: motionErrorDataSchema,
        },
        required: motionResultRequired,
        additionalProperties: false,
      },
    ],
  } as const;
}

const motionTemplateRefPairSchema = {
  type: "object",
  properties: {
    id: nonEmptyStringSchema,
    version: nonEmptyStringSchema,
  },
  required: ["id", "version"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionBatchReferenceChangeSchema = {
  type: "object",
  properties: {
    before: { anyOf: [motionTemplateRefPairSchema, { type: "null" }] },
    after: { anyOf: [motionTemplateRefPairSchema, { type: "null" }] },
    change: {
      enum: ["none", "attach", "update", "detach", "replace", "keep_previous_conflict"],
    },
  },
  required: ["before", "after", "change"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionBatchAdaptedInputSchema = {
  type: "object",
  properties: {
    slot: nonEmptyStringSchema,
    propertyId: { type: "string" },
    originalPropertyId: { type: "string" },
    device: { anyOf: [motionDeviceInputSchema, { type: "null" }] },
    inheritedFromOwner: { type: "boolean" },
  },
  required: ["slot", "propertyId", "device", "inheritedFromOwner"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionBatchIssueSchema = {
  type: "object",
  properties: {
    code: {
      enum: ["conflict", "part", "invalid", "missing", "pending", "type", "unit", "enum"],
    },
    detail: { type: "string" },
    message: nonEmptyStringSchema,
  },
  required: ["code", "message"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionBatchReferenceChangeCountsSchema = {
  type: "object",
  properties: {
    attached: { type: "integer", minimum: 0 },
    updated: { type: "integer", minimum: 0 },
    detached: { type: "integer", minimum: 0 },
    replaced: { type: "integer", minimum: 0 },
    unchanged: { type: "integer", minimum: 0 },
    skippedConflict: { type: "integer", minimum: 0 },
  },
  required: ["attached", "updated", "detached", "replaced", "unchanged", "skippedConflict"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionBatchPreviewResultDataSchema = {
  type: "object",
  properties: {
    documentRevision: documentRevisionSchema,
    source: {
      type: "object",
      properties: {
        kind: { enum: ["node", "library", "template_publish"] },
        nodeId: nonEmptyStringSchema,
        entryId: nonEmptyStringSchema,
        entryName: { type: "string" },
        entryKind: { enum: ["preset", "template"] },
        version: nonEmptyStringSchema,
        mode: { enum: ["adapt", "visual", "full"] },
        merge: { enum: ["append", "replace", "overwrite"] },
      },
      required: ["kind", "mode", "merge"],
      additionalProperties: false,
    },
    compatible: {
      type: "array",
      items: {
        type: "object",
        properties: {
          targetId: nonEmptyStringSchema,
          targetName: { type: "string" },
          nodeType: nonEmptyStringSchema,
          device: { anyOf: [motionDeviceInputSchema, { type: "null" }] },
          adaptedInputs: {
            type: "array",
            items: motionBatchAdaptedInputSchema,
          },
          referenceChange: motionBatchReferenceChangeSchema,
        },
        required: [
          "targetId",
          "targetName",
          "nodeType",
          "device",
          "adaptedInputs",
          "referenceChange",
        ],
        additionalProperties: false,
      },
    },
    needsRepair: {
      type: "array",
      items: {
        type: "object",
        properties: {
          targetId: nonEmptyStringSchema,
          targetName: { type: "string" },
          nodeType: nonEmptyStringSchema,
          device: { anyOf: [motionDeviceInputSchema, { type: "null" }] },
          issues: {
            type: "array",
            items: motionBatchIssueSchema,
          },
          repairHint: nonEmptyStringSchema,
          referenceChange: motionBatchReferenceChangeSchema,
        },
        required: [
          "targetId",
          "targetName",
          "nodeType",
          "device",
          "issues",
          "repairHint",
          "referenceChange",
        ],
        additionalProperties: false,
      },
    },
    compatibleTargetIds: {
      type: "array",
      items: nonEmptyStringSchema,
    },
    needsRepairTargetIds: {
      type: "array",
      items: nonEmptyStringSchema,
    },
    counts: {
      type: "object",
      properties: {
        requested: { type: "integer", minimum: 0 },
        compatible: { type: "integer", minimum: 0 },
        needsRepair: { type: "integer", minimum: 0 },
      },
      required: ["requested", "compatible", "needsRepair"],
      additionalProperties: false,
    },
    referenceChanges: {
      type: "object",
      properties: {
        ...motionBatchReferenceChangeCountsSchema.properties,
        localFields: {
          type: "array",
          items: { type: "string" },
        },
        externalReferences: {
          type: "array",
          items: { type: "string" },
        },
        connectionIds: {
          type: "array",
          items: nonEmptyStringSchema,
        },
      },
      required: [
        ...motionBatchReferenceChangeCountsSchema.required,
        "localFields",
        "externalReferences",
        "connectionIds",
      ],
      additionalProperties: false,
    },
    impact: {
      type: "object",
      properties: {
        affectedObjectCount: { type: "integer", minimum: 0 },
        documentObjectCount: { type: "integer", minimum: 0 },
        documentFraction: { type: "number", minimum: 0, maximum: 1 },
        requiresApproval: { type: "boolean" },
        approvalReasons: {
          type: "array",
          items: { enum: ["at_least_10_objects", "at_least_3_and_quarter_document"] },
        },
      },
      required: [
        "affectedObjectCount",
        "documentObjectCount",
        "documentFraction",
        "requiresApproval",
        "approvalReasons",
      ],
      additionalProperties: false,
    },
  },
  required: [
    "documentRevision",
    "source",
    "compatible",
    "needsRepair",
    "compatibleTargetIds",
    "needsRepairTargetIds",
    "counts",
    "referenceChanges",
    "impact",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionBatchPreviewToolResultSchema = {
  anyOf: [
    {
      type: "object",
      properties: {
        ...motionResultEnvelopeProperties,
        name: { const: "motion.batch.preview" },
        status: { const: "noop" },
        data: motionBatchPreviewResultDataSchema,
      },
      required: motionResultRequired,
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        ...motionResultEnvelopeProperties,
        name: { const: "motion.batch.preview" },
        status: { enum: motionFailureStatuses },
        data: motionErrorDataSchema,
      },
      required: motionResultRequired,
      additionalProperties: false,
    },
  ],
} as const satisfies JSONSchema;

export const motionPresetSaveResultDataSchema = {
  type: "object",
  properties: {
    previousDocumentRevision: documentRevisionSchema,
    documentRevision: documentRevisionSchema,
    sourceNodeId: nonEmptyStringSchema,
    entryId: nonEmptyStringSchema,
    version: nonEmptyStringSchema,
    name: nonEmptyStringSchema,
    kind: { enum: ["preset", "template"] },
    templateRef: { anyOf: [motionTemplateRefPairSchema, { type: "null" }] },
  },
  required: [
    "previousDocumentRevision",
    "documentRevision",
    "sourceNodeId",
    "entryId",
    "version",
    "name",
    "kind",
    "templateRef",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionPresetSaveToolResultSchema = createMotionMutationToolResultSchema(
  "motion.preset.save",
  motionPresetSaveResultDataSchema,
);

export const motionBatchApplyResultDataSchema = {
  type: "object",
  properties: {
    previousDocumentRevision: documentRevisionSchema,
    documentRevision: documentRevisionSchema,
    appliedTargetIds: {
      type: "array",
      items: nonEmptyStringSchema,
    },
    appliedCount: { type: "integer", minimum: 0 },
    sourceKind: { enum: ["node", "library", "template_publish"] },
    entryId: nonEmptyStringSchema,
    entryVersion: nonEmptyStringSchema,
    referenceChanges: motionBatchReferenceChangeCountsSchema,
    skippedTargetIds: {
      type: "array",
      items: nonEmptyStringSchema,
    },
  },
  required: [
    "previousDocumentRevision",
    "documentRevision",
    "appliedTargetIds",
    "appliedCount",
    "sourceKind",
    "referenceChanges",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionBatchApplyToolResultSchema = createMotionMutationToolResultSchema(
  "motion.batch.apply",
  motionBatchApplyResultDataSchema,
);

export const motionRotationSetToolResultSchema = createMotionMutationToolResultSchema(
  "motion.rotation.set",
  motionMutationResultDataSchema,
);
export const motionStyleUpsertToolResultSchema = createMotionMutationToolResultSchema(
  "motion.style.upsert",
  motionMutationResultDataSchema,
);
export const motionPresetApplyToolResultSchema = createMotionMutationToolResultSchema(
  "motion.preset.apply",
  motionMutationResultDataSchema,
);
export const motionRuleDeleteToolResultSchema = createMotionMutationToolResultSchema(
  "motion.rule.delete",
  motionMutationResultDataSchema,
);

export const motionSimulationMarkerSchema = {
  type: "object",
  properties: {
    isSimulated: { const: true },
    source: { const: "artificial_inputs" },
    canvasPurpose: { enum: ["monitoring", "process", "training", "mixed"] },
    liveSnapshotIncluded: { const: false },
    deviceControlAllowed: { const: false },
    label: nonEmptyStringSchema,
  },
  required: [
    "isSimulated",
    "source",
    "canvasPurpose",
    "liveSnapshotIncluded",
    "deviceControlAllowed",
    "label",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionScenarioIssueSchema = {
  type: "object",
  properties: {
    severity: { enum: ["error", "warning"] },
    code: {
      enum: [
        "missing_target",
        "duplicate_target",
        "missing_predecessor",
        "dependency_cycle",
        "unreachable_wait",
        "inconsistent_group_parent",
        "invalid_timing",
        "invalid_keyframes",
        "invalid_easing",
        "missing_connection",
        "unbound_input",
        "duplicate_input",
        "missing_field",
        "invalid_input_type",
        "invalid_fault_value",
        "invalid_enum_value",
        "invalid_scenario_name",
        "scenario_already_exists",
        "non_monotonic_frames",
        "invalid_sequence_step",
        "guaranteed_timeout_stop",
      ],
    },
    message: nonEmptyStringSchema,
    targetId: nonEmptyStringSchema,
    frameIndex: { type: "integer", minimum: 0 },
    at: { type: "integer", minimum: 0 },
    after: nonEmptyStringSchema,
    group: nonEmptyStringSchema,
    signal: nonEmptyStringSchema,
    connectionId: nonEmptyStringSchema,
    deviceId: nonEmptyStringSchema,
    propertyId: nonEmptyStringSchema,
    cyclePath: {
      type: "array",
      items: nonEmptyStringSchema,
    },
    repairHint: nonEmptyStringSchema,
  },
  required: ["severity", "code", "message"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionSequenceTimelineItemSchema = {
  type: "object",
  properties: {
    targetId: nonEmptyStringSchema,
    targetName: { type: "string" },
    startAt: { anyOf: [{ type: "integer", minimum: 0 }, { type: "null" }] },
    endAt: { anyOf: [{ type: "integer", minimum: 0 }, { type: "null" }] },
    duration: { type: "integer", minimum: 1 },
    cycles: { type: "integer", minimum: 0 },
    after: nonEmptyStringSchema,
    relation: motionSequenceRelationSchema,
    groups: {
      type: "array",
      items: nonEmptyStringSchema,
    },
    waiting: { type: "boolean" },
  },
  required: ["targetId", "targetName", "startAt", "endAt", "duration", "cycles", "waiting"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionScenarioTimelineItemSchema = {
  type: "object",
  properties: {
    frameIndex: { type: "integer", minimum: 0 },
    at: { type: "integer", minimum: 0 },
    inputCount: { type: "integer", minimum: 0 },
    faultKinds: {
      type: "array",
      items: motionSimulationKindSchema,
    },
    targetNodeIds: {
      type: "array",
      items: nonEmptyStringSchema,
    },
  },
  required: ["frameIndex", "at", "inputCount", "faultKinds", "targetNodeIds"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionScenarioWaitingSignalsSchema = {
  type: "object",
  properties: {
    conditions: {
      type: "array",
      items: nonEmptyStringSchema,
    },
    events: {
      type: "array",
      items: nonEmptyStringSchema,
    },
  },
  required: ["conditions", "events"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionScenarioPreviewResultDataSchema = {
  type: "object",
  properties: {
    documentRevision: documentRevisionSchema,
    kind: { enum: ["sequence", "scenario"] },
    valid: { type: "boolean" },
    simulationMarker: motionSimulationMarkerSchema,
    issues: {
      type: "array",
      items: motionScenarioIssueSchema,
    },
    durationMs: { anyOf: [{ type: "integer", minimum: 0 }, { type: "null" }] },
    openEnded: { type: "boolean" },
    affectedNodeIds: {
      type: "array",
      items: nonEmptyStringSchema,
    },
    sequenceTimeline: {
      type: "array",
      items: motionSequenceTimelineItemSchema,
    },
    scenarioTimeline: {
      type: "array",
      items: motionScenarioTimelineItemSchema,
    },
    waitingSignals: motionScenarioWaitingSignalsSchema,
    scenarioName: nonEmptyStringSchema,
    existingScenarioWillBeOverwritten: { type: "boolean" },
    impact: {
      type: "object",
      properties: {
        affectedObjectCount: { type: "integer", minimum: 0 },
        documentObjectCount: { type: "integer", minimum: 0 },
        documentFraction: { type: "number", minimum: 0, maximum: 1 },
        requiresApproval: { type: "boolean" },
        approvalReasons: {
          type: "array",
          items: {
            enum: [
              "at_least_10_objects",
              "at_least_3_and_quarter_document",
              "clears_existing_sequence_steps",
              "overwrites_existing_scenario",
            ],
          },
        },
      },
      required: [
        "affectedObjectCount",
        "documentObjectCount",
        "documentFraction",
        "requiresApproval",
        "approvalReasons",
      ],
      additionalProperties: false,
    },
  },
  required: [
    "documentRevision",
    "kind",
    "valid",
    "simulationMarker",
    "issues",
    "durationMs",
    "openEnded",
    "affectedNodeIds",
    "impact",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionScenarioPreviewToolResultSchema = {
  anyOf: [
    {
      type: "object",
      properties: {
        ...motionResultEnvelopeProperties,
        name: { const: "motion.scenario.preview" },
        status: { const: "noop" },
        data: motionScenarioPreviewResultDataSchema,
      },
      required: motionResultRequired,
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        ...motionResultEnvelopeProperties,
        name: { const: "motion.scenario.preview" },
        status: { enum: motionFailureStatuses },
        data: motionErrorDataSchema,
      },
      required: motionResultRequired,
      additionalProperties: false,
    },
  ],
} as const satisfies JSONSchema;

export const motionSequenceApplyResultDataSchema = {
  type: "object",
  properties: {
    previousDocumentRevision: documentRevisionSchema,
    documentRevision: documentRevisionSchema,
    simulationMarker: motionSimulationMarkerSchema,
    appliedTargetIds: {
      type: "array",
      items: nonEmptyStringSchema,
    },
    clearedTargetIds: {
      type: "array",
      items: nonEmptyStringSchema,
    },
    stepCount: { type: "integer", minimum: 0 },
    durationMs: { anyOf: [{ type: "integer", minimum: 0 }, { type: "null" }] },
    openEnded: { type: "boolean" },
    timeline: {
      type: "array",
      items: motionSequenceTimelineItemSchema,
    },
    waitingSignals: motionScenarioWaitingSignalsSchema,
    warnings: {
      type: "array",
      items: motionScenarioIssueSchema,
    },
  },
  required: [
    "previousDocumentRevision",
    "documentRevision",
    "simulationMarker",
    "appliedTargetIds",
    "clearedTargetIds",
    "stepCount",
    "durationMs",
    "openEnded",
    "timeline",
    "waitingSignals",
    "warnings",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionSequenceApplyToolResultSchema = createMotionMutationToolResultSchema(
  "motion.sequence.apply",
  motionSequenceApplyResultDataSchema,
);

export const motionScenarioSaveResultDataSchema = {
  type: "object",
  properties: {
    previousDocumentRevision: documentRevisionSchema,
    documentRevision: documentRevisionSchema,
    simulationMarker: motionSimulationMarkerSchema,
    name: nonEmptyStringSchema,
    overwroteExisting: { type: "boolean" },
    frameCount: { type: "integer", minimum: 1 },
    durationMs: { type: "integer", minimum: 0 },
    affectedNodeIds: {
      type: "array",
      items: nonEmptyStringSchema,
    },
    timeline: {
      type: "array",
      items: motionScenarioTimelineItemSchema,
    },
  },
  required: [
    "previousDocumentRevision",
    "documentRevision",
    "simulationMarker",
    "name",
    "overwroteExisting",
    "frameCount",
    "durationMs",
    "affectedNodeIds",
    "timeline",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionScenarioSaveToolResultSchema = createMotionMutationToolResultSchema(
  "motion.scenario.save",
  motionScenarioSaveResultDataSchema,
);

export const motionAuditFindingSchema = {
  type: "object",
  properties: {
    id: nonEmptyStringSchema,
    source: motionAuditSourceSchema,
    category: motionAuditCategorySchema,
    severity: motionAuditSeveritySchema,
    code: nonEmptyStringSchema,
    scope: { enum: ["node", "canvas"] },
    nodeId: nonEmptyStringSchema,
    nodeName: { type: "string" },
    nodeType: { type: "string" },
    affectedNodeIds: { type: "array", items: nonEmptyStringSchema },
    ruleKey: nonEmptyStringSchema,
    ruleKind: motionRuleKindSchema,
    detail: { type: "string" },
    explanation: { type: "string" },
    repairHint: {
      type: "object",
      properties: {
        message: { type: "string" },
        actionKind: { enum: ["controlled_write_tool", "manual_repair"] },
        suggestedTool: motionAuditRepairToolSchema,
      },
      required: ["message", "actionKind"],
      additionalProperties: false,
    },
  },
  required: [
    "id",
    "source",
    "category",
    "severity",
    "code",
    "scope",
    "detail",
    "explanation",
    "repairHint",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionAuditAffectedNodeSchema = {
  type: "object",
  properties: {
    nodeId: nonEmptyStringSchema,
    nodeName: { type: "string" },
    nodeType: { type: "string" },
    errorCount: { type: "integer", minimum: 0 },
    warningCount: { type: "integer", minimum: 0 },
    categories: { type: "array", items: motionAuditCategorySchema },
    ruleKeys: { type: "array", items: nonEmptyStringSchema },
  },
  required: [
    "nodeId",
    "nodeName",
    "nodeType",
    "errorCount",
    "warningCount",
    "categories",
    "ruleKeys",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

const nonNegIntSchema = { type: "integer", minimum: 0 } as const;

export const motionAuditManagerEvidenceSchema = {
  type: "object",
  properties: {
    totalRules: nonNegIntSchema,
    enabledRules: nonNegIntSchema,
    activeRules: nonNegIntSchema,
    disabledRules: nonNegIntSchema,
    pendingRules: nonNegIntSchema,
    errorRules: nonNegIntSchema,
    byKind: {
      type: "object",
      properties: {
        rotation: nonNegIntSchema,
        styles: nonNegIntSchema,
        rangeFill: nonNegIntSchema,
        mechanical: nonNegIntSchema,
        transform: nonNegIntSchema,
        emphasis: nonNegIntSchema,
        travel: nonNegIntSchema,
        trace: nonNegIntSchema,
        events: nonNegIntSchema,
        custom: nonNegIntSchema,
        flow: nonNegIntSchema,
      },
      required: [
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
      additionalProperties: false,
    },
    flaggedRows: {
      type: "array",
      items: {
        type: "object",
        properties: {
          ruleKey: nonEmptyStringSchema,
          nodeId: nonEmptyStringSchema,
          nodeName: { type: "string" },
          kind: motionRuleKindSchema,
          detail: { type: "string" },
          enabled: { type: "boolean" },
          status: motionRuleStatusSchema,
          playback: { type: "string" },
          devices: { type: "array", items: motionDeviceSummarySchema },
          fieldKeys: { type: "array", items: { type: "string" } },
        },
        required: [
          "ruleKey",
          "nodeId",
          "nodeName",
          "kind",
          "detail",
          "enabled",
          "status",
          "devices",
          "fieldKeys",
        ],
        additionalProperties: false,
      },
    },
  },
  required: [
    "totalRules",
    "enabledRules",
    "activeRules",
    "disabledRules",
    "pendingRules",
    "errorRules",
    "byKind",
    "flaggedRows",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionAuditPublishCheckEvidenceSchema = {
  type: "object",
  properties: {
    canPublish: { type: "boolean" },
    policyModified: { const: false },
    activeRuleBudget: nonNegIntSchema,
    errorCount: nonNegIntSchema,
    warningCount: nonNegIntSchema,
    countsByCode: {
      type: "object",
      properties: {
        sequence: nonNegIntSchema,
        invalid: nonNegIntSchema,
        calculation: nonNegIntSchema,
        target: nonNegIntSchema,
        binding: nonNegIntSchema,
        unverified: nonNegIntSchema,
        unit: nonNegIntSchema,
        fallback: nonNegIntSchema,
        staticAlternative: nonNegIntSchema,
        illustration: nonNegIntSchema,
        performance: nonNegIntSchema,
        flash: nonNegIntSchema,
        conflict: nonNegIntSchema,
      },
      required: [
        "sequence",
        "invalid",
        "calculation",
        "target",
        "binding",
        "unverified",
        "unit",
        "fallback",
        "staticAlternative",
        "illustration",
        "performance",
        "flash",
        "conflict",
      ],
      additionalProperties: false,
    },
  },
  required: [
    "canPublish",
    "policyModified",
    "activeRuleBudget",
    "errorCount",
    "warningCount",
    "countsByCode",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionAuditProjectPackageEvidenceSchema = {
  type: "object",
  properties: {
    readyForExport: { type: "boolean" },
    missingResourceCount: nonNegIntSchema,
    missingPartCount: nonNegIntSchema,
    missingExtensionCount: nonNegIntSchema,
    safetyIssueCount: nonNegIntSchema,
    estimatedPayloadBytes: nonNegIntSchema,
    packageLimitBytes: nonNegIntSchema,
    sizeIsEstimate: { type: "boolean" },
    preflightItems: {
      type: "array",
      items: {
        type: "object",
        properties: {
          kind: motionAuditPreflightKindSchema,
          severity: motionAuditSeveritySchema,
          resourceRef: { type: "string" },
          affectedNodeIds: { type: "array", items: nonEmptyStringSchema },
          message: { type: "string" },
        },
        required: ["kind", "severity", "resourceRef", "affectedNodeIds", "message"],
        additionalProperties: false,
      },
    },
  },
  required: [
    "readyForExport",
    "missingResourceCount",
    "missingPartCount",
    "missingExtensionCount",
    "safetyIssueCount",
    "estimatedPayloadBytes",
    "packageLimitBytes",
    "sizeIsEstimate",
    "preflightItems",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionAuditPerformanceEvidenceSchema = {
  type: "object",
  properties: {
    evidenceBasis: { enum: ["measured", "estimated"] },
    isEstimate: { type: "boolean" },
    hasMeasuredFrameTime: { type: "boolean" },
    complianceStatus: {
      enum: ["unverified_estimate", "observed_within_budget_not_benchmarked", "risk_detected"],
    },
    disclaimer: { type: "string" },
    measuredMetrics: {
      anyOf: [
        { type: "null" },
        {
          type: "object",
          properties: {
            level: { enum: ["high", "balanced", "performance", "transitions", "static"] },
            reason: {
              anyOf: [
                { type: "null" },
                { enum: ["manual", "slow", "zoom", "hidden", "offscreen"] },
              ],
            },
            activeCount: nonNegIntSchema,
            frameIntervalMs: { anyOf: [{ type: "null" }, { type: "number" }] },
            updateLatencyMs: { anyOf: [{ type: "null" }, { type: "number" }] },
            degradations: nonNegIntSchema,
          },
          required: [
            "level",
            "reason",
            "activeCount",
            "frameIntervalMs",
            "updateLatencyMs",
            "degradations",
          ],
          additionalProperties: false,
        },
      ],
    },
    staticLoad: {
      type: "object",
      properties: {
        nodeCount: nonNegIntSchema,
        totalRuleCount: nonNegIntSchema,
        enabledRuleCount: nonNegIntSchema,
        activeRuleBudget: nonNegIntSchema,
        estimatedActiveMotionCount: nonNegIntSchema,
        blinkCount: nonNegIntSchema,
        heavyEffectCount: nonNegIntSchema,
        budgetExceeded: { type: "boolean" },
      },
      required: [
        "nodeCount",
        "totalRuleCount",
        "enabledRuleCount",
        "activeRuleBudget",
        "estimatedActiveMotionCount",
        "blinkCount",
        "heavyEffectCount",
        "budgetExceeded",
      ],
      additionalProperties: false,
    },
    hotspotNodeIds: { type: "array", items: nonEmptyStringSchema },
  },
  required: [
    "evidenceBasis",
    "isEstimate",
    "hasMeasuredFrameTime",
    "complianceStatus",
    "disclaimer",
    "measuredMetrics",
    "staticLoad",
    "hotspotNodeIds",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionAuditBindingDiagnosticSchema = {
  type: "object",
  properties: {
    nodeId: nonEmptyStringSchema,
    nodeName: { type: "string" },
    ruleKey: nonEmptyStringSchema,
    ruleKind: motionRuleKindSchema,
    propertyId: nonEmptyStringSchema,
    device: { anyOf: [{ type: "null" }, motionDeviceSummarySchema] },
    quality: { type: "string" },
    valueVisible: { type: "boolean" },
    value: scalarValueSchema,
    authorizedSummary: { type: "string" },
  },
  required: [
    "nodeId",
    "nodeName",
    "ruleKey",
    "ruleKind",
    "propertyId",
    "device",
    "quality",
    "valueVisible",
    "authorizedSummary",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionAuditPrivacySchema = {
  type: "object",
  properties: {
    credentialsIncluded: { const: false },
    rawValuesRedacted: { type: "boolean" },
    redactedInputCount: nonNegIntSchema,
    authorizedInputCount: nonNegIntSchema,
  },
  required: [
    "credentialsIncluded",
    "rawValuesRedacted",
    "redactedInputCount",
    "authorizedInputCount",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionAuditReadOnlyContractSchema = {
  type: "object",
  properties: {
    mutatedDocument: { const: false },
    modifiedPublishPolicy: { const: false },
    repairRequiresWriteTool: { const: true },
  },
  required: ["mutatedDocument", "modifiedPublishPolicy", "repairRequiresWriteTool"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionAuditResultDataSchema = {
  type: "object",
  properties: {
    documentRevision: documentRevisionSchema,
    scope: {
      type: "object",
      properties: {
        targetIds: { type: "array", items: nonEmptyStringSchema },
        categories: { type: "array", items: motionAuditCategorySchema },
        severities: { type: "array", items: motionAuditSeveritySchema },
        limit: { type: "integer", minimum: 1, maximum: 200 },
        totalFindings: nonNegIntSchema,
        truncated: { type: "boolean" },
      },
      required: ["limit", "totalFindings", "truncated"],
      additionalProperties: false,
    },
    summaryCounts: {
      type: "object",
      properties: {
        total: nonNegIntSchema,
        error: nonNegIntSchema,
        warning: nonNegIntSchema,
        affectedNodeCount: nonNegIntSchema,
        byCategory: {
          type: "object",
          properties: {
            conflict: nonNegIntSchema,
            binding: nonNegIntSchema,
            static_alternative: nonNegIntSchema,
            package_resource: nonNegIntSchema,
            performance: nonNegIntSchema,
            safety: nonNegIntSchema,
            sequence: nonNegIntSchema,
            target: nonNegIntSchema,
            illustration: nonNegIntSchema,
            fallback: nonNegIntSchema,
          },
          required: [
            "conflict",
            "binding",
            "static_alternative",
            "package_resource",
            "performance",
            "safety",
            "sequence",
            "target",
            "illustration",
            "fallback",
          ],
          additionalProperties: false,
        },
      },
      required: ["total", "error", "warning", "affectedNodeCount", "byCategory"],
      additionalProperties: false,
    },
    affectedNodes: { type: "array", items: motionAuditAffectedNodeSchema },
    findings: { type: "array", items: motionAuditFindingSchema },
    manager: motionAuditManagerEvidenceSchema,
    publishCheck: motionAuditPublishCheckEvidenceSchema,
    projectPackage: motionAuditProjectPackageEvidenceSchema,
    performance: motionAuditPerformanceEvidenceSchema,
    bindingDiagnostics: { type: "array", items: motionAuditBindingDiagnosticSchema },
    privacy: motionAuditPrivacySchema,
    readOnlyAudit: motionAuditReadOnlyContractSchema,
  },
  required: [
    "documentRevision",
    "scope",
    "summaryCounts",
    "affectedNodes",
    "findings",
    "manager",
    "publishCheck",
    "projectPackage",
    "performance",
    "bindingDiagnostics",
    "privacy",
    "readOnlyAudit",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const motionAuditToolResultSchema = {
  anyOf: [
    {
      type: "object",
      properties: {
        ...motionResultEnvelopeProperties,
        name: { const: "motion.audit" },
        status: { const: "noop" },
        data: motionAuditResultDataSchema,
      },
      required: motionResultRequired,
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        ...motionResultEnvelopeProperties,
        name: { const: "motion.audit" },
        status: { enum: motionFailureStatuses },
        data: motionErrorDataSchema,
      },
      required: motionResultRequired,
      additionalProperties: false,
    },
  ],
} as const satisfies JSONSchema;

export const motionPersistentAgentEditorToolResultSchema = {
  anyOf: [
    motionRotationSetToolResultSchema,
    motionStyleUpsertToolResultSchema,
    motionPresetApplyToolResultSchema,
    motionRuleDeleteToolResultSchema,
    motionPresetSaveToolResultSchema,
    motionBatchApplyToolResultSchema,
    motionSequenceApplyToolResultSchema,
    motionScenarioSaveToolResultSchema,
  ],
} as const satisfies JSONSchema;

export const motionAgentEditorToolResultSchema = {
  anyOf: [
    motionInspectToolResultSchema,
    motionRulesFindToolResultSchema,
    motionFieldsListToolResultSchema,
    motionTemplatesListToolResultSchema,
    motionBatchPreviewToolResultSchema,
    motionScenarioPreviewToolResultSchema,
    motionAuditToolResultSchema,
    ...motionPersistentAgentEditorToolResultSchema.anyOf,
  ],
} as const satisfies JSONSchema;

export type MotionPersistentAgentEditorToolResult = FromSchema<
  typeof motionPersistentAgentEditorToolResultSchema
>;
export type MotionAgentEditorToolResult = FromSchema<typeof motionAgentEditorToolResultSchema>;
export type MotionMutationResultData = FromSchema<typeof motionMutationResultDataSchema>;
export type MotionBatchSource = FromSchema<typeof motionBatchSourceSchema>;
export type MotionBatchReferenceChange = FromSchema<typeof motionBatchReferenceChangeSchema>;
export type MotionBatchReferenceChangeCounts = FromSchema<
  typeof motionBatchReferenceChangeCountsSchema
>;
export type MotionBatchAdaptedInput = FromSchema<typeof motionBatchAdaptedInputSchema>;
export type MotionBatchIssue = FromSchema<typeof motionBatchIssueSchema>;
export type MotionBatchPreviewResultData = FromSchema<typeof motionBatchPreviewResultDataSchema>;
export type MotionPresetSaveResultData = FromSchema<typeof motionPresetSaveResultDataSchema>;
export type MotionBatchApplyResultData = FromSchema<typeof motionBatchApplyResultDataSchema>;
export type MotionSimulationKind = FromSchema<typeof motionSimulationKindSchema>;
export type MotionScenarioInput = FromSchema<typeof motionScenarioInputSchema>;
export type MotionSequenceEasing = FromSchema<typeof motionSequenceEasingSchema>;
export type MotionSequenceKey = FromSchema<typeof motionSequenceKeySchema>;
export type MotionSequenceInput = FromSchema<typeof motionSequenceInputSchema>;
export type MotionSequenceRelation = FromSchema<typeof motionSequenceRelationSchema>;
export type MotionSequenceStepInput = FromSchema<typeof motionSequenceStepInputSchema>;
export type MotionScenarioFrameInput = FromSchema<typeof motionScenarioFrameInputSchema>;
export type MotionSimulationMarker = FromSchema<typeof motionSimulationMarkerSchema>;
export type MotionScenarioIssue = FromSchema<typeof motionScenarioIssueSchema>;
export type MotionSequenceTimelineItem = FromSchema<typeof motionSequenceTimelineItemSchema>;
export type MotionScenarioTimelineItem = FromSchema<typeof motionScenarioTimelineItemSchema>;
export type MotionScenarioWaitingSignals = FromSchema<typeof motionScenarioWaitingSignalsSchema>;
export type MotionScenarioPreviewResultData = FromSchema<
  typeof motionScenarioPreviewResultDataSchema
>;
export type MotionSequenceApplyResultData = FromSchema<typeof motionSequenceApplyResultDataSchema>;
export type MotionScenarioSaveResultData = FromSchema<typeof motionScenarioSaveResultDataSchema>;
export type MotionRotationRulePatch = FromSchema<typeof motionRotationRulePatchSchema>;
export type MotionStyleRuleInput = FromSchema<typeof motionStyleRuleInputSchema>;
export type MotionPresetApplySource = FromSchema<typeof motionPresetApplySourceSchema>;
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
export type MotionAuditCategory = FromSchema<typeof motionAuditCategorySchema>;
export type MotionAuditSeverity = FromSchema<typeof motionAuditSeveritySchema>;
export type MotionAuditSource = FromSchema<typeof motionAuditSourceSchema>;
export type MotionAuditRepairTool = FromSchema<typeof motionAuditRepairToolSchema>;
export type MotionAuditPreflightKind = FromSchema<typeof motionAuditPreflightKindSchema>;
export type MotionAuditFinding = FromSchema<typeof motionAuditFindingSchema>;
export type MotionAuditAffectedNode = FromSchema<typeof motionAuditAffectedNodeSchema>;
export type MotionAuditManagerEvidence = FromSchema<typeof motionAuditManagerEvidenceSchema>;
export type MotionAuditPublishCheckEvidence = FromSchema<
  typeof motionAuditPublishCheckEvidenceSchema
>;
export type MotionAuditProjectPackageEvidence = FromSchema<
  typeof motionAuditProjectPackageEvidenceSchema
>;
export type MotionAuditPerformanceEvidence = FromSchema<
  typeof motionAuditPerformanceEvidenceSchema
>;
export type MotionAuditBindingDiagnostic = FromSchema<typeof motionAuditBindingDiagnosticSchema>;
export type MotionAuditPrivacy = FromSchema<typeof motionAuditPrivacySchema>;
export type MotionAuditReadOnlyContract = FromSchema<typeof motionAuditReadOnlyContractSchema>;
export type MotionAuditResultData = FromSchema<typeof motionAuditResultDataSchema>;
