import { describe, expect, expectTypeOf, it } from "vitest";

import type { AgentRuntimeClient, AgentRuntimeProposeRequest, AgentTimelineEvent } from "../index";
import {
  agentRuntimeProtocolVersion,
  canvasIntentIrVersion,
  checkAgentRuntimeCompatibility,
  collectUnsafeAgentRuntimePayloadIssues,
  sanitizeAgentTimelineEvent,
} from "../index";

describe("agent runtime protocol and timeline", () => {
  it("accepts matching protocol versions and reports typed incompatibility", () => {
    expect(
      checkAgentRuntimeCompatibility({
        agentRuntimeProtocolVersion,
        canvasIntentIrVersion,
      }),
    ).toEqual({ compatible: true, issues: [] });

    const result = checkAgentRuntimeCompatibility({
      agentRuntimeProtocolVersion: 999,
      canvasIntentIrVersion: 998,
    });

    expect(result.compatible).toBe(false);
    if (!result.compatible) {
      expect(result.issues).toHaveLength(2);
      expect(result.issues[0]).toMatchObject({
        code: "agent_runtime_incompatible",
        expected: "1",
        received: "999",
      });
    }
  });

  it("defines runtime request with sensitive user prompt and safe context", () => {
    expectTypeOf<AgentRuntimeClient>().toHaveProperty("propose");
    expectTypeOf<AgentRuntimeProposeRequest>().toHaveProperty("userPrompt").toEqualTypeOf<string>();
    expectTypeOf<AgentRuntimeProposeRequest>()
      .toHaveProperty("agentRuntimeProtocolVersion")
      .toEqualTypeOf<1>();
  });

  it("sanitizes timeline summaries and ignores raw extra fields", () => {
    const eventWithRawFields: AgentTimelineEvent & Record<string, unknown> = {
      id: "event-1",
      phase: "provider_call",
      status: "completed",
      safeSummary: "1234567890",
      tool: {
        toolName: "material_match",
        inputSummary: "abcdefghij",
        outputSummary: "klmnopqrst",
        outputCount: 2,
      },
      rawPrompt: "SECRET_PROMPT",
      rawProviderResponse: "SECRET_RESPONSE",
    };
    const sanitized = sanitizeAgentTimelineEvent(eventWithRawFields, {
      maxTimelineSummaryChars: 5,
      maxToolInputSummaryChars: 4,
      maxToolOutputSummaryChars: 4,
    });
    const serialized = JSON.stringify(sanitized);

    expect(sanitized.safeSummary).toBe("12...");
    expect(sanitized.tool?.inputSummary).toBe("a...");
    expect(sanitized.tool?.outputSummary).toBe("k...");
    expect(serialized).not.toContain("SECRET_PROMPT");
    expect(serialized).not.toContain("SECRET_RESPONSE");
  });

  it("flags unsafe raw fields in runtime response fixtures", () => {
    const issues = collectUnsafeAgentRuntimePayloadIssues({
      agentRuntimeProtocolVersion: 1,
      canvasIntentIrVersion: 1,
      timeline: [{ rawPrompt: "SECRET_PROMPT" }],
      unresolved: [{ code: "x", safeSummary: "safe", sourceText: "SECRET_SOURCE" }],
      errors: [{ code: "x", safeSummary: "safe", rawProviderResponse: "SECRET_RESPONSE" }],
    });

    expect(issues.map((item) => item.code)).toEqual([
      "unsafe_raw_field",
      "unsafe_raw_field",
      "unsafe_raw_field",
    ]);
    expect(issues.map((item) => item.path)).toEqual([
      "timeline[0].rawPrompt",
      "unresolved[0].sourceText",
      "errors[0].rawProviderResponse",
    ]);
  });
});
