import { sql, type Kysely } from "kysely";

import type { AgentDatabase } from "../database.js";

export async function up(database: Kysely<AgentDatabase>): Promise<void> {
  await database.schema
    .alterTable("agent_turns")
    .addColumn("pending_read_tool_calls", "jsonb", (column) =>
      column.notNull().defaultTo(sql`'[]'::jsonb`),
    )
    .addColumn("pending_read_tool_attempt_id", "varchar(255)")
    .execute();
  await database.schema
    .alterTable("agent_turns")
    .addCheckConstraint(
      "agent_turns_pending_read_tool_calls_array_check",
      sql`jsonb_typeof(pending_read_tool_calls) = 'array'`,
    )
    .execute();
}

export async function down(database: Kysely<AgentDatabase>): Promise<void> {
  await database.schema
    .alterTable("agent_turns")
    .dropConstraint("agent_turns_pending_read_tool_calls_array_check")
    .execute();
  await database.schema
    .alterTable("agent_turns")
    .dropColumn("pending_read_tool_attempt_id")
    .dropColumn("pending_read_tool_calls")
    .execute();
}
