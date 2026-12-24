import type { AgentClientConfigInput } from "@ek-aiot/2d-editor-agent";
import type { EditorDocument } from "@ek-aiot/2d-editor-core";
import {
  AGENT_PROTOCOL_V2,
  AGENT_TOOL_CATALOG_VERSION,
  type AgentCapabilities,
  type AgentCommand,
  type AgentCommandAcceptance,
  type AgentConversationSettings,
  type AgentEventSubscriber,
  type AgentEventSubscriptionRequest,
  type AgentTransport,
  type AgentWriteLease,
} from "@ek-aiot/agent-protocol";

const defaultThinkingSettings: AgentConversationSettings = {
  thinkingMode: "enabled",
  reasoningEffort: "high",
};

const capabilities: AgentCapabilities = {
  protocolVersion: AGENT_PROTOCOL_V2,
  toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
  capabilities: {
    rawReasoning: true,
    thinking: {
      supportedModes: ["enabled", "disabled"],
      supportedEfforts: ["low", "high", "max"],
      defaultMode: defaultThinkingSettings.thinkingMode,
      defaultEffort: defaultThinkingSettings.reasoningEffort,
    },
  },
};

class PlaygroundFakeAgentTransport implements AgentTransport {
  private readonly documentRef: string;
  private subscriber: AgentEventSubscriber | undefined;
  private subscriptionSequence = 0;
  private eventSequence = 0;
  private writeLease: AgentWriteLease | undefined;
  private fencingToken = 0;
  private readonly conversationSettings = new Map<string, AgentConversationSettings>();
  private readonly pendingClarificationCandidates = new Map<
    string,
    { targetId: string; toolName: string; documentRevision: number }
  >();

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
    if (command.commandType === "conversation.settings.update") {
      const settings = { ...command.payload };
      this.conversationSettings.set(command.conversationId, settings);
      this.emit(command, undefined, "conversation.settings_updated", settings);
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
          ? { title: "新会话", settings: { ...defaultThinkingSettings } }
          : command.commandType === "conversation.rename"
            ? { title: command.payload.title.trim() }
            : {};
      if (command.commandType === "conversation.create") {
        this.conversationSettings.set(command.conversationId, { ...defaultThinkingSettings });
      }
      this.emit(command, undefined, eventType, payload);
      if (command.commandType === "conversation.create") {
        this.emit(command, undefined, "conversation.selected", {});
      }
      if (command.commandType === "conversation.delete") {
        this.conversationSettings.delete(command.conversationId);
      }
      return { status: "accepted", conversationId: command.conversationId };
    }

    if (command.commandType === "write_lease.acquire") {
      if (this.writeLease && new Date(this.writeLease.expiresAt).getTime() > Date.now()) {
        return {
          status: "rejected",
          outcome: "rejected",
          reason: "Another editor owns the write execution lease.",
          writeLease: this.writeLease,
        };
      }
      return this.grantWriteLease(command, command.payload.ownerId);
    }
    if (command.commandType === "write_lease.renew") {
      if (
        !this.writeLease ||
        this.writeLease.ownerId !== command.payload.ownerId ||
        this.writeLease.fencingToken !== command.payload.fencingToken
      ) {
        return {
          status: "rejected",
          outcome: "rejected",
          reason: "The write execution lease is not owned by this editor.",
          ...(this.writeLease ? { writeLease: this.writeLease } : {}),
        };
      }
      this.writeLease = this.createWriteLease(
        command.payload.ownerId,
        this.writeLease.fencingToken,
      );
      this.emit(command, undefined, "write_lease.renewed", this.writeLease);
      return { status: "accepted", outcome: "accepted", writeLease: this.writeLease };
    }
    if (command.commandType === "write_lease.release") {
      if (
        !this.writeLease ||
        this.writeLease.ownerId !== command.payload.ownerId ||
        this.writeLease.fencingToken !== command.payload.fencingToken
      ) {
        return { status: "rejected", outcome: "rejected", reason: "Lease owner mismatch." };
      }
      const released = this.writeLease;
      this.writeLease = undefined;
      this.emit(command, undefined, "write_lease.released", {
        ownerId: released.ownerId,
        fencingToken: released.fencingToken,
        releasedAt: new Date().toISOString(),
      });
      return { status: "accepted", outcome: "accepted" };
    }
    if (command.commandType === "write_lease.takeover") {
      if (this.writeLease) {
        this.emit(command, undefined, "write_lease.lost", {
          ownerId: this.writeLease.ownerId,
          fencingToken: this.writeLease.fencingToken,
          reason: "taken_over",
          lostAt: new Date().toISOString(),
        });
      }
      return this.grantWriteLease(command, command.payload.ownerId);
    }

