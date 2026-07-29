import { describe, expect, it } from "vitest";

import { resolveAgentServerConfig } from "../startup.js";

describe("Agent server startup guard", () => {
  it("defaults an unauthenticated development server to loopback", () => {
    expect(resolveAgentServerConfig({ env: {}, authConfigured: false })).toEqual({
      host: "127.0.0.1",
      port: 8787,
      environment: "development",
      idleTtlMs: 30 * 60 * 1000,
      fullTraceEnabled: false,
      diagnosticLogsEnabled: false,
    });
  });

  it("rejects production or non-loopback listeners without an auth adapter", () => {
    expect(() =>
      resolveAgentServerConfig({ env: { NODE_ENV: "production" }, authConfigured: false }),
    ).toThrow("requires an authentication adapter");
    expect(() =>
      resolveAgentServerConfig({ env: { AGENT_SERVER_HOST: "0.0.0.0" }, authConfigured: false }),
    ).toThrow("requires an authentication adapter");
  });

  it("allows an authenticated host configuration with bounded numeric settings", () => {
    expect(
      resolveAgentServerConfig({
        env: {
          NODE_ENV: "production",
          AGENT_SERVER_HOST: "0.0.0.0",
          AGENT_SERVER_PORT: "9000",
          AGENT_SESSION_IDLE_TTL_MS: "60000",
          AGENT_TRACE_FULL_PAYLOADS: "true",
        },
        authConfigured: true,
      }),
    ).toEqual({
      host: "0.0.0.0",
      port: 9000,
      environment: "production",
      idleTtlMs: 60000,
      fullTraceEnabled: false,
      diagnosticLogsEnabled: false,
    });
    expect(
      resolveAgentServerConfig({
        env: { AGENT_TRACE_FULL_PAYLOADS: "true" },
        authConfigured: false,
      }).fullTraceEnabled,
    ).toBe(true);
    expect(
      resolveAgentServerConfig({
        env: { AGENT_DIAGNOSTIC_LOGS: "true" },
        authConfigured: false,
      }).diagnosticLogsEnabled,
    ).toBe(true);
    expect(
      resolveAgentServerConfig({
        env: { NODE_ENV: "production", AGENT_DIAGNOSTIC_LOGS: "true" },
        authConfigured: true,
      }).diagnosticLogsEnabled,
    ).toBe(false);
    expect(() =>
      resolveAgentServerConfig({
        env: { AGENT_SERVER_PORT: "0" },
        authConfigured: true,
      }),
    ).toThrow("AGENT_SERVER_PORT");
  });
});
