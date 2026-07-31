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

export { createEditorToolExecutor } from "./editorToolExecutor";
export type {
  AgentHighlightCandidate,
  AgentHighlightPort,
  AgentHighlightRequest,
  CreateEditorToolExecutorOptions,
  EditorToolExecutor,
} from "./editorToolExecutor";
