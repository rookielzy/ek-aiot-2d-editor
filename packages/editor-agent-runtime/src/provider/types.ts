import type {
  AgentCanvasContext,
  AgentRuntimeError,
  AgentRuntimeProtocolVersion,
  AgentTimelineEvent,
  AgentUnresolvedItem,
  CanvasIntent,
  CanvasIntentIrVersion,
} from "@ek-aiot/2d-editor-core";

/**
 * The handler supplies only already-redacted, budgeted values to a provider.
 * This type deliberately excludes request headers, raw prompts, and provider-specific state.
 */
export interface AgentProviderInput {
  redactedPrompt: string;
  safeContext: AgentCanvasContext;
  locale?: string;
  /** Propagates a trusted host-side request cancellation without exposing request details. */
  signal?: AbortSignal;
  agentRuntimeProtocolVersion: AgentRuntimeProtocolVersion;
  canvasIntentIrVersion: CanvasIntentIrVersion;
}

/**
 * Provider adapters may return only values that the runtime can safely expose to the core contract.
 */
export interface AgentProviderResult {
  timeline: AgentTimelineEvent[];
  candidateIntents: CanvasIntent[];
  unresolved: AgentUnresolvedItem[];
  errors: AgentRuntimeError[];
}

export interface AgentProviderAdapter {
  propose(input: AgentProviderInput): Promise<AgentProviderResult>;
}
