import { createPinia } from "pinia";
import { createApp, nextTick } from "vue";
import { describe, expect, it, vi } from "vitest";

import { buildPlaygroundAgentRequest } from "../client/buildPlaygroundAgentRequest";
import { usePlaygroundAgentSession } from "../client/usePlaygroundAgentSession";
import { testAgentInput } from "./fixtures";

const mocked = vi.hoisted(() => {
  return {
    store: {
      addDemoNode: vi.fn(),
      exportDocument: vi.fn(() => ({
        schemaVersion: 1,
        canvas: {
          sizeMode: "fixed",
          fixedSize: { width: 1024, height: 768 },
          backgroundColor: "#ffffff",
          grid: { enabled: true, size: 20, color: "#e2e8f0", opacity: 0.5, strokeWidth: 1 },
        },
        nodes: [],
        runtimeDatasets: [
          {
            id: "dataset-1",
            name: "Runtime API",
            enabled: true,
            request: {
              method: "POST",
              url: "/api/runtime/${tenant}",
              query: [],
              headers: [
                {
                  id: "h-1",
                  key: "Authorization",
                  value: "Bearer ${token}",
                  enabled: true,
                },
              ],
              bodyJson: "",
              includeRequiredKeys: true,
              requiredKeysParamName: "keys",
              intervalMs: 5000,
              timeoutMs: 3000,
            },
            mapping: { mode: "v1" },
          },
        ],
      })),
      selectedNodeIds: ["node-1"],
      runtimeDatasets: [],
    },
  };
});

vi.mock("@ek-aiot/2d-editor", async () => {
  const { defineComponent, h } = await import("vue");

  return {
    createEditorStore: () => () => mocked.store,
    EditorShell: defineComponent({
      name: "MockEditorShell",
      setup() {
        return () => h("div", { "data-testid": "editor-shell" });
      },
    }),
    EditorLayout: { FULL: "full", CANVAS_ONLY: "canvas-only" },
    EditorLocale: { ZH_CN: "zh-CN", EN_US: "en-US" },
    EditorMode: { EDIT: "edit", PREVIEW: "preview", DISPLAY: "display" },
    EditorThemeMode: { SYSTEM: "system", LIGHT: "light", DARK: "dark" },
    CanvasSizeMode: { FIT: "fit", FIXED: "fixed" },
    EditorSchemaVersion: 1,
    MaterialCategory: { HVAC: "hvac", SENSOR: "sensor", BASIC_SHAPE: "basic_shape" },
    MaterialMergeStrategy: { APPEND: "append", REPLACE: "replace" },
    RuntimeHttpDatasetMappingMode: { V1: "v1", OBJECT: "object", ARRAY: "array" },
    RuntimeHttpDatasetMethod: { GET: "GET", POST: "POST" },
    extractRuntimeDatasetPlaceholders: (template: string) =>
      [...template.matchAll(/\$\{([^}]+)\}/g)].map((match) => match[1]?.trim() ?? ""),
  };
});

import App from "../../App.vue";

const encoder = new TextEncoder();

function encodeStreamEvent(event: unknown): Uint8Array {
  return encoder.encode(`${JSON.stringify(event)}\n`);
}

function createStreamResponse(events: readonly unknown[]): Response {
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const event of events) controller.enqueue(encodeStreamEvent(event));
        controller.close();
      },
    }),
    { status: 200, headers: { "content-type": "application/x-ndjson; charset=utf-8" } },
  );
}

function createControlledStreamResponse(): {
  response: Response;
  enqueue: (event: unknown) => void;
  close: () => void;
} {
  let streamController: ReadableStreamDefaultController<Uint8Array> | null = null;
  const response = new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        streamController = controller;
      },
    }),
    { status: 200, headers: { "content-type": "application/x-ndjson; charset=utf-8" } },
  );

  return {
    response,
    enqueue(event) {
      streamController?.enqueue(encodeStreamEvent(event));
    },
    close() {
      streamController?.close();
    },
  };
}

function findButtonByText(root: HTMLElement, text: string): HTMLButtonElement {
  const button = Array.from(root.querySelectorAll("button")).find((node) =>
    node.textContent?.trim().includes(text),
  );
  if (!button) throw new Error(`Button not found: ${text}`);
  return button as HTMLButtonElement;
}

