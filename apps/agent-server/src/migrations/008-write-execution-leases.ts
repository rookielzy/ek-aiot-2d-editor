import { sql, type Kysely } from "kysely";

export async function up(database: Kysely<unknown>): Promise<void> {
  await database.schema
    .createTable("agent_write_leases")
    .addColumn("document_ref", "varchar(255)", (column) => column.primaryKey())
    .addColumn("owner_id", "varchar(255)")
    .addColumn("owner_conversation_id", "varchar(255)")
    .addColumn("fencing_token", "bigint", (column) => column.notNull().defaultTo(0))
    .addColumn("expires_at", "timestamptz")
    .addColumn("renewed_at", "timestamptz")
    .addColumn("updated_at", "timestamptz", (column) =>
      column.notNull().defaultTo(sql`CURRENT_TIMESTAMP`),
    )
    .addCheckConstraint("agent_write_leases_fencing_token_check", sql`fencing_token >= 0`)
    .addCheckConstraint(
      "agent_write_leases_owner_state_check",
      sql`(
        owner_id is null
        and owner_conversation_id is null
        and expires_at is null
        and renewed_at is null
      ) or (
        owner_id is not null
        and owner_conversation_id is not null
        and expires_at is not null
        and renewed_at is not null
      )`,
    )
    .execute();
}

export async function down(database: Kysely<unknown>): Promise<void> {
  await database.schema.dropTable("agent_write_leases").execute();
}
