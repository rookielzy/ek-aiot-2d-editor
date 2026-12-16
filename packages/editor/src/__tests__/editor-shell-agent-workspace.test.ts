import type { EditorDocument } from "../types/schema";
import { createAgentWorkspaceFixture } from "../../../../test-support/agentWorkspaceFixture";
import { createPinia } from "pinia";
import { createApp, h, nextTick, ref } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  AGENT_TOOL_CATALOG_VERSION,
  type AgentCapabilities,
  type AgentCommand,
  type AgentCommandAcceptance,
  type AgentEventSubscriber,
  type AgentEventSubscriptionRequest,
  type AgentTransport,
} from "@ek-aiot/agent-protocol";

import EditorShell from "../app/EditorShell.vue";
import type { AgentDiagnostic, EditorAgentConfigInput } from "../app/agent";
import { createEditorStore } from "../stores/editor.store";
import { EditorLayout, EditorMode } from "../types/interaction";

vi.mock("../canvas/CanvasHost.vue", () => ({
  default: { template: '<main data-testid="canvas-host" />' },
}));
vi.mock("../app/components/EditorToolbar.vue", () => ({
  default: { template: '<header data-testid="editor-toolbar" />' },
}));
vi.mock("../app/components/MaterialPanel.vue", () => ({
  default: { template: '<aside data-testid="material-panel" />' },
}));
vi.mock("../app/components/RightSidebar.vue", () => ({
  default: { template: '<aside data-testid="properties-panel" />' },
}));
vi.mock("../app/components/dataSources/DataSourcesPanel.vue", () => ({
  default: { template: '<div data-testid="data-sources-panel" />' },
}));

const capabilities: AgentCapabilities = {
  protocolVersion: 1,
  toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
  capabilities: { rawReasoning: true },
};

const thinkingCapabilities: AgentCapabilities = {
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
  settingsError?: Error;
  settingsBarrier?: Promise<void>;
  subscriber?: AgentEventSubscriber;
  subscriptionRequest?: AgentEventSubscriptionRequest;
  readonly unsubscribe = vi.fn();
  private eventSequence = 0;
  readonly capabilities: AgentCapabilities;

  constructor(serverCapabilities: AgentCapabilities = capabilities) {
    this.capabilities = serverCapabilities;
  }

  async negotiateCapabilities(): Promise<AgentCapabilities> {
    return this.capabilities;
  }

  async sendCommand(command: AgentCommand): Promise<AgentCommandAcceptance> {
    this.commands.push(command);
    if (command.commandType === "conversation.settings.update") {
      if (this.settingsError) throw this.settingsError;
      if (this.acceptance.status === "rejected") return this.acceptance;
      await this.settingsBarrier;
      this.emit(
        `management-${++this.eventSequence}`,
        `cursor-${this.eventSequence}`,
        "conversation.settings_updated",
        command.payload,
        undefined,
        command.conversationId,
      );
      return { status: "accepted", conversationId: command.conversationId };
    }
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
          ? {
              title: "新会话",
              ...(this.capabilities.protocolVersion === 2
                ? {
                    settings: {
                      thinkingMode: this.capabilities.capabilities.thinking?.defaultMode,
                      reasoningEffort: this.capabilities.capabilities.thinking?.defaultEffort,
                    },
                  }
                : {}),
            }
          : command.commandType === "conversation.rename"
            ? { title: command.payload.title.trim() }
            : {};
      this.emit(
        `management-${++this.eventSequence}`,
        `cursor-${this.eventSequence}`,
        eventType,
        payload,
        undefined,
        command.conversationId,
      );
      if (command.commandType === "conversation.create") {
        this.emit(
          `management-${++this.eventSequence}`,
          `cursor-${this.eventSequence}`,
          "conversation.selected",
          {},
          undefined,
          command.conversationId,
        );
      }
      return { status: "accepted", conversationId: command.conversationId };
    }
    return this.acceptance;
  }

  subscribe(request: AgentEventSubscriptionRequest, subscriber: AgentEventSubscriber) {
    this.subscriptionRequest = request;
    this.subscriber = subscriber;
    subscriber.onCaughtUp?.();
    return { unsubscribe: this.unsubscribe };
  }

  emit(
    eventId: string,
    cursor: string,
    eventType: string,
    payload: object,
    turnId: string | undefined = "turn-1",
    conversationId = "conversation-default",
    batchId?: string,
  ): void {
    this.subscriber?.onItem({
      streamItemType: "event",
      protocolVersion: this.capabilities.protocolVersion,
      eventId,
      cursor,
      eventType,
      documentRef: "document-1",
      conversationId,
      ...(turnId ? { turnId } : {}),
      ...(batchId ? { batchId } : {}),
      occurredAt: "2026-07-30T08:00:00.000Z",
      causationId: "command-1",
      correlationId: turnId ?? conversationId,
      payload,
    });
  }

  emitContentDelta(offset: number, text: string): void {
    this.subscriber?.onItem({
      streamItemType: "content_delta",
      protocolVersion: 1,
      documentRef: "document-1",
      conversationId: "conversation-default",
      turnId: "turn-streaming",
      blockId: "reply-streaming",
      attemptId: "attempt-streaming",
      kind: "assistant",
      offset,
      text,
    });
  }
}

function createAgentConfig(
  transport: AgentTransport,
  documentRef = "document-1",
  serverCapabilities: AgentCapabilities = capabilities,
): EditorAgentConfigInput {
  return {
    documentRef,
    transport,
    serverCapabilities,
    documentCommitAdapter: {
      commitAgentDocument: vi.fn(async () => ({ commitId: "commit-1", revision: 1 })),
    },
    onDiagnostic: vi.fn(),
  };
}

function mountEditorShell(options?: {
  storeId?: string;
  agent?: EditorAgentConfigInput;
  mode?: EditorMode;
  layout?: EditorLayout;
  onDiagnostic?: (diagnostic: AgentDiagnostic) => void;
}) {
  const host = document.createElement("div");
  document.body.append(host);
  const agent = ref(options?.agent ?? null);
  const app = createApp({
    render: () =>
      h(EditorShell, {
        agent: agent.value,
        storeId: options?.storeId,
        mode: options?.mode,
        layout: options?.layout,
        onAgentDiagnostic: options?.onDiagnostic,
      }),
  });
  const pinia = createPinia();
  app.use(pinia);
  app.mount(host);
  return {
    app,
    host,
    pinia,
    setAgent(nextAgent: EditorAgentConfigInput | null) {
      agent.value = nextAgent;
    },
  };
}

async function flushAgentStart(): Promise<void> {
  await Promise.resolve();
  await nextTick();
}

