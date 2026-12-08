import type Konva from "konva";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createStage } from "../createStage";
import { EditorMode } from "../types/interaction";
import {
  CanvasSizeMode,
  CanvasUnderlayKind,
  type CanvasConfig,
  type CanvasUnderlay,
  type NodeInstance,
} from "../types/schema";
import type {
  UnderlayDocument,
  UnderlayRenderer,
  UnderlayRenderPageOptions,
} from "../underlay/rendererPort";

interface RecordedCanvasFill {
  canvas: HTMLCanvasElement;
  fillStyle: string | CanvasGradient | CanvasPattern;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface CanvasMockLimits {
  maxDimension?: number;
  maxArea?: number;
}

const recordedFills: RecordedCanvasFill[] = [];
let mockCanvasLimits: CanvasMockLimits = {};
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

beforeEach(() => {
  vi.useFakeTimers();
  setDevicePixelRatio(1);
  recordedFills.length = 0;
  mockCanvasLimits = {};
  const paintedCanvases = new WeakSet<HTMLCanvasElement>();
  const emptyPixels = new Uint8ClampedArray(4);
  const paintedPixels = new Uint8ClampedArray([255, 255, 255, 255]);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    if (
      mockCanvasLimits.maxDimension !== undefined &&
      (this.width > mockCanvasLimits.maxDimension || this.height > mockCanvasLimits.maxDimension)
    ) {
      return null;
    }
    if (
      mockCanvasLimits.maxArea !== undefined &&
      this.width * this.height > mockCanvasLimits.maxArea
    ) {
      return null;
    }
    const state = { fillStyle: "#000000" as string | CanvasGradient | CanvasPattern };
    return new Proxy(
      {
        canvas: this,
        getImageData: vi.fn(() => ({
          data: paintedCanvases.has(this) ? paintedPixels : emptyPixels,
        })),
        measureText: vi.fn(() => ({ width: 40 })),
        fillRect: vi.fn((x: number, y: number, width: number, height: number) => {
          paintedCanvases.add(this);
          recordedFills.push({
            canvas: this,
            fillStyle: state.fillStyle,
            x,
            y,
            width,
            height,
          });
        }),
      },
      {
        get: (target, property) => {
          if (property === "fillStyle") return state.fillStyle;
          return Reflect.get(target, property) ?? vi.fn();
        },
        set: (target, property, value: unknown) => {
          if (property === "fillStyle") {
            state.fillStyle = value as string | CanvasGradient | CanvasPattern;
            return true;
          }
          return Reflect.set(target, property, value);
        },
      },
    ) as unknown as CanvasRenderingContext2D;
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  restoreDevicePixelRatio();
  document.body.innerHTML = "";
});

function createContainer(width = 800, height = 600): HTMLDivElement {
  const container = document.createElement("div");
  Object.defineProperty(container, "clientWidth", { value: width, configurable: true });
  Object.defineProperty(container, "clientHeight", { value: height, configurable: true });
  document.body.append(container);
  return container;
}

function createUnderlay(overrides: Partial<CanvasUnderlay> = {}): CanvasUnderlay {
  return {
    kind: CanvasUnderlayKind.PDF,
    src: "https://example.test/floorplan.pdf",
    page: 1,
    pageSize: { width: 720, height: 540 },
    width: 960,
    height: 720,
    opacity: 1,
    visible: true,
    fileName: "floorplan.pdf",
    ...overrides,
  };
}

function createCanvasConfig(overrides: Partial<CanvasConfig> = {}): CanvasConfig {
  return {
    sizeMode: CanvasSizeMode.FIXED,
    fixedSize: { width: 960, height: 720 },
    backgroundColor: "#1e293b",
    grid: {
      enabled: true,
      size: 24,
      color: "#cbd5e1",
      opacity: 1,
      strokeWidth: 1,
    },
    ...overrides,
  };
}

function mockStageContentBounds(content: HTMLDivElement, width = 800, height = 600): void {
  Object.defineProperty(content, "clientWidth", { value: width, configurable: true });
  Object.defineProperty(content, "clientHeight", { value: height, configurable: true });
  vi.spyOn(content, "getBoundingClientRect").mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    width,
    height,
    right: width,
    bottom: height,
    toJSON: () => ({}),
  });
}

async function flushMicrotasks(rounds = 8): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await Promise.resolve();
  }
}

