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
import type { PlanningAttemptObservation } from "../observability/types.js";

export type { PlanningAttemptObservation } from "../observability/types.js";

export type PlanningGraphEvent =
  | { readonly stage: "analyzing" | "planning" | "validating" | "repairing" }
  | {
      readonly stage: "assistant_message";
      readonly kind: "analysis_summary" | "plan_candidate" | "validation_feedback";
      readonly text: string;
    }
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
        readonly diagnosticId?: string;
      };
    };

export type PlanningGraphTurnInput = {
  readonly threadId: string;
  readonly userMessage: string;
  readonly projection: CanvasPlanningProjection;
  readonly capabilities: PlanningCapabilities;
  readonly diagnosticId: string;
  readonly onAttempt?: (observation: PlanningAttemptObservation) => void;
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
  attemptPreviousPlan: Annotation<unknown>({
    reducer: (_current, update) => update,
    default: () => null,
  }),
  attemptInputFeedback: Annotation<PlanCompilerFeedback | null>({
    reducer: (_current, update) => update,
    default: () => null,
  }),
  attemptDurationMs: Annotation<number>({
    reducer: (_current, update) => update,
    default: () => 0,
  }),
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
  readonly diagnosticId: string;
  readonly onAttempt?: (observation: PlanningAttemptObservation) => void;
};

const REASONING_MARKERS = [
  /<\/?think>/iu,
  /chain[ -]of[ -]thought/iu,
  /hidden reasoning/iu,
  /step[ -]by[ -]step reasoning/iu,
  /思维链/u,
  /隐藏推理/u,
  /逐步推理/u,
  /(?:我的)?推理过程/u,
  /分析步骤\s*[:：]/u,
];

function fallbackAnalysisSummary(intent: NormalizedCanvasIntent, promptLocale: string): string {
  const operations = intent.requestedOperations.join("、") || "画布变更";
  const targetCount = intent.targetNodeIds.length;
  if (promptLocale.toLowerCase().startsWith("zh")) {
    const targetContext = targetCount > 0 ? `，并参考 ${targetCount} 个现有画布对象` : "";
    return `已完成请求分析：涉及 ${operations}${targetContext}。接下来会生成可确认的画布变更计划。`;
  }
  const targetContext =
    targetCount > 0 ? ` and references ${targetCount} existing canvas object(s)` : "";
  return `The request has been analyzed for ${operations}${targetContext}. Next, I will generate a canvas change plan for confirmation.`;
}

function publicAnalysisSummary(intent: NormalizedCanvasIntent, promptLocale: string): string {
  const summary = intent.summary.trim().replace(/\s+/gu, " ");
  return REASONING_MARKERS.some((marker) => marker.test(summary))
    ? fallbackAnalysisSummary(intent, promptLocale)
    : summary;
}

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

function publicJson(value: unknown): string {
  return JSON.stringify(value, null, 2) ?? "null";
}

