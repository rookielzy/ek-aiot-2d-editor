import type { AgentTurnRequest } from "@ek-aiot/2d-editor-agent";
import { z } from "zod";

const nonBlank = z.string().trim().min(1);
const nonNegativeInteger = z.number().int().nonnegative().safe();
const finiteNumber = z.number().finite();

const pointSchema = z.object({ x: finiteNumber, y: finiteNumber }).strict();
const portSchema = z
  .object({
    id: nonBlank,
    direction: z.enum(["input", "output", "bidirectional"]),
    medium: z.string(),
    role: z.string(),
    anchor: pointSchema,
  })
  .strict();

const resolvedBindingSchema = z
  .object({
    id: nonBlank,
    status: z.enum(["legacy", "resolved"]),
    propertyId: nonBlank,
    propertyName: nonBlank,
  })
  .strict();
const pendingBindingSchema = z
  .object({
    id: nonBlank,
    status: z.literal("pending"),
    propertyName: nonBlank,
    propertyIdHint: nonBlank.optional(),
    reason: z.enum(["no-match", "ambiguous-match"]),
  })
  .strict();

const nodeSchema = z
  .object({
    id: nonBlank,
    type: nonBlank,
    name: nonBlank,
    bounds: z
      .object({
        x: finiteNumber,
        y: finiteNumber,
        width: finiteNumber.nonnegative(),
        height: finiteNumber.nonnegative(),
        rotation: finiteNumber,
        scaleX: finiteNumber,
        scaleY: finiteNumber,
      })
      .strict(),
    visible: z.boolean(),
    ports: z.array(portSchema),
    bindings: z.array(z.union([resolvedBindingSchema, pendingBindingSchema])),
  })
  .strict();

const materialSchema = z
  .object({
    type: nonBlank,
    name: nonBlank,
    category: z.enum(["hvac", "electrical", "sensor", "basic_shape"]),
    defaultSize: z
      .object({ width: finiteNumber.nonnegative(), height: finiteNumber.nonnegative() })
      .strict(),
    ports: z.array(portSchema),
  })
  .strict();

const endpointSchema = z.object({ nodeId: nonBlank, portId: nonBlank }).strict();
const safeDataPointSchema = z
  .object({
    id: nonBlank,
    nodeId: nonBlank.optional(),
    propertyId: nonBlank,
    displayName: nonBlank,
    dataType: z.enum(["string", "number", "boolean"]),
    deviceSemantic: nonBlank.optional(),
  })
  .strict();

const projectionSchema = z
  .object({
    projectionVersion: z.literal(1),
    documentRevision: nonNegativeInteger,
    documentSchemaVersion: z.literal(2),
    materialCatalogRevision: nonBlank,
    safeDataPointCatalogRevision: nonBlank,
    canvas: z
      .object({
        sizeMode: z.enum(["fit", "fixed"]),
        width: finiteNumber.nonnegative(),
        height: finiteNumber.nonnegative(),
      })
      .strict(),
    context: z
      .object({
        mode: z.enum(["full", "relevant"]),
        truncated: z.boolean(),
        seedNodeIds: z.array(nonBlank),
      })
      .strict(),
    nodes: z.array(nodeSchema),
    materials: z.array(materialSchema),
    connections: z.array(
      z.object({ pipeId: nonBlank, source: endpointSchema, target: endpointSchema }).strict(),
    ),
    selection: z.array(nonBlank),
    safeDataPoints: z.array(safeDataPointSchema),
  })
  .strict();

const operationKindSchema = z.enum([
  "create_devices",
  "update_devices",
  "delete_devices",
  "layout_devices",
  "connect_ports",
  "disconnect_ports",
  "upsert_bindings",
  "delete_bindings",
]);

const capabilitiesSchema = z
  .object({
    supportedPlanSchemaVersions: z.array(nonNegativeInteger),
    supportedOperations: z.array(operationKindSchema),
    documentSchemaVersion: z.literal(2),
    editorVersion: nonBlank,
    materialCatalogRevision: nonBlank,
    promptLocale: nonBlank,
  })
  .strict();

const compilerFeedbackSchema = z
  .object({
    issues: z.array(
      z
        .object({
          code: z.enum([
            "PLAN_INVALID",
            "PLAN_SCHEMA_INCOMPATIBLE",
            "SELECTOR_NOT_ALLOWED",
            "STALE_DOCUMENT",
            "STALE_MATERIAL_CATALOG",
            "STALE_SAFE_DATA_POINT_CATALOG",
            "STALE_POLICY",
            "OPERATION_NOT_ALLOWED",
            "POLICY_LIMIT_EXCEEDED",
            "OPERATION_REFERENCE_NOT_FOUND",
            "PLAN_REFERENCE_NOT_FOUND",
            "DEPENDENCY_CYCLE",
            "NODE_NOT_FOUND",
            "MATERIAL_NOT_FOUND",
            "DATA_POINT_NOT_FOUND",
            "BINDING_NOT_FOUND",
            "COMMAND_FAILED",
            "COMPILED_PLAN_INVALID",
            "RESULT_HASH_MISMATCH",
            "ROLLBACK_FAILED",
            "CANCELLED",
          ]),
          path: z.string(),
          message: nonBlank,
          operationId: nonBlank.optional(),
        })
        .strict(),
    ),
    requiresClarification: z.boolean(),
  })
  .strict();

const requestSchema = z
  .object({
    turnId: nonBlank,
    sequence: nonNegativeInteger,
    idempotencyKey: nonBlank,
    planningSessionId: nonBlank.nullable(),
    userMessage: nonBlank,
    projection: projectionSchema,
    capabilities: capabilitiesSchema,
    compilerFeedback: compilerFeedbackSchema.optional(),
  })
  .strict()
  .superRefine((request, context) => {
    if (
      request.capabilities.materialCatalogRevision !== request.projection.materialCatalogRevision
    ) {
      context.addIssue({
        code: "custom",
        path: ["capabilities", "materialCatalogRevision"],
        message: "Capability and projection material catalog revisions must match",
      });
    }
  });

export function parseAgentTurnRequest(value: unknown): AgentTurnRequest {
  return requestSchema.parse(value) as AgentTurnRequest;
}