function panStage(
  content: HTMLDivElement,
  from: { x: number; y: number },
  to: { x: number; y: number },
): void {
  content.dispatchEvent(
    new MouseEvent("mousedown", {
      bubbles: true,
      cancelable: true,
      button: 2,
      clientX: from.x,
      clientY: from.y,
    }),
  );
  content.dispatchEvent(
    new MouseEvent("mousemove", {
      bubbles: true,
      cancelable: true,
      button: 2,
      clientX: to.x,
      clientY: to.y,
    }),
  );
  content.dispatchEvent(
    new MouseEvent("mouseup", {
      bubbles: true,
      cancelable: true,
      button: 2,
      clientX: to.x,
      clientY: to.y,
    }),
  );
}

describe("createStage zoom-adaptive high-resolution underlay rendering", () => {
  it("debounces 150 ms after zoom, pan, and viewport resize to render the visible underlay intersection at scale * devicePixelRatio and keeps max zoom at 5x", async () => {
    const renderCalls: UnderlayRenderPageOptions[] = [];
    const renderer: UnderlayRenderer = {
      open: async (): Promise<UnderlayDocument> => ({
        pageCount: 1,
        getPageSize: async () => ({ width: 720, height: 540 }),
        renderPage: async (opts) => {
          renderCalls.push(opts);
        },
        dispose: vi.fn(),
      }),
    };

    const stage = createStage(createContainer(800, 600), { underlayRenderer: renderer });
    mockStageContentBounds(stage.stage.content, 800, 600);
    stage.setCanvasConfig(createCanvasConfig({ underlay: createUnderlay() }));
    await flushMicrotasks();

    // Base bitmap rendered once (full page, no region)
    expect(renderCalls).toHaveLength(1);
    expect(renderCalls[0]?.region).toBeUndefined();

    // 1. Zoom to 4x around viewport center (400, 300) -> visible world rect [300..500] x [225..375]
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

    // High-res image overlays base bitmap with white backing and listening: false
    const contentGroup = stage.stage.findOne<Konva.Group>(".canvas-underlay")!;
    const baseImage = stage.stage.findOne<Konva.Image>(".canvas-underlay-image")!;
    const highResImage = contentGroup
      .getChildren()
      .find((child) => child.getClassName() === "Image" && child !== baseImage) as
      | Konva.Image
      | undefined;

    expect(highResImage).toBeDefined();
    expect(highResImage!.listening()).toBe(false);
    expect(highResImage!.visible()).toBe(true);
    expect(highResImage!.zIndex()).toBeGreaterThan(baseImage.zIndex());
    expect(highResImage!.image()).toBe(zoomRender.canvas);
    expect(highResImage!.x()).toBeCloseTo(300, 5);
    expect(highResImage!.y()).toBeCloseTo(225, 5);
    expect(highResImage!.width()).toBeCloseTo(200, 5);
    expect(highResImage!.height()).toBeCloseTo(150, 5);

    const whiteBacking = recordedFills.find(
      (entry) =>
        entry.canvas === zoomRender.canvas &&
        entry.fillStyle === "#ffffff" &&
        entry.x === 0 &&
        entry.y === 0 &&
        entry.width === 800 &&
        entry.height === 600,
    );
    expect(whiteBacking).toBeDefined();

    // 2. Panning resets debounce timer and renders the new visible intersection once settled
    panStage(stage.stage.content, { x: 400, y: 300 }, { x: 320, y: 260 });
    expect(highResImage!.visible()).toBe(false);

    vi.advanceTimersByTime(100);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(2);

    // Second pan resets the 150 ms window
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
    expect(highResImage!.visible()).toBe(true);
    expect(highResImage!.x()).toBeCloseTo(330, 5);
    expect(highResImage!.y()).toBeCloseTo(240, 5);

    // 3. Viewport resize + DPR=2 renders at scale * devicePixelRatio for resized visible region
    setDevicePixelRatio(2);
    stage.setSize({ width: 600, height: 400 });
    expect(highResImage!.visible()).toBe(false);

    vi.advanceTimersByTime(149);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(3);

    vi.advanceTimersByTime(1);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(4);

    const resizeRender = renderCalls[3]!;
    expect(resizeRender.canvas.width).toBe(1200);
    expect(resizeRender.canvas.height).toBe(800);
    expect(resizeRender.scale).toBeCloseTo(32 / 3, 5);
    expect(resizeRender.region?.x).toBeCloseTo(247.5, 5);
    expect(resizeRender.region?.y).toBeCloseTo(180, 5);
    expect(resizeRender.region?.width).toBeCloseTo(112.5, 5);
    expect(resizeRender.region?.height).toBeCloseTo(75, 5);
    expect(highResImage!.x()).toBeCloseTo(330, 5);
    expect(highResImage!.y()).toBeCloseTo(240, 5);
    expect(highResImage!.width()).toBeCloseTo(150, 5);
    expect(highResImage!.height()).toBeCloseTo(100, 5);

    // 4. Max zoom remains capped at 5x
    stage.zoomBy(10);
    const worldGroup = stage.stage.getLayers()[1]!.getChildren()[0] as Konva.Group;
    expect(worldGroup.scaleX()).toBe(5);
    expect(worldGroup.scaleY()).toBe(5);

    stage.destroy();
  });

  it("skips high-res rendering when base bitmap already meets target resolution or viewport does not intersect underlay, and discards old high-res when zooming back out", async () => {
    const renderCalls: UnderlayRenderPageOptions[] = [];
    const renderer: UnderlayRenderer = {
      open: async (): Promise<UnderlayDocument> => ({
        pageCount: 1,
        getPageSize: async () => ({ width: 720, height: 540 }),
        renderPage: async (opts) => {
          renderCalls.push(opts);
        },
        dispose: vi.fn(),
      }),
    };

    // 1. Standard 960x720 underlay at dpr=2 -> base bitmap is 1920x1440 (2 px/world)
    setDevicePixelRatio(2);
    const stage = createStage(createContainer(800, 600), { underlayRenderer: renderer });
    mockStageContentBounds(stage.stage.content, 800, 600);
    stage.setCanvasConfig(createCanvasConfig({ underlay: createUnderlay() }));
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(1);
    expect(renderCalls[0]?.canvas.width).toBe(1920);
    expect(renderCalls[0]?.canvas.height).toBe(1440);

    // At 1x, 0.5x, 0.1x, and fitToWorld: target <= 2 px/world -> skip high-res completely
    vi.advanceTimersByTime(500);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(1);

    stage.zoomBy(0.5);
    vi.advanceTimersByTime(500);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(1);

    stage.zoomBy(0.2); // clamped to 0.1x
    vi.advanceTimersByTime(500);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(1);

    stage.fitToWorld();
    vi.advanceTimersByTime(500);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(1);

    // Zoom to 2x (target = 4 px/world > 2 px/world) -> triggers high-res
    stage.resetView();
    stage.zoomBy(2);
    vi.advanceTimersByTime(150);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(2);
    const highResCanvas = renderCalls[1]!.canvas;
    expect(highResCanvas.width).toBe(1600);
    expect(highResCanvas.height).toBe(1200);

    // Zoom back to 1x -> discards and releases old high-res canvas, skips re-render
    stage.resetView();
    const highResImage = stage.stage.findOne<Konva.Image>(".canvas-underlay-hires-image")!;
    expect(highResImage.visible()).toBe(false);
    expect(highResCanvas.width).toBe(0);
    expect(highResCanvas.height).toBe(0);

    vi.advanceTimersByTime(500);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(2);
    expect(highResImage.visible()).toBe(false);

    // 2. Partial intersection & disjoint viewport when canvas fixedSize exceeds underlay bounds
    // Note: baseCanvas is 1920x1440 (2 px/world), so at dpr=1 we zoom to 4x (4 px/world > 2 px/world).
    setDevicePixelRatio(1);
    stage.setCanvasConfig(
      createCanvasConfig({
        fixedSize: { width: 2400, height: 1800 },
        underlay: createUnderlay(),
      }),
    );
    // Zoom to 4x around viewport center (400, 300) -> pos (-1200, -900)
    stage.zoomBy(4);
    // Pan by (-2000, -1500) screen px -> pos (-3200, -2400), visible world [800..1000] x [600..750]
    // Intersection with underlay [0..960] x [0..720] is [800..960] x [600..720] (160x120 world)
    panStage(stage.stage.content, { x: 2000, y: 1500 }, { x: 0, y: 0 });
    vi.advanceTimersByTime(150);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(3);
    const partialRender = renderCalls[2]!;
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

    // Pan further outside underlay bounds -> pos (-4000, -3000), visible world [1000..1200] x [750..900] -> skip
    panStage(stage.stage.content, { x: 800, y: 600 }, { x: 0, y: 0 });
    vi.advanceTimersByTime(500);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(3);
    expect(highResImage.visible()).toBe(false);
    stage.destroy();

    // 3. Large A0-scale underlay (8000x6000 world, base capped at 4096x3072 = 0.512 px/world)
    const largeRenderCalls: UnderlayRenderPageOptions[] = [];
    const largeStage = createStage(createContainer(800, 600), {
      underlayRenderer: {
        open: async (): Promise<UnderlayDocument> => ({
          pageCount: 1,
          getPageSize: async () => ({ width: 6000, height: 4500 }),
          renderPage: async (opts) => {
            largeRenderCalls.push(opts);
          },
          dispose: vi.fn(),
        }),
      },
    });
    largeStage.setCanvasConfig(
      createCanvasConfig({
        fixedSize: { width: 8000, height: 6000 },
        underlay: createUnderlay({
          pageSize: { width: 6000, height: 4500 },
          width: 8000,
          height: 6000,
        }),
      }),
    );
    await flushMicrotasks();
    expect(largeRenderCalls).toHaveLength(1);
    expect(largeRenderCalls[0]?.canvas.width).toBe(4096);

    // Zoom to 0.5x (0.5 <= 0.512 px/world) -> skips high-res
    largeStage.zoomBy(0.5);
    vi.advanceTimersByTime(500);
    await flushMicrotasks();
    expect(largeRenderCalls).toHaveLength(1);

    // Return to 1.0x (1.0 > 0.512 px/world) -> triggers high-res for visible 800x600 region
    largeStage.resetView();
    vi.advanceTimersByTime(150);
    await flushMicrotasks();
    expect(largeRenderCalls).toHaveLength(2);
    expect(largeRenderCalls[1]?.canvas.width).toBe(800);
    expect(largeRenderCalls[1]?.canvas.height).toBe(600);
    expect(largeRenderCalls[1]?.region).toEqual({ x: 0, y: 0, width: 600, height: 450 });

    largeStage.destroy();
  });

  it("cancels in-flight high-res renders on new interaction, keeps at most one high-res image, ignores stale results, and preserves base bitmap on high-res error", async () => {
    interface DeferredRender {
      opts: UnderlayRenderPageOptions;
      resolve: () => void;
      reject: (error: unknown) => void;
    }
    const baseCalls: UnderlayRenderPageOptions[] = [];
    const deferredHighRes: DeferredRender[] = [];

    const renderer: UnderlayRenderer = {
      open: async (): Promise<UnderlayDocument> => ({
        pageCount: 1,
        getPageSize: async () => ({ width: 720, height: 540 }),
        renderPage: (opts) => {
          if (!opts.region) {
            baseCalls.push(opts);
            return Promise.resolve();
          }
          return new Promise<void>((resolve, reject) => {
            deferredHighRes.push({ opts, resolve, reject });
          });
        },
        dispose: vi.fn(),
      }),
    };

    const stage = createStage(createContainer(800, 600), { underlayRenderer: renderer });
    mockStageContentBounds(stage.stage.content, 800, 600);
    stage.setCanvasConfig(createCanvasConfig({ underlay: createUnderlay() }));
    await flushMicrotasks();
    expect(baseCalls).toHaveLength(1);

    const baseImage = stage.stage.findOne<Konva.Image>(".canvas-underlay-image")!;
    const highResImage = stage.stage.findOne<Konva.Image>(".canvas-underlay-hires-image")!;
    const placeholder = stage.stage.findOne<Konva.Rect>(".canvas-underlay-placeholder")!;

    // 1. First high-res render completes and is displayed
    stage.zoomBy(3);
    vi.advanceTimersByTime(150);
    await flushMicrotasks();
    expect(deferredHighRes).toHaveLength(1);
    const render1 = deferredHighRes[0]!;
    expect(render1.opts.signal?.aborted).toBe(false);
    render1.resolve();
    await flushMicrotasks();

    expect(highResImage.visible()).toBe(true);
    expect(highResImage.image()).toBe(render1.opts.canvas);
    expect(render1.opts.canvas.width).toBeGreaterThan(0);

    // 2. Starting a pan immediately discards/releases render1 canvas, then triggers render2
    panStage(stage.stage.content, { x: 400, y: 300 }, { x: 340, y: 270 });
    expect(highResImage.visible()).toBe(false);
    expect(highResImage.image()).toBeUndefined();
    expect(render1.opts.canvas.width).toBe(0);
    expect(render1.opts.canvas.height).toBe(0);

    vi.advanceTimersByTime(150);
    await flushMicrotasks();
    expect(deferredHighRes).toHaveLength(2);
    const render2 = deferredHighRes[1]!;
    expect(render2.opts.signal?.aborted).toBe(false);

    // 3. Wheel zoom while render2 is still in flight aborts render2 via AbortSignal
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

    // After 150 ms, render3 starts
    vi.advanceTimersByTime(150);
    await flushMicrotasks();
    expect(deferredHighRes).toHaveLength(3);
    const render3 = deferredHighRes[2]!;
    expect(render3.opts.signal?.aborted).toBe(false);

    // Complete render3 first, then resolve stale render2 late (simulating a slow/non-cooperative renderer)
    render3.resolve();
    await flushMicrotasks();
    expect(highResImage.visible()).toBe(true);
    expect(highResImage.image()).toBe(render3.opts.canvas);

    render2.resolve();
    await flushMicrotasks();
    // Stale render2 must NEVER overwrite render3 and its canvas must be released
    expect(highResImage.image()).toBe(render3.opts.canvas);
    expect(render2.opts.canvas.width).toBe(0);
    expect(render2.opts.canvas.height).toBe(0);

    // Verify at most one high-res canvas is live (width > 0 && height > 0)
    const liveHighResCanvases = deferredHighRes
      .map((item) => item.opts.canvas)
      .filter((canvas) => canvas.width > 0 && canvas.height > 0);
    expect(liveHighResCanvases).toEqual([render3.opts.canvas]);

    // 4. Non-stale high-res render rejection leaves base bitmap visible without error placeholder
    stage.zoomBy(1.2);
    expect(render3.opts.canvas.width).toBe(0);
    vi.advanceTimersByTime(150);
    await flushMicrotasks();
    expect(deferredHighRes).toHaveLength(4);
    const render4 = deferredHighRes[3]!;
    render4.reject(new Error("transient render failure"));
    await flushMicrotasks();

    expect(baseImage.visible()).toBe(true);
    expect(placeholder.visible()).toBe(false);
    expect(highResImage.visible()).toBe(false);
    expect(render4.opts.canvas.width).toBe(0);
    expect(render4.opts.canvas.height).toBe(0);

    stage.destroy();
  });

  it("bounds high-res canvas dimensions and area by device canvas limits and skips when clamped tile is no sharper than base bitmap", async () => {
    const captureHighRes = async (params: {
      limits: CanvasMockLimits;
      viewport: { width: number; height: number };
      dpr: number;
      zoom: number;
    }): Promise<Array<{ width: number; height: number; scale: number }>> => {
      mockCanvasLimits = params.limits;
      setDevicePixelRatio(params.dpr);
      const calls: Array<{ width: number; height: number; scale: number }> = [];
      const stage = createStage(createContainer(params.viewport.width, params.viewport.height), {
        underlayRenderer: {
          open: async (): Promise<UnderlayDocument> => ({
            pageCount: 1,
            getPageSize: async () => ({ width: 3000, height: 2250 }),
            renderPage: async (opts) => {
              calls.push({
                width: opts.canvas.width,
                height: opts.canvas.height,
                scale: opts.scale,
              });
            },
            dispose: vi.fn(),
          }),
        },
      });
      stage.setCanvasConfig(
        createCanvasConfig({
          fixedSize: { width: 4000, height: 3000 },
          underlay: createUnderlay({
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
    };

    // 1. Device single-axis limit 1024 px constrains oversized visible region (3200x2400 -> 1024x768)
    const dimLimited = await captureHighRes({
      limits: { maxDimension: 1024 },
      viewport: { width: 1600, height: 1200 },
      dpr: 2,
      zoom: 2,
    });
    expect(dimLimited).toHaveLength(2);
    expect(dimLimited[1]?.width).toBe(1024);
    expect(dimLimited[1]?.height).toBe(768);
    expect(dimLimited[1]?.scale).toBeCloseTo(1024 / 600, 5);

    // 2. Device area limit 500,000 px constrains high-res tile area while preserving aspect ratio
    const areaLimited = await captureHighRes({
      limits: { maxDimension: 4096, maxArea: 500_000 },
      viewport: { width: 1600, height: 1200 },
      dpr: 1,
      zoom: 2,
    });
    expect(areaLimited).toHaveLength(2);
    const tile = areaLimited[1]!;
    expect(tile.width).toBeLessThanOrEqual(4096);
    expect(tile.height).toBeLessThanOrEqual(4096);
    expect(tile.width * tile.height).toBeLessThanOrEqual(500_000);
    expect(tile.width / tile.height).toBeCloseTo(4 / 3, 2);

    // 3. When entire underlay is visible and device limit clamps high-res down to base bitmap size, skip
    const clampedToBase = await captureHighRes({
      limits: { maxDimension: 1024 },
      viewport: { width: 2000, height: 1500 },
      dpr: 1,
      zoom: 0.5,
    });
    expect(clampedToBase).toHaveLength(1);
  });

  it("stops and cleans up high-res rendering on hide, opacity=0, replace, remove, and destroy, and avoids double-alpha when semi-transparent", async () => {
    interface DeferredHighRes {
      src: string;
      opts: UnderlayRenderPageOptions;
      resolve: () => void;
    }
    let deferHighRes = false;
    const deferred: DeferredHighRes[] = [];
    const disposedSrcs: string[] = [];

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

    const stage = createStage(createContainer(800, 600), { underlayRenderer: renderer });
    mockStageContentBounds(stage.stage.content, 800, 600);
    stage.setCanvasConfig(
      createCanvasConfig({ underlay: createUnderlay({ src: "plan-a.pdf", opacity: 0.5 }) }),
    );
    await flushMicrotasks();

    const contentGroup = stage.stage.findOne<Konva.Group>(".canvas-underlay")!;
    const baseImage = stage.stage.findOne<Konva.Image>(".canvas-underlay-image")!;
    const highResImage = stage.stage.findOne<Konva.Image>(".canvas-underlay-hires-image")!;

    // Zoom to 4x with opacity=0.5 -> high-res displays at 0.5 without double-compositing baseImage
    stage.zoomBy(4);
    vi.advanceTimersByTime(150);
    await flushMicrotasks();
    expect(deferred).toHaveLength(1);
    const firstCanvas = deferred[0]!.opts.canvas;
    expect(highResImage.visible()).toBe(true);
    expect(contentGroup.opacity()).toBeCloseTo(0.5, 5);
    expect(baseImage.visible()).toBe(true);
    expect(baseImage.opacity()).toBe(0);

    // 1. Hide underlay (visible: false) -> releases high-res canvas & suppresses renders while hidden
    stage.setCanvasConfig(
      createCanvasConfig({
        underlay: createUnderlay({ src: "plan-a.pdf", opacity: 0.5, visible: false }),
      }),
    );
    expect(highResImage.visible()).toBe(false);
    expect(firstCanvas.width).toBe(0);
    expect(firstCanvas.height).toBe(0);

    panStage(stage.stage.content, { x: 400, y: 300 }, { x: 350, y: 270 });
    vi.advanceTimersByTime(500);
    await flushMicrotasks();
    expect(deferred).toHaveLength(1);

    // Re-showing while still at 4x schedules high-res again; also verify aborting in-flight on hide
    deferHighRes = true;
    stage.setCanvasConfig(
      createCanvasConfig({
        underlay: createUnderlay({ src: "plan-a.pdf", opacity: 0.5, visible: true }),
      }),
    );
    vi.advanceTimersByTime(150);
    await flushMicrotasks();
    expect(deferred).toHaveLength(2);
    const inFlightBeforeHide = deferred[1]!;
    expect(inFlightBeforeHide.opts.signal?.aborted).toBe(false);

    stage.setCanvasConfig(
      createCanvasConfig({
        underlay: createUnderlay({ src: "plan-a.pdf", opacity: 0.5, visible: false }),
      }),
    );
    expect(inFlightBeforeHide.opts.signal?.aborted).toBe(true);
    inFlightBeforeHide.resolve();
    await flushMicrotasks();
    expect(inFlightBeforeHide.opts.canvas.width).toBe(0);
    expect(highResImage.visible()).toBe(false);

    // 2. Restore visible=true -> complete high-res, then set opacity=0 -> clears & suppresses
    deferHighRes = false;
    stage.setCanvasConfig(
      createCanvasConfig({
        underlay: createUnderlay({ src: "plan-a.pdf", opacity: 0.6, visible: true }),
      }),
    );
    vi.advanceTimersByTime(150);
    await flushMicrotasks();
    expect(deferred).toHaveLength(3);
    const opacityCanvas = deferred[2]!.opts.canvas;
    expect(highResImage.visible()).toBe(true);

    stage.setCanvasConfig(
      createCanvasConfig({
        underlay: createUnderlay({ src: "plan-a.pdf", opacity: 0, visible: true }),
      }),
    );
    expect(highResImage.visible()).toBe(false);
    expect(opacityCanvas.width).toBe(0);
    expect(opacityCanvas.height).toBe(0);

    panStage(stage.stage.content, { x: 400, y: 300 }, { x: 360, y: 280 });
    vi.advanceTimersByTime(500);
    await flushMicrotasks();
    expect(deferred).toHaveLength(3);

    // Restore opacity=1 -> triggers in-flight render, then test replace underlay aborts it
    deferHighRes = true;
    stage.setCanvasConfig(
      createCanvasConfig({
        underlay: createUnderlay({ src: "plan-a.pdf", opacity: 1, visible: true }),
      }),
    );
    vi.advanceTimersByTime(150);
    await flushMicrotasks();
    expect(deferred).toHaveLength(4);
    const inFlightBeforeReplace = deferred[3]!;
    expect(inFlightBeforeReplace.opts.signal?.aborted).toBe(false);

    // 3. Replace underlay -> aborts old high-res, disposes old doc, schedules new high-res once base ready
    deferHighRes = false;
    stage.setCanvasConfig(
      createCanvasConfig({
        underlay: createUnderlay({ src: "plan-b.pdf", opacity: 1, visible: true }),
      }),
    );
    expect(inFlightBeforeReplace.opts.signal?.aborted).toBe(true);
    expect(disposedSrcs).toContain("plan-a.pdf");
    inFlightBeforeReplace.resolve();
    await flushMicrotasks();
    expect(inFlightBeforeReplace.opts.canvas.width).toBe(0);

    // 150 ms after plan-b base loads at current 4x zoom, plan-b high-res renders
    vi.advanceTimersByTime(150);
    await flushMicrotasks();
    expect(deferred).toHaveLength(5);
    expect(deferred[4]?.src).toBe("plan-b.pdf");
    const planBCanvas = deferred[4]!.opts.canvas;
    expect(highResImage.visible()).toBe(true);
    expect(highResImage.image()).toBe(planBCanvas);
    expect(baseImage.opacity()).toBe(1);

    // 4. Remove underlay -> clears high-res canvas, aborts pending/in-flight, disposes doc
    stage.setCanvasConfig(createCanvasConfig({ underlay: undefined }));
    expect(highResImage.visible()).toBe(false);
    expect(planBCanvas.width).toBe(0);
    expect(planBCanvas.height).toBe(0);
    expect(disposedSrcs).toContain("plan-b.pdf");
    vi.advanceTimersByTime(500);
    await flushMicrotasks();
    expect(deferred).toHaveLength(5);

    // 5. Destroy stage while high-res is in flight -> aborts signal, disposes doc, ignores late resolve
    deferHighRes = true;
    stage.setCanvasConfig(
      createCanvasConfig({
        underlay: createUnderlay({ src: "plan-c.pdf", opacity: 1, visible: true }),
      }),
    );
    await flushMicrotasks();
    vi.advanceTimersByTime(150);
    await flushMicrotasks();
    expect(deferred).toHaveLength(6);
    const inFlightBeforeDestroy = deferred[5]!;
    expect(inFlightBeforeDestroy.opts.signal?.aborted).toBe(false);

    stage.destroy();
    expect(inFlightBeforeDestroy.opts.signal?.aborted).toBe(true);
    expect(disposedSrcs).toContain("plan-c.pdf");
    inFlightBeforeDestroy.resolve();
    await flushMicrotasks();
    expect(inFlightBeforeDestroy.opts.canvas.width).toBe(0);
    expect(inFlightBeforeDestroy.opts.canvas.height).toBe(0);
    vi.advanceTimersByTime(500);
    await flushMicrotasks();
    expect(deferred).toHaveLength(6);
  });

  it("behaves consistently across edit, preview, and display modes without disrupting display pipe flow raf animation", async () => {
    // 1. Consistent zoom + pan high-res rendering across all three modes
    for (const mode of [EditorMode.EDIT, EditorMode.PREVIEW, EditorMode.DISPLAY]) {
      const renderCalls: UnderlayRenderPageOptions[] = [];
      const stage = createStage(createContainer(800, 600), {
        mode,
        underlayRenderer: {
          open: async (): Promise<UnderlayDocument> => ({
            pageCount: 1,
            getPageSize: async () => ({ width: 720, height: 540 }),
            renderPage: async (opts) => {
              renderCalls.push(opts);
            },
            dispose: vi.fn(),
          }),
        },
      });
      mockStageContentBounds(stage.stage.content, 800, 600);
      stage.setCanvasConfig(createCanvasConfig({ underlay: createUnderlay() }));
      await flushMicrotasks();

      const highResImage = stage.stage.findOne<Konva.Image>(".canvas-underlay-hires-image")!;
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
      expect(highResImage.listening()).toBe(false);

      panStage(stage.stage.content, { x: 400, y: 300 }, { x: 320, y: 260 });
      expect(highResImage.visible()).toBe(false);
      vi.advanceTimersByTime(150);
      await flushMicrotasks();

      expect(renderCalls).toHaveLength(3);
      expect(renderCalls[2]?.region?.x).toBeCloseTo(240, 5);
      expect(renderCalls[2]?.region?.y).toBeCloseTo(176.25, 5);
      expect(highResImage.visible()).toBe(true);

      // Switching modes dynamically preserves the valid high-res image without reloading
      stage.setMode(EditorMode.PREVIEW);
      stage.setMode(EditorMode.DISPLAY);
      stage.setMode(EditorMode.EDIT);
      vi.advanceTimersByTime(300);
      await flushMicrotasks();
      expect(renderCalls).toHaveLength(3);
      expect(highResImage.visible()).toBe(true);

      stage.destroy();
    }

    // 2. Display mode pipe flow RAF animation runs continuously through zoom, debounce, and high-res render
    let resolveHighRes: (() => void) | null = null;
    const displayRenderCalls: UnderlayRenderPageOptions[] = [];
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

    const displayStage = createStage(createContainer(800, 600), {
      mode: EditorMode.DISPLAY,
      underlayRenderer: {
        open: async (): Promise<UnderlayDocument> => ({
          pageCount: 1,
          getPageSize: async () => ({ width: 720, height: 540 }),
          renderPage: (opts) => {
            displayRenderCalls.push(opts);
            if (!opts.region) return Promise.resolve();
            return new Promise<void>((resolve) => {
              resolveHighRes = resolve;
            });
          },
          dispose: vi.fn(),
        }),
      },
    });
    displayStage.setCanvasConfig(createCanvasConfig({ underlay: createUnderlay() }));
    displayStage.setNodes([pipeNode]);
    await flushMicrotasks();

    const pipeGroup = displayStage.stage.findOne<Konva.Group>("#pipe-1")!;
    const flowOverlay = pipeGroup
      .getChildren()
      .find((child) => child.getClassName() === "Line" && child.visible() && !child.listening()) as
      | Konva.Line
      | undefined;
    expect(flowOverlay).toBeDefined();

    // Advance RAF before zoom
    vi.advanceTimersByTime(64);
    const offsetBeforeZoom = flowOverlay!.dashOffset();
    expect(offsetBeforeZoom).not.toBe(0);

    // Zoom to 4x and advance through the 150 ms debounce while RAF keeps ticking
    displayStage.zoomBy(4);
    vi.advanceTimersByTime(150);
    await flushMicrotasks();
    expect(displayRenderCalls).toHaveLength(2);
    const offsetDuringHighRes = flowOverlay!.dashOffset();
    expect(offsetDuringHighRes).not.toBe(offsetBeforeZoom);

    // RAF keeps ticking while high-res render is still pending
    vi.advanceTimersByTime(64);
    const offsetStillPending = flowOverlay!.dashOffset();
    expect(offsetStillPending).not.toBe(offsetDuringHighRes);

    // Complete high-res render -> both high-res image is visible and RAF keeps ticking afterwards
    resolveHighRes!();
    await flushMicrotasks();
    const displayHighRes = displayStage.stage.findOne<Konva.Image>(".canvas-underlay-hires-image")!;
    expect(displayHighRes.visible()).toBe(true);

    vi.advanceTimersByTime(64);
    expect(flowOverlay!.dashOffset()).not.toBe(offsetStillPending);

    displayStage.destroy();
  });
});
