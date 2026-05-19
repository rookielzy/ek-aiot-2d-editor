import { createEditorAgentTools, type AgentToolCatalog } from "@ek-aiot/2d-editor-agent";
import type { ToolSet } from "ai";
import { describe, expect, it, vi } from "vitest";

import { createAiSdkEditorTools } from "../server/editorAgentTools";
import { createChangedTestDocument, createTestDocument } from "./fixtures";

type ExecutableTool = {
  execute: (input: Record<string, unknown>) => unknown | Promise<unknown>;
};

function getExecutableTool(tools: ToolSet, name: string): ExecutableTool {
  const candidate = tools[name];
  if (!candidate || typeof candidate.execute !== "function") {
    throw new Error(`Missing executable tool: ${name}`);
  }
  return candidate as ExecutableTool;
}

function createCatalog(): AgentToolCatalog {
  const document = createTestDocument();
  return createEditorAgentTools({
    getDocument: () => document,
    getSelectedNodeIds: () => ["node-1"],
    getMode: () => "edit",
    getRuntimeDatasetVariableNames: () => ["tenant", "token"],
    allowReadEditorDocument: false,
  });
}

describe("createAiSdkEditorTools", () => {
  it("executes audit read and validation tools with deterministic Unit 1 output", async () => {
    const adapter = createAiSdkEditorTools({ agentTools: createCatalog(), now: () => 10 });

    const context = await getExecutableTool(adapter.tools, "read_editor_context").execute({});
    const validation = await getExecutableTool(adapter.tools, "validate_editor_document").execute(
      {},
    );

    expect(context).toMatchObject({ ok: true });
    expect(validation).toMatchObject({ ok: true });
    expect(adapter.traces.map((item) => item.name)).toEqual([
      "read_editor_context",
      "validate_editor_document",
    ]);
    expect(adapter.traces.every((item) => item.status === "ok")).toBe(true);
  });

  it("returns a pending proposal wrapper without applying live state", async () => {
    const onProposal = vi.fn();
    const adapter = createAiSdkEditorTools({
      agentTools: createCatalog(),
      baseDocumentHash: "hash-1",
      createProposalId: () => "proposal-1",
      onProposal,
      now: () => 20,
    });
    const candidateDocument = createChangedTestDocument();

    const output = await getExecutableTool(adapter.tools, "describe_change_proposal").execute({
      candidateDocument,
      title: "Change background",
    });

    expect(output).toMatchObject({
      ok: true,
      proposal: {
        id: "proposal-1",
        status: "pending",
        risk: "medium",
        baseDocumentHash: "hash-1",
        summary: {
          requiresApproval: true,
          canApplyLive: false,
        },
      },
    });
    expect(adapter.proposals).toHaveLength(1);
    expect(adapter.proposals[0]?.candidateDocument).toEqual(candidateDocument);
    expect(onProposal).toHaveBeenCalledTimes(1);
  });

  it("does not wrap malformed candidate documents as applicable proposals", async () => {
    const adapter = createAiSdkEditorTools({
      agentTools: createCatalog(),
      createProposalId: () => "proposal-1",
      now: () => 25,
    });
    const candidateDocument = createChangedTestDocument() as unknown as Record<string, unknown>;
    const firstNode = {
      id: "host-1",
      type: "brand_pump",
      name: "Host",
      businessData: { deviceInfo: { isBound: false }, dataBindings: [] },
    };
    candidateDocument.nodes = [firstNode];

    const output = await getExecutableTool(adapter.tools, "describe_change_proposal").execute({
      candidateDocument,
      title: "Place host",
    });

    expect(output).toMatchObject({
      ok: false,
      code: "candidate-document-required",
    });
    expect(String((output as Record<string, unknown>).message)).toContain("nodes[0].visual");
    expect(adapter.proposals).toHaveLength(0);
    expect(adapter.traces[0]).toMatchObject({
      name: "describe_change_proposal",
      status: "error",
    });
  });

  it("rejects proposal summaries when the candidate input is not applicable", async () => {
    const agentTools: AgentToolCatalog = {
      tools: [
        {
          name: "describe_change_proposal",
          mcpCompatibleName: "describe_change_proposal",
          description: "test proposal tool",
          mode: "proposal",
          risk: "medium",
          requiresApproval: false,
          returnsSensitiveData: false,
          input: {
            kind: "object",
            required: ["candidateDocument"],
            fields: [
              {
                name: "candidateDocument",
                type: "object",
                description: "candidate",
              },
            ],
          },
          execute: () => ({
            ok: true,
            proposal: {
              diff: {
                records: [],
                summary: {
                  total: 1,
                  highRiskCount: 0,
                  destructiveCount: 0,
                  truncated: false,
                  omittedCount: 0,
                },
              },
              requiresApproval: true,
              canApplyLive: false,
            },
          }),
        },
      ],
      getTool: (name) => agentTools.tools.find((item) => item.name === name),
    };
    const adapter = createAiSdkEditorTools({
      agentTools,
      createProposalId: () => "proposal-1",
      now: () => 26,
    });

    const output = await getExecutableTool(adapter.tools, "describe_change_proposal").execute({
      candidateDocument: {
        schemaVersion: 1,
        canvas: createChangedTestDocument().canvas,
        nodes: [{ id: "host-1", type: "brand_pump", name: "Host" }],
      },
    });

    expect(output).toMatchObject({
      ok: false,
      code: "candidate-document-invalid",
    });
    expect(String((output as Record<string, unknown>).message)).toContain("nodes[0].visual");
    expect(adapter.proposals).toHaveLength(0);
    expect(adapter.traces[0]).toMatchObject({
      name: "describe_change_proposal",
      status: "error",
      errorSummary: expect.stringContaining("nodes[0].visual"),
    });
  });

  it("records invalid tool input as a structured tool error", async () => {
    const adapter = createAiSdkEditorTools({ agentTools: createCatalog(), now: () => 30 });

    const output = await getExecutableTool(adapter.tools, "diff_editor_documents").execute({});

    expect(output).toEqual({
      ok: false,
      code: "invalid_tool_input",
      message: "Tool input failed schema validation.",
    });
    expect(adapter.traces[0]).toMatchObject({
      name: "diff_editor_documents",
      status: "error",
      errorSummary: "Invalid tool input",
    });
  });

  it("redacts sensitive tool output before returning it to the model", async () => {
    const agentTools: AgentToolCatalog = {
      tools: [
        {
          name: "read_secret_shape",
          mcpCompatibleName: "read_secret_shape",
          description: "test",
          mode: "read",
          risk: "none",
          requiresApproval: false,
          returnsSensitiveData: false,
          input: { kind: "object" },
          execute: () => ({
            ok: true,
            authorization: "Bearer demo-token",
            nested: { apiKey: "secret" },
          }),
        },
      ],
      getTool: (name) => agentTools.tools.find((item) => item.name === name),
    };
    const adapter = createAiSdkEditorTools({ agentTools });

    const output = await getExecutableTool(adapter.tools, "read_secret_shape").execute({});

    expect(output).toEqual({
      ok: true,
      authorization: "[redacted]",
      nested: { apiKey: "[redacted]" },
    });
  });
});
