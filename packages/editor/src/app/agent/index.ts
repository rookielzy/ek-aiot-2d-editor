export { resolveEditorAgentConfig } from "./editorAgentConfig";
export type {
  AgentDiagnostic,
  AgentDiagnosticCode,
  AgentDiagnosticReceiver,
  AgentDocumentCommitRequest,
  AgentDocumentCommitResult,
  DocumentCommitAdapter,
  EditorAgentConfig,
  EditorAgentConfigInput,
  ResolvedEditorAgentConfig,
} from "./editorAgentConfig";

export { createEditorAgentRuntime } from "./editorAgentRuntime";
export {
  AGENT_TOOL_BASE_RISKS,
  createActionProposal,
  evaluateAgentToolRisk,
  isActionProposalCurrent,
} from "./riskPolicy";
export type {
  AgentRiskAssessment,
  AgentRiskContext,
  AgentRiskDecision,
  AgentToolBaseRisk,
} from "./riskPolicy";
export type {
  AgentConversationSummary,
  AgentPendingClarification,
  AgentTimelineItem,
  AgentPlanVersion,
  CreateEditorAgentRuntimeOptions,
  EditorAgentRuntime,
  EditorAgentRuntimeState,
  EditorWriteLeaseState,
} from "./editorAgentRuntime";

export { createEditorToolExecutor, createVueEditorToolPort } from "./editorToolExecutor";
export type {
  AgentHighlightCandidate,
  AgentHighlightPort,
  AgentHighlightRequest,
  CreateEditorToolPortOptions,
  CreateEditorToolExecutorOptions,
  EditorToolExecutor,
} from "./editorToolExecutor";