    if (command.commandType === "tool.result") {
      const { turnId, result } = command.payload;
      if (result.status === "needs_clarification") {
        this.emit(command, turnId, "tool_call.needs_clarification", {
          summary: result.summary,
          result,
        });
        this.emit(command, turnId, "turn.waiting", { status: "awaiting_clarification" });
        return { status: "accepted", turnId };
      }
      this.emit(command, turnId, "tool_call.completed", {
        summary: result.summary,
        result,
      });
      this.emit(command, turnId, "content_block.completed", {
        blockId: `fake-reply-${command.commandId}`,
        attemptId: `fake-attempt-${command.commandId}`,
        kind: "assistant",
        text: formatFakeAgentReply(result),
      });
      this.emit(command, turnId, "turn.completed", { status: "completed" });
      return { status: "accepted", turnId };
    }

    if (command.commandType === "tool.resolve_clarification") {
      const { turnId, candidateId, toolCallId } = command.payload;
      const pending = this.pendingClarificationCandidates.get(
        `${turnId}:${toolCallId}:${candidateId}`,
      );
      if (
        !pending ||
        (command.payload.documentRevision !== undefined &&
          command.payload.documentRevision !== pending.documentRevision)
      ) {
        return {
          status: "rejected",
          outcome: "rejected",
          reason: "Clarification candidate is stale or unknown.",
          turnId,
        };
      }
      this.emit(command, turnId, "tool_call.completed", {
        summary: `已选择目标 ${pending.targetId}。`,
        result: {
          toolCallId,
          name: pending.toolName,
          status: "noop",
          summary: `已选择目标 ${pending.targetId}。`,
          data: {
            documentRevision: pending.documentRevision,
            targetIds: [pending.targetId],
          },
        },
      });
      if (pending.toolName === "motion.inspect") {
        this.emit(command, turnId, "tool_call.requested", {
          summary: `检查已解析目标 ${pending.targetId} 的动效诊断`,
          toolCall: {
            toolCallId: `fake-tool-${command.commandId}`,
            name: "motion.inspect",
            arguments: { targetId: pending.targetId },
          },
        });
      }
      return { status: "accepted", turnId };
    }

