import { describe, expect, it, vi } from "vitest";

import {
  AGENT_PROTOCOL_VERSION,
  AGENT_TOOL_CATALOG_VERSION,
  type AgentCapabilities,
  type AgentCommand,
  type AgentCommandAcceptance,
  type AgentEventSubscriber,
  type AgentEventSubscriptionRequest,
  type AgentTransport,
} from "@ek-aiot/agent-protocol";

import {
  createEditorAgentRuntime,
  resolveEditorAgentConfig,
  type EditorAgentConfig,
} from "../app/agent";

const compatibleCapabilities: AgentCapabilities = {
  protocolVersion: AGENT_PROTOCOL_VERSION,
  toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
  capabilities: { rawReasoning: true },
};

class FakeAgentTransport implements AgentTransport {
  readonly commands: AgentCommand[] = [];
  readonly durableItems: unknown[] = [];
  acceptance: AgentCommandAcceptance = { status: "accepted" };
  readonly subscriptions: Array<{
    request: AgentEventSubscriptionRequest;
    subscriber: AgentEventSubscriber;
    unsubscribed: boolean;
  }> = [];
  private eventSequence = 0;

  readonly negotiateCapabilities = vi.fn(
    async (): Promise<AgentCapabilities> => Promise.resolve(compatibleCapabilities),
  );

  async sendCommand(command: AgentCommand): Promise<AgentCommandAcceptance> {
    this.commands.push(command);
    if (command.commandType.startsWith("conversation.")) {
      const eventType =
        command.commandType === "conversation.create"
          ? "conversation.created"
          : command.commandType === "conversation.select"
            ? "conversation.selected"
            : command.commandType === "conversation.rename"
              ? "conversation.title_updated"
              : command.commandType === "conversation.archive"
                ? "conversation.archived"
                : command.commandType === "conversation.restore"
                  ? "conversation.restored"
                  : "conversation.deleted";
      const payload =
        command.commandType === "conversation.create"
          ? { title: "新会话" }
          : command.commandType === "conversation.rename"
            ? { title: command.payload.title.trim() }
            : {};
      this.emit(
        createEvent(
          `management-${++this.eventSequence}`,
          `cursor-${this.eventSequence}`,
          eventType,
          payload,
          command.documentRef,
          command.conversationId,
        ),
      );
      if (command.commandType === "conversation.create") {
        this.emit(
          createEvent(
            `management-${++this.eventSequence}`,
            `cursor-${this.eventSequence}`,
            "conversation.selected",
            {},
            command.documentRef,
            command.conversationId,
          ),
        );
      }
      return { status: "accepted", conversationId: command.conversationId };
    }
    return this.acceptance;
  }

  subscribe(request: AgentEventSubscriptionRequest, subscriber: AgentEventSubscriber) {
    const record = { request, subscriber, unsubscribed: false };
    this.subscriptions.push(record);
    for (const item of this.durableItems) subscriber.onItem(item);
    subscriber.onCaughtUp?.();
    return {
      unsubscribe: () => {
        record.unsubscribed = true;
      },
    };
  }

  emit(item: unknown): void {
    this.durableItems.push(item);
    this.emitLive(item);
  }

  emitLive(item: unknown): void {
    for (const subscription of this.subscriptions) {
      if (!subscription.unsubscribed) subscription.subscriber.onItem(item);
    }
  }
}

function createCompleteConfig(
  transport: AgentTransport,
  documentRef = "document-1",
): EditorAgentConfig {
  return {
    documentRef,
    transport,
    serverCapabilities: compatibleCapabilities,
    documentCommitAdapter: {
      commitAgentDocument: vi.fn(),
    },
    onDiagnostic: vi.fn(),
  };
}

function createEvent(
  eventId: string,
  cursor: string,
  eventType: string,
  payload: object,
  documentRef = "document-1",
  conversationId = "conversation-1",
): unknown {
  return {
    streamItemType: "event",
    protocolVersion: 1,
    eventId,
    cursor,
    eventType,
    documentRef,
    conversationId,
    turnId: "turn-1",
    occurredAt: "2026-07-30T08:00:00.000Z",
    causationId: "command-1",
    correlationId: "turn-1",
    payload,
  };
}

