import type { AgentCapabilityMap } from "../types";

export function createAgentCapabilityMap(): AgentCapabilityMap {
  return {
    readContext: true,
    readDocument: true,
    listNodes: true,
    validateDocument: true,
    collectRequiredBindingKeys: true,
    diffDocuments: true,
    describeChangeProposal: true,
    creationCatalog: true,
    liveApply: false,
    modelRuntime: false,
    mcpTransport: false,
  };
}
