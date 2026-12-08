import type Konva from "konva";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createStage } from "../createStage";
import { DEFAULT_STAGE_UI_MESSAGES } from "../stage/createStage/constants";
import type { StageUiMessages } from "../stage/types";
import { EditorMode, EditorTool } from "../types/interaction";
import type { NodeInstance } from "../types/schema";
import {
  UnderlayRendererError,
  UnderlayRendererErrorCode,
  type UnderlayDocument,
  type UnderlayRenderer,
  type UnderlayRenderPageOptions,
} from "../underlay/rendererPort";
import {
  createRecordingUnderlayRenderer,
  createStageContainer,
  createTestCanvasConfig,
  createTestUnderlay,
  flushMicrotasks,
  mockStageContentBounds,
  panStage,
} from "./helpers/underlayStageTestHelpers";

interface RecordedCanvasOp {
  readonly kind: "fill" | "fillRect" | "drawImage" | "stroke";
  readonly targetCanvas: HTMLCanvasElement;
  readonly fillStyle?: string | CanvasGradient | CanvasPattern;
  readonly strokeStyle?: string | CanvasGradient | CanvasPattern;
  readonly globalAlpha: number;
  readonly image?: CanvasImageSource;
  readonly imageWidth?: number;
  readonly imageHeight?: number;
}

interface ExportCanvasSpyState {
  readonly ops: RecordedCanvasOp[];
  readonly exportedCanvases: Array<{ canvas: HTMLCanvasElement; width: number; height: number }>;
  setLimits: (limits: { maxDimension?: number; maxArea?: number }) => void;
}

