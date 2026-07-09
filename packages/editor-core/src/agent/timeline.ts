import {
  type AgentSafeSummaryBudgetPolicy,
  resolveAgentSafeSummaryBudgetPolicy,
  truncateAgentSafeSummary,
} from "./budget";
import type { AgentValidationIssue } from "./types";

export type AgentTimelinePhase =
  | "read_context"
  | "match_materials"
  | "generate_layout"
  | "validate_scope"
  | "build_proposal"
  | "provider_call";

export type AgentTimelineStatus = "pending" | "running" | "completed" | "warning" | "error";

export interface AgentTimelineToolSummary {
  toolName: string;
  inputSummary?: string;
  outputSummary?: string;
  outputCount?: number;
  validationIssueCount?: number;
  unresolvedCount?: number;
}

export interface AgentTimelineEvent {
  id: string;
  phase: AgentTimelinePhase;
  status: AgentTimelineStatus;
  safeSummary: string;
  tool?: AgentTimelineToolSummary;
}

type UnknownRecord = Record<string, unknown>;

const unsafePayloadFieldNames = new Set([
  "raw",
  "rawPrompt",
  "prompt",
  "rawProviderResponse",
  "providerResponse",
  "rawResponse",
  "providerPayload",
  "reasoning",
  "chainOfThought",
  "authorization",
  "cookie",
  "cookies",
  "apiKey",
  "completeSafeContext",
  "safeContext",
  "sourceText",
  "rawSourceText",
]);

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function issue(path: string): AgentValidationIssue {
  return {
    code: "unsafe_raw_field",
    severity: "error",
    path,
    safeSummary: `Agent payload contains unsafe raw field "${path}".`,
  };
}

function collectUnsafeAgentPayloadIssuesInner(
  value: unknown,
  path: string,
  issues: AgentValidationIssue[],
): void {
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      collectUnsafeAgentPayloadIssuesInner(item, `${path}[${index}]`, issues);
    }
    return;
  }

  if (!isRecord(value)) return;

  for (const [key, child] of Object.entries(value)) {
    const childPath = path.length === 0 ? key : `${path}.${key}`;
    if (unsafePayloadFieldNames.has(key)) issues.push(issue(childPath));
    collectUnsafeAgentPayloadIssuesInner(child, childPath, issues);
  }
}

export function collectUnsafeAgentPayloadIssues(value: unknown): AgentValidationIssue[] {
  const issues: AgentValidationIssue[] = [];
  collectUnsafeAgentPayloadIssuesInner(value, "", issues);
  return issues;
}

export function sanitizeAgentSafeSummary(value: string, maxChars: number): string {
  return truncateAgentSafeSummary(value, maxChars);
}

function sanitizeOptionalSummary(value: string | undefined, maxChars: number): string | undefined {
  if (value === undefined) return undefined;
  return sanitizeAgentSafeSummary(value, maxChars);
}

export function sanitizeAgentTimelineEvent(
  event: AgentTimelineEvent,
  budget?: Partial<AgentSafeSummaryBudgetPolicy>,
): AgentTimelineEvent {
  const resolvedBudget = resolveAgentSafeSummaryBudgetPolicy(budget);
  return {
    id: event.id,
    phase: event.phase,
    status: event.status,
    safeSummary: sanitizeAgentSafeSummary(
      event.safeSummary,
      resolvedBudget.maxTimelineSummaryChars,
    ),
    tool:
      event.tool === undefined
        ? undefined
        : {
            toolName: event.tool.toolName,
            inputSummary: sanitizeOptionalSummary(
              event.tool.inputSummary,
              resolvedBudget.maxToolInputSummaryChars,
            ),
            outputSummary: sanitizeOptionalSummary(
              event.tool.outputSummary,
              resolvedBudget.maxToolOutputSummaryChars,
            ),
            outputCount: event.tool.outputCount,
            validationIssueCount: event.tool.validationIssueCount,
            unresolvedCount: event.tool.unresolvedCount,
          },
  };
}
