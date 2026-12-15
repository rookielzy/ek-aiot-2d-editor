import { sql, type Kysely } from "kysely";

import { DEFAULT_MODEL_CONTINUATIONS, DEFAULT_TOOL_CALLS } from "@ek-aiot/agent-protocol";

export async function up<Database>(database: Kysely<Database>): Promise<void> {
  await database.schema
    .alterTable("agent_conversations")
    .addColumn("budget_model_limit", "integer", (column) =>
      column.defaultTo(DEFAULT_MODEL_CONTINUATIONS),
    )
    .addColumn("budget_tool_limit", "integer", (column) => column.defaultTo(DEFAULT_TOOL_CALLS))
    .execute();
  await sql`
    update agent_conversations
    set budget_model_limit = ${DEFAULT_MODEL_CONTINUATIONS},
        budget_tool_limit = ${DEFAULT_TOOL_CALLS}
  `.execute(database);
  await sql`
    alter table agent_conversations
      alter column budget_model_limit set not null,
      alter column budget_tool_limit set not null,
      add constraint agent_conversations_budget_model_limit_check
        check (budget_model_limit between 1 and ${sql.lit(DEFAULT_MODEL_CONTINUATIONS)}),
      add constraint agent_conversations_budget_tool_limit_check
        check (budget_tool_limit between 1 and ${sql.lit(DEFAULT_TOOL_CALLS)})
  `.execute(database);
}

export async function down<Database>(database: Kysely<Database>): Promise<void> {
  await sql`
    alter table agent_conversations
      drop constraint agent_conversations_budget_model_limit_check,
      drop constraint agent_conversations_budget_tool_limit_check
  `.execute(database);
  await database.schema
    .alterTable("agent_conversations")
    .dropColumn("budget_tool_limit")
    .dropColumn("budget_model_limit")
    .execute();
}
