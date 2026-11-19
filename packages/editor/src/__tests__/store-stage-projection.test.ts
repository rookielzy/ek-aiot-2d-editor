import { createUuid } from "@ek-aiot/uuid";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createEditorStore } from "../stores/editor.store";
import { getEditorStoreRuntime } from "../stores/editorStoreRuntime";

describe("store stage projection", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("shares a JSON-only preview between hosts without changing the canonical document", () => {
    const store = createEditorStore(`projection-${createUuid()}`)();
    const runtime = getEditorStoreRuntime(store);
    if (!runtime) throw new Error("Missing editor store runtime");
    const coordinator = runtime.controlDraftCoordinator;
    const owner = {};
    const token = coordinator.begin({
      owner,
      targetKey: "canvas",
      fieldKey: "backgroundColor",
      changed: true,
      restore: vi.fn(),
    });
    if (!token) throw new Error("Expected a draft token");

    const baselineRevision = store.projectionRevision;
    expect(coordinator.preview(token, { kind: "canvas-background", color: "#abcdef" })).toBe(true);

    expect(store.exportDocument().canvas.backgroundColor).toBe("#ffffff");
    expect(runtime.getStageProjection().canvas.backgroundColor).toBe("#abcdef");
    expect(store.projectionRevision).toBe(baselineRevision + 1);
    expect(JSON.stringify(store.$state)).toBe('{"projectionRevision":1}');
  });

  it("clears the projection as part of a changed commit and owner cleanup is local", () => {
    const store = createEditorStore(`projection-commit-${createUuid()}`)();
    const runtime = getEditorStoreRuntime(store);
    if (!runtime) throw new Error("Missing editor store runtime");
    const ownerA = {};
    const ownerB = {};
    const restoreA = vi.fn();
    const tokenA = runtime.controlDraftCoordinator.begin({
      owner: ownerA,
      targetKey: "canvas",
      fieldKey: "backgroundColor",
      changed: true,
      restore: restoreA,
    });
    if (!tokenA) throw new Error("Expected a draft token");
    runtime.controlDraftCoordinator.preview(tokenA, {
      kind: "canvas-background",
      color: "#abcdef",
    });
    const tokenB = runtime.controlDraftCoordinator.begin({
      owner: ownerB,
      targetKey: "canvas",
      fieldKey: "backgroundColor",
      changed: true,
      restore: vi.fn(),
    });
    if (!tokenB) throw new Error("Expected a draft token");
    expect(restoreA).toHaveBeenCalledOnce();
    expect(runtime.cancelOwnerControlDrafts(ownerA)).toBe(false);

    runtime.controlDraftCoordinator.preview(tokenB, {
      kind: "canvas-background",
      color: "#123456",
    });
    const result = runtime.controlDraftCoordinator.commit(tokenB, () =>
      store.setCanvasBackgroundColor("#123456"),
    );
    expect(result?.status).toBe("changed");
    expect(runtime.getStageProjection().canvas).toBe(store.canvas);
    expect(store.exportDocument().canvas.backgroundColor).toBe("#123456");
  });
});
