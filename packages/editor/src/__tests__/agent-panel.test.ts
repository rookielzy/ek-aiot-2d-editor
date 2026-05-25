import { computed, nextTick, ref } from "vue";
import { describe, expect, it, vi } from "vitest";

import AgentPanel from "../app/components/agent/AgentPanel.vue";
import type { EditorAgentSession } from "../app/composables/useEditorAgentSession";
import { EditorMode } from "../types/interaction";
import { buildProposal } from "./agent-test-helpers";
import { findButtonByText, inputText, mountWithEditorUi } from "./agent-component-test-utils";

function createSession(overrides: Partial<EditorAgentSession> = {}): EditorAgentSession {
  const session = {
    status: ref("idle"),
    applying: ref(false),
    latestAudit: ref({
      ok: true,
      kind: "audit",
      answer: "ok",
      auditRecordId: "audit-1",
      issues: [
        {
          id: "issue-1",
          code: "missing-binding",
          severity: "warning",
          category: "binding",
          message: "Missing binding",
          affected: [{ kind: "node", id: "node-1" }],
        },
      ],
      toolCalls: [{ name: "validate_document", status: "ok" }],
    }),
    latestResponse: ref({
      ok: true,
      kind: "audit",
      answer: "ok",
      auditRecordId: "audit-1",
      issues: [],
      toolCalls: [{ name: "validate_document", status: "ok" }],
    }),
    currentAnswer: computed(() => "ok"),
    currentToolCalls: computed(() => [{ name: "validate_document", status: "ok" }]),
    pendingProposal: ref(null),
    proposalState: computed(() => ({
      stale: false,
      malformed: false,
      emptyDiff: false,
      canApply: false,
      reason: "malformed",
    })),
    error: ref(null),
    auditWarning: ref(null),
    runAudit: vi.fn(async () => null),
    runProposal: vi.fn(async () => null),
    applyProposal: vi.fn(async () => null),
    rejectProposal: vi.fn(async () => null),
    reset: vi.fn(),
    ...overrides,
  };

  return session as EditorAgentSession;
}

describe("AgentPanel", () => {
  it("打开抽屉、渲染 audit issue，并支持关闭", async () => {
    const onClose = vi.fn();
    const session = createSession();
    const mounted = mountWithEditorUi(AgentPanel, {
      open: true,
      mode: EditorMode.EDIT,
      session,
      nodeNamesById: { "node-1": "Pump" },
      onApplyProposal: vi.fn(),
      onClose,
    });

    try {
      expect(document.body.textContent).toContain("智能助手");
      expect(document.body.textContent).toContain("Missing binding");
      expect(document.body.textContent).toContain("Pump");

      findButtonByText(document.body, "关闭").click();
      await nextTick();
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      mounted.unmount();
    }
  });

  it("点击 audit 调用 session，preview/display 下 proposal 仍禁用", async () => {
    const session = createSession();
    const mounted = mountWithEditorUi(AgentPanel, {
      open: true,
      mode: EditorMode.PREVIEW,
      session,
      nodeNamesById: {},
      onApplyProposal: vi.fn(),
      onClose: vi.fn(),
    });

    try {
      const textarea = document.body.querySelector("textarea");
      if (!(textarea instanceof HTMLTextAreaElement)) throw new Error("textarea not found");
      inputText(textarea, "检查画布");
      await nextTick();

      findButtonByText(document.body, "质检").click();
      await nextTick();

      expect(session.runAudit).toHaveBeenCalledWith("检查画布");
      expect(findButtonByText(document.body, "生成建议").disabled).toBe(true);
    } finally {
      mounted.unmount();
    }
  });

  it("展示 runtime error 和非阻塞 audit warning", () => {
    const session = createSession({
      error: ref({ code: "model_error", message: "Model failed", auditRecordId: "audit-2" }),
      auditWarning: ref("approval hook failed"),
      pendingProposal: ref(buildProposal({ id: "proposal-1" }) as never),
    });
    const mounted = mountWithEditorUi(AgentPanel, {
      open: true,
      mode: EditorMode.EDIT,
      session,
      nodeNamesById: {},
      onApplyProposal: vi.fn(),
      onClose: vi.fn(),
    });

    try {
      expect(document.body.textContent).toContain("Model failed");
      expect(document.body.textContent).toContain("audit-2");
      expect(document.body.textContent).toContain("审计记录失败");
      expect(document.body.textContent).toContain("approval hook failed");
    } finally {
      mounted.unmount();
    }
  });

  it("展示流式状态和增量回答", () => {
    const session = createSession({
      status: ref("streaming"),
      currentAnswer: computed(() => "正在检查画布"),
      currentToolCalls: computed(() => [{ name: "list_editor_nodes", status: "ok" }]),
      latestResponse: ref(null),
    });
    const mounted = mountWithEditorUi(AgentPanel, {
      open: true,
      mode: EditorMode.EDIT,
      session,
      nodeNamesById: {},
      onApplyProposal: vi.fn(),
      onClose: vi.fn(),
    });

    try {
      expect(document.body.textContent).toContain("生成中");
      expect(document.body.textContent).toContain("正在检查画布");
      expect(document.body.textContent).toContain("list_editor_nodes");
    } finally {
      mounted.unmount();
    }
  });
});
