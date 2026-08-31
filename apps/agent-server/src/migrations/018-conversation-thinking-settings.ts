import { sql, type Kysely } from "kysely";

import type { AgentConversationSettings } from "@ek-aiot/agent-protocol";

export async function up<Database>(
  database: Kysely<Database>,
  defaults: Readonly<AgentConversationSettings> = {
    thinkingMode: "enabled",
    reasoningEffort: "high",
  },
): Promise<void> {
  await database.schema
    .alterTable("agent_conversations")
    .addColumn("thinking_mode", "varchar(16)")
    .addColumn("reasoning_effort", "varchar(16)")
    .execute();
  await database.schema
    .alterTable("agent_turns")
    .addColumn("thinking_mode", "varchar(16)")
    .addColumn("reasoning_effort", "varchar(16)")
    .execute();
  await sql`
    update agent_conversations
    set thinking_mode = ${defaults.thinkingMode},
        reasoning_effort = ${defaults.reasoningEffort}
  `.execute(database);
  await sql`
    update agent_turns
    set thinking_mode = ${defaults.thinkingMode},
        reasoning_effort = ${defaults.reasoningEffort}
  `.execute(database);
  await sql`
    update agent_events
    set payload = payload || jsonb_build_object(
      'settings',
      jsonb_build_object(
        'thinkingMode', ${defaults.thinkingMode}::text,
        'reasoningEffort', ${defaults.reasoningEffort}::text
      )
    )
    where event_type = 'conversation.created'
  `.execute(database);
  await sql`
    alter table agent_conversations
      alter column thinking_mode set not null,
      alter column reasoning_effort set not null,
      add constraint agent_conversations_thinking_mode_check
        check (thinking_mode in ('enabled', 'disabled')),
      add constraint agent_conversations_reasoning_effort_check
        check (reasoning_effort in ('low', 'high', 'max'));
    alter table agent_turns
      alter column thinking_mode set not null,
      alter column reasoning_effort set not null,
      add constraint agent_turns_thinking_mode_check
        check (thinking_mode in ('enabled', 'disabled')),
      add constraint agent_turns_reasoning_effort_check
        check (reasoning_effort in ('low', 'high', 'max'))
  `.execute(database);
}

export async function down<Database>(database: Kysely<Database>): Promise<void> {
  await sql`
    update agent_events
    set payload = payload - 'settings'
    where event_type = 'conversation.created'
  `.execute(database);
  await sql`
    alter table agent_turns
      drop constraint agent_turns_thinking_mode_check,
      drop constraint agent_turns_reasoning_effort_check;
    alter table agent_conversations
      drop constraint agent_conversations_thinking_mode_check,
      drop constraint agent_conversations_reasoning_effort_check
  `.execute(database);
  await database.schema
    .alterTable("agent_turns")
    .dropColumn("reasoning_effort")
    .dropColumn("thinking_mode")
    .execute();
  await database.schema
    .alterTable("agent_conversations")
    .dropColumn("reasoning_effort")
    .dropColumn("thinking_mode")
    .execute();
}
