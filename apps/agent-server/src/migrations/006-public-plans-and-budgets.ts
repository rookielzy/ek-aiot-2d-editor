import { sql, type Kysely } from "kysely";

export async function up(database: Kysely<unknown>): Promise<void> {
  await database.schema
    .alterTable("agent_turns")
    .addColumn("batch_id", "varchar(255)")
    .addColumn("budget_model_limit", "integer", (column) => column.notNull().defaultTo(24))
    .addColumn("budget_model_used", "integer", (column) => column.notNull().defaultTo(0))
    .addColumn("budget_tool_limit", "integer", (column) => column.notNull().defaultTo(60))
    .addColumn("budget_tool_used", "integer", (column) => column.notNull().defaultTo(0))
    .addColumn("budget_runtime_limit_ms", "integer", (column) =>
      column.notNull().defaultTo(600_000),
    )
    .addColumn("budget_runtime_used_ms", "integer", (column) => column.notNull().defaultTo(0))
    .addColumn("runtime_started_at", "timestamptz")
    .addColumn("pending_plan_tool_calls", "jsonb", (column) =>
      column.notNull().defaultTo(sql`'[]'::jsonb`),
    )
    .execute();

  await database.schema.alterTable("agent_events").addColumn("batch_id", "varchar(255)").execute();

  await database.schema
    .createTable("agent_plan_versions")
    .addColumn("plan_id", "varchar(255)", (column) => column.notNull())
    .addColumn("turn_id", "varchar(255)", (column) =>
      column.notNull().references("agent_turns.turn_id").onDelete("cascade"),
    )
    .addColumn("version", "integer", (column) => column.notNull())
    .addColumn("change", "varchar(32)", (column) => column.notNull())
    .addColumn("steps", "jsonb", (column) => column.notNull())
    .addColumn("created_at", "timestamptz", (column) => column.notNull())
    .addPrimaryKeyConstraint("agent_plan_versions_primary", ["plan_id", "version"])
    .execute();

  await database.schema
    .createTable("agent_plan_tool_calls")
    .addColumn("tool_call_id", "varchar(255)", (column) => column.primaryKey())
    .addColumn("turn_id", "varchar(255)", (column) =>
      column.notNull().references("agent_turns.turn_id").onDelete("cascade"),
    )
    .addColumn("name", "varchar(64)", (column) => column.notNull())
    .addColumn("arguments", "jsonb", (column) => column.notNull())
    .addColumn("plan_version", "integer", (column) => column.notNull())
    .addColumn("created_at", "timestamptz", (column) => column.notNull())
    .execute();
}

export async function down(database: Kysely<unknown>): Promise<void> {
  await database.schema.dropTable("agent_plan_tool_calls").execute();
  await database.schema.dropTable("agent_plan_versions").execute();
  await database.schema.alterTable("agent_events").dropColumn("batch_id").execute();
  await database.schema
    .alterTable("agent_turns")
    .dropColumn("runtime_started_at")
    .dropColumn("pending_plan_tool_calls")
    .dropColumn("budget_runtime_used_ms")
    .dropColumn("budget_runtime_limit_ms")
    .dropColumn("budget_tool_used")
    .dropColumn("budget_tool_limit")
    .dropColumn("budget_model_used")
    .dropColumn("budget_model_limit")
    .dropColumn("batch_id")
    .execute();
}
