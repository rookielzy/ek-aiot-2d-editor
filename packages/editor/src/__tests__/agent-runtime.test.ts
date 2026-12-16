import { createUuid } from "@ek-aiot/uuid";
import { describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

import {
  AGENT_PROTOCOL_VERSION,
  AGENT_TOOL_CATALOG_VERSION,
  type AgentCapabilities,
  type AgentCommand,
  type AgentCommandAcceptance,
  type AgentEditorToolResult,
  type AgentEditorToolCall,
  type AgentEventSubscriber,
  type AgentEventSubscriptionRequest,
  type AgentTransport,
} from "@ek-aiot/agent-protocol";

import { createEditorToolExecutor, type AgentDocumentCommitRequest } from "../app/agent";
import {
  createAgentClient,
  resolveAgentClientConfig,
  type AgentClientConfig,
} from "@ek-aiot/2d-editor-agent";
import type { EditorToolExecutor } from "../app/agent/editorToolExecutor";
import { createEditorStore } from "../stores/editor.store";
import {
  EditorSchemaVersion,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
} from "../types/schema";

type EditorAgentConfig = AgentClientConfig<EditorDocument>;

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
  batchId?: string,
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
    ...(batchId ? { batchId } : {}),
    occurredAt: "2026-07-30T08:00:00.000Z",
    causationId: "command-1",
    correlationId: "turn-1",
    payload,
  };
}

function createBranchDevice(params: {
  id: string;
  x: number;
  y: number;
  role: "inlet" | "outlet";
  portId: string;
  outwardX: number;
}): NodeInstance {
  return {
    id: params.id,
    type: "device",
    name: params.id,
    visual: {
      x: params.x,
      y: params.y,
      width: 40,
      height: 40,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#0f172a",
      strokeWidth: 1,
    },
    connectionPorts: [
      {
        id: params.portId,
        name: params.portId,
        role: params.role,
        category: "process-piping",
        medium: "water",
        position: { x: params.role === "outlet" ? 1 : 0, y: 0.5 },
        outward: { x: params.outwardX, y: 0 },
      },
    ],
    businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
  };
}

function createBranchMaterials(): MaterialItem[] {
  return [
    {
      type: "rect",
      name: "Rectangle",
      category: "basic_shape",
      thumbnail: "rect.svg",
      defaultVisual: { width: 40, height: 40, renderType: "rect" },
    },
    {
      type: "process_tee",
      name: "Tee",
      category: "hvac",
      thumbnail: "",
      defaultVisual: { width: 40, height: 40, renderType: "rect" },
      connectionPorts: [
        {
          id: "inlet",
          name: "Inlet",
          role: "inlet",
          category: "process-piping",
          medium: "water",
          position: { x: 0, y: 0.5 },
          outward: { x: -1, y: 0 },
        },
        {
          id: "outlet-a",
          name: "Outlet A",
          role: "outlet",
          category: "process-piping",
          medium: "water",
          position: { x: 1, y: 0.25 },
          outward: { x: 1, y: 0 },
        },
        {
          id: "outlet-b",
          name: "Outlet B",
          role: "outlet",
          category: "process-piping",
          medium: "water",
          position: { x: 1, y: 0.75 },
          outward: { x: 1, y: 0 },
        },
      ],
    },
  ];
}

function setupBranchRuntimeStore() {
  setActivePinia(createPinia());
  const store = createEditorStore(`agent-runtime-branch-${createUuid()}`)();
  store.resetDocument(
    {
      schemaVersion: EditorSchemaVersion,
      topologicalConnections: [],
      dataSources: { connections: {}, bindings: {} },
      canvas: structuredClone(store.document.canvas),
      nodes: [
        createBranchDevice({
          id: "pump",
          x: 0,
          y: 80,
          role: "outlet",
          portId: "discharge",
          outwardX: 1,
        }),
        createBranchDevice({
          id: "tank-a",
          x: 240,
          y: 0,
          role: "inlet",
          portId: "inlet",
          outwardX: -1,
        }),
        createBranchDevice({
          id: "tank-b",
          x: 240,
          y: 160,
          role: "inlet",
          portId: "inlet",
          outwardX: -1,
        }),
      ],
    },
    "Agent topology branch runtime fixture",
  );
  store.setMaterials(createBranchMaterials());
  return store;
}

function branchConnections(lastPortId = "inlet") {
  return [
    {
      source: { kind: "external" as const, nodeId: "pump", portId: "discharge" },
      target: { kind: "fitting" as const, portId: "inlet" },
    },
    {
      source: { kind: "fitting" as const, portId: "outlet-a" },
      target: { kind: "external" as const, nodeId: "tank-a", portId: "inlet" },
    },
    {
      source: { kind: "fitting" as const, portId: "outlet-b" },
      target: { kind: "external" as const, nodeId: "tank-b", portId: lastPortId },
    },
  ];
}

