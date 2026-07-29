import { describe, expect, it } from "vitest";

import { createHttpCanvasAgentClient, type AgentTurnRequest } from "../../index";

const request: AgentTurnRequest = {
  turnId: "turn-1",
  sequence: 1,
  idempotencyKey: "turn-1-attempt-1",
  planningSessionId: null,
  userMessage: "Create two pumps",
  projection: {
    projectionVersion: 1,
    documentRevision: 0,
    documentSchemaVersion: 2,
    materialCatalogRevision: "materials-1",
    safeDataPointCatalogRevision: "points-1",
    canvas: { sizeMode: "fixed", width: 800, height: 600 },
    context: { mode: "full", truncated: false, seedNodeIds: [] },
    nodes: [],
    materials: [],
    connections: [],
    selection: [],
    safeDataPoints: [],
  },
  capabilities: {
    supportedPlanSchemaVersions: [1],
    supportedOperations: ["create_devices"],
    documentSchemaVersion: 2,
    editorVersion: "test",
    materialCatalogRevision: "materials-1",
    promptLocale: "en",
  },
};

function sseResponse(records: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const record of records) controller.enqueue(encoder.encode(record));
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

describe("HTTP Canvas Agent client", () => {
  it("maps fragmented SSE records to provider-neutral stage events", async () => {
    const seen: RequestInit[] = [];
    const client = createHttpCanvasAgentClient({
      endpoint: "http://127.0.0.1:8787/agent/turns",
      fetch: (_input, init) => {
        seen.push(init ?? {});
        return Promise.resolve(
          sseResponse([
            'event: analyzing\ndata: {"stage":"analy',
            'zing","planningSessionId":"session-1","sequence":1}\n\n',
            'event: assistant_message\ndata: {"stage":"assistant_message",',
            '"planningSessionId":"session-1","sequence":2,"kind":"analysis_summary",',
            '"text":"I will create two pumps using the available material."}\n\n',
            "event: ready\r",
            '\ndata: {"stage":"ready","planningSessionId":"session-1","sequence":3,',
            '"plan":{"schemaVersion":1}}\r\n\r\n',
          ]),
        );
      },
    });

    const events = [];
    for await (const event of client.streamTurn(request, new AbortController().signal)) {
      events.push(event);
    }

    expect(events).toEqual([
      { stage: "analyzing", planningSessionId: "session-1", sequence: 1 },
      {
        stage: "assistant_message",
        planningSessionId: "session-1",
        sequence: 2,
        kind: "analysis_summary",
        text: "I will create two pumps using the available material.",
      },
      {
        stage: "ready",
        planningSessionId: "session-1",
        sequence: 3,
        plan: { schemaVersion: 1 },
      },
    ]);
    expect(seen[0]).toMatchObject({ method: "POST", headers: { Accept: "text/event-stream" } });
    expect(JSON.parse(String(seen[0]?.body))).toEqual(request);
  });

  it("rejects unknown event fields so reasoning content cannot cross the client boundary", async () => {
    const client = createHttpCanvasAgentClient({
      endpoint: "/agent/turns",
      fetch: () =>
        Promise.resolve(
          sseResponse([
            'data: {"stage":"planning","planningSessionId":"session-1","sequence":1,',
            '"reasoning":"hidden chain"}\n\n',
          ]),
        ),
    });

    await expect(async () => {
      for await (const event of client.streamTurn(request, new AbortController().signal)) {
        void event;
      }
    }).rejects.toThrow("Unknown SSE event field");
  });

  it("preserves a valid diagnostic ID on failed events", async () => {
    const client = createHttpCanvasAgentClient({
      endpoint: "/agent/turns",
      fetch: () =>
        Promise.resolve(
          sseResponse([
            'data: {"stage":"failed","planningSessionId":"session-1","sequence":4,',
            '"error":{"code":"PLAN_VALIDATION_FAILED","message":"Invalid plan",',
            '"retryable":false,"diagnosticId":"diagnostic-1"}}\n\n',
          ]),
        ),
    });

    const events = [];
    for await (const event of client.streamTurn(request, new AbortController().signal)) {
      events.push(event);
    }

    expect(events).toEqual([
      {
        stage: "failed",
        planningSessionId: "session-1",
        sequence: 4,
        error: {
          code: "PLAN_VALIDATION_FAILED",
          message: "Invalid plan",
          retryable: false,
          diagnosticId: "diagnostic-1",
        },
      },
    ]);
  });

  it.each(["plan_candidate", "validation_feedback"] as const)(
    "preserves complete %s assistant content",
    async (kind) => {
      const text = JSON.stringify(
        kind === "plan_candidate"
          ? { attempt: 0, purpose: "plan", candidate: { operations: [{ kind: "create_devices" }] } }
          : {
              attempt: 0,
              outcome: "invalid",
              feedback: { issues: [{ path: "$.operations", message: "Missing field" }] },
            },
        null,
        2,
      );
      const client = createHttpCanvasAgentClient({
        endpoint: "/agent/turns",
        fetch: () =>
          Promise.resolve(
            sseResponse([
              `data: ${JSON.stringify({
                stage: "assistant_message",
                planningSessionId: "session-1",
                sequence: 2,
                kind,
                text,
              })}\n\n`,
            ]),
          ),
      });

      const events = [];
      for await (const event of client.streamTurn(request, new AbortController().signal)) {
        events.push(event);
      }

      expect(events[0]).toMatchObject({ stage: "assistant_message", kind, text });
    },
  );

  it.each(["", "contains spaces", "contains/slash", "x".repeat(129)])(
    "rejects an invalid diagnostic ID",
    async (diagnosticId) => {
      const client = createHttpCanvasAgentClient({
        endpoint: "/agent/turns",
        fetch: () =>
          Promise.resolve(
            sseResponse([
              `data: ${JSON.stringify({
                stage: "failed",
                planningSessionId: "session-1",
                sequence: 4,
                error: {
                  code: "PLANNING_FAILED",
                  message: "Failed",
                  retryable: true,
                  diagnosticId,
                },
              })}\n\n`,
            ]),
          ),
      });

      await expect(async () => {
        for await (const event of client.streamTurn(request, new AbortController().signal)) {
          void event;
        }
      }).rejects.toThrow("Invalid SSE event field: error.diagnosticId");
    },
  );

  it.each(["   ", "x".repeat(1_001)])(
    "rejects an invalid public analysis summary",
    async (text) => {
      const client = createHttpCanvasAgentClient({
        endpoint: "/agent/turns",
        fetch: () =>
          Promise.resolve(
            sseResponse([
              `data: ${JSON.stringify({
                stage: "assistant_message",
                planningSessionId: "session-1",
                sequence: 1,
                kind: "analysis_summary",
                text,
              })}\n\n`,
            ]),
          ),
      });

      await expect(async () => {
        for await (const event of client.streamTurn(request, new AbortController().signal)) {
          void event;
        }
      }).rejects.toThrow("Invalid SSE event field: text");
    },
  );
});
