import type { AgentEditorToolCall, AgentEditorToolResult } from "@ek-aiot/agent-protocol";

export interface AgentHighlightCandidate {
  candidateId: string;
  targetId: string;
  label: string;
}

export interface AgentClientToolExecutionContext {
  batchId?: string;
}

export interface AgentClientToolPort<TDocument = unknown> {
  execute(
    candidate: AgentEditorToolCall,
    context?: AgentClientToolExecutionContext,
  ): AgentEditorToolResult;
  getDocumentRevision?(): number;
  getDocumentNodeCount(): number;
  exportDocument?(): TDocument;
  restoreDocument?(document: TDocument): boolean;
  rollbackLatestBatchEntry?(batchId: string): boolean;
  canUndoBatch?(batchId: string): boolean;
  undoBatch?(batchId: string): boolean;
  clearHighlights(): void;
}
