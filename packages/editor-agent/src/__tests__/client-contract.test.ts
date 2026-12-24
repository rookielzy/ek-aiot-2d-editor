import { describe, expect, it, vi } from "vitest";

import {
  AGENT_PROTOCOL_VERSION,
  AGENT_TOOL_CATALOG_VERSION,
  type AgentCapabilities,
  type AgentCapabilityRequirements,
  type AgentCommand,
  type AgentCommandAcceptance,
  type AgentEditorToolCall,
  type AgentEventSubscriber,
  type AgentEventSubscriptionRequest,
  type AgentTransport,
} from "@ek-aiot/agent-protocol";

import { createAgentClient, type AgentClientConfig } from "../index";

const v1Capabilities: AgentCapabilities = {
  protocolVersion: AGENT_PROTOCOL_VERSION,
  toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
  capabilities: { rawReasoning: true },
};

const v2ThinkingCapabilities: AgentCapabilities = {
  protocolVersion: 2,
  toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
  capabilities: {
    rawReasoning: true,
    thinking: {
      supportedModes: ["enabled", "disabled"],
      supportedEfforts: ["low", "high", "max"],
      defaultMode: "enabled",
      defaultEffort: "high",
    },
  },
};

class FakeAgentTransport implements AgentTransport {
  readonly commands: AgentCommand[] = [];
  acceptance: AgentCommandAcceptance = { status: "accepted" };
  readonly durableItems: unknown[] = [];
  readonly subscriptionRequests: AgentEventSubscriptionRequest[] = [];
  readonly capabilityRequirements: AgentCapabilityRequirements[] = [];
  readonly subscribers: AgentEventSubscriber[] = [];
  subscriber?: AgentEventSubscriber;
  unsubscribed = false;
  readonly capabilities: AgentCapabilities;
  commandBarrier?: Promise<void>;

  constructor(capabilities: AgentCapabilities = v1Capabilities) {
    this.capabilities = capabilities;
  }

  async negotiateCapabilities(
    requirements: AgentCapabilityRequirements,
  ): Promise<AgentCapabilities> {
    this.capabilityRequirements.push(requirements);
    return this.capabilities;
  }

  async sendCommand(command: AgentCommand) {
    this.commands.push(command);
    await this.commandBarrier;
    return this.acceptance;
  }

  subscribe(request: AgentEventSubscriptionRequest, subscriber: AgentEventSubscriber) {
    this.subscriptionRequests.push(request);
    this.subscriber = subscriber;
    this.subscribers.push(subscriber);
    for (const item of this.durableItems) subscriber.onItem(item);
    subscriber.onCaughtUp?.();
    return { unsubscribe: () => (this.unsubscribed = true) };
  }

  emit(item: unknown): void {
    for (const subscriber of this.subscribers) subscriber.onItem(item);
  }
}

function event(
  eventId: string,
  cursor: string,
  eventType: string,
  payload: object,
  turnId = "turn-1",
): Record<string, unknown> {
  return {
    streamItemType: "event",
    protocolVersion: 1,
    eventId,
    cursor,
    eventType,
    documentRef: "document-1",
    conversationId: "conversation-default",
    turnId,
    occurredAt: "2026-08-10T00:00:00.000Z",
    causationId: "command-1",
    correlationId: turnId,
    payload,
  };
}

function v2Event(
  eventId: string,
  cursor: string,
  eventType: string,
  payload: object,
  turnId = "turn-1",
): Record<string, unknown> {
  return { ...event(eventId, cursor, eventType, payload, turnId), protocolVersion: 2 };
}

function config(
  transport: AgentTransport,
  serverCapabilities: AgentCapabilities = v1Capabilities,
): AgentClientConfig {
  return {
    documentRef: "document-1",
    transport,
    serverCapabilities,
    documentCommitAdapter: { commitAgentDocument: vi.fn() },
    onDiagnostic: vi.fn(),
  };
}

