import type {
  AgentServerError,
  AgentTurnRequest,
  CanvasAgentClient,
  ClarificationQuestion,
} from "../client/types";
import type { CanvasChangePlanV1 } from "../contracts/types";
import type {
  CompileCanvasChangePlanResult,
  CompiledPlan,
  ExecuteCompiledPlanResult,
  PlanCompilerFeedback,
  PlanImpactSummary,
} from "../compiler/types";

export type CanvasAgentStatus =
  | "idle"
  | "analyzing"
  | "awaiting_clarification"
  | "planning"
  | "validating"
  | "awaiting_approval"
  | "executing"
  | "cancel_pending"
  | "succeeded"
  | "failed"
  | "cancelled";

export type AgentTranscriptStatus =
  | "plan_revising"
  | "execution_succeeded"
  | "operation_cancelled"
  | "request_failed";

export type AgentTranscriptItem =
  | {
      readonly id: string;
      readonly role: "user" | "agent";
      readonly kind:
        | "message"
        | "analysis"
        | "clarification"
        | "plan"
        | "plan_candidate"
        | "validation_feedback";
      readonly text: string;
    }
  | {
      readonly id: string;
      readonly role: "system";
      readonly kind: "status";
      readonly status: AgentTranscriptStatus;
      readonly detail?: string;
    };

export type CanvasAgentError = AgentServerError & {
  readonly source: "transport" | "protocol" | "compiler" | "execution";
};

export type CanvasAgentSnapshot = {
  readonly planningSessionId: string | null;
  readonly status: CanvasAgentStatus;
  readonly transcript: readonly AgentTranscriptItem[];
  readonly pendingQuestion: ClarificationQuestion | null;
  readonly proposedPlan: CanvasChangePlanV1 | null;
  readonly compiledPlan: CompiledPlan | null;
  readonly impactSummary: PlanImpactSummary | null;
  readonly compilerFeedback: PlanCompilerFeedback | null;
  readonly error: CanvasAgentError | null;
  readonly editorMutationLocked: boolean;
  readonly recoveryStatus: "confirmed" | "unconfirmed";
};

export type CanvasAgentContinuationReason =
  | "clarification"
  | "compiler_feedback"
  | "execution_feedback";

export type CanvasAgentContinuationInput = {
  readonly planningSessionId: string;
  readonly userMessage: string;
  readonly compilerFeedback: PlanCompilerFeedback | null;
  readonly reason: CanvasAgentContinuationReason;
};

export type CanvasAgentRuntimeOptions = {
  readonly client: CanvasAgentClient;
  readonly compilePlan: (plan: unknown) => Promise<CompileCanvasChangePlanResult>;
  readonly executePlan: (
    plan: CompiledPlan,
    signal: AbortSignal,
  ) => Promise<ExecuteCompiledPlanResult>;
  readonly createContinuationRequest?: (input: CanvasAgentContinuationInput) => AgentTurnRequest;
};

export type CanvasAgentApprovalResult =
  | { readonly status: "executed" }
  | { readonly status: "cancelled" }
  | { readonly status: "failed" }
  | { readonly status: "revision_requested" }
  | { readonly status: "enhanced_confirmation_required" }
  | { readonly status: "not_awaiting_approval" };

export interface CanvasAgentRuntime {
  getSnapshot(): CanvasAgentSnapshot;
  subscribe(listener: (snapshot: CanvasAgentSnapshot) => void): () => void;
  submit(request: AgentTurnRequest): Promise<void>;
  respondToClarification(answer: string): Promise<void>;
  approve(options?: {
    readonly enhancedConfirmation?: boolean;
  }): Promise<CanvasAgentApprovalResult>;
  cancel(): void;
  reset(options?: { readonly preserveTranscript?: boolean }): void;
}
