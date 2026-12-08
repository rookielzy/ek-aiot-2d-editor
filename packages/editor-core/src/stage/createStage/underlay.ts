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
  type UnderlayRenderRegion,
  type UnderlaySource,
} from "../../underlay/rendererPort";
import type { StageSize, StageUiMessages, StageUiTheme, StageUnderlayUiMessages } from "../types";
import {
  UNDERLAY_DEVICE_CANVAS_PROBE_CEILING,
  allocateUnderlayBaseBitmapCanvas,
  allocateUnderlayHighResBitmapCanvas,
  probeDeviceCanvasDimensionLimit,
  type ProbedCanvasDimensionLimit,
} from "../underlayCanvasLimits";

import { DEFAULT_STAGE_UNDERLAY_UI_MESSAGES } from "./constants";

type UnderlayViewStatus = "empty" | "loading" | "ready" | "error" | "no-renderer";

interface UnderlayViewTransform {
  readonly scale: number;
  readonly position: { readonly x: number; readonly y: number };
}

interface ViewportSnapshot {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly dpr: number;
}

interface HighResPlacement {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly crop: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
}

interface HighResRenderPlan {
  readonly worldX: number;
  readonly worldY: number;
  readonly worldWidth: number;
  readonly worldHeight: number;
  readonly region: UnderlayRenderRegion;
  readonly desiredWidth: number;
  readonly desiredHeight: number;
}

const LOADING_PLACEHOLDER_FILL = "#ffffff";
const LOADING_PLACEHOLDER_TEXT_COLOR = "#475569";
const UNDERLAY_HIGH_RES_DEBOUNCE_MS = 150;

