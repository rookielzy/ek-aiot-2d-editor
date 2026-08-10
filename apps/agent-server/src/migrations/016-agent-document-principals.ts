import type { Kysely } from "kysely";

import type { AgentDatabase } from "../database.js";

export async function up(database: Kysely<AgentDatabase>): Promise<void> {
  await database.schema
    .createTable("agent_document_principals")
    .addColumn("document_ref", "varchar(1024)", (column) => column.primaryKey())
    .addColumn("principal_id", "varchar(255)", (column) => column.notNull())
    .addColumn("claimed_at", "timestamptz", (column) => column.notNull())
    .execute();
}

export async function down(database: Kysely<AgentDatabase>): Promise<void> {
  await database.schema.dropTable("agent_document_principals").execute();
}
