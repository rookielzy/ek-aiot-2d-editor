import type { LanguageModel, ToolSet } from "ai";
import { describe, expect, it, vi } from "vitest";

import { buildPlaygroundAgentRequest } from "../client/buildPlaygroundAgentRequest";
import { PlaygroundAgentAuditLog } from "../server/auditLog";
import { runEditorAgent, type AgentGenerateTextInput } from "../server/editorAgent";
import { createChangedTestDocument, testAgentInput } from "./fixtures";

type ExecutableTool = {
  execute: (input: Record<string, unknown>) => unknown | Promise<unknown>;
};

const fakeModel = {} as unknown as LanguageModel;

function getExecutableTool(tools: ToolSet, name: string): ExecutableTool {
  const candidate = tools[name];
  if (!candidate || typeof candidate.execute !== "function") {
    throw new Error(`Missing executable tool: ${name}`);
  }
  return candidate as ExecutableTool;
}

function createAuditLog(): PlaygroundAgentAuditLog {
  let index = 0;
  return new PlaygroundAgentAuditLog(
    () => `audit-${(index += 1)}`,
    () => new Date("2026-05-18T00:00:00.000Z"),
  );
}

describe("runEditorAgent", () => {
  it("runs audit requests through bounded read tools and returns structured fields", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查当前画布",
      requestId: "request-audit",
      ...testAgentInput,
    });
    const auditLog = createAuditLog();

    const response = await runEditorAgent(request, {
      model: fakeModel,
      auditLog,
      generate: async (input) => {
        const output = await getExecutableTool(input.tools, "validate_editor_document").execute({});
        return {
          text: "Audit complete",
          toolResults: [{ toolName: "validate_editor_document", output }],
        };
      },
    });

    expect(response).toMatchObject({
      ok: true,
      kind: "audit",
      answer: "Audit complete",
      auditRecordId: "audit-1",
    });
    expect(response.ok && response.toolCalls[0]).toMatchObject({
      name: "validate_editor_document",
      status: "ok",
    });
    expect(auditLog.records[0]).toMatchObject({
      requestKind: "audit",
      documentHash: request.context.documentHash,
      finalStatus: "ok",
    });
  });

  it("returns pending proposal metadata without mutating the live document", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "propose",
      prompt: "调整背景色",
      requestId: "request-proposal",
      ...testAgentInput,
    });

    const response = await runEditorAgent(request, {
      model: fakeModel,
      auditLog: createAuditLog(),
      createProposalId: () => "proposal-1",
      generate: async (input) => {
        const output = await getExecutableTool(input.tools, "describe_change_proposal").execute({
          candidateDocument: createChangedTestDocument(),
          title: "Background change",
        });
        return {
          text: "Proposal ready",
          toolResults: [{ toolName: "describe_change_proposal", output }],
        };
      },
    });

    expect(response).toMatchObject({
      ok: true,
      proposal: {
        id: "proposal-1",
        status: "pending",
        summary: {
          requiresApproval: true,
          canApplyLive: false,
        },
      },
    });
    expect(testAgentInput.document.canvas.backgroundColor).toBe("#ffffff");
  });

  it("returns not configured without executing model or tools", async () => {
    const generate = vi.fn();
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查配置",
      requestId: "request-config",
      ...testAgentInput,
    });

    const response = await runEditorAgent(request, {
      auditLog: createAuditLog(),
      resolveModel: () => ({
        status: "not_configured",
        error: {
          code: "agent_not_configured",
          message: "missing config",
        },
      }),
      generate,
    });

    expect(response).toEqual({
      ok: false,
      error: { code: "agent_not_configured", message: "missing config" },
      auditRecordId: "audit-1",
    });
    expect(generate).not.toHaveBeenCalled();
  });

  it("records denied approvals and does not retry the denied write", async () => {
    const generate = vi.fn();
    const request = buildPlaygroundAgentRequest({
      kind: "approval_response",
      proposalId: "proposal-1",
      status: "denied",
      reason: "risk too high",
      requestId: "request-denied",
      ...testAgentInput,
    });
    const auditLog = createAuditLog();

    const response = await runEditorAgent(request, {
      model: fakeModel,
      auditLog,
      generate,
    });

    expect(response).toMatchObject({
      ok: true,
      kind: "approval_response",
      answer: expect.stringContaining("denial recorded"),
    });
    expect(generate).not.toHaveBeenCalled();
    expect(auditLog.records[0]).toMatchObject({
      approvalStatus: "denied",
      proposalId: "proposal-1",
      finalStatus: "ok",
    });
  });

  it("stops runaway tool loops with a typed error", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "循环测试",
      requestId: "request-loop",
      ...testAgentInput,
    });

    const response = await runEditorAgent(request, {
      model: fakeModel,
      auditLog: createAuditLog(),
      maxSteps: 2,
      generate: async () => ({
        text: "",
        stepCount: 2,
        exceededMaxSteps: true,
      }),
    });

    expect(response).toEqual({
      ok: false,
      error: {
        code: "tool_error",
        message: "Agent tool loop stopped after the configured step limit.",
      },
      auditRecordId: "audit-1",
    });
  });

  it("does not interpolate runtime variable values into model prompts", async () => {
    let captured: AgentGenerateTextInput | null = null;
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查 token",
      requestId: "request-secret",
      ...testAgentInput,
    });

    await runEditorAgent(request, {
      model: fakeModel,
      auditLog: createAuditLog(),
      generate: async (input) => {
        captured = input;
        return { text: "ok" };
      },
    });

    expect(captured?.prompt).toContain("${token}");
    expect(captured?.prompt).toContain("token");
    expect(captured?.prompt).not.toContain("demo-token");
  });
});
