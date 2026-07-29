import { createHttpCanvasAgentClient, type AgentTurnRequest } from "@ek-aiot/2d-editor-agent";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createPlanningSessionService } from "../../sessions/planning-session.js";
import type { PlanningModelPort } from "../../providers/types.js";
import { createAgentHttpServer } from "../http-server.js";

const request: AgentTurnRequest = {
  turnId: "turn-1",
  sequence: 1,
  idempotencyKey: "idem-1",
  planningSessionId: null,
  userMessage: "创建一个设备",
  projection: {
    projectionVersion: 1,
    documentRevision: 7,
    documentSchemaVersion: 2,
    materialCatalogRevision: "materials-7",
    safeDataPointCatalogRevision: "points-1",
    canvas: { sizeMode: "fixed", width: 1200, height: 800 },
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
    materialCatalogRevision: "materials-7",
    promptLocale: "zh-CN",
  },
};

const model: PlanningModelPort = {
  providerId: "test",
  modelId: "test",
  probeCapabilities: vi.fn(async () => ({
    toolCalls: true,
    jsonOutput: true,
    strictToolCalls: false,
  })),
  analyzeRequirements: vi.fn(async () => ({
    status: "ready" as const,
    intent: { summary: "创建设备", requestedOperations: ["create_devices"], targetNodeIds: [] },
  })),
  proposePlan: vi.fn(async () => ({
    schemaVersion: 1,
    planId: "plan-1",
    planningSessionId: "session-1",
    baseDocumentRevision: 7,
    baseMaterialCatalogRevision: "materials-7",
    intentSummary: "创建设备",
    operations: [],
    unresolvedBindings: [],
  })),
};

const servers: ReturnType<typeof createAgentHttpServer>[] = [];
afterEach(async () => {
  await Promise.all(
    servers
      .splice(0)
      .map((server) => new Promise<void>((resolve) => server.close(() => resolve()))),
  );
});

async function start(
  auth?: { authenticate(): Promise<boolean> },
  planningModel: PlanningModelPort = model,
) {
  const sessions = createPlanningSessionService({
    model: planningModel,
    idleTtlMs: 60_000,
    idFactory: () => "session-1",
  });
  const server = createAgentHttpServer({ sessions, auth });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as AddressInfo;
  return `http://127.0.0.1:${address.port}`;
}

describe("agent HTTP server", () => {
  it("streams events consumable by the framework-neutral browser client", async () => {
    const baseUrl = await start();
    const client = createHttpCanvasAgentClient({ endpoint: `${baseUrl}/agent/turns` });
    const events = [];

    for await (const event of client.streamTurn(request, new AbortController().signal))
      events.push(event);

    expect(events.map((event) => event.stage)).toEqual([
      "analyzing",
      "assistant_message",
      "planning",
      "assistant_message",
      "validating",
      "assistant_message",
      "ready",
    ]);
    expect(events[1]).toMatchObject({
      stage: "assistant_message",
      kind: "analysis_summary",
      text: "创建设备",
    });
    expect(events[3]).toMatchObject({
      stage: "assistant_message",
      kind: "plan_candidate",
    });
    expect(events[5]).toMatchObject({
      stage: "assistant_message",
      kind: "validation_feedback",
    });
  });

  it("rejects unknown request fields before opening an SSE response", async () => {
    const baseUrl = await start();
    const response = await fetch(`${baseUrl}/agent/turns`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...request, secret: "must-not-reach-model" }),
    });

    expect(response.status).toBe(400);
    expect(response.headers.get("content-type")).toContain("application/json");
    await expect(response.json()).resolves.toMatchObject({ error: { code: "INVALID_REQUEST" } });
  });

  it("supports an authentication adapter", async () => {
    const baseUrl = await start({ authenticate: async () => false });

    const response = await fetch(`${baseUrl}/health`);

    expect(response.status).toBe(401);
  });

  it("aborts the active model call when the SSE consumer disconnects", async () => {
    let modelSignal: AbortSignal | undefined;
    const blockingModel: PlanningModelPort = {
      ...model,
      analyzeRequirements: (_input, signal) =>
        new Promise((_resolve, reject) => {
          modelSignal = signal;
          signal.addEventListener(
            "abort",
            () => reject(new DOMException("The operation was aborted", "AbortError")),
            { once: true },
          );
        }),
    };
    const baseUrl = await start(undefined, blockingModel);
    const response = await fetch(`${baseUrl}/agent/turns`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify(request),
    });
    const reader = response.body!.getReader();
    await reader.read();

    await reader.cancel();

    await vi.waitFor(() => expect(modelSignal?.aborted).toBe(true));
  });
});
