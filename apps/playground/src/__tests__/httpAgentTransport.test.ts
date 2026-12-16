import { describe, expect, it, vi } from "vitest";

import { AGENT_TOOL_CATALOG_VERSION, type AgentEventSubscriber } from "@ek-aiot/agent-protocol";
import { EditorSchemaVersion, createEmptyDataSources } from "@ek-aiot/2d-editor-core";

import { createHttpAgentConfig, createHttpAgentTransport } from "../httpAgentTransport";

const capabilities = {
  protocolVersion: 1,
  toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
  capabilities: { rawReasoning: true },
} as const;

describe("HTTP/SSE Agent transport", () => {
  it("negotiates capabilities and posts a protocol command", async () => {
    const fetchImplementation = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(capabilities))
      .mockResolvedValueOnce(
        Response.json(
          {
            status: "accepted",
            commandId: "command-create-1",
            outcome: "accepted",
            conversationId: "conversation-default",
          },
          { status: 202 },
        ),
      );
    const transport = createHttpAgentTransport({
      baseUrl: "http://agent.example/v1",
      fetch: fetchImplementation,
    });

    await expect(
      transport.negotiateCapabilities({
        supportedProtocolVersions: [1, 2],
        toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
      }),
    ).resolves.toEqual(capabilities);
    await expect(
      transport.sendCommand({
        protocolVersion: 1,
        commandId: "command-create-1",
        commandType: "conversation.create",
        documentRef: "document-1",
        conversationId: "conversation-default",
        payload: {},
      }),
    ).resolves.toMatchObject({ status: "accepted", commandId: "command-create-1" });

    expect(fetchImplementation).toHaveBeenNthCalledWith(
      1,
      "http://agent.example/v1/capabilities",
      expect.objectContaining({ headers: { accept: "application/json" } }),
    );
    expect(fetchImplementation).toHaveBeenNthCalledWith(
      2,
      "http://agent.example/v1/commands",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("decodes chunked SSE replay after the requested cursor", async () => {
    const event = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: "event-2",
      cursor: "postgres:2",
      eventType: "user_message.created",
      documentRef: "document-1",
      conversationId: "conversation-default",
      turnId: "turn-1",
      occurredAt: "2026-07-30T08:00:00.000Z",
      causationId: "command-turn-1",
      correlationId: "turn-1",
      payload: { messageId: "message-1", content: "恢复这条消息" },
    } as const;
    const frame = `id: postgres:2\nevent: agent-stream-item\ndata: ${JSON.stringify(event)}\n\nevent: agent-caught-up\ndata: {}\n\n`;
    const bytes = new TextEncoder().encode(frame);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, 17));
        controller.enqueue(bytes.slice(17));
        controller.close();
      },
    });
    const fetchImplementation = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(body, {
        headers: { "content-type": "text/event-stream" },
      }),
    );
    const transport = createHttpAgentTransport({
      baseUrl: "http://agent.example/v1/",
      fetch: fetchImplementation,
    });
    const subscriber: AgentEventSubscriber = {
      onItem: vi.fn(),
      onError: vi.fn(),
      onCaughtUp: vi.fn(),
    };

    const subscription = transport.subscribe(
      { documentRef: "document-1", afterCursor: "postgres:1" },
      subscriber,
    );
    await vi.waitFor(() => expect(subscriber.onItem).toHaveBeenCalledWith(event));
    expect(subscriber.onCaughtUp).toHaveBeenCalledOnce();

    expect(fetchImplementation).toHaveBeenCalledWith(
      "http://agent.example/v1/events?documentRef=document-1&afterCursor=postgres%3A1",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(subscriber.onError).not.toHaveBeenCalled();
    subscription.unsubscribe();
  });

  it("reconnects an ended SSE stream from the latest durable cursor", async () => {
    const durableEvent = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: "event-2",
      cursor: "postgres:2",
      eventType: "turn.started",
      documentRef: "document-1",
      conversationId: "conversation-default",
      turnId: "turn-1",
      occurredAt: "2026-07-30T08:00:00.000Z",
      causationId: "turn-1",
      correlationId: "turn-1",
      payload: { status: "running" },
    } as const;
    const snapshot = {
      streamItemType: "active_content_snapshot",
      protocolVersion: 1,
      documentRef: "document-1",
      blocks: [
        {
          conversationId: "conversation-default",
          turnId: "turn-1",
          blockId: "turn-1:assistant",
          attemptId: "attempt-2",
          kind: "assistant",
          text: "恢复后的内容",
        },
      ],
    } as const;
    const responseFor = (frame: string): Response =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode(frame));
            controller.close();
          },
        }),
        { headers: { "content-type": "text/event-stream" } },
      );
    const fetchImplementation = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        responseFor(
          `event: agent-stream-item\ndata: ${JSON.stringify(durableEvent)}\n\nevent: agent-caught-up\ndata: {}\n\n`,
        ),
      )
      .mockResolvedValueOnce(
        responseFor(
          `event: agent-stream-item\ndata: ${JSON.stringify(snapshot)}\n\nevent: agent-caught-up\ndata: {}\n\n`,
        ),
      );
    const transport = createHttpAgentTransport({
      baseUrl: "http://agent.example/v1",
      fetch: fetchImplementation,
      reconnectDelayMs: 0,
    });
    const subscriber: AgentEventSubscriber = {
      onItem: vi.fn(),
      onError: vi.fn(),
      onCaughtUp: vi.fn(),
    };

    const subscription = transport.subscribe({ documentRef: "document-1" }, subscriber);
    await vi.waitFor(() => expect(subscriber.onItem).toHaveBeenCalledWith(snapshot));
    expect(fetchImplementation).toHaveBeenNthCalledWith(
      2,
      "http://agent.example/v1/events?documentRef=document-1&afterCursor=postgres%3A2",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(subscriber.onError).not.toHaveBeenCalled();
    subscription.unsubscribe();
  });

  it("returns the mutated revision from createHttpAgentConfig commitAgentDocument", async () => {
    const config = createHttpAgentConfig("playground-document-main", "/api/agent/v1");
    const commit = await config.documentCommitAdapter?.commitAgentDocument({
      documentRef: "playground-document-main",
      toolCallId: "tool-call-1",
      batchId: "batch-1",
      fencingToken: 1,
      expectedRevision: 2,
      beforeRevision: 2,
      afterRevision: 3,
      document: {
        schemaVersion: EditorSchemaVersion,
        canvas: {
          sizeMode: "fixed",
          fixedSize: { width: 1920, height: 1080 },
          backgroundColor: "#ffffff",
          grid: {
            enabled: true,
            size: 20,
            color: "#e2e8f0",
            opacity: 1,
            strokeWidth: 1,
          },
        },
        nodes: [],
        topologicalConnections: [],
        dataSources: createEmptyDataSources(),
      },
    });
    expect(commit).toEqual({
      commitId: "reference-commit-playground-document-main-tool-call-1",
      revision: 3,
    });
  });

  it("claims an unclaimed document on initial 404 event subscription and retries SSE", async () => {
    const v2Capabilities = {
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
    } as const;
    const createdEvent = {
      streamItemType: "event",
      protocolVersion: 2,
      eventId: "event-1",
      cursor: "postgres:1",
      eventType: "conversation.created",
      documentRef: "document-new",
      conversationId: "conv-1",
      occurredAt: "2026-12-15T02:30:00.000Z",
      causationId: "cmd-1",
      correlationId: "conv-1",
      payload: {
        title: "新会话",
        settings: { thinkingMode: "enabled", reasoningEffort: "high" },
      },
    } as const;
    const ids = ["cmd-1", "conv-1"];
    const fetchImplementation = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(v2Capabilities))
      .mockResolvedValueOnce(
        Response.json({ error: "Agent resource is unavailable." }, { status: 404 }),
      )
      .mockResolvedValueOnce(
        Response.json(
          {
            status: "accepted",
            commandId: "cmd-1",
            outcome: "accepted",
            conversationId: "conv-1",
          },
          { status: 202 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(
                new TextEncoder().encode(
                  `id: postgres:1\nevent: agent-stream-item\ndata: ${JSON.stringify(createdEvent)}\n\nevent: agent-caught-up\ndata: {}\n\n`,
                ),
              );
              controller.close();
            },
          }),
          { headers: { "content-type": "text/event-stream" } },
        ),
      );
    const transport = createHttpAgentTransport({
      baseUrl: "http://agent.example/v1",
      fetch: fetchImplementation,
      reconnectDelayMs: 1000,
      createId: () => ids.shift() ?? "unexpected-id",
    });

    await transport.negotiateCapabilities({
      supportedProtocolVersions: [1, 2],
      toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
    });
    const subscriber: AgentEventSubscriber = {
      onItem: vi.fn(),
      onError: vi.fn(),
      onCaughtUp: vi.fn(),
    };

    const subscription = transport.subscribe({ documentRef: "document-new" }, subscriber);
    await vi.waitFor(() => expect(subscriber.onCaughtUp).toHaveBeenCalledOnce());
    expect(subscriber.onItem).toHaveBeenCalledWith(createdEvent);
    expect(subscriber.onError).not.toHaveBeenCalled();
    expect(fetchImplementation).toHaveBeenNthCalledWith(
      3,
      "http://agent.example/v1/commands",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          protocolVersion: 2,
          commandId: "cmd-1",
          commandType: "conversation.create",
          documentRef: "document-new",
          conversationId: "conv-1",
          payload: {},
        }),
      }),
    );
    subscription.unsubscribe();
  });

  it("reports a fatal error when claiming a 404 document is denied by another owner", async () => {
    const fetchImplementation = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({ error: "Agent resource is unavailable." }, { status: 404 }),
      )
      .mockResolvedValueOnce(
        Response.json({ error: "Agent resource is unavailable." }, { status: 404 }),
      );
    const transport = createHttpAgentTransport({
      baseUrl: "http://agent.example/v1",
      fetch: fetchImplementation,
      createId: () => "id-1",
    });
    const subscriber: AgentEventSubscriber = {
      onItem: vi.fn(),
      onError: vi.fn(),
      onCaughtUp: vi.fn(),
    };

    const subscription = transport.subscribe({ documentRef: "document-other" }, subscriber);
    await vi.waitFor(() => expect(subscriber.onError).toHaveBeenCalledOnce());
    expect(fetchImplementation).toHaveBeenCalledTimes(2);
    subscription.unsubscribe();
  });

  it("does not attempt to claim a document when a cursor-resumed subscription returns 404", async () => {
    const fetchImplementation = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({ error: "Agent resource is unavailable." }, { status: 404 }),
      );
    const transport = createHttpAgentTransport({
      baseUrl: "http://agent.example/v1",
      fetch: fetchImplementation,
    });
    const subscriber: AgentEventSubscriber = {
      onItem: vi.fn(),
      onError: vi.fn(),
      onCaughtUp: vi.fn(),
    };

    const subscription = transport.subscribe(
      { documentRef: "document-expired", afterCursor: "postgres:5" },
      subscriber,
    );
    await vi.waitFor(() => expect(subscriber.onError).toHaveBeenCalledOnce());
    expect(fetchImplementation).toHaveBeenCalledTimes(1);
    subscription.unsubscribe();
  });
});
