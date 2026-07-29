import type { CanvasPlanningProjection } from "../context/types";
import type { PlanningCapabilities } from "../contracts/types";
import type { PlanCompilerFeedback } from "../compiler/types";

export type AgentTurnRequest = {
  readonly turnId: string;
  readonly sequence: number;
  readonly idempotencyKey: string;
  readonly planningSessionId: string | null;
  readonly userMessage: string;
  readonly projection: CanvasPlanningProjection;
  readonly capabilities: PlanningCapabilities;
  readonly compilerFeedback?: PlanCompilerFeedback;
};

export type ClarificationQuestion = {
  readonly id: string;
  readonly prompt: string;
};

export type AgentServerError = {
  readonly code: string;
  readonly message: string;
  readonly retryable: boolean;
  readonly diagnosticId?: string;
};

export type AgentAssistantMessageKind =
  | "analysis_summary"
  | "plan_candidate"
  | "validation_feedback";

type AgentServerEventBase = {
  readonly planningSessionId: string;
  readonly sequence: number;
};

export type AgentServerEvent =
  | (AgentServerEventBase & {
      readonly stage: "analyzing" | "planning" | "validating" | "repairing";
    })
  | (AgentServerEventBase & {
      readonly stage: "assistant_message";
      readonly kind: AgentAssistantMessageKind;
      readonly text: string;
    })
  | (AgentServerEventBase & {
      readonly stage: "awaiting_clarification";
      readonly question: ClarificationQuestion;
    })
  | (AgentServerEventBase & { readonly stage: "ready"; readonly plan: unknown })
  | (AgentServerEventBase & { readonly stage: "failed"; readonly error: AgentServerError });

export interface CanvasAgentClient {
  streamTurn(request: AgentTurnRequest, signal: AbortSignal): AsyncIterable<AgentServerEvent>;
}

export type HttpCanvasAgentClientOptions = {
  readonly endpoint: string;
  readonly fetch?: typeof globalThis.fetch;
  readonly headers?: Readonly<Record<string, string>>;
};
