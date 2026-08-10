import { describe, expect, it, vi } from "vitest";

import {
  AGENT_PROTOCOL_VERSION,
  AGENT_TOOL_CATALOG_VERSION,
  type AgentCapabilities,
  type AgentTransport,
} from "@ek-aiot/agent-protocol";

import { resolveAgentClientConfig } from "../index";

const capabilities: AgentCapabilities = {
  protocolVersion: AGENT_PROTOCOL_VERSION,
  toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
  capabilities: { rawReasoning: true },
};

describe("Agent Client configuration", () => {
  it("enables only a complete compatible opt-in configuration", () => {
    const transport = {} as AgentTransport;

    expect(
      resolveAgentClientConfig({
        documentRef: "document-1",
        transport,
        serverCapabilities: capabilities,
        documentCommitAdapter: { commitAgentDocument: vi.fn() },
        onDiagnostic: vi.fn(),
      }),
    ).toMatchObject({ enabled: true });
  });

  it("returns structured diagnostics for missing and incompatible fields", () => {
    expect(
      resolveAgentClientConfig({
        documentRef: "document-1",
        serverCapabilities: {
          protocolVersion: 1,
          toolCatalogVersion: 1,
          capabilities: { rawReasoning: false },
        },
      }),
    ).toEqual({
      enabled: false,
      diagnostics: expect.arrayContaining([
        expect.objectContaining({ code: "missing_transport" }),
        expect.objectContaining({ code: "missing_document_commit_adapter" }),
        expect.objectContaining({ code: "missing_diagnostic_receiver" }),
        expect.objectContaining({ code: "incompatible_server_capabilities" }),
      ]),
    });
  });
});
