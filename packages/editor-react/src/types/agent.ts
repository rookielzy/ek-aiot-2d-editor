import type {
  AgentAffectedRef,
  AgentContextSummary,
  AgentDocumentDiffResult,
  AgentIssue,
  AgentToolRisk,
} from "@ek-aiot/2d-editor-agent";
import type { EditorDocument, EditorModeType, MaterialItem } from "@ek-aiot/2d-editor-core";

export type ReactEditorAgentRequestKind = "audit" | "proposal";

export type ReactEditorAgentStatus = "idle" | "loading" | "success" | "error";

export type ReactEditorAgentProposalStatus = "pending" | "applied" | "denied";

export interface ReactEditorAgentMaterialSummary {
  type: string;
  name: string;
  category: MaterialItem["category"];
  dimensions: {
    width: number;
    height: number;
  };
  renderType: MaterialItem["defaultVisual"]["renderType"];
}

export interface ReactEditorAgentRequestContext {
  document: EditorDocument;
  selectedNodeIds: readonly string[];
  materials: readonly ReactEditorAgentMaterialSummary[];
  mode: EditorModeType;
  runtimeDatasetVariableNames: readonly string[];
  requiredBindingKeys: readonly string[];
  summary: AgentContextSummary;
}

export interface ReactEditorAgentRequest {
  kind: ReactEditorAgentRequestKind;
  prompt?: string;
  context: ReactEditorAgentRequestContext;
}

export interface ReactEditorAgentToolCallSummary {
  id?: string;
  name: string;
  status?: "pending" | "success" | "error";
}

export interface ReactEditorAgentAuditResult {
  id?: string;
  status?: "ok" | "warning" | "error";
  summary?: string;
  issues: readonly AgentIssue[];
  toolCalls?: readonly ReactEditorAgentToolCallSummary[];
}

export interface ReactEditorAgentProposal {
  id: string;
  summary: string;
  rationale?: string;
  risk: AgentToolRisk;
  affected: readonly AgentAffectedRef[];
  affectedNodeIds?: readonly string[];
  diff?: AgentDocumentDiffResult;
  candidateDocument?: EditorDocument;
}

export type ReactEditorAgentResponse =
  | {
      kind: "audit";
      audit: ReactEditorAgentAuditResult;
    }
  | {
      kind: "proposal";
      proposal: ReactEditorAgentProposal;
    };

export interface ReactEditorAgentApprovalResponse {
  proposalId: string;
  approved: boolean;
  mode: EditorModeType;
  reason?: string;
  baselineHash?: string;
  candidateHash?: string;
}

export interface ReactEditorAgentRuntime {
  run: (request: ReactEditorAgentRequest) => Promise<ReactEditorAgentResponse>;
  respondToApproval?: (response: ReactEditorAgentApprovalResponse) => void | Promise<void>;
}

export interface ReactEditorAgentErrorEvent {
  message: string;
  kind?: ReactEditorAgentRequestKind | "approval" | "apply";
}

export interface ReactEditorAgentAuditCompleteEvent {
  audit: ReactEditorAgentAuditResult;
}

export interface ReactEditorAgentProposalAppliedEvent {
  proposalId: string;
  summary: string;
  risk: AgentToolRisk;
  diffSummary: AgentDocumentDiffResult["summary"];
}

export interface ReactEditorAgentProposalDeniedEvent {
  proposalId: string;
  reason?: string;
}

export interface ReactEditorAgentCandidateValidation {
  valid: boolean;
  error?: string;
}

export interface ReactEditorAgentPendingProposal extends ReactEditorAgentProposal {
  status: ReactEditorAgentProposalStatus;
  baselineDocument: EditorDocument;
  baselineHash: string;
  candidateHash?: string;
  candidateValidation: ReactEditorAgentCandidateValidation;
  diff: AgentDocumentDiffResult;
}

export interface ReactEditorAgentProposalApplyState {
  canApply: boolean;
  reason?: string;
}
