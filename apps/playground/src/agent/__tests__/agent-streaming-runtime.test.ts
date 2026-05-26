import type { LanguageModel, ToolSet } from "ai";
import { describe, expect, it, vi } from "vitest";

import { buildPlaygroundAgentRequest } from "../client/buildPlaygroundAgentRequest";
import { PlaygroundAgentAuditLog } from "../server/auditLog";
import {
  runEditorAgent,
  runEditorAgentStream,
  type AgentGenerateTextInput,
  type AgentStreamTextResult,
} from "../server/editorAgent";
import type { PlaygroundAgentStreamEvent } from "../types";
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
    () => new Date("2026-05-25T00:00:00.000Z"),
  );
}

async function collectEvents(
  stream: AsyncIterable<PlaygroundAgentStreamEvent>,
): Promise<PlaygroundAgentStreamEvent[]> {
  const events: PlaygroundAgentStreamEvent[] = [];
  for await (const event of stream) events.push(event);
  return events;
}

function createStreamResult(
  parts: AgentStreamTextResult["fullStream"],
  overrides: Partial<AgentStreamTextResult> = {},
): AgentStreamTextResult {
  return {
    fullStream: parts,
    ...overrides,
  };
}

describe("runEditorAgentStream", () => {
  it("streams audit text deltas and keeps the final response shape aligned with runEditorAgent", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查当前画布",
      requestId: "request-stream-audit",
      ...testAgentInput,
    });
    const auditLog = createAuditLog();
    const capturedInputs: AgentGenerateTextInput[] = [];

    const events = await collectEvents(
      runEditorAgentStream(request, {
        model: fakeModel,
        auditLog,
        stream: (input) => {
          capturedInputs.push(input);
          return createStreamResult(
            (async function* () {
              yield { type: "text-delta", text: "Audit " };
              yield { type: "text-delta", text: "complete" };
              yield { type: "finish", finishReason: "stop" };
            })(),
            {
              text: Promise.resolve("Audit complete"),
              finishReason: Promise.resolve("stop"),
              steps: Promise.resolve([{ finishReason: "stop" }]),
            },
          );
        },
      }),
    );

    expect(events.map((event) => event.type)).toEqual([
      "status",
      "text_delta",
      "text_delta",
      "final",
    ]);
    expect(events[0]).toMatchObject({ type: "status", status: "thinking" });
    expect(events[1]).toMatchObject({ type: "text_delta", text: "Audit " });
    expect(events[2]).toMatchObject({ type: "text_delta", text: "complete" });
    expect(events[3]).toMatchObject({
      type: "final",
      response: {
        ok: true,
        kind: "audit",
        answer: "Audit complete",
        auditRecordId: "audit-1",
      },
    });
    expect(capturedInputs[0]?.prompt).not.toContain("demo-token");

    const jsonResponse = await runEditorAgent(request, {
      model: fakeModel,
      auditLog: createAuditLog(),
      generate: async () => ({ text: "Audit complete", finishReason: "stop", stepCount: 1 }),
    });
    expect(events[3].type === "final" && events[3].response.ok && events[3].response).toMatchObject(
      jsonResponse,
    );
  });

  it("captures proposal tools and emits metadata-only tool progress events", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "propose",
      prompt: "调整背景色",
      requestId: "request-stream-proposal",
      ...testAgentInput,
    });
    const candidateDocument = createChangedTestDocument();

    const events = await collectEvents(
      runEditorAgentStream(request, {
        model: fakeModel,
        auditLog: createAuditLog(),
        createProposalId: () => "proposal-1",
        stream: (input) =>
          createStreamResult(
            (async function* () {
              yield { type: "tool-call", toolName: "describe_change_proposal" };
              const output = await getExecutableTool(
                input.tools,
                "describe_change_proposal",
              ).execute({
                candidateDocument,
                title: "Background change",
              });
              yield { type: "tool-result", toolName: "describe_change_proposal", output };
              yield { type: "text-delta", text: "Proposal ready" };
              yield { type: "finish", finishReason: "stop" };
            })(),
            {
              text: Promise.resolve("Proposal ready"),
              finishReason: Promise.resolve("stop"),
              steps: Promise.resolve([{ finishReason: "stop" }]),
            },
          ),
      }),
    );

    expect(events).toContainEqual({
      type: "tool_call",
      toolName: "describe_change_proposal",
    });
    expect(events).toContainEqual({
      type: "tool_result",
      toolName: "describe_change_proposal",
      status: "ok",
    });
    expect(JSON.stringify(events.find((event) => event.type === "tool_result"))).not.toContain(
      "candidateDocument",
    );
    expect(events.at(-1)).toMatchObject({
      type: "final",
      response: {
        ok: true,
        proposal: {
          id: "proposal-1",
          status: "pending",
          candidateDocument,
        },
        toolCalls: [{ name: "describe_change_proposal", status: "ok" }],
      },
    });
  });

  it("emits a typed model error and appends an error audit record when streaming throws", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查错误",
      requestId: "request-stream-error",
      ...testAgentInput,
    });
    const auditLog = createAuditLog();

    const events = await collectEvents(
      runEditorAgentStream(request, {
        model: fakeModel,
        auditLog,
        stream: () =>
          createStreamResult(
            (async function* () {
              yield { type: "text-delta", text: "partial" };
              throw new Error("provider failed with sk-test-secret");
            })(),
          ),
      }),
    );

    expect(events.at(-1)).toEqual({
      type: "error",
      response: {
        ok: false,
        error: {
          code: "model_error",
          message: "Agent model execution failed.",
        },
        auditRecordId: "audit-1",
      },
    });
    expect(auditLog.records[0]).toMatchObject({
      finalStatus: "error",
      errorSummary: "provider failed with [redacted]",
    });
  });

  it("keeps the existing tool loop exhaustion response for streamed runs", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "循环测试",
      requestId: "request-stream-loop",
      ...testAgentInput,
    });

    const events = await collectEvents(
      runEditorAgentStream(request, {
        model: fakeModel,
        auditLog: createAuditLog(),
        maxSteps: 2,
        stream: () =>
          createStreamResult(
            (async function* () {
              yield { type: "finish", finishReason: "tool-calls" };
            })(),
            {
              text: Promise.resolve(""),
              finishReason: Promise.resolve("tool-calls"),
              steps: Promise.resolve([
                { finishReason: "tool-calls" },
                { finishReason: "tool-calls" },
              ]),
            },
          ),
      }),
    );

    expect(events.at(-1)).toEqual({
      type: "error",
      response: {
        ok: false,
        error: {
          code: "tool_error",
          message: "Agent tool loop stopped after the configured step limit.",
        },
        auditRecordId: "audit-1",
      },
    });
  });

  it("emits an agent_not_configured error without invoking the stream adapter", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查配置",
      requestId: "request-stream-config",
      ...testAgentInput,
    });
    const stream = vi.fn();

    const events = await collectEvents(
      runEditorAgentStream(request, {
        auditLog: createAuditLog(),
        resolveModel: () => ({
          status: "not_configured",
          error: {
            code: "agent_not_configured",
            message: "missing config",
          },
        }),
        stream,
      }),
    );

    expect(events).toEqual([
      { type: "status", status: "thinking", message: "Thinking" },
      {
        type: "error",
        response: {
          ok: false,
          error: { code: "agent_not_configured", message: "missing config" },
          auditRecordId: "audit-1",
        },
      },
    ]);
    expect(stream).not.toHaveBeenCalled();
  });

  it("emits an unsupported capability stream error before provider execution", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "propose",
      prompt: "检查工具能力",
      requestId: "request-stream-capability",
      ...testAgentInput,
    });
    const stream = vi.fn();

    const events = await collectEvents(
      runEditorAgentStream(request, {
        model: fakeModel,
        modelCapabilities: {
          provider: "deepseek",
          modelId: "deepseek-reasoner",
          supportsTools: false,
          supportsReasoningStream: true,
          reasoningMode: "deepseek",
        },
        auditLog: createAuditLog(),
        stream,
      }),
    );

    expect(events).toEqual([
      { type: "status", status: "thinking", message: "Thinking" },
      {
        type: "error",
        response: {
          ok: false,
          error: {
            code: "agent_not_configured",
            message:
              "Playground Agent model deepseek-reasoner does not support tool calling for propose requests. Choose a tool-capable model or disable the tool-dependent action.",
          },
          auditRecordId: "audit-1",
        },
      },
    ]);
    expect(stream).not.toHaveBeenCalled();
  });

  it("emits reasoning deltas without mixing them into the final answer", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查推理",
      requestId: "request-stream-reasoning",
      ...testAgentInput,
    });

    const events = await collectEvents(
      runEditorAgentStream(request, {
        model: fakeModel,
        auditLog: createAuditLog(),
        stream: () =>
          createStreamResult(
            (async function* () {
              yield { type: "reasoning-delta", text: "Thinking " };
              yield { type: "reasoning-delta", text: "privately" };
              yield { type: "text-delta", text: "Answer" };
              yield { type: "finish", finishReason: "stop" };
            })(),
            {
              text: Promise.resolve("Answer"),
              finishReason: Promise.resolve("stop"),
              steps: Promise.resolve([{ finishReason: "stop" }]),
            },
          ),
      }),
    );

    expect(events.map((event) => event.type)).toEqual([
      "status",
      "reasoning_delta",
      "reasoning_delta",
      "text_delta",
      "final",
    ]);
    expect(events[1]).toEqual({ type: "reasoning_delta", text: "Thinking " });
    expect(events[2]).toEqual({ type: "reasoning_delta", text: "privately" });
    expect(events.at(-1)).toMatchObject({
      type: "final",
      response: {
        ok: true,
        answer: "Answer",
      },
    });
  });

  it.each([
    ["reasoning-delta text", { type: "reasoning-delta", text: "reasoning text" }],
    ["reasoning-delta delta", { type: "reasoning-delta", delta: "reasoning delta" }],
    ["reasoning textDelta", { type: "reasoning", textDelta: "reasoning textDelta" }],
    ["reasoning text", { type: "reasoning", text: "reasoning block text" }],
    ["reasoningText field", { type: "custom", reasoningText: "reasoningText field" }],
    ["reasoning field", { type: "custom", reasoning: "reasoning field" }],
    ["reasoning_content field", { type: "custom", reasoning_content: "reasoning_content field" }],
  ])("emits %s as reasoning_delta", async (_name, reasoningPart) => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查推理",
      requestId: "request-stream-reasoning-shapes",
      ...testAgentInput,
    });

    const events = await collectEvents(
      runEditorAgentStream(request, {
        model: fakeModel,
        auditLog: createAuditLog(),
        stream: () =>
          createStreamResult(
            (async function* () {
              yield reasoningPart;
              yield { type: "text-delta", text: "Answer" };
              yield { type: "finish", finishReason: "stop" };
            })(),
            {
              text: Promise.resolve("Answer"),
              finishReason: Promise.resolve("stop"),
              steps: Promise.resolve([{ finishReason: "stop" }]),
            },
          ),
      }),
    );

    const reasoningEvent = events.find((event) => event.type === "reasoning_delta");
    expect(reasoningEvent).toEqual({
      type: "reasoning_delta",
      text:
        typeof reasoningPart.text === "string"
          ? reasoningPart.text
          : typeof reasoningPart.delta === "string"
            ? reasoningPart.delta
            : typeof reasoningPart.textDelta === "string"
              ? reasoningPart.textDelta
              : typeof reasoningPart.reasoningText === "string"
                ? reasoningPart.reasoningText
                : typeof reasoningPart.reasoning === "string"
                  ? reasoningPart.reasoning
                  : reasoningPart.reasoning_content,
    });
    expect(events.at(-1)).toMatchObject({
      type: "final",
      response: {
        ok: true,
        answer: "Answer",
      },
    });
  });

  it("emits DeepSeek raw reasoning markers without mixing them into the final answer", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查 DeepSeek raw 推理",
      requestId: "request-stream-raw-reasoning",
      ...testAgentInput,
    });

    const events = await collectEvents(
      runEditorAgentStream(request, {
        model: fakeModel,
        auditLog: createAuditLog(),
        stream: () =>
          createStreamResult(
            (async function* () {
              yield {
                type: "raw",
                rawValue: {
                  ek_aiot_reasoning: true,
                  ek_aiot_reasoning_content: "raw thinking",
                  choices: [{ delta: {} }],
                },
              };
              yield { type: "text-delta", text: "Answer" };
              yield { type: "finish", finishReason: "stop" };
            })(),
            {
              text: Promise.resolve("Answer"),
              finishReason: Promise.resolve("stop"),
              steps: Promise.resolve([{ finishReason: "stop" }]),
            },
          ),
      }),
    );

    expect(events.map((event) => event.type)).toEqual([
      "status",
      "reasoning_delta",
      "text_delta",
      "final",
    ]);
    expect(events[1]).toEqual({ type: "reasoning_delta", text: "raw thinking" });
    expect(events.at(-1)).toMatchObject({
      type: "final",
      response: {
        ok: true,
        answer: "Answer",
      },
    });
  });
});
