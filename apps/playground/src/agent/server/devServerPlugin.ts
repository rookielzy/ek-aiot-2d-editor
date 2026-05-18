import type { Plugin } from "vite";
import { sendPlaygroundAgentNodeResponse } from "./agentEndpoint";

export function playgroundAgentDevServerPlugin(): Plugin {
  return {
    name: "playground-agent-dev-server",
    configureServer(server) {
      server.middlewares.use("/api/agent", (request, response) => {
        void sendPlaygroundAgentNodeResponse(request, response);
      });
    },
  };
}
