import type {
  EditorAgentApprovalResponseRequest,
  EditorAgentResponse,
  EditorAgentRuntime,
} from "@ek-aiot/2d-editor";

export const vueAgentRuntime: EditorAgentRuntime = {
  async run(request): Promise<EditorAgentResponse> {
    const safeContext = request.context;

    void safeContext.document;
    void safeContext.selectedNodeIds;
    void safeContext.mode;
    void safeContext.materials;
    void safeContext.requiredBindingKeys;
    void safeContext.runtimeDatasetPlaceholders;
    void safeContext.runtimeDatasetVariableNames;

    return {
      ok: true,
      kind: request.kind,
      answer: "Agent runtime received a safe editor request.",
      issues: [],
      toolCalls: [],
    };
  },

  async respondToApproval(request: EditorAgentApprovalResponseRequest): Promise<void> {
    void request.approval.proposalId;
    void request.approval.status;
    void request.context.documentHash;
  },
};

export const vueShellAgentProps = {
  agentRuntime: vueAgentRuntime,
};
