import type { AgentCanvasContext } from "./context";
import type { AgentTimelineEvent } from "./timeline";
import { collectUnsafeAgentPayloadIssues } from "./timeline";
import type { AgentUnresolvedItem, AgentValidationIssue, CanvasIntent } from "./types";

export const agentRuntimeProtocolVersion = 1 as const;
export type AgentRuntimeProtocolVersion = typeof agentRuntimeProtocolVersion;

export const canvasIntentIrVersion = 1 as const;
export type CanvasIntentIrVersion = typeof canvasIntentIrVersion;

export interface AgentPromptMetadata {
  locale?: string;
  source?: "vue" | "react" | "playground" | "host";
  correlationId?: string;
}

export interface AgentRuntimeProposeRequest {
  agentRuntimeProtocolVersion: AgentRuntimeProtocolVersion;
  canvasIntentIrVersion: CanvasIntentIrVersion;
  /**
   * Sensitive raw user prompt. Runtime server boundaries redact it before provider calls.
   */
  userPrompt: string;
  promptMetadata?: AgentPromptMetadata;
  context: AgentCanvasContext;
}

export interface AgentRuntimeError {
  code: string;
  safeSummary: string;
  retryable?: boolean;
}

export interface AgentRuntimeProposeResponse {
  agentRuntimeProtocolVersion: AgentRuntimeProtocolVersion;
  canvasIntentIrVersion: CanvasIntentIrVersion;
  timeline: AgentTimelineEvent[];
  candidateIntents: CanvasIntent[];
  unresolved: AgentUnresolvedItem[];
  errors: AgentRuntimeError[];
}

export type CheckAgentRuntimeCompatibilityResult =
  | { compatible: true; issues: [] }
  | { compatible: false; issues: AgentValidationIssue[] };

function incompatibleIssue(params: {
  path: string;
  expected: string;
  received: string;
}): AgentValidationIssue {
  return {
    code: "agent_runtime_incompatible",
    severity: "error",
    path: params.path,
    expected: params.expected,
    received: params.received,
    safeSummary: `Agent runtime is incompatible: expected ${params.path} ${params.expected}, received ${params.received}.`,
  };
}

export function checkAgentRuntimeCompatibility(params: {
  agentRuntimeProtocolVersion: unknown;
  canvasIntentIrVersion: unknown;
}): CheckAgentRuntimeCompatibilityResult {
  const issues: AgentValidationIssue[] = [];
  if (params.agentRuntimeProtocolVersion !== agentRuntimeProtocolVersion) {
    issues.push(
      incompatibleIssue({
        path: "agentRuntimeProtocolVersion",
        expected: `${agentRuntimeProtocolVersion}`,
        received: String(params.agentRuntimeProtocolVersion),
      }),
    );
  }
  if (params.canvasIntentIrVersion !== canvasIntentIrVersion) {
    issues.push(
      incompatibleIssue({
        path: "canvasIntentIrVersion",
        expected: `${canvasIntentIrVersion}`,
        received: String(params.canvasIntentIrVersion),
      }),
    );
  }

  if (issues.length > 0) return { compatible: false, issues };
  return { compatible: true, issues: [] };
}

export function collectUnsafeAgentRuntimePayloadIssues(value: unknown): AgentValidationIssue[] {
  return collectUnsafeAgentPayloadIssues(value);
}
