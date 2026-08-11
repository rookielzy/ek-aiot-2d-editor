import { sql, type Kysely } from "kysely";

import type { AgentDatabase } from "../database.js";

export async function up(database: Kysely<AgentDatabase>): Promise<void> {
  await database.schema
    .alterTable("agent_execution_batches")
    .addColumn("status", "varchar(32)", (column) => column.notNull().defaultTo("active"))
    .addColumn("committed_effect_count", "integer", (column) => column.notNull().defaultTo(0))
    .addColumn("updated_at", "timestamptz", (column) => column.notNull().defaultTo(sql`now()`))
    .execute();
  await database.schema
    .alterTable("agent_execution_batches")
    .addCheckConstraint(
      "agent_execution_batches_status_check",
      sql`status in ('active', 'partially_completed', 'completed')`,
    )
    .execute();
  await database.schema
    .alterTable("agent_execution_batches")
    .addCheckConstraint(
      "agent_execution_batches_effect_count_check",
      sql`committed_effect_count >= 0`,
    )
    .execute();
}

export async function down(database: Kysely<AgentDatabase>): Promise<void> {
  await database.schema
    .alterTable("agent_execution_batches")
    .dropConstraint("agent_execution_batches_effect_count_check")
    .execute();
  await database.schema
    .alterTable("agent_execution_batches")
    .dropConstraint("agent_execution_batches_status_check")
    .execute();
  await database.schema
    .alterTable("agent_execution_batches")
    .dropColumn("updated_at")
    .dropColumn("committed_effect_count")
    .dropColumn("status")
    .execute();
}
