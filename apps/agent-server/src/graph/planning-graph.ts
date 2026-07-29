import {
  CANVAS_PLAN_OPERATION_KINDS,
  parseCanvasChangePlan,
  type CanvasChangePlanV1,
  type CanvasPlanOperation,
  type CanvasPlanningProjection,
  type PlanCompilerFeedback,
  type PlanValidationIssue,
  type PlanningCapabilities,
} from "@ek-aiot/2d-editor-agent";
import {
  Annotation,
  Command,
  END,
  MemorySaver,
  START,
  StateGraph,
  type BaseCheckpointSaver,
} from "@langchain/langgraph";

import type {
  NormalizedCanvasIntent,
  PlanningModelPort,
  SerializableMessage,
} from "../providers/types.js";

export type PlanningGraphEvent =
  | { readonly stage: "analyzing" | "planning" | "validating" | "repairing" }
  | {
      readonly stage: "awaiting_clarification";
      readonly question: { readonly id: string; readonly prompt: string };
    }
  | { readonly stage: "ready"; readonly plan: CanvasChangePlanV1 }
  | {
      readonly stage: "failed";
      readonly error: {
        readonly code: string;
        readonly message: string;
        readonly retryable: boolean;
      };
    };

export type PlanningGraphTurnInput = {
  readonly threadId: string;
  readonly userMessage: string;
  readonly projection: CanvasPlanningProjection;
  readonly capabilities: PlanningCapabilities;
  readonly compilerFeedback?: PlanCompilerFeedback | null;
  readonly resumeClarification?: boolean;
  readonly signal: AbortSignal;
};

type ClarificationQuestion = { readonly id: string; readonly prompt: string };

const PlanningState = Annotation.Root({
  conversation: Annotation<readonly SerializableMessage[]>({
    reducer: (current, update) => [...current, ...update],
    default: () => [],
  }),
  userMessage: Annotation<string>({ reducer: (_current, update) => update, default: () => "" }),
  normalizedIntent: Annotation<NormalizedCanvasIntent | null>({
    reducer: (_current, update) => update,
    default: () => null,
  }),
  pendingQuestion: Annotation<ClarificationQuestion | null>({
    reducer: (_current, update) => update,
    default: () => null,
  }),
  latestPlan: Annotation<unknown>({ reducer: (_current, update) => update, default: () => null }),
  validatedPlan: Annotation<CanvasChangePlanV1 | null>({
    reducer: (_current, update) => update,
    default: () => null,
  }),
  compilerFeedback: Annotation<PlanCompilerFeedback | null>({
    reducer: (_current, update) => update,
    default: () => null,
  }),
  repairAttempt: Annotation<number>({ reducer: (_current, update) => update, default: () => 0 }),
  validationStatus: Annotation<"pending" | "valid" | "invalid">({
    reducer: (_current, update) => update,
    default: () => "pending",
  }),
  event: Annotation<PlanningGraphEvent | null>({
    reducer: (_current, update) => update,
    default: () => null,
  }),
});

type State = typeof PlanningState.State;

type RunContext = {
  readonly projection: CanvasPlanningProjection;
  readonly capabilities: PlanningCapabilities;
};

