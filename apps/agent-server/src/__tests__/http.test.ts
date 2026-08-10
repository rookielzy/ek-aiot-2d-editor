import { describe, expect, it } from "vitest";

import type { AgentCommand } from "@ek-aiot/agent-protocol";

import { AgentDocumentAccessDeniedError, type AgentPrincipal } from "../authorization.js";
import { createAgentServer, type AgentServerApplication } from "../server.js";
import {
  resolveTrustedProxyAgentPrincipal as resolvePrincipal,
  TRUSTED_AGENT_PRINCIPAL_HEADER as PRINCIPAL_HEADER,
} from "../request-principal.js";

const PRINCIPAL: AgentPrincipal = { id: "user-1" };

describe("Agent server HTTP boundary", () => {
  it("accepts a create-conversation command through the shared protocol", async () => {
    const received: AgentCommand[] = [];
    const receivedPrincipals: AgentPrincipal[] = [];
    const application: AgentServerApplication = {
      async execute(command, principal) {
        received.push(command);
        receivedPrincipals.push(principal);
        return {
          status: "accepted",
          commandId: command.commandId,
          outcome: "accepted",
          conversationId: command.conversationId,
        };
      },
      async listEvents() {
        return [];
      },
      async listActiveContent() {
        return [];
      },
    };
    const server = createAgentServer({ application, resolvePrincipal });

    const response = await server.inject({
      method: "POST",
      url: "/v1/commands",
      headers: { [PRINCIPAL_HEADER]: PRINCIPAL.id },
      payload: {
        protocolVersion: 1,
        commandId: "command-create-1",
        commandType: "conversation.create",
        documentRef: "document-1",
        conversationId: "conversation-default",
        payload: {},
      },
    });

    expect(response.statusCode).toBe(202);
    expect(response.json()).toEqual({
      status: "accepted",
      commandId: "command-create-1",
      outcome: "accepted",
      conversationId: "conversation-default",
    });
    expect(received).toHaveLength(1);
    expect(receivedPrincipals).toEqual([PRINCIPAL]);

    await server.close();
  });

  it("replays persistent events after the requested SSE cursor", async () => {
    const event = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: "event-2",
      cursor: "postgres:2",
      eventType: "user_message.created",
      documentRef: "document-1",
      conversationId: "conversation-default",
      turnId: "turn-1",
      occurredAt: "2026-07-30T08:00:00.000Z",
      causationId: "command-turn-1",
      correlationId: "turn-1",
      payload: { messageId: "message-1", content: "恢复这条消息" },
    } as const;
    const requestedCursors: Array<string | undefined> = [];
    const application: AgentServerApplication = {
      async execute(command) {
        return { status: "accepted", commandId: command.commandId };
      },
      async listEvents(_documentRef, afterCursor) {
        requestedCursors.push(afterCursor);
        return [event];
      },
      async listActiveContent() {
        return [];
      },
    };
    const server = createAgentServer({ application, eventPollIntervalMs: 10, resolvePrincipal });
    const address = await server.listen({ host: "127.0.0.1", port: 0 });
    const controller = new AbortController();

    const response = await fetch(
      `${address}/v1/events?documentRef=document-1&afterCursor=postgres%3A1`,
      { headers: { [PRINCIPAL_HEADER]: PRINCIPAL.id }, signal: controller.signal },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    const reader = response.body?.getReader();
    if (!reader) throw new Error("SSE response body is missing.");
    const firstFrame = new TextDecoder().decode((await reader.read()).value);

    expect(firstFrame).toContain("id: postgres:2");
    expect(firstFrame).toContain(`data: ${JSON.stringify(event)}`);
    expect(requestedCursors[0]).toBe("postgres:1");

    controller.abort();
    await reader.cancel().catch(() => undefined);
    await server.close();
  });

  it("marks the point where the initial persistent replay is caught up", async () => {
    const application: AgentServerApplication = {
      async execute(command) {
        return { status: "accepted", commandId: command.commandId };
      },
      async listEvents() {
        return [];
      },
      async listActiveContent() {
        return [];
      },
    };
    const server = createAgentServer({ application, eventPollIntervalMs: 10, resolvePrincipal });
    const address = await server.listen({ host: "127.0.0.1", port: 0 });
    const controller = new AbortController();

    const response = await fetch(`${address}/v1/events?documentRef=document-1`, {
      headers: { [PRINCIPAL_HEADER]: PRINCIPAL.id },
      signal: controller.signal,
    });
    const reader = response.body?.getReader();
    if (!reader) throw new Error("SSE response body is missing.");
    const firstFrame = new TextDecoder().decode((await reader.read()).value);

    expect(firstFrame).toContain("event: agent-caught-up");
    controller.abort();
    await reader.cancel().catch(() => undefined);
    await server.close();
  });

  it("recovers missed content notifications by polling after replay and snapshot", async () => {
    const durableEvent = {
      streamItemType: "event",
      protocolVersion: 1,
      eventId: "event-turn-started",
      cursor: "postgres:2",
      eventType: "turn.started",
      documentRef: "document-1",
      conversationId: "conversation-default",
      turnId: "turn-1",
      occurredAt: "2026-07-30T08:00:00.000Z",
      causationId: "turn-1",
      correlationId: "turn-1",
      payload: { status: "running" },
    } as const;
    let snapshotReads = 0;
    const application: AgentServerApplication = {
      async execute(command) {
        return { status: "accepted", commandId: command.commandId };
      },
      async listEvents() {
        return [durableEvent];
      },
      async listActiveContent() {
        snapshotReads += 1;
        return [
          {
            conversationId: "conversation-default",
            turnId: "turn-1",
            blockId: "turn-1:assistant",
            attemptId: "attempt-1",
            kind: "assistant",
            text: snapshotReads === 1 ? "正在" : "正在生成",
          },
        ];
      },
    };
    const server = createAgentServer({ application, eventPollIntervalMs: 10, resolvePrincipal });
    const address = await server.listen({ host: "127.0.0.1", port: 0 });
    const controller = new AbortController();
    const response = await fetch(`${address}/v1/events?documentRef=document-1`, {
      headers: { [PRINCIPAL_HEADER]: PRINCIPAL.id },
      signal: controller.signal,
    });
    const reader = response.body?.getReader();
    if (!reader) throw new Error("SSE response body is missing.");
    const decoder = new TextDecoder();
    let stream = "";
    while (!stream.includes('"streamItemType":"content_delta"')) {
      const chunk = await reader.read();
      if (chunk.done) break;
      stream += decoder.decode(chunk.value, { stream: true });
    }

    const durableIndex = stream.indexOf(`data: ${JSON.stringify(durableEvent)}`);
    const snapshotIndex = stream.indexOf('"streamItemType":"active_content_snapshot"');
    const caughtUpIndex = stream.indexOf("event: agent-caught-up");
    const deltaIndex = stream.indexOf('"streamItemType":"content_delta"');
    expect(durableIndex).toBeGreaterThanOrEqual(0);
    expect(snapshotIndex).toBeGreaterThan(durableIndex);
    expect(caughtUpIndex).toBeGreaterThan(snapshotIndex);
    expect(deltaIndex).toBeGreaterThan(caughtUpIndex);
    expect(stream).toContain('"offset":2,"text":"生成"');

    controller.abort();
    await reader.cancel().catch(() => undefined);
    await server.close();
  });

  it("rejects every public endpoint when no trusted principal resolver is installed", async () => {
    let applicationCalls = 0;
    const application: AgentServerApplication = {
      async execute(command) {
        applicationCalls += 1;
        return { status: "accepted", commandId: command.commandId };
      },
      async listEvents() {
        applicationCalls += 1;
        return [];
      },
      async listActiveContent() {
        applicationCalls += 1;
        return [];
      },
    };
    const server = createAgentServer({ application });

    const capabilities = await server.inject({ method: "GET", url: "/v1/capabilities" });
    const command = await server.inject({
      method: "POST",
      url: "/v1/commands",
      payload: {
        protocolVersion: 1,
        commandId: "unauthenticated-command",
        commandType: "conversation.create",
        documentRef: "document-secret",
        conversationId: "conversation-secret",
        payload: {},
      },
    });
    const events = await server.inject({
      method: "GET",
      url: "/v1/events?documentRef=document-secret",
    });

    expect([capabilities.statusCode, command.statusCode, events.statusCode]).toEqual([
      401, 401, 401,
    ]);
    expect(command.json()).toEqual({ error: "Authentication required." });
    expect(events.json()).toEqual({ error: "Authentication required." });
    expect(applicationCalls).toBe(0);
    await server.close();
  });

  it("rejects requests when the trusted resolver does not provide a principal", async () => {
    const application: AgentServerApplication = {
      async execute(command) {
        return { status: "accepted", commandId: command.commandId };
      },
      async listEvents() {
        return [];
      },
      async listActiveContent() {
        return [];
      },
    };
    const server = createAgentServer({ application, resolvePrincipal });

    const response = await server.inject({
      method: "POST",
      url: "/v1/commands",
      payload: {
        protocolVersion: 1,
        commandId: "missing-principal-command",
        commandType: "conversation.create",
        documentRef: "document-secret",
        conversationId: "conversation-secret",
        payload: {},
      },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ error: "Authentication required." });
    await server.close();
  });

  it("rejects a malformed principal returned by a custom resolver", async () => {
    const application: AgentServerApplication = {
      async execute(command) {
        return { status: "accepted", commandId: command.commandId };
      },
      async listEvents() {
        return [];
      },
      async listActiveContent() {
        return [];
      },
    };
    const server = createAgentServer({
      application,
      resolvePrincipal: async () => ({ id: null }) as unknown as AgentPrincipal,
    });

    const response = await server.inject({ method: "GET", url: "/v1/capabilities" });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ error: "Authentication required." });
    await server.close();
  });

  it("returns the same non-enumerable response for denied commands and subscriptions", async () => {
    const application: AgentServerApplication = {
      async execute() {
        throw new AgentDocumentAccessDeniedError();
      },
      async listEvents() {
        throw new AgentDocumentAccessDeniedError();
      },
      async listActiveContent() {
        throw new AgentDocumentAccessDeniedError();
      },
    };
    const server = createAgentServer({ application, resolvePrincipal });
    const headers = { [PRINCIPAL_HEADER]: "user-2" };

    const command = await server.inject({
      method: "POST",
      url: "/v1/commands",
      headers,
      payload: {
        protocolVersion: 1,
        commandId: "denied-command",
        commandType: "conversation.create",
        documentRef: "document-secret",
        conversationId: "conversation-secret",
        payload: {},
      },
    });
    const events = await server.inject({
      method: "GET",
      url: "/v1/events?documentRef=document-secret",
      headers,
    });

    expect(command.statusCode).toBe(404);
    expect(events.statusCode).toBe(404);
    expect(command.json()).toEqual({ error: "Agent resource is unavailable." });
    expect(events.json()).toEqual(command.json());
    await server.close();
  });
});
