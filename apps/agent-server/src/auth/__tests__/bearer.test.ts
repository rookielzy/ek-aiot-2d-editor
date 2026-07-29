import type { IncomingMessage } from "node:http";
import { describe, expect, it } from "vitest";

import { createBearerTokenAuthAdapter } from "../bearer.js";

function request(authorization?: string): IncomingMessage {
  return { headers: authorization ? { authorization } : {} } as IncomingMessage;
}

describe("bearer token auth adapter", () => {
  it("accepts only the configured bearer token", async () => {
    const token = "a-secure-agent-token-with-32-characters";
    const adapter = createBearerTokenAuthAdapter(token);

    await expect(adapter.authenticate(request(`Bearer ${token}`))).resolves.toBe(true);
    await expect(adapter.authenticate(request("Bearer wrong-token"))).resolves.toBe(false);
    await expect(adapter.authenticate(request())).resolves.toBe(false);
  });

  it("rejects short deployment secrets", () => {
    expect(() => createBearerTokenAuthAdapter("short")).toThrow(/at least 32/);
  });
});
