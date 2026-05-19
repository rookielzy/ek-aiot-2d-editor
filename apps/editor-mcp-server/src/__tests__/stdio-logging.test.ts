import { describe, expect, it } from "vitest";

import { createLogger } from "../logger";
import { McpServerSafeError, redactValue, toSafeClientError } from "../redaction";

describe("stdio-safe logging and redaction", () => {
  it("writes log lines to stderr sink only", () => {
    const stderr: string[] = [];
    const logger = createLogger({
      level: "info",
      stderr: { write: (chunk) => stderr.push(chunk) },
    });

    logger.info("server_started", { transport: "stdio" });

    expect(stderr).toHaveLength(1);
    expect(stderr[0]).toContain('"event":"server_started"');
  });

  it("redacts nested secrets, runtime values and opaque bearer values", () => {
    const redacted = redactValue({
      Authorization: "Bearer abc1234567890abc1234567890abc1234567890",
      nested: {
        cookie: "session=secret",
        apiKey: "abc1234567890abc1234567890abc1234567890",
        password: "passw0rd",
        bindingValues: { "dev-1:temp": 42 },
        runtimeDatasetVariables: { tenant: "acme" },
      },
    });

    const text = JSON.stringify(redacted);
    expect(text).toContain("[REDACTED]");
    expect(text).not.toContain("passw0rd");
    expect(text).not.toContain("dev-1:temp");
    expect(text).not.toContain("acme");
  });

  it("normalizes thrown errors into safe client errors", () => {
    const safe = toSafeClientError(
      new McpServerSafeError("document-access-denied", "Denied", { token: "secret-token" }),
    );

    expect(safe).toMatchObject({
      ok: false,
      code: "document-access-denied",
      message: "Denied",
    });
    expect(JSON.stringify(safe)).not.toContain("secret-token");
  });
});
