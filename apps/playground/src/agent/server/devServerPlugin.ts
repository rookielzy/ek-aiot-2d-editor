import { loadEnv, type Plugin, type ResolvedConfig } from "vite";
import {
  sendPlaygroundAgentNodeResponse,
  sendPlaygroundAgentStreamNodeResponse,
} from "./agentEndpoint";
import { summarizePlaygroundAgentModelEnv } from "./modelProvider";
import { createPlaygroundAgentRunOptions } from "./runOptions";

export function resolvePlaygroundAgentServerEnv(config: ResolvedConfig): NodeJS.ProcessEnv {
  return {
    ...loadEnv(config.mode, config.envDir, ""),
    ...process.env,
  };
}

export function playgroundAgentDevServerPlugin(): Plugin {
  let runOptions: ReturnType<typeof createPlaygroundAgentRunOptions> | undefined;
  let envSummary: ReturnType<typeof summarizePlaygroundAgentModelEnv> | undefined;

  return {
    name: "playground-agent-dev-server",
    configResolved(config) {
      const env = resolvePlaygroundAgentServerEnv(config);
      runOptions = createPlaygroundAgentRunOptions(env);
      envSummary = summarizePlaygroundAgentModelEnv(env);
      console.info("[playground-agent] dev server configured", envSummary);
    },
    configureServer(server) {
      server.middlewares.use("/api/agent/stream", (request, response) => {
        console.info("[playground-agent] POST /api/agent/stream", envSummary);
        void sendPlaygroundAgentStreamNodeResponse(request, response, { runOptions });
      });
      server.middlewares.use("/api/agent", (request, response) => {
        console.info("[playground-agent] POST /api/agent", envSummary);
        void sendPlaygroundAgentNodeResponse(request, response, { runOptions });
      });
    },
  };
}
