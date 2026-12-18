import type {
  AgentClient,
  AgentClientSnapshot,
  AgentConversationSettingsCommandCapability,
  CreateAgentClientOptions,
  EditorToolExecutorPort,
} from "@ek-aiot/2d-editor-agent";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AGENT_TOOL_CATALOG_VERSION } from "@ek-aiot/agent-protocol";

import {
  EditorSchemaVersion,
  createDefaultCanvasConfig,
  createEmptyDataSources,
  type EditorDocument,
  type MaterialItem,
  type NodeInstance,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";

const agentMocks = vi.hoisted(() => ({
  clients: [] as ControlledAgentClient[],
  createOptions: [] as CreateAgentClientOptions<EditorDocument>[],
  stageHandle: null as StageHandle | null,
}));

vi.mock("../CanvasHost", () => ({
  CanvasHost: (props: { onStageHandleChange?: (handle: StageHandle | null) => void }) => {
    props.onStageHandleChange?.(agentMocks.stageHandle);
    return <main data-testid="canvas-host" />;
  },
}));
vi.mock("../components/EditorToolbar", () => ({
  EditorToolbar: () => <header data-testid="editor-toolbar" />,
}));
vi.mock("../components/MaterialPanel", () => ({
  MaterialPanel: () => <aside data-testid="material-panel" />,
}));
vi.mock("../components/RightSidebar", () => ({
  RightSidebar: () => <aside data-testid="properties-panel" />,
}));
vi.mock("../components/dataSources/DataSourcesPanel", () => ({
  DataSourcesPanel: () => <div data-testid="data-sources-panel" />,
}));
vi.mock("@ek-aiot/2d-editor-agent", async (importOriginal) => {
  const original = await importOriginal<typeof import("@ek-aiot/2d-editor-agent")>();
  return {
    ...original,
    createAgentClient: (options: CreateAgentClientOptions<EditorDocument>) => {
      const client = new ControlledAgentClient();
      agentMocks.clients.push(client);
      agentMocks.createOptions.push(options);
      return client;
    },
  };
});

import { ReactEditorShell } from "../ReactEditorShell";
import { createEditorController } from "../controller/editorController";

const capabilities = {
  protocolVersion: 1,
  toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
  capabilities: { rawReasoning: true },
} as const;

const emptySnapshot: AgentClientSnapshot = {
  status: "ready",
  conversations: [],
  writeLease: { status: "none" },
  timeline: [],
};

class ControlledAgentClient implements AgentClient {
  private snapshot: Readonly<AgentClientSnapshot> = emptySnapshot;
  private readonly listeners = new Set<() => void>();

  readonly start = vi.fn(async () => true);
  readonly createConversation = vi.fn(async () => "conversation-new");
  readonly selectConversation = vi.fn(async () => true);
  readonly renameConversation = vi.fn(async () => true);
  readonly archiveConversation = vi.fn(async () => true);
  readonly restoreConversation = vi.fn(async () => true);
  readonly deleteConversation = vi.fn(async () => true);
  readonly sendMessage = vi.fn(async () => true);
  readonly stopTurn = vi.fn(async () => true);
  readonly continueTurn = vi.fn(async () => true);
  readonly keepPartialResults = vi.fn(() => true);
  readonly canUndoPartialResults = vi.fn(() => true);
  readonly undoPartialResults = vi.fn(() => true);
  readonly resolveClarification = vi.fn(async () => true);
  readonly invalidateClarification = vi.fn(async () => true);
  readonly approveActionProposal = vi.fn(async () => true);
  readonly rejectActionProposal = vi.fn(async () => true);
  readonly invalidateApproval = vi.fn(async () => true);
  readonly notifyDocumentRevisionChanged = vi.fn(async () => true);
  readonly resumeInterruptedTurn = vi.fn(async () => true);
  readonly acquireWriteLease = vi.fn(async () => true);
  readonly renewWriteLease = vi.fn(async () => true);
  readonly releaseWriteLease = vi.fn(async () => true);
  readonly takeoverWriteLease = vi.fn(async () => true);
  readonly clearHighlights = vi.fn();
  readonly stopAndStartNewTurn = vi.fn(async () => true);
  readonly stopAndSelectConversation = vi.fn(async () => true);
  readonly stopAndCreateConversation = vi.fn(
    async (): Promise<string | undefined> => "conversation-new",
  );
  readonly stopAndArchiveConversation = vi.fn(async () => true);
  readonly dispose = vi.fn();

  getSnapshot(): Readonly<AgentClientSnapshot> {
    return this.snapshot;
  }

  settingsCapability?: AgentConversationSettingsCommandCapability;

  getConversationSettingsCommandCapability() {
    return this.settingsCapability;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  updateSnapshot(snapshot: AgentClientSnapshot): void {
    this.snapshot = snapshot;
    for (const listener of this.listeners) listener();
  }
}

function createAgentConfig(documentRef = "document-1") {
  return {
    documentRef,
    transport: {
      negotiateCapabilities: vi.fn(async () => capabilities),
      sendCommand: vi.fn(async () => ({ status: "accepted" as const })),
      subscribe: vi.fn(() => ({ unsubscribe: vi.fn() })),
    },
    serverCapabilities: capabilities,
    documentCommitAdapter: {
      commitAgentDocument: vi.fn(async () => ({ commitId: "commit-1", revision: 1 })),
    },
    onDiagnostic: vi.fn(),
  };
}

async function renderShell(props: React.ComponentProps<typeof ReactEditorShell> = {}): Promise<{
  container: HTMLDivElement;
  root: Root;
  render: (nextProps: React.ComponentProps<typeof ReactEditorShell>) => Promise<void>;
}> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const render = async (nextProps: React.ComponentProps<typeof ReactEditorShell>) => {
    await act(async () => {
      root.render(<ReactEditorShell {...nextProps} />);
    });
  };
  await render(props);
  return { container, root, render };
}

function queryButton(container: HTMLElement, testId: string): HTMLButtonElement {
  const button = container.querySelector(`[data-testid="${testId}"]`);
  if (!(button instanceof HTMLButtonElement)) throw new Error(`Missing button ${testId}`);
  return button;
}

async function click(container: HTMLElement, testId: string): Promise<void> {
  await act(async () => queryButton(container, testId).click());
}

async function setInput(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(element.constructor.prototype, "value");
  await act(async () => {
    descriptor?.set?.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

beforeEach(() => {
  agentMocks.clients.length = 0;
  agentMocks.createOptions.length = 0;
  agentMocks.stageHandle = {
    setConnectionPortEditTarget: vi.fn(),
    setAgentHighlights: vi.fn(),
    clearAgentHighlights: vi.fn(),
    setConnectionPortClarification: vi.fn(),
  } as unknown as StageHandle;
});

afterEach(() => {
  document.body.innerHTML = "";
});

describe("ReactEditorShell Agent workspace", () => {
  it("未配置或配置不完整时隐藏入口并上报诊断", async () => {
    const diagnostics: string[] = [];
    const mounted = await renderShell();

    expect(mounted.container.querySelector('[data-testid="agent-tab"]')).toBeNull();
    expect(mounted.container.querySelector('[data-testid="properties-panel"]')).not.toBeNull();
    expect(agentMocks.clients).toHaveLength(0);

    await mounted.render({
      agent: { documentRef: "document-1" },
      onAgentDiagnostic: (diagnostic) => diagnostics.push(diagnostic.code),
    });

    expect(mounted.container.querySelector('[data-testid="agent-tab"]')).toBeNull();
    expect(diagnostics).toEqual(
      expect.arrayContaining([
        "missing_transport",
        "missing_server_capabilities",
        "missing_document_commit_adapter",
      ]),
    );
    expect(agentMocks.clients).toHaveLength(0);

    await act(async () => mounted.root.unmount());
  });

  it("渲染用户消息、原始 reasoning、计划、工具过程和格式化回复，并支持发送和停止", async () => {
    const mounted = await renderShell({ agent: createAgentConfig() });
    const client = agentMocks.clients[0];
    if (!client) throw new Error("Agent client was not created");

    client.updateSnapshot({
      status: "ready",
      activeConversationId: "conversation-1",
      conversations: [
        {
          id: "conversation-1",
          title: "设备布局",
          status: "active",
          updatedAt: "2026-08-10T00:00:00.000Z",
          lastUsedAt: "2026-08-10T00:00:00.000Z",
        },
      ],
      activeTurn: { id: "turn-1", conversationId: "conversation-1", status: "running" },
      writeLease: { status: "none" },
      timeline: [
        { id: "user-1", turnId: "turn-1", kind: "user", content: "创建两台水泵" },
        { id: "reasoning-1", turnId: "turn-1", kind: "reasoning", content: "先检查物料。" },
        {
          id: "plan-1",
          turnId: "turn-1",
          kind: "plan",
          currentVersion: 1,
          versions: [
            {
              version: 1,
              change: "created",
              steps: [
                { stepId: "step-1", title: "查找水泵物料", status: "completed" },
                { stepId: "step-2", title: "放置水泵", status: "in_progress" },
              ],
            },
          ],
        },
        {
          id: "tool-1",
          turnId: "turn-1",
          kind: "execution",
          name: "nodes.create",
          summary: "创建水泵",
          status: "running",
          arguments: { materialType: "pump" },
        },
        {
          id: "assistant-1",
          turnId: "turn-1",
          kind: "assistant",
          content: "## 已完成\n\n创建了 **两台水泵**。",
        },
      ],
    });

    await click(mounted.container, "agent-tab");
    expect(mounted.container.textContent).toContain("创建两台水泵");
    expect(mounted.container.textContent).toContain("先检查物料。");
    expect(mounted.container.textContent).toContain("查找水泵物料");
    expect(mounted.container.textContent).toContain("nodes.create");
    expect(
      mounted.container.querySelectorAll('[data-testid="agent-execution-trace"]'),
    ).toHaveLength(1);
    expect(mounted.container.querySelector(".ek-editor-react__agent-reply h2")?.textContent).toBe(
      "已完成",
    );
    expect(
      mounted.container.querySelector(".ek-editor-react__agent-reply strong")?.textContent,
    ).toBe("两台水泵");

    const input = mounted.container.querySelector('[data-testid="agent-message-input"]');
    if (!(input instanceof HTMLTextAreaElement)) throw new Error("Missing Agent message input");
    await setInput(input, "调整间距");
    await act(async () => {
      mounted.container
        .querySelector<HTMLFormElement>('[data-testid="agent-message-form"]')
        ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(client.sendMessage).toHaveBeenCalledWith("调整间距");

    await click(mounted.container, "agent-stop-turn");
    expect(client.stopTurn).toHaveBeenCalledOnce();

    await act(async () => mounted.root.unmount());
  });

  it("在写工具等待时可以取得、释放和接管写权限", async () => {
    const mounted = await renderShell({ agent: createAgentConfig() });
    const client = agentMocks.clients[0];
    if (!client) throw new Error("Agent client was not created");
    const conversation = {
      id: "conversation-1",
      title: "设备布局",
      status: "active" as const,
      updatedAt: "2026-08-10T00:00:00.000Z",
      lastUsedAt: "2026-08-10T00:00:00.000Z",
    };

    client.updateSnapshot({
      status: "ready",
      activeConversationId: conversation.id,
      activeTurn: {
        id: "turn-1",
        conversationId: conversation.id,
        status: "awaiting_write_lease",
      },
      conversations: [conversation],
      writeLease: { status: "none" },
      timeline: [],
    });

    await click(mounted.container, "agent-tab");
    expect(
      mounted.container.querySelector('[data-testid="agent-write-lease"]')?.textContent,
    ).toContain("写权限可取得");
    expect(
      mounted.container.querySelector('[data-testid="agent-write-lease-waiting"]')?.textContent,
    ).toContain("Agent 将在当前会话获得写入权限后自动继续。");
    expect(queryButton(mounted.container, "agent-write-lease-action").textContent).toBe(
      "取得写权限",
    );
    await click(mounted.container, "agent-write-lease-action");
    expect(client.acquireWriteLease).toHaveBeenCalledOnce();

    await act(async () => {
      client.updateSnapshot({
        status: "ready",
        activeConversationId: conversation.id,
        activeTurn: { id: "turn-1", conversationId: conversation.id, status: "running" },
        conversations: [conversation],
        writeLease: {
          status: "owned",
          ownerId: "editor-1",
          fencingToken: 1,
          renewedAt: "2026-08-10T00:00:00.000Z",
          expiresAt: "2099-08-10T00:01:00.000Z",
        },
        timeline: [],
      });
    });
    expect(
      mounted.container.querySelector('[data-testid="agent-write-lease"]')?.textContent,
    ).toContain("本编辑器持有写权限");
    expect(queryButton(mounted.container, "agent-write-lease-action").textContent).toBe(
      "释放写权限",
    );
    await click(mounted.container, "agent-write-lease-action");
    expect(client.releaseWriteLease).toHaveBeenCalledOnce();

    await act(async () => {
      client.updateSnapshot({
        status: "ready",
        activeConversationId: conversation.id,
        activeTurn: { id: "turn-1", conversationId: conversation.id, status: "running" },
        conversations: [conversation],
        writeLease: {
          status: "other",
          ownerId: "editor-2",
          fencingToken: 2,
          renewedAt: "2026-08-10T00:00:00.000Z",
          expiresAt: "2099-08-10T00:01:00.000Z",
        },
        timeline: [],
      });
    });
    expect(
      mounted.container.querySelector('[data-testid="agent-write-lease"]')?.textContent,
    ).toContain("其他编辑器持有写权限");
    expect(queryButton(mounted.container, "agent-write-lease-action").textContent).toBe(
      "接管写权限",
    );
    await click(mounted.container, "agent-write-lease-action");
    expect(client.takeoverWriteLease).toHaveBeenCalledOnce();

    await act(async () => mounted.root.unmount());
  });

  it("显示编号高亮候选并等待用户显式澄清目标", async () => {
    const mounted = await renderShell({ agent: createAgentConfig() });
    const client = agentMocks.clients[0];
    if (!client) throw new Error("Agent client was not created");
    client.updateSnapshot({
      status: "ready",
      activeConversationId: "conversation-1",
      activeTurn: {
        id: "turn-1",
        conversationId: "conversation-1",
        status: "awaiting_clarification",
      },
      conversations: [],
      pendingClarification: {
        turnId: "turn-1",
        toolCallId: "find-pump",
        candidates: [
          { candidateId: "candidate-1", targetId: "pump-1", label: "1. 一次泵" },
          { candidateId: "candidate-2", targetId: "pump-2", label: "2. 二次泵" },
        ],
      },
      writeLease: { status: "none" },
      timeline: [],
    });

    await click(mounted.container, "agent-tab");

    const clarification = mounted.container.querySelector('[data-testid="agent-clarification"]');
    expect(clarification?.textContent).toContain("1. 一次泵");
    expect(clarification?.textContent).toContain("2. 二次泵");
    expect(client.resolveClarification).not.toHaveBeenCalled();

    const candidates = mounted.container.querySelectorAll<HTMLButtonElement>(
      '[data-testid="agent-clarification-candidate"]',
    );
    await act(async () => candidates[1]?.click());
    expect(client.resolveClarification).toHaveBeenCalledWith("candidate-2");

    await act(async () => mounted.root.unmount());
  });

  it("把拓扑澄清候选映射为编号端口覆盖层并在清理时移除", async () => {
    const controller = createEditorController({ initialDocument: topologyClarificationDocument() });
    const mounted = await renderShell({ controller, agent: createAgentConfig() });
    const options = agentMocks.createOptions[0];
    const stage = agentMocks.stageHandle;
    if (!options?.toolPort || !stage) throw new Error("Missing Agent tool port or stage handle");
    const executor = options.toolPort as EditorToolExecutorPort<EditorDocument>;

    expect(
      executor.execute({
        toolCallId: "clarify-ports",
        name: "connections.find",
        arguments: {
          query: { endpointNodeIds: ["pump-a", "pump-b", "tank-a"] },
          resolveTarget: true,
        },
      }),
    ).toMatchObject({ status: "needs_clarification" });
    expect(stage.setAgentHighlights).toHaveBeenLastCalledWith([]);
    expect(stage.setConnectionPortClarification).toHaveBeenLastCalledWith([
      { nodeId: "pump-a", portId: "outlet", label: "1" },
      { nodeId: "pump-b", portId: "outlet", label: "2" },
    ]);

    executor.clearHighlights();
    expect(stage.clearAgentHighlights).toHaveBeenCalled();
    expect(stage.setConnectionPortClarification).toHaveBeenLastCalledWith(null);
    await act(async () => mounted.root.unmount());
  });

  it("显示绑定精确提案与 revision 的确认门并支持批准或拒绝", async () => {
    const mounted = await renderShell({ agent: createAgentConfig() });
    const client = agentMocks.clients[0];
    if (!client) throw new Error("Agent client was not created");
    const proposal = {
      proposalId: "proposal-delete-1",
      toolCallId: "delete-1",
      toolName: "nodes.delete",
      arguments: {
        targetIds: ["pump-1", "pump-2"],
        expectedRevision: 7,
        fencingToken: 11,
      },
      targetIds: ["pump-1", "pump-2"],
      impact: {
        affectedObjectCount: 2,
        documentObjectCount: 8,
        documentFraction: 0.25,
        summary: "将删除 2 个对象。",
      },
      documentRevision: 7,
    } satisfies NonNullable<AgentClientSnapshot["pendingApproval"]>["proposal"];
    client.updateSnapshot({
      status: "ready",
      activeConversationId: "conversation-1",
      activeTurn: {
        id: "turn-1",
        conversationId: "conversation-1",
        status: "awaiting_approval",
      },
      conversations: [],
      pendingApproval: { turnId: "turn-1", proposal },
      writeLease: { status: "none" },
      timeline: [
        {
          id: "delete-1",
          turnId: "turn-1",
          kind: "execution",
          name: "nodes.delete",
          summary: proposal.impact.summary,
          status: "awaiting_approval",
          arguments: proposal.arguments,
          proposal,
        },
      ],
    });

    await click(mounted.container, "agent-tab");

    const gate = mounted.container.querySelector('[data-testid="agent-approval-gate"]');
    expect(gate?.textContent).toContain("nodes.delete");
    expect(gate?.textContent).toContain("将删除 2 个对象。");
    expect(gate?.textContent).toContain("pump-1");
    expect(gate?.textContent).toContain("pump-2");
    expect(gate?.textContent).toContain("revision 7");
    expect(gate?.textContent).toContain("expectedRevision");

    await click(mounted.container, "agent-approve-action");
    expect(client.approveActionProposal).toHaveBeenCalledOnce();

    await click(mounted.container, "agent-reject-action");
    expect(client.rejectActionProposal).toHaveBeenCalledOnce();

    await act(async () => mounted.root.unmount());
  });

  it("保留外部 revision 前的已提交效果并要求显式恢复中断回合", async () => {
    const mounted = await renderShell({ agent: createAgentConfig() });
    const client = agentMocks.clients[0];
    if (!client) throw new Error("Agent client was not created");
    client.updateSnapshot({
      status: "ready",
      activeConversationId: "conversation-1",
      activeTurn: {
        id: "turn-1",
        conversationId: "conversation-1",
        status: "interrupted",
        batchId: "batch-1",
      },
      conversations: [],
      writeLease: { status: "none" },
      timeline: [
        {
          id: "batch-1",
          turnId: "turn-1",
          batchId: "batch-1",
          kind: "batch",
          status: "in_progress",
          effects: [{ toolCallId: "move-title", name: "nodes.move", summary: "已移动标题。" }],
          committedEffectCount: 1,
        },
        {
          id: "interruption-1",
          turnId: "turn-1",
          batchId: "batch-1",
          kind: "interruption",
          reason: "document_revision_changed",
          previousDocumentRevision: 7,
          documentRevision: 8,
        },
      ],
    });

    await click(mounted.container, "agent-tab");

    expect(mounted.container.textContent).toContain("已移动标题。");
    const interruption = mounted.container.querySelector('[data-testid="agent-turn-interrupted"]');
    expect(interruption?.textContent).toContain("revision 8");
    expect(client.resumeInterruptedTurn).not.toHaveBeenCalled();

    await click(mounted.container, "agent-resume-interrupted-turn");
    expect(client.resumeInterruptedTurn).toHaveBeenCalledOnce();

    await act(async () => mounted.root.unmount());
  });

  it("区分部分完成与完全失败并允许保留或撤销已提交效果", async () => {
    const mounted = await renderShell({ agent: createAgentConfig() });
    const client = agentMocks.clients[0];
    if (!client) throw new Error("Agent client was not created");
    const completed = [
      { toolCallId: "move-1", name: "nodes.move" as const, summary: "已移动一次泵。" },
    ];
    const incomplete = [
      { toolCallId: "move-2", name: "nodes.move" as const, summary: "移动二次泵。" },
    ];
    client.updateSnapshot({
      status: "ready",
      activeConversationId: "conversation-1",
      conversations: [],
      partialTurn: {
        id: "turn-1",
        conversationId: "conversation-1",
        batchId: "batch-1",
        completed,
        incomplete,
        error: { code: "document_commit_failed", message: "宿主文档提交失败。" },
      },
      writeLease: { status: "none" },
      timeline: [
        {
          id: "batch-1",
          turnId: "turn-1",
          batchId: "batch-1",
          kind: "batch",
          status: "partially_completed",
          effects: completed,
          committedEffectCount: 1,
          incomplete,
          error: { code: "document_commit_failed", message: "宿主文档提交失败。" },
        },
      ],
    });

    await click(mounted.container, "agent-tab");

    const partial = mounted.container.querySelector('[data-testid="agent-partial-batch"]');
    expect(partial?.textContent).toContain("部分完成");
    expect(partial?.textContent).toContain("已移动一次泵。");
    expect(partial?.textContent).toContain("移动二次泵。");
    expect(partial?.textContent).toContain("document_commit_failed");
    expect(partial?.textContent).toContain("宿主文档提交失败。");

    await click(mounted.container, "agent-keep-partial");
    expect(client.keepPartialResults).toHaveBeenCalledOnce();
    await click(mounted.container, "agent-undo-partial");
    expect(client.undoPartialResults).toHaveBeenCalledOnce();

    await act(async () => mounted.root.unmount());
  });

  it("按失败分类显示说明，并将不确定提交结果隔离为人工核对状态", async () => {
    const mounted = await renderShell({ agent: createAgentConfig() });
    const client = agentMocks.clients[0];
    if (!client) throw new Error("Agent client was not created");
    await click(mounted.container, "agent-tab");

    for (const failure of [
      { code: "transport_error", message: "网络连接中断。", action: "重新连接" },
      { code: "model_rate_limited", message: "模型暂时限流。", action: "重新发送意图" },
      { code: "invalid_stream_item", message: "收到无效协议事件。", action: "协议兼容性" },
      {
        code: "editor_tool_execution_failed",
        message: "画布工具执行失败。",
        action: "调整意图",
      },
    ]) {
      await act(async () =>
        client.updateSnapshot({
          status: "ready",
          activeConversationId: "conversation-1",
          conversations: [],
          writeLease: { status: "none" },
          timeline: [
            {
              id: failure.code,
              turnId: "turn-1",
              kind: "error",
              code: failure.code,
              message: failure.message,
            },
          ],
        }),
      );
      const entry = mounted.container.querySelector('[data-testid="agent-turn-error"]');
      expect(entry?.textContent).toContain(failure.code);
      expect(entry?.textContent).toContain(failure.action);
      expect(mounted.container.querySelector('[data-testid="agent-reconnect"]')).toBeNull();
    }

    await act(async () =>
      client.updateSnapshot({
        status: "ready",
        activeConversationId: "conversation-1",
        conversations: [],
        writeLease: { status: "none" },
        timeline: [
          {
            id: "uncertain-write",
            turnId: "turn-1",
            kind: "execution",
            name: "nodes.move",
            summary: "无法证明恢复前的画布写入是否已经提交。",
            status: "reconciliation_required",
            result: {
              toolCallId: "uncertain-write",
              name: "nodes.move",
              status: "reconciliation_required",
              summary: "无法证明恢复前的画布写入是否已经提交。",
              data: {
                documentRevision: 7,
                error: {
                  code: "execution_receipt_unknown",
                  message: "The host commit outcome is unknown.",
                },
              },
            },
          },
        ],
      }),
    );
    const reconciliation = mounted.container.querySelector(
      '[data-testid="agent-reconciliation-entry"]',
    );
    expect(reconciliation?.textContent).toContain("需要人工核对");
    expect(reconciliation?.textContent).toContain("对照当前画布确认该操作是否已生效");
    expect(reconciliation?.querySelector("button")).toBeNull();

    await act(async () => mounted.root.unmount());
  });

  it("仅在 Agent 客户端连接错误时提供从最后游标重新连接", async () => {
    const mounted = await renderShell({ agent: createAgentConfig() });
    const client = agentMocks.clients[0];
    if (!client) throw new Error("Agent client was not created");
    client.updateSnapshot({
      status: "error",
      cursor: "3",
      conversations: [],
      writeLease: { status: "none" },
      timeline: [],
    });
    client.start.mockClear();

    await click(mounted.container, "agent-tab");

    const recovery = mounted.container.querySelector('[data-testid="agent-connection-recovery"]');
    expect(recovery?.textContent).toContain("最后确认的事件游标");
    await click(mounted.container, "agent-reconnect");
    expect(client.start).toHaveBeenCalledOnce();

    await act(async () => mounted.root.unmount());
  });

  it("在自主预算耗尽后保留当前结果并显式继续原回合", async () => {
    const mounted = await renderShell({ agent: createAgentConfig() });
    const client = agentMocks.clients[0];
    if (!client) throw new Error("Agent client was not created");
    client.updateSnapshot({
      status: "ready",
      activeConversationId: "conversation-1",
      activeTurn: {
        id: "turn-1",
        conversationId: "conversation-1",
        status: "awaiting_continue",
        batchId: "batch-1",
      },
      conversations: [],
      writeLease: { status: "none" },
      timeline: [
        {
          id: "budget-1",
          turnId: "turn-1",
          batchId: "batch-1",
          kind: "budget",
          exhausted: "model_continuations",
          used: 12,
          limit: 12,
          summary: "已保留当前计划和画布结果。",
        },
      ],
    });

    await click(mounted.container, "agent-tab");

    const budget = mounted.container.querySelector('[data-testid="agent-budget-waiting"]');
    expect(budget?.textContent).toContain("已保留当前计划和画布结果。");
    await click(mounted.container, "agent-continue-turn");
    expect(client.continueTurn).toHaveBeenCalledOnce();

    await act(async () => mounted.root.unmount());
  });

  it("支持会话创建、选择、重命名、归档、恢复和删除，并在活动回合前先停止", async () => {
    const mounted = await renderShell({ agent: createAgentConfig() });
    const client = agentMocks.clients[0];
    if (!client) throw new Error("Agent client was not created");
    client.updateSnapshot({
      status: "ready",
      activeConversationId: "conversation-1",
      activeTurn: { id: "turn-1", conversationId: "conversation-1", status: "running" },
      conversations: [
        {
          id: "conversation-1",
          title: "当前会话",
          status: "active",
          updatedAt: "2026-08-10T00:00:00.000Z",
          lastUsedAt: "2026-08-10T00:00:00.000Z",
        },
        {
          id: "conversation-2",
          title: "另一个会话",
          status: "active",
          updatedAt: "2026-08-09T00:00:00.000Z",
          lastUsedAt: "2026-08-09T00:00:00.000Z",
        },
        {
          id: "conversation-3",
          title: "已归档会话",
          status: "archived",
          updatedAt: "2026-08-08T00:00:00.000Z",
          lastUsedAt: "2026-08-08T00:00:00.000Z",
        },
      ],
      writeLease: { status: "none" },
      timeline: [],
    });
    await click(mounted.container, "agent-tab");
    await click(mounted.container, "agent-conversation-menu");

    await click(mounted.container, "agent-new-conversation");
    expect(client.stopAndCreateConversation).not.toHaveBeenCalled();
    await click(mounted.container, "agent-stay-current");
    await click(mounted.container, "agent-new-conversation");
    await click(mounted.container, "agent-stop-and-switch");
    expect(client.stopAndCreateConversation).toHaveBeenCalledOnce();

    const second = mounted.container.querySelector<HTMLElement>(
      '[data-testid="agent-conversation-item"][data-conversation-id="conversation-2"]',
    );
    await act(async () =>
      second
        ?.querySelector<HTMLButtonElement>('[data-testid="agent-conversation-select"]')
        ?.click(),
    );
    expect(client.stopAndSelectConversation).not.toHaveBeenCalled();
    await click(mounted.container, "agent-stop-and-switch");
    expect(client.stopAndSelectConversation).toHaveBeenCalledWith("conversation-2");

    const current = mounted.container.querySelector<HTMLElement>(
      '[data-testid="agent-conversation-item"][data-conversation-id="conversation-1"]',
    );
    await act(async () =>
      current
        ?.querySelector<HTMLButtonElement>('[data-testid="agent-rename-conversation"]')
        ?.click(),
    );
    const titleInput = current?.querySelector('[data-testid="agent-conversation-title-input"]');
    if (!(titleInput instanceof HTMLInputElement)) throw new Error("Missing title input");
    await setInput(titleInput, "新名称");
    await act(async () =>
      current
        ?.querySelector<HTMLFormElement>('[data-testid="agent-conversation-title-form"]')
        ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
    );
    expect(client.renameConversation).toHaveBeenCalledWith("conversation-1", "新名称");

    await act(async () =>
      current
        ?.querySelector<HTMLButtonElement>('[data-testid="agent-archive-conversation"]')
        ?.click(),
    );
    await click(mounted.container, "agent-stop-and-switch");
    expect(client.stopAndArchiveConversation).toHaveBeenCalledWith("conversation-1");

    await click(mounted.container, "agent-show-archived");
    const archived = mounted.container.querySelector<HTMLElement>(
      '[data-testid="agent-conversation-item"][data-conversation-id="conversation-3"]',
    );
    await act(async () =>
      archived
        ?.querySelector<HTMLButtonElement>('[data-testid="agent-restore-conversation"]')
        ?.click(),
    );
    expect(client.restoreConversation).toHaveBeenCalledWith("conversation-3");
    await act(async () =>
      archived
        ?.querySelector<HTMLButtonElement>('[data-testid="agent-delete-conversation"]')
        ?.click(),
    );
    expect(client.deleteConversation).not.toHaveBeenCalled();
    await click(mounted.container, "agent-confirm-delete");
    expect(client.deleteConversation).toHaveBeenCalledWith("conversation-3");

    await act(async () => mounted.root.unmount());
  });

  it("停止并切换被拒绝时保留确认入口，允许用户重试或留下", async () => {
    const mounted = await renderShell({ agent: createAgentConfig() });
    const client = agentMocks.clients[0]!;
    client.stopAndCreateConversation.mockResolvedValueOnce(undefined);
    await act(async () =>
      client.updateSnapshot({
        ...emptySnapshot,
        activeTurn: { id: "turn-1", conversationId: "conversation-1", status: "running" },
      }),
    );
    await click(mounted.container, "agent-tab");
    await click(mounted.container, "agent-conversation-menu");
    await click(mounted.container, "agent-new-conversation");
    await click(mounted.container, "agent-stop-and-switch");
    expect(mounted.container.querySelector('[role="alertdialog"]')).not.toBeNull();
    await click(mounted.container, "agent-stay-current");
    await act(async () => mounted.root.unmount());
  });

  it("思考设置按会话能力更新，保存失败恢复确认值，活动回合禁用设置", async () => {
    const mounted = await renderShell({ agent: createAgentConfig() });
    const client = agentMocks.clients[0]!;
    const update = vi.fn(async () => false);
    client.settingsCapability = {
      supportedModes: ["enabled", "disabled"],
      supportedEfforts: ["low", "high", "max"],
      defaultSettings: { thinkingMode: "enabled", reasoningEffort: "high" },
      update,
    };
    const conversation = {
      id: "conversation-1",
      title: "当前会话",
      status: "active" as const,
      updatedAt: "2026-10-05T00:00:00Z",
      lastUsedAt: "2026-10-05T00:00:00Z",
      settings: { thinkingMode: "enabled" as const, reasoningEffort: "high" as const },
    };
    await act(async () =>
      client.updateSnapshot({
        ...emptySnapshot,
        activeConversationId: conversation.id,
        conversations: [conversation],
      }),
    );
    await click(mounted.container, "agent-tab");
    await click(mounted.container, "agent-thinking-settings-button");
    await click(mounted.container, "agent-thinking-mode-toggle");
    expect(update).toHaveBeenCalledWith(conversation.id, {
      thinkingMode: "disabled",
      reasoningEffort: "high",
    });
    expect(
      queryButton(mounted.container, "agent-thinking-mode-toggle").getAttribute("aria-checked"),
    ).toBe("true");
    expect(mounted.container.querySelector('[role="alert"]')?.textContent).toContain(
      "思考设置保存失败",
    );
    await act(async () =>
      client.updateSnapshot({
        ...emptySnapshot,
        activeConversationId: conversation.id,
        conversations: [conversation],
        activeTurn: { id: "turn-1", conversationId: conversation.id, status: "running" },
      }),
    );
    expect(queryButton(mounted.container, "agent-thinking-mode-toggle").disabled).toBe(true);
    await act(async () => mounted.root.unmount());
  });

  it("窄屏 Agent 抽屉关闭后回焦，不停止或重建活动回合", async () => {
    const mounted = await renderShell({ agent: createAgentConfig() });
    const client = agentMocks.clients[0]!;
    await act(async () =>
      client.updateSnapshot({
        ...emptySnapshot,
        activeTurn: { id: "turn-1", conversationId: "conversation-1", status: "running" },
      }),
    );
    await click(mounted.container, "agent-mobile-trigger");
    const dialog = document.querySelector('[role="dialog"][aria-label="Agent"]');
    expect(dialog).not.toBeNull();
    await click(dialog as HTMLElement, "agent-workspace-close");
    // Radix dispatches close autofocus asynchronously after the sheet unmounts.
    const trigger = queryButton(mounted.container, "agent-mobile-trigger");
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
    expect(client.stopTurn).not.toHaveBeenCalled();
    expect(client.dispose).not.toHaveBeenCalled();
    expect(agentMocks.clients).toHaveLength(1);
    await act(async () => mounted.root.unmount());
  });

  it("把真实 Controller 工具端口交给客户端，并在配置切换和卸载时释放旧客户端", async () => {
    const material: MaterialItem = {
      type: "agent-pump",
      name: "Agent Pump",
      category: "basic_shape",
      thumbnail: "",
      defaultVisual: { renderType: "rect", width: 80, height: 40 },
    };
    const controller = createEditorController({ initialSession: { materials: [material] } });
    const firstConfig = createAgentConfig("document-first");
    const mounted = await renderShell({ controller, agent: firstConfig, materials: [material] });
    const firstClient = agentMocks.clients[0];
    const firstOptions = agentMocks.createOptions[0];
    if (!firstClient || !firstOptions?.toolPort) throw new Error("Missing first Agent runtime");

    expect(
      firstOptions.toolPort.execute(
        {
          toolCallId: "tool-create",
          name: "nodes.create",
          arguments: {
            materialType: "agent-pump",
            worldPosition: { x: 40, y: 50 },
            expectedRevision: 0,
            fencingToken: 1,
          },
        },
        { batchId: "batch-1" },
      ),
    ).toMatchObject({ status: "changed" });
    expect(controller.exportDocument().nodes).toHaveLength(1);
    expect(firstClient.notifyDocumentRevisionChanged).toHaveBeenCalled();

    await mounted.render({
      controller,
      agent: createAgentConfig("document-second"),
      materials: [material],
    });
    expect(firstClient.dispose).toHaveBeenCalledOnce();
    expect(agentMocks.clients).toHaveLength(2);

    const secondClient = agentMocks.clients[1];
    await act(async () => mounted.root.unmount());
    expect(secondClient?.dispose).toHaveBeenCalledOnce();
  });
});

function topologyClarificationDocument(): EditorDocument {
  const device = (
    id: string,
    name: string,
    x: number,
    y: number,
    role: "inlet" | "outlet",
  ): NodeInstance => ({
    id,
    type: "device",
    name,
    visual: {
      x,
      y,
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
    connectionPorts: [
      {
        id: role === "outlet" ? "outlet" : "inlet",
        name: role === "outlet" ? "Outlet" : "Inlet",
        role,
        category: "process-piping",
        medium: "water",
        position: { x: role === "outlet" ? 1 : 0, y: 0.5 },
        outward: { x: role === "outlet" ? 1 : -1, y: 0 },
      },
    ],
    businessData: { dataBindings: [] },
  });
  return {
    schemaVersion: EditorSchemaVersion,
    canvas: createDefaultCanvasConfig(),
    nodes: [
      device("pump-a", "Pump A", 0, 0, "outlet"),
      device("pump-b", "Pump B", 0, 80, "outlet"),
      device("tank-a", "Tank A", 220, 0, "inlet"),
      device("tank-b", "Tank B", 220, 80, "inlet"),
    ],
    topologicalConnections: [],
    dataSources: createEmptyDataSources(),
  };
}
