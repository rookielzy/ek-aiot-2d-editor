import { loadEnv, type Plugin, type ResolvedConfig } from "vite";
import {
  sendPlaygroundAgentNodeResponse,
  sendPlaygroundAgentStreamNodeResponse,
} from "./agentEndpoint";
import { createPlaygroundAgentRunOptions } from "./runOptions";

export function resolvePlaygroundAgentServerEnv(config: ResolvedConfig): NodeJS.ProcessEnv {
  return {
    ...loadEnv(config.mode, config.envDir, ""),
    ...process.env,
  };
}

export function playgroundAgentDevServerPlugin(): Plugin {
  let runOptions: ReturnType<typeof createPlaygroundAgentRunOptions> | undefined;

  return {
    name: "playground-agent-dev-server",
    configResolved(config) {
      runOptions = createPlaygroundAgentRunOptions(resolvePlaygroundAgentServerEnv(config));
    },
    configureServer(server) {
      server.middlewares.use("/api/agent/stream", (request, response) => {
        void sendPlaygroundAgentStreamNodeResponse(request, response, { runOptions });
      });
      server.middlewares.use("/api/agent", (request, response) => {
        void sendPlaygroundAgentNodeResponse(request, response, { runOptions });
      });
    },
  };
}
