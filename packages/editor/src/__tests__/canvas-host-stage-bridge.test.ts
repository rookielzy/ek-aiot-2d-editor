import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createEditorStore } from "../stores/editor.store";
import {
  createStageRegistrationRegistry,
  getEditorStoreRuntime,
} from "../stores/editorStoreRuntime";
import { classifyStageVisualPatches } from "../canvas/stageSync";
import { EditorTool } from "../types/interaction";

describe("CanvasHost Stage bridge", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("maps pure position patches to one move intent, transform fields to one transform intent, and rejects unknown patches", () => {
    expect(
      classifyStageVisualPatches([
        { id: "a", patch: { x: 10, y: 20 } },
        { id: "b", patch: { x: 30, y: 40 } },
      ]),
    ).toEqual({
      kind: "move",
      patches: [
        { id: "a", patch: { x: 10, y: 20 } },
        { id: "b", patch: { x: 30, y: 40 } },
      ],
    });
    expect(classifyStageVisualPatches([{ id: "a", patch: { width: 200, x: 10 } }])).toEqual({
      kind: "transform",
      patches: [{ id: "a", patch: { width: 200, x: 10 } }],
    });
    expect(classifyStageVisualPatches([{ id: "a", patch: { opacity: 0.5 } }])).toBeNull();
    expect(classifyStageVisualPatches([{ id: "a", patch: {} }])).toBeNull();
  });

  it("keeps each Stage registration opaque, owner-local cancellation scoped, and stale cleanup harmless", () => {
    const registry = createStageRegistrationRegistry();
    const ownerA = {};
    const ownerB = {};
    const cancelA1 = vi.fn();
    const cancelA2 = vi.fn();
    const cancelB = vi.fn();
    const unregisterA1 = registry.registerStage(ownerA, cancelA1);
    const unregisterA2 = registry.registerStage(ownerA, cancelA2);
    registry.registerStage(ownerB, cancelB);

    registry.cancelOwnerStagePreviews(ownerA);
    expect(cancelA1).toHaveBeenCalledOnce();
    expect(cancelA2).toHaveBeenCalledOnce();
    expect(cancelB).not.toHaveBeenCalled();

    unregisterA1();
    unregisterA1();
    unregisterA2();
    registry.cancelAllStagePreviews();
    expect(cancelA1).toHaveBeenCalledOnce();
    expect(cancelA2).toHaveBeenCalledOnce();
    expect(cancelB).toHaveBeenCalledOnce();
  });

  it("store-global navigation cancels all registrations without clearing a later same-owner Stage", () => {
    const store = createEditorStore("canvas-bridge")();
    const runtime = getEditorStoreRuntime(store);
    expect(runtime).toBeDefined();
    const owner = {};
    const staleCancel = vi.fn();
    const freshCancel = vi.fn();
    const unregisterStale = runtime!.registerStage(owner, staleCancel);
    runtime!.registerStage(owner, freshCancel);

    unregisterStale();
    store.undo();

    expect(staleCancel).not.toHaveBeenCalled();
    expect(freshCancel).toHaveBeenCalledOnce();
  });

  it("invalidates active control and Stage previews before dispatching a hotkey action", () => {
    const store = createEditorStore("hotkey-transient-cancel")();
    const runtime = getEditorStoreRuntime(store);
    if (!runtime) throw new Error("Missing editor store runtime");
    const restore = vi.fn();
    const stageCancel = vi.fn();
    runtime.registerStage({}, stageCancel);
    const token = runtime.controlDraftCoordinator.begin({
      owner: {},
      targetKey: "canvas",
      fieldKey: "backgroundColor",
      changed: true,
      restore,
    });
    if (!token) throw new Error("Missing control token");
    stageCancel.mockClear();

    store.dispatchHotkeyAction({ kind: "undo" });

    expect(runtime.controlDraftCoordinator.isActive(token)).toBe(false);
    expect(restore).toHaveBeenCalledOnce();
    expect(stageCancel).toHaveBeenCalledOnce();
  });

  it("lets Stage tool synchronization clear its preview while cancelling active control drafts", () => {
    const store = createEditorStore("tool-change-preview-lifecycle")();
    const runtime = getEditorStoreRuntime(store);
    if (!runtime) throw new Error("Missing editor store runtime");
    const restore = vi.fn();
    const stageCancel = vi.fn();
    runtime.registerStage({}, stageCancel);
    const token = runtime.controlDraftCoordinator.begin({
      owner: {},
      targetKey: "canvas",
      fieldKey: "backgroundColor",
      changed: true,
      restore,
    });
    if (!token) throw new Error("Missing control token");
    stageCancel.mockClear();

    expect(store.setActiveTool(EditorTool.DRAW_PIPE)).toBe(true);

    expect(runtime.controlDraftCoordinator.isActive(token)).toBe(false);
    expect(restore).toHaveBeenCalledOnce();
    expect(stageCancel).not.toHaveBeenCalled();
  });
});
