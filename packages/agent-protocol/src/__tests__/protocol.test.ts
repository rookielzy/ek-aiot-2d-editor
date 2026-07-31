import { describe, expect, it } from "vitest";

import {
  AGENT_PROTOCOL_VERSION,
  AGENT_TOOL_CATALOG_VERSION,
  parseAgentCapabilities,
  parseAgentCommand,
  parseAgentCommandAcceptance,
  parseAgentEventSubscriptionRequest,
  parseAgentPlanToolCall,
  parseAgentStreamItem,
} from "../index";

describe("Agent protocol v1", () => {
  it("accepts a compatible raw-reasoning capability declaration", () => {
    expect(
      parseAgentCapabilities({
        protocolVersion: AGENT_PROTOCOL_VERSION,
        toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
        capabilities: { rawReasoning: true },
      }),
    ).toEqual({
      protocolVersion: 1,
      toolCatalogVersion: 1,
      capabilities: { rawReasoning: true },
    });
  });

  it.each([
    {
      protocolVersion: 2,
      toolCatalogVersion: 1,
      capabilities: { rawReasoning: true },
    },
    {
      protocolVersion: 1,
      toolCatalogVersion: 1,
      capabilities: { rawReasoning: false },
    },
    {
      protocolVersion: 1,
      toolCatalogVersion: 1,
      capabilities: { rawReasoning: true },
      model: "deepseek-v4-pro",
    },
  ])("rejects an incompatible capability declaration", (capabilities) => {
    expect(() => parseAgentCapabilities(capabilities)).toThrowError(/Agent capabilities/);
  });

  it("accepts a versioned send-message command", () => {
    const command = {
      protocolVersion: 1,
      commandId: "command-1",
      commandType: "turn.start",
      documentRef: "document-1",
      conversationId: "conversation-1",
      payload: { content: "把标题改成设备总览" },
    } as const;

    expect(parseAgentCommand(command)).toEqual(command);
  });

  it.each([
    {
      commandType: "turn.steer",
      payload: { turnId: "turn-1", content: "改成只移动标题" },
    },
    {
      commandType: "turn.stop",
      payload: { turnId: "turn-1" },
    },
    {
      commandType: "turn.stop_and_start",
      payload: { turnId: "turn-1", content: "创建一个独立的新布局" },
    },
  ])("accepts the $commandType turn control command", ({ commandType, payload }) => {
    const command = {
      protocolVersion: 1,
      commandId: `command-${commandType}`,
      commandType,
      documentRef: "document-1",
      conversationId: "conversation-1",
      payload,
    };

    expect(parseAgentCommand(command)).toEqual(command);
  });

  it.each([
    {
      eventType: "steering_message.created",
      payload: { messageId: "message-steer-1", content: "不要改颜色" },
    },
    { eventType: "turn.stop_requested", payload: { status: "stopping" } },
    { eventType: "turn.stopped", payload: { status: "stopped" } },
    { eventType: "turn.waiting", payload: { status: "awaiting_approval" } },
    { eventType: "turn.waiting", payload: { status: "awaiting_clarification" } },
  ])("accepts the $eventType turn control event", ({ eventType, payload }) => {
    const event = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: `event-${eventType}-${JSON.stringify(payload)}`,
      cursor: "cursor-1",
      eventType,
      documentRef: "document-1",
      conversationId: "conversation-1",
      turnId: "turn-1",
      occurredAt: "2026-07-30T08:00:00.000Z",
      causationId: "command-1",
      correlationId: "turn-1",
      payload,
    };

    expect(parseAgentStreamItem(event)).toEqual(event);
  });

  it("rejects a turn control command without its target turn", () => {
    expect(() =>
      parseAgentCommand({
        protocolVersion: 1,
        commandId: "command-stop-1",
        commandType: "turn.stop",
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload: {},
      }),
    ).toThrowError(/Agent command/);
  });

  it("accepts a bounded continuation budget for the same turn and execution batch", () => {
    const command = {
      protocolVersion: 1,
      commandId: "command-continue-1",
      commandType: "turn.continue",
      documentRef: "document-1",
      conversationId: "conversation-1",
      payload: {
        turnId: "turn-1",
        batchId: "batch-1",
        budget: { modelContinuations: 24, toolCalls: 60, runtimeMs: 600_000 },
      },
    } as const;

    expect(parseAgentCommand(command)).toEqual(command);
    expect(() =>
      parseAgentCommand({
        ...command,
        payload: {
          ...command.payload,
          budget: { ...command.payload.budget, modelContinuations: 25 },
        },
      }),
    ).toThrowError(/Agent command/);
  });

  it.each([
    {
      toolCallId: "plan-call-1",
      name: "plan.replace",
      arguments: {
        steps: [
          { stepId: "inspect", title: "检查画布", status: "completed" },
          { stepId: "arrange", title: "整理布局", status: "in_progress" },
        ],
      },
    },
    {
      toolCallId: "plan-call-2",
      name: "plan.update_step",
      arguments: { stepId: "arrange", status: "skipped" },
    },
  ] as const)("accepts the $name server orchestration tool", (toolCall) => {
    expect(parseAgentPlanToolCall(toolCall)).toEqual(toolCall);
  });

  it("rejects undeclared plan tool arguments", () => {
    expect(() =>
      parseAgentPlanToolCall({
        toolCallId: "plan-call-invalid",
        name: "plan.update_step",
        arguments: { stepId: "arrange", status: "completed", hidden: true },
      }),
    ).toThrowError(/Agent plan tool call/);
  });

  it.each([
    {
      eventType: "plan.created",
      payload: {
        planId: "turn-1:plan",
        version: 1,
        change: "created",
        steps: [{ stepId: "inspect", title: "检查画布", status: "in_progress" }],
      },
    },
    {
      eventType: "plan.updated",
      payload: {
        planId: "turn-1:plan",
        version: 2,
        previousVersion: 1,
        change: "step_updated",
        steps: [{ stepId: "inspect", title: "检查画布", status: "completed" }],
      },
    },
  ] as const)("accepts the $eventType plan version event", ({ eventType, payload }) => {
    const event = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: `event-${eventType}`,
      cursor: "postgres:8",
      eventType,
      documentRef: "document-1",
      conversationId: "conversation-1",
      turnId: "turn-1",
      batchId: "batch-1",
      occurredAt: "2026-07-30T08:00:00.000Z",
      causationId: "plan-call-1",
      correlationId: "turn-1",
      payload,
    };

    expect(parseAgentStreamItem(event)).toEqual(event);
  });

  it("requires exhausted budget details when a turn awaits continuation", () => {
    const event = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: "event-budget-waiting",
      cursor: "postgres:9",
      eventType: "turn.waiting",
      documentRef: "document-1",
      conversationId: "conversation-1",
      turnId: "turn-1",
      batchId: "batch-1",
      occurredAt: "2026-07-30T08:00:00.000Z",
      causationId: "turn-1",
      correlationId: "turn-1",
      payload: {
        status: "awaiting_continue",
        budget: { exhausted: "tool_calls", used: 60, limit: 60 },
        continueBudget: { modelContinuations: 12, toolCalls: 30, runtimeMs: 300_000 },
        summary: "已完成画布检查和 59 个布局步骤。",
      },
    } as const;

    expect(parseAgentStreamItem(event)).toEqual(event);
    expect(() =>
      parseAgentStreamItem({ ...event, payload: { status: "awaiting_continue" } }),
    ).toThrowError(/Agent stream item/);
  });

  it("accepts a durable continuation event with the granted budget", () => {
    const event = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: "event-turn-continued",
      cursor: "postgres:10",
      eventType: "turn.continued",
      documentRef: "document-1",
      conversationId: "conversation-1",
      turnId: "turn-1",
      batchId: "batch-1",
      occurredAt: "2026-07-30T08:01:00.000Z",
      causationId: "command-continue-1",
      correlationId: "turn-1",
      payload: {
        status: "queued",
        budget: { modelContinuations: 12, toolCalls: 30, runtimeMs: 300_000 },
      },
    } as const;

    expect(parseAgentStreamItem(event)).toEqual(event);
  });

  it("accepts the durable command and event that create an Agent conversation", () => {
    const command = {
      protocolVersion: 1,
      commandId: "command-create-1",
      commandType: "conversation.create",
      documentRef: "document-1",
      conversationId: "conversation-default",
      payload: {},
    } as const;
    const event = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: "event-create-1",
      cursor: "1",
      eventType: "conversation.created",
      documentRef: "document-1",
      conversationId: "conversation-default",
      occurredAt: "2026-07-30T08:00:00.000Z",
      causationId: "command-create-1",
      correlationId: "conversation-default",
      payload: { title: "新会话" },
    } as const;

    expect(parseAgentCommand(command)).toEqual(command);
    expect(parseAgentStreamItem(event)).toEqual(event);
  });

  it.each([
    ["conversation.select", {}],
    ["conversation.rename", { title: "冷站布局" }],
    ["conversation.archive", {}],
    ["conversation.restore", {}],
    ["conversation.delete", {}],
  ] as const)("accepts the %s management command", (commandType, payload) => {
    const command = {
      protocolVersion: 1,
      commandId: `command-${commandType}`,
      commandType,
      documentRef: "document-1",
      conversationId: "conversation-1",
      payload,
    };

    expect(parseAgentCommand(command)).toEqual(command);
  });

  it.each([
    ["conversation.title_updated", { title: "冷站布局" }],
    ["conversation.selected", {}],
    ["conversation.archived", {}],
    ["conversation.restored", {}],
    ["conversation.deleted", {}],
  ] as const)("accepts the %s projection event", (eventType, payload) => {
    const event = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: `event-${eventType}`,
      cursor: "postgres:2",
      eventType,
      documentRef: "document-1",
      conversationId: "conversation-1",
      occurredAt: "2026-07-30T08:00:00.000Z",
      causationId: "command-1",
      correlationId: "conversation-1",
      payload,
    };

    expect(parseAgentStreamItem(event)).toEqual(event);
  });

  it("rejects blank manual conversation titles", () => {
    expect(() =>
      parseAgentCommand({
        protocolVersion: 1,
        commandId: "command-rename-1",
        commandType: "conversation.rename",
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload: { title: "" },
      }),
    ).toThrowError(/Agent command/);
  });

  it("rejects whitespace-only user messages", () => {
    expect(() =>
      parseAgentCommand({
        protocolVersion: 1,
        commandId: "command-turn-blank",
        commandType: "turn.start",
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload: { content: "   " },
      }),
    ).toThrowError(/Agent command/);
  });

  it("rejects unknown command fields", () => {
    expect(() =>
      parseAgentCommand({
        protocolVersion: 1,
        commandId: "command-1",
        commandType: "turn.start",
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload: { content: "移动节点", arbitraryPatch: [] },
      }),
    ).toThrowError(/Agent command/);
  });

  it("validates durable command results and keeps subscription cursors opaque", () => {
    expect(
      parseAgentCommandAcceptance({
        status: "duplicate",
        commandId: "command-1",
        outcome: "accepted",
        conversationId: "conversation-default",
        turnId: "turn-1",
        messageId: "message-1",
      }),
    ).toMatchObject({ status: "duplicate", turnId: "turn-1" });
    expect(
      parseAgentEventSubscriptionRequest({
        documentRef: "document-1",
        afterCursor: "postgres:42",
      }),
    ).toEqual({ documentRef: "document-1", afterCursor: "postgres:42" });
  });

  it("accepts a persistent event with a closed payload", () => {
    const event = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: "event-1",
      cursor: "cursor-1",
      eventType: "content_block.completed",
      documentRef: "document-1",
      conversationId: "conversation-1",
      turnId: "turn-1",
      occurredAt: "2026-07-30T08:00:00.000Z",
      causationId: "command-1",
      correlationId: "turn-1",
      payload: {
        blockId: "block-1",
        attemptId: "attempt-1",
        kind: "reasoning",
        text: "先确认标题节点。",
      },
    } as const;

    expect(parseAgentStreamItem(event)).toEqual(event);
  });

  it("accepts a live content delta without a persistent cursor", () => {
    const delta = {
      streamItemType: "content_delta",
      protocolVersion: 1,
      documentRef: "document-1",
      conversationId: "conversation-1",
      turnId: "turn-1",
      blockId: "block-1",
      attemptId: "attempt-1",
      kind: "reasoning",
      offset: 4,
      text: "标题。",
    } as const;

    expect(parseAgentStreamItem(delta)).toEqual(delta);
    expect(() => parseAgentStreamItem({ ...delta, offset: -1 })).toThrowError(/Agent stream item/);
    expect(() => parseAgentStreamItem({ ...delta, cursor: "postgres:4" })).toThrowError(
      /Agent stream item/,
    );
  });

  it("accepts an active content snapshot with complete current text", () => {
    const snapshot = {
      streamItemType: "active_content_snapshot",
      protocolVersion: 1,
      documentRef: "document-1",
      blocks: [
        {
          conversationId: "conversation-1",
          turnId: "turn-1",
          blockId: "block-1",
          attemptId: "attempt-1",
          kind: "assistant",
          text: "正在生成回复",
        },
      ],
    } as const;

    expect(parseAgentStreamItem(snapshot)).toEqual(snapshot);
  });

  it("accepts a durable turn started event and requires its turn identity", () => {
    const event = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: "event-turn-started-1",
      cursor: "cursor-2",
      eventType: "turn.started",
      documentRef: "document-1",
      conversationId: "conversation-1",
      turnId: "turn-1",
      occurredAt: "2026-07-30T08:00:01.000Z",
      causationId: "turn-1",
      correlationId: "turn-1",
      payload: { status: "running" },
    } as const;

    expect(parseAgentStreamItem(event)).toEqual(event);
    const { turnId, ...withoutTurnId } = event;
    expect(turnId).toBe("turn-1");
    expect(() => parseAgentStreamItem(withoutTurnId)).toThrowError(/Agent stream item/);
  });

  it("accepts a durable completed turn event with a closed payload", () => {
    const event = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: "event-turn-completed-1",
      cursor: "cursor-3",
      eventType: "turn.completed",
      documentRef: "document-1",
      conversationId: "conversation-1",
      turnId: "turn-1",
      occurredAt: "2026-07-30T08:00:02.000Z",
      causationId: "turn-1",
      correlationId: "turn-1",
      payload: { status: "completed" },
    } as const;

    expect(parseAgentStreamItem(event)).toEqual(event);
    expect(() =>
      parseAgentStreamItem({ ...event, payload: { status: "completed", hidden: true } }),
    ).toThrowError(/Agent stream item/);
  });

  it("accepts a durable failed turn event with a public error", () => {
    const event = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: "event-turn-failed-1",
      cursor: "cursor-4",
      eventType: "turn.failed",
      documentRef: "document-1",
      conversationId: "conversation-1",
      turnId: "turn-1",
      occurredAt: "2026-07-30T08:00:02.000Z",
      causationId: "turn-1",
      correlationId: "turn-1",
      payload: {
        status: "failed",
        error: { code: "model_rejected", message: "模型无法处理该请求。" },
      },
    } as const;

    expect(parseAgentStreamItem(event)).toEqual(event);
    expect(() => parseAgentStreamItem({ ...event, payload: { status: "failed" } })).toThrowError(
      /Agent stream item/,
    );
  });

  it("rejects a persistent event without correlation metadata", () => {
    expect(() =>
      parseAgentStreamItem({
        streamItemType: "event",
        protocolVersion: 1,
        eventId: "event-1",
        cursor: "cursor-1",
        eventType: "conversation.created",
        documentRef: "document-1",
        conversationId: "conversation-1",
        occurredAt: "2026-07-30T08:00:00.000Z",
        payload: {},
      }),
    ).toThrowError(/Agent stream item/);
  });

  it("rejects an unknown critical event instead of silently ignoring it", () => {
    expect(() =>
      parseAgentStreamItem({
        streamItemType: "event",
        protocolVersion: 1,
        eventId: "event-1",
        cursor: "cursor-1",
        eventType: "server.secret_event",
        documentRef: "document-1",
        conversationId: "conversation-1",
        occurredAt: "2026-07-30T08:00:00.000Z",
        payload: {},
      }),
    ).toThrowError(/Agent stream item/);
  });
});
