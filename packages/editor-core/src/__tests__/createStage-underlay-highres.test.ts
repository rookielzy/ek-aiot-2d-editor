import type Konva from "konva";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createStage } from "../createStage";
import { EditorMode } from "../types/interaction";
import type { NodeInstance } from "../types/schema";
import type {
  UnderlayDocument,
  UnderlayRenderer,
  UnderlayRenderPageOptions,
} from "../underlay/rendererPort";
import {
  createRecordingUnderlayRenderer,
  createStageContainer,
  createTestCanvasConfig,
  createTestUnderlay,
  flushMicrotasks,
  installUnderlayCanvasMock,
  mockStageContentBounds,
  panStage,
  type CanvasMockLimits,
  type UnderlayCanvasMockState,
} from "./helpers/underlayStageTestHelpers";

let canvasMock!: UnderlayCanvasMockState;

const originalDevicePixelRatioDescriptor = Object.getOwnPropertyDescriptor(
  window,
  "devicePixelRatio",
);

function setDevicePixelRatio(dpr: number): void {
  Object.defineProperty(window, "devicePixelRatio", {
    value: dpr,
    configurable: true,
    writable: true,
  });
}

function restoreDevicePixelRatio(): void {
  if (originalDevicePixelRatioDescriptor) {
    Object.defineProperty(window, "devicePixelRatio", originalDevicePixelRatioDescriptor);
  } else {
    setDevicePixelRatio(1);
  }
}

function findHighResImage(stage: Konva.Stage): Konva.Image {
  const node = stage.findOne<Konva.Image>(".canvas-underlay-hires-image");
  expect(node).toBeDefined();
  return node!;
}

beforeEach(() => {
  vi.useFakeTimers();
  setDevicePixelRatio(1);
  canvasMock = installUnderlayCanvasMock();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  restoreDevicePixelRatio();
  document.body.innerHTML = "";
});

