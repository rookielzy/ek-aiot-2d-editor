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
