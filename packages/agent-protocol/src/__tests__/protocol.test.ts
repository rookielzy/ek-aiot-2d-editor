import { describe, expect, it } from "vitest";

import {
  AGENT_PROTOCOL_VERSION,
  AGENT_TOOL_CATALOG_VERSION,
  parseAgentCapabilities,
  parseAgentCommand,
  parseAgentCommandAcceptance,
  parseAgentEventSubscriptionRequest,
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
        kind: "reasoning",
        text: "先确认标题节点。",
      },
    } as const;

    expect(parseAgentStreamItem(event)).toEqual(event);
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
