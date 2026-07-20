import Konva from "konva";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { MaterialRenderType, NodeInstance } from "../../types/schema";
import type { NodeRenderRef } from "../types";
import {
  attachTransformerHandlers,
  type TransformerControllerHandle,
} from "../transformerController";

type TransformableRenderType = Exclude<MaterialRenderType, "pipe_path">;
type VisualPatch = { id: string; patch: Partial<NodeInstance["visual"]> };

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
    measureText: vi.fn(() => ({ width: 40 })),
  } as unknown as CanvasRenderingContext2D);
});

function createNode(id = "node-1", renderType: TransformableRenderType = "rect"): NodeInstance {
  return {
    id,
    type: renderType,
    name: id,
    visual: {
      x: 10,
      y: 20,
      width: 100,
      height: renderType === "circle" ? 100 : 60,
      rotation: 5,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#ffffff",
      stroke: "#111111",
      strokeWidth: 1,
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
  };
}

function createRender(node: NodeInstance, renderType: TransformableRenderType): NodeRenderRef {
  const group = new Konva.Group({
    id: node.id,
    x: node.visual.x,
    y: node.visual.y,
    rotation: node.visual.rotation,
    scaleX: node.visual.scaleX,
    scaleY: node.visual.scaleY,
  });
  const selectionOutline = new Konva.Rect({
    width: node.visual.width,
    height: node.visual.height,
  });

  if (renderType === "circle") {
    const shape = new Konva.Circle({
      radius: node.visual.width / 2,
      x: node.visual.width / 2,
      y: node.visual.height / 2,
    });
    group.add(shape, selectionOutline);
    return { group, primaryShape: shape, selectionOutline, bindingTextRefs: [] };
  }

  if (renderType === "text") {
    const shape = new Konva.Text({
      width: node.visual.width,
      height: node.visual.height,
      text: "label",
    });
    group.add(shape, selectionOutline);
    return { group, primaryShape: shape, selectionOutline, bindingTextRefs: [] };
  }

  if (renderType === "polygon") {
    const shape = new Konva.Line({
      points: [50, 0, 100, 60, 0, 60],
      closed: true,
    });
    group.add(shape, selectionOutline);
    return { group, primaryShape: shape, selectionOutline, bindingTextRefs: [] };
  }

  if (renderType === "image" || renderType === "svg") {
    const placeholder = new Konva.Rect({
      width: node.visual.width,
      height: node.visual.height,
    });
    const image = new Konva.Image({
      image: document.createElement("canvas"),
      width: node.visual.width,
      height: node.visual.height,
    });
    group.add(placeholder, image, selectionOutline);
    return {
      group,
      primaryShape: placeholder,
      selectionOutline,
      bindingTextRefs: [],
      placeholderShape: placeholder,
      imageShape: image,
    };
  }

  const shape = new Konva.Rect({
    width: node.visual.width,
    height: node.visual.height,
  });
  group.add(shape, selectionOutline);
  return { group, primaryShape: shape, selectionOutline, bindingTextRefs: [] };
}

function createFixture(
  options: {
    renderType?: TransformableRenderType;
    onPatch?: ((patches: VisualPatch[]) => void) | null;
  } = {},
): {
  transformer: Konva.Transformer;
  node: NodeInstance;
  render: NodeRenderRef;
  nodeIdToNode: Map<string, NodeInstance>;
  nodeIdToRender: Map<string, NodeRenderRef>;
  onPatch: ReturnType<typeof vi.fn<(patches: VisualPatch[]) => void>>;
  requestWorldDraw: ReturnType<typeof vi.fn>;
  requestUiDraw: ReturnType<typeof vi.fn>;
  forceUpdate: ReturnType<typeof vi.spyOn>;
  controller: TransformerControllerHandle;
} {
  const renderType = options.renderType ?? "rect";
  const node = createNode("node-1", renderType);
  const render = createRender(node, renderType);
  const nodeIdToNode = new Map([[node.id, node]]);
  const nodeIdToRender = new Map([[node.id, render]]);
  const transformer = new Konva.Transformer();
  transformer.nodes([render.group]);

  const onPatch = vi.fn<(patches: VisualPatch[]) => void>();
  const requestWorldDraw = vi.fn();
  const requestUiDraw = vi.fn();
  const forceUpdate = vi.spyOn(transformer, "forceUpdate");
  const controller = attachTransformerHandlers({
    transformer,
    nodeIdToRender,
    nodeIdToNode,
    resolveRenderTypeForNodeType: (nodeType) => nodeType as TransformableRenderType,
    minNodeSize: 8,
    defaultPolygonSides: 6,
    onNodesVisualPatch: options.onPatch === null ? undefined : (options.onPatch ?? onPatch),
    requestWorldDraw,
    requestUiDraw,
  });

  return {
    transformer,
    node,
    render,
    nodeIdToNode,
    nodeIdToRender,
    onPatch,
    requestWorldDraw,
    requestUiDraw,
    forceUpdate,
    controller,
  };
}

function startTransform(fixture: ReturnType<typeof createFixture>): void {
  fixture.transformer.fire("transformstart");
}

function setPreview(
  fixture: ReturnType<typeof createFixture>,
  values: { x?: number; y?: number; rotation?: number; scaleX?: number; scaleY?: number },
): void {
  fixture.render.group.setAttrs(values);
  fixture.transformer.fire("transform");
}

function expectBaseline(fixture: ReturnType<typeof createFixture>): void {
  const { visual } = fixture.node;
  expect(fixture.render.group.position()).toEqual({ x: visual.x, y: visual.y });
  expect(fixture.render.group.rotation()).toBe(visual.rotation);
  expect(fixture.render.group.scale()).toEqual({ x: visual.scaleX, y: visual.scaleY });
  expect(fixture.render.selectionOutline.size()).toEqual({
    width: visual.width,
    height: visual.height,
  });
}

describe("attachTransformerHandlers", () => {
  it("requires transformstart before transformend can publish a completed patch", () => {
    const fixture = createFixture();

    fixture.render.group.scale({ x: 2, y: 2 });
    fixture.transformer.fire("transformend");

    expect(fixture.onPatch).not.toHaveBeenCalled();
  });

  it("captures one valid attached target and ignores invalid starts", () => {
    const fixture = createFixture();

    fixture.transformer.nodes([]);
    fixture.transformer.fire("transformstart");
    expect(fixture.controller.getActiveTargetIds()).toEqual([]);

    fixture.transformer.nodes([fixture.render.group]);
    fixture.nodeIdToRender.delete(fixture.node.id);
    fixture.transformer.fire("transformstart");
    expect(fixture.controller.getActiveTargetIds()).toEqual([]);
    fixture.nodeIdToRender.set(fixture.node.id, fixture.render);

    const other = new Konva.Group({ id: "other" });
    fixture.transformer.nodes([fixture.render.group, other]);
    fixture.transformer.fire("transformstart");
    expect(fixture.controller.getActiveTargetIds()).toEqual([]);

    fixture.transformer.nodes([fixture.render.group]);
    fixture.transformer.fire("transformstart");
    expect(fixture.controller.getActiveTargetIds()).toEqual([fixture.node.id]);
  });

  it("keeps transform preview local and commits one normalized changed rect patch", () => {
    const fixture = createFixture();
    startTransform(fixture);

    setPreview(fixture, { x: 30, y: 40, rotation: 15, scaleX: 2, scaleY: 0.5 });
    fixture.transformer.fire("transform");
    expect(fixture.onPatch).not.toHaveBeenCalled();

    fixture.transformer.fire("transformend");

    expect(fixture.onPatch).toHaveBeenCalledTimes(1);
    expect(fixture.onPatch).toHaveBeenCalledWith([
      {
        id: fixture.node.id,
        patch: {
          x: 30,
          y: 40,
          width: 200,
          height: 30,
          rotation: 15,
          scaleX: 1,
          scaleY: 1,
        },
      },
    ]);
    expect(fixture.render.group.scale()).toEqual({ x: 1, y: 1 });
    expect(fixture.render.selectionOutline.size()).toEqual({ width: 200, height: 30 });
    expect(fixture.controller.getActiveTargetIds()).toEqual([]);

    fixture.transformer.fire("transformend");
    expect(fixture.onPatch).toHaveBeenCalledTimes(1);
  });

  it("uses the transformstart baseline for rotation-only changes", () => {
    const fixture = createFixture();
    startTransform(fixture);
    setPreview(fixture, { rotation: 45 });

    fixture.transformer.fire("transformend");

    expect(fixture.onPatch).toHaveBeenCalledWith([
      {
        id: fixture.node.id,
        patch: {
          x: 10,
          y: 20,
          width: 100,
          height: 60,
          rotation: 45,
          scaleX: 1,
          scaleY: 1,
        },
      },
    ]);
  });

  it("freezes the canonical baseline captured at transformstart", () => {
    const fixture = createFixture();
    startTransform(fixture);
    fixture.node.visual.x = 500;
    fixture.node.visual.width = 500;
    setPreview(fixture, { x: 90, scaleX: 2, scaleY: 2 });
    fixture.render.primaryShape.width(300);
    fixture.render.selectionOutline.width(300);

    fixture.controller.restore();

    expect(fixture.render.group.x()).toBe(10);
    expect(fixture.render.primaryShape.width()).toBe(100);
    expect(fixture.render.selectionOutline.width()).toBe(100);
  });

  it.each([
    ["rect", 200, 30],
    ["circle", 200, 200],
    ["text", 200, 30],
    ["polygon", 200, 30],
    ["image", 200, 30],
    ["svg", 200, 30],
  ] satisfies Array<[TransformableRenderType, number, number]>)(
    "preserves %s normalization rules",
    (renderType, width, height) => {
      const fixture = createFixture({ renderType });
      startTransform(fixture);
      setPreview(fixture, { scaleX: 2, scaleY: 0.5 });

      fixture.transformer.fire("transformend");

      expect(fixture.onPatch).toHaveBeenCalledWith([
        {
          id: fixture.node.id,
          patch: expect.objectContaining({ width, height, scaleX: 1, scaleY: 1 }),
        },
      ]);
      expect(fixture.render.selectionOutline.size()).toEqual({ width, height });

      if (renderType === "circle") {
        expect((fixture.render.primaryShape as Konva.Circle).radius()).toBe(100);
        expect(fixture.render.primaryShape.position()).toEqual({ x: 100, y: 100 });
      }
      if (renderType === "polygon") {
        expect((fixture.render.primaryShape as Konva.Line).points()).toHaveLength(12);
      }
      if (renderType === "image" || renderType === "svg") {
        expect(fixture.render.placeholderShape?.size()).toEqual({ width, height });
        expect(fixture.render.imageShape?.size()).toEqual({ width, height });
      }
    },
  );

  it("closes the latch before real Konva stopTransform synchronously fires transformend", () => {
    const fixture = createFixture();
    const nativeTransformEnd = vi.fn();
    fixture.transformer.on("transformend.proof", nativeTransformEnd);
    startTransform(fixture);
    setPreview(fixture, { x: 90, scaleX: 1.5, scaleY: 1.25 });
    Reflect.set(fixture.transformer, "_transforming", true);

    fixture.controller.restore();

    expect(nativeTransformEnd).toHaveBeenCalledTimes(1);
    expect(fixture.onPatch).not.toHaveBeenCalled();
    expect(fixture.controller.getActiveTargetIds()).toEqual([]);
    expectBaseline(fixture);

    fixture.transformer.fire("transformend");
    fixture.controller.restore();
    expect(fixture.onPatch).not.toHaveBeenCalled();
  });

  it("restores unchanged, non-finite, changed-target, missing-target, and callback-less terminals", () => {
    const unchanged = createFixture();
    startTransform(unchanged);
    unchanged.transformer.fire("transformend");
    expect(unchanged.onPatch).not.toHaveBeenCalled();
    expectBaseline(unchanged);

    const nonFinite = createFixture();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    startTransform(nonFinite);
    setPreview(nonFinite, { x: Number.NaN, scaleX: 2 });
    nonFinite.transformer.fire("transformend");
    expect(nonFinite.onPatch).not.toHaveBeenCalled();
    expectBaseline(nonFinite);

    const changedTarget = createFixture();
    startTransform(changedTarget);
    setPreview(changedTarget, { scaleX: 2 });
    changedTarget.transformer.nodes([new Konva.Group({ id: "other" })]);
    changedTarget.transformer.fire("transformend");
    expect(changedTarget.onPatch).not.toHaveBeenCalled();
    expectBaseline(changedTarget);

    const missingTarget = createFixture();
    startTransform(missingTarget);
    setPreview(missingTarget, { scaleX: 2 });
    missingTarget.nodeIdToRender.delete(missingTarget.node.id);
    missingTarget.transformer.fire("transformend");
    expect(missingTarget.onPatch).not.toHaveBeenCalled();
    expectBaseline(missingTarget);

    const callbackLess = createFixture({ onPatch: null });
    startTransform(callbackLess);
    setPreview(callbackLess, { scaleX: 2 });
    callbackLess.transformer.fire("transformend");
    expectBaseline(callbackLess);
  });

  it("discards without restoring canonical-superseded preview", () => {
    const fixture = createFixture();
    startTransform(fixture);
    setPreview(fixture, { x: 70, y: 80, scaleX: 1.5, scaleY: 2 });
    Reflect.set(fixture.transformer, "_transforming", true);

    fixture.controller.discard();

    expect(fixture.onPatch).not.toHaveBeenCalled();
    expect(fixture.controller.getActiveTargetIds()).toEqual([]);
    expect(fixture.render.group.position()).toEqual({ x: 70, y: 80 });
    expect(fixture.render.group.scale()).toEqual({ x: 1.5, y: 2 });

    fixture.nodeIdToRender.delete(fixture.node.id);
    fixture.nodeIdToNode.delete(fixture.node.id);
    fixture.transformer.fire("transformend");
    expect(fixture.onPatch).not.toHaveBeenCalled();
  });

  it("finishes normalization and draw scheduling before the callback then permits reentry", () => {
    const observations: Array<{
      activeIds: readonly string[];
      scale: { x: number; y: number };
      worldDraws: number;
      uiDraws: number;
    }> = [];
    const onPatch = vi.fn(() => {
      observations.push({
        activeIds: controller.getActiveTargetIds(),
        scale: fixture.render.group.scale(),
        worldDraws: fixture.requestWorldDraw.mock.calls.length,
        uiDraws: fixture.requestUiDraw.mock.calls.length,
      });
      controller.destroy();
      fixture.render.group.position({ x: 700, y: 800 });
    });
    const fixture = createFixture({ onPatch });
    const controller = fixture.controller;
    startTransform(fixture);
    setPreview(fixture, { scaleX: 2, scaleY: 2 });

    fixture.transformer.fire("transformend");

    expect(observations).toEqual([
      {
        activeIds: [],
        scale: { x: 1, y: 1 },
        worldDraws: 1,
        uiDraws: 1,
      },
    ]);
    expect(fixture.render.group.position()).toEqual({ x: 700, y: 800 });
    fixture.transformer.fire("transformend");
    expect(onPatch).toHaveBeenCalledTimes(1);
  });

  it("remains idle and normalized when the completed callback throws", () => {
    const expected = new Error("consumer failed");
    const onPatch = vi.fn(() => {
      throw expected;
    });
    const fixture = createFixture({ onPatch });
    startTransform(fixture);
    setPreview(fixture, { scaleX: 2, scaleY: 2 });

    expect(() => fixture.transformer.fire("transformend")).toThrow(expected);

    expect(fixture.controller.getActiveTargetIds()).toEqual([]);
    expect(fixture.render.group.scale()).toEqual({ x: 1, y: 1 });
    expect(fixture.requestWorldDraw).toHaveBeenCalledTimes(1);
    expect(fixture.requestUiDraw).toHaveBeenCalledTimes(1);
    fixture.transformer.fire("transformend");
    expect(onPatch).toHaveBeenCalledTimes(1);
  });

  it("destroy closes native transform, restores once, and removes controller listeners", () => {
    const fixture = createFixture();
    const nativeTransformEnd = vi.fn();
    fixture.transformer.on("transformend.proof", nativeTransformEnd);
    startTransform(fixture);
    setPreview(fixture, { x: 70, scaleX: 2, scaleY: 2 });
    Reflect.set(fixture.transformer, "_transforming", true);

    fixture.controller.destroy();

    expect(nativeTransformEnd).toHaveBeenCalledTimes(1);
    expectBaseline(fixture);
    expect(fixture.onPatch).not.toHaveBeenCalled();

    fixture.transformer.nodes([fixture.render.group]);
    fixture.transformer.fire("transformstart");
    fixture.render.group.scale({ x: 3, y: 3 });
    fixture.transformer.fire("transformend");
    expect(fixture.controller.getActiveTargetIds()).toEqual([]);
    expect(fixture.onPatch).not.toHaveBeenCalled();
  });
});
