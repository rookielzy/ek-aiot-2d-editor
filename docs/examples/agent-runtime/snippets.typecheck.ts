import type { IncomingMessage, ServerResponse } from "node:http";

import {
  agentRuntimeProtocolVersion,
  canvasIntentIrVersion,
  type AgentCanvasContext,
} from "@ek-aiot/2d-editor-agent-runtime/protocol";
import {
  createAgentHandler,
  createNodeAgentHandler,
  type AgentRequestPolicy,
} from "@ek-aiot/2d-editor-agent-runtime/server/node";
import { createViteAgentPlugin } from "@ek-aiot/2d-editor-agent-runtime/server/vite";
import {
  createDeepSeekAdapter,
  resolveDeepSeekServerConfig,
  type AgentProviderAdapter,
} from "@ek-aiot/2d-editor-agent-runtime/providers/deepseek";

const productionPolicy = {
  environment: "production",
  trustedHosts: ["editor.example.com"],
  trustedOrigins: ["https://editor.example.com"],
  authorizeRequest(request) {
    return request.headers.get("authorization") === "Bearer host-session-token";
  },
} satisfies AgentRequestPolicy;

const demoConfig = resolveDeepSeekServerConfig({
  env: {
    DEEPSEEK_API_KEY: "server-owned-placeholder",
    EK_AGENT_MODEL: "deepseek-v4-pro",
    EK_AGENT_BASE_URL: "https://api.deepseek.com",
    EK_AGENT_ENABLE_THINKING: "0",
  },
});

const deepseekProvider = createDeepSeekAdapter({ config: demoConfig });

const stubProvider = {
  async propose(input) {
    const safeContext: AgentCanvasContext = input.safeContext;
    void safeContext;
    return {
      timeline: [],
      candidateIntents: [],
      unresolved: [],
      errors: [],
    };
  },
} satisfies AgentProviderAdapter;

const productionHandler = createAgentHandler({
  provider: deepseekProvider,
  requestPolicy: productionPolicy,
});

const nodeHandler = createNodeAgentHandler(productionHandler);

async function handleNodeRequest(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  await nodeHandler(request, response);
}

const localVitePlugin = createViteAgentPlugin({
  handler: createAgentHandler({
    provider: stubProvider,
    requestPolicy: {
      environment: "development",
      trustedHosts: ["localhost", "127.0.0.1", "[::1]"],
      localDemo: {
        enabled: true,
        allowUnauthenticatedDev: true,
      },
    },
  }),
});

void handleNodeRequest;
void localVitePlugin;
void agentRuntimeProtocolVersion;
void canvasIntentIrVersion;