function installMockAnimationFrame() {
  let nextHandle = 0;
  const callbacks = new Map<number, FrameRequestCallback>();
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    const handle = ++nextHandle;
    callbacks.set(handle, callback);
    return handle;
  });
  vi.stubGlobal("cancelAnimationFrame", (handle: number) => callbacks.delete(handle));
  return {
    flush() {
      const pending = [...callbacks.values()];
      callbacks.clear();
      pending.forEach((callback) => callback(performance.now()));
    },
  };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("EditorShell Agent workspace", () => {
  it("preserves the unconfigured EditorShell workspace", () => {
    const mounted = mountEditorShell();

    expect(mounted.host.querySelector('[data-testid="properties-panel"]')).not.toBeNull();
    expect(mounted.host.querySelector('[data-testid="agent-tab"]')).toBeNull();
    expect(mounted.host.querySelector('[data-testid="agent-mobile-trigger"]')).toBeNull();

    mounted.app.unmount();
  });

  it.each([EditorMode.PREVIEW, EditorMode.DISPLAY])("does not expose Agent in %s mode", (mode) => {
    const mounted = mountEditorShell({
      agent: createAgentConfig(new FakeAgentTransport()),
      mode,
      layout: EditorLayout.FULL,
    });

    expect(mounted.host.querySelector('[data-testid="agent-tab"]')).toBeNull();
    expect(mounted.host.querySelector('[data-testid="agent-mobile-trigger"]')).toBeNull();

    mounted.app.unmount();
  });

  it("emits structured diagnostics and hides an incomplete integration", () => {
    const diagnostics: AgentDiagnostic[] = [];
    const mounted = mountEditorShell({
      agent: { documentRef: "document-1" },
      onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
    });

    expect(mounted.host.querySelector('[data-testid="agent-tab"]')).toBeNull();
    expect(diagnostics.map((diagnostic) => diagnostic.code)).toEqual(
      expect.arrayContaining([
        "missing_transport",
        "missing_server_capabilities",
        "missing_document_commit_adapter",
        "missing_diagnostic_receiver",
      ]),
    );

    mounted.app.unmount();
  });

  it("isolates multiple Agent integrations and cleans up only the unmounted instance", async () => {
    const firstTransport = new FakeAgentTransport();
    const secondTransport = new FakeAgentTransport();
    const first = mountEditorShell({
      agent: createAgentConfig(firstTransport, "document-first"),
    });
    const second = mountEditorShell({
      agent: createAgentConfig(secondTransport, "document-second"),
    });
    await flushAgentStart();

    expect(firstTransport.subscriptionRequest?.documentRef).toBe("document-first");
    expect(secondTransport.subscriptionRequest?.documentRef).toBe("document-second");

    first.app.unmount();
    expect(firstTransport.unsubscribe).toHaveBeenCalledOnce();
    expect(secondTransport.unsubscribe).not.toHaveBeenCalled();

    second.app.unmount();
    expect(secondTransport.unsubscribe).toHaveBeenCalledOnce();
  });

  it("releases the shared client when Agent is disabled and starts a new isolated client", async () => {
    const firstTransport = new FakeAgentTransport();
    const secondTransport = new FakeAgentTransport();
    const mounted = mountEditorShell({
      agent: createAgentConfig(firstTransport, "document-first"),
    });
    await flushAgentStart();

    mounted.setAgent(null);
    await nextTick();

    expect(firstTransport.unsubscribe).toHaveBeenCalledOnce();
    expect(mounted.host.querySelector('[data-testid="agent-tab"]')).toBeNull();

    mounted.setAgent(createAgentConfig(secondTransport, "document-second"));
    await flushAgentStart();

    expect(secondTransport.subscriptionRequest?.documentRef).toBe("document-second");
    expect(firstTransport.unsubscribe).toHaveBeenCalledOnce();
    expect(mounted.host.querySelector('[data-testid="agent-tab"]')).not.toBeNull();

    mounted.app.unmount();
    expect(secondTransport.unsubscribe).toHaveBeenCalledOnce();
  });

  it("renders the Fake Transport timeline and a collapsible execution trace", async () => {
    const transport = new FakeAgentTransport();
    const mounted = mountEditorShell({ agent: createAgentConfig(transport) });
    await flushAgentStart();

    const agentTab = mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-tab"]');
    expect(agentTab).not.toBeNull();
    agentTab?.click();
    await nextTick();

    const input = mounted.host.querySelector<HTMLTextAreaElement>(
      '[data-testid="agent-message-input"]',
    );
    expect(input).not.toBeNull();
    if (input) {
      input.value = "把标题改成设备总览";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    await nextTick();
    mounted.host
      .querySelector<HTMLFormElement>('[data-testid="agent-message-form"]')
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(transport.commands).toHaveLength(2));
    transport.emit("event-1", "cursor-1", "user_message.created", {
      messageId: "message-1",
      content: "把标题改成设备总览",
    });
    transport.emit("event-2", "cursor-2", "content_block.completed", {
      blockId: "reasoning-1",
      attemptId: "attempt-1",
      kind: "reasoning",
      text: "先定位标题节点。",
    });
    transport.emit("event-3", "cursor-3", "tool_call.execution_started", {
      toolCallId: "tool-1",
      name: "nodes.find",
      summary: "查找标题节点",
    });
    transport.emit("event-4", "cursor-4", "content_block.completed", {
      blockId: "reply-1",
      attemptId: "attempt-1",
      kind: "assistant",
      text: "已找到标题节点。",
    });
    transport.emit(
      "event-5",
      "cursor-5",
      "user_message.created",
      {
        messageId: "message-2",
        content: "再检查一次",
      },
      "turn-2",
    );
    transport.emit(
      "event-6",
      "cursor-6",
      "content_block.completed",
      {
        blockId: "reasoning-2",
        attemptId: "attempt-2",
        kind: "reasoning",
        text: "检查修改结果。",
      },
      "turn-2",
    );
    transport.emit(
      "event-7",
      "cursor-7",
      "content_block.completed",
      {
        blockId: "reply-2",
        attemptId: "attempt-2",
        kind: "assistant",
        text: "检查完成。",
      },
      "turn-2",
    );
    transport.emit(
      "event-8",
      "cursor-8",
      "turn.failed",
      {
        status: "failed",
        error: { code: "model_rejected", message: "模型无法处理该请求。" },
      },
      "turn-2",
    );
    await nextTick();

    const workspace = mounted.host.querySelector('[data-testid="agent-workspace"]');
    const userMessage = workspace?.querySelector('[data-testid="agent-user-message"]');
    const assistantMessage = workspace?.querySelector('[data-testid="agent-assistant-message"]');
    expect(userMessage?.textContent).toContain("把标题改成设备总览");
    const trace = mounted.host.querySelector('[data-testid="agent-execution-trace"]');
    expect(trace?.textContent).toContain("模型原始推理");
    expect(trace?.textContent).toContain("先定位标题节点。");
    expect(trace?.textContent).toContain("nodes.find");
    expect(assistantMessage?.textContent).toContain("已找到标题节点。");
    const turnError = workspace?.querySelector('[data-testid="agent-turn-error"]');
    expect(turnError?.textContent).toContain("model_rejected");
    expect(turnError?.textContent).toContain("模型无法处理该请求。");
    expect(userMessage?.compareDocumentPosition(trace as Node)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(trace?.compareDocumentPosition(assistantMessage as Node)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(
      Array.from(
        workspace?.querySelectorAll(
          '[data-testid="agent-user-message"], [data-testid="agent-execution-trace"], [data-testid="agent-assistant-message"]',
        ) ?? [],
      ).map((node) => node.getAttribute("data-testid")),
    ).toEqual([
      "agent-user-message",
      "agent-execution-trace",
      "agent-assistant-message",
      "agent-user-message",
      "agent-execution-trace",
      "agent-assistant-message",
    ]);

    mounted.app.unmount();
    expect(transport.unsubscribe).toHaveBeenCalledOnce();
  });

  it("renders Agent formatted replies as semantic Markdown", async () => {
    const transport = new FakeAgentTransport();
    const mounted = mountEditorShell({ agent: createAgentConfig(transport) });
    await flushAgentStart();
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-tab"]')?.click();
    await nextTick();

    transport.emit("literal-user", "cursor-literal-user", "user_message.created", {
      messageId: "message-literal",
      content: "**用户原文**",
    });
    transport.emit("literal-reasoning", "cursor-literal-reasoning", "content_block.completed", {
      blockId: "reasoning-literal",
      attemptId: "attempt-formatted",
      kind: "reasoning",
      text: "## 原始推理",
    });
    transport.emit("formatted-reply", "cursor-formatted-reply", "content_block.completed", {
      blockId: "reply-formatted",
      attemptId: "attempt-formatted",
      kind: "assistant",
      text: [
        "## 检查结果",
        "",
        "已完成 **安全校验**。",
        "",
        "- 链接",
        "- 代码块",
        "",
        "> 安全引用",
        "",
        "~~旧值~~ 与 `inline`",
        "",
        "| 项目 | 状态 |",
        "| --- | --- |",
        "| 校验 | 通过 |",
        "",
        "```ts",
        "const ready = true;",
        "```",
      ].join("\n"),
    });
    await nextTick();

    const reply = mounted.host.querySelector('[data-testid="agent-assistant-message"]');
    expect(reply?.querySelector("h2")?.textContent).toBe("检查结果");
    expect(reply?.querySelector("strong")?.textContent).toBe("安全校验");
    expect(Array.from(reply?.querySelectorAll("li") ?? [], (item) => item.textContent)).toEqual([
      "链接",
      "代码块",
    ]);
    expect(reply?.querySelector("blockquote")?.textContent).toContain("安全引用");
    expect(reply?.querySelector("s")?.textContent).toBe("旧值");
    expect(reply?.querySelector("p code")?.textContent).toBe("inline");
    expect(reply?.querySelector("p code")?.classList).toContain("[overflow-wrap:anywhere]");
    expect(reply?.querySelector("table")?.textContent).toContain("校验");
    expect(reply?.querySelector("pre code")?.textContent).toContain("const ready = true;");
    expect(reply?.querySelector("table")?.classList).toContain("overflow-x-auto");
    expect(reply?.querySelector("pre")?.classList).toContain("overflow-x-auto");
    expect(mounted.host.querySelector('[data-testid="agent-user-message"] strong')).toBeNull();
    expect(mounted.host.querySelector('[data-testid="agent-execution-trace"] h2')).toBeNull();

    mounted.app.unmount();
  });

  it("keeps formatted replies inside the approved HTML and URL boundary", async () => {
    const transport = new FakeAgentTransport();
    const mounted = mountEditorShell({ agent: createAgentConfig(transport) });
    await flushAgentStart();
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-tab"]')?.click();
    await nextTick();

    transport.emit("safe-reply", "cursor-safe-reply", "content_block.completed", {
      blockId: "reply-safe",
      attemptId: "attempt-safe",
      kind: "assistant",
      text: [
        "<details open><summary>内部内容</summary></details>",
        "<img src=x onerror=alert(1)><script>alert(1)</script>",
        "[文档](https://docs.example.com/guide)",
        "[危险](javascript:alert(1))",
        "[邮件](mailto:ops@example.com)",
        "https://status.example.com/",
        "example.com",
        "![跟踪图](https://tracker.example.com/pixel.png)",
        "![](https://tracker.example.com/empty.png)",
      ].join("\n\n"),
    });
    await nextTick();

    const reply = mounted.host.querySelector('[data-testid="agent-assistant-message"]');
    const links = Array.from(reply?.querySelectorAll<HTMLAnchorElement>("a") ?? []);
    expect(links.map((link) => link.href)).toEqual([
      "https://docs.example.com/guide",
      "https://status.example.com/",
      "https://tracker.example.com/empty.png",
    ]);
    expect(links.map((link) => ({ target: link.target, rel: link.rel }))).toEqual([
      { target: "_blank", rel: "noopener noreferrer" },
      { target: "_blank", rel: "noopener noreferrer" },
      { target: "_blank", rel: "noopener noreferrer" },
    ]);
    expect(reply?.querySelector("details")).toBeNull();
    expect(reply?.querySelector("script")).toBeNull();
    expect(reply?.querySelector("img")).toBeNull();
    expect(reply?.textContent).toContain("跟踪图");

    mounted.app.unmount();
  });

  it("progressively renders the latest streamed reply once per animation frame", async () => {
    const animationFrame = installMockAnimationFrame();
    const transport = new FakeAgentTransport();
    const mounted = mountEditorShell({ agent: createAgentConfig(transport) });
    await flushAgentStart();
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-tab"]')?.click();
    await nextTick();

    const heading = "## 状态";
    const firstItem = "\n\n- 已启动";
    const secondItem = "\n- 已完成";
    transport.emitContentDelta(0, heading);
    await nextTick();
    expect(
      mounted.host.querySelector('[data-testid="agent-assistant-message"] h2')?.textContent,
    ).toBe("状态");

    transport.emitContentDelta(heading.length, firstItem);
    await nextTick();
    transport.emitContentDelta(heading.length + firstItem.length, secondItem);
    await nextTick();
    expect(
      mounted.host.querySelectorAll('[data-testid="agent-assistant-message"] li'),
    ).toHaveLength(0);

    animationFrame.flush();
    await nextTick();
    expect(
      Array.from(
        mounted.host.querySelectorAll('[data-testid="agent-assistant-message"] li'),
        (item) => item.textContent,
      ),
    ).toEqual(["已启动", "已完成"]);

    mounted.app.unmount();
  });

  it("shows a partially completed batch and lets the user keep its committed effects", async () => {
    const transport = new FakeAgentTransport();
    const mounted = mountEditorShell({ agent: createAgentConfig(transport) });
    await flushAgentStart();
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-tab"]')?.click();
    await nextTick();

    transport.emit(
      "batch-effect",
      "cursor-batch-effect",
      "batch.effect_committed",
      {
        effect: { toolCallId: "tool-create", name: "nodes.create", summary: "创建标题。" },
        committedEffectCount: 1,
      },
      "turn-partial",
      "conversation-default",
      "batch-partial",
    );
    transport.emit(
      "turn-partial",
      "cursor-turn-partial",
      "turn.partially_completed",
      {
        status: "partially_completed",
        completed: [{ toolCallId: "tool-create", name: "nodes.create", summary: "创建标题。" }],
        incomplete: [
          {
            toolCallId: "tool-update",
            name: "nodes.set_appearance",
            summary: "修改标题颜色。",
          },
        ],
        error: { code: "document_commit_failed", message: "Host save failed." },
      },
      "turn-partial",
      "conversation-default",
      "batch-partial",
    );
    await nextTick();

    const batch = mounted.host.querySelector('[data-testid="agent-partial-batch"]');
    expect(batch?.textContent).toContain("部分完成");
    expect(batch?.textContent).toContain("创建标题。");
    expect(batch?.textContent).toContain("修改标题颜色。");
    expect(batch?.textContent).toContain("document_commit_failed");
    const keep = batch?.querySelector<HTMLButtonElement>('[data-testid="agent-keep-partial"]');
    const undo = batch?.querySelector<HTMLButtonElement>('[data-testid="agent-undo-partial"]');
    expect(keep).not.toBeNull();
    expect(undo?.disabled).toBe(true);

    keep?.click();
    await nextTick();
    expect(batch?.textContent).toContain("已保留");
    expect(batch?.querySelector('[data-testid="agent-keep-partial"]')).toBeNull();

    mounted.app.unmount();
  });

  it("offers stop, independent-turn, and stop-before-switch controls for an active turn", async () => {
    const transport = new FakeAgentTransport();
    const mounted = mountEditorShell({ agent: createAgentConfig(transport) });
    await flushAgentStart();
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-tab"]')?.click();
    await nextTick();
    transport.emit(
      "conversation-2-created",
      "cursor-conversation-2",
      "conversation.created",
      { title: "会话二" },
      undefined,
      "conversation-2",
    );
    transport.emit("turn-running", "cursor-running", "turn.started", { status: "running" });
    await nextTick();

    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-stop-turn"]')?.click();
    await vi.waitFor(() => {
      expect(transport.commands[transport.commands.length - 1]).toMatchObject({
        commandType: "turn.stop",
        conversationId: "conversation-default",
        payload: { turnId: "turn-1" },
      });
    });
    await nextTick();
    expect(transport.commands[transport.commands.length - 1]).toMatchObject({
      commandType: "turn.stop",
      conversationId: "conversation-default",
      payload: { turnId: "turn-1" },
    });

    const input = mounted.host.querySelector<HTMLTextAreaElement>(
      '[data-testid="agent-message-input"]',
    );
    if (input) {
      input.value = "创建一个独立的新布局";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    await nextTick();
    const stopAndStart = mounted.host.querySelector<HTMLButtonElement>(
      '[data-testid="agent-stop-and-start-turn"]',
    );
    await vi.waitFor(() => expect(stopAndStart?.disabled).toBe(false));
    stopAndStart?.click();
    await vi.waitFor(() => {
      expect(transport.commands[transport.commands.length - 1]).toMatchObject({
        commandType: "turn.stop_and_start",
        payload: { turnId: "turn-1", content: "创建一个独立的新布局" },
      });
    });

    mounted.host
      .querySelector<HTMLButtonElement>('[data-testid="agent-conversation-menu"]')
      ?.click();
    await nextTick();
    const commandCountBeforeNavigation = transport.commands.length;
    mounted.host
      .querySelector<HTMLButtonElement>('[data-testid="agent-new-conversation"]')
      ?.click();
    await nextTick();
    expect(mounted.host.querySelector('[data-testid="agent-switch-confirmation"]')).not.toBeNull();
    expect(transport.commands).toHaveLength(commandCountBeforeNavigation);
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-stay-current"]')?.click();
    await nextTick();
    mounted.host
      .querySelector<HTMLButtonElement>('[data-testid="agent-archive-conversation"]')
      ?.click();
    await nextTick();
    expect(mounted.host.querySelector('[data-testid="agent-switch-confirmation"]')).not.toBeNull();
    expect(transport.commands).toHaveLength(commandCountBeforeNavigation);
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-stay-current"]')?.click();
    await nextTick();
    const conversationTwo = Array.from(
      mounted.host.querySelectorAll<HTMLButtonElement>('[data-testid="agent-conversation-select"]'),
    ).find((button) => button.textContent?.includes("会话二"));
    conversationTwo?.click();
    await nextTick();
    expect(mounted.host.querySelector('[data-testid="agent-switch-confirmation"]')).not.toBeNull();

    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-stay-current"]')?.click();
    await nextTick();
    await vi.waitFor(() =>
      expect(mounted.host.querySelector('[data-testid="agent-switch-confirmation"]')).toBeNull(),
    );
    conversationTwo?.click();
    await nextTick();
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-stop-and-switch"]')?.click();
    await vi.waitFor(() => {
      expect(transport.commands.slice(-2).map((command) => command.commandType)).toEqual([
        "turn.stop",
        "conversation.select",
      ]);
      expect(mounted.host.querySelector('[data-testid="agent-switch-confirmation"]')).toBeNull();
    });

    mounted.app.unmount();
  });

  it("shows write execution lease state and exposes acquire or takeover actions", async () => {
    const transport = new FakeAgentTransport();
    const mounted = mountEditorShell({ agent: createAgentConfig(transport) });
    await flushAgentStart();
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-tab"]')?.click();
    await nextTick();

    const leaseBand = mounted.host.querySelector<HTMLElement>('[data-testid="agent-write-lease"]');
    const leaseAction = mounted.host.querySelector<HTMLButtonElement>(
      '[data-testid="agent-write-lease-action"]',
    );
    expect(leaseBand?.textContent).toContain("写权限可取得");
    await vi.waitFor(() => expect(leaseAction?.disabled).toBe(false));
    leaseAction?.click();
    await vi.waitFor(() =>
      expect(
        transport.commands.some((command) => command.commandType === "write_lease.acquire"),
      ).toBe(true),
    );

    transport.emit("lease-other", "cursor-lease", "write_lease.acquired", {
      ownerId: "another-editor",
      fencingToken: 3,
      renewedAt: new Date(Date.now() - 1_000).toISOString(),
      expiresAt: new Date(Date.now() + 30_000).toISOString(),
    });
    await nextTick();
    expect(leaseBand?.textContent).toContain("其他编辑器持有写权限");
    leaseAction?.click();
    await vi.waitFor(() =>
      expect(
        transport.commands.some((command) => command.commandType === "write_lease.takeover"),
      ).toBe(true),
    );

    mounted.app.unmount();
  });

  it("interrupts the active turn when the host document revision changes", async () => {
    const transport = new FakeAgentTransport();
    const mounted = mountEditorShell({ agent: createAgentConfig(transport) });
    await flushAgentStart();
    transport.emit("turn-running", "cursor-turn-running", "turn.started", {
      status: "running",
    });

    const store = createEditorStore()(mounted.pinia);
    const document = store.exportDocument();
    document.canvas.backgroundColor = "#123456";
    store.resetDocument(document, "host document changed");

    await vi.waitFor(() => {
      expect(transport.commands[transport.commands.length - 1]).toMatchObject({
        commandType: "turn.interrupt",
        payload: {
          turnId: "turn-1",
          previousDocumentRevision: 0,
          documentRevision: 1,
          reason: "document_revision_changed",
        },
      });
    });
    mounted.app.unmount();
  });

  it("does not treat an Agent tool revision as a manual takeover", async () => {
    const transport = new FakeAgentTransport();
    const mounted = mountEditorShell({ agent: createAgentConfig(transport) });
    await flushAgentStart();
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-tab"]')?.click();
    await nextTick();
    const leaseAction = mounted.host.querySelector<HTMLButtonElement>(
      '[data-testid="agent-write-lease-action"]',
    );
    await vi.waitFor(() => expect(leaseAction?.disabled).toBe(false));
    leaseAction?.click();
    await vi.waitFor(() =>
      expect(
        transport.commands.some((command) => command.commandType === "write_lease.acquire"),
      ).toBe(true),
    );
    const leaseCommand = transport.commands.find(
      (command) => command.commandType === "write_lease.acquire",
    );
    if (!leaseCommand || leaseCommand.commandType !== "write_lease.acquire") {
      throw new Error("Expected the Runtime to acquire a write lease.");
    }
    transport.emit("turn-running-agent-write", "cursor-agent-write-1", "turn.started", {
      status: "running",
    });
    transport.emit("lease-agent-write", "cursor-agent-write-2", "write_lease.acquired", {
      ownerId: leaseCommand.payload.ownerId,
      fencingToken: 5,
      renewedAt: "2026-07-30T08:00:00.000Z",
      expiresAt: "2099-07-30T08:00:30.000Z",
    });
    transport.emit("tool-agent-write", "cursor-agent-write-3", "tool_call.requested", {
      summary: "更新画布背景。",
      argumentsHash: "b".repeat(64),
      toolCall: {
        toolCallId: "canvas-agent-write",
        name: "canvas.update_settings",
        arguments: {
          settings: { backgroundColor: "#123456" },
          expectedRevision: 0,
          fencingToken: 5,
        },
      },
    });

    await vi.waitFor(() => {
      expect(
        transport.commands.some(
          (command) =>
            command.commandType === "tool.receipt" &&
            command.payload.receipt.toolCallId === "canvas-agent-write",
        ),
      ).toBe(true);
    });
    expect(transport.commands.some((command) => command.commandType === "turn.interrupt")).toBe(
      false,
    );
    mounted.app.unmount();
  });

  it("shows a manual reconciliation entry for an uncertain canvas write", async () => {
    const transport = new FakeAgentTransport();
    const mounted = mountEditorShell({ agent: createAgentConfig(transport) });
    await flushAgentStart();
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-tab"]')?.click();
    await nextTick();
    const result = {
      toolCallId: "uncertain-move",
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
    } as const;
    transport.emit("uncertain-tool", "cursor-uncertain-1", "tool_call.failed", {
      summary: result.summary,
      result,
    });
    transport.emit("uncertain-turn", "cursor-uncertain-2", "turn.reconciliation_required", {
      status: "reconciliation_required",
      toolCallId: result.toolCallId,
      summary: result.summary,
    });
    await nextTick();

    const entry = mounted.host.querySelector('[data-testid="agent-reconciliation-entry"]');
    expect(entry?.textContent).toContain("需要人工核对");
    expect(entry?.textContent).toContain("对照当前画布确认该操作是否已生效");
    expect(mounted.host.textContent).not.toContain("uncertain-move失败");
    mounted.app.unmount();
  });

  it("shows preserved effects and explicitly resumes an interrupted turn", async () => {
    const transport = new FakeAgentTransport();
    const mounted = mountEditorShell({ agent: createAgentConfig(transport) });
    await flushAgentStart();
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-tab"]')?.click();
    await nextTick();
    transport.emit(
      "batch-effect-before-interruption",
      "cursor-batch-effect-before-interruption",
      "batch.effect_committed",
      {
        effect: { toolCallId: "move-title", name: "nodes.move", summary: "已移动标题。" },
        committedEffectCount: 1,
      },
      "turn-1",
      "conversation-default",
      "batch-1",
    );
    transport.emit(
      "turn-interrupted",
      "cursor-turn-interrupted",
      "turn.interrupted",
      {
        status: "interrupted",
        reason: "document_revision_changed",
        previousDocumentRevision: 7,
        documentRevision: 8,
      },
      "turn-1",
      "conversation-default",
      "batch-1",
    );
    await nextTick();

    expect(mounted.host.textContent).toContain("已移动标题。");
    expect(
      mounted.host.querySelector('[data-testid="agent-turn-interrupted"]')?.textContent,
    ).toContain("画布已在 Agent 批次之外变更");
    expect(
      mounted.host.querySelector('[data-testid="agent-turn-interrupted"]')?.textContent,
    ).toContain("revision 8");
    mounted.host
      .querySelector<HTMLButtonElement>('[data-testid="agent-resume-interrupted-turn"]')
      ?.click();
    await vi.waitFor(() => {
      expect(transport.commands[transport.commands.length - 1]).toMatchObject({
        commandType: "turn.resume",
        payload: { turnId: "turn-1", documentRevision: 0 },
      });
    });
    mounted.app.unmount();
  });

  it("shows the current plan, its history, and the budget continuation action", async () => {
    const transport = new FakeAgentTransport();
    const mounted = mountEditorShell({ agent: createAgentConfig(transport) });
    await flushAgentStart();
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-tab"]')?.click();
    await nextTick();
    transport.emit(
      "plan-created",
      "cursor-plan-1",
      "plan.created",
      {
        planId: "turn-1:plan",
        version: 1,
        change: "created",
        steps: [{ stepId: "inspect", title: "检查画布", status: "in_progress" }],
      },
      "turn-1",
      "conversation-default",
      "batch-1",
    );
    transport.emit(
      "plan-updated",
      "cursor-plan-2",
      "plan.updated",
      {
        planId: "turn-1:plan",
        version: 2,
        previousVersion: 1,
        change: "replanned",
        steps: [{ stepId: "report", title: "汇总结果", status: "in_progress" }],
      },
      "turn-1",
      "conversation-default",
      "batch-1",
    );
    transport.emit(
      "budget-waiting",
      "cursor-budget",
      "turn.waiting",
      {
        status: "awaiting_continue",
        budget: { exhausted: "model_continuations", used: 12, limit: 12 },
        continueBudget: { modelContinuations: 12, toolCalls: 30, runtimeMs: 300_000 },
        summary: "已保留当前计划结果。",
      },
      "turn-1",
      "conversation-default",
      "batch-1",
    );
    await nextTick();

    const plan = mounted.host.querySelector('[data-testid="agent-plan"]');
    expect(plan?.textContent).toContain("版本 2");
    expect(plan?.textContent).toContain("已重规划");
    expect(plan?.textContent).toContain("汇总结果");
    expect(plan?.textContent).toContain("检查画布");
    expect(
      mounted.host.querySelector('[data-testid="agent-budget-waiting"]')?.textContent,
    ).toContain("已保留当前计划结果。");
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-continue-turn"]')?.click();
    await vi.waitFor(() => {
      expect(transport.commands[transport.commands.length - 1]).toMatchObject({
        commandType: "turn.continue",
        payload: {
          turnId: "turn-1",
          batchId: "batch-1",
          budget: { modelContinuations: 12, toolCalls: 30, runtimeMs: 300_000 },
        },
      });
    });
    transport.emit(
      "turn-continued",
      "cursor-continued",
      "turn.continued",
      {
        status: "queued",
        budget: { modelContinuations: 12, toolCalls: 30, runtimeMs: 300_000 },
      },
      "turn-1",
      "conversation-default",
      "batch-1",
    );
    await nextTick();
    expect(mounted.host.querySelector('[data-testid="agent-budget-waiting"]')).not.toBeNull();
    expect(mounted.host.querySelector('[data-testid="agent-continue-turn"]')).toBeNull();
    mounted.app.unmount();
  });

  it("shows when execution is waiting for the write lease", async () => {
    const transport = new FakeAgentTransport();
    const mounted = mountEditorShell({ agent: createAgentConfig(transport) });
    await flushAgentStart();
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-tab"]')?.click();
    await nextTick();
    transport.emit(
      "plan-created",
      "cursor-plan",
      "plan.created",
      {
        planId: "turn-1:plan",
        version: 1,
        change: "created",
        steps: [{ stepId: "move", title: "移动标题", status: "in_progress" }],
      },
      "turn-1",
    );
    transport.emit(
      "write-lease-waiting",
      "cursor-write-lease",
      "turn.waiting",
      { status: "awaiting_write_lease" },
      "turn-1",
    );
    await nextTick();

    expect(
      mounted.host.querySelector('[data-testid="agent-write-lease-waiting"]')?.textContent,
    ).toContain("等待写入权限");
    mounted.app.unmount();
  });

  it("shows editor tool details and resolves a highlighted clarification candidate", async () => {
    const transport = new FakeAgentTransport();
    const mounted = mountEditorShell({ agent: createAgentConfig(transport) });
    const documentRevision = createEditorStore()(mounted.pinia).documentRevision;
    await flushAgentStart();
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-tab"]')?.click();
    await nextTick();

    transport.emit("tool-requested", "cursor-tool-requested", "tool_call.requested", {
      summary: "读取工作区摘要",
      toolCall: {
        toolCallId: "workspace-summary",
        name: "workspace.get_summary",
        arguments: {},
      },
    });
    transport.emit("tool-completed", "cursor-tool-completed", "tool_call.completed", {
      summary: "工作区包含 2 个节点。",
      result: {
        toolCallId: "workspace-summary",
        name: "workspace.get_summary",
        status: "noop",
        summary: "工作区包含 2 个节点。",
        data: {
          documentRevision,
          snapshotRevision: documentRevision,
          nodeCount: 2,
          selectedCount: 0,
          materialCount: 16,
        },
      },
    });
    transport.emit("tool-clarify", "cursor-tool-clarify", "tool_call.needs_clarification", {
      summary: "找到 2 个循环泵，请确认目标。",
      result: {
        toolCallId: "find-pump",
        name: "nodes.find",
        status: "needs_clarification",
        summary: "找到 2 个循环泵，请确认目标。",
        data: {
          documentRevision,
          candidates: [
            { candidateId: "candidate-1", targetId: "pump-1", label: "1. 循环泵" },
            { candidateId: "candidate-2", targetId: "pump-2", label: "2. 循环泵" },
          ],
        },
      },
    });
    await nextTick();

    const details = mounted.host.querySelector('[data-testid="agent-tool-details"]');
    expect(details?.textContent).toContain("workspace-summary");
    expect(details?.textContent).toContain("工作区包含 2 个节点");
    const clarification = mounted.host.querySelector('[data-testid="agent-clarification"]');
    expect(clarification?.textContent).toContain("2. 循环泵");
    mounted.host
      .querySelectorAll<HTMLButtonElement>('[data-testid="agent-clarification-candidate"]')[1]
      ?.click();
    await vi.waitFor(() => {
      expect(transport.commands[transport.commands.length - 1]).toMatchObject({
        commandType: "tool.resolve_clarification",
        payload: {
          turnId: "turn-1",
          toolCallId: "find-pump",
          candidateId: "candidate-2",
          documentRevision,
        },
      });
    });

    mounted.app.unmount();
  });

  it("shows exact Action Proposal targets and supports approve or reject", async () => {
    const transport = new FakeAgentTransport();
    const mounted = mountEditorShell({ agent: createAgentConfig(transport) });
    await flushAgentStart();
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-tab"]')?.click();
    await nextTick();
    const proposal = {
      proposalId: "proposal-delete-1",
      toolCallId: "delete-1",
      toolName: "nodes.delete",
      arguments: {
        targetIds: ["pump-1", "pump-2"],
        expectedRevision: 0,
        fencingToken: 11,
      },
      targetIds: ["pump-1", "pump-2"],
      impact: {
        affectedObjectCount: 2,
        documentObjectCount: 8,
        documentFraction: 0.25,
        summary: "将删除 2 个对象。",
      },
      documentRevision: 0,
    } as const;
    transport.emit(
      "approval-requested",
      "cursor-approval-requested",
      "tool_call.approval_requested",
      { proposal },
    );
    await nextTick();

    const gate = mounted.host.querySelector('[data-testid="agent-approval-gate"]');
    expect(gate?.textContent).toContain("nodes.delete");
    expect(gate?.textContent).toContain("将删除 2 个对象。");
    expect(gate?.textContent).toContain("pump-1");
    expect(gate?.textContent).toContain("pump-2");
    expect(gate?.textContent).toContain("expectedRevision");
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-approve-action"]')?.click();
    await vi.waitFor(() =>
      expect(transport.commands[transport.commands.length - 1]).toMatchObject({
        commandType: "tool.resolve_approval",
        payload: {
          turnId: "turn-1",
          proposalId: "proposal-delete-1",
          decision: "approved",
          documentRevision: 0,
        },
      }),
    );

    transport.emit("approval-resolved", "cursor-approval-resolved", "tool_call.approval_resolved", {
      proposalId: "proposal-delete-1",
      toolCallId: "delete-1",
      decision: "approved",
    });
    transport.emit(
      "approval-requested-2",
      "cursor-approval-requested-2",
      "tool_call.approval_requested",
      {
        proposal: {
          ...proposal,
          proposalId: "proposal-delete-2",
          toolCallId: "delete-2",
        },
      },
    );
    await vi.waitFor(() => {
      const rejectButton = mounted.host.querySelector<HTMLButtonElement>(
        '[data-testid="agent-reject-action"]',
      );
      expect(rejectButton).not.toBeNull();
      expect(rejectButton?.disabled).toBe(false);
    });
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-reject-action"]')!.click();
    await vi.waitFor(() =>
      expect(transport.commands[transport.commands.length - 1]).toMatchObject({
        commandType: "tool.resolve_approval",
        payload: {
          turnId: "turn-1",
          proposalId: "proposal-delete-2",
          decision: "rejected",
          documentRevision: 0,
        },
      }),
    );

    mounted.app.unmount();
  });

  it("manages active and archived conversations with a separate delete confirmation", async () => {
    const transport = new FakeAgentTransport();
    const mounted = mountEditorShell({ agent: createAgentConfig(transport) });
    await flushAgentStart();
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-tab"]')?.click();
    await nextTick();

    mounted.host
      .querySelector<HTMLButtonElement>('[data-testid="agent-conversation-menu"]')
      ?.click();
    await nextTick();
    expect(mounted.host.querySelectorAll('[data-testid="agent-conversation-item"]')).toHaveLength(
      1,
    );

    mounted.host
      .querySelector<HTMLButtonElement>('[data-testid="agent-rename-conversation"]')
      ?.click();
    await nextTick();
    const titleInput = mounted.host.querySelector<HTMLInputElement>(
      '[data-testid="agent-conversation-title-input"]',
    );
    if (titleInput) {
      titleInput.value = "冷站布局";
      titleInput.dispatchEvent(new Event("input", { bubbles: true }));
    }
    mounted.host
      .querySelector<HTMLFormElement>('[data-testid="agent-conversation-title-form"]')
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await Promise.resolve();
    await nextTick();
    expect(mounted.host.textContent).toContain("冷站布局");

    mounted.host
      .querySelector<HTMLButtonElement>('[data-testid="agent-archive-conversation"]')
      ?.click();
    await Promise.resolve();
    await nextTick();
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-show-archived"]')?.click();
    await nextTick();
    mounted.host
      .querySelector<HTMLButtonElement>('[data-testid="agent-delete-conversation"]')
      ?.click();
    await nextTick();

    expect(mounted.host.querySelector('[data-testid="agent-delete-confirmation"]')).not.toBeNull();
    const deletesBeforeConfirmation = transport.commands.filter(
      (command) => command.commandType === "conversation.delete",
    );
    expect(deletesBeforeConfirmation).toHaveLength(0);
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-confirm-delete"]')?.click();
    await vi.waitFor(() => {
      expect(
        transport.commands.filter((command) => command.commandType === "conversation.delete"),
      ).toHaveLength(1);
      expect(mounted.host.querySelector('[data-testid="agent-delete-confirmation"]')).toBeNull();
    });

    mounted.app.unmount();
  });

  it("toggles confirmed thinking settings and disables them during an active turn", async () => {
    const transport = new FakeAgentTransport(thinkingCapabilities);
    const mounted = mountEditorShell({
      agent: createAgentConfig(transport, "document-1", thinkingCapabilities),
    });
    await flushAgentStart();
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-tab"]')?.click();
    await nextTick();

    const settingsButton = mounted.host.querySelector<HTMLButtonElement>(
      '[data-testid="agent-thinking-settings-button"]',
    );
    expect(settingsButton).not.toBeNull();
    settingsButton?.click();
    await nextTick();
    expect(
      mounted.host.querySelector('[data-testid="agent-thinking-settings-panel"]'),
    ).not.toBeNull();

    mounted.host
      .querySelector<HTMLButtonElement>('[data-testid="agent-conversation-menu"]')
      ?.click();
    await nextTick();
    expect(mounted.host.querySelector('[data-testid="agent-thinking-settings-panel"]')).toBeNull();
    expect(mounted.host.querySelectorAll('[data-testid="agent-conversation-item"]')).toHaveLength(
      1,
    );

    settingsButton?.click();
    await nextTick();
    expect(mounted.host.querySelectorAll('[data-testid="agent-conversation-item"]')).toHaveLength(
      0,
    );
    const toggle = mounted.host.querySelector<HTMLButtonElement>(
      '[data-testid="agent-thinking-mode-toggle"]',
    );
    expect(toggle?.getAttribute("aria-checked")).toBe("true");
    toggle?.click();
    await vi.waitFor(() => {
      expect(
        transport.commands.filter(
          (command) => command.commandType === "conversation.settings.update",
        ),
      ).toEqual([
        expect.objectContaining({
          protocolVersion: 2,
          payload: { thinkingMode: "disabled", reasoningEffort: "high" },
        }),
      ]);
      expect(toggle?.getAttribute("aria-checked")).toBe("false");
    });

    transport.emit("turn-active-settings", "cursor-active-settings", "turn.started", {
      status: "running",
    });
    await nextTick();
    expect(toggle?.disabled).toBe(true);
    transport.emit("turn-complete-settings", "cursor-complete-settings", "turn.completed", {
      status: "completed",
    });
    await nextTick();
    expect(toggle?.disabled).toBe(false);
    mounted.app.unmount();
  });

  it("shows pending settings and blocks duplicate updates until acceptance", async () => {
    const transport = new FakeAgentTransport(thinkingCapabilities);
    let releaseSettings!: () => void;
    transport.settingsBarrier = new Promise<void>((resolve) => {
      releaseSettings = resolve;
    });
    const mounted = mountEditorShell({
      agent: createAgentConfig(transport, "document-1", thinkingCapabilities),
    });
    await flushAgentStart();
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-tab"]')?.click();
    await nextTick();
    mounted.host
      .querySelector<HTMLButtonElement>('[data-testid="agent-thinking-settings-button"]')
      ?.click();
    await nextTick();
    const toggle = mounted.host.querySelector<HTMLButtonElement>(
      '[data-testid="agent-thinking-mode-toggle"]',
    );
    const settingsButton = mounted.host.querySelector<HTMLButtonElement>(
      '[data-testid="agent-thinking-settings-button"]',
    );
    const settingsPanel = mounted.host.querySelector<HTMLElement>(
      '[data-testid="agent-thinking-settings-panel"]',
    );
    const efforts = ["low", "high", "max"].map((effort) =>
      mounted.host.querySelector<HTMLInputElement>(
        `[data-testid="agent-reasoning-effort-${effort}"]`,
      ),
    );

    expect(settingsButton?.getAttribute("aria-controls")).toBe(settingsPanel?.id);
    expect(settingsPanel?.getAttribute("aria-busy")).toBe("false");
    expect(settingsPanel?.querySelector('[role="status"]')).toBeNull();

    toggle?.click();
    await vi.waitFor(() => {
      expect(
        transport.commands.filter(
          (command) => command.commandType === "conversation.settings.update",
        ),
      ).toHaveLength(1);
      expect(toggle?.getAttribute("aria-checked")).toBe("false");
      expect(toggle?.disabled).toBe(true);
      expect(efforts.map((effort) => effort?.disabled)).toEqual([true, true, true]);
      expect(settingsPanel?.getAttribute("aria-busy")).toBe("true");
      expect(settingsPanel?.querySelector('[role="status"]')?.textContent).toContain(
        "正在保存思考设置",
      );
    });

    toggle?.click();
    efforts[0]?.click();
    expect(
      transport.commands.filter(
        (command) => command.commandType === "conversation.settings.update",
      ),
    ).toHaveLength(1);

    releaseSettings();
    await vi.waitFor(() => {
      expect(toggle?.getAttribute("aria-checked")).toBe("false");
      expect(toggle?.disabled).toBe(false);
      expect(efforts.map((effort) => effort?.disabled)).toEqual([true, true, true]);
      expect(settingsPanel?.getAttribute("aria-busy")).toBe("false");
      expect(settingsPanel?.querySelector('[role="status"]')).toBeNull();
    });
    mounted.app.unmount();
  });

  it("selects every reasoning effort and preserves the selection while thinking is disabled", async () => {
    const transport = new FakeAgentTransport(thinkingCapabilities);
    const mounted = mountEditorShell({
      agent: createAgentConfig(transport, "document-1", thinkingCapabilities),
    });
    await flushAgentStart();
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-tab"]')?.click();
    await nextTick();
    mounted.host
      .querySelector<HTMLButtonElement>('[data-testid="agent-thinking-settings-button"]')
      ?.click();
    await nextTick();

    const effortGroup = mounted.host.querySelector<HTMLElement>(
      '[data-testid="agent-reasoning-effort-group"]',
    );
    const effort = (value: "low" | "high" | "max") =>
      mounted.host.querySelector<HTMLInputElement>(
        `[data-testid="agent-reasoning-effort-${value}"]`,
      );
    const toggle = mounted.host.querySelector<HTMLButtonElement>(
      '[data-testid="agent-thinking-mode-toggle"]',
    );

    expect(effortGroup?.classList.contains("grid-cols-3")).toBe(true);
    expect(effort("high")?.checked).toBe(true);
    expect(new Set([effort("low")?.name, effort("high")?.name, effort("max")?.name]).size).toBe(1);
    for (const [index, reasoningEffort] of (["low", "high", "max"] as const).entries()) {
      expect(effort(reasoningEffort)?.type).toBe("radio");
      effort(reasoningEffort)?.click();
      await vi.waitFor(() => {
        const settingsCommands = transport.commands.filter(
          (command) => command.commandType === "conversation.settings.update",
        );
        expect(settingsCommands).toHaveLength(index + 1);
        expect(settingsCommands[settingsCommands.length - 1]?.payload).toEqual({
          thinkingMode: "enabled",
          reasoningEffort,
        });
      });
      await nextTick();
      await vi.waitFor(() => {
        expect(effort(reasoningEffort)?.checked).toBe(true);
        expect([
          effort("low")?.disabled,
          effort("high")?.disabled,
          effort("max")?.disabled,
        ]).toEqual([false, false, false]);
      });
    }

    toggle?.click();
    await vi.waitFor(() => {
      expect(toggle?.getAttribute("aria-checked")).toBe("false");
      expect(effort("max")?.checked).toBe(true);
      expect([effort("low")?.disabled, effort("high")?.disabled, effort("max")?.disabled]).toEqual([
        true,
        true,
        true,
      ]);
    });
    toggle?.click();
    await vi.waitFor(() => {
      expect(toggle?.getAttribute("aria-checked")).toBe("true");
      expect(effort("max")?.checked).toBe(true);
      expect(effort("max")?.disabled).toBe(false);
    });

    expect(
      transport.commands
        .filter((command) => command.commandType === "conversation.settings.update")
        .map((command) => command.payload),
    ).toEqual([
      { thinkingMode: "enabled", reasoningEffort: "low" },
      { thinkingMode: "enabled", reasoningEffort: "high" },
      { thinkingMode: "enabled", reasoningEffort: "max" },
      { thinkingMode: "disabled", reasoningEffort: "max" },
      { thinkingMode: "enabled", reasoningEffort: "max" },
    ]);
    mounted.app.unmount();
  });

  it.each(["rejected", "transport"] as const)(
    "rolls the thinking toggle back after a %s failure and allows retry",
    async (failure) => {
      const transport = new FakeAgentTransport(thinkingCapabilities);
      if (failure === "rejected") {
        transport.acceptance = { status: "rejected", reason: "Settings update rejected." };
      } else {
        transport.settingsError = new Error("network unavailable");
      }
      const mounted = mountEditorShell({
        agent: createAgentConfig(transport, "document-1", thinkingCapabilities),
      });
      await flushAgentStart();
      mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-tab"]')?.click();
      await nextTick();
      mounted.host
        .querySelector<HTMLButtonElement>('[data-testid="agent-thinking-settings-button"]')
        ?.click();
      await nextTick();
      const toggle = mounted.host.querySelector<HTMLButtonElement>(
        '[data-testid="agent-thinking-mode-toggle"]',
      );

      toggle?.click();
      await vi.waitFor(() => {
        expect(toggle?.getAttribute("aria-checked")).toBe("true");
        expect(toggle?.disabled).toBe(false);
        expect(
          mounted.host.querySelector('[data-testid="agent-thinking-settings-panel"]'),
        ).not.toBeNull();
        expect(
          mounted.host.querySelector('[data-testid="agent-thinking-settings-error"]'),
        ).not.toBeNull();
      });

      transport.acceptance = { status: "accepted" };
      transport.settingsError = undefined;
      toggle?.click();
      await vi.waitFor(() => {
        expect(toggle?.getAttribute("aria-checked")).toBe("false");
        expect(
          mounted.host.querySelector('[data-testid="agent-thinking-settings-error"]'),
        ).toBeNull();
      });
      expect(
        transport.commands.filter(
          (command) => command.commandType === "conversation.settings.update",
        ),
      ).toHaveLength(2);
      mounted.app.unmount();
    },
  );

  it("clears a settings failure when a durable event confirms new settings", async () => {
    const transport = new FakeAgentTransport(thinkingCapabilities);
    transport.acceptance = { status: "rejected", reason: "Settings update rejected." };
    const mounted = mountEditorShell({
      agent: createAgentConfig(transport, "document-1", thinkingCapabilities),
    });
    await flushAgentStart();
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-tab"]')?.click();
    await nextTick();
    mounted.host
      .querySelector<HTMLButtonElement>('[data-testid="agent-thinking-settings-button"]')
      ?.click();
    await nextTick();
    const toggle = mounted.host.querySelector<HTMLButtonElement>(
      '[data-testid="agent-thinking-mode-toggle"]',
    );

    toggle?.click();
    await vi.waitFor(() => {
      expect(
        mounted.host.querySelector('[data-testid="agent-thinking-settings-error"]'),
      ).not.toBeNull();
    });

    transport.emit(
      "external-settings-confirmation",
      "cursor-external-settings-confirmation",
      "conversation.settings_updated",
      { thinkingMode: "disabled", reasoningEffort: "high" },
      undefined,
    );
    await vi.waitFor(() => {
      expect(toggle?.getAttribute("aria-checked")).toBe("false");
      expect(
        mounted.host.querySelector('[data-testid="agent-thinking-settings-error"]'),
      ).toBeNull();
    });
    mounted.app.unmount();
  });

  it.each(["rejected", "transport"] as const)(
    "rolls reasoning effort back after a %s failure and allows retry",
    async (failure) => {
      const transport = new FakeAgentTransport(thinkingCapabilities);
      if (failure === "rejected") {
        transport.acceptance = { status: "rejected", reason: "Settings update rejected." };
      } else {
        transport.settingsError = new Error("network unavailable");
      }
      const mounted = mountEditorShell({
        agent: createAgentConfig(transport, "document-1", thinkingCapabilities),
      });
      await flushAgentStart();
      mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-tab"]')?.click();
      await nextTick();
      mounted.host
        .querySelector<HTMLButtonElement>('[data-testid="agent-thinking-settings-button"]')
        ?.click();
      await nextTick();
      const effort = (value: "low" | "high") =>
        mounted.host.querySelector<HTMLInputElement>(
          `[data-testid="agent-reasoning-effort-${value}"]`,
        );

      effort("low")?.click();
      await vi.waitFor(() => {
        expect(effort("high")?.checked).toBe(true);
        expect(effort("low")?.checked).toBe(false);
        expect(
          mounted.host.querySelector('[data-testid="agent-thinking-settings-error"]'),
        ).not.toBeNull();
      });

      transport.acceptance = { status: "accepted" };
      transport.settingsError = undefined;
      effort("low")?.click();
      await vi.waitFor(() => {
        expect(effort("low")?.checked).toBe(true);
        expect(
          mounted.host.querySelector('[data-testid="agent-thinking-settings-error"]'),
        ).toBeNull();
      });
      expect(
        transport.commands.filter(
          (command) => command.commandType === "conversation.settings.update",
        ),
      ).toHaveLength(2);
      mounted.app.unmount();
    },
  );

  it("hides thinking settings when the negotiated service does not publish the capability", async () => {
    const mounted = mountEditorShell({
      agent: createAgentConfig(new FakeAgentTransport()),
    });
    await flushAgentStart();
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-tab"]')?.click();
    await nextTick();

    expect(mounted.host.querySelector('[data-testid="agent-thinking-settings-button"]')).toBeNull();
    expect(mounted.host.querySelector('[data-testid="agent-message-form"]')).not.toBeNull();
    mounted.app.unmount();
  });

  it("keeps keyboard focus inside the mobile Agent dialog and restores it on close", async () => {
    const mounted = mountEditorShell({
      agent: createAgentConfig(new FakeAgentTransport(thinkingCapabilities)),
    });
    await flushAgentStart();

    const trigger = mounted.host.querySelector<HTMLButtonElement>(
      '[data-testid="agent-mobile-trigger"]',
    );
    trigger?.focus();
    trigger?.click();
    await nextTick();

    const dialog = document.body.querySelector<HTMLElement>('[data-testid="agent-mobile-overlay"]');
    const close = dialog?.querySelector<HTMLButtonElement>('[data-testid="agent-workspace-close"]');
    const firstControl = dialog?.querySelector<HTMLButtonElement>(
      '[data-testid="agent-conversation-menu"]',
    );
    expect(dialog).not.toBeNull();
    expect(document.activeElement).toBe(close);

    close?.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    expect(document.activeElement).toBe(firstControl);
    firstControl?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true }),
    );
    expect(document.activeElement).toBe(close);

    dialog?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await nextTick();
    await vi.waitFor(() =>
      expect(document.body.querySelector('[data-testid="agent-mobile-overlay"]')).toBeNull(),
    );
    expect(document.activeElement).toBe(trigger);

    mounted.app.unmount();
  });

  it("public shell sends and steers, commits a real pipe before its receipt, and keeps the runtime across panel changes", async () => {
    const fixture = createAgentWorkspaceFixture<EditorDocument>("document-integrated");
    fixture.holdCommits();
    const mounted = mountEditorShell({ agent: fixture.config, storeId: "integrated-agent" });
    const store = createEditorStore("integrated-agent")(mounted.pinia);
    await vi.waitFor(() =>
      expect(
        fixture.commands.some((command) => command.commandType === "conversation.create"),
      ).toBe(true),
    );
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-tab"]')!.click();
    await nextTick();
    const input = mounted.host.querySelector<HTMLTextAreaElement>(
      '[data-testid="agent-message-input"]',
    )!;
    const send = async (content: string) => {
      input.value = content;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await nextTick();
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
    };
    await send("创建管道");
    await vi.waitFor(() =>
      expect(fixture.commands.some((command) => command.commandType === "turn.start")).toBe(true),
    );
    await send("保持位置");
    await vi.waitFor(() =>
      expect(fixture.commands.some((command) => command.commandType === "turn.steer")).toBe(true),
    );
    mounted.host
      .querySelector<HTMLButtonElement>('[data-testid="agent-write-lease-action"]')!
      .click();
    await vi.waitFor(() =>
      expect(
        fixture.commands.some((command) => command.commandType === "write_lease.acquire"),
      ).toBe(true),
    );
    fixture.requestPipe(store.documentRevision);
    await vi.waitFor(() => expect(fixture.commits).toHaveLength(1));
    expect(store.exportDocument().nodes[0]).toMatchObject({
      name: "Agent 管道",
      type: "pipe_path",
    });
    expect(
      fixture.commands.filter((command) => command.commandType === "tool.receipt"),
    ).toHaveLength(0);
    fixture.confirmCommit();
    await vi.waitFor(() =>
      expect(
        fixture.commands.filter((command) => command.commandType === "tool.receipt"),
      ).toHaveLength(1),
    );
    expect(fixture.commits[0]?.document).toEqual(store.exportDocument());
    const tabs = mounted.host.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    tabs[0]!.click();
    await nextTick();
    tabs[1]!.click();
    await nextTick();
    mounted.host.querySelector<HTMLButtonElement>('[data-shell-toggle="properties"]')!.click();
    await nextTick();
    mounted.host.querySelector<HTMLButtonElement>('[data-shell-toggle="properties"]')!.click();
    await nextTick();
    expect(fixture.commands.some((command) => command.commandType === "turn.stop")).toBe(false);
    expect(fixture.state().subscriptions).toBe(1);
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-stop-turn"]')!.click();
    await vi.waitFor(() =>
      expect(fixture.commands.some((command) => command.commandType === "turn.stop")).toBe(true),
    );
    expect(store.exportDocument().nodes).toHaveLength(1);
    mounted.app.unmount();
    expect(fixture.state().unsubscribes).toBe(1);
    expect(fixture.diagnostics).toEqual([]);
  });

  it("shows an empty conversation and lets the user reconnect after Transport disconnects", async () => {
    const fixture = createAgentWorkspaceFixture<EditorDocument>("document-reconnect");
    const mounted = mountEditorShell({ agent: fixture.config });
    await flushAgentStart();
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-tab"]')!.click();
    await nextTick();
    await vi.waitFor(() =>
      expect(
        mounted.host.querySelector<HTMLTextAreaElement>('[data-testid="agent-message-input"]')
          ?.disabled,
      ).toBe(false),
    );
    expect(mounted.host.textContent).toContain("发送一条意图开始协作");
    fixture.disconnect();
    await nextTick();
    const reconnect = mounted.host.querySelector<HTMLButtonElement>(
      '[data-testid="agent-reconnect"]',
    );
    expect(reconnect).not.toBeNull();
    reconnect!.click();
    await vi.waitFor(() => expect(fixture.state().subscriptions).toBe(2));
    expect(
      mounted.host.querySelector<HTMLTextAreaElement>('[data-testid="agent-message-input"]')
        ?.disabled,
    ).toBe(false);
    mounted.app.unmount();
  });

  it("keeps the draft and reports a rejected command", async () => {
    const transport = new FakeAgentTransport();
    transport.acceptance = { status: "rejected", reason: "Conversation is archived." };
    const onDiagnostic = vi.fn();
    const mounted = mountEditorShell({
      agent: { ...createAgentConfig(transport), onDiagnostic },
    });
    await flushAgentStart();
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="agent-tab"]')?.click();
    await nextTick();

    const input = mounted.host.querySelector<HTMLTextAreaElement>(
      '[data-testid="agent-message-input"]',
    );
    if (input) {
      input.value = "移动节点";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    await nextTick();
    mounted.host
      .querySelector<HTMLFormElement>('[data-testid="agent-message-form"]')
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    expect(input?.value).toBe("移动节点");
    await vi.waitFor(() => {
      expect(onDiagnostic).toHaveBeenCalledWith(
        expect.objectContaining({ code: "command_rejected" }),
      );
    });

    mounted.app.unmount();
  });
});
