import type {
  AgentClient,
  AgentClientSnapshot,
  CreateAgentClientOptions,
} from "@ek-aiot/2d-editor-agent";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { EditorDocument, MaterialItem } from "@ek-aiot/2d-editor-core";

const agentMocks = vi.hoisted(() => ({
  clients: [] as ControlledAgentClient[],
  createOptions: [] as CreateAgentClientOptions<EditorDocument>[],
}));

vi.mock("../CanvasHost", () => ({
  CanvasHost: () => <main data-testid="canvas-host" />,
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
vi.mock("../components/datasets/DataSourcesDrawer", () => ({
  DataSourcesDrawer: () => <div data-testid="data-sources-drawer" />,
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
  toolCatalogVersion: 3,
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
  readonly stopAndCreateConversation = vi.fn(async () => "conversation-new");
  readonly stopAndArchiveConversation = vi.fn(async () => true);
  readonly dispose = vi.fn();

  getSnapshot(): Readonly<AgentClientSnapshot> {
    return this.snapshot;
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
    expect(client.stopAndCreateConversation).toHaveBeenCalledOnce();

    const second = mounted.container.querySelector<HTMLElement>(
      '[data-testid="agent-conversation-item"][data-conversation-id="conversation-2"]',
    );
    await act(async () =>
      second
        ?.querySelector<HTMLButtonElement>('[data-testid="agent-conversation-select"]')
        ?.click(),
    );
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
    expect(client.deleteConversation).toHaveBeenCalledWith("conversation-3");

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
