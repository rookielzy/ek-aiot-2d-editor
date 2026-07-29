export type PlanningTraceRecord = {
  readonly name: "planning.turn";
  readonly planningSessionId: string;
  readonly turnId: string;
  readonly providerId: string;
  readonly modelId: string;
  readonly outcome: "ready" | "awaiting_clarification" | "failed";
  readonly eventCount: number;
  readonly durationMs: number;
};

export interface PlanningTraceSink {
  readonly includePayloads?: boolean;
  record(record: PlanningTraceRecord, payload?: unknown): Promise<void>;
}