    if (command.commandType === "turn.stop") {
      this.stopTurn(command, command.payload.turnId);
      return { status: "accepted", turnId: command.payload.turnId };
    }
    if (command.commandType === "turn.stop_and_start") {
      this.stopTurn(command, command.payload.turnId);
      const turnId = `fake-turn-${command.commandId}`;
      this.requestWorkspaceSummaryTurn(
        command,
        turnId,
        command.payload.content,
        "user_message.created",
      );
      return { status: "accepted", turnId, messageId: `fake-user-${command.commandId}` };
    }
    if (command.commandType === "turn.steer") {
      this.requestWorkspaceSummaryTurn(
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
    this.requestWorkspaceSummaryTurn(
      command,
      turnId,
      command.payload.content,
      "user_message.created",
    );
    return { status: "accepted", turnId, messageId: `fake-user-${command.commandId}` };
  }

  private createWriteLease(ownerId: string, fencingToken: number): AgentWriteLease {
    const renewedAt = new Date();
    return {
      ownerId,
      fencingToken,
      renewedAt: renewedAt.toISOString(),
      expiresAt: new Date(renewedAt.getTime() + 30_000).toISOString(),
    };
  }

  private grantWriteLease(command: AgentCommand, ownerId: string): AgentCommandAcceptance {
    this.writeLease = this.createWriteLease(ownerId, ++this.fencingToken);
    this.emit(command, undefined, "write_lease.acquired", this.writeLease);
    return { status: "accepted", outcome: "accepted", writeLease: this.writeLease };
  }

  private stopTurn(command: AgentCommand, turnId: string): void {
    this.emit(command, turnId, "turn.stop_requested", { status: "stopping" });
    this.emit(command, turnId, "turn.stopped", { status: "stopped" });
  }

  private requestWorkspaceSummaryTurn(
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
    const motionAudit = parseMotionAuditQuery(content);
    const motionQuery = motionAudit ? null : parseMotionInspectQuery(content);
    if (
      (this.conversationSettings.get(command.conversationId) ?? defaultThinkingSettings)
        .thinkingMode === "enabled"
    ) {
      this.emit(command, turnId, "content_block.completed", {
        blockId: `fake-reasoning-${command.commandId}`,
        attemptId: `fake-attempt-${command.commandId}`,
        kind: "reasoning",
        text: motionAudit
          ? "我会先调用 motion.audit 汇总动效管理器、交付检查、工程包预检和性能证据（无实测时标明为估计）。"
          : motionQuery
            ? "我会先调用 motion.inspect 解析目标对象并读取动效诊断、有效来源与修复建议。"
            : "我会先调用 workspace.get_summary 读取当前画布与底图摘要。",
      });
    }
    this.emit(command, turnId, "tool_call.requested", {
      summary: motionAudit
        ? "检查工程风险与交付/性能证据"
        : motionQuery
          ? "检查对象动效与诊断原因"
          : "读取当前工作区摘要",
      toolCall: motionAudit
        ? {
            toolCallId: `fake-tool-${command.commandId}`,
            name: "motion.audit",
            arguments: motionAudit,
          }
        : motionQuery
          ? {
              toolCallId: `fake-tool-${command.commandId}`,
              name: "motion.inspect",
              arguments: motionQuery,
            }
          : {
              toolCallId: `fake-tool-${command.commandId}`,
              name: "workspace.get_summary",
              arguments: {},
            },
    });
  }

  private emit(
    command: AgentCommand,
    turnId: string | undefined,
    eventType: string,
    payload: object,
  ): void {
    if (
      eventType === "tool_call.needs_clarification" &&
      turnId &&
      "result" in payload &&
      payload.result &&
      typeof payload.result === "object" &&
      "toolCallId" in payload.result &&
      "data" in payload.result &&
      payload.result.data &&
      typeof payload.result.data === "object" &&
      "candidates" in payload.result.data &&
      Array.isArray(payload.result.data.candidates)
    ) {
      const toolCallId = String(payload.result.toolCallId);
      const toolName =
        "name" in payload.result && typeof payload.result.name === "string"
          ? payload.result.name
          : "motion.inspect";
      const documentRevision =
        "documentRevision" in payload.result.data &&
        typeof payload.result.data.documentRevision === "number"
          ? payload.result.data.documentRevision
          : 0;
      for (const candidate of payload.result.data.candidates) {
        if (
          candidate &&
          typeof candidate === "object" &&
          "candidateId" in candidate &&
          "targetId" in candidate
        ) {
          this.pendingClarificationCandidates.set(
            `${turnId}:${toolCallId}:${String(candidate.candidateId)}`,
            { targetId: String(candidate.targetId), toolName, documentRevision },
          );
        }
      }
    }
    const sequence = ++this.eventSequence;
    this.subscriber?.onItem({
      streamItemType: "event",
      protocolVersion: AGENT_PROTOCOL_V2,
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

const MOTION_AUDIT_KEYWORDS =
  /工程风险|交付检查|工程审计|缺资源|静态替代|性能风险|帧耗时|覆盖冲突|缺失绑定|\baudit\b|publish.*check|project.*risk/i;

function parseMotionAuditQuery(content: string): Record<string, never> | null {
  return MOTION_AUDIT_KEYWORDS.test(content) ? {} : null;
}

const MOTION_INSPECT_KEYWORDS =
  /为何|为什么|不转|没转|不运行|不动|暂停|覆盖|诊断|动效|why.*(not|stop)|motion.*diagnos/i;

function parseMotionInspectQuery(
  content: string,
): { query: { name?: string; nameMatch?: "contains"; selected?: boolean } } | null {
  if (!MOTION_INSPECT_KEYWORDS.test(content)) return null;
  if (/循环泵/.test(content)) return { query: { name: "循环泵", nameMatch: "contains" } };
  if (/水泵/.test(content)) return { query: { name: "泵", nameMatch: "contains" } };
  if (/pump/i.test(content)) return { query: { name: "pump", nameMatch: "contains" } };
  return { query: { selected: true } };
}

function formatFakeAgentReply(
  result: Extract<AgentCommand, { commandType: "tool.result" }>["payload"]["result"],
): string {
  if (
    result.name === "motion.audit" &&
    result.status === "noop" &&
    "manager" in result.data &&
    "publishCheck" in result.data &&
    "projectPackage" in result.data &&
    "performance" in result.data
  ) {
    const { affectedNodes, manager, publishCheck, projectPackage, performance, summaryCounts } =
      result.data;
    const targetLines = affectedNodes
      .slice(0, 5)
      .map(
        (node) =>
          `- ${node.nodeName} (${node.nodeId})：${node.errorCount} 错误 / ${node.warningCount} 警告 [${node.categories.join(", ")}]`,
      );
    const perfSummary =
      performance.evidenceBasis === "measured" &&
      performance.measuredMetrics?.frameIntervalMs != null
        ? `实测帧间隔 ${performance.measuredMetrics.frameIntervalMs.toFixed(1)} ms（等级 ${performance.measuredMetrics.level}，降级 ${performance.measuredMetrics.degradations} 次）。${performance.disclaimer}`
        : `【估计，无帧耗时实测】${performance.disclaimer}`;
    const sections = [
      `工程风险审计：${summaryCounts.error} 个错误，${summaryCounts.warning} 个警告，涉及 ${summaryCounts.affectedNodeCount} 个对象。`,
      `管理器：共 ${manager.totalRules} 条规则（启用 ${manager.enabledRules}，异常 ${manager.errorRules}，待补齐 ${manager.pendingRules}）。`,
      `交付检查：${publishCheck.canPublish ? "可发布" : "被阻断"}（未放开策略，错误 ${publishCheck.errorCount}，警告 ${publishCheck.warningCount}）。`,
      `工程包预检：${projectPackage.readyForExport ? "可导出" : "存在缺项或安全问题"}（缺资源 ${projectPackage.missingResourceCount}，缺部件 ${projectPackage.missingPartCount}，安全问题 ${projectPackage.safetyIssueCount}）。`,
      `性能证据：${perfSummary}`,
    ];
    if (targetLines.length > 0) sections.push(`受影响对象：\n${targetLines.join("\n")}`);
    sections.push("本次检查未修改文档或发布策略；如需修复，请明确指定目标后通过受控写工具执行。");
    return sections.join("\n");
  }
  if (
    result.name === "motion.inspect" &&
    result.status === "noop" &&
    "resolvedTarget" in result.data &&
    "diagnostics" in result.data
  ) {
    const target = result.data.resolvedTarget;
    const reasons = result.data.diagnostics.reasons.map((reason) => `- ${reason.message}`);
    const suggestions = result.data.diagnostics.suggestions.map((item) => `- ${item.message}`);
    const sections = [
      `已解析目标：${target.name} (${target.id})`,
      reasons.length > 0 ? `诊断原因：\n${reasons.join("\n")}` : "诊断原因：当前未发现阻断性异常。",
    ];
    if (suggestions.length > 0) {
      sections.push(`修复建议：\n${suggestions.join("\n")}`);
    }
    return sections.join("\n");
  }
  return `已完成工作区检查：${result.summary}`;
}

export function createPlaygroundAgentConfig(
  documentRef: string,
): AgentClientConfigInput<EditorDocument> {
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
