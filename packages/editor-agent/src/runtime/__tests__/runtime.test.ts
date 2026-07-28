import { describe, expect, it } from "vitest";

import {
  createCanvasAgentRuntime,
  type AgentServerEvent,
  type AgentTurnRequest,
  type CanvasAgentClient,
  type CompileCanvasChangePlanResult,
  type CompiledPlan,
  type ExecuteCompiledPlanResult,
} from "../../index";

const plan = {
  schemaVersion: 1,
  planId: "plan-1",
  planningSessionId: "session-1",
  baseDocumentRevision: 0,
  baseMaterialCatalogRevision: "materials-1",
  intentSummary: "Create a pump",
  operations: [
    {
      operationId: "create",
      kind: "create_devices",
      devices: [{ planRef: "new-pump", materialType: "pump" }],
    },
  ],
  unresolvedBindings: [],
} as const;

const compiledPlan = {
  compiledPlanId: "compiled-1",
  planId: "plan-1",
  baseDocumentRevision: 0,
  baseDocumentHash: "base-hash",
  baseMaterialCatalogRevision: "materials-1",
  safeDataPointCatalogRevision: "points-1",
  policyRevision: "policy-1",
  algorithmRevision: "editor-agent-compiler-v1+layered-grid-v1+orthogonal-visibility-v1",
  planHash: "plan-hash",
  commands: [],
  impactSummary: {
    createdNodeIds: ["pump-1"],
    modifiedNodeIds: [],
    deletedNodeIds: [],
    createdConnectionIds: [],
    deletedConnectionIds: [],
    upsertedBindings: [],
    deletedBindings: [],
    cascadedPipeIds: [],
    pendingBindingIds: [],
    defaultsApplied: [],
    warnings: [],
    requiresEnhancedConfirmation: false,
  },
  resultDocumentHash: "result-hash",
  integrityHash: "integrity-hash",
} satisfies CompiledPlan;

const request = {
  turnId: "turn-1",
  sequence: 1,
  idempotencyKey: "turn-1-attempt-1",
  planningSessionId: null,
  userMessage: "Create a pump",
  projection: {
    projectionVersion: 1,
    documentRevision: 0,
    documentSchemaVersion: 2,
    materialCatalogRevision: "materials-1",
    safeDataPointCatalogRevision: "points-1",
    canvas: { sizeMode: "fixed", width: 800, height: 600 },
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
    materialCatalogRevision: "materials-1",
    promptLocale: "en",
  },
} satisfies AgentTurnRequest;

function clientFrom(events: readonly AgentServerEvent[]): CanvasAgentClient {
  return {
    async *streamTurn() {
      yield* events;
    },
  };
}

function compiled(result: CompiledPlan = compiledPlan): CompileCanvasChangePlanResult {
  return { status: "compiled", compiledPlan: result };
}

const executed: ExecuteCompiledPlanResult = {
  status: "executed",
  commandCount: 0,
  documentRevision: 1,
  impactSummary: compiledPlan.impactSummary,
};

describe("Canvas Agent runtime", () => {
  it("maps planning stages to a framework-neutral public snapshot and awaits approval", async () => {
    const statuses: string[] = [];
    const runtime = createCanvasAgentRuntime({
      client: clientFrom([
        { stage: "analyzing", planningSessionId: "session-1", sequence: 1 },
        { stage: "planning", planningSessionId: "session-1", sequence: 2 },
        { stage: "validating", planningSessionId: "session-1", sequence: 3 },
        { stage: "ready", planningSessionId: "session-1", sequence: 4, plan },
      ]),
      compilePlan: () => Promise.resolve(compiled()),
      executePlan: () => Promise.resolve(executed),
    });
    runtime.subscribe((snapshot) => statuses.push(snapshot.status));

    await runtime.submit(request);

    expect(statuses).toEqual([
      "idle",
      "analyzing",
      "analyzing",
      "planning",
      "validating",
      "validating",
      "awaiting_approval",
    ]);
    expect(runtime.getSnapshot()).toMatchObject({
      planningSessionId: "session-1",
      status: "awaiting_approval",
      proposedPlan: plan,
      compiledPlan,
      impactSummary: compiledPlan.impactSummary,
      editorMutationLocked: false,
    });

    expect(await runtime.approve()).toEqual({ status: "executed" });
    expect(runtime.getSnapshot()).toMatchObject({
      status: "succeeded",
      editorMutationLocked: false,
    });
  });

  it("surfaces clarification questions without compiling", async () => {
    let compileCalls = 0;
    const runtime = createCanvasAgentRuntime({
      client: clientFrom([
        { stage: "analyzing", planningSessionId: "session-1", sequence: 1 },
        {
          stage: "awaiting_clarification",
          planningSessionId: "session-1",
          sequence: 2,
          question: { id: "q-1", prompt: "Which pump should be updated?" },
        },
      ]),
      compilePlan: () => {
        compileCalls += 1;
        return Promise.resolve(compiled());
      },
      executePlan: () => Promise.resolve(executed),
    });

    await runtime.submit(request);

    expect(compileCalls).toBe(0);
    expect(runtime.getSnapshot()).toMatchObject({
      status: "awaiting_clarification",
      pendingQuestion: { id: "q-1", prompt: "Which pump should be updated?" },
    });
  });

  it("requires explicit enhanced confirmation for destructive impact", async () => {
    let executionCalls = 0;
    const destructivePlan: CompiledPlan = {
      ...compiledPlan,
      impactSummary: { ...compiledPlan.impactSummary, requiresEnhancedConfirmation: true },
    };
    const runtime = createCanvasAgentRuntime({
      client: clientFrom([{ stage: "ready", planningSessionId: "session-1", sequence: 1, plan }]),
      compilePlan: () => Promise.resolve(compiled(destructivePlan)),
      executePlan: () => {
        executionCalls += 1;
        return Promise.resolve(executed);
      },
    });
    await runtime.submit(request);

    expect(await runtime.approve()).toEqual({ status: "enhanced_confirmation_required" });
    expect(executionCalls).toBe(0);
    expect(runtime.getSnapshot().status).toBe("awaiting_approval");

    expect(await runtime.approve({ enhancedConfirmation: true })).toEqual({ status: "executed" });
    expect(executionCalls).toBe(1);
  });

  it("cooperatively cancels an active execution", async () => {
    let executionSignal: AbortSignal | undefined;
    let releaseExecution: (() => void) | undefined;
    const executionStarted = new Promise<void>((resolve) => {
      releaseExecution = resolve;
    });
    const runtime = createCanvasAgentRuntime({
      client: clientFrom([{ stage: "ready", planningSessionId: "session-1", sequence: 1, plan }]),
      compilePlan: () => Promise.resolve(compiled()),
      executePlan: (_plan, signal) => {
        executionSignal = signal;
        releaseExecution?.();
        return new Promise((resolve) => {
          signal.addEventListener("abort", () =>
            resolve({ status: "cancelled", code: "CANCELLED" }),
          );
        });
      },
    });
    await runtime.submit(request);

    const approval = runtime.approve();
    await executionStarted;
    runtime.cancel();
    expect(runtime.getSnapshot()).toMatchObject({
      status: "cancel_pending",
      editorMutationLocked: true,
    });
    expect(executionSignal?.aborted).toBe(true);
    expect(await approval).toEqual({ status: "cancelled" });
    expect(runtime.getSnapshot()).toMatchObject({
      status: "cancelled",
      editorMutationLocked: false,
    });
  });
});
