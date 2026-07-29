import type { PlanCompilerFeedback } from "@ek-aiot/2d-editor-agent";

export type PlanningAttemptPurpose = "plan" | "repair";
export type PlanningAttemptOutcome = "valid" | "invalid";

export type PlanningAttemptObservation = {
  readonly attempt: number;
  readonly purpose: PlanningAttemptPurpose;
  readonly outcome: PlanningAttemptOutcome;
  readonly durationMs: number;
  readonly candidatePlan: unknown;
  readonly previousPlan: unknown | null;
  readonly inputFeedback: PlanCompilerFeedback | null;
  readonly validationFeedback: PlanCompilerFeedback | null;
};

export type PlanningTurnTraceRecord = {
  readonly name: "planning.turn";
  readonly diagnosticId: string;
  readonly planningSessionId: string;
  readonly turnId: string;
  readonly providerId: string;
  readonly modelId: string;
  readonly outcome: "ready" | "awaiting_clarification" | "failed";
  readonly eventCount: number;
  readonly durationMs: number;
};

export type PlanningAttemptTraceRecord = {
  readonly name: "planning.attempt";
  readonly diagnosticId: string;
  readonly planningSessionId: string;
  readonly turnId: string;
  readonly providerId: string;
  readonly modelId: string;
  readonly attempt: number;
  readonly purpose: PlanningAttemptPurpose;
  readonly outcome: PlanningAttemptOutcome;
  readonly issueCount: number;
  readonly issueCodes: readonly string[];
  readonly issuePaths: readonly string[];
  readonly durationMs: number;
};

export type PlanningAttemptTracePayload = Pick<
  PlanningAttemptObservation,
  "candidatePlan" | "previousPlan" | "inputFeedback" | "validationFeedback"
>;

export type PlanningTraceRecord = PlanningTurnTraceRecord | PlanningAttemptTraceRecord;

export interface PlanningTraceSink {
  readonly includePayloads?: boolean;
  record(record: PlanningTraceRecord, payload?: unknown): Promise<void>;
}

export interface PlanningDiagnosticLogger {
  readonly includePayloads?: boolean;
  record(record: PlanningAttemptTraceRecord, payload?: PlanningAttemptTracePayload): void;
}
