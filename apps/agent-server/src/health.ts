import type { AgentServerHealth, AgentServerReadiness } from "./server.js";

export interface AgentServerHealthController extends AgentServerHealth {
  markLive(): void;
  markMigrationsComplete(): void;
  beginShutdown(): void;
}

export function createAgentServerHealth(
  probePostgres: () => Promise<void>,
  options: { probeTimeoutMs?: number } = {},
): AgentServerHealthController {
  const probeTimeoutMs = options.probeTimeoutMs ?? 1_000;
  if (!Number.isSafeInteger(probeTimeoutMs) || probeTimeoutMs < 1) {
    throw new Error("probeTimeoutMs must be a positive safe integer.");
  }
  let live = false;
  let migrationsComplete = false;
  let shuttingDown = false;

  return {
    markLive() {
      if (!shuttingDown) live = true;
    },
    markMigrationsComplete() {
      migrationsComplete = true;
    },
    beginShutdown() {
      shuttingDown = true;
      live = false;
    },
    isLive() {
      return live;
    },
    async checkReadiness(): Promise<AgentServerReadiness> {
      if (shuttingDown) return { status: "not_ready", reason: "shutting_down" };
      if (!migrationsComplete) return { status: "not_ready", reason: "migrations_pending" };
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const available = await Promise.race([
          Promise.resolve()
            .then(probePostgres)
            .then(
              () => true,
              () => false,
            ),
          new Promise<false>((resolve) => {
            timer = setTimeout(() => resolve(false), probeTimeoutMs);
          }),
        ]);
        if (!available) return { status: "not_ready", reason: "postgres_unavailable" };
        return { status: "ready" };
      } finally {
        if (timer) clearTimeout(timer);
      }
    },
  };
}
