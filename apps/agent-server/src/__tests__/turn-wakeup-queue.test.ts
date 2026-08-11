import { describe, expect, it } from "vitest";
import type { PgBoss } from "pg-boss";

import type { OperationalLogEvent, OperationalLogger } from "../operational-logger.js";
import { AGENT_RETENTION_MS } from "../retention.js";
import {
  createPgBossTurnWakeupPublisher,
  ensureTurnWakeupQueue,
  startPgBossTurnWorker,
  TURN_WAKEUP_QUEUE,
  type TurnWakeupQueueAdmin,
} from "../turn-wakeup-queue.js";

describe("turn wake-up queue operational logging", () => {
  it("removes completed wake-up jobs after the aggregate retention window", async () => {
    let queueCall: Parameters<TurnWakeupQueueAdmin["createQueue"]> | undefined;
    const boss: TurnWakeupQueueAdmin = {
      createQueue: async (...arguments_) => {
        queueCall = arguments_;
      },
    };

    await ensureTurnWakeupQueue(boss);

    expect(queueCall).toEqual([
      TURN_WAKEUP_QUEUE,
      {
        retryLimit: 3,
        retryDelay: 1,
        retryBackoff: true,
        deleteAfterSeconds: AGENT_RETENTION_MS / 1_000,
      },
    ]);
  });

  it("logs a persisted queue outcome without job payload content", async () => {
    const events: OperationalLogEvent[] = [];
    const boss = {
      send: async () => "job-1",
    } as unknown as PgBoss;
    const publisher = createPgBossTurnWakeupPublisher(boss, collectingLogger(events));

    await publisher.enqueue({} as never, "turn-1");

    expect(events).toEqual([
      {
        event: "queue.enqueue.completed",
        correlationId: "turn-1",
        turnId: "turn-1",
        jobId: "job-1",
      },
    ]);
  });

  it("logs the queue job and Agent Turn outcome", async () => {
    const events: OperationalLogEvent[] = [];
    let handler: ((jobs: Array<{ data: unknown }>) => Promise<void>) | undefined;
    let workOptions: unknown;
    const boss = {
      work: async (_name: string, options: unknown, nextHandler: typeof handler) => {
        workOptions = options;
        handler = nextHandler;
        return "worker-1";
      },
    } as unknown as PgBoss;
    await startPgBossTurnWorker(
      boss,
      { processTurn: async () => ({ status: "completed" }) },
      collectingLogger(events),
    );

    expect(workOptions).toMatchObject({ localConcurrency: 3 });
    await handler?.([{ data: { turnId: "turn-1" } }]);

    expect(events).toEqual([
      { event: "queue.job.started", correlationId: "turn-1", turnId: "turn-1" },
      { event: "turn.state", correlationId: "turn-1", turnId: "turn-1", status: "running" },
      {
        event: "turn.state",
        correlationId: "turn-1",
        turnId: "turn-1",
        status: "completed",
      },
      {
        event: "queue.job.completed",
        correlationId: "turn-1",
        turnId: "turn-1",
        status: "completed",
        durationMs: expect.any(Number),
      },
    ]);
  });

  it("logs only the error class when a queue job fails", async () => {
    const events: OperationalLogEvent[] = [];
    let handler: ((jobs: Array<{ data: unknown }>) => Promise<void>) | undefined;
    const boss = {
      work: async (_name: string, _options: unknown, nextHandler: typeof handler) => {
        handler = nextHandler;
        return "worker-1";
      },
    } as unknown as PgBoss;
    await startPgBossTurnWorker(
      boss,
      {
        processTurn: async () => {
          throw new Error("prompt=secret reasoning=secret api_key=secret");
        },
      },
      collectingLogger(events),
    );

    await expect(handler?.([{ data: { turnId: "turn-1" } }])).rejects.toThrow();

    expect(events).toEqual([
      { event: "queue.job.started", correlationId: "turn-1", turnId: "turn-1" },
      { event: "turn.state", correlationId: "turn-1", turnId: "turn-1", status: "running" },
      {
        event: "queue.job.failed",
        correlationId: "turn-1",
        turnId: "turn-1",
        errorName: "Error",
        durationMs: expect.any(Number),
      },
    ]);
    expect(JSON.stringify(events)).not.toContain("secret");
  });
});

function collectingLogger(events: OperationalLogEvent[]): OperationalLogger {
  return {
    info: (event) => events.push(event),
    error: (event) => events.push(event),
  };
}
