import type {
  AgentIssue,
  AgentProposalSummary,
  AgentToolMode,
  AgentToolRisk,
} from "@ek-aiot/2d-editor-agent";
import type { EditorDocument, EditorModeType, MaterialItem } from "@ek-aiot/2d-editor";

export type PlaygroundAgentRequestKind = "audit" | "propose" | "approval_response";

export type PlaygroundAgentRunStatus =
  | "idle"
  | "loading"
  | "thinking"
  | "streaming"
  | "success"
  | "error";

export type PlaygroundAgentApprovalStatus = "approved" | "denied";

export type PlaygroundAgentErrorCode =
  | "agent_not_configured"
  | "invalid_request"
  | "method_not_allowed"
  | "payload_too_large"
  | "model_error"
  | "tool_error";

export interface PlaygroundAgentMaterialSummary {
  type: string;
  name?: string;
  category?: MaterialItem["category"];
  renderType?: MaterialItem["defaultVisual"]["renderType"];
  defaultSize?: {
    width: number;
    height: number;
  };
}

export interface PlaygroundAgentCreationCatalogEntry {
  type: string;
  label: string;
  creationMode: "material_drag" | "point_path";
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

export interface PlaygroundAgentCreationCatalogSummary {
  total: number;
  items: readonly PlaygroundAgentCreationCatalogEntry[];
}

export interface PlaygroundAgentContextInput {
  document: EditorDocument;
  selectedNodeIds: string[];
  mode: EditorModeType | "unknown";
  materials: PlaygroundAgentMaterialSummary[];
  creationCatalog: PlaygroundAgentCreationCatalogSummary;
  runtimeDatasetPlaceholders: string[];
  runtimeDatasetVariableNames: string[];
  documentHash: string;
  documentRevision?: string;
}

export interface PlaygroundAgentRequestBase {
  requestId: string;
  context: PlaygroundAgentContextInput;
}

export interface PlaygroundAgentAuditRequest extends PlaygroundAgentRequestBase {
  kind: "audit";
  prompt: string;
}

export interface PlaygroundAgentProposeRequest extends PlaygroundAgentRequestBase {
  kind: "propose";
  prompt: string;
}

export interface PlaygroundAgentApprovalResponseRequest extends PlaygroundAgentRequestBase {
  kind: "approval_response";
  approval: {
    proposalId: string;
    status: PlaygroundAgentApprovalStatus;
    reason?: string;
  };
}

export type PlaygroundAgentRequest =
  | PlaygroundAgentAuditRequest
  | PlaygroundAgentProposeRequest
  | PlaygroundAgentApprovalResponseRequest;

export interface PlaygroundAgentPendingProposal {
  id: string;
  status: "pending";
  risk: AgentToolRisk;
  summary: AgentProposalSummary;
  candidateDocument?: EditorDocument;
  baseDocumentHash?: string;
}

export interface PlaygroundAgentToolCallTrace {
  name: string;
  mode?: AgentToolMode;
  status: "ok" | "error";
  elapsedMs?: number;
  proposalId?: string;
  errorSummary?: string;
}

export interface PlaygroundAgentSuccessResponse {
  ok: true;
  kind: PlaygroundAgentRequestKind;
  answer: string;
  auditRecordId: string;
  issues: AgentIssue[];
  proposal?: PlaygroundAgentPendingProposal;
  toolCalls: PlaygroundAgentToolCallTrace[];
}

export interface PlaygroundAgentErrorResponse {
  ok: false;
  error: {
    code: PlaygroundAgentErrorCode;
    message: string;
  };
  auditRecordId?: string;
}

export type PlaygroundAgentResponse = PlaygroundAgentSuccessResponse | PlaygroundAgentErrorResponse;

export type PlaygroundAgentStreamEvent =
  | {
      type: "status";
      status: Extract<PlaygroundAgentRunStatus, "thinking" | "streaming">;
      message: string;
    }
  | {
      type: "text_delta";
      text: string;
    }
  | {
      type: "reasoning_delta";
      text: string;
    }
  | {
      type: "tool_call";
      toolName: string;
    }
  | {
      type: "tool_result";
      toolName: string;
      status: PlaygroundAgentToolCallTrace["status"];
      errorSummary?: string;
    }
  | {
      type: "final";
      response: PlaygroundAgentSuccessResponse;
    }
  | {
      type: "error";
      response: PlaygroundAgentErrorResponse;
    };

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isPlaygroundAgentRequest(value: unknown): value is PlaygroundAgentRequest {
  if (!isRecord(value)) return false;
  if (value.kind !== "audit" && value.kind !== "propose" && value.kind !== "approval_response") {
    return false;
  }

  if (typeof value.requestId !== "string" || value.requestId.trim().length === 0) return false;
  if (!isRecord(value.context) || !isRecord(value.context.document)) return false;

  const context = value.context;
  const document = context.document as Partial<EditorDocument>;
  if (typeof document.schemaVersion !== "number" || !Array.isArray(document.nodes)) return false;
  if (!isRecord(document.canvas)) return false;
  if (!Array.isArray(context.selectedNodeIds)) return false;
  if (!Array.isArray(context.materials)) return false;
  if (!isRecord(context.creationCatalog) || !Array.isArray(context.creationCatalog.items)) {
    return false;
  }
  if (!Array.isArray(context.runtimeDatasetPlaceholders)) return false;
  if (!Array.isArray(context.runtimeDatasetVariableNames)) return false;
  if (typeof context.documentHash !== "string" || context.documentHash.length === 0) return false;

  if (value.kind === "approval_response") {
    return (
      isRecord(value.approval) &&
      typeof value.approval.proposalId === "string" &&
      (value.approval.status === "approved" || value.approval.status === "denied")
    );
  }

  return typeof value.prompt === "string" && value.prompt.trim().length > 0;
}

export function createAgentErrorResponse(
  code: PlaygroundAgentErrorCode,
  message: string,
  auditRecordId?: string,
): PlaygroundAgentErrorResponse {
  return {
    ok: false,
    error: { code, message },
    ...(auditRecordId ? { auditRecordId } : {}),
  };
}
