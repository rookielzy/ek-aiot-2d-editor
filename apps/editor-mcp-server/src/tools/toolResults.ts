import type { AgentToolDefinition } from "@ek-aiot/2d-editor-agent";

import { redactValue, toSafeClientError } from "../redaction";
import type { JsonValue, SafeClientError } from "../redaction";
import type { DocumentSource, LoadedDocument } from "../store/documentStore";

export interface ToolDocumentMetadata {
  source: DocumentSource;
  hash: string;
}

export interface ToolSuccessResult {
  ok: true;
  document: ToolDocumentMetadata;
  [key: string]: unknown;
}

export type ToolResult = ToolSuccessResult | SafeClientError;

export function toDocumentMetadata(loaded: LoadedDocument): ToolDocumentMetadata {
  return {
    source: loaded.source,
    hash: loaded.hash,
  };
}

export async function executeAgentTool(
  tool: AgentToolDefinition | undefined,
  input: object,
): Promise<unknown> {
  if (!tool) {
    return toSafeClientError(new Error("Agent tool is not available"), "agent-tool-not-found");
  }
  return tool.execute(input);
}

export function createTextSummary(toolName: string, result: unknown): string {
  const redacted = redactValue(result);
  if (typeof redacted === "object" && redacted !== null && !Array.isArray(redacted)) {
    const ok = (redacted as Record<string, JsonValue>).ok;
    const code = (redacted as Record<string, JsonValue>).code;
    return typeof code === "string" ? `${toolName}: ${code}` : `${toolName}: ok=${String(ok)}`;
  }
  return `${toolName}: completed`;
}

export function toJsonObject(value: unknown): Record<string, unknown> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return { value };
}
