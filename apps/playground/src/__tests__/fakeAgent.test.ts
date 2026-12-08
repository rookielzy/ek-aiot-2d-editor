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
});
