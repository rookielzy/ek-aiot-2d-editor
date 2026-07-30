import { PgBoss } from "pg-boss";

import { createPostgresAgentApplication } from "./application.js";
import { createAgentDatabase } from "./database.js";
import { migrateAgentDatabase } from "./migrate.js";
import { createAgentServer } from "./server.js";
import {
  createPgBossTurnWakeupPublisher,
  ensureTurnWakeupQueue,
  startPgBossTurnWorker,
} from "./turn-wakeup-queue.js";
import { createFakeAgentModel, createTurnWorker } from "./turn-worker.js";

const connectionString = process.env.DATABASE_URL?.trim();
if (!connectionString) throw new Error("DATABASE_URL is required.");

const port = Number(process.env.PORT ?? "5178");
if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}

const host = process.env.HOST?.trim() || "127.0.0.1";
const database = createAgentDatabase(connectionString);
await migrateAgentDatabase(database);
const boss = new PgBoss(connectionString);
boss.on("error", (error) => console.error(error));
await boss.start();
await ensureTurnWakeupQueue(boss);
const turnWakeupPublisher = createPgBossTurnWakeupPublisher(boss);
const model = createFakeAgentModel(async ({ userMessage }, stream) => {
  const reasoning = "Process the persisted user message and produce a development reply.";
  const reply = `Received: ${userMessage}`;
  await stream.emit({ kind: "reasoning", text: reasoning });
  await stream.emit({ kind: "assistant", text: reply });
  return { status: "completed", reasoning, reply };
});
const turnWorker = createTurnWorker(database, model);
await startPgBossTurnWorker(boss, turnWorker);
const server = createAgentServer({
  application: createPostgresAgentApplication(database, {
    turnWakeupPublisher,
    turnInterrupter: turnWorker,
  }),
});

const close = async (): Promise<void> => {
  await server.close();
  await boss.stop({ graceful: true, timeout: 10_000 });
  await database.destroy();
};
process.once("SIGINT", () => void close());
process.once("SIGTERM", () => void close());

await server.listen({ host, port });
