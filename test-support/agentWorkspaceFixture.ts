import {
  AGENT_PROTOCOL_V2,
  AGENT_TOOL_CATALOG_VERSION,
  type AgentCapabilities,
  type AgentCommand,
  type AgentCommandAcceptance,
  type AgentEventSubscriber,
  type AgentEventSubscriptionRequest,
  type AgentTransport,
  type AgentEditorToolCall,
} from "../packages/agent-protocol/src/index";
import type {
  AgentClientConfig,
  AgentDiagnostic,
  AgentDocumentCommitRequest,
} from "../packages/editor-agent/src/config";

/** Controlled host boundary shared by public-shell tests and packaged browser fixtures. */
export function createAgentWorkspaceFixture<TDocument>(documentRef: string) {
  const capabilities: AgentCapabilities = {
    protocolVersion: AGENT_PROTOCOL_V2,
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
  const commands: AgentCommand[] = [];
  const commits: AgentDocumentCommitRequest<TDocument>[] = [];
  const diagnostics: AgentDiagnostic[] = [];
  const events: unknown[] = [];
  let subscriber: AgentEventSubscriber | undefined;
  let sequence = 0;
  let activeCommand: AgentCommand | undefined;
  let turnId: string | undefined;
  let conversationId = "";
  let holdCommit = false;
  let releaseCommit: (() => void) | undefined;
  let failSettings = false;
  let subscriptions = 0;
  let unsubscribes = 0;

  function emit(
    eventType: string,
    payload: object,
    command = activeCommand,
    eventTurnId = turnId,
  ): void {
    if (!command) throw new Error("Create a conversation before emitting events");
    const event = {
      streamItemType: "event",
      protocolVersion: 2,
      eventId: `${documentRef}-${++sequence}`,
      cursor: String(sequence),
      eventType,
      documentRef,
      conversationId: command.conversationId,
      ...(eventTurnId ? { turnId: eventTurnId } : {}),
      occurredAt: new Date().toISOString(),
      causationId: command.commandId,
      correlationId: eventTurnId ?? command.conversationId,
      payload,
    };
    events.push(event);
    subscriber?.onItem(event);
  }

  function requestTool(toolCall: AgentEditorToolCall, approvedProposalId?: string): void {
    emit("tool_call.requested", {
      summary: toolCall.name,
      toolCall,
      argumentsHash: "a".repeat(64),
      ...(approvedProposalId ? { approvedProposalId } : {}),
    });
  }

  function requestPipe(expectedRevision: number): void {
    requestTool({
      toolCallId: `pipe-${sequence}`,
      name: "pipes.create",
      arguments: {
        points: [
          { x: 40, y: 40 },
          { x: 140, y: 40 },
        ],
        name: "Agent 管道",
        expectedRevision,
        fencingToken: 1,
      },
    });
  }

  const transport: AgentTransport = {
    async negotiateCapabilities() {
      return capabilities;
    },
    subscribe(request: AgentEventSubscriptionRequest, next: AgentEventSubscriber) {
      subscriptions++;
      subscriber = next;
      const cursor = Number(request.afterCursor ?? 0);
      events.slice(cursor).forEach((event) => next.onItem(event));
      next.onCaughtUp();
      return {
        unsubscribe() {
          unsubscribes++;
          if (subscriber === next) subscriber = undefined;
        },
      };
    },
    async sendCommand(command): Promise<AgentCommandAcceptance> {
      commands.push(command);
      const type = command.commandType;
      if (type === "conversation.create") {
        activeCommand = command;
        conversationId = command.conversationId;
        emit(
          "conversation.created",
          { title: "新会话", settings: { thinkingMode: "enabled", reasoningEffort: "high" } },
          command,
          undefined,
        );
        emit("conversation.selected", {}, command, undefined);
      } else if (type === "conversation.settings.update") {
        if (failSettings) return { status: "rejected", reason: "Settings unavailable" };
        emit("conversation.settings_updated", command.payload, command, undefined);
      } else if (type.startsWith("conversation.")) {
        const conversationEvents: Partial<Record<AgentCommand["commandType"], string>> = {
          "conversation.select": "conversation.selected",
          "conversation.rename": "conversation.title_updated",
          "conversation.archive": "conversation.archived",
          "conversation.restore": "conversation.restored",
          "conversation.delete": "conversation.deleted",
        };
        const eventType = conversationEvents[type];
        if (eventType) emit(eventType, command.payload, command, undefined);
      } else if (
        type === "write_lease.acquire" ||
        type === "write_lease.renew" ||
        type === "write_lease.takeover"
      ) {
        const lease = {
          ownerId: command.payload.ownerId,
          fencingToken: 1,
          renewedAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 30_000).toISOString(),
        };
        emit(
          type === "write_lease.renew" ? "write_lease.renewed" : "write_lease.acquired",
          lease,
          command,
          undefined,
        );
        return { status: "accepted", writeLease: lease };
      } else if (type === "write_lease.release") {
        emit(
          "write_lease.released",
          { ...command.payload, releasedAt: new Date().toISOString() },
          command,
          undefined,
        );
      } else if (type === "turn.start" || type === "turn.stop_and_start" || type === "turn.steer") {
        activeCommand = command;
        conversationId = command.conversationId;
        if (type === "turn.stop_and_start")
          emit("turn.stopped", { status: "stopped" }, command, command.payload.turnId);
        turnId = type === "turn.steer" ? command.payload.turnId : `turn-${sequence}`;
        emit(type === "turn.steer" ? "steering_message.created" : "user_message.created", {
          messageId: `message-${sequence}`,
          content: command.payload.content,
        });
        if (type !== "turn.steer")
          emit("turn.queued", { messageId: `message-${sequence - 1}`, status: "queued" });
        emit("turn.started", { status: "running" });
      } else if (type === "turn.stop") {
        emit("turn.stopped", { status: "stopped" }, command, command.payload.turnId);
        turnId = undefined;
      } else if (type === "tool.receipt") {
        emit(
          "tool_call.completed",
          {
            summary: command.payload.receipt.result.summary,
            result: command.payload.receipt.result,
          },
          command,
          command.payload.turnId,
        );
      } else if (type === "tool.result") {
        emit(
          "tool_call.completed",
          { summary: command.payload.result.summary, result: command.payload.result },
          command,
          command.payload.turnId,
        );
      } else if (type === "tool.request_approval") {
        emit(
          "tool_call.approval_requested",
          { proposal: command.payload.proposal },
          command,
          command.payload.turnId,
        );
      } else if (type === "tool.resolve_approval") {
        const request = [...commands]
          .reverse()
          .find((item) => item.commandType === "tool.request_approval");
        if (request?.commandType === "tool.request_approval") {
          const proposal = request.payload.proposal;
          emit(
            "tool_call.approval_resolved",
            {
              proposalId: proposal.proposalId,
              toolCallId: proposal.toolCallId,
              decision: command.payload.decision,
            },
            command,
            command.payload.turnId,
          );
          if (command.payload.decision === "approved") {
            requestTool(
              {
                toolCallId: proposal.toolCallId,
                name: proposal.toolName,
                arguments: proposal.arguments,
              } as AgentEditorToolCall,
              proposal.proposalId,
            );
          }
        }
      }
      return {
        status: "accepted",
        conversationId: command.conversationId,
        ...(turnId ? { turnId } : {}),
      };
    },
  };

  const config: AgentClientConfig<TDocument> = {
    documentRef,
    transport,
    serverCapabilities: capabilities,
    onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
    documentCommitAdapter: {
      async commitAgentDocument(request) {
        commits.push(structuredClone(request));
        if (holdCommit)
          await new Promise<void>((resolve) => {
            releaseCommit = resolve;
          });
        return { commitId: `commit-${request.toolCallId}`, revision: request.afterRevision };
      },
    },
  };
  return {
    config,
    commands,
    commits,
    diagnostics,
    emit,
    requestTool,
    requestPipe,
    state: () => ({ subscriptions, unsubscribes, conversationId, turnId }),
    holdCommits: () => {
      holdCommit = true;
    },
    confirmCommit: () => {
      holdCommit = false;
      releaseCommit?.();
      releaseCommit = undefined;
    },
    rejectSettings: (value: boolean) => {
      failSettings = value;
    },
    disconnect: () => subscriber?.onError(new Error("Controlled disconnect")),
  };
}
