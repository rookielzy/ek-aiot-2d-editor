import { createPostgresAgentApplication } from "./application.js";
import { createAgentDatabase } from "./database.js";
import { migrateAgentDatabase } from "./migrate.js";
import { createAgentServer } from "./server.js";

const connectionString = process.env.DATABASE_URL?.trim();
if (!connectionString) throw new Error("DATABASE_URL is required.");

const port = Number(process.env.PORT ?? "5178");
if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}

const host = process.env.HOST?.trim() || "127.0.0.1";
const database = createAgentDatabase(connectionString);
await migrateAgentDatabase(database);
const server = createAgentServer({
  application: createPostgresAgentApplication(database),
});

const close = async (): Promise<void> => {
  await server.close();
  await database.destroy();
};
process.once("SIGINT", () => void close());
process.once("SIGTERM", () => void close());

await server.listen({ host, port });
