import { performance } from "node:perf_hooks";

import { sql, type Kysely, type Transaction } from "kysely";

import type { AgentDatabase } from "./database.js";
import { errorName, noopOperationalLogger, type OperationalLogger } from "./operational-logger.js";

export const AGENT_RETENTION_MS = 24 * 60 * 60 * 1_000;
export const AGENT_RETENTION_QUEUE = "agent-retention-cleanup";
const AGENT_RETENTION_CRON = "0 * * * *";
const AGENT_RETENTION_SCHEDULE_KEY = "hourly-retention";

export interface AgentRetentionCleanupResult {
  documentsDeleted: number;
  commandsDeleted: number;
  conversationsDeleted: number;
  turnsDeleted: number;
  eventsDeleted: number;
  contentBlocksDeleted: number;
  planVersionsDeleted: number;
  planToolCallsDeleted: number;
  editorToolCallsDeleted: number;
  batchesDeleted: number;
  receiptsDeleted: number;
  proposalsDeleted: number;
  leasesDeleted: number;
  contextSummariesDeleted: number;
}

export interface AgentRetentionProcessor {
  run(): Promise<AgentRetentionCleanupResult>;
}

interface AgentRetentionQueueOptions {
  retryLimit: number;
  retryDelay: number;
  retryBackoff: boolean;
  deleteAfterSeconds: number;
}

export interface AgentRetentionQueueAdmin {
  createQueue(name: string, options: AgentRetentionQueueOptions): Promise<void>;
}

export interface AgentRetentionScheduler {
  schedule(name: string, cron: string, data: object, options: { key: string }): Promise<void>;
}

interface AgentRetentionJob {
  id: string;
  data: object;
}

export type AgentRetentionJobHandler = (jobs: AgentRetentionJob[]) => Promise<void>;

export interface AgentRetentionWorkerBoss {
  work(
    name: string,
    options: { localConcurrency: number },
    handler: AgentRetentionJobHandler,
  ): Promise<string>;
}

export async function ensureAgentRetentionQueue(boss: AgentRetentionQueueAdmin): Promise<void> {
  await boss.createQueue(AGENT_RETENTION_QUEUE, {
    retryLimit: 3,
    retryDelay: 60,
    retryBackoff: true,
    deleteAfterSeconds: AGENT_RETENTION_MS / 1_000,
  });
}

export async function scheduleAgentRetentionCleanup(boss: AgentRetentionScheduler): Promise<void> {
  await boss.schedule(
    AGENT_RETENTION_QUEUE,
    AGENT_RETENTION_CRON,
    {},
    {
      key: AGENT_RETENTION_SCHEDULE_KEY,
    },
  );
}

export async function startPgBossAgentRetentionWorker(
  boss: AgentRetentionWorkerBoss,
  processor: AgentRetentionProcessor,
  logger: OperationalLogger = noopOperationalLogger,
): Promise<string> {
  return boss.work(AGENT_RETENTION_QUEUE, { localConcurrency: 1 }, async (jobs) => {
    for (const job of jobs) {
      const startedAt = performance.now();
      try {
        const result = await processor.run();
        logger.info({
          event: "retention.cleanup.completed",
          jobId: job.id,
          ...result,
          durationMs: Math.max(0, Math.round(performance.now() - startedAt)),
        });
      } catch (error) {
        logger.error({
          event: "retention.cleanup.failed",
          jobId: job.id,
          errorName: errorName(error),
          durationMs: Math.max(0, Math.round(performance.now() - startedAt)),
        });
        throw error;
      }
    }
  });
}

interface RetentionCandidate {
  document_ref: string;
}

function emptyResult(): AgentRetentionCleanupResult {
  return {
    documentsDeleted: 0,
    commandsDeleted: 0,
    conversationsDeleted: 0,
    turnsDeleted: 0,
    eventsDeleted: 0,
    contentBlocksDeleted: 0,
    planVersionsDeleted: 0,
    planToolCallsDeleted: 0,
    editorToolCallsDeleted: 0,
    batchesDeleted: 0,
    receiptsDeleted: 0,
    proposalsDeleted: 0,
    leasesDeleted: 0,
    contextSummariesDeleted: 0,
  };
}

