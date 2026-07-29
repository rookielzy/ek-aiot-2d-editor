import { createBearerTokenAuthAdapter } from "./auth/bearer.js";
import { resolveAgentServerConfig } from "./config/startup.js";
import { createPlanningDiagnosticLogger } from "./observability/diagnostic-logger.js";
import { createLangSmithTraceSink } from "./observability/langsmith.js";
import { createDeepSeekPlanningModel } from "./providers/deepseek.js";
import { createLangChainDeepSeekTransport } from "./providers/langchain-deepseek.js";
import { createPlanningSessionService } from "./sessions/planning-session.js";
import { createAgentHttpServer } from "./transport/http-server.js";

async function main(): Promise<void> {
  const bearerToken = process.env.AGENT_SERVER_BEARER_TOKEN?.trim();
  const auth = bearerToken ? createBearerTokenAuthAdapter(bearerToken) : undefined;
  const config = resolveAgentServerConfig({ env: process.env, authConfigured: Boolean(auth) });
  const apiKey = process.env.DEEPSEEK_API_KEY?.trim();
  if (!apiKey) throw new Error("DEEPSEEK_API_KEY is required");

  const model = createDeepSeekPlanningModel({
    transport: createLangChainDeepSeekTransport({
      apiKey,
      baseUrl: process.env.DEEPSEEK_BASE_URL?.trim() || undefined,
    }),
  });
  const probeController = new AbortController();
  const probeTimeout = setTimeout(() => probeController.abort(), 20_000);
  const capabilities = await model
    .probeCapabilities(probeController.signal)
    .finally(() => clearTimeout(probeTimeout));
  if (!capabilities.toolCalls && !capabilities.jsonOutput) {
    throw new Error("DeepSeek supports neither plan tool calls nor JSON output");
  }

  const langSmithApiKey = process.env.LANGSMITH_API_KEY?.trim();
  const traceSink = langSmithApiKey
    ? createLangSmithTraceSink({
        apiKey: langSmithApiKey,
        apiUrl: process.env.LANGSMITH_ENDPOINT?.trim() || undefined,
        projectName: process.env.LANGSMITH_PROJECT?.trim() || "ek-aiot-2d-editor-agent",
        includePayloads: config.fullTraceEnabled,
      })
    : undefined;
  const sessions = createPlanningSessionService({
    model,
    idleTtlMs: config.idleTtlMs,
    traceSink,
    diagnosticLogger: config.diagnosticLogsEnabled
      ? createPlanningDiagnosticLogger({ includePayloads: config.fullTraceEnabled })
      : undefined,
  });
  const server = createAgentHttpServer({ sessions, auth });
  const cleanup = setInterval(
    () => {
      void sessions
        .expireIdleSessions()
        .catch((error: unknown) =>
          console.error(
            "Failed to expire Agent sessions",
            error instanceof Error ? error.message : error,
          ),
        );
    },
    Math.min(config.idleTtlMs, 60_000),
  );
  cleanup.unref();

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(config.port, config.host, () => resolve());
  });
  console.info(`Canvas Agent server listening on http://${config.host}:${config.port}`);

  const shutdown = () => {
    clearInterval(cleanup);
    server.close((error) => {
      if (error) {
        console.error(error);
        process.exitCode = 1;
      }
    });
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
