import { sql, type Kysely } from "kysely";

import type { AgentDatabase } from "../database.js";

export async function up(database: Kysely<AgentDatabase>): Promise<void> {
  await database.schema
    .createTable("agent_context_summaries")
    .addColumn("document_ref", "varchar(1024)", (column) => column.notNull())
    .addColumn("conversation_id", "varchar(255)", (column) => column.notNull())
    .addColumn("summary_text", "text", (column) => column.notNull())
    .addColumn("covered_event_cursor", "bigint")
    .addColumn("workspace_revision", "integer")
    .addColumn("created_at", "timestamptz", (column) => column.notNull())
    .addColumn("updated_at", "timestamptz", (column) => column.notNull())
    .addPrimaryKeyConstraint("agent_context_summaries_primary", ["document_ref", "conversation_id"])
    .addForeignKeyConstraint(
      "agent_context_summaries_conversation_foreign",
      ["document_ref", "conversation_id"],
      "agent_conversations",
      ["document_ref", "conversation_id"],
      (constraint) => constraint.onDelete("cascade"),
    )
    .addCheckConstraint(
      "agent_context_summaries_workspace_revision_check",
      sql`workspace_revision is null or workspace_revision >= 0`,
    )
    .execute();
}

export async function down(database: Kysely<AgentDatabase>): Promise<void> {
  await database.schema.dropTable("agent_context_summaries").execute();
}
