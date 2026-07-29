import { describe, expect, it } from "vitest";

import { createDeepSeekPlanningModel, DeepSeekTransportFailure } from "../deepseek.js";
import type {
  DeepSeekTransport,
  DeepSeekTransportRequest,
  DeepSeekTransportResponse,
  PlanningInput,
  RequirementInput,
} from "../types.js";

function transportFrom(
  handler: (request: DeepSeekTransportRequest) => Promise<DeepSeekTransportResponse>,
): DeepSeekTransport {
  return { invoke: handler };
}

const projection = {
  projectionVersion: 1,
  documentRevision: 4,
  documentSchemaVersion: 2,
  materialCatalogRevision: "materials-4",
  safeDataPointCatalogRevision: "points-2",
  canvas: { sizeMode: "fixed", width: 800, height: 600 },
  context: { mode: "full", truncated: false, seedNodeIds: [] },
  nodes: [],
  materials: [],
  connections: [],
  selection: [],
  safeDataPoints: [],
} as const;

const capabilities = {
  supportedPlanSchemaVersions: [1],
  supportedOperations: ["create_devices"],
  documentSchemaVersion: 2,
  editorVersion: "test",
  materialCatalogRevision: "materials-4",
  promptLocale: "en",
} as const;

const requirementInput: RequirementInput = {
  userMessage: "Create two pumps",
  conversation: [{ role: "user", content: "Create two pumps" }],
  projection,
  capabilities,
};

const planningInput: PlanningInput = {
  planningSessionId: "session-1",
  conversation: requirementInput.conversation,
  normalizedIntent: {
    summary: "Create two pumps",
    requestedOperations: ["create_devices"],
    targetNodeIds: [],
  },
  projection,
  capabilities,
  previousPlan: null,
  compilerFeedback: null,
  repairAttempt: 0,
};

describe("DeepSeek V4 Pro planning adapter", () => {
  it("uses non-thinking JSON for analysis and thinking tool output for planning", async () => {
    const requests: DeepSeekTransportRequest[] = [];
    const transport = transportFrom(async (request) => {
      requests.push(request);
      if (request.purpose === "requirements") {
        return {
          content: JSON.stringify({
            status: "ready",
            intent: {
              summary: "Create two pumps",
              requestedOperations: ["create_devices"],
              targetNodeIds: [],
            },
          }),
          toolCalls: [],
        };
      }
      return {
        content: "",
        toolCalls: [{ name: "propose_canvas_change_plan", arguments: { schemaVersion: 1 } }],
      };
    });
    const model = createDeepSeekPlanningModel({
      transport,
      capabilities: { toolCalls: true, jsonOutput: true, strictToolCalls: false },
    });

    await expect(
      model.analyzeRequirements(requirementInput, new AbortController().signal),
    ).resolves.toMatchObject({ status: "ready" });
    await expect(model.proposePlan(planningInput, new AbortController().signal)).resolves.toEqual({
      schemaVersion: 1,
    });
    expect(
      requests.map(({ model, purpose, thinking, outputMode }) => ({
        model,
        purpose,
        thinking,
        outputMode,
      })),
    ).toEqual([
      {
        model: "deepseek-v4-pro",
        purpose: "requirements",
        thinking: "disabled",
        outputMode: "json",
      },
      {
        model: "deepseek-v4-pro",
        purpose: "plan",
        thinking: "enabled",
        outputMode: "plan-tool",
      },
    ]);
  });

  it("falls back to JSON output when the capability probe rejects tool calls", async () => {
    const requests: DeepSeekTransportRequest[] = [];
    const transport = transportFrom(async (request) => {
      requests.push(request);
      if (request.purpose === "probe-tool") {
        throw new DeepSeekTransportFailure("tool unsupported", 400);
      }
      return {
        content: request.purpose === "probe-json" ? '{"ok":true}' : '{"schemaVersion":1}',
        toolCalls: [],
      };
    });
    const model = createDeepSeekPlanningModel({ transport });

    await expect(model.probeCapabilities(new AbortController().signal)).resolves.toEqual({
      toolCalls: false,
      jsonOutput: true,
      strictToolCalls: false,
    });
    await expect(model.proposePlan(planningInput, new AbortController().signal)).resolves.toEqual({
      schemaVersion: 1,
    });
    expect(requests.at(-1)?.outputMode).toBe("json");
  });

  it("enables strict tool calls when the endpoint probe accepts them", async () => {
    const requests: DeepSeekTransportRequest[] = [];
    const transport = transportFrom(async (request) => {
      requests.push(request);
      if (request.purpose === "probe-json") return { content: '{"ok":true}', toolCalls: [] };
      return {
        content: "",
        toolCalls: [{ name: "propose_canvas_change_plan", arguments: { schemaVersion: 1 } }],
      };
    });
    const model = createDeepSeekPlanningModel({ transport });

    await expect(model.probeCapabilities(new AbortController().signal)).resolves.toEqual({
      toolCalls: true,
      jsonOutput: true,
      strictToolCalls: true,
    });
    await model.proposePlan(planningInput, new AbortController().signal);

    expect(requests[0]?.strictToolCall).toBe(true);
    expect(requests.at(-1)?.strictToolCall).toBe(true);
  });

  it("retries retryable transport failures twice without changing model", async () => {
    const requests: DeepSeekTransportRequest[] = [];
    const transport = transportFrom(async (request) => {
      requests.push(request);
      if (requests.length < 3) throw new DeepSeekTransportFailure("unavailable", 503);
      return {
        content: JSON.stringify({
          status: "ready",
          intent: {
            summary: "Create two pumps",
            requestedOperations: ["create_devices"],
            targetNodeIds: [],
          },
        }),
        toolCalls: [],
      };
    });
    const model = createDeepSeekPlanningModel({
      transport,
      capabilities: { toolCalls: false, jsonOutput: true, strictToolCalls: false },
    });

    await model.analyzeRequirements(requirementInput, new AbortController().signal);
    expect(requests).toHaveLength(3);
    expect(new Set(requests.map((request) => request.model))).toEqual(new Set(["deepseek-v4-pro"]));
  });
});
