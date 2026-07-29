import type {
  PlanningAttemptTracePayload,
  PlanningAttemptTraceRecord,
  PlanningDiagnosticLogger,
} from "./types.js";

const LOG_PREFIX = "[canvas-agent:attempt] ";

export function createPlanningDiagnosticLogger(options: {
  readonly includePayloads: boolean;
  readonly write?: (line: string) => void;
}): PlanningDiagnosticLogger {
  const write = options.write ?? ((line: string) => console.info(line));

  return {
    includePayloads: options.includePayloads,
    record(record: PlanningAttemptTraceRecord, payload?: PlanningAttemptTracePayload): void {
      try {
        const entry = options.includePayloads && payload ? { ...record, payload } : record;
        write(`${LOG_PREFIX}${JSON.stringify(entry)}`);
      } catch {
        // Diagnostics must never affect planning behavior.
      }
    },
  };
}
