import { describe, expect, it, vi } from "vitest";

import { EditorMode, EditorTool } from "../../../types/interaction";
import type { InputHandle } from "../input";
import { createModeTool } from "../modeTool";
import type { PipeDraftHandle } from "../pipeDraft";
import type { PipeEditHandle } from "../pipeEdit";
import type { RuntimeDisplayHandle } from "../runtimeDisplay";
import type { SelectionHandle } from "../selection";

function attachFixture(
  modeTool: ReturnType<typeof createModeTool>,
  restorePreviewsForContextChange: () => void,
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
  });
}

describe("mode and tool preview lifecycle", () => {
  it("keeps equal mode/tool echoes as no-ops", () => {
    const restore = vi.fn();
    const modeTool = createModeTool({
      initialMode: EditorMode.EDIT,
      initialTool: EditorTool.SELECT,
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
    });
    const restore = vi.fn(() => {
      expect(modeTool.getTool()).toBe(EditorTool.EDIT_PIPE);
    });
    attachFixture(modeTool, restore);

    modeTool.setTool(EditorTool.SELECT);

    expect(restore).toHaveBeenCalledTimes(1);
    expect(modeTool.getTool()).toBe(EditorTool.SELECT);
  });
});
