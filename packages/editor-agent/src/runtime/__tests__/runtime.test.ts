import { describe, expect, it } from "vitest";

import {
  createCanvasAgentRuntime,
  type AgentServerEvent,
  type AgentTurnRequest,
  type CanvasAgentClient,
  type CompileCanvasChangePlanResult,
  type CompiledPlan,
  type ExecuteCompiledPlanResult,
  type PlanCompilerFeedback,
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

const staleDocumentFeedback: PlanCompilerFeedback = {
  issues: [
    {
      code: "STALE_DOCUMENT",
      path: "$.baseDocumentRevision",
      message: "Document revision changed after compilation",
    },
  ],
  requiresClarification: false,
};

describe("Canvas Agent runtime", () => {
  it("maps planning stages to a framework-neutral public snapshot and awaits approval", async () => {
    const statuses: string[] = [];
    const runtime = createCanvasAgentRuntime({
      client: clientFrom([
        { stage: "analyzing", planningSessionId: "session-1", sequence: 1 },
        {
          stage: "assistant_message",
          planningSessionId: "session-1",
          sequence: 2,
          kind: "analysis_summary",
          text: "I found the pump material and will create one device.",
        },
        { stage: "planning", planningSessionId: "session-1", sequence: 3 },
        {
          stage: "assistant_message",
          planningSessionId: "session-1",
          sequence: 4,
          kind: "plan_candidate",
          text: '{\n  "attempt": 0,\n  "candidate": { "planId": "plan-1" }\n}',
        },
        { stage: "validating", planningSessionId: "session-1", sequence: 5 },
        {
          stage: "assistant_message",
          planningSessionId: "session-1",
          sequence: 6,
          kind: "validation_feedback",
          text: '{\n  "attempt": 0,\n  "outcome": "valid",\n  "feedback": null\n}',
        },
        { stage: "ready", planningSessionId: "session-1", sequence: 7, plan },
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
      "analyzing",
      "planning",
      "planning",
      "validating",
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
    expect(runtime.getSnapshot().transcript).toEqual([
      { id: "transcript-1", role: "user", kind: "message", text: "Create a pump" },
      {
        id: "transcript-2",
        role: "agent",
        kind: "analysis",
        text: "I found the pump material and will create one device.",
      },
      {
        id: "transcript-3",
        role: "agent",
        kind: "plan_candidate",
        text: '{\n  "attempt": 0,\n  "candidate": { "planId": "plan-1" }\n}',
      },
      {
        id: "transcript-4",
        role: "agent",
        kind: "validation_feedback",
        text: '{\n  "attempt": 0,\n  "outcome": "valid",\n  "feedback": null\n}',
      },
      { id: "transcript-5", role: "agent", kind: "plan", text: "Create a pump" },
    ]);

    expect(await runtime.approve()).toEqual({ status: "executed" });
    expect(runtime.getSnapshot()).toMatchObject({
      status: "succeeded",
      editorMutationLocked: false,
    });
    expect(runtime.getSnapshot().transcript.at(-1)).toEqual({
      id: "transcript-6",
      role: "system",
      kind: "status",
      status: "execution_succeeded",
    });
  });

  it("preserves the complete conversation when beginning another request", async () => {
    const runtime = createCanvasAgentRuntime({
      client: clientFrom([{ stage: "ready", planningSessionId: "session-1", sequence: 1, plan }]),
      compilePlan: () => Promise.resolve(compiled()),
      executePlan: () => Promise.resolve(executed),
    });

    await runtime.submit(request);
    await runtime.approve();
    runtime.reset({ preserveTranscript: true });
    await runtime.submit({
      ...request,
      turnId: "turn-2",
      sequence: 2,
      idempotencyKey: "turn-2-attempt-1",
      userMessage: "Add a cooling tower",
    });

    expect(runtime.getSnapshot().transcript).toEqual([
      { id: "transcript-1", role: "user", kind: "message", text: "Create a pump" },
      { id: "transcript-2", role: "agent", kind: "plan", text: "Create a pump" },
      {
        id: "transcript-3",
        role: "system",
        kind: "status",
        status: "execution_succeeded",
      },
      { id: "transcript-4", role: "user", kind: "message", text: "Add a cooling tower" },
      { id: "transcript-5", role: "agent", kind: "plan", text: "Create a pump" },
    ]);

    runtime.reset();
    expect(runtime.getSnapshot().transcript).toEqual([]);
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

  it("does not revive a plan when cancellation happens during compilation", async () => {
    let resolveCompilation: ((result: CompileCanvasChangePlanResult) => void) | undefined;
    let markCompilationStarted: (() => void) | undefined;
    const compilationStarted = new Promise<void>((resolve) => {
      markCompilationStarted = resolve;
    });
    const runtime = createCanvasAgentRuntime({
      client: clientFrom([{ stage: "ready", planningSessionId: "session-1", sequence: 1, plan }]),
      compilePlan: () => {
        markCompilationStarted?.();
        return new Promise((resolve) => {
          resolveCompilation = resolve;
        });
      },
      executePlan: () => Promise.resolve(executed),
    });

    const submission = runtime.submit(request);
    await compilationStarted;
    runtime.cancel();
    resolveCompilation?.(compiled());
    await submission;

    expect(runtime.getSnapshot()).toMatchObject({
      status: "cancelled",
      compiledPlan: null,
      editorMutationLocked: false,
    });
    expect(runtime.getSnapshot().transcript.at(-1)).toMatchObject({
      role: "system",
      kind: "status",
      status: "operation_cancelled",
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

  it("normalizes an aborted executor exception to cancellation", async () => {
    let executionStarted: (() => void) | undefined;
    const started = new Promise<void>((resolve) => {
      executionStarted = resolve;
    });
    const runtime = createCanvasAgentRuntime({
      client: clientFrom([{ stage: "ready", planningSessionId: "session-1", sequence: 1, plan }]),
      compilePlan: () => Promise.resolve(compiled()),
      executePlan: (_plan, signal) => {
        executionStarted?.();
        return new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        });
      },
    });
    await runtime.submit(request);

    const approval = runtime.approve();
    await started;
    runtime.cancel();

    expect(await approval).toEqual({ status: "cancelled" });
    expect(runtime.getSnapshot()).toMatchObject({
      status: "cancelled",
      editorMutationLocked: false,
    });
  });

  it("returns browser compiler feedback to the same planning session and compiles the revision", async () => {
    const requests: AgentTurnRequest[] = [];
    let compileCalls = 0;
    const runtime = createCanvasAgentRuntime({
      client: {
        async *streamTurn(turnRequest) {
          requests.push(turnRequest);
          yield {
            stage: "ready",
            planningSessionId: "session-1",
            sequence: 1,
            plan,
          };
        },
      },
      compilePlan: () => {
        compileCalls += 1;
        return Promise.resolve(
          compileCalls === 1 ? { status: "failed", feedback: staleDocumentFeedback } : compiled(),
        );
      },
      executePlan: () => Promise.resolve(executed),
      createContinuationRequest: ({ planningSessionId, userMessage, compilerFeedback }) => ({
        ...request,
        turnId: `turn-${requests.length + 1}`,
        sequence: requests.length + 1,
        idempotencyKey: `turn-${requests.length + 1}-attempt-1`,
        planningSessionId,
        userMessage,
        compilerFeedback: compilerFeedback ?? undefined,
      }),
    });

    await runtime.submit(request);

    expect(requests).toHaveLength(2);
    expect(requests[1]).toMatchObject({
      planningSessionId: "session-1",
      userMessage: request.userMessage,
      compilerFeedback: staleDocumentFeedback,
    });
    expect(runtime.getSnapshot()).toMatchObject({
      status: "awaiting_approval",
      compilerFeedback: null,
      compiledPlan,
    });
  });

  it("continues a compiler clarification with the answer and preserved feedback", async () => {
    const clarificationFeedback: PlanCompilerFeedback = {
      issues: [
        {
          code: "SELECTOR_NOT_ALLOWED",
          path: "$.operations[0].devices[0]",
          message: "Which pump should be updated?",
        },
      ],
      requiresClarification: true,
    };
    const continuationInputs: Array<{
      readonly planningSessionId: string;
      readonly userMessage: string;
      readonly compilerFeedback: PlanCompilerFeedback | null;
      readonly reason: string;
    }> = [];
    let compileCalls = 0;
    const runtime = createCanvasAgentRuntime({
      client: {
        async *streamTurn() {
          yield {
            stage: "ready",
            planningSessionId: "session-1",
            sequence: 1,
            plan,
          };
        },
      },
      compilePlan: () => {
        compileCalls += 1;
        return Promise.resolve(
          compileCalls === 1 ? { status: "failed", feedback: clarificationFeedback } : compiled(),
        );
      },
      executePlan: () => Promise.resolve(executed),
      createContinuationRequest: (input) => {
        continuationInputs.push(input);
        return {
          ...request,
          turnId: "turn-2",
          sequence: 2,
          idempotencyKey: "turn-2-attempt-1",
          planningSessionId: input.planningSessionId,
          userMessage: input.userMessage,
          compilerFeedback: input.compilerFeedback ?? undefined,
        };
      },
    });

    await runtime.submit(request);
    expect(runtime.getSnapshot()).toMatchObject({
      status: "awaiting_clarification",
      compilerFeedback: clarificationFeedback,
    });

    await runtime.respondToClarification("Use pump A");

    expect(continuationInputs).toEqual([
      {
        planningSessionId: "session-1",
        userMessage: "Use pump A",
        compilerFeedback: clarificationFeedback,
        reason: "clarification",
      },
    ]);
    expect(runtime.getSnapshot()).toMatchObject({
      status: "awaiting_approval",
      compilerFeedback: null,
    });
  });

  it("requests a revised plan after stale execution validation instead of failing terminally", async () => {
    let executionCalls = 0;
    const continuationReasons: string[] = [];
    const runtime = createCanvasAgentRuntime({
      client: clientFrom([{ stage: "ready", planningSessionId: "session-1", sequence: 1, plan }]),
      compilePlan: () => Promise.resolve(compiled()),
      executePlan: () => {
        executionCalls += 1;
        return Promise.resolve({ status: "failed", feedback: staleDocumentFeedback });
      },
      createContinuationRequest: (input) => {
        continuationReasons.push(input.reason);
        return {
          ...request,
          turnId: "turn-revision",
          sequence: 2,
          idempotencyKey: "turn-revision-attempt-1",
          planningSessionId: input.planningSessionId,
          userMessage: input.userMessage,
          compilerFeedback: input.compilerFeedback ?? undefined,
        };
      },
    });
    await runtime.submit(request);

    expect(await runtime.approve()).toEqual({ status: "revision_requested" });
    expect(executionCalls).toBe(1);
    expect(continuationReasons).toEqual(["execution_feedback"]);
    expect(runtime.getSnapshot()).toMatchObject({
      status: "awaiting_approval",
      compilerFeedback: null,
    });
  });

  it("preserves compiler feedback when a repair turn asks for clarification", async () => {
    let turnCalls = 0;
    const runtime = createCanvasAgentRuntime({
      client: {
        async *streamTurn() {
          turnCalls += 1;
          if (turnCalls === 1) {
            yield { stage: "ready", planningSessionId: "session-1", sequence: 1, plan };
            return;
          }
          yield {
            stage: "awaiting_clarification",
            planningSessionId: "session-1",
            sequence: 1,
            question: { id: "repair-question", prompt: "Which device should be changed?" },
          };
        },
      },
      compilePlan: () => Promise.resolve({ status: "failed", feedback: staleDocumentFeedback }),
      executePlan: () => Promise.resolve(executed),
      createContinuationRequest: (input) => ({
        ...request,
        turnId: "turn-repair",
        sequence: 2,
        idempotencyKey: "turn-repair-attempt-1",
        planningSessionId: input.planningSessionId,
        userMessage: input.userMessage,
        compilerFeedback: input.compilerFeedback ?? undefined,
      }),
    });

    await runtime.submit(request);

    expect(runtime.getSnapshot()).toMatchObject({
      status: "awaiting_clarification",
      compilerFeedback: staleDocumentFeedback,
      pendingQuestion: { id: "repair-question" },
    });
  });

  it("marks recovery as unconfirmed and does not revise after rollback failure", async () => {
    let continuationCalls = 0;
    const rollbackFeedback: PlanCompilerFeedback = {
      issues: [
        {
          code: "ROLLBACK_FAILED",
          path: "$",
          message: "Editor recovery could not be confirmed",
        },
      ],
      requiresClarification: false,
    };
    const runtime = createCanvasAgentRuntime({
      client: clientFrom([{ stage: "ready", planningSessionId: "session-1", sequence: 1, plan }]),
      compilePlan: () => Promise.resolve(compiled()),
      executePlan: () => Promise.resolve({ status: "failed", feedback: rollbackFeedback }),
      createContinuationRequest: () => {
        continuationCalls += 1;
        return request;
      },
    });
    await runtime.submit(request);

    expect(await runtime.approve()).toEqual({ status: "failed" });
    expect(continuationCalls).toBe(0);
    expect(runtime.getSnapshot()).toMatchObject({
      status: "failed",
      recoveryStatus: "unconfirmed",
      compilerFeedback: rollbackFeedback,
    });
  });

  it("finishes as cancelled when aborting the network stream of an execution revision", async () => {
    let turnCalls = 0;
    let signalRevisionStarted: (() => void) | undefined;
    const revisionStarted = new Promise<void>((resolve) => {
      signalRevisionStarted = resolve;
    });
    const runtime = createCanvasAgentRuntime({
      client: {
        async *streamTurn(_request, signal) {
          turnCalls += 1;
          if (turnCalls === 1) {
            yield { stage: "ready", planningSessionId: "session-1", sequence: 1, plan };
            return;
          }
          signalRevisionStarted?.();
          await new Promise<never>((_resolve, reject) => {
            signal.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError")),
            );
          });
        },
      },
      compilePlan: () => Promise.resolve(compiled()),
      executePlan: () => Promise.resolve({ status: "failed", feedback: staleDocumentFeedback }),
      createContinuationRequest: (input) => ({
        ...request,
        turnId: "turn-execution-revision",
        sequence: 2,
        idempotencyKey: "turn-execution-revision-attempt-1",
        planningSessionId: input.planningSessionId,
        userMessage: input.userMessage,
        compilerFeedback: input.compilerFeedback ?? undefined,
      }),
    });
    await runtime.submit(request);

    const approval = runtime.approve();
    await revisionStarted;
    runtime.cancel();

    expect(await approval).toEqual({ status: "cancelled" });
    expect(runtime.getSnapshot()).toMatchObject({
      status: "cancelled",
      editorMutationLocked: false,
    });
  });

  it("stops after two automatic browser feedback revisions", async () => {
    let compilationCalls = 0;
    let continuationCalls = 0;
    const runtime = createCanvasAgentRuntime({
      client: clientFrom([{ stage: "ready", planningSessionId: "session-1", sequence: 1, plan }]),
      compilePlan: () => {
        compilationCalls += 1;
        return Promise.resolve({ status: "failed", feedback: staleDocumentFeedback });
      },
      executePlan: () => Promise.resolve(executed),
      createContinuationRequest: (input) => {
        continuationCalls += 1;
        return {
          ...request,
          turnId: `turn-repair-${continuationCalls}`,
          sequence: continuationCalls + 1,
          idempotencyKey: `turn-repair-${continuationCalls}-attempt-1`,
          planningSessionId: input.planningSessionId,
          userMessage: input.userMessage,
          compilerFeedback: input.compilerFeedback ?? undefined,
        };
      },
    });

    await runtime.submit(request);

    expect(compilationCalls).toBe(3);
    expect(continuationCalls).toBe(2);
    expect(runtime.getSnapshot()).toMatchObject({
      status: "failed",
      compilerFeedback: staleDocumentFeedback,
      editorMutationLocked: false,
    });
  });
});
