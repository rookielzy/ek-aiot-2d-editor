import type { AgentPrincipalResolver } from "./server.js";

export const TRUSTED_AGENT_PRINCIPAL_HEADER = "x-authenticated-user-id";

export const resolveTrustedProxyAgentPrincipal: AgentPrincipalResolver = async (request) => {
  const principalId = request.headers[TRUSTED_AGENT_PRINCIPAL_HEADER];
  return typeof principalId === "string" ? { id: principalId } : undefined;
};
