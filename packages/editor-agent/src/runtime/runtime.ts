import type { AgentServerEvent } from "../client/types";
import { parseCanvasChangePlan } from "../contracts/plan";
import type { ExecuteCompiledPlanResult, PlanCompilerFeedback } from "../compiler/types";
import type {
  AgentTranscriptItem,
  CanvasAgentApprovalResult,
  CanvasAgentError,
  CanvasAgentRuntime,
  CanvasAgentRuntimeOptions,
  CanvasAgentSnapshot,
  CanvasAgentStatus,
} from "./types";

const INITIAL_SNAPSHOT: CanvasAgentSnapshot = {
  planningSessionId: null,
  status: "idle",
  transcript: [],
  pendingQuestion: null,
  proposedPlan: null,
  compiledPlan: null,
  impactSummary: null,
  compilerFeedback: null,
  error: null,
  editorMutationLocked: false,
  recoveryStatus: "confirmed",
};

const MAX_AUTOMATIC_REVISIONS = 2;

type StageResolution =
  | { readonly kind: "continue" }
  | { readonly kind: "terminal" }
  | { readonly kind: "revision"; readonly feedback: PlanCompilerFeedback };

function frozenSnapshot(snapshot: CanvasAgentSnapshot): CanvasAgentSnapshot {
  return Object.freeze({ ...snapshot, transcript: Object.freeze([...snapshot.transcript]) });
}

function errorFromCompiler(feedback: PlanCompilerFeedback): CanvasAgentError {
  return {
    source: "compiler",
    code: feedback.issues[0]?.code ?? "PLAN_INVALID",
    message: feedback.issues.map((issue) => issue.message).join("; ") || "Plan compilation failed",
    retryable: false,
  };
}

function errorFromUnknown(error: unknown): CanvasAgentError {
  return {
    source: "transport",
    code: "AGENT_STREAM_FAILED",
    message: error instanceof Error ? error.message : "Agent stream failed",
    retryable: true,
  };
}

