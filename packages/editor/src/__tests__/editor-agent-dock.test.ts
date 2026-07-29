import { createApp, h, nextTick } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CanvasAgentSnapshot } from "@ek-aiot/2d-editor-agent";

import AgentDock from "../app/components/agent/AgentDock.vue";
import { EN_US_MESSAGES, ZH_CN_MESSAGES } from "../i18n/messages";

const destructiveSnapshot = {
  planningSessionId: "session-1",
  status: "awaiting_approval",
  transcript: [
    { id: "message-1", role: "user", kind: "message", text: "Use the west loop" },
    {
      id: "message-2",
      role: "agent",
      kind: "clarification",
      text: "West loop confirmed",
    },
    { id: "message-3", role: "agent", kind: "plan", text: "Replace the old pump" },
    {
      id: "message-4",
      role: "system",
      kind: "status",
      status: "plan_revising",
      detail: "The document changed",
    },
    {
      id: "message-5",
      role: "agent",
      kind: "plan_candidate",
      text: '{\n  "attempt": 1,\n  "candidate": { "planId": "plan-2" }\n}',
    },
    {
      id: "message-6",
      role: "agent",
      kind: "validation_feedback",
      text: '{\n  "attempt": 1,\n  "outcome": "invalid"\n}',
    },
  ],
  pendingQuestion: null,
  proposedPlan: {
    schemaVersion: 1,
    planId: "plan-1",
    planningSessionId: "session-1",
    baseDocumentRevision: 0,
    baseMaterialCatalogRevision: "materials-1",
    intentSummary: "Replace the old pump",
    operations: [],
    unresolvedBindings: [],
  },
  compiledPlan: null,
  impactSummary: {
    createdNodeIds: ["pump-new"],
    modifiedNodeIds: [],
    deletedNodeIds: ["pump-old"],
    createdConnectionIds: [],
    deletedConnectionIds: ["pipe-old"],
    upsertedBindings: [],
    deletedBindings: [],
    cascadedPipeIds: ["pipe-cascade"],
    pendingBindingIds: [],
    defaultsApplied: [],
    warnings: [],
    requiresEnhancedConfirmation: true,
  },
  compilerFeedback: null,
  error: null,
  editorMutationLocked: false,
  recoveryStatus: "confirmed",
} satisfies CanvasAgentSnapshot;

