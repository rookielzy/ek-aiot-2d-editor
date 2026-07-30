import type { Kysely } from "kysely";

export async function up(database: Kysely<unknown>): Promise<void> {
  await database.schema
    .createTable("agent_content_blocks")
    .addColumn("block_id", "varchar(255)", (column) => column.notNull())
    .addColumn("attempt_id", "varchar(255)", (column) => column.notNull())
    .addColumn("document_ref", "varchar(1024)", (column) => column.notNull())
    .addColumn("conversation_id", "varchar(255)", (column) => column.notNull())
    .addColumn("turn_id", "varchar(255)", (column) =>
      column.notNull().references("agent_turns.turn_id").onDelete("cascade"),
    )
    .addColumn("kind", "varchar(32)", (column) => column.notNull())
    .addColumn("status", "varchar(32)", (column) => column.notNull())
    .addColumn("text", "text", (column) => column.notNull())
    .addColumn("created_at", "timestamptz", (column) => column.notNull())
    .addColumn("updated_at", "timestamptz", (column) => column.notNull())
    .addColumn("completed_at", "timestamptz")
    .addPrimaryKeyConstraint("agent_content_blocks_primary", ["block_id", "attempt_id"])
    .execute();

  await database.schema
    .createIndex("agent_content_blocks_document_status_index")
    .on("agent_content_blocks")
    .columns(["document_ref", "status"])
    .execute();
}

export async function down(database: Kysely<unknown>): Promise<void> {
  await database.schema.dropTable("agent_content_blocks").execute();
}