export function createPlanningGraph(options: {
  readonly model: PlanningModelPort;
  readonly checkpointer?: BaseCheckpointSaver;
  readonly now?: () => number;
}) {
  const contexts = new Map<string, RunContext>();
  const checkpointer = options.checkpointer ?? new MemorySaver();
  const now = options.now ?? Date.now;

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
      const normalizedIntent = {
        ...result.intent,
        summary: publicAnalysisSummary(result.intent, context.capabilities.promptLocale),
      };
      const conversation = [{ role: "assistant", content: normalizedIntent.summary } as const];
      return result.status === "clarification"
        ? {
            conversation,
            normalizedIntent,
            pendingQuestion: result.question,
          }
        : { conversation, normalizedIntent, pendingQuestion: null };
    })
    .addNode("emit_analysis_summary", (state) => {
      if (!state.normalizedIntent) throw new Error("Normalized intent is missing");
      return {
        event: {
          stage: "assistant_message",
          kind: "analysis_summary",
          text: state.normalizedIntent.summary,
        } as const,
      };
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
      const previousPlan = state.repairAttempt > 0 ? state.latestPlan : null;
      const inputFeedback = state.compilerFeedback;
      const startedAt = now();
      const plan = await options.model.proposePlan(
        {
          planningSessionId: threadIdFrom(runtime),
          conversation: state.conversation,
          normalizedIntent: state.normalizedIntent,
          projection: context.projection,
          capabilities: context.capabilities,
          previousPlan,
          compilerFeedback: inputFeedback,
          repairAttempt: state.repairAttempt,
        },
        runtime.signal,
      );
      return {
        latestPlan: plan,
        attemptPreviousPlan: previousPlan,
        attemptInputFeedback: inputFeedback,
        attemptDurationMs: Math.max(0, now() - startedAt),
        validationStatus: "pending" as const,
      };
    })
    .addNode("emit_plan_candidate", (state) => ({
      event: {
        stage: "assistant_message",
        kind: "plan_candidate",
        text: publicJson({
          attempt: state.repairAttempt,
          purpose: state.repairAttempt === 0 ? "plan" : "repair",
          candidate: state.latestPlan,
        }),
      } as const,
    }))
    .addNode("emit_validating", () => ({ event: { stage: "validating" } as const }))
    .addNode("validate_plan", (state, runtime) => {
      const context = contextFor(runtime);
      const result = validationFeedback(state.latestPlan, threadIdFrom(runtime), context);
      try {
        context.onAttempt?.({
          attempt: state.repairAttempt,
          purpose: state.repairAttempt === 0 ? "plan" : "repair",
          outcome: result.plan ? "valid" : "invalid",
          durationMs: state.attemptDurationMs,
          candidatePlan: state.latestPlan,
          previousPlan: state.attemptPreviousPlan,
          inputFeedback: state.attemptInputFeedback,
          validationFeedback: result.feedback,
        });
      } catch {
        // Observability callbacks are deliberately isolated from graph execution.
      }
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
    .addNode("emit_validation_feedback", (state) => ({
      event: {
        stage: "assistant_message",
        kind: "validation_feedback",
        text: publicJson({
          attempt: state.repairAttempt - (state.validationStatus === "invalid" ? 1 : 0),
          outcome: state.validationStatus,
          feedback: state.compilerFeedback,
        }),
      } as const,
    }))
    .addNode("emit_repairing", () => ({ event: { stage: "repairing" } as const }))
    .addNode("emit_ready", (state) => {
      if (!state.validatedPlan) throw new Error("Validated plan is missing");
      return { event: { stage: "ready", plan: state.validatedPlan } as const };
    })
    .addNode("emit_failed", (_state, runtime) => ({
      event: {
        stage: "failed",
        error: {
          code: "PLAN_VALIDATION_FAILED",
          message: "The model could not produce a valid canvas change plan after two repairs",
          retryable: false,
          diagnosticId: contextFor(runtime).diagnosticId,
        },
      } as const,
    }))
    .addConditionalEdges(START, (state: State) =>
      state.compilerFeedback && state.latestPlan ? "emit_repairing" : "emit_analyzing",
    )
    .addEdge("emit_analyzing", "analyze_requirements")
    .addEdge("analyze_requirements", "emit_analysis_summary")
    .addConditionalEdges("emit_analysis_summary", (state: State) =>
      state.pendingQuestion ? "emit_awaiting_clarification" : "emit_planning",
    )
    .addEdge("emit_awaiting_clarification", "await_clarification")
    .addEdge("await_clarification", "emit_analyzing")
    .addEdge("emit_planning", "propose_plan")
    .addEdge("propose_plan", "emit_plan_candidate")
    .addEdge("emit_plan_candidate", "emit_validating")
    .addEdge("emit_validating", "validate_plan")
    .addEdge("validate_plan", "emit_validation_feedback")
    .addConditionalEdges("emit_validation_feedback", (state: State) => {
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
        diagnosticId: input.diagnosticId,
        onAttempt: input.onAttempt,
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
