import { describe, expect, it } from "vitest";

import { buildPlaygroundAgentRequest } from "../client/buildPlaygroundAgentRequest";
import { PlaygroundAgentAuditLog, redactSensitiveData } from "../server/auditLog";
import { testAgentInput } from "./fixtures";

function createAuditLog(): PlaygroundAgentAuditLog {
  return new PlaygroundAgentAuditLog(
    () => "audit-1",
    () => new Date("2026-05-18T00:00:00.000Z"),
  );
}

describe("PlaygroundAgentAuditLog", () => {
  it("records successful audit tool names and final status", () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查画布",
      requestId: "request-audit-log",
      ...testAgentInput,
    });
    const log = createAuditLog();

    const record = log.append({
      request,
      toolCalls: [{ name: "validate_editor_document", status: "ok", mode: "read" }],
      finalStatus: "ok",
    });

    expect(record).toEqual({
      id: "audit-1",
      timestamp: "2026-05-18T00:00:00.000Z",
      requestKind: "audit",
      promptSummary: "检查画布",
      documentHash: request.context.documentHash,
      documentRevision: undefined,
      selectedIdsCount: 1,
      toolCalls: [{ name: "validate_editor_document", status: "ok", mode: "read" }],
      proposalId: undefined,
      approvalStatus: undefined,
      finalStatus: "ok",
      errorSummary: undefined,
    });
  });

  it("records proposal and approval status without persistence", () => {
    const request = buildPlaygroundAgentRequest({
      kind: "approval_response",
      proposalId: "proposal-1",
      status: "denied",
      reason: "需要人工复核",
      requestId: "request-approval-log",
      ...testAgentInput,
    });
    const log = createAuditLog();

    const record = log.append({
      request,
      proposalId: "proposal-1",
      approvalStatus: "denied",
      finalStatus: "ok",
    });

    expect(record).toMatchObject({
      proposalId: "proposal-1",
      approvalStatus: "denied",
      finalStatus: "ok",
    });
    expect(log.list()).toHaveLength(1);
    log.clear();
    expect(log.list()).toHaveLength(0);
  });

  it("records safe model and tool errors", () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查失败",
      requestId: "request-error-log",
      ...testAgentInput,
    });

    const record = createAuditLog().append({
      request,
      toolCalls: [
        {
          name: "read_editor_context",
          status: "error",
          mode: "read",
          errorSummary: "safe failure",
        },
      ],
      finalStatus: "error",
      errorSummary: "Bearer demo-token failed for sk-1234567890",
    });

    expect(record).toMatchObject({
      finalStatus: "error",
      errorSummary: "Bearer [redacted] failed for [redacted]",
      toolCalls: [{ errorSummary: "safe failure" }],
    });
  });

  it("redacts token-like fields and supplied secret values", () => {
    const redacted = redactSensitiveData(
      {
        authorization: "Bearer demo-token",
        nested: {
          apiKey: "sk-secret",
          harmless: "demo-token",
          value: "visible",
        },
      },
      { sensitiveValues: ["demo-token"] },
    );

    expect(redacted).toEqual({
      authorization: "[redacted]",
      nested: {
        apiKey: "[redacted]",
        harmless: "[redacted]",
        value: "visible",
      },
    });
  });

  it("never stores known playground secret values from sanitized requests", () => {
    const request = buildPlaygroundAgentRequest({
      kind: "audit",
      prompt: "检查安全边界",
      requestId: "request-secret-log",
      ...testAgentInput,
    });

    const record = createAuditLog().append({
      request,
      finalStatus: "ok",
    });

    expect(JSON.stringify(record)).not.toContain("demo-token");
    expect(JSON.stringify(record)).not.toContain("OPENAI_API_KEY");
  });
});
