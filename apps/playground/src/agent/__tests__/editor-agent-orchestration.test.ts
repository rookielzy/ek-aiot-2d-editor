import type { LanguageModel, ToolSet } from "ai";
import { MockLanguageModelV3 } from "ai/test";
import { describe, expect, it, vi } from "vitest";

import { buildPlaygroundAgentRequest } from "../client/buildPlaygroundAgentRequest";
import { PlaygroundAgentAuditLog } from "../server/auditLog";
import {
  runEditorAgent,
  runEditorAgentStream,
  type AgentGenerateTextInput,
} from "../server/editorAgent";
import type { ModelProviderConfigResult } from "../server/modelProvider";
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

  it("returns an approval-gated candidate proposal without mutating the live document", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "propose",
      prompt: "调整背景色",
      requestId: "request-proposal",
      ...testAgentInput,
    });
    const candidateDocument = createChangedTestDocument();

    const response = await runEditorAgent(request, {
      model: fakeModel,
      auditLog: createAuditLog(),
      createProposalId: () => "proposal-1",
      generate: async (input) => {
        const output = await getExecutableTool(input.tools, "describe_change_proposal").execute({
          candidateDocument,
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
        baseDocumentHash: request.context.documentHash,
        candidateDocument,
        summary: {
          requiresApproval: true,
          canApplyLive: false,
        },
      },
    });
    expect(response.ok && response.proposal?.candidateDocument).toEqual(candidateDocument);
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

  it.each(["audit", "propose"] as const)(
    "fails before model execution when the configured model cannot use required tools for %s",
    async (kind) => {
      const generate = vi.fn();
      const request = buildPlaygroundAgentRequest({
        kind,
        prompt: "检查工具能力",
        requestId: `request-capability-${kind}`,
        ...testAgentInput,
      });
      const auditLog = createAuditLog();

      const response = await runEditorAgent(request, {
        model: fakeModel,
        modelCapabilities: {
          provider: "deepseek",
          modelId: "deepseek-reasoner",
          supportsTools: false,
          supportsReasoningStream: true,
          reasoningMode: "deepseek",
        },
        auditLog,
        generate,
      });

      expect(response).toEqual({
        ok: false,
        error: {
          code: "agent_not_configured",
          message: `Playground Agent model deepseek-reasoner does not support tool calling for ${kind} requests. Choose a tool-capable model or disable the tool-dependent action.`,
        },
        auditRecordId: "audit-1",
      });
      expect(generate).not.toHaveBeenCalled();
      expect(auditLog.records[0]).toMatchObject({
        finalStatus: "error",
        errorSummary: "unsupported_model_capability",
      });
    },
  );

  it("defaults old injected configured results to a tool-capable profile", async () => {
    const generate = vi.fn(async () => ({ text: "ok" }));
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查旧注入契约",
      requestId: "request-old-provider-shape",
      ...testAgentInput,
    });

    const response = await runEditorAgent(request, {
      auditLog: createAuditLog(),
      resolveModel: () =>
        ({
          status: "configured",
          model: fakeModel,
          modelId: "legacy-injected",
        }) as ModelProviderConfigResult,
      generate,
    });

    expect(response).toMatchObject({ ok: true, answer: "ok" });
    expect(generate).toHaveBeenCalledWith(
      expect.objectContaining({
        capabilities: {
          provider: "openai",
          modelId: "legacy-injected",
          supportsTools: true,
          supportsReasoningStream: false,
          reasoningMode: "none",
        },
      }),
    );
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

  it("returns a captured proposal when the final tool step hits the configured limit", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "propose",
      prompt: "在画布中间放置一台主机",
      requestId: "request-proposal-limit",
      ...testAgentInput,
    });
    const candidateDocument = createChangedTestDocument();

    const response = await runEditorAgent(request, {
      model: fakeModel,
      auditLog: createAuditLog(),
      createProposalId: () => "proposal-1",
      maxSteps: 2,
      generate: async (input) => {
        const output = await getExecutableTool(input.tools, "describe_change_proposal").execute({
          candidateDocument,
          title: "Place host",
        });
        return {
          text: "",
          stepCount: 2,
          exceededMaxSteps: true,
          toolResults: [{ toolName: "describe_change_proposal", output }],
        };
      },
    });

    expect(response).toMatchObject({
      ok: true,
      kind: "propose",
      auditRecordId: "audit-1",
      proposal: {
        id: "proposal-1",
        status: "pending",
        candidateDocument,
      },
    });
  });

  it("uses a wider default step budget for proposal repair loops", async () => {
    let capturedMaxSteps = 0;
    const request = buildPlaygroundAgentRequest({
      kind: "propose",
      prompt: "在画布中间放置一台主机",
      requestId: "request-default-max-steps",
      ...testAgentInput,
    });

    await runEditorAgent(request, {
      model: fakeModel,
      auditLog: createAuditLog(),
      generate: async (input) => {
        capturedMaxSteps = input.maxSteps;
        return { text: "No proposal" };
      },
    });

    expect(capturedMaxSteps).toBeGreaterThanOrEqual(8);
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
    expect(captured?.prompt).toContain('"key":"Authorization"');
    expect(captured?.prompt).toContain('"key":"site"');
    expect(captured?.prompt).not.toContain('"key":"[redacted]"');
    expect(captured?.prompt).not.toContain("demo-token");
  });

  it("passes the DeepSeek thinking override header for tool-backed runs", async () => {
    const model = new MockLanguageModelV3({
      provider: "deepseek.chat",
      modelId: "deepseek-v4-pro",
      doGenerate: {
        content: [{ type: "text", text: "ok" }],
        finishReason: { unified: "stop", raw: "stop" },
        usage: {
          inputTokens: { total: 1, noCache: 1, cacheRead: 0 },
          outputTokens: { total: 1, text: 1, reasoning: 0 },
        },
        warnings: [],
      },
    });
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查 DeepSeek tools",
      requestId: "request-deepseek-header",
      ...testAgentInput,
    });

    await runEditorAgent(request, {
      model,
      modelCapabilities: {
        provider: "deepseek",
        modelId: "deepseek-v4-pro",
        supportsTools: true,
        supportsReasoningStream: true,
        reasoningMode: "deepseek",
      },
      auditLog: createAuditLog(),
    });

    expect(model.doGenerateCalls[0]?.headers).toEqual(
      expect.objectContaining({ "x-playground-deepseek-thinking": "disabled" }),
    );
  });

  it("passes the DeepSeek thinking override header for streaming tool-backed runs", async () => {
    const model = new MockLanguageModelV3({
      provider: "deepseek.chat",
      modelId: "deepseek-v4-pro",
      doStream: {
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: "stream-start", warnings: [] });
            controller.enqueue({ type: "text-start", id: "0" });
            controller.enqueue({ type: "text-delta", id: "0", delta: "ok" });
            controller.enqueue({ type: "text-end", id: "0" });
            controller.enqueue({
              type: "finish",
              finishReason: { unified: "stop", raw: "stop" },
              usage: {
                inputTokens: { total: 1, noCache: 1, cacheRead: 0 },
                outputTokens: { total: 1, text: 1, reasoning: 0 },
              },
            });
            controller.close();
          },
        }),
      },
    });
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查 DeepSeek tools",
      requestId: "request-deepseek-header",
      ...testAgentInput,
    });

    const events = [];
    for await (const event of runEditorAgentStream(request, {
      model,
      modelCapabilities: {
        provider: "deepseek",
        modelId: "deepseek-v4-pro",
        supportsTools: true,
        supportsReasoningStream: true,
        reasoningMode: "deepseek",
      },
      auditLog: createAuditLog(),
    })) {
      events.push(event);
    }

    expect(model.doStreamCalls[0]?.headers).toEqual(
      expect.objectContaining({ "x-playground-deepseek-thinking": "disabled" }),
    );
    expect(events.at(-1)).toMatchObject({
      type: "final",
      response: { ok: true, answer: "ok" },
    });
  });
});