async function countDocumentRows(
  transaction: Transaction<AgentDatabase>,
  table:
    | "agent_commands"
    | "agent_conversations"
    | "agent_events"
    | "agent_content_blocks"
    | "agent_execution_batches"
    | "agent_execution_receipts"
    | "agent_approval_proposals"
    | "agent_write_leases"
    | "agent_context_summaries",
  documentRef: string,
): Promise<number> {
  const result = await transaction
    .selectFrom(table)
    .select(sql<number>`count(*)::integer`.as("count"))
    .where("document_ref", "=", documentRef)
    .executeTakeFirstOrThrow();
  return result.count;
}

async function countTurnRows(
  transaction: Transaction<AgentDatabase>,
  table: "agent_plan_versions" | "agent_plan_tool_calls" | "agent_editor_tool_calls",
  documentRef: string,
): Promise<number> {
  const result = await transaction
    .selectFrom(table)
    .innerJoin("agent_turns", "agent_turns.turn_id", `${table}.turn_id`)
    .select(sql<number>`count(*)::integer`.as("count"))
    .where("agent_turns.document_ref", "=", documentRef)
    .executeTakeFirstOrThrow();
  return result.count;
}

async function documentIsEligible(
  transaction: Transaction<AgentDatabase>,
  documentRef: string,
  cutoff: Date,
  now: Date,
): Promise<boolean> {
  const result = await sql<{ eligible: boolean }>`
    select (
      (
        (
          exists (
            select 1
            from agent_conversations as conversation
            where conversation.document_ref = ${documentRef}
          )
          and not exists (
            select 1
            from agent_conversations as conversation
            where conversation.document_ref = ${documentRef}
              and (
                (
                  not exists (
                    select 1
                    from agent_turns as turn
                    where turn.document_ref = conversation.document_ref
                      and turn.conversation_id = conversation.conversation_id
                  )
                  and not (
                    conversation.state = 'deleted'
                    and conversation.deleted_at <= ${cutoff}
                  )
                )
                or exists (
                  select 1
                  from agent_turns as turn
                  where turn.document_ref = conversation.document_ref
                    and turn.conversation_id = conversation.conversation_id
                    and (
                      turn.status not in (
                        'completed',
                        'stopped',
                        'failed',
                        'partially_completed',
                        'reconciliation_required'
                      )
                      or turn.terminal_at is null
                      or turn.terminal_at > ${cutoff}
                    )
                )
              )
          )
        )
        or exists (
          select 1
          from agent_document_principals as principal
          where principal.document_ref = ${documentRef}
            and principal.claimed_at <= ${cutoff}
            and not exists (
              select 1
              from agent_conversations as conversation
              where conversation.document_ref = principal.document_ref
            )
        )
      )
      and not exists (
        select 1
        from agent_write_leases as lease
        where lease.document_ref = ${documentRef}
          and lease.owner_id is not null
          and lease.expires_at > ${now}
      )
    ) as eligible
  `.execute(transaction);
  return result.rows[0]?.eligible === true;
}

async function lockDocument(
  transaction: Transaction<AgentDatabase>,
  documentRef: string,
): Promise<void> {
  await sql`select pg_advisory_xact_lock(hashtextextended(${documentRef}, 1::bigint))`.execute(
    transaction,
  );
}

async function tryLockTurn(
  transaction: Transaction<AgentDatabase>,
  turnId: string,
): Promise<boolean> {
  const result = await sql<{ locked: boolean }>`
    select pg_try_advisory_xact_lock(hashtextextended(${turnId}, 0::bigint)) as locked
  `.execute(transaction);
  return result.rows[0]?.locked === true;
}