function validationFeedback(
  value: unknown,
  sessionId: string,
  context: RunContext,
): { readonly plan: CanvasChangePlanV1 | null; readonly feedback: PlanCompilerFeedback | null } {
  const parsed = parseCanvasChangePlan(value);
  if (parsed.status === "invalid") {
    return {
      plan: null,
      feedback: {
        issues: parsed.issues.map((issue: PlanValidationIssue) => ({
          code: issue.code === "PLAN_SCHEMA_INCOMPATIBLE" ? issue.code : "PLAN_INVALID",
          path: issue.path,
          message: issue.message,
        })),
        requiresClarification: false,
      },
    };
  }

  const issues: PlanCompilerFeedback["issues"][number][] = [];
  if (parsed.plan.planningSessionId !== sessionId) {
    issues.push({
      code: "PLAN_INVALID",
      path: "$.planningSessionId",
      message: "Plan planningSessionId does not match the active session",
    });
  }
  if (parsed.plan.baseDocumentRevision !== context.projection.documentRevision) {
    issues.push({
      code: "STALE_DOCUMENT",
      path: "$.baseDocumentRevision",
      message: "Plan document revision does not match the current projection",
    });
  }
  if (parsed.plan.baseMaterialCatalogRevision !== context.projection.materialCatalogRevision) {
    issues.push({
      code: "STALE_MATERIAL_CATALOG",
      path: "$.baseMaterialCatalogRevision",
      message: "Plan material catalog revision does not match the current projection",
    });
  }
  const supported = new Set(context.capabilities.supportedOperations);
  parsed.plan.operations.forEach((operation: CanvasPlanOperation, index: number) => {
    if (!supported.has(operation.kind)) {
      issues.push({
        code: "OPERATION_NOT_ALLOWED",
        path: `$.operations[${index}].kind`,
        message: `Operation ${operation.kind} was not negotiated for this turn`,
        operationId: operation.operationId,
      });
    }
  });
  return issues.length === 0
    ? { plan: parsed.plan, feedback: null }
    : { plan: null, feedback: { issues, requiresClarification: false } };
}

function threadIdFrom(runtime: { readonly configurable?: Record<string, unknown> }): string {
  const threadId = runtime.configurable?.thread_id;
  if (typeof threadId !== "string" || threadId.length === 0) {
    throw new Error("LangGraph thread_id is required");
  }
  return threadId;
}

