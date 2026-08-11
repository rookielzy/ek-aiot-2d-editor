import { sql, type Kysely } from "kysely";

export async function up<Database>(database: Kysely<Database>): Promise<void> {
  await sql`
    update agent_events
    set causation_id = event_id
    where causation_id is null
  `.execute(database);
  await sql`
    update agent_events
    set correlation_id = event_id
    where correlation_id is null
  `.execute(database);
  await sql`
    alter table agent_events
    alter column causation_id set not null,
    alter column correlation_id set not null
  `.execute(database);
}

export async function down<Database>(database: Kysely<Database>): Promise<void> {
  await sql`
    alter table agent_events
    alter column causation_id drop not null,
    alter column correlation_id drop not null
  `.execute(database);
}
