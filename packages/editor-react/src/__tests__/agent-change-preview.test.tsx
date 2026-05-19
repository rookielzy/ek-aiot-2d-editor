import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

import {
  EditorSchemaVersion,
  createDefaultCanvasConfig,
  type EditorDocument,
} from "@ek-aiot/2d-editor-core";

import { AgentChangePreview } from "../components/agent/AgentChangePreview";
import { DEFAULT_REACT_EDITOR_MESSAGES } from "../i18n/messages";
import type {
  ReactEditorAgentPendingProposal,
  ReactEditorAgentProposalApplyState,
} from "../types/agent";

function createDoc(backgroundColor = "#ffffff"): EditorDocument {
  const canvas = createDefaultCanvasConfig();
  canvas.backgroundColor = backgroundColor;
  return { schemaVersion: EditorSchemaVersion, canvas, nodes: [] };
}

function createProposal(
  params: Partial<ReactEditorAgentPendingProposal> = {},
): ReactEditorAgentPendingProposal {
  const baselineDocument = createDoc("#ffffff");
  const candidateDocument = createDoc("#000000");
  return {
    id: "proposal-1",
    summary: "调整画布背景",
    rationale: "提高对比度",
    risk: "high",
    affected: [{ kind: "canvas", label: "画布" }],
    candidateDocument,
    status: "pending",
    baselineDocument,
    baselineHash: "baseline",
    candidateHash: "candidate",
    candidateValidation: { valid: true },
    diff: {
      records: [
        {
          id: "canvas-1",
          kind: "canvas",
          path: "canvas.backgroundColor",
          affected: [{ kind: "canvas", label: "画布背景" }],
          beforeSummary: "#ffffff",
          afterSummary: "#000000",
          risk: "high",
          requiresReview: true,
        },
      ],
      summary: {
        total: 1,
        highRiskCount: 1,
        destructiveCount: 0,
        truncated: false,
        omittedCount: 0,
      },
    },
    ...params,
  };
}

async function render(
  proposal: ReactEditorAgentPendingProposal | null,
  applyState: ReactEditorAgentProposalApplyState = { canApply: true },
): Promise<{ container: HTMLDivElement; root: Root; approve: ReturnType<typeof vi.fn> }> {
  const approve = vi.fn(async () => true);
  const reject = vi.fn(async () => true);
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <AgentChangePreview
        proposal={proposal}
        applyState={applyState}
        applying={false}
        messages={DEFAULT_REACT_EDITOR_MESSAGES}
        resolveAffectedLabel={(affected) => affected.label ?? affected.id ?? affected.kind}
        onApprove={approve}
        onReject={reject}
      />,
    );
  });
  return { container, root, approve };
}

describe("AgentChangePreview", () => {
  it("展示 proposal summary、risk、affected nodes 和 diff 摘要", async () => {
    const { container, root } = await render(createProposal());

    expect(container.textContent).toContain("调整画布背景");
    expect(container.textContent).toContain("风险: high");
    expect(container.textContent).toContain("画布背景");
    expect(container.textContent).toContain("#ffffff");
    expect(container.textContent).toContain("#000000");

    await act(async () => root.unmount());
  });

  it("无 diff 或 stale block 时禁用应用按钮", async () => {
    const proposal = createProposal({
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
    });
    const { container, root, approve } = await render(proposal, {
      canApply: false,
      reason: "当前文档已变化，请重新生成 proposal",
    });

    const applyButton = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "应用变更",
    );
    expect(applyButton).toBeInstanceOf(HTMLButtonElement);
    expect((applyButton as HTMLButtonElement).disabled).toBe(true);
    expect(container.textContent).toContain("候选文档没有变化");
    expect(container.textContent).toContain("当前文档已变化");
    expect(approve).not.toHaveBeenCalled();

    await act(async () => root.unmount());
  });
});