export function createCanvasAgentRuntime(options: CanvasAgentRuntimeOptions): CanvasAgentRuntime {
  let snapshot = frozenSnapshot(INITIAL_SNAPSHOT);
  let planningController: AbortController | null = null;
  let executionController: AbortController | null = null;
  let originalUserMessage = "";
  let automaticRevisionCount = 0;
  const listeners = new Set<(value: CanvasAgentSnapshot) => void>();

  const publish = (changes: Partial<CanvasAgentSnapshot>): void => {
    snapshot = frozenSnapshot({ ...snapshot, ...changes });
    for (const listener of listeners) listener(snapshot);
  };

  const appendTranscript = (item: AgentTranscriptItem): readonly AgentTranscriptItem[] => [
    ...snapshot.transcript,
    item,
  ];

  const fail = (error: CanvasAgentError): void => {
    publish({ status: "failed", error, editorMutationLocked: false });
  };

  const handleStage = async (event: AgentServerEvent): Promise<StageResolution> => {
    if (event.stage === "awaiting_clarification") {
      publish({
        planningSessionId: event.planningSessionId,
        status: "awaiting_clarification",
        pendingQuestion: event.question,
        transcript: appendTranscript({
          role: "agent",
          kind: "clarification",
          text: event.question.prompt,
        }),
      });
      return { kind: "terminal" };
    }
    if (event.stage === "failed") {
      publish({ planningSessionId: event.planningSessionId });
      fail({ ...event.error, source: "protocol" });
      return { kind: "terminal" };
    }
    if (event.stage !== "ready") {
      const status: CanvasAgentStatus = event.stage === "repairing" ? "validating" : event.stage;
      publish({ planningSessionId: event.planningSessionId, status });
      return { kind: "continue" };
    }

    const parsed = parseCanvasChangePlan(event.plan);
    if (parsed.status === "invalid") {
      fail({
        source: "protocol",
        code: "PLAN_INVALID",
        message: parsed.issues.map((issue) => issue.message).join("; "),
        retryable: false,
      });
      return { kind: "terminal" };
    }
    publish({
      planningSessionId: event.planningSessionId,
      status: "validating",
      proposedPlan: parsed.plan,
    });
    const compilation = await options.compilePlan(parsed.plan);
    if (compilation.status === "failed") {
      const compilerError = errorFromCompiler(compilation.feedback);
      if (compilation.feedback.requiresClarification) {
        const prompt = compilerError.message;
        publish({
          status: "awaiting_clarification",
          pendingQuestion: { id: "compiler-clarification", prompt },
          compilerFeedback: compilation.feedback,
          error: compilerError,
          transcript: appendTranscript({ role: "agent", kind: "clarification", text: prompt }),
        });
        return { kind: "terminal" };
      }
      if (options.createContinuationRequest && automaticRevisionCount < MAX_AUTOMATIC_REVISIONS) {
        publish({ compilerFeedback: compilation.feedback, error: compilerError });
        return { kind: "revision", feedback: compilation.feedback };
      }
      publish({ compilerFeedback: compilation.feedback });
      fail(compilerError);
      return { kind: "terminal" };
    }
    publish({
      status: "awaiting_approval",
      compiledPlan: compilation.compiledPlan,
      impactSummary: compilation.compiledPlan.impactSummary,
      compilerFeedback: null,
      error: null,
    });
    return { kind: "terminal" };
  };

  const createContinuation = (
    feedback: PlanCompilerFeedback | null,
    reason: "clarification" | "compiler_feedback" | "execution_feedback",
    userMessage: string,
  ) => {
    const planningSessionId = snapshot.planningSessionId;
    if (!options.createContinuationRequest || !planningSessionId) {
      throw new Error("Canvas Agent continuation is not configured");
    }
    return options.createContinuationRequest({
      planningSessionId,
      userMessage,
      compilerFeedback: feedback,
      reason,
    });
  };

  const runPlanning = async (
    initialRequest: Parameters<CanvasAgentRuntime["submit"]>[0],
    controller: AbortController,
    appendUserMessage: boolean,
  ): Promise<void> => {
    let request = initialRequest;
    let shouldAppendUserMessage = appendUserMessage;

    while (!controller.signal.aborted) {
      publish({
        status: "analyzing",
        planningSessionId: request.planningSessionId,
        transcript: shouldAppendUserMessage
          ? appendTranscript({ role: "user", kind: "message", text: request.userMessage })
          : snapshot.transcript,
        pendingQuestion: null,
        proposedPlan: null,
        compiledPlan: null,
        impactSummary: null,
        compilerFeedback: request.compilerFeedback ?? null,
        error: null,
        recoveryStatus: "confirmed",
      });
      shouldAppendUserMessage = false;
      let lastSequence = -1;
      let sessionId: string | null = request.planningSessionId;
      let revisionFeedback: PlanCompilerFeedback | null = null;

      for await (const event of options.client.streamTurn(request, controller.signal)) {
        if (event.sequence <= lastSequence)
          throw new Error("Agent event sequence must increase strictly");
        if (sessionId !== null && event.planningSessionId !== sessionId) {
          throw new Error("Agent event planning session changed during a turn");
        }
        lastSequence = event.sequence;
        sessionId = event.planningSessionId;
        const resolution = await handleStage(event);
        if (resolution.kind === "revision") revisionFeedback = resolution.feedback;
        if (resolution.kind !== "continue") break;
      }

      if (controller.signal.aborted && snapshot.status === "cancel_pending") {
        publish({ status: "cancelled", editorMutationLocked: false });
        return;
      }
      if (revisionFeedback) {
        automaticRevisionCount += 1;
        request = createContinuation(revisionFeedback, "compiler_feedback", originalUserMessage);
        continue;
      }
      if (["analyzing", "planning", "validating"].includes(snapshot.status)) {
        fail({
          source: "protocol",
          code: "STREAM_ENDED_EARLY",
          message: "Agent stream ended before a terminal event",
          retryable: true,
        });
      }
      return;
    }
    if (controller.signal.aborted) {
      publish({ status: "cancelled", editorMutationLocked: false });
    }
  };

  const continueAfterExecutionFeedback = async (
    feedback: PlanCompilerFeedback,
  ): Promise<boolean> => {
    if (
      !options.createContinuationRequest ||
      !snapshot.planningSessionId ||
      automaticRevisionCount >= MAX_AUTOMATIC_REVISIONS
    ) {
      return false;
    }
    automaticRevisionCount += 1;
    const request = createContinuation(feedback, "execution_feedback", originalUserMessage);
    planningController = new AbortController();
    const controller = planningController;
    try {
      await runPlanning(request, controller, false);
    } catch (error) {
      if (controller.signal.aborted) {
        publish({ status: "cancelled", editorMutationLocked: false });
      } else {
        throw error;
      }
    } finally {
      if (planningController === controller) planningController = null;
    }
    return true;
  };

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      listener(snapshot);
      return () => listeners.delete(listener);
    },
    async submit(request) {
      if (planningController || executionController)
        throw new Error("Canvas Agent runtime is already active");
      if (["awaiting_approval", "executing", "cancel_pending"].includes(snapshot.status)) {
        throw new Error(`Cannot submit while runtime is ${snapshot.status}`);
      }
      originalUserMessage = request.userMessage;
      automaticRevisionCount = 0;
      planningController = new AbortController();
      const controller = planningController;
      try {
        await runPlanning(request, controller, true);
      } catch (error) {
        if (controller.signal.aborted) {
          publish({ status: "cancelled", editorMutationLocked: false });
        } else {
          fail(errorFromUnknown(error));
        }
      } finally {
        if (planningController === controller) planningController = null;
      }
    },
    async respondToClarification(answer) {
      if (planningController || executionController)
        throw new Error("Canvas Agent runtime is already active");
      if (snapshot.status !== "awaiting_clarification") {
        throw new Error(`Cannot answer clarification while runtime is ${snapshot.status}`);
      }
      const normalizedAnswer = answer.trim();
      if (!normalizedAnswer) throw new Error("Clarification answer cannot be empty");
      const request = createContinuation(
        snapshot.compilerFeedback,
        "clarification",
        normalizedAnswer,
      );
      planningController = new AbortController();
      const controller = planningController;
      try {
        await runPlanning(request, controller, true);
      } catch (error) {
        if (controller.signal.aborted) {
          publish({ status: "cancelled", editorMutationLocked: false });
        } else {
          fail(errorFromUnknown(error));
        }
      } finally {
        if (planningController === controller) planningController = null;
      }
    },
    async approve(approvalOptions = {}): Promise<CanvasAgentApprovalResult> {
      const approvedPlan = snapshot.compiledPlan;
      if (snapshot.status !== "awaiting_approval" || !approvedPlan) {
        return { status: "not_awaiting_approval" };
      }
      if (
        approvedPlan.impactSummary.requiresEnhancedConfirmation &&
        !approvalOptions.enhancedConfirmation
      ) {
        return { status: "enhanced_confirmation_required" };
      }
      executionController = new AbortController();
      const controller = executionController;
      publish({ status: "executing", editorMutationLocked: true, error: null });
      let execution: ExecuteCompiledPlanResult;
      try {
        execution = await options.executePlan(approvedPlan, controller.signal);
      } catch (error) {
        if (controller.signal.aborted) {
          publish({ status: "cancelled", editorMutationLocked: false });
          return { status: "cancelled" };
        }
        fail({ ...errorFromUnknown(error), source: "execution", retryable: false });
        return { status: "failed" };
      } finally {
        if (executionController === controller) executionController = null;
      }
      if (execution.status === "executed") {
        publish({ status: "succeeded", editorMutationLocked: false });
        return { status: "executed" };
      }
      if (execution.status === "cancelled") {
        publish({ status: "cancelled", editorMutationLocked: false });
        return { status: "cancelled" };
      }
      const executionError: CanvasAgentError = {
        source: "execution",
        code: execution.feedback.issues[0]?.code ?? "COMMAND_FAILED",
        message: execution.feedback.issues.map((issue) => issue.message).join("; "),
        retryable: false,
      };
      if (execution.feedback.issues.some((issue) => issue.code === "ROLLBACK_FAILED")) {
        publish({
          compilerFeedback: execution.feedback,
          recoveryStatus: "unconfirmed",
        });
        fail(executionError);
        return { status: "failed" };
      }
      publish({
        status: "validating",
        compilerFeedback: execution.feedback,
        error: executionError,
        editorMutationLocked: false,
      });
      try {
        if (await continueAfterExecutionFeedback(execution.feedback)) {
          const revisedStatus = ((): CanvasAgentStatus => snapshot.status)();
          if (revisedStatus === "cancelled") return { status: "cancelled" };
          if (revisedStatus === "failed") return { status: "failed" };
          return { status: "revision_requested" };
        }
      } catch (error) {
        fail(errorFromUnknown(error));
        return { status: "failed" };
      }
      fail(executionError);
      return { status: "failed" };
    },
    cancel() {
      if (planningController) {
        publish({ status: "cancel_pending" });
        planningController.abort();
      } else if (executionController) {
        publish({ status: "cancel_pending", editorMutationLocked: true });
        executionController.abort();
      }
    },
    reset() {
      if (planningController || executionController)
        throw new Error("Cannot reset an active Canvas Agent runtime");
      snapshot = frozenSnapshot(INITIAL_SNAPSHOT);
      originalUserMessage = "";
      automaticRevisionCount = 0;
      for (const listener of listeners) listener(snapshot);
    },
  };
}
