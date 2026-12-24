export { createAgentClient } from "./client";
export type {
  AgentClient,
  AgentClientSnapshot,
  AgentConversationSummary,
  AgentConversationSettingsCommandCapability,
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
  AgentHighlightRequest,
  EditorToolCanvasSettings,
  EditorToolCanvasUnderlay,
  EditorToolConnectionPort,
  EditorToolCommand,
  EditorToolCommandResult,
  EditorToolHistoryTarget,
  EditorToolMaterial,
  EditorToolMotionFieldsObservation,
  EditorToolMotionFieldsQuery,
  EditorToolMotionInspectObservation,
  EditorToolMotionPort,
  EditorToolMotionRuleObservation,
  EditorToolMotionRulesQuery,
  EditorToolMotionTemplatesObservation,
  EditorToolMotionTemplatesQuery,
  EditorToolNode,
  EditorToolPort,
  EditorToolSnapshot,
  EditorToolExecutorPort,
  EditorToolTopologicalConnection,
} from "./tool-port";
export {
  createEditorToolCanvasSettingsObservation,
  createEditorToolConnectionPortObservation,
  createEditorToolTopologicalConnectionObservation,
  projectAgentHighlightCandidates,
} from "./tool-port";

export { createEditorToolExecutor } from "./editor-tool-executor";
export type { CreateEditorToolExecutorOptions } from "./editor-tool-executor";