export interface CanvasUnderlayHandle {
  setUnderlay: (underlay: CanvasUnderlay | undefined) => void;
  handleViewportChange: () => void;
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

function resolveDevicePixelRatio(): number {
  return typeof window !== "undefined" &&
    Number.isFinite(window.devicePixelRatio) &&
    window.devicePixelRatio > 0
    ? window.devicePixelRatio
    : 1;
}

function viewportEquals(a: ViewportSnapshot, b: ViewportSnapshot | null): boolean {
  return (
    b !== null &&
    a.scale === b.scale &&
    a.x === b.x &&
    a.y === b.y &&
    a.width === b.width &&
    a.height === b.height &&
    a.dpr === b.dpr
  );
}

function isUnderlayRenderableForHighRes(underlay: CanvasUnderlay | null): boolean {
  return underlay !== null && underlay.visible && underlay.opacity > 0;
}

function planHighResRender(params: {
  underlay: CanvasUnderlay;
  pageSize: UnderlaySize;
  baseCanvas: HTMLCanvasElement;
  viewport: ViewportSnapshot;
}): HighResRenderPlan | null {
  const { underlay, pageSize, baseCanvas, viewport } = params;
  if (
    baseCanvas.width <= 0 ||
    baseCanvas.height <= 0 ||
    !Number.isFinite(viewport.scale) ||
    viewport.scale <= 0 ||
    !Number.isFinite(viewport.x) ||
    !Number.isFinite(viewport.y) ||
    viewport.width <= 0 ||
    viewport.height <= 0
  ) {
    return null;
  }

  const targetPxPerWorld = viewport.scale * viewport.dpr;
  if (
    Math.round(underlay.width * targetPxPerWorld) <= baseCanvas.width &&
    Math.round(underlay.height * targetPxPerWorld) <= baseCanvas.height
  ) {
    return null;
  }

  const worldPerPt = Math.min(underlay.width / pageSize.width, underlay.height / pageSize.height);
  if (!Number.isFinite(worldPerPt) || worldPerPt <= 0) {
    return null;
  }

  const pdfWorldWidth = pageSize.width * worldPerPt;
  const pdfWorldHeight = pageSize.height * worldPerPt;
  const viewLeft = -viewport.x / viewport.scale;
  const viewTop = -viewport.y / viewport.scale;
  const viewRight = (viewport.width - viewport.x) / viewport.scale;
  const viewBottom = (viewport.height - viewport.y) / viewport.scale;

  const worldLeft = Math.max(0, viewLeft);
  const worldTop = Math.max(0, viewTop);
  const worldRight = Math.min(pdfWorldWidth, viewRight);
  const worldBottom = Math.min(pdfWorldHeight, viewBottom);
  const worldWidth = worldRight - worldLeft;
  const worldHeight = worldBottom - worldTop;
  if (
    !Number.isFinite(worldWidth) ||
    !Number.isFinite(worldHeight) ||
    worldWidth <= 0 ||
    worldHeight <= 0
  ) {
    return null;
  }

  const regionX = Math.max(0, Math.min(pageSize.width, worldLeft / worldPerPt));
  const regionY = Math.max(0, Math.min(pageSize.height, worldTop / worldPerPt));
  const regionWidth = Math.min(pageSize.width - regionX, worldWidth / worldPerPt);
  const regionHeight = Math.min(pageSize.height - regionY, worldHeight / worldPerPt);
  if (
    !Number.isFinite(regionWidth) ||
    !Number.isFinite(regionHeight) ||
    regionWidth <= 0 ||
    regionHeight <= 0
  ) {
    return null;
  }

  return {
    worldX: worldLeft,
    worldY: worldTop,
    worldWidth,
    worldHeight,
    region: {
      x: regionX,
      y: regionY,
      width: regionWidth,
      height: regionHeight,
    },
    desiredWidth: Math.max(1, Math.round(worldWidth * targetPxPerWorld)),
    desiredHeight: Math.max(1, Math.round(worldHeight * targetPxPerWorld)),
  };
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
  contentGroup.add(placeholderRect);
  contentGroup.add(placeholderText);
  params.group.add(contentGroup);

  let currentKey: string | null = null;
  let currentUnderlay: CanvasUnderlay | null = null;
  let activeDocument: UnderlayDocument | null = null;
  let activePageSize: UnderlaySize | null = null;
  let activeAbortController: AbortController | null = null;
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

  function resetActiveResources(): number {
    loadGeneration += 1;
    clearHighResState();
    abortActiveLoad();
    disposeDocument(activeDocument);
    activeDocument = null;
    activePageSize = null;
    releaseCanvas(baseCanvas);
    baseCanvas = null;
    baseImage.image(undefined);
    return loadGeneration;
  }

  function getDimensionLimit(): ProbedCanvasDimensionLimit {
    cachedDimensionLimit ??= probeDeviceCanvasDimensionLimit(UNDERLAY_DEVICE_CANVAS_PROBE_CEILING);
    return cachedDimensionLimit;
  }

  function flushAsyncUnderlayDraw(): void {
    if (Konva.autoDrawEnabled) {
      params.gridLayer.draw();
    } else {
      params.gridLayer.batchDraw();
    }
  }

  function applyVisualState(): void {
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

  async function renderHighResTile(
    loadGen: number,
    hiResGen: number,
    underlay: CanvasUnderlay,
    doc: UnderlayDocument,
    currentBaseCanvas: HTMLCanvasElement,
    plan: HighResRenderPlan,
    signal: AbortSignal,
  ): Promise<void> {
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
      const baseCoverageWidthPx = (plan.worldWidth / underlay.width) * currentBaseCanvas.width;
      const baseCoverageHeightPx = (plan.worldHeight / underlay.height) * currentBaseCanvas.height;
      if (
        Math.round(renderedWidthPx) <= Math.round(baseCoverageWidthPx) &&
        Math.round(renderedHeightPx) <= Math.round(baseCoverageHeightPx)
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
      flushAsyncUnderlayDraw();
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
    if (
      params.isStageDestroyed() ||
      status !== "ready" ||
      !currentUnderlay ||
      !activeDocument ||
      !activePageSize ||
      !baseCanvas ||
      !isUnderlayRenderableForHighRes(currentUnderlay)
    ) {
      return;
    }

    const viewport = captureViewportSnapshot();
    const previewPlan = planHighResRender({
      underlay: currentUnderlay,
      pageSize: activePageSize,
      baseCanvas,
      viewport,
    });
    if (!previewPlan) return;

    const scheduledLoadGeneration = loadGeneration;
    highResDebounceTimer = setTimeout(() => {
      highResDebounceTimer = null;
      if (
        params.isStageDestroyed() ||
        scheduledLoadGeneration !== loadGeneration ||
        status !== "ready" ||
        !currentUnderlay ||
        !activeDocument ||
        !activePageSize ||
        !baseCanvas ||
        !isUnderlayRenderableForHighRes(currentUnderlay)
      ) {
        return;
      }

      const latestViewport = captureViewportSnapshot();
      lastViewportSnapshot = latestViewport;
      const plan = planHighResRender({
        underlay: currentUnderlay,
        pageSize: activePageSize,
        baseCanvas,
        viewport: latestViewport,
      });
      if (!plan) return;

      highResGeneration += 1;
      const hiResGen = highResGeneration;
      abortActiveHighResRender();

      const abortController = new AbortController();
      activeHighResAbortController = abortController;
      void renderHighResTile(
        scheduledLoadGeneration,
        hiResGen,
        currentUnderlay,
        activeDocument,
        baseCanvas,
        plan,
        abortController.signal,
      );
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
      flushAsyncUnderlayDraw();
      scheduleHighResRender();
    } catch (error) {
      if (isStale()) return;
      if (activeAbortController?.signal === signal) {
        activeAbortController = null;
      }

      status = "error";
      errorCode = classifyUnderlayError(error);
      applyVisualState();
      flushAsyncUnderlayDraw();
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
    void loadBaseBitmap(generation, nextSnapshot, abortController.signal);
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
    refreshTheme: refreshPlaceholderVisual,
    refreshMessages: refreshPlaceholderVisual,
    destroy,
  };
}
