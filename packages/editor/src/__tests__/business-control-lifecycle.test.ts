import { describe, expect, it, vi } from "vitest";

import { createControlDraftCoordinator } from "../stores/editor/controlDraftCoordinator";

describe("business control lifecycle", () => {
  it("latches a field terminal before a device/binding/rule command can observe it", () => {
    const coordinator = createControlDraftCoordinator({
      getDocumentRevision: () => 0,
      getBaselineSource: () => ({}),
      cancelStagePreview: vi.fn(),
      applyProjection: vi.fn(() => true),
      restoreProjection: vi.fn(),
      finishCommit: vi.fn(),
    });
    const token = coordinator.begin({
      owner: {},
      targetKey: "node:n1:binding:b1",
      fieldKey: "relativeVisual.fill",
      changed: true,
      restore: vi.fn(),
    });
    if (!token) throw new Error("Expected token");
    const commit = vi.fn(() => ({ status: "changed" as const }));
    expect(coordinator.commit(token, commit)?.status).toBe("changed");
    expect(coordinator.commit(token, commit)).toBeUndefined();
    expect(commit).toHaveBeenCalledOnce();
  });
});
