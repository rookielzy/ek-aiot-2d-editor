import { PgBoss } from "pg-boss";
import { sql } from "kysely";

import { createPostgresAgentApplication } from "./application.js";
import { createAgentDatabase } from "./database.js";
import { createAgentServerHealth } from "./health.js";
import { createAgentServerLifecycle, installAgentServerSignalHandlers } from "./lifecycle.js";
import { migrateAgentDatabase } from "./migrate.js";
import { createAgentModelFromEnvironment } from "./model-config.js";
import {
  createJsonOperationalLogger,
  errorName,
  type OperationalLogger,
} from "./operational-logger.js";
import { withOperationalModelLogging } from "./operational-model.js";
import { resolveTrustedProxyAgentPrincipal } from "./request-principal.js";
import {
  ensureAgentRetentionQueue,
  runAgentRetentionCleanup,
  scheduleAgentRetentionCleanup,
  startPgBossAgentRetentionWorker,
} from "./retention.js";
import { createAgentServer, type AgentServerApplication } from "./server.js";
import {
  createPgBossTurnWakeupPublisher,
  ensureTurnWakeupQueue,
  recoverActiveTurnWakeups,
  startPgBossTurnWorker,
} from "./turn-wakeup-queue.js";
import { createTurnWorker } from "./turn-worker.js";

const DEFAULT_SHUTDOWN_TIMEOUT_MS = 30_000;

function requiredConnectionString(): string {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) throw new Error("DATABASE_URL is required.");
  return connectionString;
}

function positiveIntegerEnvironment(name: string, fallback: number): number {
  const value = Number(process.env[name] ?? String(fallback));
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive safe integer.`);
  }
  return value;
}

function serverPort(): number {
  const port = positiveIntegerEnvironment("PORT", 5_178);
  if (port > 65_535) throw new Error("PORT must be no greater than 65535.");
  return port;
}

async function runAgentServer(logger: OperationalLogger): Promise<void> {
  logger.info({ event: "lifecycle.starting" });
  const connectionString = requiredConnectionString();
  const port = serverPort();
  const host = process.env.HOST?.trim() || "127.0.0.1";
  const shutdownTimeoutMs = positiveIntegerEnvironment(
    "AGENT_SERVER_SHUTDOWN_TIMEOUT_MS",
    DEFAULT_SHUTDOWN_TIMEOUT_MS,
  );
  if (shutdownTimeoutMs < 3) {
    throw new Error("AGENT_SERVER_SHUTDOWN_TIMEOUT_MS must be at least 3 milliseconds.");
  }
  const workerStopTimeoutMs = Math.floor(shutdownTimeoutMs / 3);
  const databaseConnectionTimeoutMs = positiveIntegerEnvironment(
    "AGENT_SERVER_DATABASE_CONNECTION_TIMEOUT_MS",
    5_000,
  );
  let database: ReturnType<typeof createAgentDatabase> | undefined;
  let boss: PgBoss | undefined;
  let server: ReturnType<typeof createAgentServer> | undefined;
  let health: ReturnType<typeof createAgentServerHealth> | undefined;
  let httpClosePromise: Promise<void> | undefined;
  const startHttpClose = (): Promise<void> => {
    if (httpClosePromise) return httpClosePromise;
    try {
      httpClosePromise = server?.close() ?? Promise.resolve();
    } catch (error) {
      httpClosePromise = Promise.reject(error);
    }
    return httpClosePromise;
  };
  const lifecycle = createAgentServerLifecycle({
    stopAcceptingRequests: () => {
      health?.beginShutdown();
      void startHttpClose();
    },
    closeHttp: startHttpClose,
    stopWorker: () =>
      boss?.stop({ graceful: true, timeout: workerStopTimeoutMs }) ?? Promise.resolve(),
    closeDatabase: () => database?.destroy() ?? Promise.resolve(),
    logger,
    shutdownTimeoutMs,
  });

  try {
    const baseModel = createAgentModelFromEnvironment(process.env);
    database = createAgentDatabase(connectionString, {
      connectionTimeoutMs: databaseConnectionTimeoutMs,
    });
    health = createAgentServerHealth(async () => {
      await sql`select 1`.execute(database!);
    });
    await migrateAgentDatabase(database);
    health.markMigrationsComplete();

    boss = new PgBoss(connectionString);
    boss.on("error", (error) => {
      logger.error({
        event: "dependency.error",
        dependency: "pg_boss",
        errorName: errorName(error),
      });
    });
    await boss.start();
    await ensureTurnWakeupQueue(boss);
    await ensureAgentRetentionQueue(boss);
    await scheduleAgentRetentionCleanup(boss);
    const turnWakeupPublisher = createPgBossTurnWakeupPublisher(boss, logger);
    await recoverActiveTurnWakeups(database, turnWakeupPublisher, logger);
    const model = withOperationalModelLogging(baseModel, logger);
    const turnWorker = createTurnWorker(database, model);
    const application: AgentServerApplication = createPostgresAgentApplication(database, {
      turnWakeupPublisher,
      turnInterrupter: turnWorker,
    });
    server = createAgentServer({
      application,
      health,
      logger,
      resolvePrincipal: resolveTrustedProxyAgentPrincipal,
    });
    installAgentServerSignalHandlers(process, lifecycle);

    await startPgBossTurnWorker(boss, turnWorker, logger);
    await startPgBossAgentRetentionWorker(
      boss,
      { run: () => runAgentRetentionCleanup(database!) },
      logger,
    );
    await server.listen({ host, port });
    health.markLive();
    logger.info({ event: "lifecycle.started", host, port });
  } catch (error) {
    await lifecycle.shutdown("startup_failure");
    throw error;
  }
}

const logger = createJsonOperationalLogger();

await runAgentServer(logger).catch((error: unknown) => {
  logger.error({ event: "lifecycle.startup_failed", errorName: errorName(error) });
  process.exitCode = 1;
});
