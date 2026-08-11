import { sql, type Kysely } from "kysely";

import type { AgentDatabase } from "../database.js";

export async function up(database: Kysely<AgentDatabase>): Promise<void> {
  await database.schema
    .createTable("agent_approval_proposals")
    .addColumn("proposal_id", "varchar(255)", (column) => column.primaryKey())
    .addColumn("tool_call_id", "varchar(255)", (column) =>
      column
        .notNull()
        .unique()
        .references("agent_editor_tool_calls.tool_call_id")
        .onDelete("cascade"),
    )
    .addColumn("turn_id", "varchar(255)", (column) =>
      column.notNull().references("agent_turns.turn_id").onDelete("cascade"),
    )
    .addColumn("document_ref", "varchar(1024)", (column) => column.notNull())
    .addColumn("tool_name", "varchar(100)", (column) => column.notNull())
    .addColumn("arguments", "jsonb", (column) => column.notNull())
    .addColumn("target_ids", "jsonb", (column) => column.notNull())
    .addColumn("impact", "jsonb", (column) => column.notNull())
    .addColumn("document_revision", "integer", (column) => column.notNull())
    .addColumn("decision", "varchar(20)", (column) => column.notNull())
    .addColumn("decision_reason", "text")
    .addColumn("created_at", "timestamptz", (column) => column.notNull())
    .addColumn("resolved_at", "timestamptz")
    .addCheckConstraint(
      "agent_approval_proposals_decision_check",
      sql`decision in ('pending', 'approved', 'rejected', 'expired')`,
    )
    .addCheckConstraint(
      "agent_approval_proposals_document_revision_check",
      sql`document_revision >= 0`,
    )
    .execute();

  await database.schema
    .createIndex("agent_approval_proposals_turn_idx")
    .on("agent_approval_proposals")
    .column("turn_id")
    .execute();
}

export async function down(database: Kysely<AgentDatabase>): Promise<void> {
  await database.schema.dropTable("agent_approval_proposals").execute();
}