describe("shared Agent client with Vue editor tools", () => {
  it("clarifies branch candidates before one resolved pump, tee, and two-tank write", () => {
    const store = setupBranchRuntimeStore();
    const highlight = { show: vi.fn(), clear: vi.fn() };
    const executor = createEditorToolExecutor({ store, highlight });
    const beforeRevision = store.documentRevision;

    expect(
      executor.execute({
        toolCallId: "branch-candidates",
        name: "connections.find",
        arguments: {
          query: { endpointNodeIds: ["pump", "tank-a", "tank-b"] },
          resolveTarget: true,
        },
      }),
    ).toMatchObject({
      status: "needs_clarification",
      data: {
        documentRevision: beforeRevision,
        candidates: [
          { candidateId: "candidate-1", targetId: "tank-a", portId: "inlet" },
          { candidateId: "candidate-2", targetId: "tank-b", portId: "inlet" },
        ],
      },
    });
    expect(store.documentRevision).toBe(beforeRevision);
    expect(highlight.show).toHaveBeenCalledOnce();

    expect(
      executor.execute({
        toolCallId: "branch-unique-port",
        name: "connections.find",
        arguments: {
          query: { endpointNodeIds: ["pump", "tank-a"] },
          resolveTarget: true,
        },
      }),
    ).toMatchObject({
      status: "noop",
      data: {
        documentRevision: beforeRevision,
        items: [
          {
            source: { nodeId: "pump", portId: "discharge" },
            target: { nodeId: "tank-a", portId: "inlet" },
          },
        ],
      },
    });

    const result = executor.execute(
      {
        toolCallId: "branch-create",
        name: "connections.create_branch",
        arguments: {
          fittingMaterialType: "process_tee",
          worldPosition: { x: 140, y: 100 },
          connections: branchConnections(),
          expectedRevision: beforeRevision,
          fencingToken: 1,
        },
      },
      { batchId: "branch-success-batch" },
    );
    expect(result).toMatchObject({
      status: "changed",
      data: {
        previousDocumentRevision: beforeRevision,
        documentRevision: beforeRevision + 1,
        fittingNodeId: expect.any(String),
        connectionIds: [expect.any(String), expect.any(String), expect.any(String)],
        routeNodeIds: [expect.any(String), expect.any(String), expect.any(String)],
      },
    });
    expect(store.document.topologicalConnections).toHaveLength(3);
  });

  it("keeps a failed branch atomic without rolling back an earlier batch effect", () => {
    const store = setupBranchRuntimeStore();
    const executor = createEditorToolExecutor({
      store,
      highlight: { show: vi.fn(), clear: vi.fn() },
    });
    const batchId = "branch-partial-batch";

    expect(
      executor.execute(
        {
          toolCallId: "branch-prior-effect",
          name: "nodes.create",
          arguments: {
            materialType: "rect",
            worldPosition: { x: 360, y: 260 },
            expectedRevision: store.documentRevision,
            fencingToken: 1,
          },
        },
        { batchId },
      ),
    ).toMatchObject({ status: "changed" });
    const revisionAfterPriorEffect = store.documentRevision;
    const documentAfterPriorEffect = store.exportDocument();

    expect(
      executor.execute(
        {
          toolCallId: "branch-internal-failure",
          name: "connections.create_branch",
          arguments: {
            fittingMaterialType: "process_tee",
            worldPosition: { x: 140, y: 100 },
            connections: branchConnections("missing-inlet"),
            expectedRevision: revisionAfterPriorEffect,
            fencingToken: 1,
          },
        },
        { batchId },
      ),
    ).toMatchObject({
      status: "failed",
      data: {
        documentRevision: revisionAfterPriorEffect,
        error: {
          code: "endpoint_not_found",
          details: { nodeId: "tank-b", portId: "missing-inlet" },
        },
      },
    });
    expect(store.documentRevision).toBe(revisionAfterPriorEffect);
    expect(store.exportDocument()).toEqual(documentAfterPriorEffect);
    expect(store.document.topologicalConnections).toEqual([]);
    expect(store.nodes.some((node) => node.type === "process_tee")).toBe(false);
    expect(executor.canUndoBatch?.(batchId)).toBe(true);
  });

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

    const runtime = createAgentClient({ config: createCompleteConfig(transport) });
    await runtime.start();

    expect(runtime.getSnapshot().activeConversationId).toBe("conversation-1");
    expect(runtime.getSnapshot().conversations).toEqual([
      expect.objectContaining({ id: "conversation-1", title: "会话一", status: "active" }),
      expect.objectContaining({ id: "conversation-2", title: "会话二", status: "archived" }),
    ]);
    expect(transport.commands).toEqual([]);
  });

  it("creates, renames, archives, restores, switches, and deletes conversations", async () => {
    let sequence = 0;
    const transport = new FakeAgentTransport();
    const runtime = createAgentClient({
      config: createCompleteConfig(transport),
      createId: () => `id-${++sequence}`,
    });

    await runtime.start();
    const firstId = runtime.getSnapshot().activeConversationId as string;
    await runtime.renameConversation(firstId, "冷站布局");
    const secondId = await runtime.createConversation();
    await runtime.archiveConversation(firstId);
    await runtime.restoreConversation(firstId);
    await runtime.selectConversation(firstId);
    await runtime.deleteConversation(secondId);

    expect(runtime.getSnapshot().activeConversationId).toBe(firstId);
    expect(runtime.getSnapshot().conversations).toEqual([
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
    const runtime = createAgentClient({ config: createCompleteConfig(transport) });
    await runtime.start();

    expect(runtime.getSnapshot().timeline[0]).toMatchObject({ content: "会话二内容" });
    await runtime.selectConversation("conversation-1");
    expect(runtime.getSnapshot().timeline[0]).toMatchObject({ content: "会话一内容" });
  });

  it("rebuilds the same durable timeline after the runtime is refreshed", async () => {
    const transport = new FakeAgentTransport();
    const first = createAgentClient({ config: createCompleteConfig(transport) });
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
    expect(first.getSnapshot().timeline).toHaveLength(2);
    first.dispose();

    const refreshed = createAgentClient({ config: createCompleteConfig(transport) });
    await refreshed.start();

    expect(refreshed.getSnapshot().timeline).toEqual([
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
    expect(refreshed.getSnapshot().cursor).toBe("2");
  });

  it("rebuilds current and historical plan versions and continues with the server budget", async () => {
    const transport = new FakeAgentTransport();
    transport.durableItems.push(
      createEvent("conversation-created", "1", "conversation.created", { title: "长任务" }),
      createEvent("conversation-selected", "2", "conversation.selected", {}),
      createEvent(
        "plan-created",
        "3",
        "plan.created",
        {
          planId: "turn-1:plan",
          version: 1,
          change: "created",
          steps: [
            { stepId: "inspect", title: "检查画布", status: "in_progress" },
            { stepId: "arrange", title: "整理布局", status: "pending" },
          ],
        },
        "document-1",
        "conversation-1",
        "batch-1",
      ),
      createEvent(
        "plan-step-updated",
        "4",
        "plan.updated",
        {
          planId: "turn-1:plan",
          version: 2,
          previousVersion: 1,
          change: "step_updated",
          steps: [
            { stepId: "inspect", title: "检查画布", status: "completed" },
            { stepId: "arrange", title: "整理布局", status: "in_progress" },
          ],
        },
        "document-1",
        "conversation-1",
        "batch-1",
      ),
      createEvent(
        "plan-replanned",
        "5",
        "plan.updated",
        {
          planId: "turn-1:plan",
          version: 3,
          previousVersion: 2,
          change: "replanned",
          steps: [
            { stepId: "inspect", title: "检查画布", status: "completed" },
            { stepId: "report", title: "汇总结果", status: "in_progress" },
          ],
        },
        "document-1",
        "conversation-1",
        "batch-1",
      ),
      createEvent(
        "budget-waiting",
        "6",
        "turn.waiting",
        {
          status: "awaiting_continue",
          budget: { exhausted: "model_continuations", used: 12, limit: 12 },
          continueBudget: { modelContinuations: 12, toolCalls: 30, runtimeMs: 300_000 },
          summary: "已保留 1/2 个已处理计划步骤。",
        },
        "document-1",
        "conversation-1",
        "batch-1",
      ),
    );
    const first = createAgentClient({ config: createCompleteConfig(transport) });
    await first.start();
    const firstProjection = first.getSnapshot().timeline;

    expect(firstProjection).toEqual([
      {
        id: "turn-1:plan",
        turnId: "turn-1",
        batchId: "batch-1",
        kind: "plan",
        currentVersion: 3,
        versions: [
          expect.objectContaining({ version: 1, change: "created" }),
          expect.objectContaining({ version: 2, previousVersion: 1, change: "step_updated" }),
          expect.objectContaining({ version: 3, previousVersion: 2, change: "replanned" }),
        ],
      },
      {
        id: "budget-waiting",
        turnId: "turn-1",
        batchId: "batch-1",
        kind: "budget",
        exhausted: "model_continuations",
        used: 12,
        limit: 12,
        summary: "已保留 1/2 个已处理计划步骤。",
      },
    ]);
    first.dispose();

    const refreshed = createAgentClient({
      config: createCompleteConfig(transport),
      createId: () => "continue-command",
    });
    await refreshed.start();
    expect(refreshed.getSnapshot().timeline).toEqual(firstProjection);
    await expect(refreshed.continueTurn()).resolves.toBe(true);
    expect(transport.commands[transport.commands.length - 1]).toEqual({
      protocolVersion: 1,
      commandId: "continue-command",
      commandType: "turn.continue",
      documentRef: "document-1",
      conversationId: "conversation-1",
      payload: {
        turnId: "turn-1",
        batchId: "batch-1",
        budget: { modelContinuations: 12, toolCalls: 30, runtimeMs: 300_000 },
      },
    });
  });

  it("rebuilds and clears the active turn from durable control events", async () => {
    const transport = new FakeAgentTransport();
    transport.durableItems.push(
      createEvent(
        "conversation-created",
        "1",
        "conversation.created",
        { title: "会话一" },
        "document-1",
        "conversation-1",
      ),
      createEvent(
        "conversation-selected",
        "2",
        "conversation.selected",
        {},
        "document-1",
        "conversation-1",
      ),
      createEvent(
        "turn-running",
        "3",
        "turn.started",
        { status: "running" },
        "document-1",
        "conversation-1",
      ),
    );
    const running = createAgentClient({ config: createCompleteConfig(transport) });
    await running.start();
    expect(running.getSnapshot().activeTurn?.status).toBe("running");
    running.dispose();

    transport.durableItems.push(
      createEvent(
        "turn-stopped",
        "4",
        "turn.stopped",
        { status: "stopped" },
        "document-1",
        "conversation-1",
      ),
    );
    const stopped = createAgentClient({ config: createCompleteConfig(transport) });
    await stopped.start();

    expect(stopped.getSnapshot().activeTurn).toBeUndefined();
    expect(stopped.getSnapshot().cursor).toBe("4");
  });

  it("projects one Fake Transport turn into an auditable timeline", async () => {
    const transport = new FakeAgentTransport();
    const runtime = createAgentClient({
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
    expect(runtime.getSnapshot().cursor).toBe("cursor-4");
    expect(runtime.getSnapshot().timeline).toEqual([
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

  it("executes requested editor tools and resolves clarification in the original turn", async () => {
    const transport = new FakeAgentTransport();
    const candidates = [
      { candidateId: "candidate-1", targetId: "pump-1", label: "1. 循环泵" },
      { candidateId: "candidate-2", targetId: "pump-2", label: "2. 循环泵" },
    ];
    const result: AgentEditorToolResult = {
      toolCallId: "tool-find",
      name: "nodes.find",
      status: "needs_clarification",
      summary: "找到 2 个符合条件的节点，需要选择目标。",
      data: {
        documentRevision: 7,
        candidates,
      },
    };
    const toolPort: EditorToolExecutor = {
      execute: vi.fn(() => result),
      getDocumentRevision: () => 7,
      getDocumentNodeCount: () => 0,
      clearHighlights: vi.fn(),
    };
    const ids = ["bootstrap", "tool-result-command", "clarification-command"];
    const runtime = createAgentClient({
      config: createCompleteConfig(transport),
      toolPort,
      createId: () => ids.shift() ?? "unexpected-command",
    });
    await runtime.start();
    const toolCall = {
      toolCallId: "tool-find",
      name: "nodes.find",
      arguments: {
        query: { name: "循环泵", nameMatch: "exact" },
        resolveTarget: true,
        fields: ["id", "name", "type"],
        limit: 20,
      },
    } as const;

    transport.emit(
      createEvent(
        "event-tool-requested",
        "cursor-tool-requested",
        "tool_call.requested",
        { summary: "查找循环泵。", toolCall },
        "document-1",
        "conversation-default",
      ),
    );
    await Promise.resolve();

    expect(toolPort.execute).toHaveBeenCalledWith(toolCall);
    expect(transport.commands[transport.commands.length - 1]).toEqual({
      protocolVersion: 1,
      commandId: "tool-result-command",
      commandType: "tool.result",
      documentRef: "document-1",
      conversationId: "conversation-default",
      payload: { turnId: "turn-1", result },
    });
    expect(runtime.getSnapshot().pendingClarification).toEqual({
      turnId: "turn-1",
      toolCallId: "tool-find",
      candidates,
    });
    expect(runtime.getSnapshot().timeline).toContainEqual({
      id: "tool-find",
      turnId: "turn-1",
      kind: "execution",
      name: "nodes.find",
      summary: result.summary,
      status: "awaiting_clarification",
      arguments: toolCall.arguments,
      result,
    });

    runtime.clearHighlights();
    expect(runtime.getSnapshot().pendingClarification?.toolCallId).toBe("tool-find");
    expect(toolPort.clearHighlights).toHaveBeenCalledOnce();

    await expect(runtime.resolveClarification("candidate-2")).resolves.toBe(true);
    expect(transport.commands[transport.commands.length - 1]).toMatchObject({
      commandId: "clarification-command",
      commandType: "tool.resolve_clarification",
      payload: {
        turnId: "turn-1",
        toolCallId: "tool-find",
        candidateId: "candidate-2",
        documentRevision: 7,
      },
    });
    expect(runtime.getSnapshot().pendingClarification).toBeUndefined();
    expect(toolPort.clearHighlights).toHaveBeenCalledTimes(2);

    transport.emit(
      createEvent(
        "event-turn-completed",
        "cursor-turn-completed",
        "turn.completed",
        { status: "completed" },
        "document-1",
        "conversation-default",
      ),
    );
    runtime.dispose();
    expect(toolPort.clearHighlights).toHaveBeenCalledTimes(4);
  });

  it("gates a large write on its exact Action Proposal before using the normal commit chain", async () => {
    setActivePinia(createPinia());
    const store = createEditorStore(`agent-runtime-approval-${createUuid()}`)();
    const document = store.exportDocument();
    document.nodes = Array.from({ length: 10 }, (_, index) => ({
      id: `node-${String(index + 1)}`,
      type: "device",
      name: `设备 ${String(index + 1)}`,
      visual: {
        x: index * 20,
        y: 20,
        width: 10,
        height: 10,
        rotation: 0,
        zIndex: index,
        scaleX: 1,
        scaleY: 1,
        opacity: 1,
        visible: true,
        fill: "#ffffff",
        stroke: "#0f172a",
        strokeWidth: 1,
      },
      businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
    }));
    store.resetDocument(document, "approval runtime test");
    const executor = createEditorToolExecutor({
      store,
      highlight: { show: vi.fn(), clear: vi.fn() },
    });
    const execute = vi.spyOn(executor, "execute");
    const transport = new FakeAgentTransport();
    const config = createCompleteConfig(transport);
    const commitAgentDocument = vi.fn(async (request: AgentDocumentCommitRequest) => ({
      commitId: `commit-${request.toolCallId}`,
      revision: request.afterRevision,
    }));
    config.documentCommitAdapter = { commitAgentDocument };
    const ids = [
      "bootstrap",
      "proposal-1",
      "request-approval-command",
      "approve-command",
      "batch-approved",
      "receipt-approved",
    ];
    const runtime = createAgentClient({
      config,
      toolPort: executor,
      ownerId: "editor-owner",
      clock: () => new Date("2026-07-30T08:00:00.000Z"),
      createId: () => ids.shift() ?? "unexpected",
    });
    await runtime.start();
    transport.emit(
      createEvent("lease-approval", "cursor-lease-approval", "write_lease.acquired", {
        ownerId: "editor-owner",
        fencingToken: 41,
        renewedAt: "2026-07-30T07:59:50.000Z",
        expiresAt: "2026-07-30T08:00:30.000Z",
      }),
    );
    const expectedRevision = store.documentRevision;
    const toolCall = {
      toolCallId: "large-move-1",
      name: "nodes.move",
      arguments: {
        targetIds: Array.from({ length: 10 }, (_, index) => `node-${String(index + 1)}`),
        delta: { x: 5, y: 0 },
        expectedRevision,
        fencingToken: 41,
      },
    } as const;
    transport.emit(
      createEvent(
        "large-request",
        "cursor-large-request",
        "tool_call.requested",
        {
          summary: "移动全部设备。",
          argumentsHash: "a".repeat(64),
          toolCall,
        },
        "document-1",
        "conversation-default",
      ),
    );

    await vi.waitFor(() =>
      expect(transport.commands[transport.commands.length - 1]).toMatchObject({
        commandId: "request-approval-command",
        commandType: "tool.request_approval",
        payload: {
          turnId: "turn-1",
          proposal: {
            proposalId: "proposal-1",
            toolCallId: "large-move-1",
            toolName: "nodes.move",
            arguments: toolCall.arguments,
            targetIds: [...toolCall.arguments.targetIds].sort(),
            documentRevision: expectedRevision,
            impact: { affectedObjectCount: 10, documentObjectCount: 10, documentFraction: 1 },
          },
        },
      }),
    );
    expect(execute).not.toHaveBeenCalled();
    expect(commitAgentDocument).not.toHaveBeenCalled();
    expect(store.nodes[0]?.visual.x).toBe(0);
    const requestCommand = transport.commands[transport.commands.length - 1];
    if (requestCommand?.commandType !== "tool.request_approval") {
      throw new Error("Expected an approval request command.");
    }
    const proposal = requestCommand.payload.proposal;
    transport.emit(
      createEvent(
        "approval-requested",
        "cursor-approval-requested",
        "tool_call.approval_requested",
        {
          proposal,
        },
        "document-1",
        "conversation-default",
      ),
    );
    expect(runtime.getSnapshot().pendingApproval).toMatchObject({ proposal });

    await expect(runtime.approveActionProposal()).resolves.toBe(true);
    expect(transport.commands[transport.commands.length - 1]).toMatchObject({
      commandId: "approve-command",
      commandType: "tool.resolve_approval",
      payload: {
        turnId: "turn-1",
        proposalId: "proposal-1",
        decision: "approved",
        documentRevision: expectedRevision,
      },
    });
    transport.emit(
      createEvent(
        "approval-resolved",
        "cursor-approval-resolved",
        "tool_call.approval_resolved",
        {
          proposalId: "proposal-1",
          toolCallId: "large-move-1",
          decision: "approved",
        },
        "document-1",
        "conversation-default",
      ),
    );
    transport.emit(
      createEvent(
        "approved-request",
        "cursor-approved-request",
        "tool_call.requested",
        {
          summary: "移动全部设备。",
          argumentsHash: "a".repeat(64),
          approvedProposalId: "proposal-1",
          toolCall,
        },
        "document-1",
        "conversation-default",
      ),
    );

    await vi.waitFor(() =>
      expect(transport.commands[transport.commands.length - 1]).toMatchObject({
        commandId: "receipt-approved",
        commandType: "tool.receipt",
        payload: { receipt: { toolCallId: "large-move-1", batchId: "batch-approved" } },
      }),
    );
    expect(execute).toHaveBeenCalledOnce();
    expect(commitAgentDocument).toHaveBeenCalledOnce();
    expect(store.nodes[0]?.visual.x).toBe(5);
    expect(runtime.getSnapshot().pendingApproval).toBeUndefined();
    runtime.dispose();
  });

  it("does not execute an approved proposal after the document revision changes", async () => {
    const transport = new FakeAgentTransport();
    let documentRevision = 7;
    const execute = vi.fn<EditorToolExecutor["execute"]>();
    const toolPort: EditorToolExecutor = {
      execute,
      getDocumentRevision: () => documentRevision,
      getDocumentNodeCount: () => 4,
      clearHighlights: vi.fn(),
    };
    const ids = ["bootstrap", "proposal-stale", "request-stale", "approve-stale", "stale-result"];
    const runtime = createAgentClient({
      config: createCompleteConfig(transport),
      toolPort,
      createId: () => ids.shift() ?? "unexpected",
    });
    await runtime.start();
    const toolCall = {
      toolCallId: "delete-stale",
      name: "nodes.delete",
      arguments: { targetIds: ["node-1"], expectedRevision: 7, fencingToken: 11 },
    } as const;
    transport.emit(
      createEvent(
        "delete-request",
        "cursor-delete-request",
        "tool_call.requested",
        {
          summary: "删除节点。",
          argumentsHash: "b".repeat(64),
          toolCall,
        },
        "document-1",
        "conversation-default",
      ),
    );
    await vi.waitFor(() =>
      expect(transport.commands[transport.commands.length - 1]).toMatchObject({
        commandType: "tool.request_approval",
      }),
    );
    const requestCommand = transport.commands[transport.commands.length - 1];
    if (requestCommand?.commandType !== "tool.request_approval")
      throw new Error("Missing proposal");
    const proposal = requestCommand.payload.proposal;
    transport.emit(
      createEvent(
        "delete-proposal",
        "cursor-delete-proposal",
        "tool_call.approval_requested",
        {
          proposal,
        },
        "document-1",
        "conversation-default",
      ),
    );
    documentRevision = 8;
    await expect(runtime.approveActionProposal()).resolves.toBe(true);
    expect(transport.commands[transport.commands.length - 1]).toMatchObject({
      commandType: "tool.resolve_approval",
      payload: { proposalId: "proposal-stale", decision: "approved", documentRevision: 8 },
    });
    transport.emit(
      createEvent(
        "delete-approved",
        "cursor-delete-approved",
        "tool_call.approval_resolved",
        {
          proposalId: "proposal-stale",
          toolCallId: "delete-stale",
          decision: "approved",
        },
        "document-1",
        "conversation-default",
      ),
    );
    transport.emit(
      createEvent(
        "delete-reissued",
        "cursor-delete-reissued",
        "tool_call.requested",
        {
          summary: "删除节点。",
          argumentsHash: "b".repeat(64),
          approvedProposalId: "proposal-stale",
          toolCall,
        },
        "document-1",
        "conversation-default",
      ),
    );
    await vi.waitFor(() =>
      expect(transport.commands[transport.commands.length - 1]).toMatchObject({
        commandId: "stale-result",
        commandType: "tool.result",
        payload: { result: { status: "rejected", data: { error: { code: "stale_approval" } } } },
      }),
    );
    expect(execute).not.toHaveBeenCalled();
    runtime.dispose();
  });

  it("reports a failed tool result when the approval request is rejected", async () => {
    const transport = new FakeAgentTransport();
    const execute = vi.fn<EditorToolExecutor["execute"]>();
    const ids = ["bootstrap", "proposal-rejected", "request-rejected", "failed-result"];
    const runtime = createAgentClient({
      config: createCompleteConfig(transport),
      toolPort: {
        execute,
        getDocumentRevision: () => 7,
        getDocumentNodeCount: () => 1,
        clearHighlights: vi.fn(),
      },
      createId: () => ids.shift() ?? "unexpected",
    });
    await runtime.start();
    transport.acceptance = { status: "rejected", reason: "proposal persistence failed" };
    transport.emit(
      createEvent(
        "rejected-approval-request",
        "cursor-rejected-approval-request",
        "tool_call.requested",
        {
          summary: "删除节点。",
          argumentsHash: "d".repeat(64),
          toolCall: {
            toolCallId: "delete-rejected",
            name: "nodes.delete",
            arguments: { targetIds: ["node-1"], expectedRevision: 7, fencingToken: 11 },
          },
        },
        "document-1",
        "conversation-default",
      ),
    );

    await vi.waitFor(() =>
      expect(transport.commands[transport.commands.length - 1]).toMatchObject({
        commandId: "failed-result",
        commandType: "tool.result",
        payload: {
          result: {
            status: "failed",
            data: { error: { code: "editor_tool_execution_failed" } },
          },
        },
      }),
    );
    expect(execute).not.toHaveBeenCalled();
    expect(runtime.getSnapshot().pendingApproval).toBeUndefined();
    runtime.dispose();
  });

  it("executes a repeated toolCallId once and reports executor failures as tool results", async () => {
    const transport = new FakeAgentTransport();
    const execute = vi
      .fn<EditorToolExecutor["execute"]>()
      .mockReturnValueOnce({
        toolCallId: "tool-once",
        name: "workspace.get_summary",
        status: "noop",
        summary: "已读取工作区。",
        data: {
          documentRevision: 3,
          snapshotRevision: 3,
          nodeCount: 0,
          selectedCount: 0,
          materialCount: 0,
        },
      })
      .mockImplementationOnce(() => {
        throw new Error("store unavailable");
      });
    const runtime = createAgentClient({
      config: createCompleteConfig(transport),
      toolPort: { execute, getDocumentNodeCount: () => 0, clearHighlights: vi.fn() },
      createId: (() => {
        const ids = ["bootstrap", "result-once", "result-failed"];
        return () => ids.shift() ?? "unexpected";
      })(),
    });
    await runtime.start();
    const once = {
      toolCallId: "tool-once",
      name: "workspace.get_summary",
      arguments: {},
    } as const;
    for (const suffix of ["1", "2"]) {
      transport.emit(
        createEvent(`request-once-${suffix}`, `cursor-once-${suffix}`, "tool_call.requested", {
          summary: "读取工作区。",
          toolCall: once,
        }),
      );
    }
    await Promise.resolve();
    await Promise.resolve();
    expect(execute).toHaveBeenCalledTimes(1);

    transport.emit(
      createEvent("request-failed", "cursor-failed", "tool_call.requested", {
        summary: "查找节点。",
        toolCall: {
          toolCallId: "tool-failed",
          name: "nodes.find",
          arguments: { query: { name: "泵" } },
        },
      }),
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(transport.commands[transport.commands.length - 1]).toMatchObject({
      commandType: "tool.result",
      payload: {
        result: {
          toolCallId: "tool-failed",
          status: "failed",
          data: { error: { code: "editor_tool_execution_failed" } },
        },
      },
    });
    runtime.dispose();
  });

  it("commits one optimistic nodes.create effect before sending its Execution Receipt", async () => {
    setActivePinia(createPinia());
    const store = createEditorStore(`agent-runtime-create-${createUuid()}`)();
    store.setMaterials([
      {
        type: "text_multi",
        name: "多行文本",
        category: "basic_shape",
        thumbnail: "text.svg",
        defaultVisual: { width: 120, height: 48, renderType: "text" },
      },
    ]);
    const executor = createEditorToolExecutor({
      store,
      highlight: { show: vi.fn(), clear: vi.fn() },
    });
    let confirmCommit!: (value: { commitId: string; revision: number }) => void;
    let committedRequest: AgentDocumentCommitRequest | undefined;
    const commitAgentDocument = vi.fn(
      (request: AgentDocumentCommitRequest) =>
        new Promise<{ commitId: string; revision: number }>((resolve) => {
          committedRequest = request;
          confirmCommit = resolve;
        }),
    );
    const transport = new FakeAgentTransport();
    const config = createCompleteConfig(transport);
    config.documentCommitAdapter = { commitAgentDocument };
    const ids = ["bootstrap", "batch-create", "receipt-command"];
    const runtime = createAgentClient({
      config,
      toolPort: executor,
      ownerId: "editor-owner",
      clock: () => new Date("2026-07-30T08:00:00.000Z"),
      createId: () => ids.shift() ?? "unexpected",
    });
    await runtime.start();
    transport.emit(
      createEvent(
        "lease-acquired",
        "cursor-lease",
        "write_lease.acquired",
        {
          ownerId: "editor-owner",
          fencingToken: 11,
          renewedAt: "2026-07-30T07:59:50.000Z",
          expiresAt: "2099-07-30T08:00:30.000Z",
        },
        "document-1",
        "conversation-default",
      ),
    );
    const toolCall = {
      toolCallId: "internal-create-1",
      name: "nodes.create",
      arguments: {
        materialType: "text_multi",
        worldPosition: { x: 160, y: 90 },
        initial: { text: "设备总览" },
        expectedRevision: store.documentRevision,
        fencingToken: 11,
      },
    } as const;
    const requested = createEvent(
      "create-request-1",
      "cursor-create-1",
      "tool_call.requested",
      { summary: "创建标题。", toolCall, argumentsHash: "a".repeat(64) },
      "document-1",
      "conversation-default",
    );
    transport.emit(requested);
    transport.emit(
      createEvent(
        "create-request-duplicate",
        "cursor-create-duplicate",
        "tool_call.requested",
        { summary: "创建标题。", toolCall, argumentsHash: "a".repeat(64) },
        "document-1",
        "conversation-default",
      ),
    );
    await vi.waitFor(() => expect(store.nodes).toHaveLength(1));
    expect(transport.commands.some((command) => command.commandType === "tool.receipt")).toBe(
      false,
    );
    expect(commitAgentDocument).toHaveBeenCalledOnce();
    expect(commitAgentDocument).toHaveBeenCalledWith({
      documentRef: "document-1",
      toolCallId: "internal-create-1",
      batchId: "batch-create",
      fencingToken: 11,
      beforeRevision: 0,
      afterRevision: 1,
      expectedRevision: 0,
      document: store.exportDocument(),
    });
    expect(Object.keys(committedRequest?.document ?? {}).sort()).toEqual([
      "canvas",
      "dataSources",
      "nodes",
      "schemaVersion",
      "topologicalConnections",
    ]);

    confirmCommit({ commitId: "commit-create-1", revision: 42 });
    await vi.waitFor(() =>
      expect(
        transport.commands.filter((command) => command.commandType === "tool.receipt"),
      ).toHaveLength(2),
    );
    expect(store.nodes).toHaveLength(1);
    expect(
      transport.commands.filter((command) => command.commandType === "tool.receipt")[0],
    ).toEqual(transport.commands.filter((command) => command.commandType === "tool.receipt")[1]);
    expect(transport.commands[transport.commands.length - 1]).toMatchObject({
      commandId: "receipt-command",
      commandType: "tool.receipt",
      payload: {
        receipt: {
          documentRef: "document-1",
          toolCallId: "internal-create-1",
          batchId: "batch-create",
          argumentsHash: "a".repeat(64),
          beforeRevision: 0,
          afterRevision: 1,
          commit: { commitId: "commit-create-1", revision: 42 },
        },
      },
    });
    runtime.dispose();
  });

  it("commits an active topology reroute before sending its Execution Receipt", async () => {
    const store = setupBranchRuntimeStore();
    const executor = createEditorToolExecutor({
      store,
      highlight: { show: vi.fn(), clear: vi.fn() },
    });
    expect(
      executor.execute(
        {
          toolCallId: "seed-topology-connection",
          name: "connections.create",
          arguments: {
            source: { nodeId: "pump", portId: "discharge" },
            target: { nodeId: "tank-a", portId: "inlet" },
            expectedRevision: store.documentRevision,
            fencingToken: 41,
          },
        },
        { batchId: "seed-topology-batch" },
      ),
    ).toMatchObject({ status: "changed" });
    const connectionId = store.document.topologicalConnections[0]?.id;
    if (!connectionId) throw new Error("Expected the seeded topology connection.");
    const routeNodeId = store.document.topologicalConnections[0]?.routeNodeId;
    if (!routeNodeId) throw new Error("Expected the seeded topology route.");

    const transport = new FakeAgentTransport();
    const config = createCompleteConfig(transport);
    const commitAgentDocument = vi.fn(async (request: AgentDocumentCommitRequest) => ({
      commitId: `commit-${request.toolCallId}`,
      revision: request.afterRevision,
    }));
    config.documentCommitAdapter = { commitAgentDocument };
    const ids = ["bootstrap", "batch-reroute", "receipt-reroute"];
    const runtime = createAgentClient({
      config,
      toolPort: executor,
      ownerId: "editor-owner",
      clock: () => new Date("2026-07-30T08:00:00.000Z"),
      createId: () => ids.shift() ?? "unexpected",
    });
    await runtime.start();
    transport.emit(
      createEvent("reroute-conversation", "cursor-reroute-conversation", "conversation.created", {
        title: "拓扑重路由",
      }),
    );
    transport.emit(
      createEvent("reroute-selected", "cursor-reroute-selected", "conversation.selected", {}),
    );
    transport.emit(
      createEvent("lease-reroute", "cursor-lease-reroute", "write_lease.acquired", {
        ownerId: "editor-owner",
        fencingToken: 41,
        renewedAt: "2026-07-30T07:59:50.000Z",
        expiresAt: "2026-07-30T08:00:30.000Z",
      }),
    );
    const beforeRevision = store.documentRevision;
    transport.emit(
      createEvent("reroute-request", "cursor-reroute-request", "tool_call.requested", {
        summary: "调整工艺管道路线。",
        argumentsHash: "c".repeat(64),
        toolCall: {
          toolCallId: "reroute-1",
          name: "connections.reroute",
          arguments: {
            connectionId,
            routeMode: "free",
            waypoints: [{ worldPosition: { x: 120, y: 20 } }],
            expectedRevision: beforeRevision,
            fencingToken: 41,
          },
        },
      }),
    );

    await vi.waitFor(() =>
      expect(transport.commands[transport.commands.length - 1]).toMatchObject({
        commandId: "receipt-reroute",
        commandType: "tool.receipt",
        payload: {
          receipt: {
            toolCallId: "reroute-1",
            batchId: "batch-reroute",
            beforeRevision,
            afterRevision: beforeRevision + 1,
          },
        },
      }),
    );
    expect(commitAgentDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        toolCallId: "reroute-1",
        batchId: "batch-reroute",
        fencingToken: 41,
        beforeRevision,
        afterRevision: beforeRevision + 1,
      }),
    );
    expect(store.nodes.find((node) => node.id === routeNodeId)?.geometryData).toMatchObject({
      kind: "connection_route",
      mode: "free",
      waypoints: [{ position: { x: 120, y: 20 } }],
    });
    runtime.dispose();
  });

  it("commits a geometry write before exposing its new revision through an Execution Receipt", async () => {
    setActivePinia(createPinia());
    const store = createEditorStore(`agent-runtime-geometry-${createUuid()}`)();
    const canvas = structuredClone(store.exportDocument().canvas);
    store.resetDocument(
      {
        schemaVersion: EditorSchemaVersion,
        topologicalConnections: [],
        dataSources: { connections: {}, bindings: {} },
        canvas,
        nodes: [
          {
            id: "node-1",
            type: "device",
            name: "循环泵",
            visual: {
              x: 10,
              y: 20,
              width: 80,
              height: 40,
              rotation: 0,
              zIndex: 0,
              scaleX: 1,
              scaleY: 1,
              opacity: 1,
              visible: true,
              fill: "#ffffff",
              stroke: "#0f172a",
              strokeWidth: 2,
            },
            businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
          },
        ],
      },
      "geometry runtime test",
    );
    const executor = createEditorToolExecutor({
      store,
      highlight: { show: vi.fn(), clear: vi.fn() },
    });
    let confirmCommit!: (value: { commitId: string; revision: number }) => void;
    const commitAgentDocument = vi.fn(
      () =>
        new Promise<{ commitId: string; revision: number }>((resolve) => {
          confirmCommit = resolve;
        }),
    );
    const transport = new FakeAgentTransport();
    const config = createCompleteConfig(transport);
    config.documentCommitAdapter = { commitAgentDocument };
    const ids = ["bootstrap", "batch-geometry", "receipt-geometry"];
    const runtime = createAgentClient({
      config,
      toolPort: executor,
      ownerId: "editor-owner",
      clock: () => new Date("2026-07-30T08:00:00.000Z"),
      createId: () => ids.shift() ?? "unexpected",
    });
    await runtime.start();
    transport.emit(
      createEvent("lease-geometry", "cursor-lease-geometry", "write_lease.acquired", {
        ownerId: "editor-owner",
        fencingToken: 21,
        renewedAt: "2026-07-30T07:59:50.000Z",
        expiresAt: "2099-07-30T08:00:30.000Z",
      }),
    );
    const expectedRevision = store.documentRevision;
    transport.emit(
      createEvent("move-request", "cursor-move", "tool_call.requested", {
        summary: "移动循环泵。",
        argumentsHash: "d".repeat(64),
        toolCall: {
          toolCallId: "internal-move-1",
          name: "nodes.move",
          arguments: {
            targetIds: ["node-1"],
            delta: { x: 30, y: -5 },
            expectedRevision,
            fencingToken: 21,
          },
        },
      }),
    );

    await vi.waitFor(() => expect(store.nodes[0]?.visual).toMatchObject({ x: 40, y: 15 }));
    expect(transport.commands.some((command) => command.commandType === "tool.receipt")).toBe(
      false,
    );
    expect(commitAgentDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        toolCallId: "internal-move-1",
        batchId: "batch-geometry",
        expectedRevision,
        beforeRevision: expectedRevision,
        afterRevision: expectedRevision + 1,
      }),
    );

    confirmCommit({ commitId: "commit-geometry-1", revision: 51 });
    await vi.waitFor(() =>
      expect(transport.commands[transport.commands.length - 1]).toMatchObject({
        commandId: "receipt-geometry",
        commandType: "tool.receipt",
        payload: {
          receipt: {
            toolCallId: "internal-move-1",
            batchId: "batch-geometry",
            beforeRevision: expectedRevision,
            afterRevision: expectedRevision + 1,
          },
        },
      }),
    );
    runtime.dispose();
  });

  it("commits content, canvas, and resolved history tools with one execution batch", async () => {
    setActivePinia(createPinia());
    const store = createEditorStore(`agent-runtime-content-${createUuid()}`)();
    const document = store.exportDocument();
    document.nodes = [
      {
        id: "title-1",
        type: "text_single",
        name: "旧标题",
        visual: {
          x: 10,
          y: 20,
          width: 120,
          height: 40,
          rotation: 0,
          zIndex: 0,
          scaleX: 1,
          scaleY: 1,
          opacity: 1,
          visible: true,
          fill: "#0f172a",
          stroke: "#000000",
          strokeWidth: 0,
        },
        businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
      },
      {
        id: "device-1",
        type: "device",
        name: "循环泵",
        visual: {
          x: 180,
          y: 20,
          width: 80,
          height: 40,
          rotation: 0,
          zIndex: 1,
          scaleX: 1,
          scaleY: 1,
          opacity: 1,
          visible: true,
          fill: "#ffffff",
          stroke: "#0f172a",
          strokeWidth: 2,
        },
        businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
      },
    ];
    store.resetDocument(document, "content runtime test");
    const executor = createEditorToolExecutor({
      store,
      highlight: { show: vi.fn(), clear: vi.fn() },
    });
    const commitAgentDocument = vi.fn(async (request: AgentDocumentCommitRequest) =>
      Promise.resolve({
        commitId: `commit-${request.toolCallId}`,
        revision: request.afterRevision,
      }),
    );
    const transport = new FakeAgentTransport();
    const config = createCompleteConfig(transport);
    config.documentCommitAdapter = { commitAgentDocument };
    const ids = [
      "bootstrap",
      "batch-content",
      "receipt-text",
      "receipt-appearance",
      "receipt-visibility",
      "receipt-canvas",
      "receipt-undo",
      "receipt-redo",
      "result-noop",
    ];
    const runtime = createAgentClient({
      config,
      toolPort: executor,
      ownerId: "editor-owner",
      clock: () => new Date("2026-07-30T08:00:00.000Z"),
      createId: () => ids.shift() ?? "unexpected",
    });
    await runtime.start();
    transport.emit(
      createEvent("lease-content", "cursor-lease-content", "write_lease.acquired", {
        ownerId: "editor-owner",
        fencingToken: 31,
        renewedAt: "2026-07-30T07:59:50.000Z",
        expiresAt: "2026-07-30T08:00:30.000Z",
      }),
    );

    let requestSequence = 0;
    const sendChanged = async (toolCall: AgentEditorToolCall) => {
      requestSequence += 1;
      transport.emit(
        createEvent(
          `content-request-${String(requestSequence)}`,
          `cursor-content-${String(requestSequence)}`,
          "tool_call.requested",
          {
            summary: "更新画布。",
            argumentsHash: String(requestSequence).repeat(64),
            toolCall,
          },
        ),
      );
      await vi.waitFor(() =>
        expect(
          transport.commands.filter((command) => command.commandType === "tool.receipt"),
        ).toHaveLength(requestSequence),
      );
    };

    await sendChanged({
      toolCallId: "content-text",
      name: "nodes.set_text",
      arguments: {
        targetIds: ["title-1"],
        text: "设备总览",
        expectedRevision: store.documentRevision,
        fencingToken: 31,
      },
    });
    await sendChanged({
      toolCallId: "content-appearance",
      name: "nodes.set_appearance",
      arguments: {
        targetIds: ["device-1"],
        appearance: { fill: "#123456", opacity: 0.5 },
        expectedRevision: store.documentRevision,
        fencingToken: 31,
      },
    });
    await sendChanged({
      toolCallId: "content-visibility",
      name: "nodes.set_visibility",
      arguments: {
        targetIds: ["device-1"],
        visible: false,
        expectedRevision: store.documentRevision,
        fencingToken: 31,
      },
    });
    await sendChanged({
      toolCallId: "content-canvas",
      name: "canvas.update_settings",
      arguments: {
        settings: {
          backgroundColor: "#101828",
          grid: { enabled: false },
          snapping: { enabled: true },
        },
        expectedRevision: store.documentRevision,
        fencingToken: 31,
      },
    });

    expect(store.nodes).toEqual([
      expect.objectContaining({ id: "title-1", name: "设备总览" }),
      expect.objectContaining({
        id: "device-1",
        visual: expect.objectContaining({ fill: "#123456", opacity: 0.5, visible: false }),
      }),
    ]);
    expect(store.document.canvas).toMatchObject({
      backgroundColor: "#101828",
      grid: { enabled: false },
      snapping: { enabled: true },
    });
    expect(commitAgentDocument).toHaveBeenCalledTimes(4);
    expect(commitAgentDocument.mock.calls.map(([request]) => request.batchId)).toEqual([
      "batch-content",
      "batch-content",
      "batch-content",
      "batch-content",
    ]);

    const undoTarget = store.getResolvedHistoryTargets().undoTarget;
    expect(undoTarget).toMatchObject({ kind: "batch", id: "batch-content" });
    await sendChanged({
      toolCallId: "content-undo",
      name: "history.undo",
      arguments: {
        target: undoTarget!,
        expectedRevision: store.documentRevision,
        fencingToken: 31,
      },
    });
    expect(store.nodes[0]?.name).toBe("旧标题");
    expect(store.nodes[1]?.visual).toMatchObject({ fill: "#ffffff", opacity: 1, visible: true });
    expect(store.document.canvas.backgroundColor).toBe("#ffffff");
    expect(store.snapping.enabled).toBe(false);

    const redoTarget = store.getResolvedHistoryTargets().redoTarget;
    expect(redoTarget).toMatchObject({ kind: "batch", id: "batch-content" });
    await sendChanged({
      toolCallId: "content-redo",
      name: "history.redo",
      arguments: {
        target: redoTarget!,
        expectedRevision: store.documentRevision,
        fencingToken: 31,
      },
    });
    expect(store.nodes[0]?.name).toBe("设备总览");
    expect(store.document.canvas.backgroundColor).toBe("#101828");
    expect(commitAgentDocument).toHaveBeenCalledTimes(6);

    const beforeNoopRevision = store.documentRevision;
    transport.emit(
      createEvent("content-noop", "cursor-content-noop", "tool_call.requested", {
        summary: "保持隐藏。",
        argumentsHash: "a".repeat(64),
        toolCall: {
          toolCallId: "content-visibility-noop",
          name: "nodes.set_visibility",
          arguments: {
            targetIds: ["device-1"],
            visible: false,
            expectedRevision: beforeNoopRevision,
            fencingToken: 31,
          },
        },
      }),
    );
    await vi.waitFor(() =>
      expect(transport.commands[transport.commands.length - 1]).toMatchObject({
        commandId: "result-noop",
        commandType: "tool.result",
        payload: { result: { status: "noop" } },
      }),
    );
    expect(commitAgentDocument).toHaveBeenCalledTimes(6);
    expect(store.documentRevision).toBe(beforeNoopRevision);
    runtime.dispose();
  });

  it("restores the last confirmed document when a nodes.create commit definitely fails", async () => {
    setActivePinia(createPinia());
    const store = createEditorStore(`agent-runtime-rollback-${createUuid()}`)();
    store.setMaterials([
      {
        type: "text_multi",
        name: "多行文本",
        category: "basic_shape",
        thumbnail: "text.svg",
        defaultVisual: { width: 120, height: 48, renderType: "text" },
      },
    ]);
    const executor = createEditorToolExecutor({
      store,
      highlight: { show: vi.fn(), clear: vi.fn() },
    });
    const transport = new FakeAgentTransport();
    const config = createCompleteConfig(transport);
    config.documentCommitAdapter = {
      commitAgentDocument: vi.fn().mockRejectedValue(new Error("host save failed")),
    };
    const runtime = createAgentClient({
      config,
      toolPort: executor,
      ownerId: "editor-owner",
      clock: () => new Date("2026-07-30T08:00:00.000Z"),
      createId: (() => {
        const ids = ["bootstrap", "batch-failed", "failed-result-command"];
        return () => ids.shift() ?? "unexpected";
      })(),
    });
    await runtime.start();
    transport.emit(
      createEvent("lease-for-failure", "cursor-lease-failure", "write_lease.acquired", {
        ownerId: "editor-owner",
        fencingToken: 12,
        renewedAt: "2026-07-30T07:59:50.000Z",
        expiresAt: "2099-07-30T08:00:30.000Z",
      }),
    );
    transport.emit(
      createEvent("failed-create-request", "cursor-failed-create", "tool_call.requested", {
        summary: "创建标题。",
        argumentsHash: "b".repeat(64),
        toolCall: {
          toolCallId: "internal-create-failed",
          name: "nodes.create",
          arguments: {
            materialType: "text_multi",
            worldPosition: { x: 160, y: 90 },
            expectedRevision: 0,
            fencingToken: 12,
          },
        },
      }),
    );

    await vi.waitFor(() => expect(store.nodes).toHaveLength(0));
    await vi.waitFor(() =>
      expect(transport.commands[transport.commands.length - 1]).toMatchObject({
        commandId: "failed-result-command",
        commandType: "tool.result",
        payload: {
          result: {
            toolCallId: "internal-create-failed",
            status: "failed",
            data: { error: { code: "document_commit_failed" } },
          },
        },
      }),
    );
    expect(transport.commands.some((command) => command.commandType === "tool.receipt")).toBe(
      false,
    );
    runtime.dispose();
  });

  it("projects committed effects and the failed remainder of a partially completed turn", async () => {
    const store = setupBranchRuntimeStore();
    const executor = createEditorToolExecutor({
      store,
      highlight: { show: vi.fn(), clear: vi.fn() },
    });
    const transport = new FakeAgentTransport();
    const config = createCompleteConfig(transport);
    config.documentCommitAdapter = {
      commitAgentDocument: vi.fn(async (request: AgentDocumentCommitRequest) => ({
        commitId: `commit-${request.toolCallId}`,
        revision: request.afterRevision,
      })),
    };
    const ids = ["bootstrap", "batch-partial", "receipt-first", "result-second"];
    const partialStartRevision = store.documentRevision;
    const runtime = createAgentClient({
      config,
      toolPort: executor,
      ownerId: "editor-owner",
      clock: () => new Date("2026-07-30T08:00:00.000Z"),
      createId: () => ids.shift() ?? "unexpected",
    });
    await runtime.start();
    transport.emit(
      createEvent("partial-conversation", "cursor-partial-conversation", "conversation.created", {
        title: "部分完成",
      }),
    );
    transport.emit(
      createEvent("partial-selected", "cursor-partial-selected", "conversation.selected", {}),
    );
    transport.emit(
      createEvent("lease-partial", "cursor-partial-lease", "write_lease.acquired", {
        ownerId: "editor-owner",
        fencingToken: 41,
        renewedAt: "2026-07-30T07:59:50.000Z",
        expiresAt: "2026-07-30T08:00:30.000Z",
      }),
    );
    transport.emit(
      createEvent("turn-partial-started", "cursor-partial-started", "turn.started", {
        status: "running",
      }),
    );
    transport.emit(
      createEvent("partial-first-request", "cursor-partial-first", "tool_call.requested", {
        summary: "移动泵。",
        argumentsHash: "1".repeat(64),
        toolCall: {
          toolCallId: "partial-first",
          name: "nodes.move",
          arguments: {
            targetIds: ["pump"],
            delta: { x: 16, y: 0 },
            expectedRevision: partialStartRevision,
            fencingToken: 41,
          },
        },
      }),
    );
    await vi.waitFor(() =>
      expect(transport.commands[transport.commands.length - 1]).toMatchObject({
        commandType: "tool.receipt",
        payload: { receipt: { toolCallId: "partial-first", batchId: "batch-partial" } },
      }),
    );
    transport.emit(
      createEvent(
        "partial-first-effect",
        "cursor-partial-first-effect",
        "batch.effect_committed",
        {
          effect: {
            toolCallId: "partial-first",
            name: "nodes.move",
            summary: "移动泵。",
          },
          committedEffectCount: 1,
        },
        "document-1",
        "conversation-1",
        "batch-partial",
      ),
    );
    transport.emit(
      createEvent("partial-second-request", "cursor-partial-second", "tool_call.requested", {
        summary: "调整不存在的连接路线。",
        argumentsHash: "2".repeat(64),
        toolCall: {
          toolCallId: "partial-second",
          name: "connections.reroute",
          arguments: {
            connectionId: "missing-connection",
            routeMode: "orthogonal",
            expectedRevision: partialStartRevision + 1,
            fencingToken: 41,
          },
        },
      }),
    );
    await vi.waitFor(() =>
      expect(transport.commands[transport.commands.length - 1]).toMatchObject({
        commandType: "tool.result",
        payload: {
          result: {
            toolCallId: "partial-second",
            status: "failed",
            data: { error: { code: "connection_not_found" } },
          },
        },
      }),
    );
    transport.emit(
      createEvent(
        "turn-partially-completed",
        "cursor-turn-partially-completed",
        "turn.partially_completed",
        {
          status: "partially_completed",
          completed: [{ toolCallId: "partial-first", name: "nodes.move", summary: "移动泵。" }],
          incomplete: [
            {
              toolCallId: "partial-second",
              name: "connections.reroute",
              summary: "调整不存在的连接路线。",
            },
          ],
          error: {
            code: "connection_not_found",
            message: "拓扑连接不存在。",
          },
        },
        "document-1",
        "conversation-1",
        "batch-partial",
      ),
    );

    expect(runtime.getSnapshot().activeTurn).toBeUndefined();
    expect(runtime.getSnapshot().partialTurn).toEqual({
      id: "turn-1",
      conversationId: "conversation-1",
      batchId: "batch-partial",
      completed: [{ toolCallId: "partial-first", name: "nodes.move", summary: "移动泵。" }],
      incomplete: [
        {
          toolCallId: "partial-second",
          name: "connections.reroute",
          summary: "调整不存在的连接路线。",
        },
      ],
      error: {
        code: "connection_not_found",
        message: "拓扑连接不存在。",
      },
    });
    expect(runtime.getSnapshot().timeline).toContainEqual(
      expect.objectContaining({
        id: "batch-partial",
        kind: "batch",
        status: "partially_completed",
        committedEffectCount: 1,
      }),
    );
    expect(store.nodes).toHaveLength(3);
    expect(store.nodes.find((node) => node.id === "pump")?.visual.x).toBe(16);
    expect(store.document.topologicalConnections).toEqual([]);
    runtime.dispose();
  });

  it("continues a partially completed turn with corrected input and its original batch", async () => {
    const transport = new FakeAgentTransport();
    const ids = ["bootstrap", "continue-partial"];
    const runtime = createAgentClient({
      config: createCompleteConfig(transport),
      createId: () => ids.shift() ?? "unexpected",
    });
    await runtime.start();
    transport.emit(
      createEvent("resume-conversation", "cursor-resume-conversation", "conversation.created", {
        title: "恢复部分完成",
      }),
    );
    transport.emit(
      createEvent("resume-selected", "cursor-resume-selected", "conversation.selected", {}),
    );
    const effect = {
      toolCallId: "resume-first",
      name: "nodes.create",
      summary: "创建标题。",
    } as const;
    transport.emit(
      createEvent(
        "resume-effect",
        "cursor-resume-effect",
        "batch.effect_committed",
        { effect, committedEffectCount: 1 },
        "document-1",
        "conversation-1",
        "batch-resume",
      ),
    );
    transport.emit(
      createEvent(
        "resume-partial",
        "cursor-resume-partial",
        "turn.partially_completed",
        {
          status: "partially_completed",
          completed: [effect],
          incomplete: [
            {
              toolCallId: "resume-second",
              name: "nodes.move",
              summary: "移动标题。",
            },
          ],
          error: { code: "revision_conflict", message: "Document revision changed." },
        },
        "document-1",
        "conversation-1",
        "batch-resume",
      ),
    );

    await expect(runtime.sendMessage("基于最新位置继续移动")).resolves.toBe(true);
    expect(transport.commands[transport.commands.length - 1]).toMatchObject({
      commandId: "continue-partial",
      commandType: "turn.continue",
      conversationId: "conversation-1",
      payload: {
        turnId: "turn-1",
        batchId: "batch-resume",
        content: "基于最新位置继续移动",
      },
    });

    transport.emit(
      createEvent(
        "resume-message",
        "cursor-resume-message",
        "steering_message.created",
        { messageId: "resume-message-1", content: "基于最新位置继续移动" },
        "document-1",
        "conversation-1",
        "batch-resume",
      ),
    );
    transport.emit(
      createEvent(
        "resume-continued",
        "cursor-resume-continued",
        "turn.continued",
        { status: "queued", reason: "partial_correction" },
        "document-1",
        "conversation-1",
        "batch-resume",
      ),
    );
    transport.emit(
      createEvent(
        "resume-effect-duplicate",
        "cursor-resume-effect-duplicate",
        "batch.effect_committed",
        { effect, committedEffectCount: 1 },
        "document-1",
        "conversation-1",
        "batch-resume",
      ),
    );

    expect(runtime.getSnapshot().partialTurn).toBeUndefined();
    expect(runtime.getSnapshot().activeTurn).toEqual({
      id: "turn-1",
      conversationId: "conversation-1",
      status: "queued",
      batchId: "batch-resume",
    });
    expect(runtime.getSnapshot().timeline).toContainEqual(
      expect.objectContaining({
        id: "batch-resume",
        kind: "batch",
        committedEffectCount: 1,
        effects: [effect],
      }),
    );
    runtime.dispose();
  });

  it("keeps committed history after a later commit failure and undoes the top batch", async () => {
    setActivePinia(createPinia());
    const store = createEditorStore(`agent-runtime-partial-undo-${createUuid()}`)();
    store.setMaterials([
      {
        type: "text_multi",
        name: "多行文本",
        category: "basic_shape",
        thumbnail: "text.svg",
        defaultVisual: { width: 120, height: 48, renderType: "text" },
      },
    ]);
    const executor = createEditorToolExecutor({
      store,
      highlight: { show: vi.fn(), clear: vi.fn() },
    });
    const commitAgentDocument = vi
      .fn<
        (request: AgentDocumentCommitRequest) => Promise<{ commitId: string; revision: number }>
      >()
      .mockResolvedValueOnce({ commitId: "commit-undo-first", revision: 1 })
      .mockRejectedValueOnce(new Error("host save failed"));
    const transport = new FakeAgentTransport();
    const config = createCompleteConfig(transport);
    config.documentCommitAdapter = { commitAgentDocument };
    const ids = ["bootstrap", "batch-partial-undo", "receipt-undo-first", "result-undo-second"];
    const runtime = createAgentClient({
      config,
      toolPort: executor,
      ownerId: "editor-owner",
      clock: () => new Date("2026-07-30T08:00:00.000Z"),
      createId: () => ids.shift() ?? "unexpected",
    });
    await runtime.start();
    transport.emit(
      createEvent("undo-conversation", "cursor-undo-conversation", "conversation.created", {
        title: "撤销部分完成",
      }),
    );
    transport.emit(
      createEvent("undo-selected", "cursor-undo-selected", "conversation.selected", {}),
    );
    transport.emit(
      createEvent("lease-partial-undo", "cursor-partial-undo-lease", "write_lease.acquired", {
        ownerId: "editor-owner",
        fencingToken: 51,
        renewedAt: "2026-07-30T07:59:50.000Z",
        expiresAt: "2026-07-30T08:00:30.000Z",
      }),
    );
    const requestCreate = (toolCallId: string, expectedRevision: number, x: number) =>
      transport.emit(
        createEvent(`${toolCallId}-request`, `${toolCallId}-cursor`, "tool_call.requested", {
          summary: `创建 ${toolCallId}。`,
          argumentsHash: (toolCallId === "undo-first" ? "3" : "4").repeat(64),
          toolCall: {
            toolCallId,
            name: "nodes.create",
            arguments: {
              materialType: "text_multi",
              worldPosition: { x, y: 90 },
              expectedRevision,
              fencingToken: 51,
            },
          },
        }),
      );

    requestCreate("undo-first", 0, 160);
    await vi.waitFor(() =>
      expect(transport.commands[transport.commands.length - 1]).toMatchObject({
        commandType: "tool.receipt",
        payload: { receipt: { toolCallId: "undo-first", batchId: "batch-partial-undo" } },
      }),
    );
    requestCreate("undo-second", store.documentRevision, 320);
    await vi.waitFor(() =>
      expect(transport.commands[transport.commands.length - 1]).toMatchObject({
        commandType: "tool.result",
        payload: {
          result: {
            toolCallId: "undo-second",
            status: "failed",
            data: { error: { code: "document_commit_failed" } },
          },
        },
      }),
    );
    expect(store.nodes).toHaveLength(1);
    transport.emit(
      createEvent(
        "undo-partial",
        "cursor-undo-partial",
        "turn.partially_completed",
        {
          status: "partially_completed",
          completed: [
            { toolCallId: "undo-first", name: "nodes.create", summary: "创建 undo-first。" },
          ],
          incomplete: [
            { toolCallId: "undo-second", name: "nodes.create", summary: "创建 undo-second。" },
          ],
          error: { code: "document_commit_failed", message: "host save failed" },
        },
        "document-1",
        "conversation-1",
        "batch-partial-undo",
      ),
    );

    expect(runtime.canUndoPartialResults()).toBe(true);
    expect(runtime.undoPartialResults()).toBe(true);
    expect(store.nodes).toHaveLength(0);
    expect(runtime.canUndoPartialResults()).toBe(false);

    expect(store.redo()).toMatchObject({ status: "changed" });
    transport.emit(
      createEvent(
        "undo-partial-restored",
        "cursor-undo-partial-restored",
        "turn.partially_completed",
        {
          status: "partially_completed",
          completed: [
            { toolCallId: "undo-first", name: "nodes.create", summary: "创建 undo-first。" },
          ],
          incomplete: [
            { toolCallId: "undo-second", name: "nodes.create", summary: "创建 undo-second。" },
          ],
          error: { code: "document_commit_failed", message: "host save failed" },
        },
        "document-1",
        "conversation-1",
        "batch-partial-undo",
      ),
    );
    expect(runtime.canUndoPartialResults()).toBe(true);

    expect(
      store.addNodeFromMaterial({
        materialType: "text_multi",
        dropWorld: { x: 480, y: 90 },
      }),
    ).toMatchObject({ status: "changed" });
    expect(runtime.canUndoPartialResults()).toBe(false);
    expect(runtime.undoPartialResults()).toBe(false);
    expect(store.nodes).toHaveLength(2);
    runtime.dispose();
  });

  it("does not commit no-op, revision-conflict, or invalid-lease nodes.create requests", async () => {
    const transport = new FakeAgentTransport();
    const config = createCompleteConfig(transport);
    const commitAgentDocument = vi.fn();
    config.documentCommitAdapter = { commitAgentDocument };
    const execute = vi
      .fn<EditorToolExecutor["execute"]>()
      .mockImplementationOnce((toolCall) => ({
        toolCallId: toolCall.toolCallId,
        name: "nodes.create",
        status: "noop",
        summary: "素材节点未发生变化。",
        data: { documentRevision: 7, previousDocumentRevision: 7, targetIds: [] },
      }))
      .mockImplementationOnce((toolCall) => ({
        toolCallId: toolCall.toolCallId,
        name: "nodes.create",
        status: "revision_conflict",
        summary: "文档 revision 已变化。",
        data: { documentRevision: 7, targetIds: [] },
      }));
    const toolPort: EditorToolExecutor = {
      execute,
      getDocumentRevision: () => 7,
      getDocumentNodeCount: () => 0,
      exportDocument: () => ({
        schemaVersion: EditorSchemaVersion,
        topologicalConnections: [],
        dataSources: { connections: {}, bindings: {} },
        canvas: {
          sizeMode: "fit",
          fixedSize: { width: 1920, height: 1080 },
          backgroundColor: "#ffffff",
          grid: { enabled: true, size: 20, color: "#d1d5db", opacity: 0.5, strokeWidth: 1 },
        },
        nodes: [],
      }),
      restoreDocument: () => true,
      clearHighlights: vi.fn(),
    };
    const ids = [
      "bootstrap",
      "batch-noop",
      "result-noop",
      "batch-conflict",
      "result-conflict",
      "result-invalid-lease",
      "result-expired-lease",
    ];
    let now = new Date("2026-07-30T08:00:00.000Z");
    const runtime = createAgentClient({
      config,
      toolPort,
      ownerId: "editor-owner",
      clock: () => now,
      createId: () => ids.shift() ?? "unexpected",
    });
    await runtime.start();
    transport.emit(
      createEvent("lease-for-nonchanged", "cursor-lease-nonchanged", "write_lease.acquired", {
        ownerId: "editor-owner",
        fencingToken: 13,
        renewedAt: "2026-07-30T07:59:50.000Z",
        expiresAt: "2026-07-30T08:00:30.000Z",
      }),
    );
    const request = (toolCallId: string, fencingToken: number) =>
      createEvent(`${toolCallId}-event`, `${toolCallId}-cursor`, "tool_call.requested", {
        summary: "创建素材。",
        argumentsHash: "c".repeat(64),
        toolCall: {
          toolCallId,
          name: "nodes.create",
          arguments: {
            materialType: "device",
            worldPosition: { x: 40, y: 50 },
            expectedRevision: 7,
            fencingToken,
          },
        },
      });

    transport.emit(request("create-noop", 13));
    await vi.waitFor(() =>
      expect(transport.commands[transport.commands.length - 1]).toMatchObject({
        commandId: "result-noop",
        commandType: "tool.result",
        payload: { result: { status: "noop" } },
      }),
    );
    transport.emit(request("create-conflict", 13));
    await vi.waitFor(() =>
      expect(transport.commands[transport.commands.length - 1]).toMatchObject({
        commandId: "result-conflict",
        commandType: "tool.result",
        payload: { result: { status: "revision_conflict" } },
      }),
    );
    transport.emit(request("create-invalid-lease", 99));
    await vi.waitFor(() =>
      expect(transport.commands[transport.commands.length - 1]).toMatchObject({
        commandId: "result-invalid-lease",
        commandType: "tool.result",
        payload: {
          result: { status: "rejected", data: { error: { code: "invalid_write_lease" } } },
        },
      }),
    );
    now = new Date("2026-07-30T08:00:31.000Z");
    transport.emit(request("create-expired-lease", 13));
    await vi.waitFor(() =>
      expect(transport.commands[transport.commands.length - 1]).toMatchObject({
        commandId: "result-expired-lease",
        commandType: "tool.result",
        payload: {
          result: { status: "rejected", data: { error: { code: "invalid_write_lease" } } },
        },
      }),
    );

    expect(execute).toHaveBeenCalledTimes(2);
    expect(execute).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ toolCallId: "create-noop" }),
      {
        batchId: "batch-noop",
      },
    );
    expect(execute).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ toolCallId: "create-conflict" }),
      { batchId: "batch-conflict" },
    );
    expect(commitAgentDocument).not.toHaveBeenCalled();
    runtime.dispose();
  });

  it("does not re-execute completed editor tools while replaying durable events", async () => {
    const transport = new FakeAgentTransport();
    const toolCall = {
      toolCallId: "tool-replayed",
      name: "workspace.get_summary",
      arguments: {},
    } as const;
    const result: AgentEditorToolResult = {
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: "noop",
      summary: "历史调用已完成。",
      data: {
        documentRevision: 2,
        snapshotRevision: 2,
        nodeCount: 0,
        selectedCount: 0,
        materialCount: 0,
      },
    };
    transport.durableItems.push(
      createEvent("replay-request", "cursor-replay-1", "tool_call.requested", {
        summary: "读取工作区。",
        toolCall,
      }),
      createEvent("replay-complete", "cursor-replay-2", "tool_call.completed", {
        summary: result.summary,
        result,
      }),
    );
    const execute = vi.fn<EditorToolExecutor["execute"]>();
    const runtime = createAgentClient({
      config: createCompleteConfig(transport),
      toolPort: { execute, getDocumentNodeCount: () => 0, clearHighlights: vi.fn() },
    });

    await runtime.start();
    await Promise.resolve();
    expect(execute).not.toHaveBeenCalled();
    expect(
      transport.commands.filter((command) => command.commandType === "tool.result"),
    ).toHaveLength(0);
    runtime.dispose();
  });

  it("restores active content before reconciling an unreceipted canvas write", async () => {
    const transport = new FakeAgentTransport();
    transport.durableItems.push(
      createEvent("recovery-conversation", "cursor-recovery-1", "conversation.created", {
        title: "恢复会话",
      }),
      createEvent("recovery-selected", "cursor-recovery-2", "conversation.selected", {}),
      createEvent("recovery-started", "cursor-recovery-3", "turn.started", {
        status: "running",
      }),
      createEvent("recovery-request", "cursor-recovery-4", "tool_call.requested", {
        summary: "移动标题。",
        argumentsHash: "a".repeat(64),
        toolCall: {
          toolCallId: "recovery-move",
          name: "nodes.move",
          arguments: {
            targetIds: ["title-1"],
            delta: { x: 20, y: 10 },
            expectedRevision: 7,
            fencingToken: 3,
          },
        },
      }),
      {
        streamItemType: "active_content_snapshot",
        protocolVersion: 1,
        documentRef: "document-1",
        blocks: [
          {
            conversationId: "conversation-1",
            turnId: "turn-1",
            blockId: "recovery-reasoning",
            attemptId: "attempt-recovery",
            kind: "reasoning",
            text: "正在恢复持久回合。",
          },
        ],
      },
    );
    const execute = vi.fn<EditorToolExecutor["execute"]>();
    const runtime = createAgentClient({
      config: createCompleteConfig(transport),
      toolPort: {
        execute,
        getDocumentRevision: () => 7,
        getDocumentNodeCount: () => 1,
        clearHighlights: vi.fn(),
      },
      createId: () => "recovery-result-command",
    });

    await runtime.start();
    await vi.waitFor(() =>
      expect(
        transport.commands.find((command) => command.commandType === "tool.result"),
      ).toMatchObject({
        commandId: "recovery-result-command",
        payload: {
          turnId: "turn-1",
          result: {
            toolCallId: "recovery-move",
            name: "nodes.move",
            status: "reconciliation_required",
          },
        },
      }),
    );
    expect(execute).not.toHaveBeenCalled();
    expect(runtime.getSnapshot().timeline).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "recovery-reasoning",
          kind: "reasoning",
          content: "正在恢复持久回合。",
        }),
        expect.objectContaining({
          id: "recovery-move",
          kind: "execution",
          status: "reconciliation_required",
        }),
      ]),
    );
    runtime.dispose();
  });

  it("invalidates stale target clarification instead of resolving an old candidate", async () => {
    const transport = new FakeAgentTransport();
    const staleResult: AgentEditorToolResult = {
      toolCallId: "tool-stale",
      name: "nodes.find",
      status: "needs_clarification",
      summary: "请选择目标。",
      data: {
        documentRevision: 7,
        candidates: [
          {
            candidateId: "candidate-1",
            targetId: "pump-1",
            portId: "outlet-a",
            label: "1. A 回路出水口",
            role: "outlet",
            category: "process-piping",
            occupied: false,
            worldPosition: { x: 80, y: 40 },
          },
          {
            candidateId: "candidate-2",
            targetId: "pump-1",
            portId: "outlet-b",
            label: "2. B 回路出水口",
            role: "outlet",
            category: "process-piping",
            occupied: false,
            worldPosition: { x: 80, y: 80 },
          },
        ],
      },
    };
    const clearHighlights = vi.fn();
    let documentRevision = 7;
    const runtime = createAgentClient({
      config: createCompleteConfig(transport),
      toolPort: {
        execute: vi.fn(() => staleResult),
        getDocumentRevision: () => documentRevision,
        getDocumentNodeCount: () => 0,
        clearHighlights,
      },
      createId: (() => {
        const ids = ["bootstrap", "initial-result", "stale-result"];
        return () => ids.shift() ?? "unexpected";
      })(),
    });
    await runtime.start();
    transport.emit(
      createEvent("request-stale", "cursor-stale", "tool_call.requested", {
        summary: "查找泵。",
        toolCall: {
          toolCallId: "tool-stale",
          name: "nodes.find",
          arguments: { query: { name: "泵" }, resolveTarget: true },
        },
      }),
    );
    await Promise.resolve();

    documentRevision = 8;
    await expect(runtime.resolveClarification("candidate-1")).resolves.toBe(true);
    expect(transport.commands[transport.commands.length - 1]).toMatchObject({
      commandId: "stale-result",
      commandType: "tool.result",
      payload: {
        turnId: "turn-1",
        result: {
          toolCallId: "tool-stale",
          status: "reconciliation_required",
          data: { documentRevision: 8, error: { code: "stale_clarification" } },
        },
      },
    });
    expect(runtime.getSnapshot().pendingClarification).toBeUndefined();
    expect(clearHighlights).toHaveBeenCalled();
    runtime.dispose();
  });

  it("steers and stops the active Agent turn through explicit runtime commands", async () => {
    const transport = new FakeAgentTransport();
    const ids = [
      "bootstrap-conversation",
      "command-start",
      "command-steer",
      "command-stop",
      "command-new",
    ];
    const runtime = createAgentClient({
      config: createCompleteConfig(transport),
      createId: () => ids.shift() ?? "unexpected-command",
    });
    await runtime.start();
    await runtime.sendMessage("移动并改色");
    transport.emit(
      createEvent(
        "event-queued",
        "cursor-queued",
        "turn.queued",
        { messageId: "message-1", status: "queued" },
        "document-1",
        "conversation-default",
      ),
    );
    transport.emit(
      createEvent(
        "event-started",
        "cursor-started",
        "turn.started",
        { status: "running" },
        "document-1",
        "conversation-default",
      ),
    );

    expect(runtime.getSnapshot().activeTurn).toEqual({
      id: "turn-1",
      conversationId: "conversation-default",
      status: "running",
    });
    await runtime.sendMessage("只移动，不要改色");
    await runtime.stopTurn();
    await runtime.stopAndStartNewTurn("创建一个独立的新布局");

    expect(transport.commands.slice(-4)).toEqual([
      expect.objectContaining({
        commandId: "command-start",
        commandType: "turn.start",
        payload: { content: "移动并改色" },
      }),
      expect.objectContaining({
        commandId: "command-steer",
        commandType: "turn.steer",
        payload: { turnId: "turn-1", content: "只移动，不要改色" },
      }),
      expect.objectContaining({
        commandId: "command-stop",
        commandType: "turn.stop",
        payload: { turnId: "turn-1" },
      }),
      expect.objectContaining({
        commandId: "command-new",
        commandType: "turn.stop_and_start",
        payload: { turnId: "turn-1", content: "创建一个独立的新布局" },
      }),
    ]);
    transport.emit(
      createEvent(
        "event-steering",
        "cursor-steering",
        "steering_message.created",
        { messageId: "message-steering", content: "只移动，不要改色" },
        "document-1",
        "conversation-default",
      ),
    );
    expect(runtime.getSnapshot().timeline).toContainEqual({
      id: "message-steering",
      turnId: "turn-1",
      kind: "user",
      content: "只移动，不要改色",
      steering: true,
    });
    transport.emit(
      createEvent(
        "event-stopping",
        "cursor-stopping",
        "turn.stop_requested",
        { status: "stopping" },
        "document-1",
        "conversation-default",
      ),
    );
    expect(runtime.getSnapshot().activeTurn?.status).toBe("stopping");
    transport.emit(
      createEvent(
        "event-stopped",
        "cursor-stopped",
        "turn.stopped",
        { status: "stopped" },
        "document-1",
        "conversation-default",
      ),
    );
    expect(runtime.getSnapshot().activeTurn).toBeUndefined();
  });

  it("requires an active turn to stop before selecting another conversation", async () => {
    const transport = new FakeAgentTransport();
    const ids = ["stop-before-switch", "select-after-stop"];
    transport.durableItems.push(
      createEvent(
        "conversation-1-created",
        "1",
        "conversation.created",
        { title: "会话一" },
        "document-1",
        "conversation-1",
      ),
      createEvent(
        "conversation-1-selected",
        "2",
        "conversation.selected",
        {},
        "document-1",
        "conversation-1",
      ),
      createEvent(
        "conversation-2-created",
        "3",
        "conversation.created",
        { title: "会话二" },
        "document-1",
        "conversation-2",
      ),
      createEvent(
        "turn-1-running",
        "4",
        "turn.started",
        { status: "running" },
        "document-1",
        "conversation-1",
      ),
    );
    const runtime = createAgentClient({
      config: createCompleteConfig(transport),
      createId: () => ids.shift() ?? "unexpected-command",
    });
    await runtime.start();

    await expect(runtime.selectConversation("conversation-2")).resolves.toBe(false);
    expect(transport.commands).toHaveLength(0);
    await expect(runtime.stopAndSelectConversation("conversation-2")).resolves.toBe(true);
    expect(transport.commands).toEqual([
      expect.objectContaining({
        commandId: "stop-before-switch",
        commandType: "turn.stop",
        conversationId: "conversation-1",
        payload: { turnId: "turn-1" },
      }),
      expect.objectContaining({
        commandId: "select-after-stop",
        commandType: "conversation.select",
        conversationId: "conversation-2",
      }),
    ]);
    expect(runtime.getSnapshot().activeConversationId).toBe("conversation-2");
  });

  it("requires an active turn to stop before creating or archiving away from its conversation", async () => {
    const transport = new FakeAgentTransport();
    const ids = ["stop-before-create", "new-conversation"];
    transport.durableItems.push(
      createEvent(
        "conversation-1-created",
        "1",
        "conversation.created",
        { title: "会话一" },
        "document-1",
        "conversation-1",
      ),
      createEvent(
        "conversation-1-selected",
        "2",
        "conversation.selected",
        {},
        "document-1",
        "conversation-1",
      ),
      createEvent(
        "turn-1-running",
        "3",
        "turn.started",
        { status: "running" },
        "document-1",
        "conversation-1",
      ),
    );
    const runtime = createAgentClient({
      config: createCompleteConfig(transport),
      createId: () => ids.shift() ?? "unexpected-command",
    });
    await runtime.start();

    await expect(runtime.createConversation()).rejects.toThrow("active turn");
    await expect(runtime.archiveConversation("conversation-1")).resolves.toBe(false);
    expect(transport.commands).toHaveLength(0);

    await expect(runtime.stopAndCreateConversation()).resolves.toBe(
      "conversation-new-conversation",
    );
    expect(transport.commands).toEqual([
      expect.objectContaining({
        commandId: "stop-before-create",
        commandType: "turn.stop",
        conversationId: "conversation-1",
        payload: { turnId: "turn-1" },
      }),
      expect.objectContaining({
        commandId: "conversation-create-new-conversation",
        commandType: "conversation.create",
        conversationId: "conversation-new-conversation",
      }),
    ]);
  });

  it("stops an active turn before explicitly archiving its conversation", async () => {
    const transport = new FakeAgentTransport();
    const ids = ["stop-before-archive", "archive-after-stop"];
    transport.durableItems.push(
      createEvent(
        "conversation-1-created",
        "1",
        "conversation.created",
        { title: "会话一" },
        "document-1",
        "conversation-1",
      ),
      createEvent(
        "conversation-1-selected",
        "2",
        "conversation.selected",
        {},
        "document-1",
        "conversation-1",
      ),
      createEvent(
        "turn-1-running",
        "3",
        "turn.started",
        { status: "running" },
        "document-1",
        "conversation-1",
      ),
    );
    const runtime = createAgentClient({
      config: createCompleteConfig(transport),
      createId: () => ids.shift() ?? "unexpected-command",
    });
    await runtime.start();

    await expect(runtime.stopAndArchiveConversation("conversation-1")).resolves.toBe(true);
    expect(transport.commands.slice(0, 2)).toEqual([
      expect.objectContaining({
        commandId: "stop-before-archive",
        commandType: "turn.stop",
        payload: { turnId: "turn-1" },
      }),
      expect.objectContaining({
        commandId: "archive-after-stop",
        commandType: "conversation.archive",
        conversationId: "conversation-1",
      }),
    ]);
    expect(transport.commands[2]).toMatchObject({ commandType: "conversation.create" });
  });

  it("starts a fresh turn instead of steering after stop intent is durable", async () => {
    const transport = new FakeAgentTransport();
    const ids = ["bootstrap", "start", "stop", "fresh-start"];
    const runtime = createAgentClient({
      config: createCompleteConfig(transport),
      createId: () => ids.shift() ?? "unexpected-command",
    });
    await runtime.start();
    await runtime.sendMessage("旧任务");
    transport.emit(
      createEvent(
        "turn-running",
        "1",
        "turn.started",
        { status: "running" },
        "document-1",
        "conversation-default",
      ),
    );
    await runtime.stopTurn();
    transport.emit(
      createEvent(
        "turn-stopping",
        "2",
        "turn.stop_requested",
        { status: "stopping" },
        "document-1",
        "conversation-default",
      ),
    );

    await runtime.sendMessage("停止后立即开始的新任务");

    expect(transport.commands[transport.commands.length - 1]).toMatchObject({
      commandId: "fresh-start",
      commandType: "turn.start",
      payload: { content: "停止后立即开始的新任务" },
    });
  });

  it("projects a durable turn failure as a public timeline error", async () => {
    const transport = new FakeAgentTransport();
    const runtime = createAgentClient({ config: createCompleteConfig(transport) });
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

    expect(runtime.getSnapshot().timeline).toEqual([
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
    const runtime = createAgentClient({ config: createCompleteConfig(transport) });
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

    expect(runtime.getSnapshot().timeline).toHaveLength(1);
  });

  it("merges active snapshots and offset deltas without joining model attempts", async () => {
    const transport = new FakeAgentTransport();
    const runtime = createAgentClient({ config: createCompleteConfig(transport) });
    await runtime.start();
    const durableCursor = runtime.getSnapshot().cursor;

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
    expect(runtime.getSnapshot().timeline[runtime.getSnapshot().timeline.length - 1]).toMatchObject(
      {
        content: "abcdefg",
      },
    );

    const newDelta = { ...oldDelta, attemptId: "attempt-new", offset: 0, text: "new" };
    transport.emitLive(newDelta);
    transport.emitLive({ ...oldDelta, offset: 7, text: "late" });
    expect(runtime.getSnapshot().timeline[runtime.getSnapshot().timeline.length - 1]).toMatchObject(
      {
        content: "new",
      },
    );
    expect(runtime.getSnapshot().cursor).toBe(durableCursor);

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
    expect(runtime.getSnapshot().timeline.filter((item) => item.kind === "assistant")).toEqual([
      {
        id: "turn-streaming:assistant",
        turnId: "turn-1",
        kind: "assistant",
        content: "new complete",
      },
    ]);
    expect(runtime.getSnapshot().cursor).toBe("cursor-completed");
  });

  it("shares an in-flight start and creates only one subscription", async () => {
    const transport = new FakeAgentTransport();
    const runtime = createAgentClient({ config: createCompleteConfig(transport) });

    await Promise.all([runtime.start(), runtime.start()]);

    expect(transport.negotiateCapabilities).toHaveBeenCalledOnce();
    expect(transport.subscriptions).toHaveLength(1);
  });

  it("reports rejected commands without treating them as sent", async () => {
    const transport = new FakeAgentTransport();
    transport.acceptance = { status: "rejected", reason: "Conversation is archived." };
    const config = createCompleteConfig(transport);
    const runtime = createAgentClient({ config });
    await runtime.start();

    await expect(runtime.sendMessage("移动节点")).resolves.toBe(false);
    expect(config.onDiagnostic).toHaveBeenCalledWith(
      expect.objectContaining({
        code: "command_rejected",
        details: { reason: "Conversation is archived." },
      }),
    );
  });

  it("restores the current write execution lease and clears it after loss", async () => {
    const transport = new FakeAgentTransport();
    transport.durableItems.push(
      createEvent(
        "lease-acquired",
        "cursor-lease-1",
        "write_lease.acquired",
        {
          ownerId: "owner-1",
          fencingToken: 4,
          renewedAt: "2026-07-30T08:00:00.000Z",
          expiresAt: "2026-07-30T08:00:30.000Z",
        },
        "document-1",
        "conversation-default",
      ),
    );
    const runtime = createAgentClient({
      config: createCompleteConfig(transport),
      ownerId: "owner-1",
      clock: () => new Date("2026-07-30T08:00:05.000Z"),
    });

    await runtime.start();

    expect(runtime.getSnapshot().writeLease).toMatchObject({
      status: "owned",
      ownerId: "owner-1",
      fencingToken: 4,
    });
    transport.emit(
      createEvent(
        "lease-lost",
        "cursor-lease-2",
        "write_lease.lost",
        {
          ownerId: "owner-1",
          fencingToken: 4,
          reason: "taken_over",
          lostAt: "2026-07-30T08:00:06.000Z",
        },
        "document-1",
        "conversation-default",
      ),
    );
    expect(runtime.getSnapshot().writeLease).toEqual({ status: "none" });
  });

  it("shows a lease conflict and can explicitly take over", async () => {
    const transport = new FakeAgentTransport();
    const runtime = createAgentClient({
      config: createCompleteConfig(transport),
      ownerId: "owner-2",
      clock: () => new Date("2026-07-30T08:00:05.000Z"),
    });
    await runtime.start();
    transport.acceptance = {
      status: "rejected",
      outcome: "rejected",
      reason: "Another editor owns the write execution lease.",
      writeLease: {
        ownerId: "owner-1",
        fencingToken: 2,
        renewedAt: "2026-07-30T08:00:00.000Z",
        expiresAt: "2026-07-30T08:00:30.000Z",
      },
    };

    await expect(runtime.acquireWriteLease()).resolves.toBe(false);
    expect(runtime.getSnapshot().writeLease).toMatchObject({
      status: "other",
      ownerId: "owner-1",
      fencingToken: 2,
    });

    transport.acceptance = {
      status: "accepted",
      outcome: "accepted",
      writeLease: {
        ownerId: "owner-2",
        fencingToken: 3,
        renewedAt: "2026-07-30T08:00:05.000Z",
        expiresAt: "2026-07-30T08:00:35.000Z",
      },
    };
    await expect(runtime.takeoverWriteLease()).resolves.toBe(true);
    expect(runtime.getSnapshot().writeLease).toMatchObject({
      status: "owned",
      ownerId: "owner-2",
      fencingToken: 3,
    });
    expect(
      transport.commands
        .filter((command) => command.commandType.startsWith("write_lease."))
        .map((command) => command.commandType),
    ).toEqual(["write_lease.acquire", "write_lease.takeover"]);
  });

  it("clears another owner's lease when its expiry time is reached", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-30T08:00:05.000Z"));
    try {
      const transport = new FakeAgentTransport();
      const runtime = createAgentClient({
        config: createCompleteConfig(transport),
        ownerId: "owner-2",
        clock: () => new Date(Date.now()),
      });
      await runtime.start();
      transport.emit(
        createEvent(
          "lease-acquired-by-other",
          "cursor-lease-other",
          "write_lease.acquired",
          {
            ownerId: "owner-1",
            fencingToken: 2,
            renewedAt: "2026-07-30T08:00:00.000Z",
            expiresAt: "2026-07-30T08:00:30.000Z",
          },
          "document-1",
          "conversation-default",
        ),
      );

      await vi.advanceTimersByTimeAsync(24_999);
      expect(runtime.getSnapshot().writeLease.status).toBe("other");
      await vi.advanceTimersByTimeAsync(1);
      expect(runtime.getSnapshot().writeLease).toEqual({ status: "none" });

      runtime.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it("renews an owned lease and makes a best-effort release on dispose", async () => {
    vi.useFakeTimers();
    try {
      const transport = new FakeAgentTransport();
      transport.acceptance = {
        status: "accepted",
        outcome: "accepted",
        writeLease: {
          ownerId: "owner-1",
          fencingToken: 1,
          renewedAt: "2026-07-30T08:00:00.000Z",
          expiresAt: "2026-07-30T08:00:30.000Z",
        },
      };
      const runtime = createAgentClient({
        config: createCompleteConfig(transport),
        ownerId: "owner-1",
        clock: () => new Date("2026-07-30T08:00:05.000Z"),
        writeLeaseRenewIntervalMs: 10_000,
      });
      await runtime.start();
      await runtime.acquireWriteLease();

      await vi.advanceTimersByTimeAsync(10_000);
      expect(
        transport.commands.filter((command) => command.commandType === "write_lease.renew"),
      ).toHaveLength(1);

      runtime.dispose();
      expect(transport.commands[transport.commands.length - 1]).toMatchObject({
        commandType: "write_lease.release",
        payload: { ownerId: "owner-1", fencingToken: 1 },
      });
      await vi.advanceTimersByTimeAsync(30_000);
      expect(
        transport.commands.filter((command) => command.commandType === "write_lease.renew"),
      ).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("interrupts stale work on an external revision and requires explicit resume after refresh", async () => {
    let documentRevision = 7;
    const execute = vi.fn<EditorToolExecutor["execute"]>();
    const clearHighlights = vi.fn();
    const toolPort: EditorToolExecutor = {
      execute,
      getDocumentRevision: () => documentRevision,
      getDocumentNodeCount: () => 4,
      clearHighlights,
    };
    const transport = new FakeAgentTransport();
    const runtime = createAgentClient({
      config: createCompleteConfig(transport),
      toolPort,
      ownerId: "owner-revision",
    });
    await runtime.start();
    transport.emit(
      createEvent(
        "turn-running",
        "cursor-turn-running",
        "turn.started",
        { status: "running" },
        "document-1",
        "conversation-default",
      ),
    );
    transport.emit(
      createEvent("lease-revision", "cursor-lease-revision", "write_lease.acquired", {
        ownerId: "owner-revision",
        fencingToken: 7,
        renewedAt: "2026-07-30T08:00:00.000Z",
        expiresAt: "2099-07-30T08:00:30.000Z",
      }),
    );
    transport.emit(
      createEvent(
        "approval-revision",
        "cursor-approval-revision",
        "tool_call.approval_requested",
        {
          proposal: {
            proposalId: "proposal-revision",
            toolCallId: "tool-revision",
            toolName: "nodes.delete",
            arguments: {
              targetIds: ["node-1"],
              expectedRevision: 7,
              fencingToken: 7,
            },
            targetIds: ["node-1"],
            impact: {
              affectedObjectCount: 1,
              documentObjectCount: 4,
              documentFraction: 0.25,
              summary: "删除一个节点。",
            },
            documentRevision: 7,
          },
        },
        "document-1",
        "conversation-default",
      ),
    );

    documentRevision = 8;
    await expect(runtime.notifyDocumentRevisionChanged(8)).resolves.toBe(true);

    expect(runtime.getSnapshot().activeTurn).toMatchObject({ id: "turn-1", status: "interrupted" });
    expect(runtime.getSnapshot().pendingApproval).toBeUndefined();
    expect(runtime.getSnapshot().timeline).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "tool-revision", kind: "execution", status: "expired" }),
      ]),
    );
    expect(runtime.getSnapshot().writeLease).toEqual({ status: "none" });
    expect(clearHighlights).toHaveBeenCalled();
    expect(transport.commands[transport.commands.length - 1]).toMatchObject({
      commandType: "turn.interrupt",
      payload: {
        turnId: "turn-1",
        previousDocumentRevision: 7,
        documentRevision: 8,
        reason: "document_revision_changed",
      },
    });

    transport.emit(
      createEvent(
        "turn-interrupted",
        "cursor-turn-interrupted",
        "turn.interrupted",
        {
          status: "interrupted",
          reason: "document_revision_changed",
          previousDocumentRevision: 7,
          documentRevision: 8,
        },
        "document-1",
        "conversation-default",
        "batch-revision",
      ),
    );
    transport.emitLive(
      createEvent("tool-after-interruption", "cursor-tool-after", "tool_call.requested", {
        summary: "不应再执行。",
        argumentsHash: "a".repeat(64),
        toolCall: {
          toolCallId: "tool-after-interruption",
          name: "nodes.move",
          arguments: {
            targetIds: ["node-1"],
            delta: { x: 10, y: 0 },
            expectedRevision: 7,
            fencingToken: 7,
          },
        },
      }),
    );
    await Promise.resolve();
    expect(execute).not.toHaveBeenCalled();

    runtime.dispose();
    const restored = createAgentClient({
      config: createCompleteConfig(transport),
      toolPort,
      ownerId: "owner-revision",
    });
    await restored.start();
    expect(restored.getSnapshot().activeTurn).toMatchObject({
      id: "turn-1",
      status: "interrupted",
      batchId: "batch-revision",
    });
    await expect(restored.resumeInterruptedTurn()).resolves.toBe(true);
    expect(transport.commands[transport.commands.length - 1]).toMatchObject({
      commandType: "turn.resume",
      payload: { turnId: "turn-1", documentRevision: 8 },
    });
    restored.dispose();
  });

  it("projects one document takeover across multiple Runtime instances without losing committed effects", async () => {
    let documentRevision = 7;
    const transport = new FakeAgentTransport();
    transport.durableItems.push(
      createEvent(
        "conversation-multi",
        "cursor-multi-1",
        "conversation.created",
        { title: "共享会话" },
        "document-1",
        "conversation-multi",
      ),
      createEvent(
        "conversation-selected-multi",
        "cursor-multi-2",
        "conversation.selected",
        {},
        "document-1",
        "conversation-multi",
      ),
      createEvent(
        "turn-running-multi",
        "cursor-multi-3",
        "turn.started",
        { status: "running" },
        "document-1",
        "conversation-multi",
        "batch-multi",
      ),
      createEvent(
        "lease-multi",
        "cursor-multi-4",
        "write_lease.acquired",
        {
          ownerId: "owner-first",
          fencingToken: 9,
          renewedAt: "2026-07-30T08:00:00.000Z",
          expiresAt: "2099-07-30T08:00:30.000Z",
        },
        "document-1",
        "conversation-multi",
      ),
      createEvent(
        "effect-multi",
        "cursor-multi-5",
        "batch.effect_committed",
        {
          effect: { toolCallId: "move-multi", name: "nodes.move", summary: "已移动节点。" },
          committedEffectCount: 1,
        },
        "document-1",
        "conversation-multi",
        "batch-multi",
      ),
      createEvent(
        "approval-multi",
        "cursor-multi-6",
        "tool_call.approval_requested",
        {
          proposal: {
            proposalId: "proposal-multi",
            toolCallId: "delete-multi",
            toolName: "nodes.delete",
            arguments: { targetIds: ["node-1"], expectedRevision: 7, fencingToken: 9 },
            targetIds: ["node-1"],
            impact: {
              affectedObjectCount: 1,
              documentObjectCount: 4,
              documentFraction: 0.25,
              summary: "删除一个节点。",
            },
            documentRevision: 7,
          },
        },
        "document-1",
        "conversation-multi",
        "batch-multi",
      ),
    );
    const createRuntime = (ownerId: string) =>
      createAgentClient({
        config: createCompleteConfig(transport),
        ownerId,
        toolPort: {
          execute: vi.fn(),
          getDocumentRevision: () => documentRevision,
          getDocumentNodeCount: () => 4,
          clearHighlights: vi.fn(),
        },
      });
    const first = createRuntime("owner-first");
    const second = createRuntime("owner-second");
    await Promise.all([first.start(), second.start()]);

    documentRevision = 8;
    await first.notifyDocumentRevisionChanged(8);
    transport.emit(
      createEvent(
        "turn-interrupted-multi",
        "cursor-multi-7",
        "turn.interrupted",
        {
          status: "interrupted",
          reason: "document_revision_changed",
          previousDocumentRevision: 7,
          documentRevision: 8,
        },
        "document-1",
        "conversation-multi",
        "batch-multi",
      ),
    );

    for (const runtime of [first, second]) {
      expect(runtime.getSnapshot().activeTurn?.status).toBe("interrupted");
      expect(runtime.getSnapshot().pendingApproval).toBeUndefined();
      expect(runtime.getSnapshot().writeLease).toEqual({ status: "none" });
      expect(runtime.getSnapshot().timeline).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: "batch-multi",
            kind: "batch",
            committedEffectCount: 1,
          }),
          expect.objectContaining({ kind: "interruption", documentRevision: 8 }),
        ]),
      );
      runtime.dispose();
    }
  });

  it("isolates document projections and clears temporary state on dispose", async () => {
    const transport = new FakeAgentTransport();
    const first = createAgentClient({
      config: createCompleteConfig(transport, "document-1"),
    });
    const second = createAgentClient({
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

    expect(first.getSnapshot().timeline).toHaveLength(1);
    expect(second.getSnapshot().timeline).toHaveLength(0);

    first.dispose();

    expect(transport.subscriptions[0]?.unsubscribed).toBe(true);
    expect(first.getSnapshot().timeline).toEqual([]);
    expect(first.getSnapshot().status).toBe("disposed");
    expect(transport.subscriptions[1]?.unsubscribed).toBe(false);
  });
});

describe("editor Agent configuration", () => {
  it("accepts only a complete compatible opt-in configuration", () => {
    const transport = new FakeAgentTransport();
    expect(resolveAgentClientConfig(createCompleteConfig(transport))).toMatchObject({
      enabled: true,
    });
  });

  it("returns structured diagnostics for missing and incompatible integration fields", () => {
    expect(
      resolveAgentClientConfig({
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
