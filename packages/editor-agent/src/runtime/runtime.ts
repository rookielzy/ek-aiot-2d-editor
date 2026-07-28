import type { AgentServerEvent } from "../client/types";
import { parseCanvasChangePlan } from "../contracts/plan";
import type { PlanCompilerFeedback } from "../compiler/types";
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
  error: null,
  editorMutationLocked: false,
};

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

  const handleStage = async (event: AgentServerEvent): Promise<boolean> => {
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
      return true;
    }
    if (event.stage === "failed") {
      publish({ planningSessionId: event.planningSessionId });
      fail({ ...event.error, source: "protocol" });
      return true;
    }
    if (event.stage !== "ready") {
      const status: CanvasAgentStatus = event.stage === "repairing" ? "validating" : event.stage;
      publish({ planningSessionId: event.planningSessionId, status });
      return false;
    }

    const parsed = parseCanvasChangePlan(event.plan);
    if (parsed.status === "invalid") {
      fail({
        source: "protocol",
        code: "PLAN_INVALID",
        message: parsed.issues.map((issue) => issue.message).join("; "),
        retryable: false,
      });
      return true;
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
          error: compilerError,
          transcript: appendTranscript({ role: "agent", kind: "clarification", text: prompt }),
        });
      } else {
        fail(compilerError);
      }
      return true;
    }
    publish({
      status: "awaiting_approval",
      compiledPlan: compilation.compiledPlan,
      impactSummary: compilation.compiledPlan.impactSummary,
      error: null,
    });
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
      planningController = new AbortController();
      publish({
        status: "analyzing",
        planningSessionId: request.planningSessionId,
        transcript: appendTranscript({ role: "user", kind: "message", text: request.userMessage }),
        pendingQuestion: null,
        proposedPlan: null,
        compiledPlan: null,
        impactSummary: null,
        error: null,
      });
      let lastSequence = -1;
      let sessionId: string | null = request.planningSessionId;
      try {
        for await (const event of options.client.streamTurn(request, planningController.signal)) {
          if (event.sequence <= lastSequence)
            throw new Error("Agent event sequence must increase strictly");
          if (sessionId !== null && event.planningSessionId !== sessionId) {
            throw new Error("Agent event planning session changed during a turn");
          }
          lastSequence = event.sequence;
          sessionId = event.planningSessionId;
          if (await handleStage(event)) break;
        }
        if (planningController.signal.aborted && snapshot.status === "cancel_pending") {
          publish({ status: "cancelled", editorMutationLocked: false });
        } else if (["analyzing", "planning", "validating"].includes(snapshot.status)) {
          fail({
            source: "protocol",
            code: "STREAM_ENDED_EARLY",
            message: "Agent stream ended before a terminal event",
            retryable: true,
          });
        }
      } catch (error) {
        if (planningController.signal.aborted) {
          publish({ status: "cancelled", editorMutationLocked: false });
        } else {
          fail(errorFromUnknown(error));
        }
      } finally {
        planningController = null;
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
      publish({ status: "executing", editorMutationLocked: true, error: null });
      try {
        const execution = await options.executePlan(approvedPlan, executionController.signal);
        if (execution.status === "executed") {
          publish({ status: "succeeded", editorMutationLocked: false });
          return { status: "executed" };
        }
        if (execution.status === "cancelled") {
          publish({ status: "cancelled", editorMutationLocked: false });
          return { status: "cancelled" };
        }
        fail({
          source: "execution",
          code: execution.feedback.issues[0]?.code ?? "COMMAND_FAILED",
          message: execution.feedback.issues.map((issue) => issue.message).join("; "),
          retryable: false,
        });
        return { status: "failed" };
      } catch (error) {
        fail({ ...errorFromUnknown(error), source: "execution", retryable: false });
        return { status: "failed" };
      } finally {
        executionController = null;
      }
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
      for (const listener of listeners) listener(snapshot);
    },
  };
}
