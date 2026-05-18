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
      createProposalId: () => "proposal-1",
      onProposal,
      now: () => 20,
    });

    const output = await getExecutableTool(adapter.tools, "describe_change_proposal").execute({
      candidateDocument: createChangedTestDocument(),
      title: "Change background",
    });

    expect(output).toMatchObject({
      ok: true,
      proposal: {
        id: "proposal-1",
        status: "pending",
        risk: "medium",
        summary: {
          requiresApproval: true,
          canApplyLive: false,
        },
      },
    });
    expect(adapter.proposals).toHaveLength(1);
    expect(onProposal).toHaveBeenCalledTimes(1);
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
