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
            "event: ready\r",
            '\ndata: {"stage":"ready","planningSessionId":"session-1","sequence":2,',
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
        stage: "ready",
        planningSessionId: "session-1",
        sequence: 2,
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
});
