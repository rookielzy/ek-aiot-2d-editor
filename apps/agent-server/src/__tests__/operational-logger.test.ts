import { describe, expect, it } from "vitest";

import { createJsonOperationalLogger, errorName } from "../operational-logger.js";

describe("Agent server operational logger", () => {
  it("writes one structured JSON event per line", () => {
    let output = "";
    const logger = createJsonOperationalLogger({
      clock: () => new Date("2026-08-10T04:00:00.000Z"),
      sink: { write: (chunk) => (output += chunk) },
    });

    logger.info({
      event: "http.request.completed",
      requestId: "request-1",
      method: "POST",
      route: "/v1/commands",
      statusCode: 202,
      durationMs: 12,
    });

    expect(output.endsWith("\n")).toBe(true);
    expect(JSON.parse(output)).toEqual({
      timestamp: "2026-08-10T04:00:00.000Z",
      level: "info",
      event: "http.request.completed",
      requestId: "request-1",
      method: "POST",
      route: "/v1/commands",
      statusCode: 202,
      durationMs: 12,
    });
  });

  it("classifies failures without exposing their message", () => {
    const failure = new Error(
      "Cookie=session-secret api_key=secret prompt=full reasoning=raw EditorDocument={}",
    );

    expect(errorName(failure)).toBe("Error");
    expect(errorName("postgresql://admin:secret@database/agent")).toBe("UnknownError");
  });
});
