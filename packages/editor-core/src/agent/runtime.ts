import type { AgentRuntimeProposeRequest, AgentRuntimeProposeResponse } from "./protocol";

export interface AgentRuntimeClient {
  propose(request: AgentRuntimeProposeRequest): Promise<AgentRuntimeProposeResponse>;
}
