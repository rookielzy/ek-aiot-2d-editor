import type { Kysely } from "kysely";

export async function up(database: Kysely<unknown>): Promise<void> {
  await database.schema
    .createTable("agent_commands")
    .addColumn("command_id", "varchar(255)", (column) => column.notNull())
    .addColumn("command_fingerprint", "varchar(64)", (column) => column.notNull())
    .addColumn("command_type", "varchar(64)", (column) => column.notNull())
    .addColumn("document_ref", "varchar(1024)", (column) => column.notNull())
    .addColumn("conversation_id", "varchar(255)", (column) => column.notNull())
    .addColumn("acceptance", "jsonb")
    .addColumn("created_at", "timestamptz", (column) => column.notNull())
    .addPrimaryKeyConstraint("agent_commands_primary", ["document_ref", "command_id"])
    .execute();

  await database.schema
    .createTable("agent_conversations")
    .addColumn("document_ref", "varchar(1024)", (column) => column.notNull())
    .addColumn("conversation_id", "varchar(255)", (column) => column.notNull())
    .addColumn("created_at", "timestamptz", (column) => column.notNull())
    .addPrimaryKeyConstraint("agent_conversations_primary", ["document_ref", "conversation_id"])
    .execute();

  await database.schema
    .createTable("agent_turns")
    .addColumn("turn_id", "varchar(255)", (column) => column.primaryKey())
    .addColumn("document_ref", "varchar(1024)", (column) => column.notNull())
    .addColumn("conversation_id", "varchar(255)", (column) => column.notNull())
    .addColumn("message_id", "varchar(255)", (column) => column.notNull().unique())
    .addColumn("status", "varchar(64)", (column) => column.notNull())
    .addColumn("created_at", "timestamptz", (column) => column.notNull())
    .addForeignKeyConstraint(
      "agent_turns_conversation_foreign",
      ["document_ref", "conversation_id"],
      "agent_conversations",
      ["document_ref", "conversation_id"],
      (constraint) => constraint.onDelete("cascade"),
    )
    .execute();

  await database.schema
    .createTable("agent_events")
    .addColumn("cursor", "bigint", (column) => column.generatedAlwaysAsIdentity().primaryKey())
    .addColumn("event_id", "varchar(255)", (column) => column.notNull().unique())
    .addColumn("event_type", "varchar(128)", (column) => column.notNull())
    .addColumn("document_ref", "varchar(1024)", (column) => column.notNull())
    .addColumn("conversation_id", "varchar(255)", (column) => column.notNull())
    .addColumn("turn_id", "varchar(255)")
    .addColumn("occurred_at", "timestamptz", (column) => column.notNull())
    .addColumn("causation_id", "varchar(255)")
    .addColumn("correlation_id", "varchar(255)")
    .addColumn("payload", "jsonb", (column) => column.notNull())
    .execute();

  await database.schema
    .createIndex("agent_events_document_cursor_index")
    .on("agent_events")
    .columns(["document_ref", "cursor"])
    .execute();
}

export async function down(database: Kysely<unknown>): Promise<void> {
  await database.schema.dropTable("agent_events").execute();
  await database.schema.dropTable("agent_turns").execute();
  await database.schema.dropTable("agent_conversations").execute();
  await database.schema.dropTable("agent_commands").execute();
}
