export { createAgentClient } from "./client";
export type {
  AgentClient,
  AgentClientSnapshot,
  AgentConversationSummary,
  AgentPendingApproval,
  AgentPendingClarification,
  AgentPartialTurnSummary,
  AgentPlanVersion,
  AgentTimelineItem,
  AgentTurnStatus,
  AgentTurnSummary,
  AgentWriteLeaseState,
  CreateAgentClientOptions,
} from "./client";

export { resolveAgentClientConfig } from "./config";
export type {
  AgentClientConfig,
  AgentClientConfigInput,
  AgentDiagnostic,
  AgentDiagnosticCode,
  AgentDiagnosticReceiver,
  AgentDocumentCommitRequest,
  AgentDocumentCommitResult,
  DocumentCommitAdapter,
  ResolvedAgentClientConfig,
} from "./config";

export {
  AGENT_TOOL_BASE_RISKS,
  createActionProposal,
  evaluateAgentToolRisk,
  isActionProposalCurrent,
} from "./risk-policy";
export type {
  AgentRiskAssessment,
  AgentRiskContext,
  AgentRiskDecision,
  AgentToolBaseRisk,
} from "./risk-policy";

export type {
  AgentClientToolExecutionContext,
  AgentClientToolPort,
  AgentHighlightCandidate,
} from "./tool-port";
