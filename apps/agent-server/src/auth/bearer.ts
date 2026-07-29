import { timingSafeEqual } from "node:crypto";

import type { AgentAuthAdapter } from "../transport/http-server.js";

export function createBearerTokenAuthAdapter(token: string): AgentAuthAdapter {
  if (token.length < 32)
    throw new Error("AGENT_SERVER_BEARER_TOKEN must contain at least 32 characters");
  const expected = Buffer.from(`Bearer ${token}`);

  return {
    async authenticate(request) {
      const authorization = request.headers.authorization;
      if (!authorization) return false;
      const actual = Buffer.from(authorization);
      return actual.byteLength === expected.byteLength && timingSafeEqual(actual, expected);
    },
  };
}