async function deleteEligibleDocument(
  transaction: Transaction<AgentDatabase>,
  documentRef: string,
  cutoff: Date,
  now: Date,
): Promise<AgentRetentionCleanupResult> {
  await lockDocument(transaction, documentRef);
  const principal = await transaction
    .selectFrom("agent_document_principals")
    .select("document_ref")
    .where("document_ref", "=", documentRef)
    .forUpdate()
    .executeTakeFirst();
  if (!principal) return emptyResult();

  const turns = await transaction
    .selectFrom("agent_turns")
    .select("turn_id")
    .where("document_ref", "=", documentRef)
    .forUpdate()
    .execute();
  for (const turn of turns) {
    if (!(await tryLockTurn(transaction, turn.turn_id))) return emptyResult();
  }
  if (!(await documentIsEligible(transaction, documentRef, cutoff, now))) return emptyResult();

  const result = emptyResult();
  result.commandsDeleted = await countDocumentRows(transaction, "agent_commands", documentRef);
  result.conversationsDeleted = await countDocumentRows(
    transaction,
    "agent_conversations",
    documentRef,
  );
  result.turnsDeleted = turns.length;
  result.eventsDeleted = await countDocumentRows(transaction, "agent_events", documentRef);
  result.contentBlocksDeleted = await countDocumentRows(
    transaction,
    "agent_content_blocks",
    documentRef,
  );
  result.planVersionsDeleted = await countTurnRows(transaction, "agent_plan_versions", documentRef);
  result.planToolCallsDeleted = await countTurnRows(
    transaction,
    "agent_plan_tool_calls",
    documentRef,
  );
  result.editorToolCallsDeleted = await countTurnRows(
    transaction,
    "agent_editor_tool_calls",
    documentRef,
  );
  result.batchesDeleted = await countDocumentRows(
    transaction,
    "agent_execution_batches",
    documentRef,
  );
  result.receiptsDeleted = await countDocumentRows(
    transaction,
    "agent_execution_receipts",
    documentRef,
  );
  result.proposalsDeleted = await countDocumentRows(
    transaction,
    "agent_approval_proposals",
    documentRef,
  );
  result.leasesDeleted = await countDocumentRows(transaction, "agent_write_leases", documentRef);
  result.contextSummariesDeleted = await countDocumentRows(
    transaction,
    "agent_context_summaries",
    documentRef,
  );

  await transaction.deleteFrom("agent_events").where("document_ref", "=", documentRef).execute();
  await transaction.deleteFrom("agent_commands").where("document_ref", "=", documentRef).execute();
  await transaction
    .deleteFrom("agent_write_leases")
    .where("document_ref", "=", documentRef)
    .execute();
  await transaction
    .deleteFrom("agent_conversations")
    .where("document_ref", "=", documentRef)
    .execute();
  const deletedPrincipal = await transaction
    .deleteFrom("agent_document_principals")
    .where("document_ref", "=", documentRef)
    .executeTakeFirst();
  result.documentsDeleted = Number(deletedPrincipal.numDeletedRows);
  return result;
}

function addResult(
  target: AgentRetentionCleanupResult,
  addition: AgentRetentionCleanupResult,
): void {
  for (const key of Object.keys(target) as Array<keyof AgentRetentionCleanupResult>) {
    target[key] += addition[key];
  }
}

export async function runAgentRetentionCleanup(
  database: Kysely<AgentDatabase>,
  options: { clock?: () => Date } = {},
): Promise<AgentRetentionCleanupResult> {
  const now = options.clock?.() ?? new Date();
  const cutoff = new Date(now.getTime() - AGENT_RETENTION_MS);
  const candidates = await sql<RetentionCandidate>`
    select principal.document_ref
    from agent_document_principals as principal
    order by principal.document_ref
  `.execute(database);
  const result = emptyResult();
  for (const candidate of candidates.rows) {
    addResult(
      result,
      await database
        .transaction()
        .execute((transaction) =>
          deleteEligibleDocument(transaction, candidate.document_ref, cutoff, now),
        ),
    );
  }
  return result;
}
