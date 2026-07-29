import { randomUUID } from "node:crypto";
import { Client } from "langsmith";

import type {
  PlanningAttemptTracePayload,
  PlanningTraceRecord,
  PlanningTraceSink,
} from "./types.js";

type LangSmithClientPort = Pick<Client, "createRun">;

function metadataFor(record: PlanningTraceRecord): Record<string, unknown> {
  const common = {
    diagnosticId: record.diagnosticId,
    planningSessionId: record.planningSessionId,
    turnId: record.turnId,
    providerId: record.providerId,
    modelId: record.modelId,
    outcome: record.outcome,
    durationMs: record.durationMs,
  };
  return record.name === "planning.attempt"
    ? {
        ...common,
        attempt: record.attempt,
        purpose: record.purpose,
        issueCount: record.issueCount,
        issueCodes: record.issueCodes,
        issuePaths: record.issuePaths,
      }
    : { ...common, eventCount: record.eventCount };
}

function payloadFields(
  record: PlanningTraceRecord,
  payload: unknown,
): { readonly inputs: Record<string, unknown>; readonly outputs: Record<string, unknown> } {
  if (record.name === "planning.turn") {
    return { inputs: { payload }, outputs: { payload, outcome: record.outcome } };
  }
  const attemptPayload = payload as PlanningAttemptTracePayload | undefined;
  return {
    inputs: {
      previousPlan: attemptPayload?.previousPlan,
      inputFeedback: attemptPayload?.inputFeedback,
    },
    outputs: {
      candidatePlan: attemptPayload?.candidatePlan,
      validationFeedback: attemptPayload?.validationFeedback,
      outcome: record.outcome,
    },
  };
}

export function createLangSmithTraceSink(options: {
  readonly apiKey?: string;
  readonly apiUrl?: string;
  readonly projectName: string;
  readonly includePayloads: boolean;
  readonly client?: LangSmithClientPort;
}): PlanningTraceSink {
  const client =
    options.client ??
    new Client({
      apiKey: options.apiKey,
      apiUrl: options.apiUrl,
      hideInputs: options.includePayloads ? false : true,
      hideOutputs: options.includePayloads ? false : true,
      hideMetadata: false,
    });

  return {
    includePayloads: options.includePayloads,
    async record(record, payload) {
      const timestamp = Date.now();
      const payloadData = options.includePayloads
        ? payloadFields(record, payload)
        : { inputs: {}, outputs: {} };
      await client.createRun({
        id: randomUUID(),
        name: record.name,
        run_type: "chain",
        project_name: options.projectName,
        start_time: timestamp - record.durationMs,
        end_time: timestamp,
        inputs: payloadData.inputs,
        outputs: payloadData.outputs,
        extra: {
          metadata: metadataFor(record),
        },
      });
    },
  };
}
