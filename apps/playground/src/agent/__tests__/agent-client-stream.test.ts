import { describe, expect, it, vi } from "vitest";

import { buildPlaygroundAgentRequest } from "../client/buildPlaygroundAgentRequest";
import { streamPlaygroundAgentRequest } from "../client/agentClient";
import type { PlaygroundAgentStreamEvent } from "../types";
import { testAgentInput } from "./fixtures";

const encoder = new TextEncoder();

function createNdjsonResponse(chunks: readonly string[], init: ResponseInit = {}): Response {
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
        controller.close();
      },
    }),
    {
      status: 200,
      headers: { "content-type": "application/x-ndjson; charset=utf-8" },
      ...init,
    },
  );
}

function encodeEvent(event: PlaygroundAgentStreamEvent): string {
  return `${JSON.stringify(event)}\n`;
}

describe("streamPlaygroundAgentRequest", () => {
  it("parses NDJSON stream events in order and returns the final response", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查画布",
      requestId: "request-client-stream",
      ...testAgentInput,
    });
    const events: PlaygroundAgentStreamEvent[] = [
      { type: "status", status: "thinking", message: "Thinking" },
      { type: "reasoning_delta", text: "Checking plan" },
      { type: "text_delta", text: "Audit " },
      { type: "text_delta", text: "complete" },
      {
        type: "final",
        response: {
          ok: true,
          kind: "audit",
          answer: "Audit complete",
          auditRecordId: "audit-1",
          issues: [],
          toolCalls: [],
        },
      },
    ];
    const received: PlaygroundAgentStreamEvent[] = [];
    const fetcher = vi.fn(async () => createNdjsonResponse(events.map(encodeEvent)));

    const response = await streamPlaygroundAgentRequest(request, {
      fetcher,
      onEvent: (event) => received.push(event),
    });

    expect(response).toEqual(events[4].response);
    expect(received).toEqual(events);
    expect(fetcher).toHaveBeenCalledWith(
      "/api/agent/stream",
      expect.objectContaining({
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-playground-agent-stream": "reasoning_delta",
        },
        body: JSON.stringify(request),
      }),
    );
  });

  it("buffers JSON events split across Uint8Array chunks", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查画布",
      requestId: "request-client-split",
      ...testAgentInput,
    });
    const finalEvent = encodeEvent({
      type: "final",
      response: {
        ok: true,
        kind: "audit",
        answer: "split ok",
        auditRecordId: "audit-1",
        issues: [],
        toolCalls: [],
      },
    });
    const received: PlaygroundAgentStreamEvent[] = [];

    const response = await streamPlaygroundAgentRequest(request, {
      fetcher: async () => createNdjsonResponse([finalEvent.slice(0, 12), finalEvent.slice(12)]),
      onEvent: (event) => received.push(event),
    });

    expect(response).toMatchObject({ ok: true, answer: "split ok" });
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ type: "final" });
  });

  it("returns a typed model error for malformed NDJSON", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查画布",
      requestId: "request-client-malformed",
      ...testAgentInput,
    });

    const response = await streamPlaygroundAgentRequest(request, {
      fetcher: async () => createNdjsonResponse(["{bad json\n"]),
    });

    expect(response).toEqual({
      ok: false,
      error: {
        code: "model_error",
        message: "Agent stream returned malformed event data.",
      },
    });
  });

  it("rejects malformed reasoning_delta events", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查画布",
      requestId: "request-client-malformed-reasoning",
      ...testAgentInput,
    });

    const response = await streamPlaygroundAgentRequest(request, {
      fetcher: async () =>
        createNdjsonResponse([`${JSON.stringify({ type: "reasoning_delta", text: 42 })}\n`]),
    });

    expect(response).toEqual({
      ok: false,
      error: {
        code: "model_error",
        message: "Agent stream returned malformed event data.",
      },
    });
  });

  it("returns a typed model error when the stream ends without a final event", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查画布",
      requestId: "request-client-missing-final",
      ...testAgentInput,
    });

    const response = await streamPlaygroundAgentRequest(request, {
      fetcher: async () =>
        createNdjsonResponse([
          encodeEvent({ type: "status", status: "thinking", message: "Thinking" }),
        ]),
    });

    expect(response).toEqual({
      ok: false,
      error: {
        code: "model_error",
        message: "Agent stream ended before a final response.",
      },
    });
  });

  it("uses typed stream error events even when HTTP status is non-ok", async () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查画布",
      requestId: "request-client-http-error",
      ...testAgentInput,
    });

    const response = await streamPlaygroundAgentRequest(request, {
      fetcher: async () =>
        createNdjsonResponse(
          [
            encodeEvent({
              type: "error",
              response: {
                ok: false,
                error: { code: "invalid_request", message: "Invalid JSON body." },
              },
            }),
          ],
          { status: 400 },
        ),
    });

    expect(response).toEqual({
      ok: false,
      error: { code: "invalid_request", message: "Invalid JSON body." },
    });
  });
});
