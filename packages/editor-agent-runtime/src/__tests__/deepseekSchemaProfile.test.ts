import { describe, expect, it } from "vitest";

import {
  DEEPSEEK_STRICT_TOOL_NAME,
  createDeepSeekSchemaProfile,
  validateDeepSeekStrictSchema,
} from "../provider/deepseekSchemaProfile";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function expectStrictObjects(value: unknown): void {
  if (Array.isArray(value)) {
    for (const item of value) expectStrictObjects(item);
    return;
  }
  if (!isRecord(value)) return;

  if (value.type === "object") {
    const properties = value.properties;
    expect(isRecord(properties)).toBe(true);
    if (!isRecord(properties)) return;
    expect(value.additionalProperties).toBe(false);
    expect(value.required).toEqual(Object.keys(properties));
  }

  for (const child of Object.values(value)) expectStrictObjects(child);
}

describe("DeepSeek schema profile", () => {
  it("uses JSON-object mode with an explicit JSON-only system instruction by default", () => {
    const profile = createDeepSeekSchemaProfile();

    expect(profile.mode).toBe("json");
    expect(profile.responseFormat).toEqual({ type: "json_object" });
    expect(profile.systemInstruction).toContain("JSON");
    expect(profile.systemInstruction).toMatch(/only/i);
    expect(profile.systemInstruction).toContain('{"candidateIntents":[],"unresolved":[]}');
    for (const kind of [
      "create_material_node",
      "move_node",
      "create_pipe",
      "reconnect_pipe",
      "set_node_text",
      "set_node_name",
      "set_device_info",
      "unresolved_request",
    ]) {
      expect(profile.systemInstruction).toContain(kind);
    }
    for (const contextField of ["materials", "target", "writableNodes", "affectedPipes"]) {
      expect(profile.systemInstruction).toContain(contextField);
    }
    expect(profile.tool).toBeUndefined();
  });

  it("builds a strict tool profile with only supported, fully closed object schemas", () => {
    const profile = createDeepSeekSchemaProfile({ mode: "strict_tool" });

    expect(profile.mode).toBe("strict_tool");
    expect(profile.responseFormat).toBeUndefined();
    expect(profile.tool).toMatchObject({
      type: "function",
      function: {
        name: DEEPSEEK_STRICT_TOOL_NAME,
        strict: true,
      },
    });
    expectStrictObjects(profile.tool?.function.parameters);
    expect(validateDeepSeekStrictSchema(profile.tool?.function.parameters)).toEqual({ ok: true });
  });

  it("rejects unsupported strict-schema constraints locally", () => {
    const invalidSchema = {
      type: "object",
      properties: {
        candidateIntents: {
          type: "array",
          items: { type: "object", properties: {}, required: [], additionalProperties: false },
        },
        unresolved: {
          type: "array",
          items: { type: "object", properties: {}, required: [], additionalProperties: false },
        },
      },
      required: ["candidateIntents", "unresolved"],
      additionalProperties: false,
      minItems: 1,
    };

    expect(validateDeepSeekStrictSchema(invalidSchema)).toEqual({
      ok: false,
      code: "unsupported_strict_schema",
    });
  });
});
