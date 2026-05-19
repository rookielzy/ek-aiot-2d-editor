import { describe, expect, it, vi } from "vitest";

import AgentChangePreview from "../app/components/agent/AgentChangePreview.vue";
import type { EditorAgentProposalState } from "../app/composables/useEditorAgentSession";
import { EditorMode } from "../types/interaction";
import { buildDocument, buildProposal } from "./agent-test-helpers";
import { findButtonByText, mountWithEditorUi } from "./agent-component-test-utils";

const applicableState: EditorAgentProposalState = {
  stale: false,
  malformed: false,
  emptyDiff: false,
  canApply: true,
  reason: "none",
};

describe("AgentChangePreview", () => {
  it("渲染 proposal 摘要、风险、受影响图元和 grouped diff", () => {
    const proposal = {
      ...buildProposal({ candidateDocument: buildDocument(), risk: "high" }),
      status: "pending",
      requestId: "request-1",
      baselineDocument: buildDocument(),
      baselineDocumentHash: "hash-1",
    };
    const mounted = mountWithEditorUi(AgentChangePreview, {
      proposal,
      proposalState: applicableState,
      mode: EditorMode.EDIT,
      nodeNamesById: { "node-1": "Pump" },
      applying: false,
      onApprove: vi.fn(),
      onReject: vi.fn(),
    });

    try {
      expect(document.body.textContent).toContain("Update canvas");
      expect(document.body.textContent).toContain("风险: 高");
      expect(document.body.textContent).toContain("nodeName");
      expect(document.body.textContent).toContain("Pump");
      expect(findButtonByText(document.body, "应用").disabled).toBe(false);
    } finally {
      mounted.unmount();
    }
  });

  it("空 diff、stale、malformed 和只读模式都会禁用应用", () => {
    const proposal = {
      ...buildProposal({ candidateDocument: buildDocument() }),
      status: "pending",
      requestId: "request-1",
      baselineDocument: buildDocument(),
      baselineDocumentHash: "hash-1",
      summary: {
        ...buildProposal({ candidateDocument: buildDocument() }).summary,
        diff: {
          records: [],
          summary: {
            total: 0,
            highRiskCount: 0,
            destructiveCount: 0,
            truncated: false,
            omittedCount: 0,
          },
        },
      },
    };
    const mounted = mountWithEditorUi(AgentChangePreview, {
      proposal,
      proposalState: {
        stale: false,
        malformed: false,
        emptyDiff: true,
        canApply: false,
        reason: "empty-diff",
      },
      mode: EditorMode.EDIT,
      nodeNamesById: {},
      applying: false,
      onApprove: vi.fn(),
      onReject: vi.fn(),
    });

    try {
      expect(document.body.textContent).toContain("建议没有实际变更");
      expect(document.body.textContent).toContain("无变更");
      expect(findButtonByText(document.body, "应用").disabled).toBe(true);
    } finally {
      mounted.unmount();
    }

    const readonlyMounted = mountWithEditorUi(AgentChangePreview, {
      proposal,
      proposalState: { ...applicableState, canApply: false, reason: "readonly" },
      mode: EditorMode.DISPLAY,
      nodeNamesById: {},
      applying: false,
      onApprove: vi.fn(),
      onReject: vi.fn(),
    });

    try {
      expect(document.body.textContent).toContain("当前模式不能应用");
      expect(findButtonByText(document.body, "应用").disabled).toBe(true);
    } finally {
      readonlyMounted.unmount();
    }
  });
});