describe("AgentDock", () => {
  let unmount: (() => void) | null = null;

  afterEach(() => {
    unmount?.();
    unmount = null;
  });

  it("uses deterministic impact as the approval authority and gates destructive execution", async () => {
    const approve = vi.fn();
    const root = document.createElement("div");
    document.body.append(root);
    // The test app intentionally mounts the component under review directly.
    // eslint-disable-next-line vue/one-component-per-file
    const app = createApp(AgentDock, {
      snapshot: destructiveSnapshot,
      messages: EN_US_MESSAGES.agent,
      onApprove: approve,
    });
    app.mount(root);
    unmount = () => app.unmount();
    await nextTick();

    expect(root.textContent).toContain("Replace the old pump");
    expect(root.textContent).toContain("Use the west loop");
    expect(root.textContent).toContain("West loop confirmed");
    expect(root.textContent).toContain("The plan needs revision");
    expect(root.textContent).toContain("The document changed");
    expect(root.textContent).toContain("1 node created");
    expect(root.textContent).toContain("1 node deleted");
    expect(root.textContent).toContain("2 connections removed");
    expect(root.textContent).not.toContain("Diagnostic ID");
    expect(root.querySelector('[aria-live="polite"]')).not.toBeNull();
    const conversation = root.querySelector('[role="log"]');
    expect(conversation?.getAttribute("aria-label")).toBe(EN_US_MESSAGES.agent.conversation);
    const entries = conversation?.querySelectorAll("[data-transcript-id]");
    expect(entries).toHaveLength(6);
    expect([...entries!].map((entry) => entry.getAttribute("data-role"))).toEqual([
      "user",
      "agent",
      "agent",
      "system",
      "agent",
      "agent",
    ]);
    expect(root.textContent).toContain("Plan candidate");
    expect(root.textContent).toContain('"planId": "plan-2"');
    expect(root.textContent).toContain("Validation feedback");

    const executeButton = [...root.querySelectorAll("button")].find(
      (button) => button.textContent?.trim() === EN_US_MESSAGES.agent.execute,
    );
    expect(executeButton).toBeDefined();
    expect(executeButton?.disabled).toBe(true);

    const checkbox = root.querySelector<HTMLInputElement>('input[type="checkbox"]');
    checkbox?.click();
    await nextTick();
    expect(executeButton?.disabled).toBe(false);

    executeButton?.click();
    expect(approve).toHaveBeenCalledWith({ enhancedConfirmation: true });
  });

  it("renders the diagnostic ID separately from a failed request message", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    const failedSnapshot = {
      ...destructiveSnapshot,
      status: "failed",
      error: {
        code: "PLAN_VALIDATION_FAILED",
        message: "Invalid plan",
        retryable: false,
        source: "protocol",
        diagnosticId: "diagnostic-1",
      },
    } satisfies CanvasAgentSnapshot;
    // eslint-disable-next-line vue/one-component-per-file
    const app = createApp(AgentDock, {
      snapshot: failedSnapshot,
      messages: EN_US_MESSAGES.agent,
    });
    app.mount(root);
    unmount = () => app.unmount();
    await nextTick();

    expect(root.querySelector('[role="alert"]')?.textContent).toContain("Invalid plan");
    expect(root.textContent).toContain("Diagnostic ID: diagnostic-1");
  });

  it("keeps the conversation pinned to the latest message", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    const snapshot = {
      ...destructiveSnapshot,
      transcript: destructiveSnapshot.transcript.slice(0, 1),
    };
    // eslint-disable-next-line vue/one-component-per-file
    const app = createApp({
      data: () => ({ snapshot }),
      render() {
        return h(AgentDock, { snapshot: this.snapshot, messages: EN_US_MESSAGES.agent });
      },
    });
    const instance = app.mount(root) as unknown as { snapshot: CanvasAgentSnapshot };
    unmount = () => app.unmount();
    await nextTick();

    const conversation = root.querySelector<HTMLElement>('[role="log"]');
    if (!conversation) throw new Error("Missing conversation log");
    Object.defineProperty(conversation, "scrollHeight", { configurable: true, value: 640 });
    Object.defineProperty(conversation, "clientHeight", { configurable: true, value: 160 });
    instance.snapshot = destructiveSnapshot;
    await nextTick();
    await nextTick();

    expect(conversation.scrollTop).toBe(640);
  });

  it("omits zero-value impact entries for Chinese labels", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    // eslint-disable-next-line vue/one-component-per-file
    const app = createApp(AgentDock, {
      snapshot: destructiveSnapshot,
      messages: ZH_CN_MESSAGES.agent,
    });
    app.mount(root);
    unmount = () => app.unmount();
    await nextTick();

    expect(root.textContent).toContain("1个节点已创建");
    expect(root.textContent).not.toContain("0个节点已修改");
    expect(root.textContent).not.toContain("0条警告");
  });

  it("uses a unique prompt label target for each editor instance", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    // The test app intentionally renders two instances to verify unique DOM associations.
    // eslint-disable-next-line vue/one-component-per-file
    const app = createApp({
      render: () =>
        h("div", [
          h(AgentDock, { snapshot: destructiveSnapshot, messages: EN_US_MESSAGES.agent }),
          h(AgentDock, { snapshot: destructiveSnapshot, messages: EN_US_MESSAGES.agent }),
        ]),
    });
    app.mount(root);
    unmount = () => app.unmount();
    await nextTick();

    const [firstInput, secondInput] = root.querySelectorAll("textarea");
    const [firstLabel, secondLabel] = root.querySelectorAll<HTMLLabelElement>("label.sr-only");
    expect(firstInput?.id).toBeTruthy();
    expect(secondInput?.id).toBeTruthy();
    expect(firstInput?.id).not.toBe(secondInput?.id);
    expect(firstLabel?.htmlFor).toBe(firstInput?.id);
    expect(secondLabel?.htmlFor).toBe(secondInput?.id);
  });
});
