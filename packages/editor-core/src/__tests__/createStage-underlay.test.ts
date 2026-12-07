import type Konva from "konva";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createHeadlessEditor,
  createRemoveCanvasUnderlayCommand,
  createSetCanvasUnderlayCommand,
  createUpdateCanvasUnderlayCommand,
} from "../index";
import * as core from "../index";
import { createStage } from "../createStage";
import { EditorMode } from "../types/interaction";
import {
  CanvasSizeMode,
  CanvasUnderlayKind,
  type CanvasConfig,
  type CanvasUnderlay,
  type NodeInstance,
} from "../types/schema";
import { DEFAULT_STAGE_UI_MESSAGES, DEFAULT_STAGE_UI_THEME } from "../stage/createStage/constants";
import type { StageUiMessages, StageUiTheme } from "../stage/types";
import {
  UnderlayRendererError,
  UnderlayRendererErrorCode,
  type UnderlayDocument,
  type UnderlayRenderer,
  type UnderlayRenderPageOptions,
  type UnderlaySource,
} from "../underlay/rendererPort";

interface RecordedCanvasFill {
  canvas: HTMLCanvasElement;
  fillStyle: string | CanvasGradient | CanvasPattern;
  x: number;
  y: number;
  width: number;
  height: number;
}

const recordedFills: RecordedCanvasFill[] = [];

interface CanvasMockLimits {
  maxDimension?: number;
  maxArea?: number;
}

let mockCanvasLimits: CanvasMockLimits = {};

