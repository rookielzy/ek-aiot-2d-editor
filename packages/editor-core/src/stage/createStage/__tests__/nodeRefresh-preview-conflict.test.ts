import { describe, expect, it, vi } from "vitest";

import { EditorTool } from "../../../types/interaction";
import type { NodeInstance } from "../../../types/schema";
import type { NodeTreeHandle } from "../nodeTree";
import type { PipeDraftHandle } from "../pipeDraft";
import type { PipeEditHandle } from "../pipeEdit";
import { createNodeRefresh } from "../nodeRefresh";
import type { RuntimeDisplayHandle } from "../runtimeDisplay";
import type { SelectionHandle } from "../selection";

function createFixture(options: { destroyed?: boolean } = {}) {
  const order: string[] = [];
  const nodeTree = {
    setNodes: vi.fn(() => order.push("setNodes")),
    rebuildAllNodes: vi.fn(() => order.push("rebuild")),
    reconcileActiveTextEdit: vi.fn(() => order.push("text")),
  } as unknown as NodeTreeHandle;
  const selection = {
    getSelectedNodeIds: vi.fn(() => ["node-1"]),
    applySelection: vi.fn(() => order.push("selection")),
    applyTransformerForSelection: vi.fn(() => order.push("transformer")),
  } as unknown as SelectionHandle;
  const pipeEdit = {
    syncHandles: vi.fn(() => order.push("handles")),
  } as unknown as PipeEditHandle;
  const runtimeDisplay = {
    refreshBindingTexts: vi.fn(() => order.push("bindings")),
    syncPipeFlowState: vi.fn(() => order.push("flow")),
    syncRuntimeNodeStyles: vi.fn(() => order.push("runtime")),
  } as unknown as RuntimeDisplayHandle;
  const discardSpatialPreviews = vi.fn(() => order.push("discard-spatial"));
  const discardRenderBoundPreviews = vi.fn(() => order.push("discard-render-bound"));
  const handle = createNodeRefresh({
    getTool: () => EditorTool.SELECT,
    isStageDestroyed: () => options.destroyed === true,
    nodeTree,
    pipeDraft: { markReferenceDirty: vi.fn() } as unknown as PipeDraftHandle,
    getPipeEdit: () => pipeEdit,
    selection,
    runtimeDisplay,
    requestWorldDraw: vi.fn(() => order.push("draw")),
    discardSpatialPreviews,
    discardRenderBoundPreviews,
  });

  return { handle, order, nodeTree, discardSpatialPreviews, discardRenderBoundPreviews };
}

describe("node refresh preview conflicts", () => {
  it("discards every spatial preview before applying any incoming node snapshot", () => {
    const fixture = createFixture();
    fixture.handle.setNodes([]);

    expect(fixture.discardSpatialPreviews).toHaveBeenCalledTimes(1);
    expect(fixture.discardRenderBoundPreviews).not.toHaveBeenCalled();
    expect(fixture.order).toEqual([
      "discard-spatial",
      "setNodes",
      "text",
      "selection",
      "transformer",
      "handles",
      "bindings",
      "flow",
      "runtime",
      "draw",
    ]);
  });

  it("discards text and spatial render owners before a material rebuild", () => {
    const fixture = createFixture();
    const nodes = [{ id: "node-1" }] as NodeInstance[];
    fixture.handle.setNodes(nodes);
    fixture.order.length = 0;
    fixture.discardSpatialPreviews.mockClear();

    fixture.handle.refreshMaterialDependentNodes();

    expect(fixture.discardRenderBoundPreviews).toHaveBeenCalledTimes(1);
    expect(fixture.discardSpatialPreviews).not.toHaveBeenCalled();
    expect(fixture.order[0]).toBe("discard-render-bound");
    expect(fixture.order[1]).toBe("rebuild");
  });

  it("does nothing after the Stage is destroyed", () => {
    const fixture = createFixture({ destroyed: true });

    fixture.handle.refreshMaterialDependentNodes();

    expect(fixture.order).toEqual([]);
    expect(fixture.discardRenderBoundPreviews).not.toHaveBeenCalled();
  });
});
