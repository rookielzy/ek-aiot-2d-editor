import { readonly, ref, type DeepReadonly, type Ref } from "vue";

import {
  AGENT_PROTOCOL_VERSION,
  AGENT_TOOL_CATALOG_VERSION,
  parseAgentCapabilities,
  parseAgentStreamItem,
  type AgentEvent,
  type AgentEventSubscription,
} from "@ek-aiot/agent-protocol";

import type { AgentDiagnostic, EditorAgentConfig } from "./editorAgentConfig";

export type AgentTimelineItem =
  | { id: string; turnId?: string; kind: "user"; content: string }
  | { id: string; turnId?: string; kind: "reasoning"; content: string }
  | { id: string; turnId?: string; kind: "assistant"; content: string }
  | {
      id: string;
      turnId?: string;
      kind: "execution";
      name: string;
      summary: string;
      status: "running" | "completed" | "failed";
    };

export interface EditorAgentRuntimeState {
  status: "idle" | "connecting" | "ready" | "error" | "disposed";
  cursor?: string;
  timeline: AgentTimelineItem[];
}

export interface EditorAgentRuntime {
  readonly state: DeepReadonly<Ref<EditorAgentRuntimeState>>;
  start(): Promise<boolean>;
  sendMessage(content: string): Promise<boolean>;
  dispose(): void;
}

export interface CreateEditorAgentRuntimeOptions {
  config: EditorAgentConfig;
  createId?: () => string;
}

function defaultCreateId(): string {
  return globalThis.crypto.randomUUID();
}

export function createEditorAgentRuntime(
  options: CreateEditorAgentRuntimeOptions,
): EditorAgentRuntime {
  const state = ref<EditorAgentRuntimeState>({ status: "idle", timeline: [] });
  const seenEventIds = new Set<string>();
  const createId = options.createId ?? defaultCreateId;
  const conversationId = "conversation-default";
  const conversationCreateCommandId = "conversation-create-default";
  let subscription: AgentEventSubscription | undefined;
  let startPromise: Promise<boolean> | undefined;
  let disposed = false;

  function report(diagnostic: AgentDiagnostic): void {
    options.config.onDiagnostic(diagnostic);
  }

  function updateExecution(event: AgentEvent): void {
    if (
      event.eventType !== "tool_call.execution_started" &&
      event.eventType !== "tool_call.completed" &&
      event.eventType !== "tool_call.failed"
    ) {
      return;
    }
    const status =
      event.eventType === "tool_call.execution_started"
        ? "running"
        : event.eventType === "tool_call.completed"
          ? "completed"
          : "failed";
    const existingIndex = state.value.timeline.findIndex(
      (candidate) => candidate.kind === "execution" && candidate.id === event.payload.toolCallId,
    );
    const existing = state.value.timeline[existingIndex];
    const item: AgentTimelineItem = {
      id: event.payload.toolCallId,
      turnId: event.turnId ?? existing?.turnId,
      kind: "execution",
      name: event.payload.name,
      summary: event.payload.summary,
      status,
    };
    if (existingIndex === -1) {
      state.value.timeline.push(item);
    } else {
      state.value.timeline.splice(existingIndex, 1, item);
    }
  }

  function projectEvent(event: AgentEvent): void {
    if (event.eventType === "user_message.created") {
      state.value.timeline.push({
        id: event.payload.messageId,
        turnId: event.turnId,
        kind: "user",
        content: event.payload.content,
      });
      return;
    }
    if (event.eventType === "content_block.completed") {
      state.value.timeline.push({
        id: event.payload.blockId,
        turnId: event.turnId,
        kind: event.payload.kind,
        content: event.payload.text,
      });
      return;
    }
    updateExecution(event);
  }

  function onItem(value: unknown): void {
    if (disposed) return;
    let item;
    try {
      item = parseAgentStreamItem(value);
    } catch (error) {
      report({
        code: "invalid_stream_item",
        severity: "error",
        message: "Agent transport emitted an invalid stream item.",
        details: { cause: error instanceof Error ? error.message : String(error) },
      });
      return;
    }
    if (item.documentRef !== options.config.documentRef) {
      report({
        code: "mismatched_document_ref",
        severity: "error",
        message: "Agent stream item belongs to a different documentRef.",
        details: { receivedDocumentRef: item.documentRef },
      });
      return;
    }
    if (seenEventIds.has(item.eventId)) return;
    seenEventIds.add(item.eventId);
    projectEvent(item);
    state.value.cursor = item.cursor;
  }

  async function startOnce(): Promise<boolean> {
    state.value.status = "connecting";
    try {
      const negotiated = await options.config.transport.negotiateCapabilities({
        protocolVersion: AGENT_PROTOCOL_VERSION,
        toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
        capabilities: { rawReasoning: true },
      });
      parseAgentCapabilities(negotiated);
      if (disposed) return false;
      const conversationAcceptance = await options.config.transport.sendCommand({
        protocolVersion: AGENT_PROTOCOL_VERSION,
        commandId: conversationCreateCommandId,
        commandType: "conversation.create",
        documentRef: options.config.documentRef,
        conversationId,
        payload: {},
      });
      if (
        conversationAcceptance.status === "rejected" ||
        conversationAcceptance.outcome === "rejected"
      ) {
        report({
          code: "command_rejected",
          severity: "error",
          message: "Agent conversation could not be created.",
          details: { reason: conversationAcceptance.reason },
        });
        state.value.status = "error";
        return false;
      }
      if (disposed) return false;
      subscription = options.config.transport.subscribe(
        {
          documentRef: options.config.documentRef,
          afterCursor: state.value.cursor,
        },
        {
          onItem,
          onError: (error) => {
            if (disposed) return;
            state.value.status = "error";
            report({
              code: "transport_error",
              severity: "error",
              message: "Agent event subscription failed.",
              details: { cause: error instanceof Error ? error.message : String(error) },
            });
          },
        },
      );
      state.value.status = "ready";
      return true;
    } catch (error) {
      if (disposed) return false;
      state.value.status = "error";
      report({
        code: "capability_negotiation_failed",
        severity: "error",
        message: "Agent capability negotiation failed.",
        details: { cause: error instanceof Error ? error.message : String(error) },
      });
      return false;
    }
  }

  function start(): Promise<boolean> {
    if (disposed) return Promise.resolve(false);
    if (state.value.status === "ready") return Promise.resolve(true);
    if (startPromise) return startPromise;
    startPromise = startOnce().finally(() => {
      startPromise = undefined;
    });
    return startPromise;
  }

  async function sendMessage(content: string): Promise<boolean> {
    if (disposed || state.value.status !== "ready") {
      throw new Error("Agent runtime is not ready.");
    }
    const normalizedContent = content.trim();
    if (!normalizedContent) throw new Error("Agent message cannot be empty.");
    const acceptance = await options.config.transport.sendCommand({
      protocolVersion: AGENT_PROTOCOL_VERSION,
      commandId: createId(),
      commandType: "turn.start",
      documentRef: options.config.documentRef,
      conversationId,
      payload: { content: normalizedContent },
    });
    if (acceptance.status === "rejected" || acceptance.outcome === "rejected") {
      report({
        code: "command_rejected",
        severity: "error",
        message: "Agent command was rejected.",
        details: { reason: acceptance.reason },
      });
      return false;
    }
    return true;
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    subscription?.unsubscribe();
    subscription = undefined;
    seenEventIds.clear();
    state.value = { status: "disposed", timeline: [] };
  }

  return {
    state: readonly(state),
    start,
    sendMessage,
    dispose,
  };
}
