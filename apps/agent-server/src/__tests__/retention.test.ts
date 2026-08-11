import { describe, expect, it } from "vitest";

import type { OperationalLogEvent, OperationalLogger } from "../operational-logger.js";
import {
  AGENT_RETENTION_MS,
  AGENT_RETENTION_QUEUE,
  ensureAgentRetentionQueue,
  scheduleAgentRetentionCleanup,
  startPgBossAgentRetentionWorker,
  type AgentRetentionCleanupResult,
  type AgentRetentionJobHandler,
  type AgentRetentionQueueAdmin,
  type AgentRetentionScheduler,
  type AgentRetentionWorkerBoss,
} from "../retention.js";

describe("Agent retention scheduling", () => {
  it("persists an hourly cleanup schedule and removes completed jobs after 24 hours", async () => {
    let queueCall: Parameters<AgentRetentionQueueAdmin["createQueue"]> | undefined;
    let scheduleCall: Parameters<AgentRetentionScheduler["schedule"]> | undefined;
    const boss: AgentRetentionQueueAdmin & AgentRetentionScheduler = {
      createQueue: async (...arguments_) => {
        queueCall = arguments_;
      },
      schedule: async (...arguments_) => {
        scheduleCall = arguments_;
      },
    };

    await ensureAgentRetentionQueue(boss);
    await scheduleAgentRetentionCleanup(boss);

    expect(queueCall).toEqual([
      AGENT_RETENTION_QUEUE,
      {
        retryLimit: 3,
        retryDelay: 60,
        retryBackoff: true,
        deleteAfterSeconds: AGENT_RETENTION_MS / 1_000,
      },
    ]);
    expect(scheduleCall).toEqual([
      AGENT_RETENTION_QUEUE,
      "0 * * * *",
      {},
      { key: "hourly-retention" },
    ]);
  });

  it("logs only safe cleanup counts, duration and the persistent job identifier", async () => {
    const events: OperationalLogEvent[] = [];
    let handler: AgentRetentionJobHandler | undefined;
    const boss: AgentRetentionWorkerBoss = {
      work: async (_name, _options, nextHandler) => {
        handler = nextHandler;
        return "retention-worker";
      },
    };
    const result: AgentRetentionCleanupResult = {
      documentsDeleted: 1,
      commandsDeleted: 2,
      conversationsDeleted: 1,
      turnsDeleted: 1,
      eventsDeleted: 6,
      contentBlocksDeleted: 2,
      planVersionsDeleted: 1,
      planToolCallsDeleted: 1,
      editorToolCallsDeleted: 1,
      batchesDeleted: 1,
      receiptsDeleted: 1,
      proposalsDeleted: 1,
      leasesDeleted: 1,
      contextSummariesDeleted: 1,
    };

    await startPgBossAgentRetentionWorker(
      boss,
      { run: async () => result },
      collectingLogger(events),
    );
    await handler?.([{ id: "retention-job-1", data: { ignored: "private message" } }]);

    expect(events).toEqual([
      {
        event: "retention.cleanup.completed",
        jobId: "retention-job-1",
        ...result,
        durationMs: expect.any(Number),
      },
    ]);
    expect(JSON.stringify(events)).not.toContain("private message");
  });

  it("logs only the error class when cleanup fails and leaves the job retryable", async () => {
    const events: OperationalLogEvent[] = [];
    let handler: AgentRetentionJobHandler | undefined;
    const boss: AgentRetentionWorkerBoss = {
      work: async (_name, _options, nextHandler) => {
        handler = nextHandler;
        return "retention-worker";
      },
    };
    await startPgBossAgentRetentionWorker(
      boss,
      {
        run: async () => {
          throw new Error("private message and reasoning");
        },
      },
      collectingLogger(events),
    );

    await expect(handler?.([{ id: "retention-job-2", data: {} }])).rejects.toThrow();
    expect(events).toEqual([
      {
        event: "retention.cleanup.failed",
        jobId: "retention-job-2",
        errorName: "Error",
        durationMs: expect.any(Number),
      },
    ]);
    expect(JSON.stringify(events)).not.toContain("private message");
    expect(JSON.stringify(events)).not.toContain("reasoning");
  });
});

function collectingLogger(events: OperationalLogEvent[]): OperationalLogger {
  return {
    info: (event) => events.push(event),
    error: (event) => events.push(event),
  };
}
