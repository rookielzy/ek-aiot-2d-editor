export type AgentServerConfig = {
  readonly host: string;
  readonly port: number;
  readonly environment: "development" | "production";
  readonly idleTtlMs: number;
  readonly fullTraceEnabled: boolean;
  readonly diagnosticLogsEnabled: boolean;
};

type ResolveAgentServerConfigInput = {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly authConfigured: boolean;
};

function positiveInteger(
  value: string | undefined,
  fallback: number,
  name: string,
  maximum: number,
): number {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > maximum) {
    throw new Error(`${name} must be an integer between 1 and ${maximum}`);
  }
  return parsed;
}

function isLoopbackHost(host: string): boolean {
  const normalized = host.toLowerCase();
  return (
    normalized === "localhost" ||
    normalized === "::1" ||
    normalized === "[::1]" ||
    normalized.startsWith("127.")
  );
}

export function resolveAgentServerConfig(input: ResolveAgentServerConfigInput): AgentServerConfig {
  const environment = input.env.NODE_ENV === "production" ? "production" : "development";
  const host = input.env.AGENT_SERVER_HOST?.trim() || "127.0.0.1";
  if (!input.authConfigured && (environment === "production" || !isLoopbackHost(host))) {
    throw new Error("Agent server requires an authentication adapter outside loopback development");
  }
  return Object.freeze({
    host,
    port: positiveInteger(input.env.AGENT_SERVER_PORT, 8787, "AGENT_SERVER_PORT", 65_535),
    environment,
    idleTtlMs: positiveInteger(
      input.env.AGENT_SESSION_IDLE_TTL_MS,
      30 * 60 * 1000,
      "AGENT_SESSION_IDLE_TTL_MS",
      24 * 60 * 60 * 1000,
    ),
    fullTraceEnabled:
      environment === "development" && input.env.AGENT_TRACE_FULL_PAYLOADS === "true",
    diagnosticLogsEnabled:
      environment === "development" && input.env.AGENT_DIAGNOSTIC_LOGS === "true",
  });
}
