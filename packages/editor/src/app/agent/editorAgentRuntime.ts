import { readonly, shallowRef, type DeepReadonly, type Ref } from "vue";

import {
  createAgentClient,
  type AgentClient,
  type AgentClientSnapshot,
  type AgentWriteLeaseState,
  type CreateAgentClientOptions,
} from "@ek-aiot/2d-editor-agent";

import type { EditorDocument } from "../../types/schema";
import type { EditorAgentConfig } from "./editorAgentConfig";
import type { EditorToolExecutor } from "./editorToolExecutor";

export type {
  AgentConversationSummary,
  AgentPendingApproval,
  AgentPendingClarification,
  AgentPartialTurnSummary,
  AgentPlanVersion,
  AgentTimelineItem,
  AgentTurnStatus,
  AgentTurnSummary,
} from "@ek-aiot/2d-editor-agent";

export type EditorAgentRuntimeState = AgentClientSnapshot;
export type EditorWriteLeaseState = AgentWriteLeaseState;

export interface EditorAgentRuntime extends AgentClient {
  readonly state: DeepReadonly<Ref<EditorAgentRuntimeState>>;
}

export interface CreateEditorAgentRuntimeOptions extends Omit<
  CreateAgentClientOptions<EditorDocument>,
  "config" | "toolPort"
> {
  config: EditorAgentConfig;
  editorTools?: EditorToolExecutor;
}

export function createEditorAgentRuntime(
  options: CreateEditorAgentRuntimeOptions,
): EditorAgentRuntime {
  const client = createAgentClient<EditorDocument>({
    ...options,
    toolPort: options.editorTools,
  });
  const state = shallowRef<EditorAgentRuntimeState>(client.getSnapshot());
  const unsubscribe = client.subscribe(() => {
    state.value = client.getSnapshot();
  });
  let disposed = false;

  return {
    ...client,
    state: readonly(state),
    dispose: () => {
      if (disposed) return;
      disposed = true;
      client.dispose();
      unsubscribe();
    },
  };
}