export function createPlanningGraph(options: {
  readonly model: PlanningModelPort;
  readonly checkpointer?: BaseCheckpointSaver;
}) {
  const contexts = new Map<string, RunContext>();
  const checkpointer = options.checkpointer ?? new MemorySaver();

  const contextFor = (runtime: { readonly configurable?: Record<string, unknown> }): RunContext => {
    const context = contexts.get(threadIdFrom(runtime));
    if (!context) throw new Error("Planning turn context is unavailable");
    return context;
  };

  const graph = new StateGraph(PlanningState)
    .addNode("emit_analyzing", () => ({ event: { stage: "analyzing" } as const }))
    .addNode("analyze_requirements", async (state, runtime) => {
      const context = contextFor(runtime);
      const result = await options.model.analyzeRequirements(
        {
          userMessage: state.userMessage,
          conversation: state.conversation,
          projection: context.projection,
          capabilities: context.capabilities,
        },
        runtime.signal,
      );
      return result.status === "clarification"
        ? { normalizedIntent: result.intent, pendingQuestion: result.question }
        : { normalizedIntent: result.intent, pendingQuestion: null };
    })
    .addNode("emit_awaiting_clarification", (state) => {
      if (!state.pendingQuestion) throw new Error("Clarification question is missing");
      return {
        event: { stage: "awaiting_clarification", question: state.pendingQuestion } as const,
      };
    })
    .addNode("await_clarification", (state, runtime) => {
      if (!state.pendingQuestion) throw new Error("Clarification question is missing");
      const answer = runtime.interrupt(state.pendingQuestion);
      if (typeof answer !== "string" || answer.trim().length === 0) {
        throw new Error("Clarification answer must be a non-empty string");
      }
      return {
        conversation: [{ role: "user", content: answer } as const],
        userMessage: answer,
        pendingQuestion: null,
      };
    })
    .addNode("emit_planning", () => ({ event: { stage: "planning" } as const }))
    .addNode("propose_plan", async (state, runtime) => {
      const context = contextFor(runtime);
      if (!state.normalizedIntent) throw new Error("Normalized intent is missing");
      const plan = await options.model.proposePlan(
        {
          planningSessionId: threadIdFrom(runtime),
          conversation: state.conversation,
          normalizedIntent: state.normalizedIntent,
          projection: context.projection,
          capabilities: context.capabilities,
          previousPlan: state.repairAttempt > 0 ? state.latestPlan : null,
          compilerFeedback: state.compilerFeedback,
          repairAttempt: state.repairAttempt,
        },
        runtime.signal,
      );
      return { latestPlan: plan, validationStatus: "pending" as const };
    })
    .addNode("emit_validating", () => ({ event: { stage: "validating" } as const }))
    .addNode("validate_plan", (state, runtime) => {
      const result = validationFeedback(
        state.latestPlan,
        threadIdFrom(runtime),
        contextFor(runtime),
      );
      return result.plan
        ? {
            validatedPlan: result.plan,
            compilerFeedback: null,
            validationStatus: "valid" as const,
          }
        : {
            validatedPlan: null,
            compilerFeedback: result.feedback,
            repairAttempt: state.repairAttempt + 1,
            validationStatus: "invalid" as const,
          };
    })
    .addNode("emit_repairing", () => ({ event: { stage: "repairing" } as const }))
    .addNode("emit_ready", (state) => {
      if (!state.validatedPlan) throw new Error("Validated plan is missing");
      return { event: { stage: "ready", plan: state.validatedPlan } as const };
    })
    .addNode("emit_failed", () => ({
      event: {
        stage: "failed",
        error: {
          code: "PLAN_VALIDATION_FAILED",
          message: "The model could not produce a valid canvas change plan after two repairs",
          retryable: false,
        },
      } as const,
    }))
    .addConditionalEdges(START, (state: State) =>
      state.compilerFeedback && state.latestPlan ? "emit_repairing" : "emit_analyzing",
    )
    .addEdge("emit_analyzing", "analyze_requirements")
    .addConditionalEdges("analyze_requirements", (state: State) =>
      state.pendingQuestion ? "emit_awaiting_clarification" : "emit_planning",
    )
    .addEdge("emit_awaiting_clarification", "await_clarification")
    .addEdge("await_clarification", "emit_analyzing")
    .addEdge("emit_planning", "propose_plan")
    .addEdge("propose_plan", "emit_validating")
    .addEdge("emit_validating", "validate_plan")
    .addConditionalEdges("validate_plan", (state: State) => {
      if (state.validationStatus === "valid") return "emit_ready";
      return state.repairAttempt <= 2 ? "emit_repairing" : "emit_failed";
    })
    .addEdge("emit_repairing", "propose_plan")
    .addEdge("emit_ready", END)
    .addEdge("emit_failed", END)
    .compile({ checkpointer });

  return {
    async *streamTurn(input: PlanningGraphTurnInput): AsyncIterable<PlanningGraphEvent> {
      if (contexts.has(input.threadId))
        throw new Error("A planning run is already active for this session");
      contexts.set(input.threadId, {
        projection: input.projection,
        capabilities: input.capabilities,
      });
      try {
        const graphInput = input.resumeClarification
          ? new Command<unknown, typeof PlanningState.Update, never>({
              resume: input.userMessage,
            })
          : input.compilerFeedback
            ? {
                conversation: [{ role: "user", content: input.userMessage } as const],
                userMessage: input.userMessage,
                compilerFeedback: input.compilerFeedback,
                repairAttempt: 1,
                validationStatus: "pending" as const,
                validatedPlan: null,
              }
            : {
                conversation: [{ role: "user", content: input.userMessage } as const],
                userMessage: input.userMessage,
                normalizedIntent: null,
                pendingQuestion: null,
                compilerFeedback: null,
                repairAttempt: 0,
                validationStatus: "pending" as const,
                validatedPlan: null,
              };
        const stream = await graph.stream(graphInput, {
          configurable: { thread_id: input.threadId },
          signal: input.signal,
          streamMode: "updates",
        });
        for await (const chunk of stream) {
          for (const update of Object.values(chunk)) {
            if (
              typeof update === "object" &&
              update !== null &&
              "event" in update &&
              update.event
            ) {
              yield update.event as PlanningGraphEvent;
            }
          }
        }
      } finally {
        contexts.delete(input.threadId);
      }
    },
    deleteThread(threadId: string): Promise<void> {
      return checkpointer.deleteThread(threadId);
    },
  };
}

export const SERVER_PLANNING_CAPABILITIES = {
  supportedPlanSchemaVersions: [1],
  supportedOperations: CANVAS_PLAN_OPERATION_KINDS,
} as const;
