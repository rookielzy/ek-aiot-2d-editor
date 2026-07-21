import { describe, expect, it, vi } from "vitest";

import {
  createControlDraftCoordinator,
  type ControlDraftProjectionDescriptor,
} from "../stores/editor/controlDraftCoordinator";

function createAdapter() {
  return {
    getDocumentRevision: vi.fn(() => 7),
    getBaselineSource: vi.fn(() => ({ revision: 7 })),
    cancelStagePreview: vi.fn(),
    applyProjection: vi.fn(() => true),
    restoreProjection: vi.fn(),
    finishCommit: vi.fn(),
  };
}

const canvasPreview: ControlDraftProjectionDescriptor = {
  kind: "canvas-background",
  color: "#abcdef",
};

describe("control draft lifecycle", () => {
  it("does not create a token until the control has an actual change", () => {
    const adapter = createAdapter();
    const coordinator = createControlDraftCoordinator(adapter);

    expect(
      coordinator.begin({
        owner: {},
        targetKey: "canvas",
        fieldKey: "backgroundColor",
        changed: false,
        restore: vi.fn(),
      }),
    ).toBeNull();
    expect(adapter.cancelStagePreview).not.toHaveBeenCalled();
  });

  it("latches the first terminal before calling the external command", () => {
    const adapter = createAdapter();
    const coordinator = createControlDraftCoordinator(adapter);
    const token = coordinator.begin({
      owner: {},
      targetKey: "canvas",
      fieldKey: "backgroundColor",
      changed: true,
      restore: vi.fn(),
    });
    if (!token) throw new Error("Expected a draft token");

    expect(coordinator.preview(token, canvasPreview)).toBe(true);
    const commit = vi.fn(() => {
      expect(coordinator.isActive(token)).toBe(false);
      return { status: "changed" as const };
    });

    expect(coordinator.commit(token, commit)).toEqual({ status: "changed" });
    expect(coordinator.commit(token, commit)).toBeUndefined();
    expect(commit).toHaveBeenCalledOnce();
    expect(adapter.restoreProjection).toHaveBeenCalledWith(false);
    expect(adapter.finishCommit).toHaveBeenCalledWith(true);
  });

  it("cancels the preceding draft and ignores stale owner cleanup", () => {
    const adapter = createAdapter();
    const coordinator = createControlDraftCoordinator(adapter);
    const ownerA = {};
    const ownerB = {};
    const restoreA = vi.fn();
    const restoreB = vi.fn();
    const first = coordinator.begin({
      owner: ownerA,
      targetKey: "canvas",
      fieldKey: "backgroundColor",
      changed: true,
      restore: restoreA,
    });
    const second = coordinator.begin({
      owner: ownerB,
      targetKey: "node:b",
      fieldKey: "appearance.fill",
      changed: true,
      restore: restoreB,
    });
    if (!first || !second) throw new Error("Expected draft tokens");

    expect(restoreA).toHaveBeenCalledOnce();
    expect(coordinator.cancelOwner(ownerA)).toBe(false);
    expect(coordinator.isActive(second)).toBe(true);
    expect(coordinator.cancelOwner(ownerB)).toBe(true);
    expect(restoreB).toHaveBeenCalledOnce();
    expect(coordinator.preview(first, canvasPreview)).toBe(false);
  });

  it("recovers a rejected preview and a no-op terminal with one restore", () => {
    const adapter = createAdapter();
    adapter.applyProjection.mockReturnValueOnce(false);
    const restore = vi.fn();
    const coordinator = createControlDraftCoordinator(adapter);
    const rejected = coordinator.begin({
      owner: {},
      targetKey: "canvas",
      fieldKey: "backgroundColor",
      changed: true,
      restore,
    });
    if (!rejected) throw new Error("Expected a draft token");
    expect(coordinator.preview(rejected, canvasPreview)).toBe(false);
    expect(restore).toHaveBeenCalledOnce();

    const noOp = coordinator.begin({
      owner: {},
      targetKey: "canvas",
      fieldKey: "backgroundColor",
      changed: true,
      restore,
    });
    if (!noOp) throw new Error("Expected a draft token");
    coordinator.preview(noOp, canvasPreview);
    expect(coordinator.commit(noOp, () => ({ status: "no-op" as const }))).toEqual({
      status: "no-op",
    });
    expect(restore).toHaveBeenCalledTimes(2);
    expect(adapter.finishCommit).toHaveBeenLastCalledWith(false);
  });
});
