import {
  negotiateAgentProtocol,
  type AgentCapabilities,
  type AgentTransport,
} from "@ek-aiot/agent-protocol";

export interface AgentDocumentCommitRequest<TDocument = unknown> {
  documentRef: string;
  toolCallId: string;
  batchId: string;
  fencingToken: number;
  expectedRevision: number;
  beforeRevision: number;
  afterRevision: number;
  document: TDocument;
}

export interface AgentDocumentCommitResult {
  commitId: string;
  revision: number;
}

export interface DocumentCommitAdapter<TDocument = unknown> {
  commitAgentDocument(
    request: AgentDocumentCommitRequest<TDocument>,
  ): Promise<AgentDocumentCommitResult>;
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

export interface AgentClientConfig<TDocument = unknown> {
  documentRef: string;
  transport: AgentTransport;
  serverCapabilities: AgentCapabilities;
  documentCommitAdapter: DocumentCommitAdapter<TDocument>;
  onDiagnostic: AgentDiagnosticReceiver;
}

export interface AgentClientConfigInput<TDocument = unknown> {
  documentRef?: string;
  transport?: AgentTransport;
  serverCapabilities?: unknown;
  documentCommitAdapter?: DocumentCommitAdapter<TDocument>;
  onDiagnostic?: AgentDiagnosticReceiver;
}

export type ResolvedAgentClientConfig<TDocument = unknown> =
  | { enabled: true; config: AgentClientConfig<TDocument>; diagnostics: [] }
  | { enabled: false; diagnostics: AgentDiagnostic[] };

function diagnostic(code: AgentDiagnosticCode, message: string): AgentDiagnostic {
  return { code, severity: "error", message };
}

export function resolveAgentClientConfig<TDocument = unknown>(
  input: AgentClientConfigInput<TDocument> | null | undefined,
): ResolvedAgentClientConfig<TDocument> {
  if (input == null) return { enabled: false, diagnostics: [] };

  const diagnostics: AgentDiagnostic[] = [];
  let serverCapabilities: AgentCapabilities | undefined;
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
      serverCapabilities = negotiateAgentProtocol(input.serverCapabilities).serverCapabilities;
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

  if (diagnostics.length > 0 || serverCapabilities === undefined) {
    return { enabled: false, diagnostics };
  }

  return {
    enabled: true,
    config: {
      documentRef: input.documentRef as string,
      transport: input.transport as AgentTransport,
      serverCapabilities,
      documentCommitAdapter: input.documentCommitAdapter as DocumentCommitAdapter<TDocument>,
      onDiagnostic: input.onDiagnostic as AgentDiagnosticReceiver,
    },
    diagnostics: [],
  };
}
