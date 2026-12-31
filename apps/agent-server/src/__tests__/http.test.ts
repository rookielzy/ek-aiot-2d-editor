import { request as httpRequest } from "node:http";

import { describe, expect, it, vi } from "vitest";

import type { AgentCommand } from "@ek-aiot/agent-protocol";

import { AgentDocumentAccessDeniedError, type AgentPrincipal } from "../authorization.js";
import { createAgentServerHealth } from "../health.js";
import { createAgentServerLifecycle } from "../lifecycle.js";
import type { OperationalLogEvent, OperationalLogger } from "../operational-logger.js";
import { createAgentServer, type AgentServerApplication } from "../server.js";
import {
  resolveTrustedProxyAgentPrincipal as resolvePrincipal,
  TRUSTED_AGENT_PRINCIPAL_HEADER as PRINCIPAL_HEADER,
} from "../request-principal.js";

const PRINCIPAL: AgentPrincipal = { id: "user-1" };

describe("Agent server HTTP boundary", () => {
  it("publishes v2 thinking defaults and accepts a complete settings command", async () => {
    const execute = vi.fn().mockResolvedValue({
      status: "accepted",
      commandId: "settings-command-1",
      outcome: "accepted",
      conversationId: "conversation-1",
    });
    const server = createAgentServer({
      application: {
        execute,
        async listEvents() {
          return [];
        },
        async listActiveContent() {
          return [];
        },
      },
      resolvePrincipal,
      conversationSettings: { thinkingMode: "enabled", reasoningEffort: "max" },
    });

    const capabilities = await server.inject({
      method: "GET",
      url: "/v1/capabilities",
      headers: { [PRINCIPAL_HEADER]: PRINCIPAL.id },
    });

    const response = await server.inject({
      method: "POST",
      url: "/v1/commands",
      headers: { [PRINCIPAL_HEADER]: PRINCIPAL.id },
      payload: {
        protocolVersion: 2,
        commandId: "settings-command-1",
        commandType: "conversation.settings.update",
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload: { thinkingMode: "enabled", reasoningEffort: "high" },
      },
    });

    expect(capabilities.statusCode).toBe(200);
    expect(capabilities.json()).toEqual({
      protocolVersion: 2,
      toolCatalogVersion: 9,
      capabilities: {
        rawReasoning: true,
        thinking: {
          supportedModes: ["enabled", "disabled"],
          supportedEfforts: ["low", "high", "max"],
          defaultMode: "enabled",
          defaultEffort: "max",
        },
      },
    });
    expect(response.statusCode).toBe(202);
    expect(execute).toHaveBeenCalledWith(
      expect.objectContaining({
        protocolVersion: 2,
        commandType: "conversation.settings.update",
      }),
      PRINCIPAL,
    );
    await server.close();
  });

  it.each([
    {
      name: "v1 service rejects a v2 command",
      conversationSettings: undefined,
      command: {
        protocolVersion: 2,
        commandId: "settings-command-on-v1",
        commandType: "conversation.settings.update",
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload: { thinkingMode: "disabled", reasoningEffort: "high" },
      },
    },
    {
      name: "v2 service rejects a v1 command",
      conversationSettings: { thinkingMode: "enabled", reasoningEffort: "high" } as const,
      command: {
        protocolVersion: 1,
        commandId: "create-command-on-v2",
        commandType: "conversation.create",
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload: {},
      },
    },
  ])(
    "keeps the command boundary version-specific: $name",
    async ({ conversationSettings, command }) => {
      const execute = vi.fn();
      const server = createAgentServer({
        application: {
          execute,
          async listEvents() {
            return [];
          },
          async listActiveContent() {
            return [];
          },
        },
        resolvePrincipal,
        ...(conversationSettings ? { conversationSettings } : {}),
      });

      const response = await server.inject({
        method: "POST",
        url: "/v1/commands",
        headers: { [PRINCIPAL_HEADER]: PRINCIPAL.id },
        payload: command,
      });

      expect(response.statusCode).toBe(400);
      expect(execute).not.toHaveBeenCalled();
      await server.close();
    },
  );

  it("reports process liveness without requiring an Agent principal", async () => {
    const health = createAgentServerHealth(async () => undefined);
    health.markLive();
    const server = createAgentServer({
      application: createIdleApplication(),
      health,
    });

    const response = await server.inject({ method: "GET", url: "/health/live" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "live" });
    await server.close();
  });

  it("reports readiness only after migrations complete", async () => {
    const health = createAgentServerHealth(async () => undefined);
    health.markLive();
    const server = createAgentServer({
      application: createIdleApplication(),
      health,
    });

    const response = await server.inject({ method: "GET", url: "/health/ready" });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ status: "not_ready", reason: "migrations_pending" });
    await server.close();
  });

  it("does not accept Agent commands before migrations complete", async () => {
    const execute = vi.fn();
    const health = createAgentServerHealth(async () => undefined);
    health.markLive();
    const server = createAgentServer({
      application: {
        execute,
        async listEvents() {
          return [];
        },
        async listActiveContent() {
          return [];
        },
      },
      health,
      resolvePrincipal,
    });

    const response = await server.inject({
      method: "POST",
      url: "/v1/commands",
      headers: { [PRINCIPAL_HEADER]: PRINCIPAL.id },
      payload: {
        protocolVersion: 1,
        commandId: "command-before-migrations",
        commandType: "conversation.create",
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload: {},
      },
    });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ error: "Agent service is not ready." });
    expect(execute).not.toHaveBeenCalled();
    await server.close();
  });

  it("reports an actionable readiness reason without exposing PostgreSQL errors", async () => {
    const health = createAgentServerHealth(async () => {
      throw new Error("password leaked in postgresql://admin:secret@database/agent");
    });
    health.markLive();
    health.markMigrationsComplete();
    const server = createAgentServer({
      application: createIdleApplication(),
      health,
    });

    const response = await server.inject({ method: "GET", url: "/health/ready" });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ status: "not_ready", reason: "postgres_unavailable" });
    expect(response.body).not.toContain("postgresql://");
    await server.close();
  });

  it("becomes ready after migrations complete and PostgreSQL responds", async () => {
    let postgresProbes = 0;
    const health = createAgentServerHealth(async () => {
      postgresProbes += 1;
    });
    health.markLive();
    health.markMigrationsComplete();
    const server = createAgentServer({ application: createIdleApplication(), health });

    const response = await server.inject({ method: "GET", url: "/health/ready" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ready" });
    expect(postgresProbes).toBe(1);
    await server.close();
  });

  it("bounds a PostgreSQL readiness probe that never settles", async () => {
    vi.useFakeTimers();
    const health = createAgentServerHealth(() => new Promise<void>(() => undefined), {
      probeTimeoutMs: 50,
    });
    health.markLive();
    health.markMigrationsComplete();
    const server = createAgentServer({ application: createIdleApplication(), health });

    const responsePromise = server.inject({ method: "GET", url: "/health/ready" });
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(50);

    const response = await responsePromise;
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ status: "not_ready", reason: "postgres_unavailable" });
    await server.close();
    vi.useRealTimers();
  });

  it("fails liveness and readiness as soon as shutdown begins", async () => {
    const health = createAgentServerHealth(async () => undefined);
    health.markLive();
    health.markMigrationsComplete();
    const server = createAgentServer({ application: createIdleApplication(), health });

    health.beginShutdown();
    const [liveness, readiness] = await Promise.all([
      server.inject({ method: "GET", url: "/health/live" }),
      server.inject({ method: "GET", url: "/health/ready" }),
    ]);

    expect(liveness.statusCode).toBe(503);
    expect(readiness.statusCode).toBe(503);
    expect(readiness.json()).toEqual({ status: "not_ready", reason: "shutting_down" });
    await server.close();
  });

  it("logs request correlation without logging headers or command content", async () => {
    const events: OperationalLogEvent[] = [];
    const logger: OperationalLogger = {
      info: (event) => events.push(event),
      error: (event) => events.push(event),
    };
    const server = createAgentServer({
      application: createIdleApplication(),
      logger,
      resolvePrincipal,
    });

    const response = await server.inject({
      method: "POST",
      url: "/v1/commands",
      headers: {
        cookie: "session=cookie-secret",
        [PRINCIPAL_HEADER]: "principal-secret",
      },
      payload: {
        protocolVersion: 1,
        commandId: "command-correlation-1",
        commandType: "turn.start",
        documentRef: "document-secret",
        conversationId: "conversation-default",
        payload: {
          messageId: "message-secret",
          content: "full prompt secret",
          workspaceSummary: {
            documentRevision: 0,
            selectedNodeIds: [],
            nodes: [],
          },
        },
      },
    });

    expect(response.statusCode).toBe(202);
    const requestId = response.headers["x-request-id"];
    expect(requestId).toEqual(expect.any(String));
    expect(events).toEqual([
      {
        event: "http.request.completed",
        requestId,
        method: "POST",
        route: "/v1/commands",
        statusCode: 202,
        durationMs: expect.any(Number),
      },
    ]);
    expect(JSON.stringify(events)).not.toMatch(
      /cookie-secret|principal-secret|document-secret|full prompt secret|message-secret/,
    );
    await server.close();
  });

  it("rejects new commands while draining an in-flight request", async () => {
    let applicationCalls = 0;
    let markFirstRequestStarted: (() => void) | undefined;
    let releaseFirstRequest: (() => void) | undefined;
    const firstRequestStarted = new Promise<void>((resolve) => {
      markFirstRequestStarted = resolve;
    });
    const firstRequestGate = new Promise<void>((resolve) => {
      releaseFirstRequest = resolve;
    });
    const application: AgentServerApplication = {
      async execute(command) {
        applicationCalls += 1;
        markFirstRequestStarted?.();
        await firstRequestGate;
        return { status: "accepted", commandId: command.commandId };
      },
      async listEvents() {
        return [];
      },
      async listActiveContent() {
        return [];
      },
    };
    const health = createAgentServerHealth(async () => undefined);
    const server = createAgentServer({ application, health, resolvePrincipal });
    const address = await server.listen({ host: "127.0.0.1", port: 0 });
    health.markLive();
    health.markMigrationsComplete();
    let httpClose: Promise<void> | undefined;
    const startHttpClose = (): Promise<void> => (httpClose ??= server.close());
    const lifecycle = createAgentServerLifecycle({
      stopAcceptingRequests: () => {
        health.beginShutdown();
        void startHttpClose();
      },
      closeHttp: startHttpClose,
      stopWorker: async () => undefined,
      closeDatabase: async () => undefined,
      shutdownTimeoutMs: 3_000,
    });
    const commandPayload = (commandId: string) => ({
      protocolVersion: 1,
      commandId,
      commandType: "conversation.create",
      documentRef: "document-1",
      conversationId: "conversation-default",
      payload: {},
    });

    const firstRequest = fetch(`${address}/v1/commands`, {
      method: "POST",
      headers: { "content-type": "application/json", [PRINCIPAL_HEADER]: PRINCIPAL.id },
      body: JSON.stringify(commandPayload("command-before-shutdown")),
    });
    await firstRequestStarted;
    const shutdown = lifecycle.shutdown("SIGTERM");
    const requestDuringShutdown = await postJsonStatus(
      `${address}/v1/commands`,
      commandPayload("command-during-shutdown"),
    );

    expect(requestDuringShutdown ?? 503).toBe(503);
    expect(applicationCalls).toBe(1);
    releaseFirstRequest?.();
    expect((await firstRequest).status).toBe(202);
    await expect(shutdown).resolves.toEqual({ status: "completed", failedResources: [] });
  });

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
    expect(response.headers.get("x-request-id")).toEqual(expect.any(String));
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

  it("drains active SSE connections when the HTTP server closes", async () => {
    const server = createAgentServer({
      application: createIdleApplication(),
      eventPollIntervalMs: 10,
      resolvePrincipal,
    });
    const address = await server.listen({ host: "127.0.0.1", port: 0 });
    const response = await fetch(`${address}/v1/events?documentRef=document-1`, {
      headers: { [PRINCIPAL_HEADER]: PRINCIPAL.id },
    });
    const reader = response.body?.getReader();
    if (!reader) throw new Error("SSE response body is missing.");
    await reader.read();

    await expect(server.close()).resolves.toBeUndefined();
    await reader.cancel().catch(() => undefined);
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

  it("rejects unknown command types and missing subscription documentRef with 400", async () => {
    const execute = vi.fn();
    const server = createAgentServer({
      application: {
        execute,
        async listEvents() {
          return [];
        },
        async listActiveContent() {
          return [];
        },
      },
      resolvePrincipal,
      conversationSettings: { thinkingMode: "enabled", reasoningEffort: "high" },
    });

    const unknownCommand = await server.inject({
      method: "POST",
      url: "/v1/commands",
      headers: { [PRINCIPAL_HEADER]: PRINCIPAL.id },
      payload: {
        protocolVersion: 2,
        commandId: "unknown-command-1",
        commandType: "unknown.command",
        documentRef: "document-1",
        conversationId: "conversation-1",
        payload: {},
      },
    });
    const missingDocumentRef = await server.inject({
      method: "GET",
      url: "/v1/events",
      headers: { [PRINCIPAL_HEADER]: PRINCIPAL.id },
    });

    expect(unknownCommand.statusCode).toBe(400);
    expect(missingDocumentRef.statusCode).toBe(400);
    expect(execute).not.toHaveBeenCalled();
    await server.close();
  });
});

function createIdleApplication(): AgentServerApplication {
  return {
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
}

function postJsonStatus(url: string, payload: object): Promise<number | undefined> {
  return new Promise((resolve) => {
    const request = httpRequest(
      url,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          [PRINCIPAL_HEADER]: PRINCIPAL.id,
        },
      },
      (response) => {
        response.resume();
        response.once("end", () => resolve(response.statusCode));
      },
    );
    request.once("error", () => resolve(undefined));
    request.end(JSON.stringify(payload));
  });
}
