import { describe, expect, it, vi } from "vitest";

import {
  createAgentServerLifecycle,
  installAgentServerSignalHandlers,
  type AgentServerShutdownSignal,
} from "../lifecycle.js";
import type { OperationalLogEvent, OperationalLogger } from "../operational-logger.js";

describe("Agent server lifecycle", () => {
  it("stops accepting requests before draining HTTP, the worker, and PostgreSQL in order", async () => {
    const events: string[] = [];
    const lifecycle = createAgentServerLifecycle({
      stopAcceptingRequests: () => events.push("not-live"),
      closeHttp: async () => {
        events.push("http");
      },
      stopWorker: async () => {
        events.push("worker");
      },
      closeDatabase: async () => {
        events.push("database");
      },
      shutdownTimeoutMs: 300,
    });

    const result = await lifecycle.shutdown("SIGTERM");

    expect(result).toEqual({ status: "completed", failedResources: [] });
    expect(events).toEqual(["not-live", "http", "worker", "database"]);
  });

  it("continues draining later resources when an earlier close fails", async () => {
    const closed: string[] = [];
    const lifecycle = createAgentServerLifecycle({
      stopAcceptingRequests: () => undefined,
      closeHttp: async () => {
        closed.push("http");
        throw new Error("HTTP close failed");
      },
      stopWorker: async () => {
        closed.push("worker");
      },
      closeDatabase: async () => {
        closed.push("database");
      },
      shutdownTimeoutMs: 300,
    });

    const result = await lifecycle.shutdown("SIGINT");

    expect(result).toEqual({ status: "failed", failedResources: ["http"] });
    expect(closed).toEqual(["http", "worker", "database"]);
  });

  it("logs lifecycle results without resource error content", async () => {
    const events: OperationalLogEvent[] = [];
    const logger: OperationalLogger = {
      info: (event) => events.push(event),
      error: (event) => events.push(event),
    };
    const lifecycle = createAgentServerLifecycle({
      stopAcceptingRequests: () => undefined,
      closeHttp: async () => undefined,
      stopWorker: async () => {
        throw new Error(
          "postgresql://admin:secret@database Cookie=session API_KEY=secret prompt=secret",
        );
      },
      closeDatabase: async () => undefined,
      logger,
      shutdownTimeoutMs: 300,
    });

    await lifecycle.shutdown("SIGTERM");

    expect(events).toEqual([
      { event: "lifecycle.shutdown_started", reason: "SIGTERM" },
      {
        event: "lifecycle.resource_close_completed",
        resource: "http",
        durationMs: expect.any(Number),
      },
      {
        event: "lifecycle.resource_close_failed",
        resource: "worker",
        outcome: "failed",
        durationMs: expect.any(Number),
      },
      {
        event: "lifecycle.resource_close_completed",
        resource: "database",
        durationMs: expect.any(Number),
      },
      {
        event: "lifecycle.shutdown_completed",
        reason: "SIGTERM",
        status: "failed",
        durationMs: expect.any(Number),
      },
    ]);
    expect(JSON.stringify(events)).not.toContain("secret");
  });

  it("deduplicates concurrent shutdown signals", async () => {
    let resolveHttp: (() => void) | undefined;
    let closes = 0;
    const lifecycle = createAgentServerLifecycle({
      stopAcceptingRequests: () => undefined,
      closeHttp: () => {
        closes += 1;
        return new Promise<void>((resolve) => {
          resolveHttp = resolve;
        });
      },
      stopWorker: async () => undefined,
      closeDatabase: async () => undefined,
      shutdownTimeoutMs: 300,
    });

    const first = lifecycle.shutdown("SIGINT");
    const second = lifecycle.shutdown("SIGTERM");
    resolveHttp?.();

    await expect(Promise.all([first, second])).resolves.toEqual([
      { status: "completed", failedResources: [] },
      { status: "completed", failedResources: [] },
    ]);
    expect(closes).toBe(1);
  });

  it("bounds shutdown when resources never settle", async () => {
    vi.useFakeTimers();
    const attempted: string[] = [];
    const never = () => new Promise<void>(() => undefined);
    const lifecycle = createAgentServerLifecycle({
      stopAcceptingRequests: () => undefined,
      closeHttp: () => {
        attempted.push("http");
        return never();
      },
      stopWorker: () => {
        attempted.push("worker");
        return never();
      },
      closeDatabase: () => {
        attempted.push("database");
        return never();
      },
      shutdownTimeoutMs: 300,
    });

    const shutdown = lifecycle.shutdown("SIGTERM");
    await vi.advanceTimersByTimeAsync(300);

    await expect(shutdown).resolves.toEqual({
      status: "timed_out",
      failedResources: ["http", "worker", "database"],
    });
    expect(attempted).toEqual(["http", "worker", "database"]);
    vi.useRealTimers();
  });

  it("waits for graceful shutdown before exiting after a process signal", async () => {
    const handlers = new Map<AgentServerShutdownSignal, () => void>();
    const exitCodes: number[] = [];
    let finishShutdown:
      | ((result: { status: "completed"; failedResources: [] }) => void)
      | undefined;
    installAgentServerSignalHandlers(
      {
        once: (signal, handler) => handlers.set(signal, handler),
        exit: (code) => exitCodes.push(code),
      },
      {
        shutdown: () =>
          new Promise((resolve) => {
            finishShutdown = resolve;
          }),
      },
    );

    handlers.get("SIGTERM")?.();
    expect(exitCodes).toEqual([]);
    await vi.waitFor(() => expect(finishShutdown).toEqual(expect.any(Function)));
    finishShutdown?.({ status: "completed", failedResources: [] });
    await vi.waitFor(() => expect(exitCodes).toEqual([0]));
  });

  it("exits unsuccessfully when bounded shutdown cannot drain every resource", async () => {
    const handlers = new Map<AgentServerShutdownSignal, () => void>();
    const exitCodes: number[] = [];
    installAgentServerSignalHandlers(
      {
        once: (signal, handler) => handlers.set(signal, handler),
        exit: (code) => exitCodes.push(code),
      },
      {
        shutdown: async () => ({ status: "timed_out", failedResources: ["worker"] }),
      },
    );

    handlers.get("SIGINT")?.();

    await vi.waitFor(() => expect(exitCodes).toEqual([1]));
  });
});
