import { Migrator, type MigrationProvider } from "kysely/migration";
import type { Kysely } from "kysely";

import type { AgentDatabase } from "./database.js";
import * as initialMigration from "./migrations/001-initial.js";
import * as requireEventCorrelationMigration from "./migrations/002-require-event-correlation.js";

const migrationProvider: MigrationProvider = {
  async getMigrations() {
    return {
      "001_initial": initialMigration,
      "002_require_event_correlation": requireEventCorrelationMigration,
    };
  },
};

export async function migrateAgentDatabase(database: Kysely<AgentDatabase>): Promise<void> {
  const result = await new Migrator({
    db: database,
    provider: migrationProvider,
  }).migrateToLatest();
  if (result.error) throw result.error;
}