describe("Agent Client Core public lifecycle", () => {
  it.each([
    {
      serverCapabilities: v1Capabilities,
      protocolVersion: 1,
    },
    {
      serverCapabilities: {
        protocolVersion: 2,
        toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
        capabilities: {},
      } as const,
      protocolVersion: 2,
    },
  ])(
    "keeps conversation settings unavailable in protocol v$protocolVersion base mode",
    async ({ serverCapabilities, protocolVersion }) => {
      const transport = new FakeAgentTransport(serverCapabilities);
      const client = createAgentClient({ config: config(transport, serverCapabilities) });

      await expect(client.start()).resolves.toBe(true);

      expect(transport.capabilityRequirements).toEqual([
        { supportedProtocolVersions: [1, 2], toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION },
      ]);
      expect(client.getConversationSettingsCommandCapability()).toBeUndefined();
      expect(transport.commands[0]).toMatchObject({
        protocolVersion,
        commandType: "conversation.create",
      });
      client.dispose();
    },
  );

  it.each(["low", "high", "max"] as const)(
    "sends the complete %s effort setting only after v2 thinking negotiation",
    async (reasoningEffort) => {
      const serverCapabilities = v2ThinkingCapabilities;
      const transport = new FakeAgentTransport(serverCapabilities);
      const client = createAgentClient({ config: config(transport, serverCapabilities) });

      await expect(client.start()).resolves.toBe(true);
      const capability = client.getConversationSettingsCommandCapability();
      expect(capability).toBeDefined();
      await expect(
        capability?.update("conversation-default", {
          thinkingMode: "enabled",
          reasoningEffort,
        }),
      ).resolves.toBe(true);
      expect(transport.commands.at(-1)).toEqual({
        protocolVersion: 2,
        commandId: expect.any(String),
        commandType: "conversation.settings.update",
        documentRef: "document-1",
        conversationId: "conversation-default",
        payload: { thinkingMode: "enabled", reasoningEffort },
      });
      client.dispose();
    },
  );

  it("sends manually configured conversation autonomy budgets", async () => {
    const transport = new FakeAgentTransport(v2ThinkingCapabilities);
    const client = createAgentClient({ config: config(transport, v2ThinkingCapabilities) });

    await expect(client.start()).resolves.toBe(true);
    await expect(
      client.getConversationSettingsCommandCapability()?.update("conversation-default", {
        thinkingMode: "enabled",
        reasoningEffort: "high",
        modelContinuations: 8,
        toolCalls: 20,
      }),
    ).resolves.toBe(true);
    expect(transport.commands.at(-1)?.payload).toEqual({
      thinkingMode: "enabled",
      reasoningEffort: "high",
      modelContinuations: 8,
      toolCalls: 20,
    });
    client.dispose();
  });

  it("projects confirmed settings across acceptance, replay, archive, restore, and deletion", async () => {
    const transport = new FakeAgentTransport(v2ThinkingCapabilities);
    transport.durableItems.push(
      v2Event("created-settings", "1", "conversation.created", {
        title: "思考设置会话",
        settings: { thinkingMode: "enabled", reasoningEffort: "high" },
      }),
      v2Event("selected-settings", "2", "conversation.selected", {}),
    );
    const client = createAgentClient({
      config: config(transport, v2ThinkingCapabilities),
    });

    await client.start();
    expect(client.getSnapshot().conversations[0]?.settings).toEqual({
      thinkingMode: "enabled",
      reasoningEffort: "high",
    });

    await expect(
      client.getConversationSettingsCommandCapability()?.update("conversation-default", {
        thinkingMode: "enabled",
        reasoningEffort: "max",
      }),
    ).resolves.toBe(true);
    expect(client.getSnapshot().conversations[0]?.settings).toEqual({
      thinkingMode: "enabled",
      reasoningEffort: "max",
    });

    await expect(
      client.getConversationSettingsCommandCapability()?.update("conversation-default", {
        thinkingMode: "disabled",
        reasoningEffort: "max",
      }),
    ).resolves.toBe(true);
    expect(client.getSnapshot().conversations[0]?.settings).toEqual({
      thinkingMode: "disabled",
      reasoningEffort: "max",
    });

    transport.subscriber?.onItem(
      v2Event("updated-settings", "3", "conversation.settings_updated", {
        thinkingMode: "disabled",
        reasoningEffort: "max",
      }),
    );
    transport.subscriber?.onItem(v2Event("archived-settings", "4", "conversation.archived", {}));
    transport.subscriber?.onItem(v2Event("restored-settings", "5", "conversation.restored", {}));
    expect(client.getSnapshot().conversations[0]?.settings).toEqual({
      thinkingMode: "disabled",
      reasoningEffort: "max",
    });

    await expect(
      client.getConversationSettingsCommandCapability()?.update("conversation-default", {
        thinkingMode: "enabled",
        reasoningEffort: "max",
      }),
    ).resolves.toBe(true);
    expect(client.getSnapshot().conversations[0]?.settings).toEqual({
      thinkingMode: "enabled",
      reasoningEffort: "max",
    });

    transport.subscriber?.onItem(v2Event("deleted-settings", "6", "conversation.deleted", {}));
    transport.subscriber?.onItem(
      v2Event("late-settings", "7", "conversation.settings_updated", {
        thinkingMode: "enabled",
        reasoningEffort: "max",
      }),
    );
    expect(client.getSnapshot().conversations).toEqual([]);
    client.dispose();
  });

  it("projects an accepted update after an earlier durable settings event", async () => {
    const transport = new FakeAgentTransport(v2ThinkingCapabilities);
    transport.durableItems.push(
      v2Event("created-settings", "1", "conversation.created", {
        title: "思考设置会话",
        settings: { thinkingMode: "enabled", reasoningEffort: "high" },
      }),
      v2Event("selected-settings", "2", "conversation.selected", {}),
    );
    const client = createAgentClient({
      config: config(transport, v2ThinkingCapabilities),
    });
    await client.start();
    let releaseCommand!: () => void;
    transport.commandBarrier = new Promise<void>((resolve) => {
      releaseCommand = resolve;
    });

    const update = client
      .getConversationSettingsCommandCapability()!
      .update("conversation-default", { thinkingMode: "disabled", reasoningEffort: "high" });
    await vi.waitFor(() => {
      expect(transport.commands.at(-1)?.commandType).toBe("conversation.settings.update");
    });
    transport.subscriber?.onItem(
      v2Event("earlier-settings", "3", "conversation.settings_updated", {
        thinkingMode: "enabled",
        reasoningEffort: "max",
      }),
    );
    releaseCommand();

    await expect(update).resolves.toBe(true);
    expect(client.getSnapshot().conversations[0]?.settings).toEqual({
      thinkingMode: "disabled",
      reasoningEffort: "high",
    });
    client.dispose();
  });

  it("does not let an older command acceptance overwrite a newer durable settings event", async () => {
    const transport = new FakeAgentTransport(v2ThinkingCapabilities);
    transport.durableItems.push(
      v2Event("created-settings", "1", "conversation.created", {
        title: "思考设置会话",
        settings: { thinkingMode: "enabled", reasoningEffort: "high" },
      }),
      v2Event("selected-settings", "2", "conversation.selected", {}),
    );
    const client = createAgentClient({
      config: config(transport, v2ThinkingCapabilities),
    });
    await client.start();
    let releaseCommand!: () => void;
    transport.commandBarrier = new Promise<void>((resolve) => {
      releaseCommand = resolve;
    });

    const update = client
      .getConversationSettingsCommandCapability()!
      .update("conversation-default", { thinkingMode: "disabled", reasoningEffort: "high" });
    await vi.waitFor(() => {
      expect(transport.commands.at(-1)?.commandType).toBe("conversation.settings.update");
    });
    const commandId = transport.commands.at(-1)!.commandId;
    transport.subscriber?.onItem({
      ...v2Event("accepted-settings", "3", "conversation.settings_updated", {
        thinkingMode: "disabled",
        reasoningEffort: "high",
      }),
      causationId: commandId,
    });
    transport.subscriber?.onItem(
      v2Event("newer-settings", "4", "conversation.settings_updated", {
        thinkingMode: "enabled",
        reasoningEffort: "max",
      }),
    );
    releaseCommand();

    await expect(update).resolves.toBe(true);
    expect(client.getSnapshot().conversations[0]?.settings).toEqual({
      thinkingMode: "enabled",
      reasoningEffort: "max",
    });
    client.dispose();
  });

  it("converges two clients through the shared durable settings stream", async () => {
    const transport = new FakeAgentTransport(v2ThinkingCapabilities);
    transport.durableItems.push(
      v2Event("created-settings", "1", "conversation.created", {
        title: "思考设置会话",
        settings: { thinkingMode: "enabled", reasoningEffort: "high" },
      }),
      v2Event("selected-settings", "2", "conversation.selected", {}),
    );
    const first = createAgentClient({
      config: config(transport, v2ThinkingCapabilities),
    });
    const second = createAgentClient({
      config: config(transport, v2ThinkingCapabilities),
    });
    await Promise.all([first.start(), second.start()]);

    await expect(
      first.getConversationSettingsCommandCapability()?.update("conversation-default", {
        thinkingMode: "disabled",
        reasoningEffort: "max",
      }),
    ).resolves.toBe(true);
    expect(first.getSnapshot().conversations[0]?.settings?.thinkingMode).toBe("disabled");
    expect(second.getSnapshot().conversations[0]?.settings?.thinkingMode).toBe("enabled");

    const commandId = transport.commands.at(-1)!.commandId;
    transport.emit({
      ...v2Event("shared-settings", "3", "conversation.settings_updated", {
        thinkingMode: "disabled",
        reasoningEffort: "max",
      }),
      causationId: commandId,
    });

    for (const client of [first, second]) {
      expect(client.getSnapshot().conversations[0]?.settings).toEqual({
        thinkingMode: "disabled",
        reasoningEffort: "max",
      });
      client.dispose();
    }
  });

  it("does not send settings while a turn is active and recovers from transport errors", async () => {
    const transport = new FakeAgentTransport(v2ThinkingCapabilities);
    transport.durableItems.push(
      v2Event("created-settings", "1", "conversation.created", {
        title: "思考设置会话",
        settings: { thinkingMode: "enabled", reasoningEffort: "high" },
      }),
      v2Event("selected-settings", "2", "conversation.selected", {}),
      v2Event("started-settings", "3", "turn.started", { status: "running" }),
    );
    const onDiagnostic = vi.fn();
    const client = createAgentClient({
      config: { ...config(transport, v2ThinkingCapabilities), onDiagnostic },
    });
    await client.start();
    const capability = client.getConversationSettingsCommandCapability();

    await expect(
      capability?.update("conversation-default", {
        thinkingMode: "disabled",
        reasoningEffort: "high",
      }),
    ).resolves.toBe(false);
    expect(transport.commands).toEqual([]);

    transport.subscriber?.onItem(
      v2Event("completed-settings", "4", "turn.completed", { status: "completed" }),
    );
    transport.sendCommand = async () => {
      throw new Error("network unavailable");
    };
    await expect(
      capability?.update("conversation-default", {
        thinkingMode: "disabled",
        reasoningEffort: "high",
      }),
    ).resolves.toBe(false);
    expect(client.getSnapshot().conversations[0]?.settings?.thinkingMode).toBe("enabled");
    expect(onDiagnostic).toHaveBeenCalledWith(expect.objectContaining({ code: "transport_error" }));
    client.dispose();
  });

  it("preserves confirmed settings and reports a rejected settings command", async () => {
    const transport = new FakeAgentTransport(v2ThinkingCapabilities);
    transport.durableItems.push(
      v2Event("created-settings", "1", "conversation.created", {
        title: "思考设置会话",
        settings: { thinkingMode: "enabled", reasoningEffort: "high" },
      }),
      v2Event("selected-settings", "2", "conversation.selected", {}),
    );
    transport.acceptance = {
      status: "rejected",
      reason: "Agent conversation has an active turn.",
    };
    const onDiagnostic = vi.fn();
    const client = createAgentClient({
      config: { ...config(transport, v2ThinkingCapabilities), onDiagnostic },
    });
    await client.start();

    await expect(
      client.getConversationSettingsCommandCapability()?.update("conversation-default", {
        thinkingMode: "disabled",
        reasoningEffort: "max",
      }),
    ).resolves.toBe(false);
    expect(client.getSnapshot().conversations[0]?.settings).toEqual({
      thinkingMode: "enabled",
      reasoningEffort: "high",
    });
    expect(onDiagnostic).toHaveBeenCalledWith({
      code: "command_rejected",
      severity: "error",
      message: "Agent conversation command was rejected.",
      details: { reason: "Agent conversation has an active turn." },
    });
    client.dispose();
  });

  it("rejects stream items from a different protocol version than the negotiation", async () => {
    const serverCapabilities: AgentCapabilities = {
      protocolVersion: 2,
      toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
      capabilities: {},
    };
    const transport = new FakeAgentTransport(serverCapabilities);
    const onDiagnostic = vi.fn();
    const client = createAgentClient({
      config: { ...config(transport, serverCapabilities), onDiagnostic },
    });

    await client.start();
    transport.subscriber?.onItem(
      event("v1-created-after-v2-negotiation", "cursor-v1", "conversation.created", {
        title: "错误版本会话",
      }),
    );

    expect(client.getSnapshot().cursor).toBeUndefined();
    expect(onDiagnostic).toHaveBeenCalledWith(
      expect.objectContaining({ code: "invalid_stream_item" }),
    );
    client.dispose();
  });

  it("publishes plain snapshots and disposes one fake transport lifecycle", async () => {
    const transport = new FakeAgentTransport();
    let sequence = 0;
    const client = createAgentClient({
      config: config(transport),
      createId: () => `id-${++sequence}`,
    });
    const snapshots: string[] = [];
    const unsubscribe = client.subscribe(() => snapshots.push(client.getSnapshot().status));

    expect(client.getSnapshot()).toMatchObject({
      status: "idle",
      conversations: [],
      writeLease: { status: "none" },
      timeline: [],
    });
    expect("value" in client.getSnapshot()).toBe(false);
    expect(Object.isFrozen(client.getSnapshot())).toBe(true);
    expect(Object.isFrozen(client.getSnapshot().conversations)).toBe(true);

    await client.start();
    const conversationId = client.getSnapshot().activeConversationId;
    expect(conversationId).toBeDefined();
    await client.sendMessage("创建两个设备");
    transport.subscriber?.onItem({
      streamItemType: "event",
      protocolVersion: 1,
      eventId: "turn-started-1",
      cursor: "cursor-1",
      eventType: "turn.started",
      documentRef: "document-1",
      conversationId: conversationId as string,
      turnId: "turn-1",
      occurredAt: "2026-08-10T00:00:00.000Z",
      causationId: "command-1",
      correlationId: "turn-1",
      payload: { status: "running" },
    });
    await client.stopTurn();

    expect(transport.commands.map((command) => command.commandType)).toEqual([
      "conversation.create",
      "turn.start",
      "turn.stop",
    ]);
    expect(snapshots).toContain("connecting");
    expect(snapshots).toContain("ready");

    unsubscribe();
    client.dispose();
    client.dispose();
    expect(client.getSnapshot().status).toBe("disposed");
    expect(transport.unsubscribed).toBe(true);
  });

  it("replays a conversation and explicitly resumes an interrupted turn", async () => {
    const transport = new FakeAgentTransport();
    transport.durableItems.push(
      event("conversation-created", "1", "conversation.created", { title: "恢复会话" }),
      event("conversation-selected", "2", "conversation.selected", {}),
      event("message-created", "3", "user_message.created", {
        messageId: "message-1",
        content: "继续完成布局",
      }),
      {
        ...event("turn-interrupted", "4", "turn.interrupted", {
          status: "interrupted",
          reason: "document_revision_changed",
          previousDocumentRevision: 7,
          documentRevision: 8,
        }),
        batchId: "batch-1",
      },
    );
    const client = createAgentClient({
      config: config(transport),
      toolPort: {
        execute: vi.fn(),
        getDocumentRevision: () => 8,
        getDocumentNodeCount: () => 2,
        clearHighlights: vi.fn(),
      },
    });

    await client.start();

    expect(client.getSnapshot()).toMatchObject({
      status: "ready",
      cursor: "4",
      activeConversationId: "conversation-default",
      activeTurn: { id: "turn-1", status: "interrupted", batchId: "batch-1" },
    });
    expect(client.getSnapshot().timeline).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "user", content: "继续完成布局" }),
        expect.objectContaining({ kind: "interruption", documentRevision: 8 }),
      ]),
    );
    expect(transport.commands).toEqual([]);

    await expect(client.resumeInterruptedTurn()).resolves.toBe(true);
    expect(transport.commands[0]).toMatchObject({
      commandType: "turn.resume",
      payload: { turnId: "turn-1", documentRevision: 8 },
    });
    client.dispose();
  });

  it("unsubscribes a failed replay before retrying the transport", async () => {
    let attempt = 0;
    const subscriptions: Array<{ unsubscribed: boolean }> = [];
    const transport = new FakeAgentTransport();
    transport.subscribe = (_request, subscriber) => {
      const record = { unsubscribed: false };
      subscriptions.push(record);
      attempt += 1;
      if (attempt === 1) subscriber.onError(new Error("replay failed"));
      else subscriber.onCaughtUp?.();
      return { unsubscribe: () => (record.unsubscribed = true) };
    };
    const client = createAgentClient({ config: config(transport) });

    await expect(client.start()).resolves.toBe(false);
    expect(subscriptions[0]?.unsubscribed).toBe(true);

    await expect(client.start()).resolves.toBe(true);
    expect(subscriptions).toHaveLength(2);
    expect(subscriptions[1]?.unsubscribed).toBe(false);
    client.dispose();
  });

  it("resumes from the last cursor without repeating events, content, or tool execution", async () => {
    const transport = new FakeAgentTransport();
    const toolCallEvent = event("tool-requested", "2", "tool_call.requested", {
      summary: "读取工作区摘要",
      toolCall: {
        toolCallId: "workspace-summary",
        name: "workspace.get_summary",
        arguments: {},
      },
    });
    transport.durableItems.push(
      event("conversation-created", "1", "conversation.created", { title: "恢复会话" }),
      toolCallEvent,
      event("message-created", "3", "user_message.created", {
        messageId: "message-1",
        content: "继续完成布局",
      }),
    );
    const execute = vi.fn(() => ({
      toolCallId: "workspace-summary",
      name: "workspace.get_summary" as const,
      status: "noop" as const,
      summary: "工作区为空。",
      data: {
        documentRevision: 0,
        snapshotRevision: 0,
        nodeCount: 0,
        selectedCount: 0,
        materialCount: 0,
      },
    }));
    const client = createAgentClient({
      config: config(transport),
      toolPort: {
        execute,
        getDocumentRevision: () => 0,
        getDocumentNodeCount: () => 0,
        clearHighlights: vi.fn(),
      },
    });

    await client.start();
    await vi.waitFor(() => expect(execute).toHaveBeenCalledOnce());
    const delta = {
      streamItemType: "content_delta",
      protocolVersion: 1,
      documentRef: "document-1",
      conversationId: "conversation-default",
      turnId: "turn-1",
      blockId: "assistant-1",
      attemptId: "attempt-1",
      kind: "assistant",
      offset: 0,
      text: "abc",
    } as const;
    transport.subscriber?.onItem(delta);
    transport.subscriber?.onError(new Error("connection lost"));

    await expect(client.start()).resolves.toBe(true);
    expect(transport.subscriptionRequests).toEqual([
      { documentRef: "document-1", afterCursor: undefined },
      { documentRef: "document-1", afterCursor: "3" },
    ]);
    transport.subscriber?.onItem(toolCallEvent);
    transport.subscriber?.onItem(delta);
    transport.subscriber?.onItem({ ...delta, offset: 2, text: "cdef" });

    await vi.waitFor(() => expect(execute).toHaveBeenCalledOnce());
    expect(client.getSnapshot().timeline.filter((item) => item.kind === "user")).toHaveLength(1);
    expect(client.getSnapshot().timeline).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: "assistant", content: "abcdef" })]),
    );
    client.dispose();
  });

  it("runs a pure motion.inspect clarification turn with zero execution batch, lease, or commit", async () => {
    const transport = new FakeAgentTransport(v1Capabilities);
    const commitAgentDocument = vi.fn();
    const execute = vi.fn((toolCall) =>
      toolCall.arguments.targetId
        ? {
            toolCallId: toolCall.toolCallId,
            name: "motion.inspect" as const,
            status: "noop" as const,
            summary: "已解析目标 循环泵 (pump-1)：缺转速。",
            data: {
              documentRevision: 2,
              resolvedTarget: {
                id: "pump-1",
                name: "循环泵",
                type: "pump",
                visible: true,
                materialType: "pump",
              },
              parts: [{ kind: "body" as const, available: true, source: "builtin" as const }],
              effectiveSources: { ownerDevice: null, inputs: [] },
              rules: [],
              diagnostics: {
                available: true,
                source: "live" as const,
                mode: "full" as const,
                paused: false,
                activeEffects: [],
                redactedInputCount: 0,
                styles: [],
                reasons: [
                  {
                    code: "missing_speed" as const,
                    severity: "warning" as const,
                    message: "运行条件已命中，但转速输入为空。",
                  },
                ],
                suggestions: [
                  {
                    code: "check_speed_binding",
                    message: "请核对转速字段绑定。",
                  },
                ],
              },
            },
          }
        : {
            toolCallId: toolCall.toolCallId,
            name: "motion.inspect" as const,
            status: "needs_clarification" as const,
            summary: "找到 2 个符合条件的节点，请先确认目标对象。",
            data: {
              documentRevision: 2,
              candidates: [
                { candidateId: "candidate-1", targetId: "pump-1", label: "1. 循环泵 (pump-1)" },
                { candidateId: "candidate-2", targetId: "pump-2", label: "2. 循环泵 (pump-2)" },
              ],
            },
          },
    );
    const client = createAgentClient({
      config: {
        documentRef: "document-1",
        transport,
        serverCapabilities: v1Capabilities,
        documentCommitAdapter: { commitAgentDocument },
        onDiagnostic: vi.fn(),
      },
      toolPort: {
        execute,
        getDocumentRevision: () => 2,
        getDocumentNodeCount: () => 2,
        clearHighlights: vi.fn(),
      },
    });

    await client.start();
    transport.subscriber?.onItem(
      event("m-1", "cursor-1", "turn.started", { status: "running" }, "turn-motion"),
    );
    transport.subscriber?.onItem(
      event(
        "m-2",
        "cursor-2",
        "tool_call.requested",
        {
          summary: "请求执行 motion.inspect。",
          toolCall: {
            toolCallId: "tc-inspect-1",
            name: "motion.inspect",
            arguments: { query: { name: "循环泵" } },
          },
        },
        "turn-motion",
      ),
    );
    await vi.waitFor(() => expect(execute).toHaveBeenCalledTimes(1));
    expect(transport.commands.some((cmd) => cmd.commandType.startsWith("write_lease."))).toBe(
      false,
    );
    expect(commitAgentDocument).not.toHaveBeenCalled();
    expect(client.getSnapshot().timeline.some((item) => item.kind === "batch")).toBe(false);

    transport.subscriber?.onItem(
      event(
        "m-3",
        "cursor-3",
        "tool_call.needs_clarification",
        {
          summary: "找到 2 个符合条件的节点，请先确认目标对象。",
          result: {
            toolCallId: "tc-inspect-1",
            name: "motion.inspect",
            status: "needs_clarification",
            summary: "找到 2 个符合条件的节点，请先确认目标对象。",
            data: {
              documentRevision: 2,
              candidates: [
                { candidateId: "candidate-1", targetId: "pump-1", label: "1. 循环泵 (pump-1)" },
                { candidateId: "candidate-2", targetId: "pump-2", label: "2. 循环泵 (pump-2)" },
              ],
            },
          },
        },
        "turn-motion",
      ),
    );
    transport.subscriber?.onItem(
      event("m-4", "cursor-4", "turn.waiting", { status: "awaiting_clarification" }, "turn-motion"),
    );
    expect(await client.resolveClarification("candidate-1")).toBe(true);
    expect(transport.commands.at(-1)).toMatchObject({
      commandType: "tool.resolve_clarification",
      payload: {
        turnId: "turn-motion",
        toolCallId: "tc-inspect-1",
        candidateId: "candidate-1",
        documentRevision: 2,
      },
    });

    transport.subscriber?.onItem(
      event(
        "m-5",
        "cursor-5",
        "tool_call.requested",
        {
          summary: "请求执行 motion.inspect。",
          toolCall: {
            toolCallId: "tc-inspect-2",
            name: "motion.inspect",
            arguments: { targetId: "pump-1" },
          },
        },
        "turn-motion",
      ),
    );
    await vi.waitFor(() => expect(execute).toHaveBeenCalledTimes(2));
    transport.subscriber?.onItem(
      event("m-6", "cursor-6", "turn.completed", { status: "completed" }, "turn-motion"),
    );

    expect(client.getSnapshot().timeline.some((item) => item.kind === "batch")).toBe(false);
    expect(commitAgentDocument).not.toHaveBeenCalled();
    expect(transport.commands.some((cmd) => cmd.commandType === "tool.receipt")).toBe(false);
    client.dispose();
  });

  it("enforces read_only_mode, delete approval gate, stale approval invalidation, lease, and receipt for motion edits", async () => {
    const transport = new FakeAgentTransport();
    const commitAgentDocument = vi.fn(async (req: { afterRevision: number }) => ({
      commitId: `commit-${req.afterRevision}`,
      revision: req.afterRevision,
    }));
    let revision = 2;
    let writable = false;
    const execute = vi.fn((toolCall: AgentEditorToolCall) => {
      if (toolCall.name === "motion.rule.delete") {
        revision += 1;
        return {
          toolCallId: toolCall.toolCallId,
          name: toolCall.name,
          status: "changed" as const,
          summary: "已删除规则。",
          data: {
            previousDocumentRevision: revision - 1,
            documentRevision: revision,
            targetId: toolCall.arguments.targetId,
            ruleKind: toolCall.arguments.ruleKind,
            ...(toolCall.arguments.ruleId ? { ruleId: toolCall.arguments.ruleId } : {}),
          },
        };
      }
      throw new Error(`Unexpected tool ${toolCall.name}`);
    });
    const client = createAgentClient({
      config: {
        documentRef: "document-1",
        transport,
        serverCapabilities: v1Capabilities,
        documentCommitAdapter: { commitAgentDocument },
        onDiagnostic: vi.fn(),
      },
      ownerId: "owner-1",
      toolPort: {
        execute,
        canWrite: () => writable,
        getDocumentRevision: () => revision,
        getDocumentNodeCount: () => 2,
        exportDocument: () => ({ revision }),
        restoreDocument: () => true,
        clearHighlights: () => undefined,
      },
      createId: (() => {
        let i = 0;
        return () => `id-${++i}`;
      })(),
      clock: () => new Date("2026-12-24T00:00:00.000Z"),
    });
    await client.start();
    transport.subscriber?.onItem(
      event("c-1", "cursor-1", "conversation.created", { title: "编辑会话" }),
    );
    transport.subscriber?.onItem(event("c-2", "cursor-2", "conversation.selected", {}));
    transport.subscriber?.onItem(
      event("l-1", "cursor-3", "write_lease.acquired", {
        ownerId: "owner-1",
        fencingToken: 5,
        renewedAt: "2026-12-24T00:00:00.000Z",
        expiresAt: "2026-12-24T00:10:00.000Z",
      }),
    );

    // Read-only mode blocks persistent motion tool before approval or commit
    transport.subscriber?.onItem(
      event(
        "ro-1",
        "cursor-4",
        "tool_call.requested",
        {
          summary: "删除旋转规则",
          argumentsHash: "a".repeat(64),
          toolCall: {
            toolCallId: "tc-ro",
            name: "motion.rule.delete",
            arguments: {
              targetId: "pump-1",
              ruleKind: "rotation",
              expectedRevision: 2,
              fencingToken: 5,
            },
          },
        },
        "turn-ro",
      ),
    );
    await vi.waitFor(() =>
      expect(
        transport.commands.some(
          (cmd) => cmd.commandType === "tool.result" && cmd.payload.result.toolCallId === "tc-ro",
        ),
      ).toBe(true),
    );
    expect(transport.commands.at(-1)).toMatchObject({
      commandType: "tool.result",
      payload: {
        result: { status: "rejected", data: { error: { code: "read_only_mode" } } },
      },
    });
    expect(transport.commands.some((cmd) => cmd.commandType === "tool.request_approval")).toBe(
      false,
    );
    expect(execute).not.toHaveBeenCalled();

    // Writable mode: motion.rule.delete requests approval first
    writable = true;
    const deleteToolCall = {
      toolCallId: "tc-del-1",
      name: "motion.rule.delete",
      arguments: {
        targetId: "pump-1",
        ruleKind: "styles",
        ruleId: "fault-red",
        expectedRevision: 2,
        fencingToken: 5,
      },
    } as const;
    transport.subscriber?.onItem(
      event(
        "del-1",
        "cursor-5",
        "tool_call.requested",
        {
          summary: "删除故障红样式",
          argumentsHash: "b".repeat(64),
          toolCall: deleteToolCall,
        },
        "turn-del",
      ),
    );
    await vi.waitFor(() =>
      expect(transport.commands.some((cmd) => cmd.commandType === "tool.request_approval")).toBe(
        true,
      ),
    );
    const approvalCmd = transport.commands.find(
      (cmd) => cmd.commandType === "tool.request_approval",
    )!;
    if (approvalCmd.commandType !== "tool.request_approval") throw new Error("expected approval");
    const proposal = approvalCmd.payload.proposal;
    expect(proposal.targetIds).toEqual(["pump-1"]);
    transport.subscriber?.onItem(
      event(
        "del-2",
        "cursor-6",
        "tool_call.approval_resolved",
        {
          proposalId: proposal.proposalId,
          toolCallId: "tc-del-1",
          decision: "approved",
        },
        "turn-del",
      ),
    );

    // Changing ruleId invalidates old approval (stale_approval)
    const tamperedDeleteCall = {
      ...deleteToolCall,
      toolCallId: "tc-del-tampered",
      arguments: { ...deleteToolCall.arguments, ruleId: "other-rule" },
    } as const;
    transport.subscriber?.onItem(
      event(
        "del-3",
        "cursor-7",
        "tool_call.requested",
        {
          summary: "尝试篡改目标规则",
          approvedProposalId: proposal.proposalId,
          argumentsHash: "c".repeat(64),
          toolCall: tamperedDeleteCall,
        },
        "turn-del",
      ),
    );
    await vi.waitFor(() =>
      expect(
        transport.commands.some(
          (cmd) =>
            cmd.commandType === "tool.result" &&
            cmd.payload.result.toolCallId === "tc-del-tampered" &&
            cmd.payload.result.status === "rejected" &&
            "error" in cmd.payload.result.data &&
            cmd.payload.result.data.error.code === "stale_approval",
        ),
      ).toBe(true),
    );
    expect(execute).not.toHaveBeenCalled();

    // Changing revision also invalidates old approval
    revision = 3;
    const staleRevCall = {
      ...deleteToolCall,
      toolCallId: "tc-del-stale-rev",
    } as const;
    transport.subscriber?.onItem(
      event(
        "del-3b",
        "cursor-8",
        "tool_call.requested",
        {
          summary: "尝试在过期 revision 执行批准",
          approvedProposalId: proposal.proposalId,
          argumentsHash: "b".repeat(64),
          toolCall: staleRevCall,
        },
        "turn-del",
      ),
    );
    await vi.waitFor(() =>
      expect(
        transport.commands.some(
          (cmd) =>
            cmd.commandType === "tool.result" &&
            cmd.payload.result.toolCallId === "tc-del-stale-rev" &&
            cmd.payload.result.status === "rejected" &&
            "error" in cmd.payload.result.data &&
            cmd.payload.result.data.error.code === "stale_approval",
        ),
      ).toBe(true),
    );
    expect(execute).not.toHaveBeenCalled();

    // Exact approved target + revision executes and produces Execution Receipt
    revision = 2;
    transport.subscriber?.onItem(
      event(
        "del-4",
        "cursor-9",
        "tool_call.requested",
        {
          summary: "执行已批准删除",
          approvedProposalId: proposal.proposalId,
          argumentsHash: "b".repeat(64),
          toolCall: deleteToolCall,
        },
        "turn-del",
      ),
    );
    await vi.waitFor(() =>
      expect(transport.commands.some((cmd) => cmd.commandType === "tool.receipt")).toBe(true),
    );
    expect(execute).toHaveBeenCalledTimes(1);
    expect(commitAgentDocument).toHaveBeenCalledTimes(1);
    client.dispose();
  });

  it("blocks writes after batch proposal rejection, target change, withdrawal (stopTurn), or steering, and supports partial batch failure undo", async () => {
    const transport = new FakeAgentTransport();
    let revision = 5;
    let commitShouldFail = false;
    const executedIds: string[] = [];
    let batchTipActive = true;
    const undoBatch = vi.fn(() => {
      if (!batchTipActive) return false;
      batchTipActive = false;
      return true;
    });
    const rollbackLatestBatchEntry = vi.fn(() => true);
    const execute = vi.fn((toolCall: AgentEditorToolCall) => {
      executedIds.push(toolCall.toolCallId);
      if (toolCall.name === "motion.preset.save") {
        revision += 1;
        return {
          toolCallId: toolCall.toolCallId,
          name: toolCall.name,
          status: "changed" as const,
          summary: "已保存自定义预设。",
          data: {
            previousDocumentRevision: revision - 1,
            documentRevision: revision,
            sourceNodeId: toolCall.arguments.sourceNodeId,
            entryId: "preset-custom-1",
            version: "v1",
            name: toolCall.arguments.name,
            kind: toolCall.arguments.kind,
            templateRef: null,
          },
        };
      }
      if (toolCall.name === "motion.batch.apply") {
        revision += 1;
        return {
          toolCallId: toolCall.toolCallId,
          name: toolCall.name,
          status: "changed" as const,
          summary: `已批量应用至 ${toolCall.arguments.targetIds.length} 台泵。`,
          data: {
            previousDocumentRevision: revision - 1,
            documentRevision: revision,
            appliedTargetIds: [...toolCall.arguments.targetIds],
            appliedCount: toolCall.arguments.targetIds.length,
            sourceKind: toolCall.arguments.source.kind,
            referenceChanges: {
              attached: 0,
              updated: 0,
              detached: 0,
              replaced: 0,
              unchanged: toolCall.arguments.targetIds.length,
              skippedConflict: 0,
            },
          },
        };
      }
      throw new Error(`Unexpected tool ${toolCall.name}`);
    });
    const commitAgentDocument = vi.fn(async () => {
      if (commitShouldFail) throw new Error("host disk full");
      return { commitId: `commit-${revision}`, revision };
    });

    const client = createAgentClient({
      config: {
        ...config(transport),
        documentCommitAdapter: { commitAgentDocument },
      },
      toolPort: {
        execute,
        canWrite: () => true,
        getDocumentRevision: () => revision,
        getDocumentNodeCount: () => 12,
        exportDocument: () => ({ revision }),
        restoreDocument: () => true,
        rollbackLatestBatchEntry,
        canUndoBatch: () => batchTipActive,
        undoBatch,
        clearHighlights: () => {},
      },
      ownerId: "owner-batch",
      clock: () => new Date("2026-12-24T00:00:00.000Z"),
    });

    await client.start();
    transport.subscriber?.onItem(
      event("bc-1", "cursor-1", "conversation.created", { title: "批量会话" }),
    );
    transport.subscriber?.onItem(event("bc-2", "cursor-2", "conversation.selected", {}));
    transport.subscriber?.onItem(
      event("bl-1", "cursor-3", "write_lease.acquired", {
        ownerId: "owner-batch",
        fencingToken: 7,
        renewedAt: "2026-12-24T00:00:00.000Z",
        expiresAt: "2026-12-24T00:10:00.000Z",
      }),
    );

    // 1. Threshold 2 (3 of 12 = 25%) requests approval -> user rejects -> late execution blocked
    const threePumpsCall = {
      toolCallId: "tc-batch-reject",
      name: "motion.batch.apply",
      arguments: {
        source: { kind: "library", entryId: "preset-custom-1" },
        targetIds: ["pump-1", "pump-2", "pump-3"],
        expectedRevision: 5,
        fencingToken: 7,
      },
    } as const;
    transport.subscriber?.onItem(
      event(
        "be-1",
        "cursor-4",
        "tool_call.requested",
        {
          summary: "批量配置 3 台泵",
          argumentsHash: "a".repeat(64),
          toolCall: threePumpsCall,
        },
        "turn-reject",
      ),
    );
    await vi.waitFor(() => expect(client.getSnapshot().pendingApproval).toBeDefined());
    const rejectedProposalId = client.getSnapshot().pendingApproval!.proposal.proposalId;
    await expect(client.rejectActionProposal()).resolves.toBe(true);
    expect(client.getSnapshot().pendingApproval).toBeUndefined();
    // Even if server erroneously re-dispatches with rejectedProposalId, client blocks write
    transport.subscriber?.onItem(
      event(
        "be-2",
        "cursor-5",
        "tool_call.requested",
        {
          summary: "误重放被拒绝的提案",
          approvedProposalId: rejectedProposalId,
          argumentsHash: "a".repeat(64),
          toolCall: threePumpsCall,
        },
        "turn-reject",
      ),
    );
    await vi.waitFor(() =>
      expect(
        transport.commands.some(
          (cmd) =>
            cmd.commandType === "tool.result" &&
            cmd.payload.result.toolCallId === "tc-batch-reject" &&
            cmd.payload.result.status === "rejected" &&
            "error" in cmd.payload.result.data &&
            cmd.payload.result.data.error.code === "stale_approval",
        ),
      ).toBe(true),
    );
    expect(executedIds).toEqual([]);

    // 2. Withdrawal via stopTurn invalidates approval so late re-dispatch never writes
    const withdrawCall = {
      toolCallId: "tc-batch-withdraw",
      name: "motion.batch.apply",
      arguments: {
        source: { kind: "library", entryId: "preset-custom-1" },
        targetIds: ["pump-1", "pump-2", "pump-3"],
        expectedRevision: 5,
        fencingToken: 7,
      },
    } as const;
    transport.subscriber?.onItem(
      event("bw-0", "cursor-6", "turn.started", { status: "running" }, "turn-withdraw"),
    );
    transport.subscriber?.onItem(
      event(
        "bw-1",
        "cursor-7",
        "tool_call.requested",
        {
          summary: "等待确认后撤回",
          argumentsHash: "b".repeat(64),
          toolCall: withdrawCall,
        },
        "turn-withdraw",
      ),
    );
    await vi.waitFor(() => expect(client.getSnapshot().pendingApproval).toBeDefined());
    const withdrawProposalId = client.getSnapshot().pendingApproval!.proposal.proposalId;
    await expect(client.stopTurn()).resolves.toBe(true);
    transport.subscriber?.onItem(
      event("bw-2", "cursor-8", "turn.stopped", { status: "stopped" }, "turn-withdraw"),
    );
    transport.subscriber?.onItem(
      event(
        "bw-3",
        "cursor-9",
        "tool_call.requested",
        {
          summary: "撤回后迟到的批准请求",
          approvedProposalId: withdrawProposalId,
          argumentsHash: "b".repeat(64),
          toolCall: withdrawCall,
        },
        "turn-withdraw",
      ),
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(executedIds).toEqual([]);

    // 3. Partial batch failure: Step 1 preset.save commits, Step 2 batch.apply host commit fails -> rollback + partialTurn + batch undo
    transport.subscriber?.onItem(
      event("bp-0", "cursor-10", "turn.started", { status: "running" }, "turn-partial"),
    );
    transport.subscriber?.onItem(
      event(
        "bp-1",
        "cursor-11",
        "tool_call.requested",
        {
          summary: "保存自定义预设",
          argumentsHash: "c".repeat(64),
          toolCall: {
            toolCallId: "tc-save-1",
            name: "motion.preset.save",
            arguments: {
              sourceNodeId: "pump-src",
              name: "冷站预设",
              kind: "preset",
              expectedRevision: 5,
              fencingToken: 7,
            },
          },
        },
        "turn-partial",
      ),
    );
    await vi.waitFor(() =>
      expect(
        transport.commands.some(
          (cmd) =>
            cmd.commandType === "tool.receipt" && cmd.payload.receipt.toolCallId === "tc-save-1",
        ),
      ).toBe(true),
    );
    const saveReceiptCmd = transport.commands.find(
      (cmd) => cmd.commandType === "tool.receipt" && cmd.payload.receipt.toolCallId === "tc-save-1",
    )!;
    if (saveReceiptCmd.commandType !== "tool.receipt") throw new Error("expected receipt");
    const batchId = saveReceiptCmd.payload.receipt.batchId;

    // Step 2: batch apply fails on host commit -> rolls back latest entry, reports document_commit_failed
    commitShouldFail = true;
    transport.subscriber?.onItem(
      event(
        "bp-2",
        "cursor-12",
        "tool_call.requested",
        {
          summary: "批量应用 2 台泵",
          argumentsHash: "d".repeat(64),
          toolCall: {
            toolCallId: "tc-batch-fail",
            name: "motion.batch.apply",
            arguments: {
              source: { kind: "library", entryId: "preset-custom-1" },
              targetIds: ["pump-1", "pump-2"],
              expectedRevision: 6,
              fencingToken: 7,
            },
          },
        },
        "turn-partial",
      ),
    );
    await vi.waitFor(() =>
      expect(
        transport.commands.some(
          (cmd) =>
            cmd.commandType === "tool.result" &&
            cmd.payload.result.toolCallId === "tc-batch-fail" &&
            cmd.payload.result.status === "failed",
        ),
      ).toBe(true),
    );
    expect(rollbackLatestBatchEntry).toHaveBeenCalledWith(batchId);

    // Server projects turn.partially_completed listing completed + incomplete honestly
    transport.subscriber?.onItem({
      ...event(
        "bp-3",
        "cursor-13",
        "turn.partially_completed",
        {
          status: "partially_completed",
          completed: [
            { toolCallId: "tc-save-1", name: "motion.preset.save", summary: "已保存自定义预设。" },
          ],
          incomplete: [
            {
              toolCallId: "tc-batch-fail",
              name: "motion.batch.apply",
              summary: "宿主文档提交失败，已恢复最后确认状态。",
            },
          ],
          error: { code: "document_commit_failed", message: "host disk full" },
        },
        "turn-partial",
      ),
      batchId,
    });
    expect(client.getSnapshot().partialTurn).toMatchObject({
      batchId,
      completed: [{ toolCallId: "tc-save-1", name: "motion.preset.save" }],
      incomplete: [{ toolCallId: "tc-batch-fail", name: "motion.batch.apply" }],
    });
    expect(client.canUndoPartialResults()).toBe(true);
    expect(client.undoPartialResults()).toBe(true);
    expect(undoBatch).toHaveBeenCalledWith(batchId);
    expect(client.canUndoPartialResults()).toBe(false);

    // 4. Steering expires pending approval monotonically so late approval_resolved("approved") cannot re-approve or execute
    const steerCall = {
      toolCallId: "tc-batch-steer",
      name: "motion.batch.apply",
      arguments: {
        source: { kind: "library", entryId: "preset-custom-1" },
        targetIds: ["pump-1", "pump-2", "pump-3"],
        expectedRevision: revision,
        fencingToken: 7,
      },
    } as const;
    const executedCountBeforeSteer = executedIds.length;
    transport.subscriber?.onItem(
      event("bs-0", "cursor-14", "turn.started", { status: "running" }, "turn-steer"),
    );
    transport.subscriber?.onItem(
      event(
        "bs-1",
        "cursor-15",
        "tool_call.requested",
        {
          summary: "等待确认后转向",
          argumentsHash: "e".repeat(64),
          toolCall: steerCall,
        },
        "turn-steer",
      ),
    );
    await vi.waitFor(() => expect(client.getSnapshot().pendingApproval).toBeDefined());
    const steerProposalId = client.getSnapshot().pendingApproval!.proposal.proposalId;
    transport.subscriber?.onItem(
      event(
        "bs-2",
        "cursor-16",
        "steering_message.created",
        { messageId: "steer-msg-1", content: "改成只配置前两台" },
        "turn-steer",
      ),
    );
    expect(client.getSnapshot().pendingApproval).toBeUndefined();
    // Late approval_resolved("approved") must NOT resurrect the steered proposal
    transport.subscriber?.onItem(
      event(
        "bs-3",
        "cursor-17",
        "tool_call.approval_resolved",
        {
          proposalId: steerProposalId,
          toolCallId: "tc-batch-steer",
          decision: "approved",
        },
        "turn-steer",
      ),
    );
    transport.subscriber?.onItem(
      event(
        "bs-4",
        "cursor-18",
        "tool_call.requested",
        {
          summary: "转向后迟到执行",
          approvedProposalId: steerProposalId,
          argumentsHash: "e".repeat(64),
          toolCall: steerCall,
        },
        "turn-steer",
      ),
    );
    await vi.waitFor(() =>
      expect(
        transport.commands.some(
          (cmd) =>
            cmd.commandType === "tool.result" &&
            cmd.payload.result.toolCallId === "tc-batch-steer" &&
            cmd.payload.result.status === "rejected" &&
            "error" in cmd.payload.result.data &&
            cmd.payload.result.data.error.code === "stale_approval",
        ),
      ).toBe(true),
    );
    expect(executedIds.length).toBe(executedCountBeforeSteer);

    // 5. stopAndStartNewTurn immediately stops turn and blocks late approval_requested resurrection
    const stopStartCall = { ...steerCall, toolCallId: "tc-batch-stop-start" } as const;
    transport.subscriber?.onItem(
      event("bss-0", "cursor-19", "turn.started", { status: "running" }, "turn-stop-start"),
    );
    transport.subscriber?.onItem(
      event(
        "bss-1",
        "cursor-20",
        "tool_call.requested",
        {
          summary: "等待确认后切换新意图",
          argumentsHash: "f".repeat(64),
          toolCall: stopStartCall,
        },
        "turn-stop-start",
      ),
    );
    await vi.waitFor(() => expect(client.getSnapshot().pendingApproval).toBeDefined());
    const stoppedProposal = client.getSnapshot().pendingApproval!.proposal;
    await expect(client.stopAndStartNewTurn("重新规划泵组")).resolves.toBe(true);
    expect(client.getSnapshot().pendingApproval).toBeUndefined();
    // Late approval_requested for the stopped turn must NOT resurrect pendingApproval
    transport.subscriber?.onItem(
      event(
        "bss-2",
        "cursor-21",
        "tool_call.approval_requested",
        { proposal: stoppedProposal },
        "turn-stop-start",
      ),
    );
    expect(client.getSnapshot().pendingApproval).toBeUndefined();
    transport.subscriber?.onItem(
      event(
        "bss-3",
        "cursor-22",
        "tool_call.requested",
        {
          summary: "停止并新开回合后的迟到调用",
          approvedProposalId: stoppedProposal.proposalId,
          argumentsHash: "f".repeat(64),
          toolCall: stopStartCall,
        },
        "turn-stop-start",
      ),
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(executedIds.length).toBe(executedCountBeforeSteer);
    client.dispose();
  });

  it("enforces approval gates, stale revision checks, commit rollback, receipts, and batch undo for Catalog v8 scenario tools", async () => {
    const transport = new FakeAgentTransport();
    let revision = 4;
    let commitShouldFail = false;
    let batchTipActive = false;
    const executedIds: string[] = [];
    const marker = {
      isSimulated: true as const,
      source: "artificial_inputs" as const,
      canvasPurpose: "training" as const,
      liveSnapshotIncluded: false as const,
      deviceControlAllowed: false as const,
      label: "模拟演示（仅人工输入，不保存现场快照、不控制设备）",
    };
    const undoBatch = vi.fn(() => {
      if (!batchTipActive) return false;
      batchTipActive = false;
      return true;
    });
    const rollbackLatestBatchEntry = vi.fn(() => true);
    const execute = vi.fn((toolCall: AgentEditorToolCall) => {
      executedIds.push(toolCall.toolCallId);
      if (toolCall.name === "motion.sequence.apply") {
        revision += 1;
        batchTipActive = true;
        return {
          toolCallId: toolCall.toolCallId,
          name: toolCall.name,
          status: "changed" as const,
          summary: "已应用模拟演示序列。",
          data: {
            previousDocumentRevision: revision - 1,
            documentRevision: revision,
            simulationMarker: marker,
            appliedTargetIds: toolCall.arguments.steps.map((s) => s.targetId),
            clearedTargetIds: toolCall.arguments.clearTargetIds ?? [],
            stepCount: toolCall.arguments.steps.length,
            durationMs: 500,
            openEnded: false,
            timeline: [],
            waitingSignals: { conditions: [], events: [] },
            warnings: [],
          },
        };
      }
      if (toolCall.name === "motion.scenario.save") {
        revision += 1;
        batchTipActive = true;
        return {
          toolCallId: toolCall.toolCallId,
          name: toolCall.name,
          status: "changed" as const,
          summary: `已保存模拟场景「${toolCall.arguments.name}」。`,
          data: {
            previousDocumentRevision: revision - 1,
            documentRevision: revision,
            simulationMarker: marker,
            name: toolCall.arguments.name,
            overwroteExisting: Boolean(toolCall.arguments.overwriteExisting),
            frameCount: toolCall.arguments.frames.length,
            durationMs: 0,
            affectedNodeIds: [],
            timeline: [],
          },
        };
      }
      throw new Error(`Unexpected tool ${toolCall.name}`);
    });
    const commitAgentDocument = vi.fn(async () => {
      if (commitShouldFail) throw new Error("host write failed");
      return { commitId: `commit-${revision}`, revision };
    });

    const client = createAgentClient({
      config: {
        ...config(transport),
        documentCommitAdapter: { commitAgentDocument },
      },
      toolPort: {
        execute,
        canWrite: () => true,
        getDocumentRevision: () => revision,
        getDocumentNodeCount: () => 4,
        exportDocument: () => ({ revision }),
        restoreDocument: () => true,
        rollbackLatestBatchEntry,
        canUndoBatch: () => batchTipActive,
        undoBatch,
        clearHighlights: () => {},
      },
      ownerId: "owner-scenario",
      clock: () => new Date("2026-12-24T00:00:00.000Z"),
    });

    await client.start();
    transport.subscriber?.onItem(
      event("sc-1", "cursor-1", "conversation.created", { title: "演示会话" }),
    );
    transport.subscriber?.onItem(event("sc-2", "cursor-2", "conversation.selected", {}));
    transport.subscriber?.onItem(
      event("sc-3", "cursor-3", "write_lease.acquired", {
        ownerId: "owner-scenario",
        fencingToken: 9,
        renewedAt: "2026-12-24T00:00:00.000Z",
        expiresAt: "2026-12-24T01:00:00.000Z",
      }),
    );

    const step = (targetId: string) => ({
      targetId,
      duration: 500,
      inputs: [
        {
          connectionId: "station",
          deviceId: "pump",
          propertyId: "t",
          kind: "number" as const,
          value: 1,
        },
      ],
    });
    const largeSeqCall = {
      toolCallId: "tc-seq-3",
      name: "motion.sequence.apply",
      arguments: {
        steps: [step("pump-1"), step("pipe-1"), step("valve-1")],
        expectedRevision: 4,
        fencingToken: 9,
      },
    } as const;

    // 1. 3/4 >= 25% requests approval; rejecting prevents execution
    transport.subscriber?.onItem(
      event("sc-4", "cursor-4", "turn.started", { status: "running" }, "turn-seq-reject"),
    );
    transport.subscriber?.onItem(
      event(
        "sc-5",
        "cursor-5",
        "tool_call.requested",
        { summary: "应用 3 步演示", argumentsHash: "1".repeat(64), toolCall: largeSeqCall },
        "turn-seq-reject",
      ),
    );
    await vi.waitFor(() => expect(client.getSnapshot().pendingApproval).toBeDefined());
    await client.rejectActionProposal();
    expect(executedIds).toEqual([]);

    // 2. Approved overwriteExisting scenario succeeds with receipt, then stale revision blocks late execution
    const overwriteCall = {
      toolCallId: "tc-scn-ow",
      name: "motion.scenario.save",
      arguments: {
        name: "故障演示",
        frames: [{ at: 0, inputs: step("pump-1").inputs }],
        overwriteExisting: true,
        expectedRevision: 4,
        fencingToken: 9,
      },
    } as const;
    transport.subscriber?.onItem(
      event("sc-6", "cursor-6", "turn.started", { status: "running" }, "turn-scn-ow"),
    );
    transport.subscriber?.onItem(
      event(
        "sc-7",
        "cursor-7",
        "tool_call.requested",
        { summary: "覆盖保存场景", argumentsHash: "2".repeat(64), toolCall: overwriteCall },
        "turn-scn-ow",
      ),
    );
    await vi.waitFor(() => expect(client.getSnapshot().pendingApproval).toBeDefined());
    const owProposal = client.getSnapshot().pendingApproval!.proposal;
    transport.subscriber?.onItem(
      event(
        "sc-7b",
        "cursor-7b",
        "tool_call.approval_resolved",
        {
          proposalId: owProposal.proposalId,
          toolCallId: overwriteCall.toolCallId,
          decision: "approved",
        },
        "turn-scn-ow",
      ),
    );
    transport.subscriber?.onItem(
      event(
        "sc-8",
        "cursor-8",
        "tool_call.requested",
        {
          summary: "已批准覆盖",
          approvedProposalId: owProposal.proposalId,
          argumentsHash: "2".repeat(64),
          toolCall: overwriteCall,
        },
        "turn-scn-ow",
      ),
    );
    await vi.waitFor(() =>
      expect(
        transport.commands.some(
          (cmd) =>
            cmd.commandType === "tool.receipt" && cmd.payload.receipt.toolCallId === "tc-scn-ow",
        ),
      ).toBe(true),
    );
    expect(executedIds).toEqual(["tc-scn-ow"]);

    // 3. Host commit failure rolls back and discloses document_commit_failed
    commitShouldFail = true;
    const failSeqCall = {
      toolCallId: "tc-seq-fail",
      name: "motion.sequence.apply",
      arguments: {
        steps: [step("pump-1")],
        expectedRevision: revision,
        fencingToken: 9,
      },
    } as const;
    transport.subscriber?.onItem(
      event("sc-9", "cursor-9", "turn.started", { status: "running" }, "turn-seq-fail"),
    );
    transport.subscriber?.onItem(
      event(
        "sc-10",
        "cursor-10",
        "tool_call.requested",
        { summary: "单步提交失败", argumentsHash: "3".repeat(64), toolCall: failSeqCall },
        "turn-seq-fail",
      ),
    );
    await vi.waitFor(() =>
      expect(
        transport.commands.some(
          (cmd) =>
            cmd.commandType === "tool.result" &&
            cmd.payload.result.toolCallId === "tc-seq-fail" &&
            cmd.payload.result.status === "failed" &&
            "error" in cmd.payload.result.data &&
            cmd.payload.result.data.error.code === "document_commit_failed",
        ),
      ).toBe(true),
    );
    expect(rollbackLatestBatchEntry).toHaveBeenCalled();

    // 4. Stale approval (revision changed) cannot execute
    revision += 1;
    transport.subscriber?.onItem(
      event(
        "sc-11",
        "cursor-11",
        "tool_call.requested",
        {
          summary: "过期授权重放",
          approvedProposalId: owProposal.proposalId,
          argumentsHash: "2".repeat(64),
          toolCall: { ...overwriteCall, toolCallId: "tc-scn-ow-stale" },
        },
        "turn-scn-ow",
      ),
    );
    await vi.waitFor(() =>
      expect(
        transport.commands.some(
          (cmd) =>
            cmd.commandType === "tool.result" &&
            cmd.payload.result.toolCallId === "tc-scn-ow-stale" &&
            cmd.payload.result.status === "rejected" &&
            "error" in cmd.payload.result.data &&
            cmd.payload.result.data.error.code === "stale_approval",
        ),
      ).toBe(true),
    );
    expect(executedIds).toEqual(["tc-scn-ow", "tc-seq-fail"]);
    client.dispose();
  });

  it("executes motion.audit as a pure query turn in read-only mode without lease, batch, or commit, then repairs via controlled write tool", async () => {
    const transport = new FakeAgentTransport();
    let revision = 2;
    let writable = false;
    const commitAgentDocument = vi.fn(async () => ({ commitId: `commit-${revision}`, revision }));
    const undoBatch = vi.fn(() => true);
    const execute = vi.fn((toolCall: { toolCallId: string; name: string }) => {
      if (toolCall.name === "motion.audit") {
        return {
          toolCallId: toolCall.toolCallId,
          name: "motion.audit" as const,
          status: "noop" as const,
          summary: "审计完成：发现 1 个静态替代警告（估计）。",
          data: {
            documentRevision: revision,
            scope: { limit: 100, totalFindings: 0, truncated: false },
            summaryCounts: {
              total: 0,
              error: 0,
              warning: 0,
              affectedNodeCount: 0,
              byCategory: {
                conflict: 0,
                binding: 0,
                static_alternative: 0,
                package_resource: 0,
                performance: 0,
                safety: 0,
                sequence: 0,
                target: 0,
                illustration: 0,
                fallback: 0,
              },
            },
            affectedNodes: [],
            findings: [],
            manager: {
              totalRules: 0,
              enabledRules: 0,
              activeRules: 0,
              disabledRules: 0,
              pendingRules: 0,
              errorRules: 0,
              byKind: {
                rotation: 0,
                styles: 0,
                rangeFill: 0,
                mechanical: 0,
                transform: 0,
                emphasis: 0,
                travel: 0,
                trace: 0,
                events: 0,
                custom: 0,
                flow: 0,
              },
              flaggedRows: [],
            },
            publishCheck: {
              canPublish: true,
              policyModified: false as const,
              activeRuleBudget: 100,
              errorCount: 0,
              warningCount: 0,
              countsByCode: {
                sequence: 0,
                invalid: 0,
                calculation: 0,
                target: 0,
                binding: 0,
                unverified: 0,
                unit: 0,
                fallback: 0,
                staticAlternative: 0,
                illustration: 0,
                performance: 0,
                flash: 0,
                conflict: 0,
              },
            },
            projectPackage: {
              readyForExport: true,
              missingResourceCount: 0,
              missingPartCount: 0,
              missingExtensionCount: 0,
              safetyIssueCount: 0,
              estimatedPayloadBytes: 512,
              packageLimitBytes: 33554432,
              sizeIsEstimate: true,
              preflightItems: [],
            },
            performance: {
              evidenceBasis: "estimated" as const,
              isEstimate: true,
              hasMeasuredFrameTime: false,
              complianceStatus: "unverified_estimate" as const,
              disclaimer: "无帧耗时实测数据：估计结果。",
              measuredMetrics: null,
              staticLoad: {
                nodeCount: 2,
                totalRuleCount: 0,
                enabledRuleCount: 0,
                activeRuleBudget: 100,
                estimatedActiveMotionCount: 0,
                blinkCount: 0,
                heavyEffectCount: 0,
                budgetExceeded: false,
              },
              hotspotNodeIds: [],
            },
            bindingDiagnostics: [],
            privacy: {
              credentialsIncluded: false as const,
              rawValuesRedacted: true,
              redactedInputCount: 0,
              authorizedInputCount: 0,
            },
            readOnlyAudit: {
              mutatedDocument: false as const,
              modifiedPublishPolicy: false as const,
              repairRequiresWriteTool: true as const,
            },
          },
        };
      }
      if (toolCall.name === "motion.style.upsert") {
        const prev = revision;
        revision += 1;
        return {
          toolCallId: toolCall.toolCallId,
          name: "motion.style.upsert" as const,
          status: "changed" as const,
          summary: "已补充静态替代文字标记。",
          data: {
            previousDocumentRevision: prev,
            documentRevision: revision,
            targetId: "rect-1",
            ruleKind: "styles" as const,
            ruleId: "static-text",
          },
        };
      }
      throw new Error(`Unexpected tool ${toolCall.name}`);
    });

    const client = createAgentClient({
      config: { ...config(transport), documentCommitAdapter: { commitAgentDocument } },
      toolPort: {
        execute,
        canWrite: () => writable,
        getDocumentRevision: () => revision,
        getDocumentNodeCount: () => 5,
        exportDocument: () => ({ revision }),
        restoreDocument: () => true,
        rollbackLatestBatchEntry: () => true,
        canUndoBatch: () => true,
        undoBatch,
        clearHighlights: () => {},
      },
      ownerId: "owner-audit",
      clock: () => new Date("2026-12-24T00:00:00.000Z"),
    });

    await client.start();
    transport.subscriber?.onItem(
      event("au-1", "cursor-1", "conversation.created", { title: "审计会话" }),
    );
    transport.subscriber?.onItem(event("au-2", "cursor-2", "conversation.selected", {}));

    // Pure query in read-only mode succeeds without lease, batch, or document commit
    transport.subscriber?.onItem(
      event(
        "au-3",
        "cursor-3",
        "tool_call.requested",
        {
          summary: "执行工程风险审计",
          toolCall: {
            toolCallId: "tc-audit-ro",
            name: "motion.audit",
            arguments: {},
          },
        },
        "turn-audit",
      ),
    );
    await vi.waitFor(() =>
      expect(
        transport.commands.some(
          (cmd) =>
            cmd.commandType === "tool.result" &&
            cmd.payload.result.toolCallId === "tc-audit-ro" &&
            cmd.payload.result.status === "noop",
        ),
      ).toBe(true),
    );
    expect(commitAgentDocument).not.toHaveBeenCalled();
    expect(transport.commands.some((cmd) => cmd.commandType === "tool.receipt")).toBe(false);
    expect(revision).toBe(2);

    // Follow-up user-requested repair goes through controlled write path with lease & commit
    writable = true;
    transport.subscriber?.onItem(
      event("au-4", "cursor-4", "write_lease.acquired", {
        ownerId: "owner-audit",
        fencingToken: 11,
        renewedAt: "2026-12-24T00:00:00.000Z",
        expiresAt: "2026-12-24T01:00:00.000Z",
      }),
    );
    transport.subscriber?.onItem(
      event("au-4b", "cursor-4b", "turn.started", { status: "running" }, "turn-repair"),
    );
    transport.subscriber?.onItem(
      event(
        "au-5",
        "cursor-5",
        "tool_call.requested",
        {
          summary: "补充静态替代提示",
          argumentsHash: "4".repeat(64),
          toolCall: {
            toolCallId: "tc-repair-style",
            name: "motion.style.upsert",
            arguments: {
              targetId: "rect-1",
              rule: {
                id: "static-text",
                name: "运行状态文字",
                enabled: true,
                priority: 50,
                device: { connectionId: "conn-1", deviceId: "dev-1" },
                propertyId: "runningStatus",
                equals: 42,
                signalText: "运行",
              },
              expectedRevision: 2,
              fencingToken: 11,
            },
          },
        },
        "turn-repair",
      ),
    );
    await vi.waitFor(() =>
      expect(
        transport.commands.some(
          (cmd) =>
            cmd.commandType === "tool.receipt" &&
            cmd.payload.receipt.toolCallId === "tc-repair-style" &&
            cmd.payload.receipt.result.status === "changed",
        ),
      ).toBe(true),
    );
    expect(commitAgentDocument).toHaveBeenCalledTimes(1);
    expect(revision).toBe(3);
    client.dispose();
  });
});
