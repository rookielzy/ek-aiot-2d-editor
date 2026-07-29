import { createApp, h, nextTick } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CanvasAgentSnapshot } from "@ek-aiot/2d-editor-agent";

import AgentDock from "../app/components/agent/AgentDock.vue";
import { EN_US_MESSAGES } from "../i18n/messages";

const destructiveSnapshot = {
  planningSessionId: "session-1",
  status: "awaiting_approval",
  transcript: [
    { role: "user", kind: "message", text: "Use the west loop" },
    { role: "agent", kind: "clarification", text: "West loop confirmed" },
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
    expect(root.textContent).toContain("1 node created");
    expect(root.textContent).toContain("1 node deleted");
    expect(root.textContent).toContain("2 connections removed");
    expect(root.querySelector('[aria-live="polite"]')).not.toBeNull();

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
