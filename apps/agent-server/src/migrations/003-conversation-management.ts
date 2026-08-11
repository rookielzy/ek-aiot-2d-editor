import { sql, type Kysely } from "kysely";

export async function up<Database>(database: Kysely<Database>): Promise<void> {
  await database.schema
    .alterTable("agent_conversations")
    .addColumn("title", "varchar(160)")
    .addColumn("title_source", "varchar(32)")
    .addColumn("state", "varchar(32)")
    .addColumn("last_used_at", "timestamptz")
    .addColumn("updated_at", "timestamptz")
    .addColumn("deleted_at", "timestamptz")
    .execute();
  await sql`
    update agent_conversations
    set title = '新会话',
        title_source = 'placeholder',
        state = 'active',
        last_used_at = created_at,
        updated_at = created_at
  `.execute(database);
  await sql`
    update agent_events
    set payload = jsonb_build_object('title', '新会话')
    where event_type = 'conversation.created'
      and not (payload ? 'title')
  `.execute(database);
  await sql`
    alter table agent_conversations
      alter column title_source set not null,
      alter column state set not null,
      alter column last_used_at set not null,
      alter column updated_at set not null,
      add constraint agent_conversations_title_source_check
        check (title_source in ('placeholder', 'generated', 'manual')),
      add constraint agent_conversations_state_check
        check (state in ('active', 'archived', 'deleted'))
  `.execute(database);
  await database.schema
    .createIndex("agent_conversations_document_state_recent_index")
    .on("agent_conversations")
    .columns(["document_ref", "state", "last_used_at"])
    .execute();
}

export async function down<Database>(database: Kysely<Database>): Promise<void> {
  await database.schema.dropIndex("agent_conversations_document_state_recent_index").execute();
  await sql`
    alter table agent_conversations
      drop constraint agent_conversations_title_source_check,
      drop constraint agent_conversations_state_check
  `.execute(database);
  await database.schema
    .alterTable("agent_conversations")
    .dropColumn("deleted_at")
    .dropColumn("updated_at")
    .dropColumn("last_used_at")
    .dropColumn("state")
    .dropColumn("title_source")
    .dropColumn("title")
    .execute();
}
