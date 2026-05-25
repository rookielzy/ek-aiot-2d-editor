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

  async stream(request, options): Promise<EditorAgentResponse> {
    options?.onEvent?.({ type: "status", status: "thinking" });
    options?.onEvent?.({ type: "text_delta", text: "Agent runtime received " });
    options?.onEvent?.({ type: "text_delta", text: "a safe editor request." });
    options?.onEvent?.({ type: "tool_call", toolName: "validate_editor_document" });
    options?.onEvent?.({
      type: "tool_result",
      toolName: "validate_editor_document",
      status: "ok",
    });

    const response = {
      ok: true,
      kind: request.kind,
      answer: "Agent runtime received a safe editor request.",
      issues: [],
      toolCalls: [{ name: "validate_editor_document", status: "ok" }],
    } satisfies EditorAgentResponse;

    options?.onEvent?.({ type: "final", response });
    return response;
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