describe("createStage zoom-adaptive high-resolution underlay rendering", () => {
  it("debounces 150 ms after zoom and overlays the visible underlay intersection with white backing and listening disabled", async () => {
    const { renderer, renderCalls } = createRecordingUnderlayRenderer();
    const stage = createStage(createStageContainer(800, 600), { underlayRenderer: renderer });
    stage.setCanvasConfig(createTestCanvasConfig({ underlay: createTestUnderlay() }));
    await flushMicrotasks();

    // Base bitmap rendered once (full page, no region)
    expect(renderCalls).toHaveLength(1);
    expect(renderCalls[0]?.region).toBeUndefined();

    // Zoom to 4x around viewport center (400, 300) -> visible world rect [300..500] x [225..375]
    stage.zoomBy(4);
    vi.advanceTimersByTime(149);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(1);

    vi.advanceTimersByTime(1);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(2);

    const zoomRender = renderCalls[1]!;
    expect(zoomRender.page).toBe(1);
    expect(zoomRender.canvas.width).toBe(800);
    expect(zoomRender.canvas.height).toBe(600);
    expect(zoomRender.scale).toBeCloseTo(16 / 3, 5);
    expect(zoomRender.region).toEqual({
      x: 225,
      y: 168.75,
      width: 150,
      height: 112.5,
    });

    const baseImage = stage.stage.findOne<Konva.Image>(".canvas-underlay-image")!;
    const highResImage = findHighResImage(stage.stage);
    expect(highResImage.listening()).toBe(false);
    expect(highResImage.visible()).toBe(true);
    expect(highResImage.zIndex()).toBeGreaterThan(baseImage.zIndex());
    expect(highResImage.image()).toBe(zoomRender.canvas);
    expect(highResImage.x()).toBeCloseTo(300, 5);
    expect(highResImage.y()).toBeCloseTo(225, 5);
    expect(highResImage.width()).toBeCloseTo(200, 5);
    expect(highResImage.height()).toBeCloseTo(150, 5);

    const whiteBacking = canvasMock.recordedFills.find(
      (entry) =>
        entry.canvas === zoomRender.canvas &&
        entry.fillStyle === "#ffffff" &&
        entry.x === 0 &&
        entry.y === 0 &&
        entry.width === 800 &&
        entry.height === 600,
    );
    expect(whiteBacking).toBeDefined();

    stage.destroy();
  });

  it("resets the 150 ms debounce window across consecutive pans and re-renders the settled visible region", async () => {
    const { renderer, renderCalls } = createRecordingUnderlayRenderer();
    const stage = createStage(createStageContainer(800, 600), { underlayRenderer: renderer });
    mockStageContentBounds(stage.stage.content, 800, 600);
    stage.setCanvasConfig(createTestCanvasConfig({ underlay: createTestUnderlay() }));
    await flushMicrotasks();

    stage.zoomBy(4);
    vi.advanceTimersByTime(150);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(2);

    const highResImage = findHighResImage(stage.stage);
    panStage(stage.stage.content, { x: 400, y: 300 }, { x: 320, y: 260 });
    expect(highResImage.visible()).toBe(false);

    vi.advanceTimersByTime(100);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(2);

    // Second pan resets the 150 ms debounce window
    panStage(stage.stage.content, { x: 320, y: 260 }, { x: 280, y: 240 });
    vi.advanceTimersByTime(100);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(2);

    vi.advanceTimersByTime(50);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(3);

    const panRender = renderCalls[2]!;
    expect(panRender.region?.x).toBeCloseTo(247.5, 5);
    expect(panRender.region?.y).toBeCloseTo(180, 5);
    expect(panRender.region?.width).toBeCloseTo(150, 5);
    expect(panRender.region?.height).toBeCloseTo(112.5, 5);
    expect(highResImage.visible()).toBe(true);
    expect(highResImage.x()).toBeCloseTo(330, 5);
    expect(highResImage.y()).toBeCloseTo(240, 5);

    stage.destroy();
  });

  it("re-renders at current scale * devicePixelRatio after viewport resize", async () => {
    const { renderer, renderCalls } = createRecordingUnderlayRenderer();
    const stage = createStage(createStageContainer(800, 600), { underlayRenderer: renderer });
    stage.setCanvasConfig(createTestCanvasConfig({ underlay: createTestUnderlay() }));
    await flushMicrotasks();

    stage.zoomBy(4);
    vi.advanceTimersByTime(150);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(2);

    const highResImage = findHighResImage(stage.stage);
    setDevicePixelRatio(2);
    stage.setSize({ width: 600, height: 400 });
    expect(highResImage.visible()).toBe(false);

    vi.advanceTimersByTime(149);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(2);

    vi.advanceTimersByTime(1);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(3);

    const resizeRender = renderCalls[2]!;
    expect(resizeRender.canvas.width).toBe(1200);
    expect(resizeRender.canvas.height).toBe(800);
    expect(resizeRender.scale).toBeCloseTo(32 / 3, 5);
    expect(resizeRender.region?.x).toBeCloseTo(225, 5);
    expect(resizeRender.region?.y).toBeCloseTo(168.75, 5);
    expect(resizeRender.region?.width).toBeCloseTo(112.5, 5);
    expect(resizeRender.region?.height).toBeCloseTo(75, 5);
    expect(highResImage.x()).toBeCloseTo(300, 5);
    expect(highResImage.y()).toBeCloseTo(225, 5);
    expect(highResImage.width()).toBeCloseTo(150, 5);
    expect(highResImage.height()).toBeCloseTo(100, 5);

    stage.destroy();
  });

  it("keeps maximum zoom capped at 5x", async () => {
    const { renderer } = createRecordingUnderlayRenderer();
    const stage = createStage(createStageContainer(800, 600), { underlayRenderer: renderer });
    stage.setCanvasConfig(createTestCanvasConfig({ underlay: createTestUnderlay() }));
    await flushMicrotasks();

    stage.zoomBy(10);
    const underlayWorld = stage.stage.findOne<Konva.Group>(".canvas-underlay-world")!;
    expect(underlayWorld.scaleX()).toBe(5);
    expect(underlayWorld.scaleY()).toBe(5);

    stage.destroy();
  });

  it("skips high-res rendering when base bitmap meets target resolution and discards old high-res when zooming back out", async () => {
    setDevicePixelRatio(2);
    const { renderer, renderCalls } = createRecordingUnderlayRenderer();
    const stage = createStage(createStageContainer(800, 600), { underlayRenderer: renderer });
    stage.setCanvasConfig(createTestCanvasConfig({ underlay: createTestUnderlay() }));
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(1);
    expect(renderCalls[0]?.canvas.width).toBe(1920);
    expect(renderCalls[0]?.canvas.height).toBe(1440);

    // At 1x, 0.5x, 0.1x, and fitToWorld: target <= 2 px/world -> skip high-res completely
    vi.advanceTimersByTime(500);
    await flushMicrotasks();
    stage.zoomBy(0.5);
    vi.advanceTimersByTime(500);
    await flushMicrotasks();
    stage.zoomBy(0.2);
    vi.advanceTimersByTime(500);
    await flushMicrotasks();
    stage.fitToWorld();
    vi.advanceTimersByTime(500);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(1);

    // Zoom to 2x (target 4 px/world > 2 px/world) -> renders high-res
    stage.resetView();
    stage.zoomBy(2);
    vi.advanceTimersByTime(150);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(2);
    const highResCanvas = renderCalls[1]!.canvas;
    expect(highResCanvas.width).toBe(1600);
    expect(highResCanvas.height).toBe(1200);

    // Zoom back to 1x -> discards and releases old high-res canvas and skips re-render
    stage.resetView();
    const highResImage = findHighResImage(stage.stage);
    expect(highResImage.visible()).toBe(false);
    expect(highResCanvas.width).toBe(0);
    expect(highResCanvas.height).toBe(0);

    vi.advanceTimersByTime(500);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(2);
    expect(highResImage.visible()).toBe(false);

    stage.destroy();
  });

  it("renders only the clamped intersection on partial overlap and skips when viewport is disjoint from underlay", async () => {
    const { renderer, renderCalls } = createRecordingUnderlayRenderer();
    const stage = createStage(createStageContainer(800, 600), { underlayRenderer: renderer });
    mockStageContentBounds(stage.stage.content, 800, 600);
    stage.setCanvasConfig(
      createTestCanvasConfig({
        fixedSize: { width: 2400, height: 1800 },
        underlay: createTestUnderlay(),
      }),
    );
    await flushMicrotasks();

    // Zoom to 4x around center -> pos (-1200, -900); pan by (-2000, -1500) -> visible world [800..1000] x [600..750]
    // Intersection with underlay [0..960] x [0..720] is [800..960] x [600..720] (160x120 world)
    stage.zoomBy(4);
    panStage(stage.stage.content, { x: 2000, y: 1500 }, { x: 0, y: 0 });
    vi.advanceTimersByTime(150);
    await flushMicrotasks();

    expect(renderCalls).toHaveLength(2);
    const partialRender = renderCalls[1]!;
    const highResImage = findHighResImage(stage.stage);
    expect(partialRender.region?.x).toBeCloseTo(600, 5);
    expect(partialRender.region?.y).toBeCloseTo(450, 5);
    expect(partialRender.region?.width).toBeCloseTo(120, 5);
    expect(partialRender.region?.height).toBeCloseTo(90, 5);
    expect(partialRender.canvas.width).toBe(640);
    expect(partialRender.canvas.height).toBe(480);
    expect(highResImage.x()).toBeCloseTo(800, 5);
    expect(highResImage.y()).toBeCloseTo(600, 5);
    expect(highResImage.width()).toBeCloseTo(160, 5);
    expect(highResImage.height()).toBeCloseTo(120, 5);

    // Pan further outside underlay bounds -> empty intersection -> skip
    panStage(stage.stage.content, { x: 800, y: 600 }, { x: 0, y: 0 });
    vi.advanceTimersByTime(500);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(2);
    expect(highResImage.visible()).toBe(false);

    stage.destroy();
  });

  it("renders high-res at 1x on large sheets capped at 4096 px base bitmap while skipping at 0.5x", async () => {
    const { renderer, renderCalls } = createRecordingUnderlayRenderer({
      pageSize: { width: 6000, height: 4500 },
    });
    const stage = createStage(createStageContainer(800, 600), { underlayRenderer: renderer });
    stage.setCanvasConfig(
      createTestCanvasConfig({
        fixedSize: { width: 8000, height: 6000 },
        underlay: createTestUnderlay({
          pageSize: { width: 6000, height: 4500 },
          width: 8000,
          height: 6000,
        }),
      }),
    );
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(1);
    expect(renderCalls[0]?.canvas.width).toBe(4096);

    // At 0.5x (0.5 <= 4096/8000 = 0.512 px/world): base bitmap is sharp enough -> skip
    stage.zoomBy(0.5);
    vi.advanceTimersByTime(500);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(1);

    // Return to 1.0x (1.0 > 0.512 px/world): renders crisp 800x600 visible region
    stage.resetView();
    vi.advanceTimersByTime(150);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(2);
    expect(renderCalls[1]?.canvas.width).toBe(800);
    expect(renderCalls[1]?.canvas.height).toBe(600);
    expect(renderCalls[1]?.region).toEqual({ x: 0, y: 0, width: 600, height: 450 });

    stage.destroy();
  });

  it("aborts in-flight high-res renders via AbortSignal on new interaction, retains at most one high-res canvas, and ignores stale resolutions", async () => {
    interface DeferredRender {
      opts: UnderlayRenderPageOptions;
      resolve: () => void;
    }
    const deferredHighRes: DeferredRender[] = [];
    const { renderer } = createRecordingUnderlayRenderer({
      onRenderPage: (opts) => {
        if (!opts.region) return;
        return new Promise<void>((resolve) => {
          deferredHighRes.push({ opts, resolve });
        });
      },
    });

    const stage = createStage(createStageContainer(800, 600), { underlayRenderer: renderer });
    mockStageContentBounds(stage.stage.content, 800, 600);
    stage.setCanvasConfig(createTestCanvasConfig({ underlay: createTestUnderlay() }));
    await flushMicrotasks();

    const highResImage = findHighResImage(stage.stage);

    // Complete render1
    stage.zoomBy(3);
    vi.advanceTimersByTime(150);
    await flushMicrotasks();
    const render1 = deferredHighRes[0]!;
    render1.resolve();
    await flushMicrotasks();
    expect(highResImage.image()).toBe(render1.opts.canvas);

    // Pan releases render1 canvas immediately and triggers render2 after 150 ms
    panStage(stage.stage.content, { x: 400, y: 300 }, { x: 340, y: 270 });
    expect(highResImage.visible()).toBe(false);
    expect(render1.opts.canvas.width).toBe(0);
    expect(render1.opts.canvas.height).toBe(0);

    vi.advanceTimersByTime(150);
    await flushMicrotasks();
    const render2 = deferredHighRes[1]!;
    expect(render2.opts.signal?.aborted).toBe(false);

    // Wheel zoom aborts in-flight render2 and schedules render3
    stage.stage.content.dispatchEvent(
      new WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        deltaY: -100,
        clientX: 400,
        clientY: 300,
      }),
    );
    expect(render2.opts.signal?.aborted).toBe(true);

    vi.advanceTimersByTime(150);
    await flushMicrotasks();
    const render3 = deferredHighRes[2]!;
    render3.resolve();
    await flushMicrotasks();
    expect(highResImage.image()).toBe(render3.opts.canvas);

    // Stale render2 resolving late never replaces render3 and releases its canvas
    render2.resolve();
    await flushMicrotasks();
    expect(highResImage.image()).toBe(render3.opts.canvas);
    expect(render2.opts.canvas.width).toBe(0);
    expect(render2.opts.canvas.height).toBe(0);

    const liveCanvases = deferredHighRes
      .map((item) => item.opts.canvas)
      .filter((canvas) => canvas.width > 0 && canvas.height > 0);
    expect(liveCanvases).toEqual([render3.opts.canvas]);

    stage.destroy();
  });

  it("preserves the base bitmap and releases the temporary canvas when a high-res render fails", async () => {
    const failedCanvases: HTMLCanvasElement[] = [];
    const { renderer } = createRecordingUnderlayRenderer({
      onRenderPage: (opts) => {
        if (!opts.region) return;
        failedCanvases.push(opts.canvas);
        return Promise.reject(new Error("transient render failure"));
      },
    });

    const stage = createStage(createStageContainer(800, 600), { underlayRenderer: renderer });
    stage.setCanvasConfig(createTestCanvasConfig({ underlay: createTestUnderlay() }));
    await flushMicrotasks();

    stage.zoomBy(4);
    vi.advanceTimersByTime(150);
    await flushMicrotasks();

    const baseImage = stage.stage.findOne<Konva.Image>(".canvas-underlay-image")!;
    const placeholder = stage.stage.findOne<Konva.Rect>(".canvas-underlay-placeholder")!;
    const highResImage = findHighResImage(stage.stage);
    expect(baseImage.visible()).toBe(true);
    expect(placeholder.visible()).toBe(false);
    expect(highResImage.visible()).toBe(false);
    expect(failedCanvases).toHaveLength(1);
    expect(failedCanvases[0]?.width).toBe(0);
    expect(failedCanvases[0]?.height).toBe(0);

    stage.destroy();
  });

  describe("device canvas limit constraints", () => {
    async function captureHighResDimensions(params: {
      limits: CanvasMockLimits;
      viewport: { width: number; height: number };
      dpr: number;
      zoom: number;
    }): Promise<Array<{ width: number; height: number; scale: number }>> {
      canvasMock.setLimits(params.limits);
      setDevicePixelRatio(params.dpr);
      const calls: Array<{ width: number; height: number; scale: number }> = [];
      const { renderer } = createRecordingUnderlayRenderer({
        pageSize: { width: 3000, height: 2250 },
        onRenderPage: (opts) => {
          calls.push({
            width: opts.canvas.width,
            height: opts.canvas.height,
            scale: opts.scale,
          });
        },
      });
      const stage = createStage(
        createStageContainer(params.viewport.width, params.viewport.height),
        {
          underlayRenderer: renderer,
        },
      );
      stage.setCanvasConfig(
        createTestCanvasConfig({
          fixedSize: { width: 4000, height: 3000 },
          underlay: createTestUnderlay({
            pageSize: { width: 3000, height: 2250 },
            width: 4000,
            height: 3000,
          }),
        }),
      );
      await flushMicrotasks();
      stage.zoomBy(params.zoom);
      vi.advanceTimersByTime(150);
      await flushMicrotasks();
      stage.destroy();
      return calls;
    }

    it("caps oversized high-res tiles to the device single-axis dimension limit", async () => {
      const calls = await captureHighResDimensions({
        limits: { maxDimension: 1024 },
        viewport: { width: 1600, height: 1200 },
        dpr: 2,
        zoom: 2,
      });
      expect(calls).toHaveLength(2);
      expect(calls[1]?.width).toBe(1024);
      expect(calls[1]?.height).toBe(768);
      expect(calls[1]?.scale).toBeCloseTo(1024 / 600, 5);
    });

    it("caps high-res tiles to the device canvas area limit while preserving aspect ratio", async () => {
      const calls = await captureHighResDimensions({
        limits: { maxDimension: 4096, maxArea: 500_000 },
        viewport: { width: 1600, height: 1200 },
        dpr: 1,
        zoom: 2,
      });
      expect(calls).toHaveLength(2);
      const tile = calls[1]!;
      expect(tile.width).toBeLessThanOrEqual(4096);
      expect(tile.height).toBeLessThanOrEqual(4096);
      expect(tile.width * tile.height).toBeLessThanOrEqual(500_000);
      expect(tile.width / tile.height).toBeCloseTo(4 / 3, 2);
    });

    it("skips high-res rendering when device limits clamp the full visible region to base bitmap density", async () => {
      const calls = await captureHighResDimensions({
        limits: { maxDimension: 1024 },
        viewport: { width: 2000, height: 1500 },
        dpr: 1,
        zoom: 0.5,
      });
      expect(calls).toHaveLength(1);
    });
  });

  describe("cleanup and visibility lifecycle", () => {
    function createControllableRenderer() {
      const deferred: Array<{
        src: string;
        opts: UnderlayRenderPageOptions;
        resolve: () => void;
      }> = [];
      const disposedSrcs: string[] = [];
      let deferHighRes = false;

      const renderer: UnderlayRenderer = {
        open: async (source): Promise<UnderlayDocument> => {
          const src = String(source);
          return {
            pageCount: 1,
            getPageSize: async () => ({ width: 720, height: 540 }),
            renderPage: (opts) => {
              if (!opts.region) return Promise.resolve();
              if (!deferHighRes) {
                deferred.push({ src, opts, resolve: () => undefined });
                return Promise.resolve();
              }
              return new Promise<void>((resolve) => {
                deferred.push({ src, opts, resolve });
              });
            },
            dispose: vi.fn(() => {
              disposedSrcs.push(src);
            }),
          };
        },
      };

      return {
        renderer,
        deferred,
        disposedSrcs,
        setDeferHighRes(next: boolean): void {
          deferHighRes = next;
        },
      };
    }

    it("stops, aborts, and cleans up high-res rendering when underlay is hidden and resumes when shown", async () => {
      const env = createControllableRenderer();
      const stage = createStage(createStageContainer(800, 600), { underlayRenderer: env.renderer });
      mockStageContentBounds(stage.stage.content, 800, 600);
      stage.setCanvasConfig(createTestCanvasConfig({ underlay: createTestUnderlay() }));
      await flushMicrotasks();

      const highResImage = findHighResImage(stage.stage);
      stage.zoomBy(4);
      vi.advanceTimersByTime(150);
      await flushMicrotasks();
      const firstCanvas = env.deferred[0]!.opts.canvas;
      expect(highResImage.visible()).toBe(true);

      // Hide releases displayed high-res canvas and suppresses renders during interaction
      stage.setCanvasConfig(
        createTestCanvasConfig({ underlay: createTestUnderlay({ visible: false }) }),
      );
      expect(highResImage.visible()).toBe(false);
      expect(firstCanvas.width).toBe(0);
      expect(firstCanvas.height).toBe(0);

      panStage(stage.stage.content, { x: 400, y: 300 }, { x: 350, y: 270 });
      vi.advanceTimersByTime(500);
      await flushMicrotasks();
      expect(env.deferred).toHaveLength(1);

      // Show schedules high-res again; hiding mid-render aborts in-flight render
      env.setDeferHighRes(true);
      stage.setCanvasConfig(
        createTestCanvasConfig({ underlay: createTestUnderlay({ visible: true }) }),
      );
      vi.advanceTimersByTime(150);
      await flushMicrotasks();
      const inFlight = env.deferred[1]!;
      expect(inFlight.opts.signal?.aborted).toBe(false);

      stage.setCanvasConfig(
        createTestCanvasConfig({ underlay: createTestUnderlay({ visible: false }) }),
      );
      expect(inFlight.opts.signal?.aborted).toBe(true);
      inFlight.resolve();
      await flushMicrotasks();
      expect(inFlight.opts.canvas.width).toBe(0);
      expect(highResImage.visible()).toBe(false);

      stage.destroy();
    });

    it("stops and cleans up high-res rendering when opacity becomes 0 and avoids double-compositing when semi-transparent", async () => {
      const env = createControllableRenderer();
      const stage = createStage(createStageContainer(800, 600), { underlayRenderer: env.renderer });
      mockStageContentBounds(stage.stage.content, 800, 600);
      stage.setCanvasConfig(
        createTestCanvasConfig({ underlay: createTestUnderlay({ opacity: 0.5 }) }),
      );
      await flushMicrotasks();

      const contentGroup = stage.stage.findOne<Konva.Group>(".canvas-underlay")!;
      const baseImage = stage.stage.findOne<Konva.Image>(".canvas-underlay-image")!;
      const highResImage = findHighResImage(stage.stage);

      stage.zoomBy(4);
      vi.advanceTimersByTime(150);
      await flushMicrotasks();
      const semiCanvas = env.deferred[0]!.opts.canvas;
      expect(highResImage.visible()).toBe(true);
      expect(contentGroup.opacity()).toBeCloseTo(0.5, 5);
      // Only one image layer contributes non-zero alpha when semi-transparent
      expect(baseImage.getAbsoluteOpacity()).toBe(0);
      expect(highResImage.getAbsoluteOpacity()).toBeCloseTo(0.5, 5);

      // Setting opacity to 0 clears high-res and suppresses renders during interaction
      stage.setCanvasConfig(
        createTestCanvasConfig({ underlay: createTestUnderlay({ opacity: 0 }) }),
      );
      expect(highResImage.visible()).toBe(false);
      expect(semiCanvas.width).toBe(0);
      expect(semiCanvas.height).toBe(0);

      panStage(stage.stage.content, { x: 400, y: 300 }, { x: 360, y: 280 });
      vi.advanceTimersByTime(500);
      await flushMicrotasks();
      expect(env.deferred).toHaveLength(1);

      // Restoring positive opacity resumes high-res rendering after 150 ms
      stage.setCanvasConfig(
        createTestCanvasConfig({ underlay: createTestUnderlay({ opacity: 1 }) }),
      );
      vi.advanceTimersByTime(150);
      await flushMicrotasks();
      expect(env.deferred).toHaveLength(2);
      expect(highResImage.visible()).toBe(true);
      expect(highResImage.getAbsoluteOpacity()).toBe(1);

      stage.destroy();
    });

    it("aborts in-flight high-res and renders new underlay high-res on replace", async () => {
      const env = createControllableRenderer();
      const stage = createStage(createStageContainer(800, 600), { underlayRenderer: env.renderer });
      stage.setCanvasConfig(
        createTestCanvasConfig({ underlay: createTestUnderlay({ src: "plan-a.pdf" }) }),
      );
      await flushMicrotasks();

      env.setDeferHighRes(true);
      stage.zoomBy(4);
      vi.advanceTimersByTime(150);
      await flushMicrotasks();
      const inFlight = env.deferred[0]!;
      expect(inFlight.opts.signal?.aborted).toBe(false);

      env.setDeferHighRes(false);
      stage.setCanvasConfig(
        createTestCanvasConfig({ underlay: createTestUnderlay({ src: "plan-b.pdf" }) }),
      );
      expect(inFlight.opts.signal?.aborted).toBe(true);
      expect(env.disposedSrcs).toContain("plan-a.pdf");
      inFlight.resolve();
      await flushMicrotasks();
      expect(inFlight.opts.canvas.width).toBe(0);

      // Once plan-b base loads at current 4x zoom, plan-b high-res renders after 150 ms
      vi.advanceTimersByTime(150);
      await flushMicrotasks();
      const highResImage = findHighResImage(stage.stage);
      expect(env.deferred).toHaveLength(2);
      expect(env.deferred[1]?.src).toBe("plan-b.pdf");
      expect(highResImage.visible()).toBe(true);
      expect(highResImage.image()).toBe(env.deferred[1]!.opts.canvas);

      stage.destroy();
    });

    it("stops and cleans up high-res rendering when underlay is removed", async () => {
      const env = createControllableRenderer();
      const stage = createStage(createStageContainer(800, 600), { underlayRenderer: env.renderer });
      stage.setCanvasConfig(
        createTestCanvasConfig({ underlay: createTestUnderlay({ src: "plan-a.pdf" }) }),
      );
      await flushMicrotasks();

      stage.zoomBy(4);
      vi.advanceTimersByTime(150);
      await flushMicrotasks();
      const displayedCanvas = env.deferred[0]!.opts.canvas;
      const highResImage = findHighResImage(stage.stage);
      expect(highResImage.visible()).toBe(true);

      stage.setCanvasConfig(createTestCanvasConfig({ underlay: undefined }));
      expect(highResImage.visible()).toBe(false);
      expect(displayedCanvas.width).toBe(0);
      expect(displayedCanvas.height).toBe(0);
      expect(env.disposedSrcs).toContain("plan-a.pdf");

      vi.advanceTimersByTime(500);
      await flushMicrotasks();
      expect(env.deferred).toHaveLength(1);

      stage.destroy();
    });

    it("aborts in-flight high-res and cleans up resources on stage destroy", async () => {
      const env = createControllableRenderer();
      const stage = createStage(createStageContainer(800, 600), { underlayRenderer: env.renderer });
      stage.setCanvasConfig(
        createTestCanvasConfig({ underlay: createTestUnderlay({ src: "plan-c.pdf" }) }),
      );
      await flushMicrotasks();

      env.setDeferHighRes(true);
      stage.zoomBy(4);
      vi.advanceTimersByTime(150);
      await flushMicrotasks();
      const inFlight = env.deferred[0]!;
      expect(inFlight.opts.signal?.aborted).toBe(false);

      stage.destroy();
      expect(inFlight.opts.signal?.aborted).toBe(true);
      expect(env.disposedSrcs).toContain("plan-c.pdf");
      inFlight.resolve();
      await flushMicrotasks();
      expect(inFlight.opts.canvas.width).toBe(0);
      expect(inFlight.opts.canvas.height).toBe(0);

      vi.advanceTimersByTime(500);
      await flushMicrotasks();
      expect(env.deferred).toHaveLength(1);
    });
  });

  describe("mode consistency and display raf preservation", () => {
    it.each([EditorMode.EDIT, EditorMode.PREVIEW, EditorMode.DISPLAY])(
      "renders zoom and pan high-res tiles identically in %s mode and preserves them across dynamic mode switches",
      async (mode) => {
        const { renderer, renderCalls } = createRecordingUnderlayRenderer();
        const stage = createStage(createStageContainer(800, 600), {
          mode,
          underlayRenderer: renderer,
        });
        mockStageContentBounds(stage.stage.content, 800, 600);
        stage.setCanvasConfig(createTestCanvasConfig({ underlay: createTestUnderlay() }));
        await flushMicrotasks();

        const highResImage = findHighResImage(stage.stage);
        stage.zoomBy(4);
        vi.advanceTimersByTime(150);
        await flushMicrotasks();
        expect(renderCalls).toHaveLength(2);
        expect(renderCalls[1]?.region).toEqual({
          x: 225,
          y: 168.75,
          width: 150,
          height: 112.5,
        });
        expect(highResImage.visible()).toBe(true);

        panStage(stage.stage.content, { x: 400, y: 300 }, { x: 320, y: 260 });
        expect(highResImage.visible()).toBe(false);
        vi.advanceTimersByTime(150);
        await flushMicrotasks();
        expect(renderCalls).toHaveLength(3);
        expect(renderCalls[2]?.region?.x).toBeCloseTo(240, 5);
        expect(renderCalls[2]?.region?.y).toBeCloseTo(176.25, 5);
        expect(highResImage.visible()).toBe(true);

        stage.setMode(EditorMode.PREVIEW);
        stage.setMode(EditorMode.DISPLAY);
        stage.setMode(EditorMode.EDIT);
        vi.advanceTimersByTime(300);
        await flushMicrotasks();
        expect(renderCalls).toHaveLength(3);
        expect(highResImage.visible()).toBe(true);

        stage.destroy();
      },
    );

    it("keeps display-mode pipe flow raf animation ticking continuously through zoom, debounce, and high-res rendering", async () => {
      let resolveHighRes: (() => void) | null = null;
      const { renderer, renderCalls } = createRecordingUnderlayRenderer({
        onRenderPage: (opts) => {
          if (!opts.region) return;
          return new Promise<void>((resolve) => {
            resolveHighRes = resolve;
          });
        },
      });
      const pipeNode: NodeInstance = {
        id: "pipe-1",
        type: "pipe_path",
        name: "Chilled Supply",
        visual: {
          x: 100,
          y: 100,
          width: 240,
          height: 20,
          rotation: 0,
          zIndex: 1,
          scaleX: 1,
          scaleY: 1,
          opacity: 1,
          visible: true,
          fill: "#0ea5e9",
          stroke: "#0284c7",
          strokeWidth: 6,
        },
        geometryData: {
          kind: "pipe_path",
          points: [
            { x: 0, y: 0 },
            { x: 240, y: 0 },
          ],
          cornerRadius: 0,
          dashed: false,
          arrowStart: false,
          arrowEnd: false,
          flowEnabled: true,
          flowSpeed: 120,
        },
        businessData: {
          deviceInfo: { isBound: false },
          dataBindings: [],
        },
      };

      const stage = createStage(createStageContainer(800, 600), {
        mode: EditorMode.DISPLAY,
        underlayRenderer: renderer,
      });
      stage.setCanvasConfig(createTestCanvasConfig({ underlay: createTestUnderlay() }));
      stage.setNodes([pipeNode]);
      await flushMicrotasks();

      const pipeGroup = stage.stage.findOne<Konva.Group>("#pipe-1")!;
      const flowOverlay = pipeGroup
        .getChildren()
        .find(
          (child) => child.getClassName() === "Line" && child.visible() && !child.listening(),
        ) as Konva.Line | undefined;
      expect(flowOverlay).toBeDefined();

      vi.advanceTimersByTime(64);
      const offsetBeforeZoom = flowOverlay!.dashOffset();
      expect(offsetBeforeZoom).not.toBe(0);

      stage.zoomBy(4);
      vi.advanceTimersByTime(150);
      await flushMicrotasks();
      expect(renderCalls).toHaveLength(2);
      const offsetDuringHighRes = flowOverlay!.dashOffset();
      expect(offsetDuringHighRes).not.toBe(offsetBeforeZoom);

      vi.advanceTimersByTime(64);
      const offsetStillPending = flowOverlay!.dashOffset();
      expect(offsetStillPending).not.toBe(offsetDuringHighRes);

      resolveHighRes!();
      await flushMicrotasks();
      expect(findHighResImage(stage.stage).visible()).toBe(true);

      vi.advanceTimersByTime(64);
      expect(flowOverlay!.dashOffset()).not.toBe(offsetStillPending);

      stage.destroy();
    });
  });
});
