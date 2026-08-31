import { describe, expect, it } from "vitest";
import { parseAgentEditorToolCall, type AgentEditorToolResult } from "@ek-aiot/agent-protocol";

import { createDeepSeekModel } from "../deepseek-model.js";
import { readAgentModelConfiguration } from "../model-config.js";
import type { AgentModelInput, AgentModelStream } from "../turn-worker.js";

const apiKey = process.env.DEEPSEEK_API_KEY?.trim() ?? "";
const smokeEnabled = process.env.DEEPSEEK_SMOKE === "1" && apiKey.length > 0;

function smokeInput(attemptId: string, signal: AbortSignal): AgentModelInput {
  return {
    attemptId,
    turnId: "deepseek-smoke-turn",
    documentRef: "deepseek-smoke-document",
    conversationId: "deepseek-smoke-conversation",
    userMessage:
      "Call workspace.get_summary exactly once. After its result, briefly report the node count.",
    toolResults: [],
    thinkingSettings: { thinkingMode: "enabled", reasoningEffort: "high" },
    context: {
      systemConstraints:
        "Use the provided workspace.get_summary tool before answering. Do not call any other tool.",
      toolCatalog: ["workspace.get_summary"],
      rollingSummary: { text: "", coveredEventCursor: null },
      recentMessages: [],
      relevantFacts: [],
      workspaceSummary: null,
      currentIntent: "Inspect the workspace summary.",
      activeToolLoop: [],
      audit: {
        maxCharacters: 12_000,
        usedCharacters: 0,
        requiredStateExceedsBudget: false,
        coveredEventCursor: null,
        workspaceRevision: null,
        includedEventCursors: [],
        rollingSummarySourceEventCount: 0,
        rollingSummaryOmittedLineCount: 0,
        trimmedCategories: [],
      },
    },
    signal,
  };
}

describe.skipIf(!smokeEnabled)("DeepSeek V4 Pro smoke", () => {
  it("returns thinking content and completes a tool loop", async () => {
    const modelName = process.env.DEEPSEEK_MODEL ?? "deepseek-v4-pro";
    const reasoningEffort = readAgentModelConfiguration({
      ...process.env,
      AGENT_MODEL_PROVIDER: "deepseek",
    }).conversationSettings.reasoningEffort;
    const requestBodies: unknown[] = [];
    const inspectingFetch: typeof globalThis.fetch = async (url, init) => {
      if (typeof init?.body !== "string") {
        throw new Error("Expected the DeepSeek smoke request body to be JSON text.");
      }
      requestBodies.push(JSON.parse(init.body));
      return globalThis.fetch(url, init);
    };
    expect(modelName).toBe("deepseek-v4-pro");
    const model = createDeepSeekModel({
      apiKey,
      baseUrl: process.env.DEEPSEEK_BASE_URL,
      model: modelName,
      requestTimeoutMs: 120_000,
      fetch: inspectingFetch,
    });
    const firstInput = smokeInput("deepseek-smoke-attempt-1", new AbortController().signal);
    firstInput.thinkingSettings.reasoningEffort = reasoningEffort;
    const firstDeltas: string[] = [];
    const first = await model.generate(firstInput, {
      async emit(delta) {
        if (delta.kind === "reasoning") firstDeltas.push(delta.text);
      },
    });
    expect(first.status).toBe("continue");
    if (first.status !== "continue")
      throw new Error("Expected DeepSeek to request the smoke tool.");
    expect(firstDeltas.join("")).not.toBe("");
    expect(first.reasoning).toBe(firstDeltas.join(""));
    expect(requestBodies[0]).toMatchObject({
      model: "deepseek-v4-pro",
      thinking: { type: "enabled" },
      reasoning_effort: reasoningEffort,
    });
    expect(first.toolCalls).toEqual([
      expect.objectContaining({ name: "workspace.get_summary", arguments: {} }),
    ]);

    const candidate = first.toolCalls[0];
    if (!candidate) throw new Error("Expected one DeepSeek smoke tool call.");
    const toolCall = parseAgentEditorToolCall(candidate);
    const toolResult: AgentEditorToolResult = {
      toolCallId: toolCall.toolCallId,
      name: "workspace.get_summary",
      status: "noop",
      summary: "The workspace contains two nodes.",
      data: {
        documentRevision: 1,
        snapshotRevision: 1,
        nodeCount: 2,
        selectedCount: 0,
        materialCount: 1,
      },
    };
    const secondInput = smokeInput("deepseek-smoke-attempt-2", new AbortController().signal);
    secondInput.context.activeToolLoop = [
      {
        reasoning: first.reasoning,
        assistantContent: first.reply,
        assistantToolCalls: [toolCall],
        toolResults: [toolResult],
      },
    ];
    secondInput.toolResults = [toolResult];

    const second = await model.generate(secondInput, { emit: async () => undefined });
    expect(second).toMatchObject({ status: "completed" });
    if (second.status === "completed") {
      expect(second.reasoning).not.toBe("");
      expect(second.reply).not.toBe("");
    }
  }, 150_000);

  it("stops an active model stream through AbortSignal", async () => {
    const model = createDeepSeekModel({ apiKey, requestTimeoutMs: 120_000 });
    const controller = new AbortController();
    const stopReason = new Error("DeepSeek smoke stop.");
    const stream: AgentModelStream = {
      async emit() {
        controller.abort(stopReason);
      },
    };

    await expect(
      model.generate(smokeInput("deepseek-smoke-abort", controller.signal), stream),
    ).rejects.toBe(stopReason);
  }, 150_000);
});
