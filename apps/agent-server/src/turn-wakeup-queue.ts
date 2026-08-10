import { fromKysely, type PgBoss } from "pg-boss";
import type { Kysely, Transaction } from "kysely";

import type { AgentDatabase } from "./database.js";

export const TURN_WAKEUP_QUEUE = "agent-turn-wake-up";

export interface TurnWakeupPublisher {
  enqueue(transaction: Transaction<AgentDatabase>, turnId: string): Promise<void>;
}

export interface TurnWakeupProcessor {
  processTurn(turnId: string): Promise<unknown>;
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

export async function ensureTurnWakeupQueue(boss: PgBoss): Promise<void> {
  await boss.createQueue(TURN_WAKEUP_QUEUE, {
    retryLimit: 3,
    retryDelay: 1,
    retryBackoff: true,
  });
}

export function createPgBossTurnWakeupPublisher(boss: PgBoss): TurnWakeupPublisher {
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
    },
  };
}

export async function recoverActiveTurnWakeups(
  database: Kysely<AgentDatabase>,
  publisher: TurnWakeupPublisher,
): Promise<number> {
  return database.transaction().execute(async (transaction) => {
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
}

export async function startPgBossTurnWorker(
  boss: PgBoss,
  processor: TurnWakeupProcessor,
): Promise<string> {
  return boss.work<TurnWakeupJobData>(
    TURN_WAKEUP_QUEUE,
    { pollingIntervalSeconds: 0.5 },
    async (jobs) => {
      for (const job of jobs) {
        const data = parseTurnWakeupJobData(job.data);
        await processor.processTurn(data.turnId);
      }
    },
  );
}
