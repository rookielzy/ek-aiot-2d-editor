import { sql, type Kysely } from "kysely";

import type { AgentDatabase } from "../database.js";

export async function up(database: Kysely<AgentDatabase>): Promise<void> {
  await database.schema
    .createTable("agent_editor_tool_calls")
    .addColumn("tool_call_id", "varchar(255)", (column) => column.primaryKey())
    .addColumn("turn_id", "varchar(255)", (column) =>
      column.notNull().references("agent_turns.turn_id").onDelete("cascade"),
    )
    .addColumn("name", "varchar(80)", (column) => column.notNull())
    .addColumn("arguments", "jsonb", (column) => column.notNull())
    .addColumn("status", "varchar(40)", (column) => column.notNull())
    .addColumn("result", "jsonb")
    .addColumn("created_at", "timestamptz", (column) =>
      column.notNull().defaultTo(sql`CURRENT_TIMESTAMP`),
    )
    .addColumn("updated_at", "timestamptz", (column) =>
      column.notNull().defaultTo(sql`CURRENT_TIMESTAMP`),
    )
    .addCheckConstraint(
      "agent_editor_tool_calls_status_check",
      sql`status in ('requested', 'awaiting_clarification', 'completed', 'failed')`,
    )
    .addCheckConstraint(
      "agent_editor_tool_calls_result_check",
      sql`(status = 'requested' and result is null) or (status <> 'requested' and result is not null)`,
    )
    .execute();

  await database.schema
    .createIndex("agent_editor_tool_calls_turn_id_created_at_idx")
    .on("agent_editor_tool_calls")
    .columns(["turn_id", "created_at"])
    .execute();
}

export async function down(database: Kysely<AgentDatabase>): Promise<void> {
  await database.schema.dropTable("agent_editor_tool_calls").execute();
}
