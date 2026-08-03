import { sql, type Kysely } from "kysely";

import type { AgentDatabase } from "../database.js";

export async function up(database: Kysely<AgentDatabase>): Promise<void> {
  await sql`
    update agent_turns
    set
      pending_plan_tool_calls = '[]'::jsonb,
      status = case when status = 'running' then 'queued' else status end,
      runtime_started_at = case when status = 'running' then null else runtime_started_at end
    where pending_plan_tool_calls = '{}'::jsonb
  `.execute(database);
  await sql`
    update agent_plan_versions
    set steps = '[]'::jsonb
    where steps = '{}'::jsonb
  `.execute(database);
  await sql`
    update agent_approval_proposals
    set target_ids = '[]'::jsonb
    where target_ids = '{}'::jsonb
  `.execute(database);

  await database.schema
    .alterTable("agent_turns")
    .addCheckConstraint(
      "agent_turns_pending_plan_tool_calls_array_check",
      sql`jsonb_typeof(pending_plan_tool_calls) = 'array'`,
    )
    .execute();
  await database.schema
    .alterTable("agent_plan_versions")
    .addCheckConstraint("agent_plan_versions_steps_array_check", sql`jsonb_typeof(steps) = 'array'`)
    .execute();
  await database.schema
    .alterTable("agent_approval_proposals")
    .addCheckConstraint(
      "agent_approval_proposals_target_ids_array_check",
      sql`jsonb_typeof(target_ids) = 'array'`,
    )
    .execute();
}

export async function down(database: Kysely<AgentDatabase>): Promise<void> {
  await database.schema
    .alterTable("agent_approval_proposals")
    .dropConstraint("agent_approval_proposals_target_ids_array_check")
    .execute();
  await database.schema
    .alterTable("agent_plan_versions")
    .dropConstraint("agent_plan_versions_steps_array_check")
    .execute();
  await database.schema
    .alterTable("agent_turns")
    .dropConstraint("agent_turns_pending_plan_tool_calls_array_check")
    .execute();
}