describe("usePlaygroundAgentSession", () => {
  it("tracks success response, proposal and audit id", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "propose",
      prompt: "生成提案",
      requestId: "request-session",
      ...testAgentInput,
    });
    const session = usePlaygroundAgentSession({
      fetcher: async () =>
        createStreamResponse([
          {
            type: "final",
            response: {
              ok: true,
              kind: "propose",
              answer: "ready",
              auditRecordId: "audit-1",
              issues: [],
              proposal: {
                id: "proposal-1",
                status: "pending",
                risk: "medium",
                summary: {
                  diff: { records: [], summary: { total: 0 } },
                  requiresApproval: true,
                  canApplyLive: false,
                },
              },
              toolCalls: [],
            },
          },
        ]),
    });

    await session.run(request);

    expect(session.status.value).toBe("success");
    expect(session.currentAnswer.value).toBe("ready");
    expect(session.currentReasoning.value).toBe("");
    expect(session.latestProposal.value?.id).toBe("proposal-1");
    expect(session.latestAuditRecordId.value).toBe("audit-1");
  });

  it("exposes thinking and streamed answer text before the final response commits", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查画布",
      requestId: "request-session-streaming",
      ...testAgentInput,
    });
    const controlled = createControlledStreamResponse();
    const session = usePlaygroundAgentSession({
      fetcher: async () => controlled.response,
    });

    const runPromise = session.run(request);
    await Promise.resolve();

    expect(session.status.value).toBe("thinking");
    expect(session.currentAnswer.value).toBe("");

    controlled.enqueue({ type: "text_delta", text: "Audit " });
    controlled.enqueue({ type: "text_delta", text: "complete" });
    await Promise.resolve();
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(session.status.value).toBe("streaming");
    expect(session.currentAnswer.value).toBe("Audit complete");

    controlled.enqueue({
      type: "final",
      response: {
        ok: true,
        kind: "audit",
        answer: "Audit complete",
        auditRecordId: "audit-1",
        issues: [],
        toolCalls: [],
      },
    });
    controlled.close();

    await runPromise;
    expect(session.status.value).toBe("success");
    expect(session.response.value?.ok && session.response.value.answer).toBe("Audit complete");
  });

  it("accumulates reasoning deltas separately from streamed answer text", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查画布",
      requestId: "request-session-reasoning",
      ...testAgentInput,
    });
    const controlled = createControlledStreamResponse();
    const session = usePlaygroundAgentSession({
      fetcher: async () => controlled.response,
    });

    const runPromise = session.run(request);
    await Promise.resolve();

    controlled.enqueue({ type: "reasoning_delta", text: "Thinking " });
    controlled.enqueue({ type: "reasoning_delta", text: "through context" });
    controlled.enqueue({ type: "text_delta", text: "Audit complete" });
    await Promise.resolve();
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(session.currentReasoning.value).toBe("Thinking through context");
    expect(session.currentAnswer.value).toBe("Audit complete");

    controlled.enqueue({
      type: "final",
      response: {
        ok: true,
        kind: "audit",
        answer: "Audit complete",
        auditRecordId: "audit-1",
        issues: [],
        toolCalls: [],
      },
    });
    controlled.close();

    await runPromise;
    expect(session.currentReasoning.value).toBe("Thinking through context");
    expect(session.response.value?.ok && session.response.value.answer).toBe("Audit complete");

    session.reset();
    expect(session.currentReasoning.value).toBe("");
  });

  it("does not let stale stream events overwrite a newer run", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查画布",
      requestId: "request-session-stale-1",
      ...testAgentInput,
    });
    const first = createControlledStreamResponse();
    const second = createControlledStreamResponse();
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(first.response)
      .mockResolvedValueOnce(second.response);
    const session = usePlaygroundAgentSession({ fetcher });

    const firstRun = session.run(request);
    await Promise.resolve();
    const secondRun = session.run({ ...request, requestId: "request-session-stale-2" });
    await Promise.resolve();

    second.enqueue({ type: "text_delta", text: "new" });
    second.enqueue({
      type: "final",
      response: {
        ok: true,
        kind: "audit",
        answer: "new",
        auditRecordId: "audit-2",
        issues: [],
        toolCalls: [],
      },
    });
    second.close();
    await secondRun;

    first.enqueue({ type: "reasoning_delta", text: "old reasoning" });
    first.enqueue({ type: "text_delta", text: "old" });
    first.enqueue({
      type: "final",
      response: {
        ok: true,
        kind: "audit",
        answer: "old",
        auditRecordId: "audit-1",
        issues: [],
        toolCalls: [],
      },
    });
    first.close();
    await firstRun;

    expect(session.status.value).toBe("success");
    expect(session.currentAnswer.value).toBe("new");
    expect(session.currentReasoning.value).toBe("");
    expect(session.latestAuditRecordId.value).toBe("audit-2");
  });

  it("posts sanitized App.vue audit payloads without runtime values", async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => {
      void _input;
      void _init;
      return createStreamResponse([
        {
          type: "final",
          response: {
            ok: true,
            kind: "audit",
            answer: "ok",
            auditRecordId: "audit-1",
            issues: [],
            toolCalls: [],
          },
        },
      ]);
    });
    vi.stubGlobal("fetch", fetcher);

    const root = document.createElement("div");
    document.body.appendChild(root);
    const app = createApp(App);
    app.use(createPinia());
    app.mount(root);

    try {
      await nextTick();
      findButtonByText(root, "Playground 控制").click();
      await nextTick();
      findButtonByText(root, "Audit canvas").click();
      await nextTick();
      await Promise.resolve();

      const body = fetcher.mock.calls[0]?.[1]?.body;
      expect(typeof body).toBe("string");
      expect(body).toContain("${token}");
      expect(body).toContain("token");
      expect(body).not.toContain("demo-token");
      expect(body).not.toContain("12.3");
      expect(mocked.store.exportDocument).toHaveBeenCalledTimes(1);
    } finally {
      app.unmount();
    }
  });

  it("renders thinking status and streamed answer text in App.vue before final response", async () => {
    const controlled = createControlledStreamResponse();
    const fetcher = vi.fn(async () => controlled.response);
    vi.stubGlobal("fetch", fetcher);

    const root = document.createElement("div");
    document.body.appendChild(root);
    const app = createApp(App);
    app.use(createPinia());
    app.mount(root);

    try {
      await nextTick();
      findButtonByText(root, "Playground 控制").click();
      await nextTick();
      findButtonByText(root, "Audit canvas").click();
      await nextTick();
      await Promise.resolve();

      expect(root.textContent).toContain("status: thinking");

      controlled.enqueue({ type: "text_delta", text: "partial answer" });
      await Promise.resolve();
      await nextTick();

      expect(root.textContent).toContain("status: streaming");
      expect(root.textContent).toContain("partial answer");

      controlled.enqueue({
        type: "final",
        response: {
          ok: true,
          kind: "audit",
          answer: "final answer",
          auditRecordId: "audit-1",
          issues: [],
          toolCalls: [],
        },
      });
      controlled.close();
    } finally {
      app.unmount();
    }
  });

  it("renders streamed reasoning text separately in App.vue", async () => {
    const controlled = createControlledStreamResponse();
    const fetcher = vi.fn(async () => controlled.response);
    vi.stubGlobal("fetch", fetcher);

    const root = document.createElement("div");
    document.body.appendChild(root);
    const app = createApp(App);
    app.use(createPinia());
    app.mount(root);

    try {
      await nextTick();
      findButtonByText(root, "Playground 控制").click();
      await nextTick();
      findButtonByText(root, "Audit canvas").click();
      await nextTick();
      await Promise.resolve();

      controlled.enqueue({ type: "reasoning_delta", text: "reasoning only" });
      controlled.enqueue({ type: "text_delta", text: "answer only" });
      await Promise.resolve();
      await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 0));
      await nextTick();

      expect(root.textContent).toContain("thinking");
      expect(root.textContent).toContain("reasoning only");
      expect(root.textContent).toContain("answer only");
      const details = root.querySelector('[data-testid="agent-reasoning"]');
      expect(details?.textContent).toContain("thinking");
      expect(details?.textContent).toContain("reasoning only");
      const answerPanel = root.querySelector('[data-testid="agent-answer"]');
      expect(answerPanel?.textContent).toContain("answer only");
      expect(answerPanel?.textContent).not.toContain("reasoning only");

      controlled.enqueue({
        type: "final",
        response: {
          ok: true,
          kind: "audit",
          answer: "answer only",
          auditRecordId: "audit-1",
          issues: [],
          toolCalls: [],
        },
      });
      controlled.close();
    } finally {
      app.unmount();
    }
  });
});
