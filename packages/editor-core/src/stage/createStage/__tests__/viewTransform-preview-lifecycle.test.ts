import type Konva from "konva";
import { describe, expect, it, vi } from "vitest";

import { EditorMode, EditorTool } from "../../../types/interaction";
import type { TextEditOverlayHandle } from "../../textEditOverlay";
import { createInput } from "../input";
import type { PipeDraftHandle } from "../pipeDraft";
import type { SnapGuidesHandle } from "../snapGuides";
import type { ViewTransformHandle } from "../viewTransform";

function createFixture() {
  const order: string[] = [];
  const content = document.createElement("div");
  document.body.append(content);
  const stage = {
    setPointersPositions: vi.fn(),
    getPointerPosition: vi.fn(() => ({ x: 100, y: 80 })),
    getIntersection: vi.fn(() => null),
  } as unknown as Konva.Stage;
  const viewTransform = {
    zoomAroundViewportPoint: vi.fn(() => order.push("zoom")),
    viewportToWorld: vi.fn((point) => point),
  } as unknown as ViewTransformHandle;
  const restoreExternalSpatialPreviews = vi.fn(() => order.push("restore"));
  const refreshActiveTextPosition = vi.fn(() => order.push("refresh-text"));
  const textEditOverlay = {
    isActive: vi.fn(() => true),
  } as unknown as TextEditOverlayHandle;
  const handle = createInput({
    stageId: 1,
    activateStage: vi.fn(),
    isActiveStage: () => true,
    stage,
    content,
    worldGroup: { scaleX: vi.fn(() => 1) } as unknown as Konva.Group,
    gridLayer: { batchDraw: vi.fn() } as unknown as Konva.Layer,
    worldLayer: { batchDraw: vi.fn() } as unknown as Konva.Layer,
    uiLayer: { batchDraw: vi.fn() } as unknown as Konva.Layer,
    transformer: { visible: vi.fn(() => false) } as unknown as Konva.Transformer,
    selectionRect: { visible: vi.fn(() => false) } as unknown as Konva.Rect,
    viewTransform,
    getStageSize: () => ({ width: 800, height: 600 }),
    getWorldSize: () => ({ width: 800, height: 600 }),
    nodeIdToRender: new Map(),
    nodeIdToNode: new Map(),
    getMode: () => EditorMode.EDIT,
    getTool: () => EditorTool.SELECT,
    getSelectedNodeIds: () => [],
    getCanvasConfig: () => ({ grid: { enabled: false, size: 20 } }),
    getSnappingConfig: () => ({ enabled: false, thresholdPx: 5 }),
    snapGuides: { hide: vi.fn(), render: vi.fn(), sync: vi.fn() } satisfies SnapGuidesHandle,
    pipeDraft: { getPointsWorld: vi.fn(() => []) } as unknown as PipeDraftHandle,
    pipeEdit: null,
    textEditOverlay,
    requestSelectionChange: vi.fn(),
    requestToolChange: vi.fn(),
    dragThreshold: 3,
    zoomScaleBy: 1.1,
    hasExternalSpatialPreview: () => true,
    restoreExternalSpatialPreviews,
    refreshActiveTextPosition,
  });

  return { content, handle, order, restoreExternalSpatialPreviews, refreshActiveTextPosition };
}

describe("view transform preview lifecycle", () => {
  it("restores spatial owners before wheel mapping and refreshes active text afterward", () => {
    const fixture = createFixture();

    fixture.content.dispatchEvent(
      new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -1 }),
    );

    expect(fixture.order).toEqual(["restore", "zoom", "refresh-text"]);
    fixture.handle.destroy();
  });

  it("window blur restores external spatial owners without finishing text", () => {
    const fixture = createFixture();

    window.dispatchEvent(new Event("blur"));

    expect(fixture.restoreExternalSpatialPreviews).toHaveBeenCalledTimes(1);
    expect(fixture.refreshActiveTextPosition).not.toHaveBeenCalled();
    fixture.handle.destroy();
  });
});
