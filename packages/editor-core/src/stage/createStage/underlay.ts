import Konva from "konva";

import type { UnderlaySize } from "../../geometry/canvasUnderlay";
import type { CanvasUnderlay } from "../../types/schema";
import {
  isUnderlayRendererError,
  UnderlayRendererError,
  UnderlayRendererErrorCode,
  type ResolveUnderlaySrc,
  type UnderlayDocument,
  type UnderlayRenderer,
  type UnderlaySource,
} from "../../underlay/rendererPort";
import type { StageSize, StageUiMessages, StageUiTheme, StageUnderlayUiMessages } from "../types";
import {
  UNDERLAY_DEVICE_CANVAS_PROBE_CEILING,
  allocateUnderlayBaseBitmapCanvas,
  allocateUnderlayExactBitmapCanvas,
  allocateUnderlayHighResBitmapCanvas,
  probeDeviceCanvasDimensionLimit,
  type ProbedCanvasDimensionLimit,
} from "../underlayCanvasLimits";

import { DEFAULT_STAGE_UI_MESSAGES, DEFAULT_STAGE_UNDERLAY_UI_MESSAGES } from "./constants";
import {
  isHighResTileSharperThanBase,
  isUnderlayRenderableForHighRes,
  planHighResRender,
  resolveDevicePixelRatio,
  viewportEquals,
  type HighResPlacement,
  type HighResRenderPlan,
  type UnderlayViewTransform,
  type ViewportSnapshot,
} from "./underlayHighResPlan";

type UnderlayViewStatus = "empty" | "loading" | "ready" | "error" | "no-renderer";

interface ReadyHighResPlanContext {
  readonly underlay: CanvasUnderlay;
  readonly doc: UnderlayDocument;
  readonly baseCanvas: HTMLCanvasElement;
  readonly viewport: ViewportSnapshot;
  readonly plan: HighResRenderPlan;
}

const LOADING_PLACEHOLDER_FILL = "#ffffff";
const LOADING_PLACEHOLDER_TEXT_COLOR = "#475569";
const UNDERLAY_HIGH_RES_DEBOUNCE_MS = 150;

export interface PrepareUnderlayExportOptions {
  readonly pixelRatio: number;
  readonly maxExportCanvasSize: number;
  readonly signal?: AbortSignal;
}

export interface PreparedUnderlayExport {
  mount: () => void;
  restore: () => void;
}

export interface CanvasUnderlayHandle {
  setUnderlay: (underlay: CanvasUnderlay | undefined) => void;
  handleViewportChange: () => void;
  prepareExport: (
    options: PrepareUnderlayExportOptions,
  ) => Promise<PreparedUnderlayExport | null> | null;
  refreshTheme: () => void;
  refreshMessages: () => void;
  destroy: () => void;
}

function renderKeyFor(underlay: CanvasUnderlay): string {
  return `${underlay.kind}\0${underlay.src}\0${underlay.page}\0${underlay.width}x${underlay.height}`;
}

