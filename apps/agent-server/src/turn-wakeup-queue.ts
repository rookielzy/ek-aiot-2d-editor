import { performance } from "node:perf_hooks";

import { fromKysely, type PgBoss, type Queue } from "pg-boss";
import type { Kysely, Transaction } from "kysely";

import type { AgentDatabase } from "./database.js";
import { AGENT_RETENTION_MS } from "./retention.js";
import {
  errorName,
  noopOperationalLogger,
  type AgentTurnOperationalStatus,
  type OperationalLogger,
} from "./operational-logger.js";

export const TURN_WAKEUP_QUEUE = "agent-turn-wake-up";

export interface TurnWakeupPublisher {
  enqueue(transaction: Transaction<AgentDatabase>, turnId: string): Promise<void>;
}

export interface TurnWakeupProcessor {
  processTurn(turnId: string): Promise<{ status: AgentTurnOperationalStatus }>;
}

export interface TurnWakeupQueueAdmin {
  createQueue(name: string, options?: Omit<Queue, "name">): Promise<void>;
}

interface TurnWakeupJobData {
  turnId: string;
}

function parseTurnWakeupJobData(value: unknown): TurnWakeupJobData {
  if (
    typeof value !== "object" ||
    value === null ||
    Object.keys(value).length !== 1 ||
    typeof Reflect.get(value, "turnId") !== "string" ||
    Reflect.get(value, "turnId") === ""
  ) {
    throw new Error("Turn wake-up job data must only contain a non-empty turnId.");
  }
  return { turnId: Reflect.get(value, "turnId") as string };
}

export async function ensureTurnWakeupQueue(boss: TurnWakeupQueueAdmin): Promise<void> {
  await boss.createQueue(TURN_WAKEUP_QUEUE, {
    retryLimit: 3,
    retryDelay: 1,
    retryBackoff: true,
    deleteAfterSeconds: AGENT_RETENTION_MS / 1_000,
  });
}

export function createPgBossTurnWakeupPublisher(
  boss: PgBoss,
  logger: OperationalLogger = noopOperationalLogger,
): TurnWakeupPublisher {
  return {
    async enqueue(transaction, turnId) {
      const jobId = await boss.send(
        TURN_WAKEUP_QUEUE,
        { turnId },
        {
          db: fromKysely(transaction),
        },
      );
      if (!jobId) throw new Error("Failed to persist the turn wake-up job.");
      logger.info({
        event: "queue.enqueue.completed",
        correlationId: turnId,
        turnId,
        jobId,
      });
    },
  };
}

export async function recoverActiveTurnWakeups(
  database: Kysely<AgentDatabase>,
  publisher: TurnWakeupPublisher,
  logger: OperationalLogger = noopOperationalLogger,
): Promise<number> {
  const recoveredTurns = await database.transaction().execute(async (transaction) => {
    const turns = await transaction
      .selectFrom("agent_turns")
      .innerJoin(
        "agent_document_principals",
        "agent_document_principals.document_ref",
        "agent_turns.document_ref",
      )
      .select("agent_turns.turn_id")
      .where("status", "in", ["queued", "running"])
      .execute();
    for (const turn of turns) await publisher.enqueue(transaction, turn.turn_id);
    return turns.length;
  });
  logger.info({ event: "queue.recovery.completed", recoveredTurns });
  return recoveredTurns;
}

export async function startPgBossTurnWorker(
  boss: PgBoss,
  processor: TurnWakeupProcessor,
  logger: OperationalLogger = noopOperationalLogger,
): Promise<string> {
  return boss.work<TurnWakeupJobData>(
    TURN_WAKEUP_QUEUE,
    { pollingIntervalSeconds: 0.5, localConcurrency: 3 },
    async (jobs) => {
      for (const job of jobs) {
        const data = parseTurnWakeupJobData(job.data);
        const startedAt = performance.now();
        logger.info({
          event: "queue.job.started",
          correlationId: data.turnId,
          turnId: data.turnId,
        });
        logger.info({
          event: "turn.state",
          correlationId: data.turnId,
          turnId: data.turnId,
          status: "running",
        });
        try {
          const result = await processor.processTurn(data.turnId);
          logger.info({
            event: "turn.state",
            correlationId: data.turnId,
            turnId: data.turnId,
            status: result.status,
          });
          logger.info({
            event: "queue.job.completed",
            correlationId: data.turnId,
            turnId: data.turnId,
            status: result.status,
            durationMs: Math.max(0, Math.round(performance.now() - startedAt)),
          });
        } catch (error) {
          logger.error({
            event: "queue.job.failed",
            correlationId: data.turnId,
            turnId: data.turnId,
            errorName: errorName(error),
            durationMs: Math.max(0, Math.round(performance.now() - startedAt)),
          });
          throw error;
        }
      }
    },
  );
}
