export interface AgentPrincipal {
  id: string;
}

export class AgentDocumentAccessDeniedError extends Error {
  constructor() {
    super("Agent document access denied.");
    this.name = "AgentDocumentAccessDeniedError";
  }
}

export function isAgentPrincipal(value: unknown): value is AgentPrincipal {
  if (typeof value !== "object" || value === null) return false;
  const id = Reflect.get(value, "id");
  return typeof id === "string" && id.length >= 1 && id.length <= 255 && id.trim() === id;
}
