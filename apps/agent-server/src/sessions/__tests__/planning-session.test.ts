import type {
  AgentServerEvent,
  AgentTurnRequest,
  CanvasChangePlanV1,
} from "@ek-aiot/2d-editor-agent";
import { MemorySaver } from "@langchain/langgraph";
import { describe, expect, it, vi } from "vitest";

import { createPlanningSessionService, PlanningSessionError } from "../planning-session.js";
import type { PlanningDiagnosticLogger, PlanningTraceSink } from "../../observability/types.js";
import type { PlanningModelPort } from "../../providers/types.js";

const request: AgentTurnRequest = {
  turnId: "turn-1",
  sequence: 1,
  idempotencyKey: "idem-1",
  planningSessionId: null,
  userMessage: "创建一个设备",
  projection: {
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
  },
  capabilities: {
    supportedPlanSchemaVersions: [1],
    supportedOperations: ["create_devices"],
    documentSchemaVersion: 2,
    editorVersion: "test",
    materialCatalogRevision: "materials-7",
    promptLocale: "zh-CN",
  },
};

function validPlan(): CanvasChangePlanV1 {
  return {
    schemaVersion: 1,
    planId: "plan-1",
    planningSessionId: "session-1",
    baseDocumentRevision: 7,
    baseMaterialCatalogRevision: "materials-7",
    intentSummary: "创建一个设备",
    operations: [],
    unresolvedBindings: [],
  };
}

function model(proposePlan: PlanningModelPort["proposePlan"] = async () => validPlan()) {
  return {
    providerId: "deepseek",
    modelId: "deepseek-v4-pro",
    probeCapabilities: vi.fn(async () => ({
      toolCalls: true,
      jsonOutput: true,
      strictToolCalls: false,
    })),
    analyzeRequirements: vi.fn(async () => ({
      status: "ready" as const,
      intent: {
        summary: "创建一个设备",
        requestedOperations: ["create_devices"],
        targetNodeIds: [],
      },
    })),
    proposePlan: vi.fn(proposePlan),
  } satisfies PlanningModelPort;
}

async function collect(stream: AsyncIterable<AgentServerEvent>): Promise<AgentServerEvent[]> {
  const events: AgentServerEvent[] = [];
  for await (const event of stream) events.push(event);
  return events;
}