function releaseCanvas(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

function disposeDocument(doc: UnderlayDocument | null): void {
  if (!doc) return;
  try {
    const result = doc.dispose();
    if (result && typeof (result as Promise<void>).catch === "function") {
      void (result as Promise<void>).catch(() => undefined);
    }
  } catch {
    // Disposal errors must not break stage teardown or replacement.
  }
}

function classifyUnderlayError(error: unknown): UnderlayRendererErrorCode {
  if (isUnderlayRendererError(error)) return error.code;
  return UnderlayRendererErrorCode.LOAD_FAILED;
}

function resolveUnderlayMessages(messages: StageUiMessages): StageUnderlayUiMessages {
  return messages.underlay ?? DEFAULT_STAGE_UNDERLAY_UI_MESSAGES;
}

function resolveUnderlayRenderFailedMessage(messages: StageUiMessages["exportPng"]): string {
  return (
    messages.underlayRenderFailed ??
    DEFAULT_STAGE_UI_MESSAGES.exportPng.underlayRenderFailed ??
    messages.unknownDetail
  );
}

function resolveExportTargetDimensions(params: {
  underlay: CanvasUnderlay;
  pixelRatio: number;
  maxExportCanvasSize: number;
  tooLargeMessage: string;
}): { width: number; height: number } {
  const width = Math.max(1, Math.round(params.underlay.width * params.pixelRatio));
  const height = Math.max(1, Math.round(params.underlay.height * params.pixelRatio));
  if (width > params.maxExportCanvasSize || height > params.maxExportCanvasSize) {
    throw new Error(params.tooLargeMessage);
  }
  return { width, height };
}

function resolveErrorMessage(
  code: UnderlayRendererErrorCode | null,
  messages: StageUnderlayUiMessages,
): string {
  switch (code) {
    case UnderlayRendererErrorCode.PASSWORD_REQUIRED:
      return messages.passwordRequired;
    case UnderlayRendererErrorCode.CORRUPTED:
      return messages.corrupted;
    case UnderlayRendererErrorCode.NOT_PDF:
      return messages.notPdf;
    case UnderlayRendererErrorCode.LOAD_FAILED:
    default:
      return messages.loadFailed;
  }
}

function resolveStatusFontSize(width: number, height: number): number {
  const minSide = Math.min(width, height);
  return Math.max(12, Math.min(28, Math.round(minSide * 0.04)));
}

export function createCanvasUnderlay(params: {
  group: Konva.Group;
  gridLayer: Konva.Layer;
  renderer?: UnderlayRenderer;
  resolveUnderlaySrc?: ResolveUnderlaySrc;
  getStageSize: () => StageSize;
  getViewTransform: () => UnderlayViewTransform;
  getUiTheme: () => StageUiTheme;
  getUiMessages: () => StageUiMessages;
  isStageDestroyed: () => boolean;
}): CanvasUnderlayHandle {
  const contentGroup = new Konva.Group({
    name: "canvas-underlay",
    x: 0,
    y: 0,
    visible: false,
    listening: false,
  });
  const baseImage = new Konva.Image({
    name: "canvas-underlay-image",
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    image: undefined,
    visible: false,
    listening: false,
  });
  const highResImage = new Konva.Image({
    name: "canvas-underlay-hires-image",
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    image: undefined,
    visible: false,
    listening: false,
  });
  const exportImage = new Konva.Image({
    name: "canvas-underlay-export-image",
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    image: undefined,
    visible: false,
    listening: false,
  });
  const placeholderRect = new Konva.Rect({
    name: "canvas-underlay-placeholder",
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    strokeScaleEnabled: false,
    visible: false,
    listening: false,
  });
  const placeholderText = new Konva.Text({
    name: "canvas-underlay-status-text",
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    align: "center",
    verticalAlign: "middle",
    padding: 16,
    visible: false,
    listening: false,
  });
  contentGroup.add(baseImage);
  contentGroup.add(highResImage);
  contentGroup.add(exportImage);
  contentGroup.add(placeholderRect);
  contentGroup.add(placeholderText);
  params.group.add(contentGroup);

  let currentKey: string | null = null;
  let currentUnderlay: CanvasUnderlay | null = null;
  let activeDocument: UnderlayDocument | null = null;
  let activePageSize: UnderlaySize | null = null;
  let activeAbortController: AbortController | null = null;
  let activeLoadPromise: Promise<void> | null = null;
  const activeExportAbortControllers = new Set<AbortController>();
  let baseCanvas: HTMLCanvasElement | null = null;
  let highResCanvas: HTMLCanvasElement | null = null;
  let highResPlacement: HighResPlacement | null = null;
  let activeHighResAbortController: AbortController | null = null;
  let highResDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  let loadGeneration = 0;
  let highResGeneration = 0;
  let status: UnderlayViewStatus = "empty";
  let errorCode: UnderlayRendererErrorCode | null = null;
  let cachedDimensionLimit: ProbedCanvasDimensionLimit | null = null;
  let lastViewportSnapshot: ViewportSnapshot | null = captureViewportSnapshot();

  function captureViewportSnapshot(): ViewportSnapshot {
    const stageSize = params.getStageSize();
    const view = params.getViewTransform();
    return {
      scale: view.scale,
      x: view.position.x,
      y: view.position.y,
      width: stageSize.width,
      height: stageSize.height,
      dpr: resolveDevicePixelRatio(),
    };
  }

  function clearHighResTimer(): void {
    if (highResDebounceTimer === null) return;
    clearTimeout(highResDebounceTimer);
    highResDebounceTimer = null;
  }

  function abortActiveHighResRender(): void {
    if (!activeHighResAbortController) return;
    const controller = activeHighResAbortController;
    activeHighResAbortController = null;
    controller.abort();
  }

  function clearHighResState(): void {
    clearHighResTimer();
    highResGeneration += 1;
    abortActiveHighResRender();
    releaseCanvas(highResCanvas);
    highResCanvas = null;
    highResPlacement = null;
    highResImage.image(undefined);
    highResImage.visible(false);
  }

  function abortActiveLoad(): void {
    if (!activeAbortController) return;
    const controller = activeAbortController;
    activeAbortController = null;
    controller.abort();
  }

  function abortActiveExports(): void {
    if (activeExportAbortControllers.size === 0) return;
    const controllers = [...activeExportAbortControllers];
    activeExportAbortControllers.clear();
    for (const controller of controllers) {
      controller.abort();
    }
  }

  function resetActiveResources(): number {
    loadGeneration += 1;
    clearHighResState();
    abortActiveExports();
    abortActiveLoad();
    activeLoadPromise = null;
    disposeDocument(activeDocument);
    activeDocument = null;
    activePageSize = null;
    releaseCanvas(baseCanvas);
    baseCanvas = null;
    baseImage.image(undefined);
    exportImage.image(undefined);
    exportImage.visible(false);
    return loadGeneration;
  }

  function getDimensionLimit(): ProbedCanvasDimensionLimit {
    cachedDimensionLimit ??= probeDeviceCanvasDimensionLimit(UNDERLAY_DEVICE_CANVAS_PROBE_CEILING);
    return cachedDimensionLimit;
  }

  function resolveReadyHighResPlan(
    expectedLoadGeneration?: number,
  ): ReadyHighResPlanContext | null {
    if (
      params.isStageDestroyed() ||
      (expectedLoadGeneration !== undefined && expectedLoadGeneration !== loadGeneration) ||
      status !== "ready" ||
      !currentUnderlay ||
      !activeDocument ||
      !activePageSize ||
      !baseCanvas ||
      !isUnderlayRenderableForHighRes(currentUnderlay)
    ) {
      return null;
    }

    const viewport = captureViewportSnapshot();
    const plan = planHighResRender({
      underlay: currentUnderlay,
      pageSize: activePageSize,
      baseCanvas,
      viewport,
    });
    if (!plan) return null;

    return {
      underlay: currentUnderlay,
      doc: activeDocument,
      baseCanvas,
      viewport,
      plan,
    };
  }

  function flushHighResDraw(): void {
    if (Konva.autoDrawEnabled) {
      params.gridLayer.draw();
    } else {
      params.gridLayer.batchDraw();
    }
  }

  function applyVisualState(): void {
    exportImage.visible(false);
    if (!currentUnderlay || status === "empty") {
      contentGroup.visible(false);
      baseImage.visible(false);
      baseImage.opacity(1);
      highResImage.visible(false);
      placeholderRect.visible(false);
      placeholderText.visible(false);
      return;
    }

    const { width, height, opacity, visible } = currentUnderlay;
    contentGroup.visible(visible);

    if (status === "ready") {
      const hasHighRes = highResCanvas !== null && highResPlacement !== null;
      contentGroup.opacity(opacity);
      baseImage.x(0);
      baseImage.y(0);
      baseImage.width(width);
      baseImage.height(height);
      baseImage.image(baseCanvas ?? undefined);
      baseImage.visible(baseCanvas !== null);
      baseImage.opacity(hasHighRes && opacity < 1 ? 0 : 1);
      if (hasHighRes && highResPlacement) {
        highResImage.x(highResPlacement.x);
        highResImage.y(highResPlacement.y);
        highResImage.width(highResPlacement.width);
        highResImage.height(highResPlacement.height);
        highResImage.crop(highResPlacement.crop);
        highResImage.image(highResCanvas ?? undefined);
        highResImage.visible(true);
      } else {
        highResImage.image(undefined);
        highResImage.visible(false);
      }
      placeholderRect.visible(false);
      placeholderText.visible(false);
      return;
    }

    const theme = params.getUiTheme();
    const messages = resolveUnderlayMessages(params.getUiMessages());
    const fontSize = resolveStatusFontSize(width, height);

    baseImage.visible(false);
    baseImage.opacity(1);
    highResImage.visible(false);
    placeholderRect.x(0);
    placeholderRect.y(0);
    placeholderRect.width(width);
    placeholderRect.height(height);
    placeholderRect.visible(true);

    placeholderText.x(0);
    placeholderText.y(0);
    placeholderText.width(width);
    placeholderText.height(height);
    placeholderText.fontSize(fontSize);
    placeholderText.visible(true);

    if (status === "loading") {
      contentGroup.opacity(opacity);
      placeholderRect.fill(LOADING_PLACEHOLDER_FILL);
      placeholderRect.stroke(theme.borderMuted);
      placeholderRect.strokeWidth(1);
      placeholderRect.dash([6, 4]);
      placeholderText.fill(LOADING_PLACEHOLDER_TEXT_COLOR);
      placeholderText.text(messages.loading);
      return;
    }

    contentGroup.opacity(1);
    placeholderRect.fill(theme.placeholderFill);
    placeholderRect.stroke(theme.warning);
    placeholderRect.strokeWidth(2);
    placeholderRect.dash([8, 6]);
    placeholderText.fill(theme.warning);
    placeholderText.text(
      status === "no-renderer"
        ? messages.rendererUnavailable
        : resolveErrorMessage(errorCode, messages),
    );
  }

  async function renderHighResTile(input: {
    loadGen: number;
    hiResGen: number;
    underlay: CanvasUnderlay;
    doc: UnderlayDocument;
    baseCanvas: HTMLCanvasElement;
    plan: HighResRenderPlan;
    signal: AbortSignal;
  }): Promise<void> {
    const { loadGen, hiResGen, underlay, doc, plan, signal } = input;
    let renderCanvas: HTMLCanvasElement | null = null;
    const isStale = (): boolean =>
      params.isStageDestroyed() ||
      loadGen !== loadGeneration ||
      hiResGen !== highResGeneration ||
      signal.aborted ||
      !isUnderlayRenderableForHighRes(currentUnderlay);

    try {
      const allocated = allocateUnderlayHighResBitmapCanvas({
        desiredWidth: plan.desiredWidth,
        desiredHeight: plan.desiredHeight,
        dimensionLimit: getDimensionLimit(),
      });
      renderCanvas = allocated.canvas;

      const renderScale = Math.min(
        allocated.width / plan.region.width,
        allocated.height / plan.region.height,
      );
      if (!Number.isFinite(renderScale) || renderScale <= 0) {
        return;
      }

      const renderedWidthPx = Math.min(allocated.width, plan.region.width * renderScale);
      const renderedHeightPx = Math.min(allocated.height, plan.region.height * renderScale);
      if (
        !isHighResTileSharperThanBase({
          renderedWidthPx,
          renderedHeightPx,
          plan,
          underlay,
          baseCanvas: input.baseCanvas,
        })
      ) {
        return;
      }

      await doc.renderPage({
        page: underlay.page,
        canvas: renderCanvas,
        scale: renderScale,
        region: plan.region,
        signal,
      });
      if (isStale()) return;

      releaseCanvas(highResCanvas);
      highResCanvas = renderCanvas;
      renderCanvas = null;
      highResPlacement = {
        x: plan.worldX,
        y: plan.worldY,
        width: plan.worldWidth,
        height: plan.worldHeight,
        crop: {
          x: 0,
          y: 0,
          width: renderedWidthPx,
          height: renderedHeightPx,
        },
      };

      applyVisualState();
      flushHighResDraw();
    } catch {
      // Keep the base bitmap intact if a high-res pass is cancelled or fails.
    } finally {
      if (activeHighResAbortController?.signal === signal) {
        activeHighResAbortController = null;
      }
      if (renderCanvas) {
        releaseCanvas(renderCanvas);
        renderCanvas = null;
      }
    }
  }

  function scheduleHighResRender(): void {
    clearHighResTimer();
    if (!resolveReadyHighResPlan()) return;

    const scheduledLoadGeneration = loadGeneration;
    highResDebounceTimer = setTimeout(() => {
      highResDebounceTimer = null;
      const ready = resolveReadyHighResPlan(scheduledLoadGeneration);
      if (!ready) return;

      lastViewportSnapshot = ready.viewport;
      highResGeneration += 1;
      const hiResGen = highResGeneration;
      abortActiveHighResRender();

      const abortController = new AbortController();
      activeHighResAbortController = abortController;
      void renderHighResTile({
        loadGen: scheduledLoadGeneration,
        hiResGen,
        underlay: ready.underlay,
        doc: ready.doc,
        baseCanvas: ready.baseCanvas,
        plan: ready.plan,
        signal: abortController.signal,
      });
    }, UNDERLAY_HIGH_RES_DEBOUNCE_MS);
  }

  function handleViewportChange(): void {
    if (params.isStageDestroyed()) return;
    const nextViewport = captureViewportSnapshot();
    if (viewportEquals(nextViewport, lastViewportSnapshot)) return;
    lastViewportSnapshot = nextViewport;

    if (status !== "ready" || !currentUnderlay) return;

    const hadHighRes = highResCanvas !== null;
    clearHighResState();
    if (hadHighRes) {
      applyVisualState();
      params.gridLayer.batchDraw();
    }
    scheduleHighResRender();
  }

  async function loadBaseBitmap(
    generation: number,
    underlay: CanvasUnderlay,
    signal: AbortSignal,
  ): Promise<void> {
    const renderer = params.renderer;
    if (!renderer) return;

    let openedDoc: UnderlayDocument | null = null;
    let renderCanvas: HTMLCanvasElement | null = null;
    const isStale = (): boolean =>
      params.isStageDestroyed() || generation !== loadGeneration || signal.aborted;

    try {
      const resolvedSource: UnderlaySource = params.resolveUnderlaySrc
        ? await params.resolveUnderlaySrc(underlay.src)
        : underlay.src;
      if (isStale()) return;

      openedDoc = await renderer.open(resolvedSource, { signal });
      if (isStale()) return;

      if (
        !Number.isInteger(underlay.page) ||
        underlay.page < 1 ||
        underlay.page > openedDoc.pageCount
      ) {
        throw new UnderlayRendererError(
          UnderlayRendererErrorCode.LOAD_FAILED,
          `Underlay page ${underlay.page} is out of range (1..${openedDoc.pageCount})`,
        );
      }

      const pageSize = await openedDoc.getPageSize(underlay.page);
      if (isStale()) return;

      if (
        !Number.isFinite(pageSize.width) ||
        pageSize.width <= 0 ||
        !Number.isFinite(pageSize.height) ||
        pageSize.height <= 0
      ) {
        throw new UnderlayRendererError(
          UnderlayRendererErrorCode.CORRUPTED,
          "Invalid underlay page size",
        );
      }

      const dpr = resolveDevicePixelRatio();
      const allocated = allocateUnderlayBaseBitmapCanvas({
        worldWidth: underlay.width,
        worldHeight: underlay.height,
        devicePixelRatio: dpr,
        dimensionLimit: getDimensionLimit(),
      });
      renderCanvas = allocated.canvas;

      const scale = Math.min(allocated.width / pageSize.width, allocated.height / pageSize.height);
      await openedDoc.renderPage({
        page: underlay.page,
        canvas: renderCanvas,
        scale,
        signal,
      });
      if (isStale()) return;

      if (activeAbortController?.signal === signal) {
        activeAbortController = null;
      }
      activeDocument = openedDoc;
      activePageSize = { width: pageSize.width, height: pageSize.height };
      openedDoc = null;
      releaseCanvas(baseCanvas);
      baseCanvas = renderCanvas;
      renderCanvas = null;
      status = "ready";
      errorCode = null;
      lastViewportSnapshot = captureViewportSnapshot();

      applyVisualState();
      params.gridLayer.batchDraw();
      scheduleHighResRender();
    } catch (error) {
      if (isStale()) return;
      if (activeAbortController?.signal === signal) {
        activeAbortController = null;
      }

      status = "error";
      errorCode = classifyUnderlayError(error);
      applyVisualState();
      params.gridLayer.batchDraw();
    } finally {
      if (openedDoc) {
        disposeDocument(openedDoc);
        openedDoc = null;
      }
      if (renderCanvas) {
        releaseCanvas(renderCanvas);
        renderCanvas = null;
      }
    }
  }

  function setUnderlay(nextUnderlay: CanvasUnderlay | undefined): void {
    if (params.isStageDestroyed()) return;

    if (!nextUnderlay) {
      resetActiveResources();
      currentKey = null;
      currentUnderlay = null;
      status = "empty";
      errorCode = null;
      applyVisualState();
      params.gridLayer.batchDraw();
      return;
    }

    const nextSnapshot: CanvasUnderlay = {
      ...nextUnderlay,
      pageSize: { ...nextUnderlay.pageSize },
    };

    if (!params.renderer) {
      resetActiveResources();
      currentKey = renderKeyFor(nextSnapshot);
      currentUnderlay = nextSnapshot;
      status = "no-renderer";
      errorCode = null;
      applyVisualState();
      params.gridLayer.batchDraw();
      return;
    }

    const nextKey = renderKeyFor(nextSnapshot);
    if (nextKey === currentKey) {
      const wasRenderable = isUnderlayRenderableForHighRes(currentUnderlay);
      const isRenderable = isUnderlayRenderableForHighRes(nextSnapshot);
      currentUnderlay = nextSnapshot;
      if (!isRenderable) {
        clearHighResState();
      }
      applyVisualState();
      params.gridLayer.batchDraw();
      if (!wasRenderable && isRenderable && status === "ready") {
        scheduleHighResRender();
      }
      return;
    }

    const generation = resetActiveResources();
    currentKey = nextKey;
    currentUnderlay = nextSnapshot;
    status = "loading";
    errorCode = null;
    applyVisualState();
    params.gridLayer.batchDraw();

    const abortController = new AbortController();
    activeAbortController = abortController;
    const loadPromise = loadBaseBitmap(generation, nextSnapshot, abortController.signal);
    activeLoadPromise = loadPromise;
    void loadPromise.finally(() => {
      if (activeLoadPromise === loadPromise) {
        activeLoadPromise = null;
      }
    });
  }

  async function renderExportUnderlay(
    options: PrepareUnderlayExportOptions,
  ): Promise<PreparedUnderlayExport | null> {
    const { pixelRatio, maxExportCanvasSize } = options;

    if (currentUnderlay && currentUnderlay.visible) {
      resolveExportTargetDimensions({
        underlay: currentUnderlay,
        pixelRatio,
        maxExportCanvasSize,
        tooLargeMessage: params.getUiMessages().exportPng.canvasTooLarge,
      });
    }

    while (status === "loading" && activeLoadPromise) {
      await activeLoadPromise;
      options.signal?.throwIfAborted();
      if (params.isStageDestroyed()) {
        throw new Error(params.getUiMessages().exportPng.unknownDetail);
      }
    }

    if (params.isStageDestroyed()) {
      throw new Error(params.getUiMessages().exportPng.unknownDetail);
    }
    if (!currentUnderlay || status === "empty" || !currentUnderlay.visible) {
      return null;
    }

    const uiMessages = params.getUiMessages();
    const exportMessages = uiMessages.exportPng;
    const underlayMessages = resolveUnderlayMessages(uiMessages);

    const { width: targetWidth, height: targetHeight } = resolveExportTargetDimensions({
      underlay: currentUnderlay,
      pixelRatio,
      maxExportCanvasSize,
      tooLargeMessage: exportMessages.canvasTooLarge,
    });

    if (status === "no-renderer") {
      throw new Error(underlayMessages.rendererUnavailable);
    }
    if (status === "error") {
      throw new Error(resolveErrorMessage(errorCode, underlayMessages));
    }
    if (status !== "ready" || !activeDocument || !activePageSize) {
      throw new Error(resolveUnderlayRenderFailedMessage(exportMessages));
    }

    const startedLoadGeneration = loadGeneration;
    const underlay = currentUnderlay;
    const doc = activeDocument;
    const pageSize = activePageSize;

    const scale = Math.min(targetWidth / pageSize.width, targetHeight / pageSize.height);
    if (!Number.isFinite(scale) || scale <= 0) {
      throw new Error(resolveUnderlayRenderFailedMessage(exportMessages));
    }

    const allocated = allocateUnderlayExactBitmapCanvas({
      width: targetWidth,
      height: targetHeight,
      dimensionLimit: getDimensionLimit(),
    });
    if (!allocated) {
      throw new Error(exportMessages.canvasTooLarge);
    }
    const exportCanvas = allocated.canvas;

    const abortController = new AbortController();
    activeExportAbortControllers.add(abortController);
    const cancel = () => abortController.abort();
    options.signal?.addEventListener("abort", cancel);
    try {
      await doc.renderPage({
        page: underlay.page,
        canvas: exportCanvas,
        scale,
        signal: abortController.signal,
      });
    } catch {
      releaseCanvas(exportCanvas);
      const latestMessages = params.getUiMessages().exportPng;
      if (params.isStageDestroyed()) {
        throw new Error(latestMessages.unknownDetail);
      }
      throw new Error(resolveUnderlayRenderFailedMessage(latestMessages));
    } finally {
      options.signal?.removeEventListener("abort", cancel);
      activeExportAbortControllers.delete(abortController);
    }

    if (params.isStageDestroyed()) {
      releaseCanvas(exportCanvas);
      throw new Error(params.getUiMessages().exportPng.unknownDetail);
    }
    if (loadGeneration !== startedLoadGeneration || !currentUnderlay) {
      releaseCanvas(exportCanvas);
      throw new Error(resolveUnderlayRenderFailedMessage(params.getUiMessages().exportPng));
    }
    if (!currentUnderlay.visible) {
      releaseCanvas(exportCanvas);
      return null;
    }

    let released = false;
    let mounted = false;
    const release = (): void => {
      if (released) return;
      released = true;
      releaseCanvas(exportCanvas);
    };

    return {
      mount(): void {
        if (released || params.isStageDestroyed()) return;
        mounted = true;
        const activeUnderlay = currentUnderlay ?? underlay;
        contentGroup.visible(true);
        contentGroup.opacity(activeUnderlay.opacity);
        baseImage.visible(false);
        highResImage.visible(false);
        placeholderRect.visible(false);
        placeholderText.visible(false);
        exportImage.x(0);
        exportImage.y(0);
        exportImage.width(activeUnderlay.width);
        exportImage.height(activeUnderlay.height);
        exportImage.image(exportCanvas);
        exportImage.visible(true);
      },
      restore(): void {
        if (mounted && !params.isStageDestroyed()) {
          mounted = false;
          exportImage.image(undefined);
          exportImage.visible(false);
          applyVisualState();
        } else {
          mounted = false;
        }
        release();
      },
    };
  }

  function prepareExport(
    options: PrepareUnderlayExportOptions,
  ): Promise<PreparedUnderlayExport | null> | null {
    if (
      params.isStageDestroyed() ||
      !currentUnderlay ||
      status === "empty" ||
      !currentUnderlay.visible
    ) {
      return null;
    }
    return renderExportUnderlay(options);
  }

  function refreshPlaceholderVisual(): void {
    if (params.isStageDestroyed() || status === "empty" || status === "ready") return;
    applyVisualState();
    params.gridLayer.batchDraw();
  }

  function destroy(): void {
    resetActiveResources();
    currentKey = null;
    currentUnderlay = null;
    status = "empty";
    errorCode = null;
  }

  return {
    setUnderlay,
    handleViewportChange,
    prepareExport,
    refreshTheme: refreshPlaceholderVisual,
    refreshMessages: refreshPlaceholderVisual,
    destroy,
  };
}
