import { performance } from "node:perf_hooks";

import { noopOperationalLogger, type OperationalLogger } from "./operational-logger.js";

export type AgentServerShutdownResource = "http" | "worker" | "database";
export type AgentServerShutdownSignal = "SIGINT" | "SIGTERM";
export type AgentServerShutdownReason = AgentServerShutdownSignal | "startup_failure";

export interface AgentServerShutdownResult {
  status: "completed" | "failed" | "timed_out";
  failedResources: AgentServerShutdownResource[];
}

export interface AgentServerLifecycle {
  shutdown(reason: AgentServerShutdownReason): Promise<AgentServerShutdownResult>;
}

export interface CreateAgentServerLifecycleOptions {
  stopAcceptingRequests(): void;
  closeHttp(): Promise<void>;
  stopWorker(): Promise<void>;
  closeDatabase(): Promise<void>;
  logger?: OperationalLogger;
  shutdownTimeoutMs?: number;
}

export interface AgentServerProcessSignals {
  once(signal: AgentServerShutdownSignal, handler: () => void): unknown;
  exit(code: number): unknown;
}

const DEFAULT_SHUTDOWN_TIMEOUT_MS = 30_000;

type ShutdownStepResult = "completed" | "failed" | "timed_out";

async function runShutdownStep(
  operation: () => Promise<void>,
  timeoutMs: number,
): Promise<ShutdownStepResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timed_out">((resolve) => {
    timer = setTimeout(() => resolve("timed_out"), timeoutMs);
  });
  try {
    return await Promise.race([
      operation().then(
        () => "completed" as const,
        () => "failed" as const,
      ),
      timeout,
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function createAgentServerLifecycle(
  options: CreateAgentServerLifecycleOptions,
): AgentServerLifecycle {
  const shutdownTimeoutMs = options.shutdownTimeoutMs ?? DEFAULT_SHUTDOWN_TIMEOUT_MS;
  if (!Number.isSafeInteger(shutdownTimeoutMs) || shutdownTimeoutMs < 3) {
    throw new Error("shutdownTimeoutMs must be a safe integer of at least 3 milliseconds.");
  }
  const stepTimeoutMs = Math.floor(shutdownTimeoutMs / 3);
  const logger = options.logger ?? noopOperationalLogger;
  let shutdownPromise: Promise<AgentServerShutdownResult> | undefined;

  return {
    shutdown(reason) {
      shutdownPromise ??= (async () => {
        const shutdownStartedAt = performance.now();
        logger.info({ event: "lifecycle.shutdown_started", reason });
        options.stopAcceptingRequests();
        const failedResources: AgentServerShutdownResource[] = [];
        let timedOut = false;
        const steps: ReadonlyArray<[AgentServerShutdownResource, () => Promise<void>]> = [
          ["http", options.closeHttp],
          ["worker", options.stopWorker],
          ["database", options.closeDatabase],
        ];
        for (const [resource, operation] of steps) {
          const resourceStartedAt = performance.now();
          const result = await runShutdownStep(operation, stepTimeoutMs);
          const durationMs = Math.max(0, Math.round(performance.now() - resourceStartedAt));
          if (result === "completed") {
            logger.info({ event: "lifecycle.resource_close_completed", resource, durationMs });
          } else {
            logger.error({
              event: "lifecycle.resource_close_failed",
              resource,
              outcome: result,
              durationMs,
            });
          }
          if (result !== "completed") failedResources.push(resource);
          if (result === "timed_out") timedOut = true;
        }
        const result: AgentServerShutdownResult = {
          status: timedOut ? "timed_out" : failedResources.length > 0 ? "failed" : "completed",
          failedResources,
        };
        logger.info({
          event: "lifecycle.shutdown_completed",
          reason,
          status: result.status,
          durationMs: Math.max(0, Math.round(performance.now() - shutdownStartedAt)),
        });
        return result;
      })();
      return shutdownPromise;
    },
  };
}

export function installAgentServerSignalHandlers(
  processSignals: AgentServerProcessSignals,
  lifecycle: AgentServerLifecycle,
): void {
  const handleSignal = (signal: AgentServerShutdownSignal): void => {
    void Promise.resolve()
      .then(() => lifecycle.shutdown(signal))
      .then((result) => processSignals.exit(result.status === "completed" ? 0 : 1))
      .catch(() => processSignals.exit(1));
  };
  processSignals.once("SIGINT", () => handleSignal("SIGINT"));
  processSignals.once("SIGTERM", () => handleSignal("SIGTERM"));
}