describe("planning session service", () => {
  it("creates a stable session and emits strict transport events", async () => {
    const planningModel = model();
    const service = createPlanningSessionService({
      model: planningModel,
      idleTtlMs: 60_000,
      idFactory: () => "session-1",
    });

    const events = await collect(service.streamTurn(request));

    expect(events.map((event) => event.stage)).toEqual([
      "analyzing",
      "assistant_message",
      "planning",
      "assistant_message",
      "validating",
      "assistant_message",
      "ready",
    ]);
    expect(events[1]).toMatchObject({
      stage: "assistant_message",
      kind: "analysis_summary",
      text: "创建一个设备",
    });
    expect(events.map((event) => event.sequence)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(events.every((event) => event.planningSessionId === "session-1")).toBe(true);
  });

  it("replays a completed idempotent turn without invoking the model again", async () => {
    const planningModel = model();
    const service = createPlanningSessionService({
      model: planningModel,
      idleTtlMs: 60_000,
      idFactory: () => "session-1",
    });
    const first = await collect(service.streamTurn(request));

    const replay = await collect(service.streamTurn(request));

    expect(replay).toEqual(first);
    expect(planningModel.analyzeRequirements).toHaveBeenCalledOnce();
    expect(planningModel.proposePlan).toHaveBeenCalledOnce();
  });

  it("rejects stale request sequences for an existing session", async () => {
    const service = createPlanningSessionService({
      model: model(),
      idleTtlMs: 60_000,
      idFactory: () => "session-1",
    });
    await collect(service.streamTurn(request));

    const stale = collect(
      service.streamTurn({
        ...request,
        planningSessionId: "session-1",
        idempotencyKey: "idem-2",
      }),
    );

    await expect(stale).rejects.toMatchObject({
      code: "STALE_TURN_SEQUENCE",
    } satisfies Partial<PlanningSessionError>);
  });

  it("rolls back the request sequence when a consumer closes before a terminal event", async () => {
    const service = createPlanningSessionService({
      model: model(),
      idleTtlMs: 60_000,
      idFactory: () => "session-1",
    });
    const iterator = service.streamTurn(request)[Symbol.asyncIterator]();
    await expect(iterator.next()).resolves.toMatchObject({
      value: { stage: "analyzing" },
      done: false,
    });
    await iterator.return?.();

    const retry = await collect(service.streamTurn({ ...request, planningSessionId: "session-1" }));

    expect(retry.at(-1)?.stage).toBe("ready");
  });

  it("resumes a checkpointed clarification in the same session", async () => {
    const requirements = [
      {
        status: "clarification" as const,
        intent: { summary: "创建设备", requestedOperations: ["create_devices"], targetNodeIds: [] },
        question: { id: "material", prompt: "要创建哪种设备？" },
      },
      {
        status: "ready" as const,
        intent: { summary: "创建水泵", requestedOperations: ["create_devices"], targetNodeIds: [] },
      },
    ];
    const planningModel: PlanningModelPort = model();
    planningModel.analyzeRequirements = vi.fn(async () => requirements.shift()!);
    const service = createPlanningSessionService({
      model: planningModel,
      idleTtlMs: 60_000,
      idFactory: () => "session-1",
    });
    const first = await collect(service.streamTurn(request));

    const resumed = await collect(
      service.streamTurn({
        ...request,
        turnId: "turn-2",
        sequence: 2,
        idempotencyKey: "idem-2",
        planningSessionId: "session-1",
        userMessage: "水泵",
      }),
    );

    expect(first.at(-1)?.stage).toBe("awaiting_clarification");
    expect(resumed.map((event) => event.stage)).toEqual([
      "analyzing",
      "assistant_message",
      "planning",
      "assistant_message",
      "validating",
      "assistant_message",
      "ready",
    ]);
  });

  it("expires only idle sessions after their TTL", async () => {
    let currentTime = 1_000;
    const planningModel = model();
    const service = createPlanningSessionService({
      model: planningModel,
      idleTtlMs: 100,
      idFactory: () => "session-1",
      now: () => currentTime,
    });
    await collect(service.streamTurn(request));
    currentTime += 101;

    await expect(service.expireIdleSessions()).resolves.toBe(1);
    await expect(
      collect(
        service.streamTurn({
          ...request,
          sequence: 2,
          idempotencyKey: "idem-2",
          planningSessionId: "session-1",
        }),
      ),
    ).rejects.toMatchObject({ code: "SESSION_NOT_FOUND" });

    await collect(
      service.streamTurn({
        ...request,
        idempotencyKey: "idem-3",
      }),
    );
    expect(planningModel.analyzeRequirements).toHaveBeenLastCalledWith(
      expect.objectContaining({ conversation: [{ role: "user", content: request.userMessage }] }),
      expect.any(AbortSignal),
    );
  });

  it("retries checkpoint deletion before removing an expired session", async () => {
    let currentTime = 1_000;
    const checkpointer = new MemorySaver();
    const deleteThread = vi
      .spyOn(checkpointer, "deleteThread")
      .mockRejectedValueOnce(new Error("checkpoint store unavailable"));
    const service = createPlanningSessionService({
      model: model(),
      checkpointer,
      idleTtlMs: 100,
      idFactory: () => "session-1",
      now: () => currentTime,
    });
    await collect(service.streamTurn(request));
    currentTime += 101;

    await expect(service.expireIdleSessions()).resolves.toBe(0);
    await expect(service.expireIdleSessions()).resolves.toBe(1);
    expect(deleteThread).toHaveBeenCalledTimes(2);
  });

  it("cancels one active run and keeps tracing fail-open", async () => {
    let observedSignal: AbortSignal | undefined;
    let planCalls = 0;
    const planningModel = model((_input, signal) => {
      planCalls += 1;
      if (planCalls > 1) return Promise.resolve(validPlan());
      return new Promise((_resolve, reject) => {
        observedSignal = signal;
        signal.addEventListener(
          "abort",
          () => reject(new DOMException("The operation was aborted", "AbortError")),
          { once: true },
        );
      });
    });
    const service = createPlanningSessionService({
      model: planningModel,
      idleTtlMs: 60_000,
      idFactory: () => "session-1",
      traceSink: {
        record: vi.fn(() => {
          throw new Error("trace offline");
        }),
      },
    });
    const running = collect(service.streamTurn(request));
    await vi.waitFor(() => expect(observedSignal).toBeDefined());

    expect(service.cancelSession("session-1")).toBe(true);
    const events = await running;

    expect(observedSignal?.aborted).toBe(true);
    expect(events.at(-1)).toMatchObject({
      stage: "failed",
      error: { code: "CANCELLED", retryable: true },
    });

    const retry = await collect(service.streamTurn({ ...request, planningSessionId: "session-1" }));
    expect(retry.at(-1)?.stage).toBe("ready");
    expect(planningModel.proposePlan).toHaveBeenCalledTimes(2);
  });

  it("correlates attempt traces, diagnostics, terminal errors, and the turn trace", async () => {
    const traceRecord = vi.fn<PlanningTraceSink["record"]>(async () => undefined);
    const diagnosticRecord = vi.fn<PlanningDiagnosticLogger["record"]>();
    const service = createPlanningSessionService({
      model: model(async () => ({ invalid: true })),
      idleTtlMs: 60_000,
      idFactory: () => "session-1",
      diagnosticIdFactory: () => "diagnostic-1",
      traceSink: { includePayloads: false, record: traceRecord },
      diagnosticLogger: { record: diagnosticRecord },
    });

    const events = await collect(service.streamTurn(request));
    await vi.waitFor(() => expect(traceRecord).toHaveBeenCalledTimes(4));

    expect(events.at(-1)).toMatchObject({
      stage: "failed",
      error: { diagnosticId: "diagnostic-1" },
    });
    expect(traceRecord.mock.calls.map(([record]) => record.name)).toEqual([
      "planning.attempt",
      "planning.attempt",
      "planning.attempt",
      "planning.turn",
    ]);
    expect(traceRecord.mock.calls.every(([record]) => record.diagnosticId === "diagnostic-1")).toBe(
      true,
    );
    expect(diagnosticRecord).toHaveBeenCalledTimes(3);
    expect(
      diagnosticRecord.mock.calls.every(([record]) => record.diagnosticId === "diagnostic-1"),
    ).toBe(true);
  });

  it("keeps planning ready when attempt trace and diagnostic adapters fail", async () => {
    const service = createPlanningSessionService({
      model: model(),
      idleTtlMs: 60_000,
      idFactory: () => "session-1",
      diagnosticIdFactory: () => "diagnostic-1",
      traceSink: {
        record: vi.fn(() => {
          throw new Error("trace unavailable");
        }),
      },
      diagnosticLogger: {
        record: vi.fn(() => {
          throw new Error("logger unavailable");
        }),
      },
    });

    const events = await collect(service.streamTurn(request));

    expect(events.at(-1)).toEqual({
      stage: "ready",
      planningSessionId: "session-1",
      sequence: 6,
      plan: validPlan(),
    });
  });

  it("falls back to an internal diagnostic ID when the injected factory fails", async () => {
    const service = createPlanningSessionService({
      model: model(),
      idleTtlMs: 60_000,
      idFactory: () => "session-1",
      diagnosticIdFactory: () => {
        throw new Error("diagnostic ID source unavailable");
      },
    });

    const events = await collect(service.streamTurn(request));

    expect(events.at(-1)?.stage).toBe("ready");
  });
});
