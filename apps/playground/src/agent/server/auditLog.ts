import type { EditorDocument } from "@ek-aiot/2d-editor";
import type {
  PlaygroundAgentApprovalStatus,
  PlaygroundAgentRequest,
  PlaygroundAgentRequestKind,
  PlaygroundAgentToolCallTrace,
} from "../types";
import { isRecord } from "../types";

export interface AgentAuditRecord {
  id: string;
  timestamp: string;
  requestKind: PlaygroundAgentRequestKind;
  promptSummary?: string;
  documentHash: string;
  documentRevision?: string;
  selectedIdsCount: number;
  toolCalls: PlaygroundAgentToolCallTrace[];
  proposalId?: string;
  approvalStatus?: PlaygroundAgentApprovalStatus;
  finalStatus: "ok" | "error";
  errorSummary?: string;
}

export interface CreateAuditRecordInput {
  request: PlaygroundAgentRequest;
  toolCalls?: readonly PlaygroundAgentToolCallTrace[];
  proposalId?: string;
  approvalStatus?: PlaygroundAgentApprovalStatus;
  finalStatus: "ok" | "error";
  errorSummary?: string;
}

export interface RedactionOptions {
  sensitiveValues?: readonly unknown[];
}

const SENSITIVE_KEY_PATTERN =
  /(^|[_-])(authorization|cookie|token|apikey|api_key|key|password|secret)([_-]|$)/i;
const MAX_PROMPT_SUMMARY_LENGTH = 240;

function summarizePrompt(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const normalized = redactSensitiveText(value).replace(/\s+/g, " ").trim();
  if (normalized.length <= MAX_PROMPT_SUMMARY_LENGTH) return normalized;
  return `${normalized.slice(0, MAX_PROMPT_SUMMARY_LENGTH - 1)}…`;
}

export function redactSensitiveText(value: string): string {
  return value
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, "[redacted]")
    .replace(/\bBearer\s+[^\s,;]+/gi, "Bearer [redacted]");
}

function redactDocumentText(value: string): string {
  return value
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, "[redacted]")
    .replace(/\bBearer\s+(?!\$\{)[^\s,;]+/gi, "Bearer [redacted]");
}

function redactDocumentValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => redactDocumentValue(item));

  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, entryValue]) => [
        key,
        key !== "key" && SENSITIVE_KEY_PATTERN.test(key)
          ? "[redacted]"
          : redactDocumentValue(entryValue),
      ]),
    );
  }

  if (typeof value === "string") return redactDocumentText(value);
  return value;
}

export function redactEditorDocumentForAgent(document: EditorDocument): EditorDocument {
  return redactDocumentValue(document) as EditorDocument;
}

function isSensitiveValue(value: unknown, options: RedactionOptions): boolean {
  if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
    return false;
  }

  const serialized = String(value);
  if (serialized.length === 0) return false;

  return (options.sensitiveValues ?? []).some((sensitive) => {
    if (sensitive === null || sensitive === undefined) return false;
    return serialized === String(sensitive);
  });
}

export function redactSensitiveData(value: unknown, options: RedactionOptions = {}): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item, options));
  }

  if (!isRecord(value)) {
    return isSensitiveValue(value, options) ? "[redacted]" : value;
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, entryValue]) => [
      key,
      SENSITIVE_KEY_PATTERN.test(key) ? "[redacted]" : redactSensitiveData(entryValue, options),
    ]),
  );
}

export class PlaygroundAgentAuditLog {
  readonly records: AgentAuditRecord[] = [];

  private readonly createId: () => string;

  private readonly now: () => Date;

  constructor(
    createId: () => string = () =>
      `audit-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    now: () => Date = () => new Date(),
  ) {
    this.createId = createId;
    this.now = now;
  }

  append(input: CreateAuditRecordInput): AgentAuditRecord {
    const prompt = input.request.kind === "approval_response" ? undefined : input.request.prompt;
    const record: AgentAuditRecord = {
      id: this.createId(),
      timestamp: this.now().toISOString(),
      requestKind: input.request.kind,
      promptSummary: summarizePrompt(prompt),
      documentHash: input.request.context.documentHash,
      documentRevision: input.request.context.documentRevision,
      selectedIdsCount: input.request.context.selectedNodeIds.length,
      toolCalls: (input.toolCalls ?? []).map((trace) => ({
        ...trace,
        ...(trace.errorSummary ? { errorSummary: redactSensitiveText(trace.errorSummary) } : {}),
      })),
      proposalId: input.proposalId,
      approvalStatus: input.approvalStatus,
      finalStatus: input.finalStatus,
      errorSummary: input.errorSummary ? redactSensitiveText(input.errorSummary) : undefined,
    };
    this.records.push(record);
    return record;
  }

  list(): AgentAuditRecord[] {
    return [...this.records];
  }

  clear(): void {
    this.records.splice(0, this.records.length);
  }
}

export const playgroundAgentAuditLog = new PlaygroundAgentAuditLog();
