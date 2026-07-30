import { describe, expect, it } from "vitest";

import {
  AGENT_PROTOCOL_VERSION,
  AGENT_TOOL_CATALOG_VERSION,
  parseAgentCapabilities,
  parseAgentCommand,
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
      payload: {
        blockId: "block-1",
        kind: "reasoning",
        text: "先确认标题节点。",
      },
    } as const;

    expect(parseAgentStreamItem(event)).toEqual(event);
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
