import type { FromSchema, JSONSchema } from "json-schema-to-ts";

import {
  agentEditorToolCallSchema,
  agentEditorToolResultSchema,
  worldBoundsSchema,
  worldPointSchema,
} from "./schemas.js";

export const DORMANT_AGENT_TOOL_CATALOG_VERSION = 4 as const;
export const DORMANT_READ_ONLY_EDITOR_TOOL_NAMES = ["connections.find", "connections.get"] as const;
export const DORMANT_PERSISTENT_CANVAS_TOOL_NAMES = [
  "connections.create",
  "connections.promote",
  "connections.reconnect",
  "connections.reroute",
  "connections.create_branch",
] as const;

const nonEmptyStringSchema = { type: "string", minLength: 1 } as const;
const documentRevisionSchema = { type: "integer", minimum: 0 } as const;
const fencingTokenSchema = {
  type: "integer",
  minimum: 1,
  maximum: Number.MAX_SAFE_INTEGER,
} as const;

export const topologyWorldPointSchema = worldPointSchema;

export const topologyEndpointSchema = {
  type: "object",
  properties: {
    nodeId: nonEmptyStringSchema,
    portId: nonEmptyStringSchema,
  },
  required: ["nodeId", "portId"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const topologyWaypointArgumentSchema = {
  type: "object",
  properties: {
    worldPosition: topologyWorldPointSchema,
  },
  required: ["worldPosition"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const topologyWaypointsArgumentSchema = {
  type: "array",
  maxItems: 20,
  items: topologyWaypointArgumentSchema,
} as const satisfies JSONSchema;

const routeArgumentProperties = {
  routeMode: { enum: ["orthogonal", "free"] },
  waypoints: topologyWaypointsArgumentSchema,
} as const;

const executionArgumentProperties = {
  expectedRevision: documentRevisionSchema,
  fencingToken: fencingTokenSchema,
} as const;

const toolCallProperties = {
  toolCallId: nonEmptyStringSchema,
} as const;

const toolCallRequired = ["toolCallId", "name", "arguments"] as const;
const executionArgumentsRequired = ["expectedRevision", "fencingToken"] as const;
const paginationProperties = {
  cursor: nonEmptyStringSchema,
  limit: { type: "integer", minimum: 1, maximum: 50 },
} as const;

const projectedConnectionFields = [
  "id",
  "source",
  "target",
  "routeNodeId",
  "routeMode",
  "waypoints",
] as const;

const projectedConnectionFieldsSchema = {
  type: "array",
  minItems: 1,
  uniqueItems: true,
  items: { enum: projectedConnectionFields },
} as const satisfies JSONSchema;

const boundedUniqueIdsSchema = {
  type: "array",
  minItems: 1,
  maxItems: 50,
  uniqueItems: true,
  items: nonEmptyStringSchema,
} as const satisfies JSONSchema;

export const connectionsFindToolCallSchema = {
  type: "object",
  properties: {
    ...toolCallProperties,
    name: { const: "connections.find" },
    arguments: {
      type: "object",
      properties: {
        query: {
          type: "object",
          properties: {
            connectionIds: boundedUniqueIdsSchema,
            endpointNodeIds: boundedUniqueIdsSchema,
            endpointPortIds: boundedUniqueIdsSchema,
            routeNodeIds: boundedUniqueIdsSchema,
            intersects: worldBoundsSchema,
          },
          additionalProperties: false,
        },
        resolveTarget: { type: "boolean" },
        fields: projectedConnectionFieldsSchema,
        ...paginationProperties,
      },
      additionalProperties: false,
    },
  },
  required: toolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const connectionsGetToolCallSchema = {
  type: "object",
  properties: {
    ...toolCallProperties,
    name: { const: "connections.get" },
    arguments: {
      type: "object",
      properties: {
        connectionIds: boundedUniqueIdsSchema,
        fields: projectedConnectionFieldsSchema,
        ...paginationProperties,
      },
      required: ["connectionIds"],
      additionalProperties: false,
    },
  },
  required: toolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const connectionsCreateToolCallSchema = {
  type: "object",
  properties: {
    ...toolCallProperties,
    name: { const: "connections.create" },
    arguments: {
      type: "object",
      properties: {
        source: topologyEndpointSchema,
        target: topologyEndpointSchema,
        ...routeArgumentProperties,
        ...executionArgumentProperties,
      },
      required: ["source", "target", ...executionArgumentsRequired],
      additionalProperties: false,
    },
  },
  required: toolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const connectionsPromoteToolCallSchema = {
  type: "object",
  properties: {
    ...toolCallProperties,
    name: { const: "connections.promote" },
    arguments: {
      type: "object",
      properties: {
        visualPipeNodeId: nonEmptyStringSchema,
        source: topologyEndpointSchema,
        target: topologyEndpointSchema,
        ...routeArgumentProperties,
        ...executionArgumentProperties,
      },
      required: ["visualPipeNodeId", "source", "target", ...executionArgumentsRequired],
      additionalProperties: false,
    },
  },
  required: toolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const connectionsReconnectToolCallSchema = {
  type: "object",
  properties: {
    ...toolCallProperties,
    name: { const: "connections.reconnect" },
    arguments: {
      type: "object",
      properties: {
        connectionId: nonEmptyStringSchema,
        endpoint: { enum: ["source", "target"] },
        replacement: topologyEndpointSchema,
        ...routeArgumentProperties,
        ...executionArgumentProperties,
      },
      required: ["connectionId", "endpoint", "replacement", ...executionArgumentsRequired],
      additionalProperties: false,
    },
  },
  required: toolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const connectionsRerouteToolCallSchema = {
  type: "object",
  properties: {
    ...toolCallProperties,
    name: { const: "connections.reroute" },
    arguments: {
      type: "object",
      properties: {
        connectionId: nonEmptyStringSchema,
        ...routeArgumentProperties,
        ...executionArgumentProperties,
      },
      required: ["connectionId", ...executionArgumentsRequired],
      additionalProperties: false,
    },
  },
  required: toolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const topologyBranchEndpointSchema = {
  anyOf: [
    {
      type: "object",
      properties: {
        kind: { const: "fitting" },
        portId: nonEmptyStringSchema,
      },
      required: ["kind", "portId"],
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        kind: { const: "external" },
        nodeId: nonEmptyStringSchema,
        portId: nonEmptyStringSchema,
      },
      required: ["kind", "nodeId", "portId"],
      additionalProperties: false,
    },
  ],
} as const satisfies JSONSchema;

export const topologyBranchConnectionArgumentSchema = {
  type: "object",
  properties: {
    source: topologyBranchEndpointSchema,
    target: topologyBranchEndpointSchema,
    ...routeArgumentProperties,
  },
  required: ["source", "target"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const connectionsCreateBranchToolCallSchema = {
  type: "object",
  properties: {
    ...toolCallProperties,
    name: { const: "connections.create_branch" },
    arguments: {
      type: "object",
      properties: {
        fittingMaterialType: nonEmptyStringSchema,
        worldPosition: topologyWorldPointSchema,
        connections: {
          type: "array",
          minItems: 2,
          maxItems: 20,
          items: topologyBranchConnectionArgumentSchema,
        },
        ...executionArgumentProperties,
      },
      required: [
        "fittingMaterialType",
        "worldPosition",
        "connections",
        ...executionArgumentsRequired,
      ],
      additionalProperties: false,
    },
  },
  required: toolCallRequired,
  additionalProperties: false,
} as const satisfies JSONSchema;

export const dormantAgentEditorToolCallSchema = {
  anyOf: [
    connectionsFindToolCallSchema,
    connectionsGetToolCallSchema,
    connectionsCreateToolCallSchema,
    connectionsPromoteToolCallSchema,
    connectionsReconnectToolCallSchema,
    connectionsRerouteToolCallSchema,
    connectionsCreateBranchToolCallSchema,
  ],
} as const satisfies JSONSchema;

export const agentEditorToolCallV4Schema = {
  anyOf: [...agentEditorToolCallSchema.anyOf, ...dormantAgentEditorToolCallSchema.anyOf],
} as const satisfies JSONSchema;

export type DormantAgentEditorToolCall = FromSchema<typeof dormantAgentEditorToolCallSchema>;
export type AgentEditorToolCallV4 = FromSchema<typeof agentEditorToolCallV4Schema>;

export const topologyWaypointProjectionSchema = {
  type: "object",
  properties: {
    waypointId: nonEmptyStringSchema,
    worldPosition: topologyWorldPointSchema,
  },
  required: ["waypointId", "worldPosition"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const topologicalConnectionProjectionSchema = {
  type: "object",
  properties: {
    id: nonEmptyStringSchema,
    source: topologyEndpointSchema,
    target: topologyEndpointSchema,
    routeNodeId: nonEmptyStringSchema,
    routeMode: { enum: ["orthogonal", "free"] },
    waypoints: {
      type: "array",
      maxItems: 20,
      items: topologyWaypointProjectionSchema,
    },
  },
  additionalProperties: false,
} as const satisfies JSONSchema;

export const pagedTopologicalConnectionResultDataSchema = {
  type: "object",
  properties: {
    documentRevision: documentRevisionSchema,
    items: {
      type: "array",
      maxItems: 50,
      items: topologicalConnectionProjectionSchema,
    },
    total: { type: "integer", minimum: 0 },
    nextCursor: nonEmptyStringSchema,
  },
  required: ["documentRevision", "items", "total"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const affectedIdsSchema = {
  type: "array",
  maxItems: 50,
  uniqueItems: true,
  items: nonEmptyStringSchema,
} as const satisfies JSONSchema;

const branchCreatedIdsSchema = {
  ...affectedIdsSchema,
  minItems: 2,
  maxItems: 20,
} as const satisfies JSONSchema;

export const topologyMutationResultDataSchema = {
  type: "object",
  properties: {
    previousDocumentRevision: documentRevisionSchema,
    documentRevision: documentRevisionSchema,
    affectedNodeIds: affectedIdsSchema,
    affectedConnectionIds: affectedIdsSchema,
    affectedRouteNodeIds: affectedIdsSchema,
  },
  required: [
    "previousDocumentRevision",
    "documentRevision",
    "affectedNodeIds",
    "affectedConnectionIds",
    "affectedRouteNodeIds",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const topologyBranchResultDataSchema = {
  type: "object",
  properties: {
    ...topologyMutationResultDataSchema.properties,
    fittingNodeId: nonEmptyStringSchema,
    connectionIds: branchCreatedIdsSchema,
    routeNodeIds: branchCreatedIdsSchema,
  },
  required: [
    ...topologyMutationResultDataSchema.required,
    "fittingNodeId",
    "connectionIds",
    "routeNodeIds",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

const detailIdsSchema = {
  type: "array",
  maxItems: 50,
  uniqueItems: true,
  items: nonEmptyStringSchema,
} as const satisfies JSONSchema;

export const topologyToolErrorDetailsSchema = {
  type: "object",
  properties: {
    endpoint: { enum: ["source", "target"] },
    nodeId: nonEmptyStringSchema,
    portId: nonEmptyStringSchema,
    connectionId: nonEmptyStringSchema,
    routeNodeId: nonEmptyStringSchema,
    visualPipeNodeId: nonEmptyStringSchema,
    fittingMaterialType: nonEmptyStringSchema,
    occupiedByConnectionId: nonEmptyStringSchema,
    role: { enum: ["inlet", "outlet", "bidirectional"] },
    sourceCategory: nonEmptyStringSchema,
    targetCategory: nonEmptyStringSchema,
    sourceMedium: nonEmptyStringSchema,
    targetMedium: nonEmptyStringSchema,
    candidateIds: detailIdsSchema,
    conflictingWaypointIds: detailIdsSchema,
    blockingObstacleIds: detailIdsSchema,
  },
  additionalProperties: false,
} as const satisfies JSONSchema;

export const topologyToolErrorSchema = {
  type: "object",
  properties: {
    code: {
      enum: [
        "endpoint_not_found",
        "port_occupied",
        "invalid_port_direction",
        "incompatible_connection_category",
        "incompatible_medium",
        "invalid_route_input",
        "route_not_found",
        "connection_not_found",
        "route_not_found_for_connection",
        "invalid_topology_document",
        "unsupported_connection_category",
        "fitting_material_not_found",
        "stale_revision",
        "stale_clarification",
      ],
    },
    message: { type: "string", minLength: 1, maxLength: 500 },
    details: topologyToolErrorDetailsSchema,
  },
  required: ["code", "message", "details"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const topologyToolErrorDataSchema = {
  type: "object",
  properties: {
    documentRevision: documentRevisionSchema,
    error: topologyToolErrorSchema,
  },
  required: ["documentRevision", "error"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const topologyClarificationCandidateSchema = {
  type: "object",
  properties: {
    candidateId: nonEmptyStringSchema,
    targetId: nonEmptyStringSchema,
    portId: nonEmptyStringSchema,
    label: nonEmptyStringSchema,
    role: { enum: ["inlet", "outlet", "bidirectional"] },
    category: nonEmptyStringSchema,
    medium: nonEmptyStringSchema,
    occupied: { type: "boolean" },
    occupiedByConnectionId: nonEmptyStringSchema,
    worldPosition: topologyWorldPointSchema,
  },
  required: [
    "candidateId",
    "targetId",
    "portId",
    "label",
    "role",
    "category",
    "occupied",
    "worldPosition",
  ],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const topologyClarificationDataSchema = {
  type: "object",
  properties: {
    documentRevision: documentRevisionSchema,
    candidates: {
      type: "array",
      minItems: 2,
      maxItems: 50,
      items: topologyClarificationCandidateSchema,
    },
  },
  required: ["documentRevision", "candidates"],
  additionalProperties: false,
} as const satisfies JSONSchema;

const topologyResultEnvelopeProperties = {
  toolCallId: nonEmptyStringSchema,
  summary: { type: "string", maxLength: 500 },
} as const;
const topologyResultRequired = ["toolCallId", "name", "status", "summary", "data"] as const;
const topologyFailureStatuses = [
  "failed",
  "rejected",
  "revision_conflict",
  "reconciliation_required",
] as const;

export const topologyObservationToolResultSchema = {
  anyOf: [
    {
      type: "object",
      properties: {
        ...topologyResultEnvelopeProperties,
        name: { enum: DORMANT_READ_ONLY_EDITOR_TOOL_NAMES },
        status: { const: "noop" },
        data: pagedTopologicalConnectionResultDataSchema,
      },
      required: topologyResultRequired,
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        ...topologyResultEnvelopeProperties,
        name: { enum: DORMANT_READ_ONLY_EDITOR_TOOL_NAMES },
        status: { const: "needs_clarification" },
        data: topologyClarificationDataSchema,
      },
      required: topologyResultRequired,
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        ...topologyResultEnvelopeProperties,
        name: { enum: DORMANT_READ_ONLY_EDITOR_TOOL_NAMES },
        status: { enum: topologyFailureStatuses },
        data: topologyToolErrorDataSchema,
      },
      required: topologyResultRequired,
      additionalProperties: false,
    },
  ],
} as const satisfies JSONSchema;

export const topologyMutationToolResultSchema = {
  anyOf: [
    {
      type: "object",
      properties: {
        ...topologyResultEnvelopeProperties,
        name: {
          enum: [
            "connections.create",
            "connections.promote",
            "connections.reconnect",
            "connections.reroute",
          ],
        },
        status: { enum: ["changed", "noop"] },
        data: topologyMutationResultDataSchema,
      },
      required: topologyResultRequired,
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        ...topologyResultEnvelopeProperties,
        name: {
          enum: [
            "connections.create",
            "connections.promote",
            "connections.reconnect",
            "connections.reroute",
          ],
        },
        status: { enum: topologyFailureStatuses },
        data: topologyToolErrorDataSchema,
      },
      required: topologyResultRequired,
      additionalProperties: false,
    },
  ],
} as const satisfies JSONSchema;

export const topologyBranchToolResultSchema = {
  anyOf: [
    {
      type: "object",
      properties: {
        ...topologyResultEnvelopeProperties,
        name: { const: "connections.create_branch" },
        status: { enum: ["changed", "noop"] },
        data: topologyBranchResultDataSchema,
      },
      required: topologyResultRequired,
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        ...topologyResultEnvelopeProperties,
        name: { const: "connections.create_branch" },
        status: { const: "needs_clarification" },
        data: topologyClarificationDataSchema,
      },
      required: topologyResultRequired,
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        ...topologyResultEnvelopeProperties,
        name: { const: "connections.create_branch" },
        status: { enum: topologyFailureStatuses },
        data: topologyToolErrorDataSchema,
      },
      required: topologyResultRequired,
      additionalProperties: false,
    },
  ],
} as const satisfies JSONSchema;

export const dormantAgentEditorToolResultSchema = {
  anyOf: [
    topologyObservationToolResultSchema,
    topologyMutationToolResultSchema,
    topologyBranchToolResultSchema,
  ],
} as const satisfies JSONSchema;

export const agentEditorToolResultV4Schema = {
  anyOf: [agentEditorToolResultSchema, ...dormantAgentEditorToolResultSchema.anyOf],
} as const satisfies JSONSchema;

export type DormantAgentEditorToolResult = FromSchema<typeof dormantAgentEditorToolResultSchema>;
export type AgentEditorToolResultV4 = FromSchema<typeof agentEditorToolResultV4Schema>;
