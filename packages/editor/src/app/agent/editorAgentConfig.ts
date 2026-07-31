import {
  parseAgentCapabilities,
  type AgentCapabilities,
  type AgentTransport,
} from "@ek-aiot/agent-protocol";

import type { EditorDocument } from "../../types/schema";

export interface AgentDocumentCommitRequest {
  documentRef: string;
  toolCallId: string;
  batchId: string;
  fencingToken: number;
  expectedRevision: number;
  beforeRevision: number;
  afterRevision: number;
  document: EditorDocument;
}

export interface AgentDocumentCommitResult {
  commitId: string;
  revision: number;
}

export interface DocumentCommitAdapter {
  commitAgentDocument(request: AgentDocumentCommitRequest): Promise<AgentDocumentCommitResult>;
}

export type AgentDiagnosticCode =
  | "missing_document_ref"
  | "missing_transport"
  | "missing_server_capabilities"
  | "missing_document_commit_adapter"
  | "missing_diagnostic_receiver"
  | "incompatible_server_capabilities"
  | "capability_negotiation_failed"
  | "command_rejected"
  | "invalid_stream_item"
  | "mismatched_document_ref"
  | "editor_tool_execution_failed"
  | "transport_error";

export interface AgentDiagnostic {
  code: AgentDiagnosticCode;
  severity: "error";
  message: string;
  details?: Readonly<Record<string, unknown>>;
}

export type AgentDiagnosticReceiver = (diagnostic: AgentDiagnostic) => void;

export interface EditorAgentConfig {
  documentRef: string;
  transport: AgentTransport;
  serverCapabilities: AgentCapabilities;
  documentCommitAdapter: DocumentCommitAdapter;
  onDiagnostic: AgentDiagnosticReceiver;
}

export interface EditorAgentConfigInput {
  documentRef?: string;
  transport?: AgentTransport;
  serverCapabilities?: unknown;
  documentCommitAdapter?: DocumentCommitAdapter;
  onDiagnostic?: AgentDiagnosticReceiver;
}

export type ResolvedEditorAgentConfig =
  | { enabled: true; config: EditorAgentConfig; diagnostics: [] }
  | { enabled: false; diagnostics: AgentDiagnostic[] };

function diagnostic(code: AgentDiagnosticCode, message: string): AgentDiagnostic {
  return { code, severity: "error", message };
}

export function resolveEditorAgentConfig(
  input: EditorAgentConfigInput | null | undefined,
): ResolvedEditorAgentConfig {
  if (input == null) return { enabled: false, diagnostics: [] };

  const diagnostics: AgentDiagnostic[] = [];
  if (!input.documentRef?.trim()) {
    diagnostics.push(diagnostic("missing_document_ref", "Agent documentRef is required."));
  }
  if (!input.transport) {
    diagnostics.push(diagnostic("missing_transport", "Agent transport is required."));
  }
  if (input.serverCapabilities == null) {
    diagnostics.push(
      diagnostic("missing_server_capabilities", "Agent server capabilities are required."),
    );
  } else {
    try {
      parseAgentCapabilities(input.serverCapabilities);
    } catch (error) {
      diagnostics.push({
        ...diagnostic(
          "incompatible_server_capabilities",
          "Agent server capabilities are incompatible.",
        ),
        details: { cause: error instanceof Error ? error.message : String(error) },
      });
    }
  }
  if (!input.documentCommitAdapter) {
    diagnostics.push(
      diagnostic("missing_document_commit_adapter", "Agent document commit adapter is required."),
    );
  }
  if (!input.onDiagnostic) {
    diagnostics.push(
      diagnostic("missing_diagnostic_receiver", "Agent diagnostic receiver is required."),
    );
  }

  if (diagnostics.length > 0) return { enabled: false, diagnostics };

  return {
    enabled: true,
    config: {
      documentRef: input.documentRef as string,
      transport: input.transport as AgentTransport,
      serverCapabilities: parseAgentCapabilities(input.serverCapabilities),
      documentCommitAdapter: input.documentCommitAdapter as DocumentCommitAdapter,
      onDiagnostic: input.onDiagnostic as AgentDiagnosticReceiver,
    },
    diagnostics: [],
  };
}
