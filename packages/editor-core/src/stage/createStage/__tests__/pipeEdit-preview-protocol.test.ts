import Konva from "konva";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CanvasConfig, NodeInstance, PipePoint } from "../../../types/schema";
import { CanvasSizeMode } from "../../../types/schema";
import { EditorMode, EditorTool } from "../../../types/interaction";
import type { NodeRenderRef, StageUiTheme } from "../../types";
import type { PipeSnapHandle } from "../pipeSnap";
import type { SnapGuidesHandle } from "../snapGuides";
import { createPipeEdit } from "../pipeEdit";

const BASELINE_POINTS: PipePoint[] = [
  { x: 10, y: 20 },
  { x: 60, y: 50 },
  { x: 110, y: 20 },
];

beforeEach(() => {
  const pixels = new Uint8ClampedArray(400);
  for (let index = 0; index < 100; index += 1) {
    pixels[index * 4] = 40;
    pixels[index * 4 + 1] = 40;
    pixels[index * 4 + 2] = 40;
    pixels[index * 4 + 3] = 255;
  }
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    getImageData: vi.fn(() => ({ data: pixels })),
  } as unknown as CanvasRenderingContext2D);
});

function createPipeNode(): NodeInstance {
  return {
    id: "pipe-1",
    type: "pipe_path",
    name: "Pipe",
    visual: {
      x: 10,
      y: 20,
      width: 100,
      height: 30,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#000000",
      stroke: "#111111",
      strokeWidth: 4,
    },
    geometryData: {
      kind: "pipe_path",
      points: BASELINE_POINTS.map((point) => ({ x: point.x - 10, y: point.y - 20 })),
      cornerRadius: 0,
      dashed: false,
      arrowStart: false,
      arrowEnd: true,
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
  };
}

function createFixture(onCommit?: (payload: { id: string; pointsWorld: PipePoint[] }) => void) {
  const node = createPipeNode();
  const group = new Konva.Group({ x: node.visual.x, y: node.visual.y });
  const primaryShape = new Konva.Arrow({
    points:
      node.geometryData?.kind === "pipe_path"
        ? node.geometryData.points.flatMap((point) => [point.x, point.y])
        : [],
  });
  const selectionOutline = new Konva.Rect({
    width: node.visual.width,
    height: node.visual.height,
  });
  group.add(primaryShape, selectionOutline);

  const render: NodeRenderRef = {
    group,
    primaryShape,
    selectionOutline,
    bindingTextRefs: [],
  };
  const nodeIdToNode = new Map([[node.id, node]]);
  const nodeIdToRender = new Map([[node.id, render]]);
  const worldGroup = new Konva.Group();
  worldGroup.add(group);

  let guidesVisible = false;
  const snapGuides = {
    hide: vi.fn(() => {
      guidesVisible = false;
    }),
    render: vi.fn(),
    sync: vi.fn(() => {
      guidesVisible = true;
    }),
  } satisfies SnapGuidesHandle;
  const pipeSnap = {
    resolvePointSnap: ({ point }: { point: PipePoint }) => ({
      point: { ...point },
      snap: { dx: 0, dy: 0, matchX: null, matchY: null },
    }),
    toAxisSnap: ({ snap }: Parameters<PipeSnapHandle["toAxisSnap"]>[0]) => snap,
  } satisfies PipeSnapHandle;
  const worldLayer = { batchDraw: vi.fn() } as unknown as Konva.Layer;
  const canvasConfig: CanvasConfig = {
    sizeMode: CanvasSizeMode.FIT,
    fixedSize: { width: 800, height: 600 },
    backgroundColor: "#ffffff",
    grid: { enabled: false, size: 20, color: "#dddddd", opacity: 1, strokeWidth: 1 },
  };
  const theme: StageUiTheme = {
    accent: "#2563eb",
    accentSoftFill: "#dbeafe",
    borderMuted: "#94a3b8",
    overlaySurface: "#ffffff",
    overlayText: "#111827",
    placeholderFill: "#e5e7eb",
    warning: "#dc2626",
    worldBoundsStroke: "#64748b",
  };

  const handle = createPipeEdit({
    worldGroup,
    worldLayer,
    nodeIdToRender,
    nodeIdToNode,
    snapGuides,
    pipeSnap,
    renderUpdate: {
      updateGroupVisual: vi.fn(),
      updateSelectionOutline: vi.fn(),
      updatePrimaryShape: vi.fn(),
      updateBindingTextRefs: vi.fn(),
      shouldRecreateNodeRender: vi.fn(() => false),
    },
    buildPipeAnchorReferenceRects: () => [],
    getMode: () => EditorMode.EDIT,
    getTool: () => EditorTool.EDIT_PIPE,
    getCanvasConfig: () => canvasConfig,
    getSelectedNodeIds: () => [node.id],
    getSnappingEnabled: () => false,
    getUiTheme: () => theme,
    pipeVertexHandleRadius: 5,
    onCommit,
  });

  handle.syncHandles();

  function startMiddlePointDrag(): void {
    const middleHandle = handle.getHandles()[1];
    if (!middleHandle) throw new Error("Middle pipe handle was not created");
    expect(
      handle.startDragFromHit({
        hit: middleHandle,
        pointerWorld: BASELINE_POINTS[1] ?? { x: 0, y: 0 },
      }),
    ).toBe(true);
  }

  return {
    handle,
    node,
    render,
    snapGuides,
    isGuidesVisible: () => guidesVisible,
    startMiddlePointDrag,
  };
}

function expectRenderedPoints(render: NodeRenderRef, expected: PipePoint[]): void {
  const origin = render.group.position();
  const flat = (render.primaryShape as Konva.Line).points();
  const actual: PipePoint[] = [];
  for (let index = 0; index < flat.length; index += 2) {
    actual.push({ x: origin.x + (flat[index] ?? 0), y: origin.y + (flat[index + 1] ?? 0) });
  }
  expect(actual).toEqual(expected);
}

describe("pipe edit preview protocol", () => {
  it("restore uses the captured baseline even after the canonical node changes", () => {
    const fixture = createFixture();
    fixture.startMiddlePointDrag();
    fixture.handle.updateDrag({ pointerWorld: { x: 80, y: 60 }, shiftKey: false });

    fixture.node.visual.x = 300;
    fixture.node.visual.y = 400;
    fixture.handle.restoreDrag();

    expect(fixture.handle.hasDrag()).toBe(false);
    expect(fixture.isGuidesVisible()).toBe(false);
    expectRenderedPoints(fixture.render, BASELINE_POINTS);
  });

  it("restores an unchanged completion without publishing a callback", () => {
    const onCommit = vi.fn();
    const fixture = createFixture(onCommit);
    fixture.startMiddlePointDrag();

    fixture.handle.commitDrag({ pointerWorld: BASELINE_POINTS[1] ?? null, shiftKey: false });

    expect(onCommit).not.toHaveBeenCalled();
    expect(fixture.handle.hasDrag()).toBe(false);
    expectRenderedPoints(fixture.render, BASELINE_POINTS);
  });

  it("closes local state before the changed callback and stays closed when it throws", () => {
    let fixture: ReturnType<typeof createFixture>;
    const onCommit = vi.fn((payload: { id: string; pointsWorld: PipePoint[] }) => {
      expect(fixture.handle.hasDrag()).toBe(false);
      expect(fixture.isGuidesVisible()).toBe(false);
      payload.pointsWorld[1] = { x: 999, y: 999 };
      throw new Error("consumer failed");
    });
    fixture = createFixture(onCommit);
    fixture.startMiddlePointDrag();
    fixture.handle.updateDrag({ pointerWorld: { x: 80, y: 60 }, shiftKey: false });

    expect(() =>
      fixture.handle.commitDrag({ pointerWorld: { x: 80, y: 60 }, shiftKey: false }),
    ).toThrow("consumer failed");

    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(fixture.handle.hasDrag()).toBe(false);
    expect(fixture.isGuidesVisible()).toBe(false);
    expectRenderedPoints(fixture.render, [
      BASELINE_POINTS[0]!,
      { x: 80, y: 60 },
      BASELINE_POINTS[2]!,
    ]);
  });

  it("discard closes the session without restoring stale render state", () => {
    const fixture = createFixture();
    fixture.startMiddlePointDrag();
    fixture.handle.updateDrag({ pointerWorld: { x: 80, y: 60 }, shiftKey: false });

    fixture.handle.discardDrag();

    expect(fixture.handle.hasDrag()).toBe(false);
    expect(fixture.isGuidesVisible()).toBe(false);
    expectRenderedPoints(fixture.render, [
      BASELINE_POINTS[0]!,
      { x: 80, y: 60 },
      BASELINE_POINTS[2]!,
    ]);
  });
});
