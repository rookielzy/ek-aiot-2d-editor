import { sql, type Kysely } from "kysely";

import { DEFAULT_MODEL_CONTINUATIONS, DEFAULT_TOOL_CALLS } from "@ek-aiot/agent-protocol";

const PREVIOUS_MODEL_CONTINUATIONS = 24;
const PREVIOUS_TOOL_CALLS = 60;

export async function up<Database>(database: Kysely<Database>): Promise<void> {
  await sql`
    alter table agent_conversations
      drop constraint agent_conversations_budget_model_limit_check,
      drop constraint agent_conversations_budget_tool_limit_check,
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
      drop constraint agent_conversations_budget_tool_limit_check,
      add constraint agent_conversations_budget_model_limit_check
        check (budget_model_limit between 1 and ${sql.lit(PREVIOUS_MODEL_CONTINUATIONS)}),
      add constraint agent_conversations_budget_tool_limit_check
        check (budget_tool_limit between 1 and ${sql.lit(PREVIOUS_TOOL_CALLS)})
  `.execute(database);
}
