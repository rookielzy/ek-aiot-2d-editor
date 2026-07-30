import type { EditorAgentConfigInput } from "@ek-aiot/2d-editor";
import type {
  AgentCapabilities,
  AgentCommand,
  AgentCommandAcceptance,
  AgentEventSubscriber,
  AgentEventSubscriptionRequest,
  AgentTransport,
} from "@ek-aiot/agent-protocol";

const capabilities: AgentCapabilities = {
  protocolVersion: 1,
  toolCatalogVersion: 1,
  capabilities: { rawReasoning: true },
};

class PlaygroundFakeAgentTransport implements AgentTransport {
  private readonly documentRef: string;
  private subscriber: AgentEventSubscriber | undefined;
  private subscriptionSequence = 0;
  private eventSequence = 0;

  constructor(documentRef: string) {
    this.documentRef = documentRef;
  }

  async negotiateCapabilities(): Promise<AgentCapabilities> {
    return capabilities;
  }

  subscribe(
    _request: AgentEventSubscriptionRequest,
    subscriber: AgentEventSubscriber,
  ): { unsubscribe(): void } {
    const subscriptionSequence = ++this.subscriptionSequence;
    this.subscriber = subscriber;
    subscriber.onCaughtUp?.();
    return {
      unsubscribe: () => {
        if (this.subscriptionSequence === subscriptionSequence) this.subscriber = undefined;
      },
    };
  }

  async sendCommand(command: AgentCommand): Promise<AgentCommandAcceptance> {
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
      this.emit(command, undefined, eventType, payload);
      if (command.commandType === "conversation.create") {
        this.emit(command, undefined, "conversation.selected", {});
      }
      return { status: "accepted", conversationId: command.conversationId };
    }

    if (command.commandType === "turn.stop") {
      this.stopTurn(command, command.payload.turnId);
      return { status: "accepted", turnId: command.payload.turnId };
    }
    if (command.commandType === "turn.stop_and_start") {
      this.stopTurn(command, command.payload.turnId);
      const turnId = `fake-turn-${command.commandId}`;
      this.completeTurn(command, turnId, command.payload.content, "user_message.created");
      return { status: "accepted", turnId, messageId: `fake-user-${command.commandId}` };
    }
    if (command.commandType === "turn.steer") {
      this.completeTurn(
        command,
        command.payload.turnId,
        command.payload.content,
        "steering_message.created",
      );
      return {
        status: "accepted",
        turnId: command.payload.turnId,
        messageId: `fake-user-${command.commandId}`,
      };
    }

    if (command.commandType !== "turn.start") {
      throw new Error(`Unsupported playground Agent command: ${command.commandType}`);
    }

    const turnId = `fake-turn-${command.commandId}`;
    this.completeTurn(command, turnId, command.payload.content, "user_message.created");
    return { status: "accepted", turnId, messageId: `fake-user-${command.commandId}` };
  }

  private stopTurn(command: AgentCommand, turnId: string): void {
    this.emit(command, turnId, "turn.stop_requested", { status: "stopping" });
    this.emit(command, turnId, "turn.stopped", { status: "stopped" });
  }

  private completeTurn(
    command: AgentCommand,
    turnId: string,
    content: string,
    messageEventType: "user_message.created" | "steering_message.created",
  ): void {
    const messageId = `fake-user-${command.commandId}`;
    this.emit(command, turnId, messageEventType, {
      messageId,
      content,
    });
    this.emit(command, turnId, "turn.queued", { messageId, status: "queued" });
    this.emit(command, turnId, "turn.started", { status: "running" });
    this.emit(command, turnId, "content_block.completed", {
      blockId: `fake-reasoning-${command.commandId}`,
      attemptId: `fake-attempt-${command.commandId}`,
      kind: "reasoning",
      text: "我会先识别这条指令涉及的画布目标，再确认需要执行的操作。",
    });
    this.emit(command, turnId, "tool_call.execution_started", {
      toolCallId: `fake-tool-${command.commandId}`,
      name: "workspace.get_summary",
      summary: "读取当前工作区摘要",
    });
    this.emit(command, turnId, "tool_call.completed", {
      toolCallId: `fake-tool-${command.commandId}`,
      name: "workspace.get_summary",
      summary: "已读取当前工作区摘要",
    });
    this.emit(command, turnId, "content_block.completed", {
      blockId: `fake-reply-${command.commandId}`,
      attemptId: `fake-attempt-${command.commandId}`,
      kind: "assistant",
      text: "Fake Transport 已收到指令并完成演示回合。",
    });
    this.emit(command, turnId, "turn.completed", { status: "completed" });
  }

  private emit(
    command: AgentCommand,
    turnId: string | undefined,
    eventType: string,
    payload: object,
  ): void {
    const sequence = ++this.eventSequence;
    this.subscriber?.onItem({
      streamItemType: "event",
      protocolVersion: 1,
      eventId: `${this.documentRef}-event-${sequence}`,
      cursor: String(sequence),
      eventType,
      documentRef: this.documentRef,
      conversationId: command.conversationId,
      ...(turnId ? { turnId } : {}),
      occurredAt: new Date().toISOString(),
      causationId: command.commandId,
      correlationId: turnId ?? command.conversationId,
      payload,
    });
  }
}

export function createPlaygroundAgentConfig(documentRef: string): EditorAgentConfigInput {
  return {
    documentRef,
    transport: new PlaygroundFakeAgentTransport(documentRef),
    serverCapabilities: capabilities,
    documentCommitAdapter: {
      async commitAgentDocument() {
        return { commitId: `fake-commit-${documentRef}`, revision: 0 };
      },
    },
    onDiagnostic: () => undefined,
  };
}