describe("editor Agent runtime", () => {
  it("restores the most recently selected available conversation after refresh", async () => {
    const transport = new FakeAgentTransport();
    transport.durableItems.push(
      createEvent("event-1", "cursor-1", "conversation.created", { title: "会话一" }),
      createEvent("event-2", "cursor-2", "conversation.selected", {}),
      createEvent(
        "event-3",
        "cursor-3",
        "conversation.created",
        { title: "会话二" },
        "document-1",
        "conversation-2",
      ),
      createEvent(
        "event-4",
        "cursor-4",
        "conversation.selected",
        {},
        "document-1",
        "conversation-2",
      ),
      createEvent(
        "event-5",
        "cursor-5",
        "conversation.archived",
        {},
        "document-1",
        "conversation-2",
      ),
    );

    const runtime = createEditorAgentRuntime({ config: createCompleteConfig(transport) });
    await runtime.start();

    expect(runtime.state.value.activeConversationId).toBe("conversation-1");
    expect(runtime.state.value.conversations).toEqual([
      expect.objectContaining({ id: "conversation-1", title: "会话一", status: "active" }),
      expect.objectContaining({ id: "conversation-2", title: "会话二", status: "archived" }),
    ]);
    expect(transport.commands).toEqual([]);
  });

  it("creates, renames, archives, restores, switches, and deletes conversations", async () => {
    let sequence = 0;
    const transport = new FakeAgentTransport();
    const runtime = createEditorAgentRuntime({
      config: createCompleteConfig(transport),
      createId: () => `id-${++sequence}`,
    });

    await runtime.start();
    const firstId = runtime.state.value.activeConversationId as string;
    await runtime.renameConversation(firstId, "冷站布局");
    const secondId = await runtime.createConversation();
    await runtime.archiveConversation(firstId);
    await runtime.restoreConversation(firstId);
    await runtime.selectConversation(firstId);
    await runtime.deleteConversation(secondId);

    expect(runtime.state.value.activeConversationId).toBe(firstId);
    expect(runtime.state.value.conversations).toEqual([
      expect.objectContaining({ id: firstId, title: "冷站布局", status: "active" }),
    ]);
    expect(transport.commands.map((command) => command.commandType)).toEqual([
      "conversation.create",
      "conversation.rename",
      "conversation.create",
      "conversation.archive",
      "conversation.restore",
      "conversation.select",
      "conversation.delete",
    ]);
  });

  it("keeps each conversation timeline isolated when switching", async () => {
    const transport = new FakeAgentTransport();
    transport.durableItems.push(
      createEvent("event-1", "cursor-1", "conversation.created", { title: "会话一" }),
      createEvent("event-2", "cursor-2", "conversation.selected", {}),
      createEvent("event-3", "cursor-3", "user_message.created", {
        messageId: "message-1",
        content: "会话一内容",
      }),
      createEvent(
        "event-4",
        "cursor-4",
        "conversation.created",
        { title: "会话二" },
        "document-1",
        "conversation-2",
      ),
      createEvent(
        "event-5",
        "cursor-5",
        "conversation.selected",
        {},
        "document-1",
        "conversation-2",
      ),
      createEvent(
        "event-6",
        "cursor-6",
        "user_message.created",
        { messageId: "message-2", content: "会话二内容" },
        "document-1",
        "conversation-2",
      ),
    );
    const runtime = createEditorAgentRuntime({ config: createCompleteConfig(transport) });
    await runtime.start();

    expect(runtime.state.value.timeline[0]).toMatchObject({ content: "会话二内容" });
    await runtime.selectConversation("conversation-1");
    expect(runtime.state.value.timeline[0]).toMatchObject({ content: "会话一内容" });
  });

  it("rebuilds the same durable timeline after the runtime is refreshed", async () => {
    const transport = new FakeAgentTransport();
    const first = createEditorAgentRuntime({ config: createCompleteConfig(transport) });
    await first.start();
    transport.emit(
      createEvent(
        "event-1",
        "1",
        "user_message.created",
        {
          messageId: "message-1",
          content: "刷新后仍然存在",
        },
        "document-1",
        "conversation-default",
      ),
    );
    transport.emit(
      createEvent(
        "event-2",
        "2",
        "content_block.completed",
        {
          blockId: "turn-1:assistant",
          attemptId: "attempt-1",
          kind: "assistant",
          text: "刷新后从完整内容块恢复",
        },
        "document-1",
        "conversation-default",
      ),
    );
    expect(first.state.value.timeline).toHaveLength(2);
    first.dispose();

    const refreshed = createEditorAgentRuntime({ config: createCompleteConfig(transport) });
    await refreshed.start();

    expect(refreshed.state.value.timeline).toEqual([
      {
        id: "message-1",
        turnId: "turn-1",
        kind: "user",
        content: "刷新后仍然存在",
      },
      {
        id: "turn-1:assistant",
        turnId: "turn-1",
        kind: "assistant",
        content: "刷新后从完整内容块恢复",
      },
    ]);
    expect(refreshed.state.value.cursor).toBe("2");
  });

  it("projects one Fake Transport turn into an auditable timeline", async () => {
    const transport = new FakeAgentTransport();
    const runtime = createEditorAgentRuntime({
      config: createCompleteConfig(transport),
      createId: () => "command-1",
    });

    await runtime.start();
    await runtime.sendMessage("把标题改成设备总览");

    transport.emit(
      createEvent(
        "event-1",
        "cursor-1",
        "user_message.created",
        {
          messageId: "message-1",
          content: "把标题改成设备总览",
        },
        "document-1",
        "conversation-default",
      ),
    );
    transport.emit(
      createEvent(
        "event-2",
        "cursor-2",
        "content_block.completed",
        {
          blockId: "reasoning-1",
          attemptId: "attempt-1",
          kind: "reasoning",
          text: "先定位标题节点，再检查文本修改范围。",
        },
        "document-1",
        "conversation-default",
      ),
    );
    transport.emit(
      createEvent(
        "event-3",
        "cursor-3",
        "tool_call.execution_started",
        {
          toolCallId: "tool-1",
          name: "nodes.find",
          summary: "查找标题节点",
        },
        "document-1",
        "conversation-default",
      ),
    );
    transport.emit(
      createEvent(
        "event-4",
        "cursor-4",
        "content_block.completed",
        {
          blockId: "reply-1",
          attemptId: "attempt-1",
          kind: "assistant",
          text: "已找到标题节点，下一步可以修改文本。",
        },
        "document-1",
        "conversation-default",
      ),
    );

    expect(transport.commands).toEqual([
      {
        protocolVersion: 1,
        commandId: "conversation-create-default",
        commandType: "conversation.create",
        documentRef: "document-1",
        conversationId: "conversation-default",
        payload: {},
      },
      {
        protocolVersion: 1,
        commandId: "command-1",
        commandType: "turn.start",
        documentRef: "document-1",
        conversationId: "conversation-default",
        payload: { content: "把标题改成设备总览" },
      },
    ]);
    expect(runtime.state.value.cursor).toBe("cursor-4");
    expect(runtime.state.value.timeline).toEqual([
      {
        id: "message-1",
        turnId: "turn-1",
        kind: "user",
        content: "把标题改成设备总览",
      },
      {
        id: "reasoning-1",
        turnId: "turn-1",
        kind: "reasoning",
        content: "先定位标题节点，再检查文本修改范围。",
      },
      {
        id: "tool-1",
        turnId: "turn-1",
        kind: "execution",
        name: "nodes.find",
        summary: "查找标题节点",
        status: "running",
      },
      {
        id: "reply-1",
        turnId: "turn-1",
        kind: "assistant",
        content: "已找到标题节点，下一步可以修改文本。",
      },
    ]);
  });

  it("projects a durable turn failure as a public timeline error", async () => {
    const transport = new FakeAgentTransport();
    const runtime = createEditorAgentRuntime({ config: createCompleteConfig(transport) });
    await runtime.start();

    transport.emit(
      createEvent(
        "event-failed",
        "cursor-failed",
        "turn.failed",
        {
          status: "failed",
          error: { code: "model_rejected", message: "模型无法处理该请求。" },
        },
        "document-1",
        "conversation-default",
      ),
    );

    expect(runtime.state.value.timeline).toEqual([
      {
        id: "event-failed",
        turnId: "turn-1",
        kind: "error",
        code: "model_rejected",
        message: "模型无法处理该请求。",
      },
    ]);
  });

  it("deduplicates persistent events by eventId", async () => {
    const transport = new FakeAgentTransport();
    const runtime = createEditorAgentRuntime({ config: createCompleteConfig(transport) });
    await runtime.start();
    const event = createEvent(
      "event-1",
      "cursor-1",
      "user_message.created",
      {
        messageId: "message-1",
        content: "移动节点",
      },
      "document-1",
      "conversation-default",
    );

    transport.emit(event);
    transport.emit(event);

    expect(runtime.state.value.timeline).toHaveLength(1);
  });

  it("merges active snapshots and offset deltas without joining model attempts", async () => {
    const transport = new FakeAgentTransport();
    const runtime = createEditorAgentRuntime({ config: createCompleteConfig(transport) });
    await runtime.start();
    const durableCursor = runtime.state.value.cursor;

    transport.emitLive({
      streamItemType: "active_content_snapshot",
      protocolVersion: 1,
      documentRef: "document-1",
      blocks: [
        {
          conversationId: "conversation-default",
          turnId: "turn-streaming",
          blockId: "turn-streaming:assistant",
          attemptId: "attempt-old",
          kind: "assistant",
          text: "abc",
        },
      ],
    });
    const oldDelta = {
      streamItemType: "content_delta",
      protocolVersion: 1,
      documentRef: "document-1",
      conversationId: "conversation-default",
      turnId: "turn-streaming",
      blockId: "turn-streaming:assistant",
      attemptId: "attempt-old",
      kind: "assistant",
      offset: 3,
      text: "def",
    } as const;
    transport.emitLive(oldDelta);
    transport.emitLive(oldDelta);
    transport.emitLive({ ...oldDelta, offset: 4, text: "efg" });
    expect(runtime.state.value.timeline[runtime.state.value.timeline.length - 1]).toMatchObject({
      content: "abcdefg",
    });

    const newDelta = { ...oldDelta, attemptId: "attempt-new", offset: 0, text: "new" };
    transport.emitLive(newDelta);
    transport.emitLive({ ...oldDelta, offset: 7, text: "late" });
    expect(runtime.state.value.timeline[runtime.state.value.timeline.length - 1]).toMatchObject({
      content: "new",
    });
    expect(runtime.state.value.cursor).toBe(durableCursor);

    transport.emit(
      createEvent(
        "event-completed",
        "cursor-completed",
        "content_block.completed",
        {
          blockId: "turn-streaming:assistant",
          attemptId: "attempt-new",
          kind: "assistant",
          text: "new complete",
        },
        "document-1",
        "conversation-default",
      ),
    );
    expect(runtime.state.value.timeline.filter((item) => item.kind === "assistant")).toEqual([
      {
        id: "turn-streaming:assistant",
        turnId: "turn-1",
        kind: "assistant",
        content: "new complete",
      },
    ]);
    expect(runtime.state.value.cursor).toBe("cursor-completed");
  });

  it("shares an in-flight start and creates only one subscription", async () => {
    const transport = new FakeAgentTransport();
    const runtime = createEditorAgentRuntime({ config: createCompleteConfig(transport) });

    await Promise.all([runtime.start(), runtime.start()]);

    expect(transport.negotiateCapabilities).toHaveBeenCalledOnce();
    expect(transport.subscriptions).toHaveLength(1);
  });

  it("reports rejected commands without treating them as sent", async () => {
    const transport = new FakeAgentTransport();
    transport.acceptance = { status: "rejected", reason: "Conversation is archived." };
    const config = createCompleteConfig(transport);
    const runtime = createEditorAgentRuntime({ config });
    await runtime.start();

    await expect(runtime.sendMessage("移动节点")).resolves.toBe(false);
    expect(config.onDiagnostic).toHaveBeenCalledWith(
      expect.objectContaining({
        code: "command_rejected",
        details: { reason: "Conversation is archived." },
      }),
    );
  });

  it("isolates document projections and clears temporary state on dispose", async () => {
    const transport = new FakeAgentTransport();
    const first = createEditorAgentRuntime({
      config: createCompleteConfig(transport, "document-1"),
    });
    const second = createEditorAgentRuntime({
      config: createCompleteConfig(transport, "document-2"),
    });
    await Promise.all([first.start(), second.start()]);

    transport.emit(
      createEvent(
        "event-1",
        "cursor-1",
        "user_message.created",
        {
          messageId: "message-1",
          content: "只属于第一个实例",
        },
        "document-1",
        "conversation-default",
      ),
    );

    expect(first.state.value.timeline).toHaveLength(1);
    expect(second.state.value.timeline).toHaveLength(0);

    first.dispose();

    expect(transport.subscriptions[0]?.unsubscribed).toBe(true);
    expect(first.state.value.timeline).toEqual([]);
    expect(first.state.value.status).toBe("disposed");
    expect(transport.subscriptions[1]?.unsubscribed).toBe(false);
  });
});

describe("editor Agent configuration", () => {
  it("accepts only a complete compatible opt-in configuration", () => {
    const transport = new FakeAgentTransport();
    expect(resolveEditorAgentConfig(createCompleteConfig(transport))).toMatchObject({
      enabled: true,
    });
  });

  it("returns structured diagnostics for missing and incompatible integration fields", () => {
    expect(
      resolveEditorAgentConfig({
        documentRef: "document-1",
        serverCapabilities: {
          protocolVersion: 1,
          toolCatalogVersion: 1,
          capabilities: { rawReasoning: false },
        },
      }),
    ).toEqual({
      enabled: false,
      diagnostics: expect.arrayContaining([
        expect.objectContaining({ code: "missing_transport" }),
        expect.objectContaining({ code: "missing_document_commit_adapter" }),
        expect.objectContaining({ code: "missing_diagnostic_receiver" }),
        expect.objectContaining({ code: "incompatible_server_capabilities" }),
      ]),
    });
  });
});
