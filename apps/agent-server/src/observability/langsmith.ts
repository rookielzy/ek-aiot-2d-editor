import { randomUUID } from "node:crypto";
import { Client } from "langsmith";

import type { PlanningTraceSink } from "./types.js";

type LangSmithClientPort = Pick<Client, "createRun">;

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
      await client.createRun({
        id: randomUUID(),
        name: record.name,
        run_type: "chain",
        project_name: options.projectName,
        start_time: timestamp - record.durationMs,
        end_time: timestamp,
        inputs: options.includePayloads ? { payload } : {},
        outputs: options.includePayloads ? { payload, outcome: record.outcome } : {},
        extra: {
          metadata: {
            planningSessionId: record.planningSessionId,
            turnId: record.turnId,
            providerId: record.providerId,
            modelId: record.modelId,
            outcome: record.outcome,
            eventCount: record.eventCount,
            durationMs: record.durationMs,
          },
        },
      });
    },
  };
}
