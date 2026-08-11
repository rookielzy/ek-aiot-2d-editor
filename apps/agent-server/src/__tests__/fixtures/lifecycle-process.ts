import {
  createAgentServerLifecycle,
  installAgentServerSignalHandlers,
  type AgentServerShutdownResource,
} from "../../lifecycle.js";
import { createJsonOperationalLogger } from "../../operational-logger.js";

const logger = createJsonOperationalLogger();
const hangingResource = process.env.HANG_RESOURCE as AgentServerShutdownResource | undefined;
const closeResource = async (resource: AgentServerShutdownResource): Promise<void> => {
  if (hangingResource === resource) await new Promise<void>(() => undefined);
};
const lifecycle = createAgentServerLifecycle({
  stopAcceptingRequests: () => undefined,
  closeHttp: () => closeResource("http"),
  stopWorker: () => closeResource("worker"),
  closeDatabase: () => closeResource("database"),
  logger,
  shutdownTimeoutMs: 90,
});

installAgentServerSignalHandlers(process, lifecycle);
process.stdout.write(`${JSON.stringify({ fixture: "ready" })}\n`);
setInterval(() => undefined, 1_000);
