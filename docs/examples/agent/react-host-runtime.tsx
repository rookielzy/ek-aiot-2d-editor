import { EditorMode } from "@ek-aiot/2d-editor-core";
import type {
  ReactEditorAgentRequest,
  ReactEditorAgentResponse,
  ReactEditorAgentRuntime,
  ReactEditorShellProps,
} from "@ek-aiot/2d-editor-react";

export const reactAgentRuntime: ReactEditorAgentRuntime = {
  async run(request: ReactEditorAgentRequest): Promise<ReactEditorAgentResponse> {
    const safeContext = request.context;

    void safeContext.document;
    void safeContext.selectedNodeIds;
    void safeContext.mode;
    void safeContext.materials;
    void safeContext.requiredBindingKeys;
    void safeContext.runtimeDatasetVariableNames;
    void safeContext.summary;

    if (request.kind === "proposal") {
      return {
        kind: "proposal",
        proposal: {
          id: "proposal-1",
          summary: "Review candidate editor changes before applying.",
          risk: "low",
          affected: [{ kind: "document", label: "Editor document" }],
        },
      };
    }

    return {
      kind: "audit",
      audit: {
        id: "audit-1",
        status: "ok",
        summary: "No issues found in this example.",
        issues: [],
      },
    };
  },

  async respondToApproval(response): Promise<void> {
    void response.proposalId;
    void response.approved;
    void response.mode;
    void response.baselineHash;
  },
};

export const reactShellProps: ReactEditorShellProps = {
  mode: EditorMode.EDIT,
  agentRuntime: reactAgentRuntime,
};