function installExportCanvasSpy(): ExportCanvasSpyState {
  const ops: RecordedCanvasOp[] = [];
  const exportedCanvases: Array<{ canvas: HTMLCanvasElement; width: number; height: number }> = [];
  let limits: { maxDimension?: number; maxArea?: number } = {};
  const paintedCanvases = new WeakSet<HTMLCanvasElement>();
  const emptyPixels = new Uint8ClampedArray(4);
  const paintedPixels = new Uint8ClampedArray([255, 255, 255, 255]);

  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    if (
      limits.maxDimension !== undefined &&
      (this.width > limits.maxDimension || this.height > limits.maxDimension)
    ) {
      return null;
    }
    if (limits.maxArea !== undefined && this.width * this.height > limits.maxArea) {
      return null;
    }

    const state = {
      fillStyle: "#000000" as string | CanvasGradient | CanvasPattern,
      strokeStyle: "#000000" as string | CanvasGradient | CanvasPattern,
      globalAlpha: 1,
    };
    const stack: Array<typeof state> = [];

    return new Proxy(
      {
        canvas: this,
        save: vi.fn(() => {
          stack.push({ ...state });
        }),
        restore: vi.fn(() => {
          const prev = stack.pop();
          if (prev) {
            state.fillStyle = prev.fillStyle;
            state.strokeStyle = prev.strokeStyle;
            state.globalAlpha = prev.globalAlpha;
          }
        }),
        getImageData: vi.fn(() => ({
          data: paintedCanvases.has(this) ? paintedPixels : emptyPixels,
        })),
        measureText: vi.fn(() => ({ width: 40 })),
        fill: vi.fn(() => {
          paintedCanvases.add(this);
          ops.push({
            kind: "fill",
            targetCanvas: this,
            fillStyle: state.fillStyle,
            globalAlpha: state.globalAlpha,
          });
        }),
        fillRect: vi.fn(() => {
          paintedCanvases.add(this);
          ops.push({
            kind: "fillRect",
            targetCanvas: this,
            fillStyle: state.fillStyle,
            globalAlpha: state.globalAlpha,
          });
        }),
        drawImage: vi.fn((image: CanvasImageSource) => {
          paintedCanvases.add(this);
          const dims =
            image instanceof HTMLCanvasElement
              ? { imageWidth: image.width, imageHeight: image.height }
              : {};
          ops.push({
            kind: "drawImage",
            targetCanvas: this,
            globalAlpha: state.globalAlpha,
            image,
            ...dims,
          });
        }),
        stroke: vi.fn(() => {
          paintedCanvases.add(this);
          ops.push({
            kind: "stroke",
            targetCanvas: this,
            strokeStyle: state.strokeStyle,
            globalAlpha: state.globalAlpha,
          });
        }),
      },
      {
        get: (target, property) => {
          if (property === "fillStyle") return state.fillStyle;
          if (property === "strokeStyle") return state.strokeStyle;
          if (property === "globalAlpha") return state.globalAlpha;
          return Reflect.get(target, property) ?? vi.fn();
        },
        set: (target, property, value: unknown) => {
          if (property === "fillStyle") {
            state.fillStyle = value as string | CanvasGradient | CanvasPattern;
            return true;
          }
          if (property === "strokeStyle") {
            state.strokeStyle = value as string | CanvasGradient | CanvasPattern;
            return true;
          }
          if (property === "globalAlpha") {
            state.globalAlpha = Number(value);
            return true;
          }
          return Reflect.set(target, property, value);
        },
      },
    ) as unknown as CanvasRenderingContext2D;
  });

  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (
    this: HTMLCanvasElement,
    callback: BlobCallback,
    type?: string,
  ) {
    exportedCanvases.push({ canvas: this, width: this.width, height: this.height });
    callback(new Blob(["png"], { type: type ?? "image/png" }));
  });

  return {
    ops,
    exportedCanvases,
    setLimits(nextLimits) {
      limits = nextLimits;
    },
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

function createPipeNode(id: string): NodeInstance {
  return {
    id,
    type: "pipe_path",
    name: id,
    visual: {
      x: 100,
      y: 100,
      width: 160,
      height: 80,
      rotation: 0,
      zIndex: 1,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      visible: true,
      fill: "transparent",
      stroke: "#0ea5e9",
      strokeWidth: 4,
    },
    geometryData: {
      kind: "pipe_path",
      points: [
        { x: 0, y: 0 },
        { x: 160, y: 0 },
        { x: 160, y: 80 },
      ],
      cornerRadius: 0,
      dashed: false,
      arrowStart: false,
      arrowEnd: false,
    },
    businessData: {
      deviceInfo: { isBound: false },
      dataBindings: [],
    },
  };
}

function createLocalizedEnglishMessages(): StageUiMessages {
  return {
    ...DEFAULT_STAGE_UI_MESSAGES,
    exportPng: {
      blobFailed: "Blob failed",
      invalidCanvasSize: "Invalid canvas size",
      canvasTooLarge: "Canvas too large for export",
      corsRequired: "CORS required",
      unknownDetail: "Unknown export error",
      underlayRenderFailed: "Failed to render underlay for PNG export",
    },
    underlay: {
      loading: "Loading underlay...",
      rendererUnavailable: "PDF underlay renderer is not configured",
      passwordRequired: "Underlay is password-protected",
      corrupted: "Underlay file is corrupted",
      notPdf: "Underlay file is not a valid PDF",
      loadFailed: "Failed to load underlay",
    },
  };
}

function createDeferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function findUnderlayNodes(stage: Konva.Stage): {
  underlayWorldGroup: Konva.Group;
  contentGroup: Konva.Group;
  baseImage: Konva.Image;
  highResImage: Konva.Image;
  exportImage: Konva.Image;
} {
  const underlayWorldGroup = stage.findOne(".canvas-underlay-world") as Konva.Group;
  const contentGroup = stage.findOne(".canvas-underlay") as Konva.Group;
  const baseImage = stage.findOne(".canvas-underlay-image") as Konva.Image;
  const highResImage = stage.findOne(".canvas-underlay-hires-image") as Konva.Image;
  const exportImage = stage.findOne(".canvas-underlay-export-image") as Konva.Image;
  return { underlayWorldGroup, contentGroup, baseImage, highResImage, exportImage };
}

let canvasSpy!: ExportCanvasSpyState;

beforeEach(() => {
  canvasSpy = installExportCanvasSpy();
});

describe("createStage exportPng with underlay", () => {
  it("rerenders the full underlay page at export resolution with opacity, layered above background and below grid and nodes", async () => {
    const { renderer, renderCalls } = createRecordingUnderlayRenderer({
      pageSize: { width: 720, height: 540 },
    });
    const container = createStageContainer(800, 600);
    const stage = createStage(container, { underlayRenderer: renderer });
    mockStageContentBounds(stage.stage.getContent(), 800, 600);

    const underlay = createTestUnderlay({
      page: 1,
      pageSize: { width: 720, height: 540 },
      width: 960,
      height: 720,
      opacity: 0.45,
      visible: true,
    });
    stage.setCanvasConfig(
      createTestCanvasConfig({
        fixedSize: { width: 960, height: 720 },
        backgroundColor: "#1e293b",
        grid: { enabled: true, size: 24, color: "#cbd5e1", opacity: 1, strokeWidth: 1 },
        underlay,
      }),
    );
    stage.setNodes([createRectNode("node-1", 100, 120)]);
    await flushMicrotasks();

    expect(renderCalls).toHaveLength(1);
    const baseCanvas = renderCalls[0]!.canvas;
    canvasSpy.ops.length = 0;

    const blob = await stage.exportPng({ pixelRatio: 2 });

    expect(blob.type).toBe("image/png");
    expect(canvasSpy.exportedCanvases).toHaveLength(1);
    expect(canvasSpy.exportedCanvases[0]).toMatchObject({ width: 1920, height: 1440 });

    expect(renderCalls).toHaveLength(2);
    const exportRender = renderCalls[1]!;
    expect(exportRender.page).toBe(1);
    expect(exportRender.region).toBeUndefined();
    expect(exportRender.scale).toBeCloseTo(1920 / 720, 6);
    expect(exportRender.canvas).not.toBe(baseCanvas);

    const exportBackingFill = canvasSpy.ops.find(
      (op) => op.kind === "fillRect" && op.targetCanvas === exportRender.canvas,
    );
    expect(exportBackingFill?.fillStyle).toBe("#ffffff");

    const underlayDrawIndex = canvasSpy.ops.findIndex(
      (op) => op.kind === "drawImage" && op.image === exportRender.canvas,
    );
    expect(underlayDrawIndex).toBeGreaterThan(-1);
    const underlayDraw = canvasSpy.ops[underlayDrawIndex]!;
    expect(underlayDraw.imageWidth).toBe(1920);
    expect(underlayDraw.imageHeight).toBe(1440);
    expect(underlayDraw.globalAlpha).toBeCloseTo(0.45, 6);

    const gridLayerExportCanvas = underlayDraw.targetCanvas;
    const gridLayerOps = canvasSpy.ops.filter((op) => op.targetCanvas === gridLayerExportCanvas);
    const bgIndex = gridLayerOps.findIndex(
      (op) => op.kind === "fill" && op.fillStyle === "#1e293b",
    );
    const exportUnderlayIndex = gridLayerOps.findIndex(
      (op) => op.kind === "drawImage" && op.image === exportRender.canvas,
    );
    const gridStrokeIndex = gridLayerOps.findIndex(
      (op) => op.kind === "stroke" && op.strokeStyle === "#cbd5e1",
    );
    expect(bgIndex).toBeGreaterThanOrEqual(0);
    expect(exportUnderlayIndex).toBeGreaterThan(bgIndex);
    expect(gridStrokeIndex).toBeGreaterThan(exportUnderlayIndex);

    expect(gridLayerOps.some((op) => op.kind === "drawImage" && op.image === baseCanvas)).toBe(
      false,
    );

    const outputCanvas = canvasSpy.exportedCanvases[0]!.canvas;
    const nodeFill = canvasSpy.ops.find((op) => op.kind === "fill" && op.fillStyle === "#3b82f6");
    expect(nodeFill).toBeDefined();
    const worldLayerExportCanvas = nodeFill!.targetCanvas;
    const outputDraws = canvasSpy.ops.filter(
      (op) => op.kind === "drawImage" && op.targetCanvas === outputCanvas,
    );
    const gridCompositeIdx = outputDraws.findIndex((op) => op.image === gridLayerExportCanvas);
    const worldCompositeIdx = outputDraws.findIndex((op) => op.image === worldLayerExportCanvas);
    expect(gridCompositeIdx).toBeGreaterThanOrEqual(0);
    expect(worldCompositeIdx).toBeGreaterThan(gridCompositeIdx);

    expect(exportRender.canvas.width).toBe(0);
    expect(exportRender.canvas.height).toBe(0);

    stage.destroy();
  });

  it("renders full export resolution beyond the 4096 screen base bitmap cap up to 16384", async () => {
    const { renderer, renderCalls } = createRecordingUnderlayRenderer({
      pageSize: { width: 6144, height: 3072 },
    });
    const container = createStageContainer(800, 600);
    const stage = createStage(container, { underlayRenderer: renderer });

    stage.setCanvasConfig(
      createTestCanvasConfig({
        fixedSize: { width: 8192, height: 4096 },
        underlay: createTestUnderlay({
          pageSize: { width: 6144, height: 3072 },
          width: 8192,
          height: 4096,
          opacity: 1,
          visible: true,
        }),
      }),
    );
    await flushMicrotasks();

    // Base bitmap on screen is capped at 4096x2048
    expect(renderCalls).toHaveLength(1);
    expect(renderCalls[0]!.canvas.width).toBe(4096);
    expect(renderCalls[0]!.canvas.height).toBe(2048);

    canvasSpy.ops.length = 0;
    const blob = await stage.exportPng({ pixelRatio: 2 });

    expect(blob.type).toBe("image/png");
    expect(renderCalls).toHaveLength(2);
    const exportRender = renderCalls[1]!;
    expect(exportRender.region).toBeUndefined();
    expect(exportRender.scale).toBeCloseTo(16384 / 6144, 6);

    const drawOp = canvasSpy.ops.find(
      (op) => op.kind === "drawImage" && op.image === exportRender.canvas,
    );
    expect(drawOp?.imageWidth).toBe(16384);
    expect(drawOp?.imageHeight).toBe(8192);
    expect(canvasSpy.exportedCanvases[0]).toMatchObject({ width: 16384, height: 8192 });

    stage.destroy();
  });

  it("keeps underlay unstretched at its own world size × pixelRatio when fixedSize is later changed", async () => {
    const { renderer, renderCalls } = createRecordingUnderlayRenderer({
      pageSize: { width: 720, height: 540 },
    });
    const container = createStageContainer(800, 600);
    const stage = createStage(container, { underlayRenderer: renderer });

    stage.setCanvasConfig(
      createTestCanvasConfig({
        fixedSize: { width: 1200, height: 900 },
        underlay: createTestUnderlay({
          pageSize: { width: 720, height: 540 },
          width: 960,
          height: 720,
          opacity: 1,
          visible: true,
        }),
      }),
    );
    await flushMicrotasks();
    canvasSpy.ops.length = 0;

    await stage.exportPng({ pixelRatio: 2 });

    expect(canvasSpy.exportedCanvases[0]).toMatchObject({ width: 2400, height: 1800 });
    expect(renderCalls).toHaveLength(2);
    const exportRender = renderCalls[1]!;
    expect(exportRender.scale).toBeCloseTo(1920 / 720, 6);
    const drawOp = canvasSpy.ops.find(
      (op) => op.kind === "drawImage" && op.image === exportRender.canvas,
    );
    expect(drawOp?.imageWidth).toBe(1920);
    expect(drawOp?.imageHeight).toBe(1440);

    stage.destroy();
  });

  it("reports canvasTooLarge when export world size × pixelRatio exceeds 16384 without calling renderPage", async () => {
    const { renderer, renderCalls } = createRecordingUnderlayRenderer({
      pageSize: { width: 7200, height: 5400 },
    });
    const container = createStageContainer(800, 600);
    const messages = createLocalizedEnglishMessages();
    const stage = createStage(container, {
      underlayRenderer: renderer,
      uiMessages: messages,
    });

    stage.setCanvasConfig(
      createTestCanvasConfig({
        fixedSize: { width: 9600, height: 7200 },
        underlay: createTestUnderlay({
          pageSize: { width: 7200, height: 5400 },
          width: 9600,
          height: 7200,
          visible: true,
        }),
      }),
    );
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(1);

    await expect(stage.exportPng({ pixelRatio: 2 })).rejects.toThrow(
      messages.exportPng.canvasTooLarge,
    );
    expect(renderCalls).toHaveLength(1);
    expect(canvasSpy.exportedCanvases).toHaveLength(0);

    stage.destroy();
  });

  it("reports canvasTooLarge when visible underlay × pixelRatio exceeds 16384 even on a smaller fixedSize", async () => {
    const { renderer, renderCalls } = createRecordingUnderlayRenderer({
      pageSize: { width: 7200, height: 5400 },
    });
    const container = createStageContainer(800, 600);
    const stage = createStage(container, { underlayRenderer: renderer });

    stage.setCanvasConfig(
      createTestCanvasConfig({
        fixedSize: { width: 2000, height: 1500 },
        underlay: createTestUnderlay({
          pageSize: { width: 7200, height: 5400 },
          width: 9600,
          height: 7200,
          visible: true,
        }),
      }),
    );
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(1);

    await expect(stage.exportPng({ pixelRatio: 2 })).rejects.toThrow(
      DEFAULT_STAGE_UI_MESSAGES.exportPng.canvasTooLarge,
    );
    expect(renderCalls).toHaveLength(1);
    expect(canvasSpy.exportedCanvases).toHaveLength(0);

    stage.destroy();
  });

  it("reports canvasTooLarge when offscreen export canvas allocation is rejected by device limits", async () => {
    const { renderer, renderCalls } = createRecordingUnderlayRenderer({
      pageSize: { width: 3000, height: 2250 },
    });
    const container = createStageContainer(800, 600);
    const stage = createStage(container, { underlayRenderer: renderer });

    stage.setCanvasConfig(
      createTestCanvasConfig({
        fixedSize: { width: 4000, height: 3000 },
        underlay: createTestUnderlay({
          pageSize: { width: 3000, height: 2250 },
          width: 4000,
          height: 3000,
          visible: true,
        }),
      }),
    );
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(1);

    canvasSpy.setLimits({ maxDimension: 4096 });
    await expect(stage.exportPng({ pixelRatio: 2 })).rejects.toThrow(
      DEFAULT_STAGE_UI_MESSAGES.exportPng.canvasTooLarge,
    );
    expect(renderCalls).toHaveLength(1);
    expect(canvasSpy.exportedCanvases).toHaveLength(0);

    stage.destroy();
  });

  it("omits underlay from exported PNG and skips renderPage when underlay is hidden", async () => {
    const { renderer, renderCalls } = createRecordingUnderlayRenderer({
      pageSize: { width: 720, height: 540 },
    });
    const container = createStageContainer(800, 600);
    const stage = createStage(container, { underlayRenderer: renderer });

    const underlay = createTestUnderlay({ visible: true });
    stage.setCanvasConfig(createTestCanvasConfig({ underlay }));
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(1);
    const baseCanvas = renderCalls[0]!.canvas;

    stage.setCanvasConfig(
      createTestCanvasConfig({
        underlay: { ...underlay, visible: false },
      }),
    );
    canvasSpy.ops.length = 0;

    const blob = await stage.exportPng({ pixelRatio: 2 });

    expect(blob.type).toBe("image/png");
    expect(renderCalls).toHaveLength(1);
    expect(canvasSpy.exportedCanvases).toHaveLength(1);
    expect(canvasSpy.exportedCanvases[0]).toMatchObject({ width: 1920, height: 1440 });
    expect(canvasSpy.ops.some((op) => op.kind === "drawImage" && op.image === baseCanvas)).toBe(
      false,
    );
    expect(findUnderlayNodes(stage.stage).contentGroup.visible()).toBe(false);

    stage.destroy();
  });

  it("exports without underlay when underlay is hidden even without a renderer or after load failure", async () => {
    const containerNoRenderer = createStageContainer(800, 600);
    const stageNoRenderer = createStage(containerNoRenderer);
    stageNoRenderer.setCanvasConfig(
      createTestCanvasConfig({ underlay: createTestUnderlay({ visible: false }) }),
    );
    await expect(stageNoRenderer.exportPng({ pixelRatio: 1 })).resolves.toMatchObject({
      type: "image/png",
    });
    stageNoRenderer.destroy();

    const failingRenderer: UnderlayRenderer = {
      open: vi.fn(async () => {
        throw new UnderlayRendererError(UnderlayRendererErrorCode.CORRUPTED, "broken");
      }),
    };
    const containerFailed = createStageContainer(800, 600);
    const stageFailed = createStage(containerFailed, { underlayRenderer: failingRenderer });
    stageFailed.setCanvasConfig(
      createTestCanvasConfig({ underlay: createTestUnderlay({ visible: false }) }),
    );
    await flushMicrotasks();
    await expect(stageFailed.exportPng({ pixelRatio: 1 })).resolves.toMatchObject({
      type: "image/png",
    });
    stageFailed.destroy();
  });

  it("reports a localized error when a visible underlay has no renderer configured", async () => {
    const container = createStageContainer(800, 600);
    const messages = createLocalizedEnglishMessages();
    const stage = createStage(container, { uiMessages: messages });
    stage.setCanvasConfig(
      createTestCanvasConfig({ underlay: createTestUnderlay({ visible: true }) }),
    );

    await expect(stage.exportPng({ pixelRatio: 2 })).rejects.toThrow(
      messages.underlay!.rendererUnavailable,
    );
    expect(canvasSpy.exportedCanvases).toHaveLength(0);

    stage.destroy();
  });

  it.each([
    { code: UnderlayRendererErrorCode.PASSWORD_REQUIRED, key: "passwordRequired" as const },
    { code: UnderlayRendererErrorCode.CORRUPTED, key: "corrupted" as const },
    { code: UnderlayRendererErrorCode.NOT_PDF, key: "notPdf" as const },
    { code: UnderlayRendererErrorCode.LOAD_FAILED, key: "loadFailed" as const },
  ])("reports localized $key error when visible underlay failed to load", async ({ code, key }) => {
    const failingRenderer: UnderlayRenderer = {
      open: vi.fn(async () => {
        throw new UnderlayRendererError(code, "open failed");
      }),
    };
    const messages = createLocalizedEnglishMessages();
    const container = createStageContainer(800, 600);
    const stage = createStage(container, {
      underlayRenderer: failingRenderer,
      uiMessages: messages,
    });

    stage.setCanvasConfig(
      createTestCanvasConfig({ underlay: createTestUnderlay({ visible: true }) }),
    );
    await flushMicrotasks();

    await expect(stage.exportPng({ pixelRatio: 1 })).rejects.toThrow(messages.underlay![key]);
    expect(canvasSpy.exportedCanvases).toHaveLength(0);

    stage.destroy();
  });

  it("reports a localized error when export-time renderPage fails and keeps screen underlay intact", async () => {
    let callCount = 0;
    const { renderer, renderCalls } = createRecordingUnderlayRenderer({
      pageSize: { width: 720, height: 540 },
      onRenderPage: async () => {
        callCount += 1;
        if (callCount === 2) {
          throw new Error("internal pdf render crash");
        }
      },
    });
    const messages = createLocalizedEnglishMessages();
    const container = createStageContainer(800, 600);
    const stage = createStage(container, {
      underlayRenderer: renderer,
      uiMessages: messages,
    });

    stage.setCanvasConfig(
      createTestCanvasConfig({ underlay: createTestUnderlay({ visible: true, opacity: 0.7 }) }),
    );
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(1);
    const baseCanvas = renderCalls[0]!.canvas;

    await expect(stage.exportPng({ pixelRatio: 2 })).rejects.toThrow(
      messages.exportPng.underlayRenderFailed,
    );
    expect(canvasSpy.exportedCanvases).toHaveLength(0);
    expect(renderCalls).toHaveLength(2);
    // Failed export canvas was released
    expect(renderCalls[1]!.canvas.width).toBe(0);
    expect(renderCalls[1]!.canvas.height).toBe(0);

    // Live screen underlay remains ready with original base bitmap
    const nodes = findUnderlayNodes(stage.stage);
    expect(nodes.contentGroup.visible()).toBe(true);
    expect(nodes.contentGroup.opacity()).toBeCloseTo(0.7, 6);
    expect(nodes.baseImage.visible()).toBe(true);
    expect(nodes.baseImage.image()).toBe(baseCanvas);
    expect(nodes.exportImage.visible()).toBe(false);

    stage.destroy();
  });

  it("waits for an in-flight underlay load before exporting and propagates load success or failure", async () => {
    const openDeferred = createDeferred<UnderlayDocument>();
    const renderCalls: UnderlayRenderPageOptions[] = [];
    const renderer: UnderlayRenderer = {
      open: vi.fn(() => openDeferred.promise),
    };
    const container = createStageContainer(800, 600);
    const stage = createStage(container, { underlayRenderer: renderer });

    stage.setCanvasConfig(
      createTestCanvasConfig({ underlay: createTestUnderlay({ visible: true }) }),
    );
    const exportPromise = stage.exportPng({ pixelRatio: 2 });

    openDeferred.resolve({
      pageCount: 1,
      getPageSize: async () => ({ width: 720, height: 540 }),
      renderPage: async (opts) => {
        renderCalls.push(opts);
      },
      dispose: vi.fn(),
    });

    const blob = await exportPromise;
    expect(blob.type).toBe("image/png");
    expect(renderCalls).toHaveLength(2);
    expect(renderCalls[1]!.scale).toBeCloseTo(1920 / 720, 6);
    stage.destroy();

    // Load failure while export is waiting
    const failingDeferred = createDeferred<UnderlayDocument>();
    const messages = createLocalizedEnglishMessages();
    const container2 = createStageContainer(800, 600);
    const stage2 = createStage(container2, {
      underlayRenderer: { open: vi.fn(() => failingDeferred.promise) },
      uiMessages: messages,
    });
    stage2.setCanvasConfig(
      createTestCanvasConfig({ underlay: createTestUnderlay({ visible: true }) }),
    );
    const failingExport = stage2.exportPng({ pixelRatio: 1 });
    failingDeferred.reject(
      new UnderlayRendererError(UnderlayRendererErrorCode.LOAD_FAILED, "network timeout"),
    );

    await expect(failingExport).rejects.toThrow(messages.underlay!.loadFailed);
    stage2.destroy();
  });

  it("aborts in-flight export render and releases temporary canvas if stage is destroyed mid-export", async () => {
    const exportDeferred = createDeferred<void>();
    let callCount = 0;
    const { renderer, renderCalls } = createRecordingUnderlayRenderer({
      pageSize: { width: 720, height: 540 },
      onRenderPage: async () => {
        callCount += 1;
        if (callCount === 2) {
          await exportDeferred.promise;
        }
      },
    });
    const container = createStageContainer(800, 600);
    const stage = createStage(container, { underlayRenderer: renderer });

    stage.setCanvasConfig(
      createTestCanvasConfig({ underlay: createTestUnderlay({ visible: true }) }),
    );
    await flushMicrotasks();

    const pendingExport = stage.exportPng({ pixelRatio: 2 });
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(2);
    const exportRender = renderCalls[1]!;
    expect(exportRender.signal?.aborted).toBe(false);

    stage.destroy();
    expect(exportRender.signal?.aborted).toBe(true);

    exportDeferred.resolve();
    await expect(pendingExport).rejects.toThrow(DEFAULT_STAGE_UI_MESSAGES.exportPng.unknownDetail);
    expect(exportRender.canvas.width).toBe(0);
    expect(exportRender.canvas.height).toBe(0);
    expect(canvasSpy.exportedCanvases).toHaveLength(0);
  });

  it("restores zoomed screen underlay (base + high-res tile), view, selection, and interactive overlays after both successful and failed exports", async () => {
    vi.useFakeTimers();
    let failExportRender = false;
    let callCount = 0;
    const { renderer, renderCalls } = createRecordingUnderlayRenderer({
      pageSize: { width: 720, height: 540 },
      onRenderPage: async () => {
        callCount += 1;
        if (failExportRender && callCount >= 3) {
          throw new Error("export render error");
        }
      },
    });

    const container = createStageContainer(800, 600);
    const stage = createStage(container, {
      mode: EditorMode.EDIT,
      underlayRenderer: renderer,
    });
    const content = stage.stage.getContent();
    mockStageContentBounds(content, 800, 600);

    const rectNode = createRectNode("rect-1", 120, 140);
    const pipeNode = createPipeNode("pipe-1");
    stage.setCanvasConfig(
      createTestCanvasConfig({
        fixedSize: { width: 960, height: 720 },
        underlay: createTestUnderlay({
          pageSize: { width: 720, height: 540 },
          width: 960,
          height: 720,
          opacity: 0.5,
          visible: true,
        }),
      }),
    );
    stage.setNodes([rectNode, pipeNode]);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(1);
    const baseCanvas = renderCalls[0]!.canvas;

    // Zoom and pan to trigger a screen high-res tile
    stage.zoomBy(4);
    panStage(content, { x: 400, y: 300 }, { x: 260, y: 190 });
    await vi.advanceTimersByTimeAsync(160);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(2);
    const highResCanvas = renderCalls[1]!.canvas;

    // Activate selection, transformer, agent highlights, and connection port overlays
    stage.setSelection(["rect-1"]);
    stage.setAgentHighlights([{ targetId: "rect-1", label: "1" }]);
    stage.setConnectionPortContext({ targets: [{ nodeId: "rect-1" }] });

    const layers = stage.stage.getLayers();
    const worldLayer = layers[1]!;
    const uiLayer = layers[2]!;
    const worldGroup = worldLayer.getChildren()[0] as Konva.Group;
    const worldBoundsRect = worldGroup.getChildren()[0] as Konva.Rect;
    const connectionPortOverlaysGroup = worldGroup.getChildren()[3] as Konva.Group;
    const agentHighlightsGroup = worldGroup.getChildren()[4] as Konva.Group;
    const transformer = uiLayer.findOne("Transformer") as Konva.Transformer;
    const underlayNodes = findUnderlayNodes(stage.stage);

    const beforeView = {
      worldPos: { ...worldGroup.position() },
      worldScale: { x: worldGroup.scaleX(), y: worldGroup.scaleY() },
      underlayPos: { ...underlayNodes.underlayWorldGroup.position() },
      underlayScale: {
        x: underlayNodes.underlayWorldGroup.scaleX(),
        y: underlayNodes.underlayWorldGroup.scaleY(),
      },
      highResPos: {
        x: underlayNodes.highResImage.x(),
        y: underlayNodes.highResImage.y(),
        width: underlayNodes.highResImage.width(),
        height: underlayNodes.highResImage.height(),
      },
    };

    expect(beforeView.worldScale.x).toBeGreaterThan(1);
    expect(underlayNodes.highResImage.visible()).toBe(true);
    expect(underlayNodes.highResImage.image()).toBe(highResCanvas);
    expect(underlayNodes.baseImage.opacity()).toBe(0);
    expect(worldBoundsRect.visible()).toBe(true);
    expect(transformer.visible()).toBe(true);
    expect(transformer.nodes()).toHaveLength(1);
    expect(agentHighlightsGroup.visible()).toBe(true);
    expect(connectionPortOverlaysGroup.visible()).toBe(true);

    // Observe mid-capture state during stage.toCanvas
    let capturedDuringToCanvas: {
      worldScale: number;
      underlayScale: number;
      worldPos: { x: number; y: number };
      underlayPos: { x: number; y: number };
      worldBoundsVisible: boolean;
      transformerVisible: boolean;
      agentHighlightsVisible: boolean;
      connectionPortsVisible: boolean;
      baseVisible: boolean;
      highResVisible: boolean;
      exportVisible: boolean;
    } | null = null;
    const originalToCanvas = stage.stage.toCanvas.bind(stage.stage);
    const toCanvasSpy = vi.spyOn(stage.stage, "toCanvas").mockImplementation((config) => {
      capturedDuringToCanvas = {
        worldScale: worldGroup.scaleX(),
        underlayScale: underlayNodes.underlayWorldGroup.scaleX(),
        worldPos: { ...worldGroup.position() },
        underlayPos: { ...underlayNodes.underlayWorldGroup.position() },
        worldBoundsVisible: worldBoundsRect.visible(),
        transformerVisible: transformer.visible(),
        agentHighlightsVisible: agentHighlightsGroup.visible(),
        connectionPortsVisible: connectionPortOverlaysGroup.visible(),
        baseVisible: underlayNodes.baseImage.visible(),
        highResVisible: underlayNodes.highResImage.visible(),
        exportVisible: underlayNodes.exportImage.visible(),
      };
      return originalToCanvas(config);
    });

    const assertScreenRestored = (): void => {
      expect(worldGroup.position()).toEqual(beforeView.worldPos);
      expect(worldGroup.scaleX()).toBe(beforeView.worldScale.x);
      expect(worldGroup.scaleY()).toBe(beforeView.worldScale.y);
      expect(underlayNodes.underlayWorldGroup.position()).toEqual(beforeView.underlayPos);
      expect(underlayNodes.underlayWorldGroup.scaleX()).toBe(beforeView.underlayScale.x);
      expect(underlayNodes.underlayWorldGroup.scaleY()).toBe(beforeView.underlayScale.y);

      expect(underlayNodes.contentGroup.visible()).toBe(true);
      expect(underlayNodes.contentGroup.opacity()).toBeCloseTo(0.5, 6);
      expect(underlayNodes.baseImage.visible()).toBe(true);
      expect(underlayNodes.baseImage.image()).toBe(baseCanvas);
      expect(underlayNodes.baseImage.opacity()).toBe(0);
      expect(underlayNodes.highResImage.visible()).toBe(true);
      expect(underlayNodes.highResImage.image()).toBe(highResCanvas);
      expect(underlayNodes.highResImage.x()).toBe(beforeView.highResPos.x);
      expect(underlayNodes.highResImage.y()).toBe(beforeView.highResPos.y);
      expect(underlayNodes.highResImage.width()).toBe(beforeView.highResPos.width);
      expect(underlayNodes.highResImage.height()).toBe(beforeView.highResPos.height);
      expect(underlayNodes.exportImage.visible()).toBe(false);
      expect(underlayNodes.exportImage.image()).toBeUndefined();

      expect(worldBoundsRect.visible()).toBe(true);
      expect(transformer.visible()).toBe(true);
      expect(transformer.nodes()).toHaveLength(1);
      expect(agentHighlightsGroup.visible()).toBe(true);
      expect(connectionPortOverlaysGroup.visible()).toBe(true);
    };

    // 1. Successful export
    const renderCountBeforeSuccessExport = renderCalls.length;
    const okBlob = await stage.exportPng({ pixelRatio: 2 });
    expect(okBlob.type).toBe("image/png");
    expect(renderCalls).toHaveLength(renderCountBeforeSuccessExport + 1);
    expect(capturedDuringToCanvas).toEqual({
      worldScale: 1,
      underlayScale: 1,
      worldPos: { x: 0, y: 0 },
      underlayPos: { x: 0, y: 0 },
      worldBoundsVisible: false,
      transformerVisible: false,
      agentHighlightsVisible: false,
      connectionPortsVisible: false,
      baseVisible: false,
      highResVisible: false,
      exportVisible: true,
    });
    assertScreenRestored();

    // Restoring the zoomed view does not schedule a spurious high-res rerender
    await vi.advanceTimersByTimeAsync(200);
    await flushMicrotasks();
    expect(renderCalls).toHaveLength(renderCountBeforeSuccessExport + 1);

    // 2. Failed export during stage.toCanvas (after mount)
    toCanvasSpy.mockImplementationOnce(() => {
      throw new DOMException("Canvas tainted", "SecurityError");
    });
    await expect(stage.exportPng({ pixelRatio: 2 })).rejects.toThrow(
      DEFAULT_STAGE_UI_MESSAGES.exportPng.corsRequired,
    );
    assertScreenRestored();

    // 3. Failed export during underlay renderPage
    failExportRender = true;
    await expect(stage.exportPng({ pixelRatio: 2 })).rejects.toThrow(
      DEFAULT_STAGE_UI_MESSAGES.exportPng.underlayRenderFailed,
    );
    assertScreenRestored();

    // 4. Pipe edit handles are also hidden during capture and restored afterward
    failExportRender = false;
    stage.setTool(EditorTool.EDIT_PIPE);
    stage.setSelection(["pipe-1"]);
    const pipeHandles = worldGroup.find("Circle") as Konva.Circle[];
    expect(pipeHandles.length).toBeGreaterThan(0);
    expect(pipeHandles.every((handle) => handle.visible())).toBe(true);

    let handlesVisibleDuringCapture: boolean[] = [];
    toCanvasSpy.mockImplementationOnce((config) => {
      handlesVisibleDuringCapture = pipeHandles.map((handle) => handle.visible());
      return originalToCanvas(config);
    });
    await stage.exportPng({ pixelRatio: 1 });
    expect(handlesVisibleDuringCapture.every((v) => v === false)).toBe(true);
    expect(pipeHandles.every((handle) => handle.visible())).toBe(true);

    stage.destroy();
  });

  it("aborts an in-flight export render if the underlay is replaced mid-export and leaves the replacement intact", async () => {
    const exportDeferred = createDeferred<void>();
    let docIndex = 0;
    const renderCalls: UnderlayRenderPageOptions[] = [];
    const renderer: UnderlayRenderer = {
      open: vi.fn(async (): Promise<UnderlayDocument> => {
        const currentDoc = ++docIndex;
        let docRenderCount = 0;
        return {
          pageCount: 1,
          getPageSize: async () => ({ width: 720, height: 540 }),
          renderPage: async (opts: UnderlayRenderPageOptions) => {
            renderCalls.push(opts);
            docRenderCount += 1;
            if (currentDoc === 1 && docRenderCount === 2) {
              await exportDeferred.promise;
            }
          },
          dispose: vi.fn(),
        };
      }),
    };

    const messages = createLocalizedEnglishMessages();
    const container = createStageContainer(800, 600);
    const stage = createStage(container, {
      underlayRenderer: renderer,
      uiMessages: messages,
    });

    stage.setCanvasConfig(
      createTestCanvasConfig({
        underlay: createTestUnderlay({ src: "https://example.test/v1.pdf", visible: true }),
      }),
    );
    await flushMicrotasks();

    const pendingExport = stage.exportPng({ pixelRatio: 2 });
    await flushMicrotasks();
    const exportRender = renderCalls[1]!;
    expect(exportRender.signal?.aborted).toBe(false);

    // Replace underlay mid-export
    stage.setCanvasConfig(
      createTestCanvasConfig({
        underlay: createTestUnderlay({ src: "https://example.test/v2.pdf", visible: true }),
      }),
    );
    expect(exportRender.signal?.aborted).toBe(true);
    await flushMicrotasks();

    exportDeferred.resolve();
    await expect(pendingExport).rejects.toThrow(messages.exportPng.underlayRenderFailed);
    expect(exportRender.canvas.width).toBe(0);
    expect(exportRender.canvas.height).toBe(0);

    // Replacement underlay remains loaded and visible on screen
    const replacementBaseCanvas = renderCalls[2]!.canvas;
    const underlayNodes = findUnderlayNodes(stage.stage);
    expect(underlayNodes.baseImage.visible()).toBe(true);
    expect(underlayNodes.baseImage.image()).toBe(replacementBaseCanvas);

    stage.destroy();
  });
});
