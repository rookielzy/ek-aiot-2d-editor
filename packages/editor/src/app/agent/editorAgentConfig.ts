import {
  resolveAgentClientConfig,
  type AgentClientConfig,
  type AgentClientConfigInput,
  type AgentDocumentCommitRequest as SharedAgentDocumentCommitRequest,
  type DocumentCommitAdapter as SharedDocumentCommitAdapter,
  type ResolvedAgentClientConfig,
} from "@ek-aiot/2d-editor-agent";

import type { EditorDocument } from "../../types/schema";

export type AgentDocumentCommitRequest = SharedAgentDocumentCommitRequest<EditorDocument>;
export type DocumentCommitAdapter = SharedDocumentCommitAdapter<EditorDocument>;
export type EditorAgentConfig = AgentClientConfig<EditorDocument>;
export type EditorAgentConfigInput = AgentClientConfigInput<EditorDocument>;
export type ResolvedEditorAgentConfig = ResolvedAgentClientConfig<EditorDocument>;

export type {
  AgentDiagnostic,
  AgentDiagnosticCode,
  AgentDiagnosticReceiver,
  AgentDocumentCommitResult,
} from "@ek-aiot/2d-editor-agent";

export function resolveEditorAgentConfig(
  input: EditorAgentConfigInput | null | undefined,
): ResolvedEditorAgentConfig {
  return resolveAgentClientConfig(input);
}
