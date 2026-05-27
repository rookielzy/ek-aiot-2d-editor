import type {
  AgentDocumentDiffRecord,
  AgentIssue,
  AgentIssueSeverity,
  AgentProposalSummary,
  AgentToolMode,
  AgentToolRisk,
} from "@ek-aiot/2d-editor-agent";

import type { EditorModeType } from "./interaction";
import type { EditorDocument, MaterialItem } from "./schema";

export type EditorAgentCreationMode = "material_drag" | "point_path";

export type EditorAgentIssue = AgentIssue;
export type EditorAgentIssueSeverity = AgentIssueSeverity;
export type EditorAgentToolRisk = AgentToolRisk;
export type EditorAgentDocumentDiffRecord = AgentDocumentDiffRecord;
export type EditorAgentProposalSummary = AgentProposalSummary;

export type EditorAgentRequestKind = "audit" | "propose" | "approval_response";
export type EditorAgentRunStatus =
  | "idle"
  | "loading"
  | "thinking"
  | "streaming"
  | "success"
  | "error";
export type EditorAgentProposalStatus = "pending" | "applied" | "denied";
export type EditorAgentApprovalStatus = "approved" | "denied";

export interface EditorAgentMaterialSummary {
  type: string;
  name?: string;
  category?: MaterialItem["category"];
  renderType?: MaterialItem["defaultVisual"]["renderType"];
  defaultSize?: {
    width: number;
    height: number;
  };
}

export interface EditorAgentCreationCatalogEntry {
  type: string;
  label: string;
  creationMode: EditorAgentCreationMode;
  renderType: MaterialItem["defaultVisual"]["renderType"];
  category?: MaterialItem["category"];
  defaultSize?: {
    width: number;
    height: number;
  };
  tools?: readonly string[];
  minPointCount?: number;
  requiredNodeFields?: readonly string[];
  geometryKind?: "pipe_path";
  proposalHint: string;
}

export interface EditorAgentCreationCatalogSummary {
  total: number;
  items: readonly EditorAgentCreationCatalogEntry[];
}

export interface EditorAgentContextInput {
  document: EditorDocument;
  selectedNodeIds: string[];
  mode: EditorModeType | "unknown";
  materials: EditorAgentMaterialSummary[];
  creationCatalog: EditorAgentCreationCatalogSummary;
  requiredBindingKeys: string[];
  runtimeDatasetPlaceholders: string[];
  runtimeDatasetVariableNames: string[];
  documentHash: string;
  documentRevision?: string;
}

export interface EditorAgentRequestBase {
  requestId: string;
  context: EditorAgentContextInput;
}

export interface EditorAgentAuditRequest extends EditorAgentRequestBase {
  kind: "audit";
  prompt: string;
}

export interface EditorAgentProposeRequest extends EditorAgentRequestBase {
  kind: "propose";
  prompt: string;
}

export interface EditorAgentApprovalResponseRequest extends EditorAgentRequestBase {
  kind: "approval_response";
  approval: {
    proposalId: string;
    status: EditorAgentApprovalStatus;
    reason?: string;
  };
}

export type EditorAgentRunRequest = EditorAgentAuditRequest | EditorAgentProposeRequest;

export type EditorAgentRequest =
  | EditorAgentAuditRequest
  | EditorAgentProposeRequest
  | EditorAgentApprovalResponseRequest;

export interface EditorAgentProposal {
  id: string;
  status?: EditorAgentProposalStatus;
  risk: AgentToolRisk;
  summary: AgentProposalSummary;
  candidateDocument?: EditorDocument;
  baseDocumentHash?: string;
}

export interface EditorAgentToolCallTrace {
  name: string;
  mode?: AgentToolMode;
  status: "ok" | "error";
  elapsedMs?: number;
  proposalId?: string;
  errorSummary?: string;
}

export interface EditorAgentSuccessResponse {
  ok: true;
  kind: EditorAgentRequestKind;
  answer?: string;
  auditRecordId?: string;
  issues: AgentIssue[];
  proposal?: EditorAgentProposal;
  toolCalls?: EditorAgentToolCallTrace[];
}

export interface EditorAgentErrorResponse {
  ok: false;
  error: {
    code: string;
    message: string;
  };
  auditRecordId?: string;
}

export type EditorAgentResponse = EditorAgentSuccessResponse | EditorAgentErrorResponse;

export type EditorAgentStreamEvent =
  | {
      type: "status";
      status: Extract<EditorAgentRunStatus, "thinking" | "streaming">;
      message?: string;
    }
  | {
      type: "text_delta";
      text: string;
    }
  | {
      type: "tool_call";
      toolName: string;
    }
  | {
      type: "tool_result";
      toolName: string;
      status: EditorAgentToolCallTrace["status"];
      errorSummary?: string;
    }
  | {
      type: "final";
      response: EditorAgentSuccessResponse;
    }
  | {
      type: "error";
      response: EditorAgentErrorResponse;
    };

export interface EditorAgentStreamOptions {
  onEvent?: (event: EditorAgentStreamEvent) => void;
}

export interface EditorAgentRuntime {
  run: (request: EditorAgentRequest) => Promise<EditorAgentResponse>;
  stream?: (
    request: EditorAgentRunRequest,
    options?: EditorAgentStreamOptions,
  ) => Promise<EditorAgentResponse>;
  respondToApproval?: (
    request: EditorAgentApprovalResponseRequest,
  ) => Promise<EditorAgentResponse | void>;
}

export interface EditorAgentError {
  code: string;
  message: string;
  auditRecordId?: string;
}

export interface EditorAgentProposalAppliedEvent {
  proposalId: string;
  status: "applied";
  documentHash: string;
  auditRecordId?: string;
}

export interface EditorAgentProposalDeniedEvent {
  proposalId: string;
  status: "denied";
  auditRecordId?: string;
}
