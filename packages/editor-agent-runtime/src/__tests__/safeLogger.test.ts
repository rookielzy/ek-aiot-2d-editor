import { describe, expect, it, vi } from "vitest";

import { createSafeLogger, type SafeDiagnosticEvent } from "../server/safeLogger";

const rawPrompt = "PROMPT_SENTINEL_8c5d";
const context = "CONTEXT_SENTINEL_68d1";
const providerResponse = "PROVIDER_SENTINEL_f1b9";
const authorization = "AUTHORIZATION_SENTINEL_3e9a";
const apiKey = "API_KEY_SENTINEL_1f12";
const reasoning = "REASONING_SENTINEL_d0e4";

describe("safe logger", () => {
  it("projects events onto the fixed safe diagnostic schema", () => {
    const sink = vi.fn<(event: SafeDiagnosticEvent) => void>();
    const logger = createSafeLogger(sink);

    logger.log({
      event: "agent_request",
      stage: "provider_completed",
      code: "provider_request_failed",
      correlationId: "server-correlation-1",
      counts: {
        candidateIntents: 2,
        unresolved: 1,
        errors: 1,
      },
      policy: {
        authorization: "authorized",
        host: "trusted",
        origin: "trusted",
        rateLimit: "allowed",
      },
      rawPrompt,
      safeContext: context,
      providerResponse,
      authorization,
      apiKey,
      reasoning,
    } as unknown as SafeDiagnosticEvent);

    expect(sink).toHaveBeenCalledWith({
      event: "agent_request",
      stage: "provider_completed",
      code: "provider_request_failed",
      correlationId: "server-correlation-1",
      counts: {
        candidateIntents: 2,
        unresolved: 1,
        errors: 1,
      },
      policy: {
        authorization: "authorized",
        host: "trusted",
        origin: "trusted",
        rateLimit: "allowed",
      },
    });
    expect(JSON.stringify(sink.mock.calls)).not.toContain(rawPrompt);
    expect(JSON.stringify(sink.mock.calls)).not.toContain(context);
    expect(JSON.stringify(sink.mock.calls)).not.toContain(providerResponse);
    expect(JSON.stringify(sink.mock.calls)).not.toContain(authorization);
    expect(JSON.stringify(sink.mock.calls)).not.toContain(apiKey);
    expect(JSON.stringify(sink.mock.calls)).not.toContain(reasoning);
  });

  it("drops unrecognized event names and stages instead of forwarding arbitrary records", () => {
    const sink = vi.fn<(event: SafeDiagnosticEvent) => void>();
    const logger = createSafeLogger(sink);

    logger.log({
      event: "raw_provider_dump",
      stage: "unbounded",
      policy: {
        authorization: "authorized",
        host: "trusted",
        origin: "trusted",
        rateLimit: "allowed",
      },
    } as unknown as SafeDiagnosticEvent);

    expect(sink).not.toHaveBeenCalled();
  });

  it("drops an arbitrary code even when it matches the safe-code character pattern", () => {
    const sink = vi.fn<(event: SafeDiagnosticEvent) => void>();
    const logger = createSafeLogger(sink);

    logger.log({
      event: "agent_response",
      stage: "provider_failed",
      code: "unreviewed_arbitrary_code",
      policy: {
        authorization: "authorized",
        host: "trusted",
        origin: "trusted",
        rateLimit: "allowed",
      },
    });

    expect(sink).toHaveBeenCalledWith({
      event: "agent_response",
      stage: "provider_failed",
      policy: {
        authorization: "authorized",
        host: "trusted",
        origin: "trusted",
        rateLimit: "allowed",
      },
    });
  });
});
