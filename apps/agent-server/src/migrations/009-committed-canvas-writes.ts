import { sql, type Kysely } from "kysely";

import type { AgentDatabase } from "../database.js";

export async function up(database: Kysely<AgentDatabase>): Promise<void> {
  await database.schema
    .alterTable("agent_editor_tool_calls")
    .addColumn("provider_tool_call_id", "varchar(255)")
    .addColumn("arguments_hash", "varchar(64)")
    .execute();
  await database.schema
    .createIndex("agent_editor_tool_calls_provider_identity_idx")
    .unique()
    .on("agent_editor_tool_calls")
    .columns(["turn_id", "provider_tool_call_id"])
    .where("provider_tool_call_id", "is not", null)
    .execute();

  await database.schema
    .createTable("agent_execution_batches")
    .addColumn("batch_id", "varchar(255)", (column) => column.primaryKey())
    .addColumn("turn_id", "varchar(255)", (column) =>
      column.notNull().unique().references("agent_turns.turn_id").onDelete("cascade"),
    )
    .addColumn("document_ref", "varchar(255)", (column) => column.notNull())
    .addColumn("source", "varchar(20)", (column) => column.notNull())
    .addColumn("created_at", "timestamptz", (column) => column.notNull())
    .addCheckConstraint("agent_execution_batches_source_check", sql`source = 'agent'`)
    .execute();

  await database.schema
    .createTable("agent_execution_receipts")
    .addColumn("document_ref", "varchar(255)", (column) => column.notNull())
    .addColumn("tool_call_id", "varchar(255)", (column) =>
      column.notNull().references("agent_editor_tool_calls.tool_call_id").onDelete("cascade"),
    )
    .addColumn("turn_id", "varchar(255)", (column) =>
      column.notNull().references("agent_turns.turn_id").onDelete("cascade"),
    )
    .addColumn("batch_id", "varchar(255)", (column) =>
      column.notNull().references("agent_execution_batches.batch_id").onDelete("cascade"),
    )
    .addColumn("fencing_token", "bigint", (column) => column.notNull())
    .addColumn("arguments_hash", "varchar(64)", (column) => column.notNull())
    .addColumn("expected_revision", "integer", (column) => column.notNull())
    .addColumn("before_revision", "integer", (column) => column.notNull())
    .addColumn("after_revision", "integer", (column) => column.notNull())
    .addColumn("result", "jsonb", (column) => column.notNull())
    .addColumn("commit_id", "varchar(255)", (column) => column.notNull())
    .addColumn("commit_revision", "integer", (column) => column.notNull())
    .addColumn("created_at", "timestamptz", (column) => column.notNull())
    .addPrimaryKeyConstraint("agent_execution_receipts_primary", ["document_ref", "tool_call_id"])
    .addCheckConstraint("agent_execution_receipts_fencing_token_check", sql`fencing_token >= 1`)
    .addCheckConstraint(
      "agent_execution_receipts_revision_check",
      sql`expected_revision = before_revision and after_revision > before_revision`,
    )
    .execute();
}

export async function down(database: Kysely<AgentDatabase>): Promise<void> {
  await database.schema.dropTable("agent_execution_receipts").execute();
  await database.schema.dropTable("agent_execution_batches").execute();
  await database.schema.dropIndex("agent_editor_tool_calls_provider_identity_idx").execute();
  await database.schema
    .alterTable("agent_editor_tool_calls")
    .dropColumn("arguments_hash")
    .dropColumn("provider_tool_call_id")
    .execute();
}