beforeEach(() => {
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
    opacity: 0.75,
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

function createRectNode(id: string, x: number, y: number): NodeInstance {
  return {
    id,
    type: "rect",
    name: id,
    visual: {
      x,
      y,
      width: 80,
      height: 60,
      rotation: 0,
      zIndex: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "#3b82f6",
      stroke: "#1d4ed8",
      strokeWidth: 1,
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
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

describe("underlay renderer port public contract", () => {
  it("exports underlay renderer error codes, error class, type guard, and default stage messages", () => {
    expect(core.UnderlayRendererErrorCode).toEqual({
      PASSWORD_REQUIRED: "password-required",
      CORRUPTED: "corrupted",
      NOT_PDF: "not-pdf",
      LOAD_FAILED: "load-failed",
    });

    const cause = new Error("root cause");
    const err = new core.UnderlayRendererError(
      core.UnderlayRendererErrorCode.PASSWORD_REQUIRED,
      "PDF requires a password",
      { cause },
    );

    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(core.UnderlayRendererError);
    expect(err.name).toBe("UnderlayRendererError");
    expect(err.code).toBe("password-required");
    expect(err.message).toBe("PDF requires a password");
    expect(err.cause).toBe(cause);
    expect(core.isUnderlayRendererError(err)).toBe(true);
    expect(core.isUnderlayRendererError(new Error("plain"))).toBe(false);
    expect(core.isUnderlayRendererError(null)).toBe(false);

    expect(core.DEFAULT_STAGE_UI_MESSAGES.underlay).toBeDefined();
    expect(core.DEFAULT_STAGE_UI_MESSAGES.underlay?.loading).toBeTruthy();
    expect(core.DEFAULT_STAGE_UI_MESSAGES.underlay?.rendererUnavailable).toBeTruthy();
    expect(core.DEFAULT_STAGE_UI_MESSAGES.underlay?.passwordRequired).toBeTruthy();
    expect(core.DEFAULT_STAGE_UI_MESSAGES.underlay?.corrupted).toBeTruthy();
    expect(core.DEFAULT_STAGE_UI_MESSAGES.underlay?.notPdf).toBeTruthy();
    expect(core.DEFAULT_STAGE_UI_MESSAGES.underlay?.loadFailed).toBeTruthy();
  });
});

describe("createStage underlay rendering contract", () => {
  it("renders underlay between background and grid at world (0,0) with white backing, opacity, visible, and no stretch on canvas resize", async () => {
    const renderCalls: UnderlayRenderPageOptions[] = [];
    const openSpy = vi.fn(
      async (): Promise<UnderlayDocument> => ({
        pageCount: 2,
        getPageSize: async () => ({ width: 720, height: 540 }),
        renderPage: async (opts) => {
          renderCalls.push(opts);
        },
        dispose: vi.fn(),
      }),
    );
    const renderer: UnderlayRenderer = { open: openSpy };

    const stage = createStage(createContainer(), { underlayRenderer: renderer });
    const underlay = createUnderlay({ opacity: 0.65, visible: true });
    stage.setCanvasConfig(createCanvasConfig({ underlay }));
    await flushMicrotasks();

    // Verify layer stack: background -> underlay -> grid -> nodes -> ui overlays
    const layers = stage.stage.getLayers();
    expect(layers).toHaveLength(3);
    const [gridLayer, worldLayer, uiLayer] = layers;
    expect(gridLayer?.listening()).toBe(false);

    const gridChildren = gridLayer?.getChildren() ?? [];
    expect(gridChildren).toHaveLength(3);
    const [backgroundShape, underlayWorldGroup, gridShape] = gridChildren;
    expect(backgroundShape?.getClassName()).toBe("Rect");
    expect(underlayWorldGroup?.name()).toBe("canvas-underlay-world");
    expect(gridShape?.getClassName()).toBe("Shape");
    expect(backgroundShape!.zIndex()).toBeLessThan(underlayWorldGroup!.zIndex());
    expect(underlayWorldGroup!.zIndex()).toBeLessThan(gridShape!.zIndex());
    expect(gridLayer!.zIndex()).toBeLessThan(worldLayer!.zIndex());
    expect(worldLayer!.zIndex()).toBeLessThan(uiLayer!.zIndex());

    // Verify rendered image geometry, opacity, visible, white backing
    const contentGroup = stage.stage.findOne<Konva.Group>(".canvas-underlay");
    const imageNode = stage.stage.findOne<Konva.Image>(".canvas-underlay-image");
    expect(contentGroup).toBeDefined();
    expect(imageNode).toBeDefined();
    expect(contentGroup?.visible()).toBe(true);
    expect(contentGroup?.opacity()).toBeCloseTo(0.65, 5);
    expect(imageNode?.visible()).toBe(true);
    expect(imageNode?.x()).toBe(0);
    expect(imageNode?.y()).toBe(0);
    expect(imageNode?.width()).toBe(960);
    expect(imageNode?.height()).toBe(720);
    expect(renderCalls).toHaveLength(1);
    expect(renderCalls[0]?.page).toBe(1);
    expect(imageNode?.image()).toBe(renderCalls[0]?.canvas);

    const whiteBackingFill = recordedFills.find(
      (entry) =>
        entry.canvas === renderCalls[0]?.canvas &&
        entry.fillStyle === "#ffffff" &&
        entry.x === 0 &&
        entry.y === 0 &&
        entry.width === renderCalls[0]?.canvas.width &&
        entry.height === renderCalls[0]?.canvas.height,
    );
    expect(whiteBackingFill).toBeDefined();

    // Modifying fixedSize or sizeMode must not stretch or reload the underlay
    stage.setCanvasConfig(
      createCanvasConfig({
        sizeMode: CanvasSizeMode.FIXED,
        fixedSize: { width: 2000, height: 500 },
        underlay,
      }),
    );
    stage.setCanvasConfig(
      createCanvasConfig({
        sizeMode: CanvasSizeMode.FIT,
        fixedSize: { width: 2000, height: 500 },
        underlay,
      }),
    );
    await flushMicrotasks();

    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(imageNode?.x()).toBe(0);
    expect(imageNode?.y()).toBe(0);
    expect(imageNode?.width()).toBe(960);
    expect(imageNode?.height()).toBe(720);

    // Updating opacity and visible reflects without reloading
    stage.setCanvasConfig(
      createCanvasConfig({
        underlay: createUnderlay({ opacity: 0.3, visible: false }),
      }),
    );
    await flushMicrotasks();
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(contentGroup?.opacity()).toBeCloseTo(0.3, 5);
    expect(contentGroup?.visible()).toBe(false);

    stage.destroy();
  });

  it("passes pointer events through underlay for deselect, marquee selection, panning, and zoom sync", async () => {
    const renderer: UnderlayRenderer = {
      open: async () => ({
        pageCount: 1,
        getPageSize: async () => ({ width: 720, height: 540 }),
        renderPage: async () => undefined,
        dispose: vi.fn(),
      }),
    };
    const selectionHistory: string[][] = [];
    const stage = createStage(createContainer(800, 600), {
      underlayRenderer: renderer,
      onSelectionChange: (ids) => {
        selectionHistory.push([...ids]);
        stage.setSelection(ids);
      },
    });
    mockStageContentBounds(stage.stage.content, 800, 600);
    stage.setCanvasConfig(createCanvasConfig({ underlay: createUnderlay() }));
    stage.setNodes([createRectNode("device-1", 120, 120)]);
    stage.setSelection(["device-1"]);
    await flushMicrotasks();

    // Underlay hierarchy must never listen to pointer events
    const underlayWorld = stage.stage.findOne<Konva.Group>(".canvas-underlay-world")!;
    expect(underlayWorld.listening()).toBe(false);
    for (const descendant of underlayWorld.find(() => true)) {
      expect(descendant.listening()).toBe(false);
    }
    // Clicking empty area over the underlay clears selection
    expect(stage.stage.getIntersection({ x: 450, y: 350 })).toBeNull();
    stage.stage.content.dispatchEvent(
      new MouseEvent("mousedown", {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: 450,
        clientY: 350,
      }),
    );
    window.dispatchEvent(
      new MouseEvent("mouseup", {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: 450,
        clientY: 350,
      }),
    );
    expect(selectionHistory.at(-1)).toEqual([]);

    // Marquee selection starting over the underlay selects nodes inside the marquee
    stage.stage.content.dispatchEvent(
      new MouseEvent("mousedown", {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: 100,
        clientY: 100,
      }),
    );
    stage.stage.content.dispatchEvent(
      new MouseEvent("mousemove", {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: 240,
        clientY: 220,
      }),
    );
    stage.stage.content.dispatchEvent(
      new MouseEvent("mouseup", {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: 240,
        clientY: 220,
      }),
    );
    expect(selectionHistory.at(-1)).toEqual(["device-1"]);

    // Right-click pan over underlay moves underlayWorld identically with worldGroup
    const worldLayer = stage.stage.getLayers()[1]!;
    const worldGroup = worldLayer.getChildren()[0] as Konva.Group;
    stage.stage.content.dispatchEvent(
      new MouseEvent("mousedown", {
        bubbles: true,
        cancelable: true,
        button: 2,
        clientX: 400,
        clientY: 300,
      }),
    );
    stage.stage.content.dispatchEvent(
      new MouseEvent("mousemove", {
        bubbles: true,
        cancelable: true,
        button: 2,
        clientX: 340,
        clientY: 260,
      }),
    );
    stage.stage.content.dispatchEvent(
      new MouseEvent("mouseup", {
        bubbles: true,
        cancelable: true,
        button: 2,
        clientX: 340,
        clientY: 260,
      }),
    );
    expect(worldGroup.position()).toEqual({ x: -60, y: -40 });
    expect(underlayWorld.position()).toEqual(worldGroup.position());

    // Zoom / fitToWorld / resetView keep underlayWorld locked to worldGroup
    stage.zoomBy(1.5);
    expect(underlayWorld.scale()).toEqual(worldGroup.scale());
    expect(underlayWorld.position()).toEqual(worldGroup.position());

    stage.fitToWorld();
    expect(underlayWorld.scale()).toEqual(worldGroup.scale());
    expect(underlayWorld.position()).toEqual(worldGroup.position());

    stage.resetView();
    expect(underlayWorld.scale()).toEqual({ x: 1, y: 1 });
    expect(underlayWorld.position()).toEqual({ x: 0, y: 0 });

    stage.destroy();
  });

  it("passes src directly when resolveUnderlaySrc is omitted, and resolves string or ArrayBuffer when provided", async () => {
    const openedSources: UnderlaySource[] = [];
    const renderer: UnderlayRenderer = {
      open: async (source) => {
        openedSources.push(source);
        return {
          pageCount: 1,
          getPageSize: async () => ({ width: 720, height: 540 }),
          renderPage: async () => undefined,
          dispose: vi.fn(),
        };
      },
    };

    // 1. Default without resolveUnderlaySrc: raw dataURL/URL passed straight through
    const directStage = createStage(createContainer(), { underlayRenderer: renderer });
    directStage.setCanvasConfig(
      createCanvasConfig({ underlay: createUnderlay({ src: "data:application/pdf;base64,AAAA" }) }),
    );
    await flushMicrotasks();
    expect(openedSources).toEqual(["data:application/pdf;base64,AAAA"]);
    directStage.destroy();

    // 2. With resolveUnderlaySrc returning a signed URL, then an ArrayBuffer
    openedSources.length = 0;
    const binaryPdf = new Uint8Array([0x25, 0x50, 0x44, 0x46]).buffer;
    const resolveUnderlaySrc = vi.fn(async (src: string) =>
      src === "asset://signed" ? "https://cdn.example.test/signed.pdf?sig=1" : binaryPdf,
    );
    const resolvedStage = createStage(createContainer(), {
      underlayRenderer: renderer,
      resolveUnderlaySrc,
    });
    resolvedStage.setCanvasConfig(
      createCanvasConfig({ underlay: createUnderlay({ src: "asset://signed" }) }),
    );
    await flushMicrotasks();
    expect(resolveUnderlaySrc).toHaveBeenCalledWith("asset://signed");
    expect(openedSources[0]).toBe("https://cdn.example.test/signed.pdf?sig=1");

    resolvedStage.setCanvasConfig(
      createCanvasConfig({ underlay: createUnderlay({ src: "asset://binary" }) }),
    );
    await flushMicrotasks();
    expect(resolveUnderlaySrc).toHaveBeenCalledWith("asset://binary");
    expect(openedSources[1]).toBe(binaryPdf);

    resolvedStage.destroy();
  });

  it("caps base bitmap long side at 4096 px and respects smaller device canvas dimension and area limits", async () => {
    const captureRender = async (
      limits: CanvasMockLimits,
    ): Promise<{
      width: number;
      height: number;
      scale: number;
      imageWidth: number;
      imageHeight: number;
    }> => {
      mockCanvasLimits = limits;
      let captured: { width: number; height: number; scale: number } | null = null;
      const renderer: UnderlayRenderer = {
        open: async () => ({
          pageCount: 1,
          getPageSize: async () => ({ width: 6000, height: 4500 }),
          renderPage: async (opts) => {
            captured = {
              width: opts.canvas.width,
              height: opts.canvas.height,
              scale: opts.scale,
            };
          },
          dispose: vi.fn(),
        }),
      };
      const stage = createStage(createContainer(), { underlayRenderer: renderer });
      stage.setCanvasConfig(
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
      const imageNode = stage.stage.findOne<Konva.Image>(".canvas-underlay-image")!;
      const result = {
        ...captured!,
        imageWidth: imageNode.width(),
        imageHeight: imageNode.height(),
      };
      stage.destroy();
      return result;
    };

    // 1. Default desktop limit: capped to 4096 on the long side, preserving 4:3 aspect ratio
    const desktop = await captureRender({});
    expect(desktop.width).toBe(4096);
    expect(desktop.height).toBe(3072);
    expect(desktop.scale).toBeCloseTo(4096 / 6000, 6);
    expect(desktop.imageWidth).toBe(8000);
    expect(desktop.imageHeight).toBe(6000);

    // 2. Device with 2048 px max single canvas dimension
    const smallDim = await captureRender({ maxDimension: 2048 });
    expect(smallDim.width).toBe(2048);
    expect(smallDim.height).toBe(1536);
    expect(smallDim.scale).toBeCloseTo(2048 / 6000, 6);

    // 3. Device with 4096 px max dimension but 2,000,000 px max area
    const smallArea = await captureRender({ maxDimension: 4096, maxArea: 2_000_000 });
    expect(smallArea.width).toBeLessThanOrEqual(4096);
    expect(smallArea.height).toBeLessThanOrEqual(4096);
    expect(smallArea.width * smallArea.height).toBeLessThanOrEqual(2_000_000);
    expect(smallArea.width / smallArea.height).toBeCloseTo(4 / 3, 2);
  });

  it("shows white loading placeholder while loading and switches to rendered bitmap on completion", async () => {
    let resolveOpen: ((doc: UnderlayDocument) => void) | null = null;
    const renderer: UnderlayRenderer = {
      open: () =>
        new Promise<UnderlayDocument>((resolve) => {
          resolveOpen = resolve;
        }),
    };
    const stage = createStage(createContainer(), { underlayRenderer: renderer });
    stage.setCanvasConfig(
      createCanvasConfig({
        underlay: createUnderlay({ width: 1200, height: 900, opacity: 0.8 }),
      }),
    );

    const contentGroup = stage.stage.findOne<Konva.Group>(".canvas-underlay")!;
    const placeholderRect = stage.stage.findOne<Konva.Rect>(".canvas-underlay-placeholder")!;
    const statusText = stage.stage.findOne<Konva.Text>(".canvas-underlay-status-text")!;
    const imageNode = stage.stage.findOne<Konva.Image>(".canvas-underlay-image")!;

    expect(contentGroup.visible()).toBe(true);
    expect(contentGroup.opacity()).toBeCloseTo(0.8, 5);
    expect(placeholderRect.visible()).toBe(true);
    expect(placeholderRect.x()).toBe(0);
    expect(placeholderRect.y()).toBe(0);
    expect(placeholderRect.width()).toBe(1200);
    expect(placeholderRect.height()).toBe(900);
    expect(placeholderRect.fill()).toBe("#ffffff");
    expect(placeholderRect.listening()).toBe(false);
    expect(statusText.visible()).toBe(true);
    expect(statusText.text()).toBe(DEFAULT_STAGE_UI_MESSAGES.underlay?.loading);
    expect(statusText.listening()).toBe(false);
    expect(imageNode.visible()).toBe(false);

    // Updating opacity while loading updates immediately and survives into ready state
    stage.setCanvasConfig(
      createCanvasConfig({
        underlay: createUnderlay({ width: 1200, height: 900, opacity: 0.45 }),
      }),
    );
    expect(contentGroup.opacity()).toBeCloseTo(0.45, 5);

    resolveOpen!({
      pageCount: 1,
      getPageSize: async () => ({ width: 900, height: 675 }),
      renderPage: async () => undefined,
      dispose: vi.fn(),
    });
    await flushMicrotasks();

    expect(placeholderRect.visible()).toBe(false);
    expect(statusText.visible()).toBe(false);
    expect(imageNode.visible()).toBe(true);
    expect(contentGroup.opacity()).toBeCloseTo(0.45, 5);

    stage.destroy();
  });

  it("shows localized placeholder without blocking editing when renderer is missing or loading fails", async () => {
    const customMessages: StageUiMessages = {
      ...DEFAULT_STAGE_UI_MESSAGES,
      underlay: {
        loading: "Loading underlay...",
        rendererUnavailable: "PDF renderer is not configured",
        passwordRequired: "PDF is password-protected",
        corrupted: "PDF file is corrupted",
        notPdf: "File is not a PDF",
        loadFailed: "Failed to load underlay",
      },
    };
    const darkTheme: StageUiTheme = {
      ...DEFAULT_STAGE_UI_THEME,
      placeholderFill: "#1e293b",
      warning: "#f59e0b",
    };

    // 1. No renderer configured: displays localized placeholder, preserves reference, editing works
    const selectionHistory: string[][] = [];
    const noRendererStage = createStage(createContainer(800, 600), {
      onSelectionChange: (ids) => {
        selectionHistory.push([...ids]);
        noRendererStage.setSelection(ids);
      },
    });
    mockStageContentBounds(noRendererStage.stage.content, 800, 600);
    const canvasWithUnderlay = createCanvasConfig({ underlay: createUnderlay() });
    noRendererStage.setCanvasConfig(canvasWithUnderlay);
    noRendererStage.setNodes([createRectNode("device-1", 120, 120)]);

    const noRendererRect = noRendererStage.stage.findOne<Konva.Rect>(
      ".canvas-underlay-placeholder",
    )!;
    const noRendererText = noRendererStage.stage.findOne<Konva.Text>(
      ".canvas-underlay-status-text",
    )!;
    expect(noRendererRect.visible()).toBe(true);
    expect(noRendererRect.width()).toBe(960);
    expect(noRendererRect.height()).toBe(720);
    expect(noRendererText.visible()).toBe(true);
    expect(noRendererText.text()).toBe(DEFAULT_STAGE_UI_MESSAGES.underlay?.rendererUnavailable);
    expect(canvasWithUnderlay.underlay?.src).toBe("https://example.test/floorplan.pdf");

    // Dynamic locale & theme update immediately refreshes placeholder text and styling
    noRendererStage.setUiMessages(customMessages);
    noRendererStage.setUiTheme(darkTheme);
    expect(noRendererText.text()).toBe("PDF renderer is not configured");
    expect(noRendererRect.fill()).toBe("#1e293b");
    expect(noRendererRect.stroke()).toBe("#f59e0b");

    // Marquee selection over error placeholder still works unblocked
    noRendererStage.stage.content.dispatchEvent(
      new MouseEvent("mousedown", {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: 100,
        clientY: 100,
      }),
    );
    noRendererStage.stage.content.dispatchEvent(
      new MouseEvent("mousemove", {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: 240,
        clientY: 220,
      }),
    );
    noRendererStage.stage.content.dispatchEvent(
      new MouseEvent("mouseup", {
        bubbles: true,
        cancelable: true,
        button: 0,
        clientX: 240,
        clientY: 220,
      }),
    );
    expect(selectionHistory.at(-1)).toEqual(["device-1"]);
    noRendererStage.destroy();

    // 2. All four failure classifications + resolveUnderlaySrc rejection + out-of-range page
    const failureCases: Array<{
      name: string;
      error?: unknown;
      resolveError?: unknown;
      pageCount?: number;
      expectedMessage: string;
    }> = [
      {
        name: "password-required",
        error: new UnderlayRendererError(UnderlayRendererErrorCode.PASSWORD_REQUIRED),
        expectedMessage: "PDF is password-protected",
      },
      {
        name: "corrupted",
        error: new UnderlayRendererError(UnderlayRendererErrorCode.CORRUPTED),
        expectedMessage: "PDF file is corrupted",
      },
      {
        name: "not-pdf",
        error: new UnderlayRendererError(UnderlayRendererErrorCode.NOT_PDF),
        expectedMessage: "File is not a PDF",
      },
      {
        name: "load-failed",
        error: new UnderlayRendererError(UnderlayRendererErrorCode.LOAD_FAILED),
        expectedMessage: "Failed to load underlay",
      },
      {
        name: "resolve-failed",
        resolveError: new Error("403 forbidden"),
        expectedMessage: "Failed to load underlay",
      },
      {
        name: "resolve-timeout-abort",
        resolveError: Object.assign(new Error("Request timed out"), { name: "AbortError" }),
        expectedMessage: "Failed to load underlay",
      },
      {
        name: "page-out-of-range",
        pageCount: 1,
        expectedMessage: "Failed to load underlay",
      },
    ];

    for (const testCase of failureCases) {
      const disposeSpy = vi.fn();
      const renderer: UnderlayRenderer = {
        open: async () => {
          if (testCase.error) throw testCase.error;
          return {
            pageCount: testCase.pageCount ?? 1,
            getPageSize: async () => ({ width: 720, height: 540 }),
            renderPage: async () => undefined,
            dispose: disposeSpy,
          };
        },
      };
      const stage = createStage(createContainer(), {
        underlayRenderer: renderer,
        uiMessages: customMessages,
        resolveUnderlaySrc: testCase.resolveError
          ? async () => {
              throw testCase.resolveError;
            }
          : undefined,
      });
      stage.setCanvasConfig(
        createCanvasConfig({
          underlay: createUnderlay({
            src: `https://example.test/${testCase.name}.pdf`,
            page: testCase.pageCount !== undefined ? 3 : 1,
          }),
        }),
      );
      await flushMicrotasks();

      const rect = stage.stage.findOne<Konva.Rect>(".canvas-underlay-placeholder")!;
      const text = stage.stage.findOne<Konva.Text>(".canvas-underlay-status-text")!;
      const image = stage.stage.findOne<Konva.Image>(".canvas-underlay-image")!;
      expect(rect.visible()).toBe(true);
      expect(text.visible()).toBe(true);
      expect(text.text()).toBe(testCase.expectedMessage);
      expect(image.visible()).toBe(false);
      if (testCase.pageCount !== undefined) {
        expect(disposeSpy).toHaveBeenCalledTimes(1);
      }
      stage.destroy();
    }
  });

  it("aborts in-flight loads, disposes replaced/stale/destroyed resources, and ignores stale resolutions or rejections", async () => {
    const signalsBySrc = new Map<string, AbortSignal[]>();
    const renderSignalsBySrc = new Map<string, AbortSignal[]>();
    const openResolvers = new Map<string, (doc: UnderlayDocument) => void>();
    const openRejectors = new Map<string, (err: unknown) => void>();
    const renderResolvers = new Map<string, () => void>();
    const renderedCanvasBySrc = new Map<string, HTMLCanvasElement>();
    const disposedSrcs: string[] = [];

    const createFakeDoc = (src: string, deferRender = false): UnderlayDocument => ({
      pageCount: 1,
      getPageSize: async () => ({ width: 720, height: 540 }),
      renderPage: (opts) => {
        const list = renderSignalsBySrc.get(src) ?? [];
        if (opts.signal) list.push(opts.signal);
        renderSignalsBySrc.set(src, list);
        renderedCanvasBySrc.set(src, opts.canvas);
        if (!deferRender) return Promise.resolve();
        return new Promise<void>((resolve) => {
          renderResolvers.set(src, resolve);
        });
      },
      dispose: vi.fn(() => {
        disposedSrcs.push(src);
      }),
    });

    const renderer: UnderlayRenderer = {
      open: (source, opts) => {
        const src = String(source);
        const list = signalsBySrc.get(src) ?? [];
        if (opts?.signal) list.push(opts.signal);
        signalsBySrc.set(src, list);
        if (src === "slow-open.pdf" || src === "slow-reject.pdf") {
          return new Promise<UnderlayDocument>((resolve, reject) => {
            openResolvers.set(src, resolve);
            openRejectors.set(src, reject);
          });
        }
        return Promise.resolve(createFakeDoc(src, src === "slow-render.pdf"));
      },
    };

    const stage = createStage(createContainer(), { underlayRenderer: renderer });

    // 1. Start slow-open.pdf, replace with fast.pdf before slow-open settles
    stage.setCanvasConfig(
      createCanvasConfig({
        underlay: createUnderlay({ src: "slow-open.pdf", width: 800, height: 600 }),
      }),
    );
    expect(signalsBySrc.get("slow-open.pdf")?.[0]?.aborted).toBe(false);

    stage.setCanvasConfig(
      createCanvasConfig({
        underlay: createUnderlay({ src: "fast.pdf", width: 1200, height: 800 }),
      }),
    );
    expect(signalsBySrc.get("slow-open.pdf")?.[0]?.aborted).toBe(true);
    await flushMicrotasks();

    const imageNode = stage.stage.findOne<Konva.Image>(".canvas-underlay-image")!;
    expect(imageNode.visible()).toBe(true);
    expect(imageNode.width()).toBe(1200);
    expect(imageNode.height()).toBe(800);
    expect(imageNode.image()).toBe(renderedCanvasBySrc.get("fast.pdf"));

    // Late resolution of slow-open.pdf must be disposed and must NOT overwrite fast.pdf
    openResolvers.get("slow-open.pdf")!(createFakeDoc("slow-open.pdf"));
    await flushMicrotasks();
    expect(disposedSrcs).toContain("slow-open.pdf");
    expect(imageNode.image()).toBe(renderedCanvasBySrc.get("fast.pdf"));
    expect(imageNode.width()).toBe(1200);

    // 2. Start slow-reject.pdf, then switch to fast-2.pdf; late rejection must NOT show error
    stage.setCanvasConfig(
      createCanvasConfig({
        underlay: createUnderlay({ src: "slow-reject.pdf" }),
      }),
    );
    expect(disposedSrcs).toContain("fast.pdf");

    stage.setCanvasConfig(
      createCanvasConfig({
        underlay: createUnderlay({ src: "fast-2.pdf", width: 1000, height: 750 }),
      }),
    );
    await flushMicrotasks();
    openRejectors.get("slow-reject.pdf")!(
      new UnderlayRendererError(UnderlayRendererErrorCode.LOAD_FAILED),
    );
    await flushMicrotasks();
    expect(imageNode.visible()).toBe(true);
    expect(imageNode.image()).toBe(renderedCanvasBySrc.get("fast-2.pdf"));
    expect(stage.stage.findOne<Konva.Rect>(".canvas-underlay-placeholder")?.visible()).toBe(false);

    // 3. Start slow-render.pdf, then destroy stage mid-render: abort signal fires & doc disposed
    stage.setCanvasConfig(
      createCanvasConfig({
        underlay: createUnderlay({ src: "slow-render.pdf" }),
      }),
    );
    await flushMicrotasks();
    expect(disposedSrcs).toContain("fast-2.pdf");
    expect(renderSignalsBySrc.get("slow-render.pdf")?.[0]?.aborted).toBe(false);

    stage.destroy();
    expect(renderSignalsBySrc.get("slow-render.pdf")?.[0]?.aborted).toBe(true);

    // Resolving renderPage after destroy must dispose the opened doc and stay silent
    renderResolvers.get("slow-render.pdf")!();
    await flushMicrotasks();
    expect(disposedSrcs).toContain("slow-render.pdf");

    // Repeated destroy and post-destroy setCanvasConfig are safe no-ops
    expect(() => stage.destroy()).not.toThrow();
    expect(() =>
      stage.setCanvasConfig(
        createCanvasConfig({ underlay: createUnderlay({ src: "after-destroy.pdf" }) }),
      ),
    ).not.toThrow();
    expect(signalsBySrc.has("after-destroy.pdf")).toBe(false);
  });

  it("synchronizes stage underlay across set, update, replace, remove, undo, and redo via HeadlessEditor", async () => {
    const opened: string[] = [];
    const disposed: string[] = [];
    const renderer: UnderlayRenderer = {
      open: async (source) => {
        const src = String(source);
        opened.push(src);
        return {
          pageCount: 2,
          getPageSize: async () => ({ width: 720, height: 540 }),
          renderPage: async () => undefined,
          dispose: vi.fn(() => {
            disposed.push(src);
          }),
        };
      },
    };

    const editor = createHeadlessEditor();
    const stage = createStage(createContainer(), { underlayRenderer: renderer });
    const sync = async (): Promise<void> => {
      stage.setCanvasConfig(editor.exportDocument().canvas);
      await flushMicrotasks();
    };

    const contentGroup = stage.stage.findOne<Konva.Group>(".canvas-underlay")!;
    const imageNode = stage.stage.findOne<Konva.Image>(".canvas-underlay-image")!;

    // Set underlay A (720x540 pt -> 960x720 world)
    editor.execute(
      createSetCanvasUnderlayCommand({
        src: "plan-a.pdf",
        page: 1,
        pageSize: { width: 720, height: 540 },
      }),
    );
    await sync();
    expect(opened).toEqual(["plan-a.pdf"]);
    expect(imageNode.visible()).toBe(true);
    expect(imageNode.width()).toBe(960);

    // Update opacity: no reload, no dispose
    editor.execute(createUpdateCanvasUnderlayCommand({ opacity: 0.4 }));
    await sync();
    expect(opened).toEqual(["plan-a.pdf"]);
    expect(disposed).toEqual([]);
    expect(contentGroup.opacity()).toBeCloseTo(0.4, 5);

    // Replace with underlay B (900x675 pt -> 1200x900 world): disposes A, renders B
    editor.execute(
      createSetCanvasUnderlayCommand({
        src: "plan-b.pdf",
        page: 1,
        pageSize: { width: 900, height: 675 },
      }),
    );
    await sync();
    expect(disposed).toEqual(["plan-a.pdf"]);
    expect(imageNode.width()).toBe(1200);
    expect(contentGroup.opacity()).toBeCloseTo(1, 5);

    // Undo replace -> restores A with opacity 0.4, disposes B
    editor.undo();
    await sync();
    expect(disposed).toEqual(["plan-a.pdf", "plan-b.pdf"]);
    expect(imageNode.width()).toBe(960);
    expect(contentGroup.opacity()).toBeCloseTo(0.4, 5);

    // Redo replace -> restores B
    editor.redo();
    await sync();
    expect(imageNode.width()).toBe(1200);
    expect(contentGroup.opacity()).toBeCloseTo(1, 5);

    // Remove underlay -> hides underlay and disposes B
    editor.execute(createRemoveCanvasUnderlayCommand());
    await sync();
    expect(contentGroup.visible()).toBe(false);
    expect(imageNode.visible()).toBe(false);
    expect(disposed).toEqual(["plan-a.pdf", "plan-b.pdf", "plan-a.pdf", "plan-b.pdf"]);

    // Undo remove -> restores B
    editor.undo();
    await sync();
    expect(contentGroup.visible()).toBe(true);
    expect(imageNode.visible()).toBe(true);
    expect(imageNode.width()).toBe(1200);

    stage.destroy();
    expect(disposed).toEqual([
      "plan-a.pdf",
      "plan-b.pdf",
      "plan-a.pdf",
      "plan-b.pdf",
      "plan-b.pdf",
    ]);
  });

  it("behaves consistently across edit, preview, and display modes including dynamic mode switches", async () => {
    for (const mode of [EditorMode.EDIT, EditorMode.PREVIEW, EditorMode.DISPLAY]) {
      const openSpy = vi.fn(
        async (): Promise<UnderlayDocument> => ({
          pageCount: 1,
          getPageSize: async () => ({ width: 720, height: 540 }),
          renderPage: async () => undefined,
          dispose: vi.fn(),
        }),
      );
      const stage = createStage(createContainer(800, 600), {
        mode,
        underlayRenderer: { open: openSpy },
      });
      mockStageContentBounds(stage.stage.content, 800, 600);
      stage.setCanvasConfig(
        createCanvasConfig({ underlay: createUnderlay({ opacity: 0.7, visible: true }) }),
      );
      await flushMicrotasks();

      const gridChildren = stage.stage.getLayers()[0]?.getChildren() ?? [];
      const underlayWorld = gridChildren[1] as Konva.Group;
      const worldGroup = stage.stage.getLayers()[1]?.getChildren()[0] as Konva.Group;
      const contentGroup = stage.stage.findOne<Konva.Group>(".canvas-underlay")!;
      const imageNode = stage.stage.findOne<Konva.Image>(".canvas-underlay-image")!;

      expect(underlayWorld.name()).toBe("canvas-underlay-world");
      expect(underlayWorld.listening()).toBe(false);
      expect(contentGroup.visible()).toBe(true);
      expect(contentGroup.opacity()).toBeCloseTo(0.7, 5);
      expect(imageNode.visible()).toBe(true);
      expect(imageNode.width()).toBe(960);
      expect(imageNode.height()).toBe(720);

      // Pan & zoom work and keep underlay locked to world in all three modes
      stage.stage.content.dispatchEvent(
        new MouseEvent("mousedown", {
          bubbles: true,
          cancelable: true,
          button: 2,
          clientX: 400,
          clientY: 300,
        }),
      );
      stage.stage.content.dispatchEvent(
        new MouseEvent("mousemove", {
          bubbles: true,
          cancelable: true,
          button: 2,
          clientX: 350,
          clientY: 270,
        }),
      );
      stage.stage.content.dispatchEvent(
        new MouseEvent("mouseup", {
          bubbles: true,
          cancelable: true,
          button: 2,
          clientX: 350,
          clientY: 270,
        }),
      );
      expect(underlayWorld.position()).toEqual(worldGroup.position());
      stage.zoomBy(1.25);
      expect(underlayWorld.scale()).toEqual(worldGroup.scale());
      expect(underlayWorld.position()).toEqual(worldGroup.position());

      // Dynamic mode transitions must not reload or hide the underlay
      stage.setMode(EditorMode.PREVIEW);
      stage.setMode(EditorMode.DISPLAY);
      stage.setMode(EditorMode.EDIT);
      await flushMicrotasks();
      expect(openSpy).toHaveBeenCalledTimes(1);
      expect(imageNode.visible()).toBe(true);
      expect(contentGroup.opacity()).toBeCloseTo(0.7, 5);

      stage.destroy();
    }

    // Missing renderer placeholder is also consistent across all three modes
    for (const mode of [EditorMode.EDIT, EditorMode.PREVIEW, EditorMode.DISPLAY]) {
      const stage = createStage(createContainer(), { mode });
      stage.setCanvasConfig(createCanvasConfig({ underlay: createUnderlay() }));
      const placeholder = stage.stage.findOne<Konva.Rect>(".canvas-underlay-placeholder")!;
      const text = stage.stage.findOne<Konva.Text>(".canvas-underlay-status-text")!;
      expect(placeholder.visible()).toBe(true);
      expect(text.text()).toBe(DEFAULT_STAGE_UI_MESSAGES.underlay?.rendererUnavailable);
      stage.destroy();
    }
  });
});
