import type { Plugin } from "vite";

import type { AgentHandler } from "./agentHandler";
import { createNodeAgentHandler } from "./nodeAgentHandler";

export const defaultViteAgentEndpoint = "/api/agent/propose";

export interface CreateViteAgentPluginOptions {
  /** The host-owned handler carries provider selection and request policy. */
  handler: AgentHandler;
  endpoint?: string;
}

function resolveEndpoint(endpoint: string | undefined): string {
  const value = endpoint ?? defaultViteAgentEndpoint;
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("?") ||
    value.includes("#")
  ) {
    throw new TypeError("The Vite agent endpoint must be an origin-relative pathname.");
  }
  return value;
}

function requestPathname(url: string | undefined): string | undefined {
  try {
    return new URL(url ?? "/", "http://localhost").pathname;
  } catch {
    return undefined;
  }
}

/**
 * Adds the explicit development-only endpoint. Production hosts use the Node adapter directly.
 */
export function createViteAgentPlugin(options: CreateViteAgentPluginOptions): Plugin {
  const endpoint = resolveEndpoint(options.endpoint);
  const nodeHandler = createNodeAgentHandler(options.handler);

  return {
    name: "ek-aiot-agent-runtime",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (requestPathname(request.url) !== endpoint) {
          next();
          return;
        }
        void nodeHandler(request, response);
      });
    },
  };
}
