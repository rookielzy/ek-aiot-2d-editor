import { describe, expect, it, vi } from "vitest";

import { EditorMode, EditorTool } from "../../../types/interaction";
import type { InputHandle } from "../input";
import { createModeTool } from "../modeTool";
import type { PipeDraftHandle } from "../pipeDraft";
import type { PipeEditHandle } from "../pipeEdit";
import type { RuntimeDisplayHandle } from "../runtimeDisplay";
import type { SelectionHandle } from "../selection";
import type { TopologyConnectionDraftHandle } from "../topologyConnectionDraft";

function attachFixture(
  modeTool: ReturnType<typeof createModeTool>,
  restorePreviewsForContextChange: () => void,
  topologyConnectionDraft?: TopologyConnectionDraftHandle,
): void {
  modeTool.attach({
    selection: {
      getSelectedNodeIds: vi.fn(() => []),
      applySelection: vi.fn(),
      detachTransformer: vi.fn(),
      applyTransformerForSelection: vi.fn(),
    } as unknown as SelectionHandle,
    pipeDraft: {
      getPointsWorld: vi.fn(() => []),
      clear: vi.fn(),
    } as unknown as PipeDraftHandle,
    getPipeEdit: () => ({ syncHandles: vi.fn() }) as unknown as PipeEditHandle,
    runtimeDisplay: {
      syncPipeFlowState: vi.fn(),
      syncRuntimeNodeStyles: vi.fn(),
      refreshBindingTexts: vi.fn(),
    } as unknown as RuntimeDisplayHandle,
    worldLayerBatchDraw: vi.fn(),
    uiLayerBatchDraw: vi.fn(),
    getInput: () => ({ updateCursor: vi.fn() }) as unknown as InputHandle,
    restorePreviewsForContextChange,
    topologyConnectionDraft,
  });
}

describe("mode and tool preview lifecycle", () => {
  it("keeps equal mode/tool echoes as no-ops", () => {
    const restore = vi.fn();
    const modeTool = createModeTool({
      initialMode: EditorMode.EDIT,
      initialTool: EditorTool.SELECT,
      isAlive: () => true,
      getLifecycleGeneration: () => 0,
    });
    attachFixture(modeTool, restore);

    modeTool.setMode(EditorMode.EDIT);
    modeTool.setTool(EditorTool.SELECT);

    expect(restore).not.toHaveBeenCalled();
  });

  it("restores previews while the previous mode is still observable", () => {
    const modeTool = createModeTool({
      initialMode: EditorMode.EDIT,
      initialTool: EditorTool.SELECT,
      isAlive: () => true,
      getLifecycleGeneration: () => 0,
    });
    const restore = vi.fn(() => {
      expect(modeTool.getMode()).toBe(EditorMode.EDIT);
    });
    attachFixture(modeTool, restore);

    modeTool.setMode(EditorMode.DISPLAY);

    expect(restore).toHaveBeenCalledTimes(1);
    expect(modeTool.getMode()).toBe(EditorMode.DISPLAY);
  });

  it("restores previews while the previous tool is still observable", () => {
    const modeTool = createModeTool({
      initialMode: EditorMode.EDIT,
      initialTool: EditorTool.EDIT_PIPE,
      isAlive: () => true,
      getLifecycleGeneration: () => 0,
    });
    const restore = vi.fn(() => {
      expect(modeTool.getTool()).toBe(EditorTool.EDIT_PIPE);
    });
    attachFixture(modeTool, restore);

    modeTool.setTool(EditorTool.SELECT);

    expect(restore).toHaveBeenCalledTimes(1);
    expect(modeTool.getTool()).toBe(EditorTool.SELECT);
  });

  it("reactivates the topology connection tool when edit mode resumes", () => {
    const modeTool = createModeTool({
      initialMode: EditorMode.EDIT,
      initialTool: EditorTool.CONNECT_TOPOLOGY,
      isAlive: () => true,
      getLifecycleGeneration: () => 0,
    });
    const topologyConnectionDraft = {
      activate: vi.fn(),
    } as unknown as TopologyConnectionDraftHandle;
    attachFixture(modeTool, vi.fn(), topologyConnectionDraft);

    modeTool.setMode(EditorMode.PREVIEW);
    modeTool.setMode(EditorMode.EDIT);

    expect(topologyConnectionDraft.activate).toHaveBeenCalledTimes(1);
  });

  it.each(["canonical refresh", "destroy"])(
    "does not apply a tool request after synchronous %s reentry",
    (kind) => {
      let alive = true;
      let lifecycleGeneration = 0;
      const modeTool = createModeTool({
        initialMode: EditorMode.EDIT,
        initialTool: EditorTool.DRAW_PIPE,
        isAlive: () => alive,
        getLifecycleGeneration: () => lifecycleGeneration,
        onToolRequest: () => {
          lifecycleGeneration += 1;
          if (kind === "destroy") alive = false;
        },
      });
      attachFixture(modeTool, vi.fn());

      expect(modeTool.requestToolChange(EditorTool.SELECT)).toBe(false);
      expect(modeTool.getTool()).toBe(EditorTool.DRAW_PIPE);
    },
  );

  it("accepts a synchronous host echo without applying the tool twice", () => {
    const modeToolRef: { current: ReturnType<typeof createModeTool> | null } = { current: null };
    const restore = vi.fn();
    const modeTool = createModeTool({
      initialMode: EditorMode.EDIT,
      initialTool: EditorTool.DRAW_PIPE,
      isAlive: () => true,
      getLifecycleGeneration: () => 0,
      onToolRequest: (tool) => modeToolRef.current?.setTool(tool),
    });
    modeToolRef.current = modeTool;
    attachFixture(modeTool, restore);

    expect(modeTool.requestToolChange(EditorTool.SELECT)).toBe(true);
    expect(modeTool.getTool()).toBe(EditorTool.SELECT);
    expect(restore).toHaveBeenCalledTimes(1);
  });
});
