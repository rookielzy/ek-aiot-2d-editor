import type { JSONSchema } from "json-schema-to-ts";

export const writeLeaseFencingTokenSchema = {
  type: "integer",
  minimum: 1,
  maximum: Number.MAX_SAFE_INTEGER,
} as const satisfies JSONSchema;

export const worldBoundsSchema = {
  type: "object",
  properties: {
    x: { type: "number" },
    y: { type: "number" },
    width: { type: "number", minimum: 0 },
    height: { type: "number", minimum: 0 },
  },
  required: ["x", "y", "width", "height"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const worldPointSchema = {
  type: "object",
  properties: {
    x: { type: "number" },
    y: { type: "number" },
  },
  required: ["x", "y"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const clarificationCandidateSchema = {
  type: "object",
  properties: {
    candidateId: { type: "string", minLength: 1 },
    targetId: { type: "string", minLength: 1 },
    portId: { type: "string", minLength: 1 },
    label: { type: "string", minLength: 1 },
    role: { enum: ["inlet", "outlet", "bidirectional"] },
    category: { type: "string", minLength: 1 },
    medium: { type: "string", minLength: 1 },
    occupied: { type: "boolean" },
    occupiedByConnectionId: { type: "string", minLength: 1 },
    worldPosition: worldPointSchema,
  },
  required: ["candidateId", "targetId", "label"],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const clarificationDataSchema = {
  type: "object",
  properties: {
    documentRevision: { type: "integer", minimum: 0 },
    candidates: {
      type: "array",
      minItems: 2,
      maxItems: 50,
      items: clarificationCandidateSchema,
    },
  },
  required: ["documentRevision", "candidates"],
  additionalProperties: false,
} as const satisfies JSONSchema;
