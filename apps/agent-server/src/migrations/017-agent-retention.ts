import { sql, type Kysely } from "kysely";

import type { AgentDatabase } from "../database.js";

export async function up(database: Kysely<AgentDatabase>): Promise<void> {
  await database.schema.alterTable("agent_turns").addColumn("terminal_at", "timestamptz").execute();
  await sql`
    update agent_turns as turn
    set terminal_at = (
      select max(event.occurred_at)
      from agent_events as event
      where event.turn_id = turn.turn_id
        and event.event_type in (
          'turn.completed',
          'turn.stopped',
          'turn.failed',
          'turn.partially_completed',
          'turn.reconciliation_required'
        )
    )
    where turn.status in (
      'completed',
      'stopped',
      'failed',
      'partially_completed',
      'reconciliation_required'
    )
  `.execute(database);
  await database.schema
    .createIndex("agent_turns_terminal_at_index")
    .on("agent_turns")
    .columns(["document_ref", "conversation_id", "terminal_at"])
    .where("terminal_at", "is not", null)
    .execute();
}

export async function down(database: Kysely<AgentDatabase>): Promise<void> {
  await database.schema.dropIndex("agent_turns_terminal_at_index").execute();
  await database.schema.alterTable("agent_turns").dropColumn("terminal_at").execute();
}
