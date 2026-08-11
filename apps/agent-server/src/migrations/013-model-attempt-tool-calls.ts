import type { Kysely } from "kysely";

import type { AgentDatabase } from "../database.js";

export async function up(database: Kysely<AgentDatabase>): Promise<void> {
  await database.schema
    .alterTable("agent_plan_tool_calls")
    .addColumn("attempt_id", "varchar(255)")
    .execute();
  await database.schema
    .alterTable("agent_editor_tool_calls")
    .addColumn("attempt_id", "varchar(255)")
    .execute();
}

export async function down(database: Kysely<AgentDatabase>): Promise<void> {
  await database.schema.alterTable("agent_editor_tool_calls").dropColumn("attempt_id").execute();
  await database.schema.alterTable("agent_plan_tool_calls").dropColumn("attempt_id").execute();
}
