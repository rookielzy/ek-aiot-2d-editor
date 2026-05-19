import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

import { EditorMode } from "@ek-aiot/2d-editor-core";

import { AgentPanel } from "../components/agent/AgentPanel";
import type { UseEditorAgentSessionResult } from "../hooks/useEditorAgentSession";
import { DEFAULT_REACT_EDITOR_MESSAGES } from "../i18n/messages";

function createSession(
  overrides: Partial<UseEditorAgentSessionResult> = {},
): UseEditorAgentSessionResult {
  return {
    status: "idle",
    activeRequest: null,
    error: null,
    latestAudit: null,
    pendingProposal: null,
    applying: false,
    applyError: null,
    approvalWarning: null,
    lastApprovalResponse: null,
    runAudit: vi.fn(async () => undefined),
    requestProposal: vi.fn(async () => undefined),
    applyProposal: vi.fn(async () => true),
    rejectProposal: vi.fn(async () => true),
    resetError: vi.fn(),
    clearProposal: vi.fn(),
    buildRequest: vi.fn(() => {
      throw new Error("unused");
    }),
    getPendingProposalApplyState: vi.fn(() => ({ canApply: false, reason: "没有待确认变更" })),
    ...overrides,
  };
}

async function renderPanel(
  session: UseEditorAgentSessionResult,
  mode: EditorMode = EditorMode.EDIT,
): Promise<{ container: HTMLDivElement; root: Root }> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <AgentPanel
        open
        mode={mode}
        messages={DEFAULT_REACT_EDITOR_MESSAGES}
        session={session}
        resolveAffectedLabel={(affected) => affected.label ?? affected.id ?? affected.kind}
        onClose={vi.fn()}
      />,
    );
  });
  return { container, root };
}

async function click(element: Element | null): Promise<void> {
  if (!(element instanceof HTMLElement)) throw new Error("Missing element");
  await act(async () => {
    element.click();
  });
}

async function changeTextarea(textarea: HTMLTextAreaElement, value: string): Promise<void> {
  await act(async () => {
    const descriptor = Object.getOwnPropertyDescriptor(textarea.constructor.prototype, "value");
    descriptor?.set?.call(textarea, value);
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    textarea.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

describe("AgentPanel", () => {
  it("点击 audit/proposal 调用 session，并展示 grouped issues 与 affected label", async () => {
    const session = createSession({
      latestAudit: {
        id: "audit-1",
        status: "warning",
        summary: "发现 1 个问题",
        issues: [
          {
            id: "issue-1",
            code: "runtime-feature-without-device",
            severity: "warning",
            category: "binding",
            message: "节点缺少 deviceId",
            affected: [{ kind: "node", id: "node-1", label: "冷却塔" }],
          },
        ],
        toolCalls: [{ name: "validateDocument", status: "success" }],
      },
    });
    const { container, root } = await renderPanel(session);

    expect(container.textContent).toContain("Agent 助手");
    expect(container.textContent).toContain("发现 1 个问题");
    expect(container.textContent).toContain("冷却塔");
    expect(container.textContent).toContain("validateDocument");

    await click(
      [...container.querySelectorAll("button")].find(
        (button) => button.textContent === "运行质检",
      ) ?? null,
    );
    expect(session.runAudit).toHaveBeenCalledTimes(1);

    const textarea = container.querySelector("textarea");
    if (!(textarea instanceof HTMLTextAreaElement)) throw new Error("Missing textarea");
    await changeTextarea(textarea, "把背景改暗");
    await click(
      [...container.querySelectorAll("button")].find(
        (button) => button.textContent === "生成变更",
      ) ?? null,
    );
    expect(session.requestProposal).toHaveBeenCalledWith("把背景改暗");

    await act(async () => root.unmount());
  });

  it("display 模式仍可 audit，但禁用 proposal", async () => {
    const session = createSession();
    const { container, root } = await renderPanel(session, EditorMode.DISPLAY);

    const auditButton = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "运行质检",
    );
    const proposalButton = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "生成变更",
    );
    expect((auditButton as HTMLButtonElement).disabled).toBe(false);
    expect((proposalButton as HTMLButtonElement).disabled).toBe(true);
    expect(container.textContent).toContain("当前模式只读");

    await act(async () => root.unmount());
  });
});
