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

  readonly negotiateCapabilities = vi.fn(
    async (): Promise<AgentCapabilities> => Promise.resolve(compatibleCapabilities),
  );

  async sendCommand(command: AgentCommand): Promise<AgentCommandAcceptance> {
    this.commands.push(command);
    if (command.commandType === "conversation.create") return { status: "accepted" };
    return this.acceptance;
  }

  subscribe(request: AgentEventSubscriptionRequest, subscriber: AgentEventSubscriber) {
    const record = { request, subscriber, unsubscribed: false };
    this.subscriptions.push(record);
    for (const item of this.durableItems) subscriber.onItem(item);
    return {
      unsubscribe: () => {
        record.unsubscribed = true;
      },
    };
  }

  emit(item: unknown): void {
    this.durableItems.push(item);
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
): unknown {
  return {
    streamItemType: "event",
    protocolVersion: 1,
    eventId,
    cursor,
    eventType,
    documentRef,
    conversationId: "conversation-1",
    turnId: "turn-1",
    occurredAt: "2026-07-30T08:00:00.000Z",
    causationId: "command-1",
    correlationId: "turn-1",
    payload,
  };
}

describe("editor Agent runtime", () => {
  it("idempotently creates the stable default conversation before each refreshed subscription", async () => {
    const transport = new FakeAgentTransport();
    const first = createEditorAgentRuntime({ config: createCompleteConfig(transport) });
    await first.start();
    first.dispose();

    const refreshed = createEditorAgentRuntime({ config: createCompleteConfig(transport) });
    await refreshed.start();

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
        commandId: "conversation-create-default",
        commandType: "conversation.create",
        documentRef: "document-1",
        conversationId: "conversation-default",
        payload: {},
      },
    ]);
    expect(transport.subscriptions.map((subscription) => subscription.request)).toEqual([
      { documentRef: "document-1", afterCursor: undefined },
      { documentRef: "document-1", afterCursor: undefined },
    ]);
  });

  it("rebuilds the same durable timeline after the runtime is refreshed", async () => {
    const transport = new FakeAgentTransport();
    const first = createEditorAgentRuntime({ config: createCompleteConfig(transport) });
    await first.start();
    transport.emit(
      createEvent("event-1", "1", "user_message.created", {
        messageId: "message-1",
        content: "刷新后仍然存在",
      }),
    );
    expect(first.state.value.timeline).toHaveLength(1);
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
    ]);
    expect(refreshed.state.value.cursor).toBe("1");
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
      createEvent("event-1", "cursor-1", "user_message.created", {
        messageId: "message-1",
        content: "把标题改成设备总览",
      }),
    );
    transport.emit(
      createEvent("event-2", "cursor-2", "content_block.completed", {
        blockId: "reasoning-1",
        kind: "reasoning",
        text: "先定位标题节点，再检查文本修改范围。",
      }),
    );
    transport.emit(
      createEvent("event-3", "cursor-3", "tool_call.execution_started", {
        toolCallId: "tool-1",
        name: "nodes.find",
        summary: "查找标题节点",
      }),
    );
    transport.emit(
      createEvent("event-4", "cursor-4", "content_block.completed", {
        blockId: "reply-1",
        kind: "assistant",
        text: "已找到标题节点，下一步可以修改文本。",
      }),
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

  it("deduplicates persistent events by eventId", async () => {
    const transport = new FakeAgentTransport();
    const runtime = createEditorAgentRuntime({ config: createCompleteConfig(transport) });
    await runtime.start();
    const event = createEvent("event-1", "cursor-1", "user_message.created", {
      messageId: "message-1",
      content: "移动节点",
    });

    transport.emit(event);
    transport.emit(event);

    expect(runtime.state.value.timeline).toHaveLength(1);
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
      createEvent("event-1", "cursor-1", "user_message.created", {
        messageId: "message-1",
        content: "只属于第一个实例",
      }),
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
