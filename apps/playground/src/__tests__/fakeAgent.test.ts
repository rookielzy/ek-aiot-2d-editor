import { describe, expect, it } from "vitest";

import {
  AGENT_TOOL_CATALOG_VERSION,
  parseAgentStreamItem,
  type AgentCommand,
  type AgentStreamItem,
  type AgentTransport,
} from "@ek-aiot/agent-protocol";

import { createPlaygroundAgentConfig } from "../../../shared/fakeAgent";

describe("playground Fake Agent transport", () => {
  it("exposes the v2 thinking experience and completes a disabled tool turn without reasoning", async () => {
    const config = createPlaygroundAgentConfig("document-thinking-demo");
    if (typeof config !== "object" || !config.transport) {
      throw new Error("Expected the playground Agent config to expose a transport.");
    }
    const transport: AgentTransport = config.transport;
    const capabilities = await transport.negotiateCapabilities({
      supportedProtocolVersions: [1, 2],
      toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
    });
    expect(capabilities).toMatchObject({
      protocolVersion: 2,
      capabilities: {
        rawReasoning: true,
        thinking: {
          supportedModes: ["enabled", "disabled"],
          supportedEfforts: ["low", "high", "max"],
          defaultMode: "enabled",
          defaultEffort: "high",
        },
      },
    });

    const items: AgentStreamItem[] = [];
    const subscription = transport.subscribe(
      { documentRef: "document-thinking-demo" },
      {
        onItem(item) {
          items.push(parseAgentStreamItem(item));
        },
        onError() {},
        onCaughtUp() {},
      },
    );
    const execute = (command: AgentCommand) => transport.sendCommand(command);
    await execute({
      protocolVersion: 2,
      commandId: "create-thinking-demo",
      commandType: "conversation.create",
      documentRef: "document-thinking-demo",
      conversationId: "conversation-thinking-demo",
      payload: {},
    });
    await execute({
      protocolVersion: 2,
      commandId: "disable-thinking-demo",
      commandType: "conversation.settings.update",
      documentRef: "document-thinking-demo",
      conversationId: "conversation-thinking-demo",
      payload: { thinkingMode: "disabled", reasoningEffort: "max" },
    });
    await execute({
      protocolVersion: 2,
      commandId: "start-thinking-demo",
      commandType: "turn.start",
      documentRef: "document-thinking-demo",
      conversationId: "conversation-thinking-demo",
      payload: { content: "Inspect the workspace." },
    });

    const events = items.filter(
      (item): item is Extract<AgentStreamItem, { streamItemType: "event" }> =>
        item.streamItemType === "event",
    );
    expect(events.find((event) => event.eventType === "conversation.created")?.payload).toEqual({
      title: "新会话",
      settings: { thinkingMode: "enabled", reasoningEffort: "high" },
    });
    expect(
      events.find((event) => event.eventType === "conversation.settings_updated")?.payload,
    ).toEqual({ thinkingMode: "disabled", reasoningEffort: "max" });
    expect(
      events.some(
        (event) =>
          event.eventType === "content_block.completed" && event.payload.kind === "reasoning",
      ),
    ).toBe(false);
    const requested = events.find((event) => event.eventType === "tool_call.requested");
    expect(requested?.payload).toMatchObject({
      toolCall: {
        name: "workspace.get_summary",
        arguments: {},
      },
    });
    if (!requested || requested.eventType !== "tool_call.requested") {
      throw new Error("Expected tool_call.requested event for workspace.get_summary");
    }

    await execute({
      protocolVersion: 2,
      commandId: "submit-summary-result",
      commandType: "tool.result",
      documentRef: "document-thinking-demo",
      conversationId: "conversation-thinking-demo",
      payload: {
        turnId: requested.turnId,
        result: {
          toolCallId: requested.payload.toolCall.toolCallId,
          name: "workspace.get_summary",
          status: "noop",
          summary: "工作区包含 2 个节点，当前选择 0 个，含 PDF 底图（1587×1123，第 1 页，可见）。",
          data: {
            documentRevision: 3,
            snapshotRevision: 3,
            nodeCount: 2,
            selectedCount: 0,
            materialCount: 12,
            underlay: {
              kind: "pdf",
              width: 1587,
              height: 1123,
              page: 1,
              visible: true,
            },
          },
        },
      },
    });

    const completedEvents = items.filter(
      (item): item is Extract<AgentStreamItem, { streamItemType: "event" }> =>
        item.streamItemType === "event",
    );
    expect(completedEvents.map((event) => event.eventType)).toEqual(
      expect.arrayContaining([
        "tool_call.requested",
        "tool_call.completed",
        "content_block.completed",
        "turn.completed",
      ]),
    );
    const reply = completedEvents.find(
      (event) =>
        event.eventType === "content_block.completed" && event.payload.kind === "assistant",
    );
    expect(
      reply && reply.eventType === "content_block.completed" ? reply.payload.text : "",
    ).toContain("1587×1123");
    subscription.unsubscribe();
  });

  it("handles Chinese and English motion diagnostic questions with duplicate-name clarification", async () => {
    const config = createPlaygroundAgentConfig("document-motion-demo");
    if (typeof config !== "object" || !config.transport) {
      throw new Error("Expected the playground Agent config to expose a transport.");
    }
    const transport: AgentTransport = config.transport;
    const items: AgentStreamItem[] = [];
    const subscription = transport.subscribe(
      { documentRef: "document-motion-demo" },
      {
        onItem(item) {
          items.push(parseAgentStreamItem(item));
        },
        onError() {},
        onCaughtUp() {},
      },
    );
    const execute = (command: AgentCommand) => transport.sendCommand(command);
    await execute({
      protocolVersion: 2,
      commandId: "conv-create",
      commandType: "conversation.create",
      documentRef: "document-motion-demo",
      conversationId: "conv-motion",
      payload: {},
    });
    await execute({
      protocolVersion: 2,
      commandId: "turn-zh",
      commandType: "turn.start",
      documentRef: "document-motion-demo",
      conversationId: "conv-motion",
      payload: { content: "循环泵为什么不转？" },
    });

    const events = () =>
      items.filter(
        (item): item is Extract<AgentStreamItem, { streamItemType: "event" }> =>
          item.streamItemType === "event",
      );
    const firstReq = events().find((event) => event.eventType === "tool_call.requested");
    expect(firstReq?.payload).toMatchObject({
      toolCall: {
        name: "motion.inspect",
        arguments: { query: { name: "循环泵", nameMatch: "contains" } },
      },
    });
    if (!firstReq || firstReq.eventType !== "tool_call.requested") {
      throw new Error("Expected motion.inspect tool_call.requested event.");
    }

    await execute({
      protocolVersion: 2,
      commandId: "clarify-result",
      commandType: "tool.result",
      documentRef: "document-motion-demo",
      conversationId: "conv-motion",
      payload: {
        turnId: firstReq.turnId,
        result: {
          toolCallId: firstReq.payload.toolCall.toolCallId,
          name: "motion.inspect",
          status: "needs_clarification",
          summary: "找到 2 个符合条件的节点，请先确认目标对象。",
          data: {
            documentRevision: 1,
            candidates: [
              { candidateId: "candidate-1", targetId: "pump-1", label: "1. 循环泵 (pump-1)" },
              { candidateId: "candidate-2", targetId: "pump-2", label: "2. 循环泵 (pump-2)" },
            ],
          },
        },
      },
    });
    expect(events().some((event) => event.eventType === "tool_call.needs_clarification")).toBe(
      true,
    );

    const stale = await execute({
      protocolVersion: 2,
      commandId: "resolve-pump-stale",
      commandType: "tool.resolve_clarification",
      documentRef: "document-motion-demo",
      conversationId: "conv-motion",
      payload: {
        turnId: firstReq.turnId,
        toolCallId: firstReq.payload.toolCall.toolCallId,
        candidateId: "candidate-1",
        documentRevision: 99,
      },
    });
    expect(stale).toMatchObject({ status: "rejected" });

    await execute({
      protocolVersion: 2,
      commandId: "resolve-pump",
      commandType: "tool.resolve_clarification",
      documentRef: "document-motion-demo",
      conversationId: "conv-motion",
      payload: {
        turnId: firstReq.turnId,
        toolCallId: firstReq.payload.toolCall.toolCallId,
        candidateId: "candidate-1",
        documentRevision: 1,
      },
    });

    const secondRequests = events().filter((event) => event.eventType === "tool_call.requested");
    const secondReq = secondRequests[secondRequests.length - 1];
    expect(secondReq?.payload).toMatchObject({
      toolCall: {
        name: "motion.inspect",
        arguments: { targetId: "pump-1" },
      },
    });
    if (!secondReq || secondReq.eventType !== "tool_call.requested") {
      throw new Error("Expected follow-up motion.inspect tool_call.requested event.");
    }

    await execute({
      protocolVersion: 2,
      commandId: "inspect-done",
      commandType: "tool.result",
      documentRef: "document-motion-demo",
      conversationId: "conv-motion",
      payload: {
        turnId: secondReq.turnId,
        result: {
          toolCallId: secondReq.payload.toolCall.toolCallId,
          name: "motion.inspect",
          status: "noop",
          summary: "已解析目标 循环泵 (pump-1)：缺转速。",
          data: {
            documentRevision: 1,
            resolvedTarget: {
              id: "pump-1",
              name: "循环泵",
              type: "pump",
              visible: true,
              materialType: "pump",
            },
            parts: [{ kind: "body", available: true, source: "builtin" }],
            effectiveSources: { ownerDevice: null, inputs: [] },
            rules: [],
            diagnostics: {
              available: true,
              source: "live",
              mode: "full",
              paused: false,
              activeEffects: [],
              redactedInputCount: 0,
              styles: [],
              reasons: [
                {
                  code: "missing_speed",
                  severity: "warning",
                  message: "运行反馈已命中，但转速输入为空。",
                },
              ],
              suggestions: [
                {
                  code: "check_speed_binding",
                  message: "请检查转速字段绑定与数据来源。",
                },
              ],
            },
          },
        },
      },
    });

    const replies = events().filter(
      (event) =>
        event.eventType === "content_block.completed" && event.payload.kind === "assistant",
    );
    const reply = replies[replies.length - 1];
    const replyText =
      reply && reply.eventType === "content_block.completed" ? reply.payload.text : "";
    expect(replyText).toContain("循环泵 (pump-1)");
    expect(replyText).toContain("运行反馈已命中，但转速输入为空。");
    expect(replyText).toContain("请检查转速字段绑定与数据来源。");

    await execute({
      protocolVersion: 2,
      commandId: "turn-en",
      commandType: "turn.start",
      documentRef: "document-motion-demo",
      conversationId: "conv-motion",
      payload: { content: "Why is pump not rotating?" },
    });
    const enRequests = events().filter((event) => event.eventType === "tool_call.requested");
    const enReq = enRequests[enRequests.length - 1];
    expect(enReq?.payload).toMatchObject({
      toolCall: {
        name: "motion.inspect",
        arguments: { query: { name: "pump", nameMatch: "contains" } },
      },
    });

    subscription.unsubscribe();
  });

  it("routes audit prompts to motion.audit and formats measured vs estimated evidence clearly", async () => {
    const config = createPlaygroundAgentConfig("document-audit-demo");
    if (typeof config !== "object" || !config.transport) {
      throw new Error("Expected the playground Agent config to expose a transport.");
    }
    const transport: AgentTransport = config.transport;
    const items: AgentStreamItem[] = [];
    const subscription = transport.subscribe(
      { documentRef: "document-audit-demo" },
      {
        onItem(item) {
          items.push(parseAgentStreamItem(item));
        },
        onError() {},
        onCaughtUp() {},
      },
    );
    const execute = (command: AgentCommand) => transport.sendCommand(command);
    await execute({
      protocolVersion: 2,
      commandId: "audit-conv",
      commandType: "conversation.create",
      documentRef: "document-audit-demo",
      conversationId: "conv-audit",
      payload: {},
    });
    await execute({
      protocolVersion: 2,
      commandId: "audit-turn",
      commandType: "turn.start",
      documentRef: "document-audit-demo",
      conversationId: "conv-audit",
      payload: { content: "请检查工程风险、覆盖冲突、缺资源和性能风险" },
    });

    const events = () =>
      items.filter(
        (item): item is Extract<AgentStreamItem, { streamItemType: "event" }> =>
          item.streamItemType === "event",
      );
    const req = events().find((event) => event.eventType === "tool_call.requested");
    expect(req?.payload).toMatchObject({
      toolCall: { name: "motion.audit", arguments: {} },
    });
    if (!req || req.eventType !== "tool_call.requested") {
      throw new Error("Expected motion.audit tool_call.requested event.");
    }

    await execute({
      protocolVersion: 2,
      commandId: "audit-result-est",
      commandType: "tool.result",
      documentRef: "document-audit-demo",
      conversationId: "conv-audit",
      payload: {
        turnId: req.turnId,
        result: {
          toolCallId: req.payload.toolCall.toolCallId,
          name: "motion.audit",
          status: "noop",
          summary: "审计完成（估计）。",
          data: {
            documentRevision: 2,
            scope: { limit: 100, totalFindings: 1, truncated: false },
            summaryCounts: {
              total: 1,
              error: 1,
              warning: 0,
              affectedNodeCount: 1,
              byCategory: {
                conflict: 0,
                binding: 0,
                static_alternative: 0,
                package_resource: 1,
                performance: 0,
                safety: 0,
                sequence: 0,
                target: 0,
                illustration: 0,
                fallback: 0,
              },
            },
            affectedNodes: [
              {
                nodeId: "pump-1",
                nodeName: "循环泵A",
                nodeType: "pump",
                errorCount: 1,
                warningCount: 0,
                categories: ["package_resource"],
                ruleKeys: [],
              },
            ],
            findings: [],
            manager: {
              totalRules: 3,
              enabledRules: 3,
              activeRules: 0,
              disabledRules: 0,
              pendingRules: 1,
              errorRules: 1,
              byKind: {
                rotation: 1,
                styles: 1,
                rangeFill: 0,
                mechanical: 0,
                transform: 0,
                emphasis: 1,
                travel: 0,
                trace: 0,
                events: 0,
                custom: 0,
                flow: 0,
              },
              flaggedRows: [],
            },
            publishCheck: {
              canPublish: false,
              policyModified: false,
              activeRuleBudget: 100,
              errorCount: 1,
              warningCount: 0,
              countsByCode: {
                sequence: 0,
                invalid: 0,
                calculation: 0,
                target: 1,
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
              readyForExport: false,
              missingResourceCount: 1,
              missingPartCount: 0,
              missingExtensionCount: 0,
              safetyIssueCount: 0,
              estimatedPayloadBytes: 1024,
              packageLimitBytes: 33554432,
              sizeIsEstimate: true,
              preflightItems: [],
            },
            performance: {
              evidenceBasis: "estimated",
              isEstimate: true,
              hasMeasuredFrameTime: false,
              complianceStatus: "unverified_estimate",
              disclaimer: "无帧耗时实测数据：仅估计。",
              measuredMetrics: null,
              staticLoad: {
                nodeCount: 2,
                totalRuleCount: 3,
                enabledRuleCount: 3,
                activeRuleBudget: 100,
                estimatedActiveMotionCount: 3,
                blinkCount: 1,
                heavyEffectCount: 1,
                budgetExceeded: false,
              },
              hotspotNodeIds: ["pump-1"],
            },
            bindingDiagnostics: [],
            privacy: {
              credentialsIncluded: false,
              rawValuesRedacted: true,
              redactedInputCount: 0,
              authorizedInputCount: 0,
            },
            readOnlyAudit: {
              mutatedDocument: false,
              modifiedPublishPolicy: false,
              repairRequiresWriteTool: true,
            },
          },
        },
      },
    });

    const estReply = events().find(
      (event) =>
        event.eventType === "content_block.completed" && event.payload.kind === "assistant",
    );
    const estText =
      estReply && estReply.eventType === "content_block.completed" ? estReply.payload.text : "";
    expect(estText).toContain("估计");
    expect(estText).toContain("循环泵A (pump-1)");
    expect(estText).toContain("未修改文档或发布策略");

    subscription.unsubscribe();
  });
});
