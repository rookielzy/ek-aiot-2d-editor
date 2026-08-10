import { nextTick } from "vue";
import { describe, expect, it, vi } from "vitest";

import {
  AGENT_PROTOCOL_VERSION,
  AGENT_TOOL_CATALOG_VERSION,
  type AgentCapabilities,
  type AgentCommand,
  type AgentEventSubscriber,
  type AgentEventSubscriptionRequest,
  type AgentTransport,
} from "@ek-aiot/agent-protocol";

import { createEditorAgentRuntime, type EditorAgentConfig } from "../app/agent";

const capabilities: AgentCapabilities = {
  protocolVersion: AGENT_PROTOCOL_VERSION,
  toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
  capabilities: { rawReasoning: true },
};

class FakeAgentTransport implements AgentTransport {
  readonly commands: AgentCommand[] = [];
  readonly unsubscribe = vi.fn();
  subscriber?: AgentEventSubscriber;

  async negotiateCapabilities(): Promise<AgentCapabilities> {
    return capabilities;
  }

  async sendCommand(command: AgentCommand) {
    this.commands.push(command);
    return { status: "accepted" as const, conversationId: command.conversationId };
  }

  subscribe(_request: AgentEventSubscriptionRequest, subscriber: AgentEventSubscriber) {
    this.subscriber = subscriber;
    subscriber.onCaughtUp?.();
    return { unsubscribe: this.unsubscribe };
  }
}

function createConfig(transport: AgentTransport): EditorAgentConfig {
  return {
    documentRef: "document-vue-adapter",
    transport,
    serverCapabilities: capabilities,
    documentCommitAdapter: { commitAgentDocument: vi.fn() },
    onDiagnostic: vi.fn(),
  };
}

describe("Vue Agent client binding", () => {
  it("reactively publishes shared client snapshots and releases its lifecycle", async () => {
    const transport = new FakeAgentTransport();
    const clearHighlights = vi.fn();
    const runtime = createEditorAgentRuntime({
      config: createConfig(transport),
      editorTools: {
        execute: vi.fn(),
        getDocumentNodeCount: () => 0,
        clearHighlights,
      },
    });

    expect(runtime.state.value.status).toBe("idle");

    await runtime.start();
    await nextTick();

    expect(runtime.state.value).toMatchObject({
      status: "ready",
      activeConversationId: "conversation-default",
      conversations: [expect.objectContaining({ id: "conversation-default", status: "active" })],
    });

    runtime.dispose();
    runtime.dispose();

    expect(runtime.state.value).toEqual({
      status: "disposed",
      conversations: [],
      writeLease: { status: "none" },
      timeline: [],
    });
    expect(clearHighlights).toHaveBeenCalledOnce();
    expect(transport.unsubscribe).toHaveBeenCalledOnce();
  });
});
