import type {
  CanvasChangePlanV1,
  CanvasPlanningProjection,
  PlanningCapabilities,
} from "@ek-aiot/2d-editor-agent";
import { describe, expect, it, vi } from "vitest";

import { createPlanningGraph, type PlanningGraphEvent } from "../planning-graph.js";
import type { PlanningModelPort, RequirementResult } from "../../providers/types.js";

const projection: CanvasPlanningProjection = {
  projectionVersion: 1,
  documentRevision: 7,
  documentSchemaVersion: 2,
  materialCatalogRevision: "materials-7",
  safeDataPointCatalogRevision: "points-1",
  canvas: { sizeMode: "fixed", width: 1200, height: 800 },
  context: { mode: "full", truncated: false, seedNodeIds: [] },
  nodes: [],
  materials: [],
  connections: [],
  selection: [],
  safeDataPoints: [],
};

const capabilities: PlanningCapabilities = {
  supportedPlanSchemaVersions: [1],
  supportedOperations: ["create_devices", "layout_devices"],
  documentSchemaVersion: 2,
  editorVersion: "test",
  materialCatalogRevision: "materials-7",
  promptLocale: "zh-CN",
};

function validPlan(sessionId = "session-1"): CanvasChangePlanV1 {
  return {
    schemaVersion: 1,
    planId: "plan-1",
    planningSessionId: sessionId,
    baseDocumentRevision: 7,
    baseMaterialCatalogRevision: "materials-7",
    intentSummary: "创建一个设备",
    operations: [],
    unresolvedBindings: [],
  };
}

function model(
  options: {
    requirements?: readonly RequirementResult[];
    plans?: readonly unknown[];
    proposePlan?: PlanningModelPort["proposePlan"];
  } = {},
): PlanningModelPort & {
  analyzeRequirements: ReturnType<typeof vi.fn<PlanningModelPort["analyzeRequirements"]>>;
  proposePlan: ReturnType<typeof vi.fn<PlanningModelPort["proposePlan"]>>;
} {
  const requirements = [...(options.requirements ?? [])];
  const plans = [...(options.plans ?? [validPlan()])];
  return {
    providerId: "test",
    modelId: "test-model",
    probeCapabilities: vi.fn(async () => ({
      toolCalls: true,
      jsonOutput: true,
      strictToolCalls: true,
    })),
    analyzeRequirements: vi.fn(
      async () =>
        requirements.shift() ?? {
          status: "ready",
          intent: {
            summary: "创建一个设备",
            requestedOperations: ["create_devices"],
            targetNodeIds: [],
          },
        },
    ),
    proposePlan: vi.fn(options.proposePlan ?? (async () => plans.shift() ?? validPlan())),
  };
}

async function collect(stream: AsyncIterable<PlanningGraphEvent>): Promise<PlanningGraphEvent[]> {
  const events: PlanningGraphEvent[] = [];
  for await (const event of stream) events.push(event);
  return events;
}

function turn(
  overrides: Partial<Parameters<ReturnType<typeof createPlanningGraph>["streamTurn"]>[0]> = {},
) {
  return {
    threadId: "session-1",
    userMessage: "创建一个设备",
    projection,
    capabilities,
    signal: new AbortController().signal,
    ...overrides,
  };
}

describe("planning graph", () => {
  it("analyzes, plans, validates, and returns a schema-valid plan", async () => {
    const planningModel = model();
    const graph = createPlanningGraph({ model: planningModel });

    const events = await collect(graph.streamTurn(turn()));

    expect(events.map((event) => event.stage)).toEqual([
      "analyzing",
      "planning",
      "validating",
      "ready",
    ]);
    expect(events.at(-1)).toEqual({ stage: "ready", plan: validPlan() });
  });

  it("checkpoints a clarification and resumes without repeating work before the interrupt", async () => {
    const planningModel = model({
      requirements: [
        {
          status: "clarification",
          intent: {
            summary: "创建设备",
            requestedOperations: ["create_devices"],
            targetNodeIds: [],
          },
          question: { id: "material", prompt: "要创建哪种设备？" },
        },
        {
          status: "ready",
          intent: {
            summary: "创建水泵",
            requestedOperations: ["create_devices"],
            targetNodeIds: [],
          },
        },
      ],
    });
    const graph = createPlanningGraph({ model: planningModel });

    const first = await collect(graph.streamTurn(turn()));
    const resumed = await collect(
      graph.streamTurn(turn({ userMessage: "水泵", resumeClarification: true })),
    );

    expect(first).toEqual([
      { stage: "analyzing" },
      { stage: "awaiting_clarification", question: { id: "material", prompt: "要创建哪种设备？" } },
    ]);
    expect(resumed.map((event) => event.stage)).toEqual([
      "analyzing",
      "planning",
      "validating",
      "ready",
    ]);
    expect(planningModel.analyzeRequirements).toHaveBeenCalledTimes(2);
  });

  it("repairs invalid provider output at most twice", async () => {
    const planningModel = model({ plans: [{ bad: 1 }, { bad: 2 }, { bad: 3 }] });
    const graph = createPlanningGraph({ model: planningModel });

    const events = await collect(graph.streamTurn(turn()));

    expect(events.map((event) => event.stage)).toEqual([
      "analyzing",
      "planning",
      "validating",
      "repairing",
      "validating",
      "repairing",
      "validating",
      "failed",
    ]);
    expect(events.at(-1)).toMatchObject({
      stage: "failed",
      error: { code: "PLAN_VALIDATION_FAILED", retryable: false },
    });
    expect(planningModel.proposePlan).toHaveBeenCalledTimes(3);
  });

  it("repairs the checkpointed plan from browser compiler feedback", async () => {
    const repairedPlan = { ...validPlan(), planId: "plan-2" };
    const planningModel = model({ plans: [validPlan(), repairedPlan] });
    const graph = createPlanningGraph({ model: planningModel });
    await collect(graph.streamTurn(turn()));
    const feedback = {
      issues: [
        {
          code: "MATERIAL_NOT_FOUND" as const,
          path: "$.operations[0]",
          message: "Material is unavailable",
        },
      ],
      requiresClarification: false,
    };

    const events = await collect(
      graph.streamTurn(turn({ userMessage: "请修复计划", compilerFeedback: feedback })),
    );

    expect(events.map((event) => event.stage)).toEqual(["repairing", "validating", "ready"]);
    expect(events.at(-1)).toEqual({ stage: "ready", plan: repairedPlan });
    expect(planningModel.proposePlan).toHaveBeenLastCalledWith(
      expect.objectContaining({
        previousPlan: validPlan(),
        compilerFeedback: feedback,
        repairAttempt: 1,
      }),
      expect.any(AbortSignal),
    );
  });

  it("propagates cancellation into the active model call", async () => {
    const controller = new AbortController();
    const planningModel = model({
      proposePlan: (_input, signal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener(
            "abort",
            () => reject(new DOMException("The operation was aborted", "AbortError")),
            { once: true },
          );
        }),
    });
    const graph = createPlanningGraph({ model: planningModel });

    const consuming = collect(graph.streamTurn(turn({ signal: controller.signal })));
    await vi.waitFor(() => expect(planningModel.proposePlan).toHaveBeenCalledOnce());
    controller.abort();

    await expect(consuming).rejects.toMatchObject({ name: "AbortError" });
  });
});
