import Konva from "konva";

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
import type { StageUiMessages, StageUiTheme, StageUnderlayUiMessages } from "../types";
import {
  allocateUnderlayBaseBitmapCanvas,
  probeDeviceCanvasDimensionLimit,
  type ProbedCanvasDimensionLimit,
} from "../underlayCanvasLimits";

import { DEFAULT_STAGE_UNDERLAY_UI_MESSAGES } from "./constants";

type UnderlayViewStatus = "empty" | "loading" | "ready" | "error" | "no-renderer";

const LOADING_PLACEHOLDER_FILL = "#ffffff";
const LOADING_PLACEHOLDER_TEXT_COLOR = "#475569";

export interface CanvasUnderlayHandle {
  setUnderlay: (underlay: CanvasUnderlay | undefined) => void;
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

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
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

export function createCanvasUnderlay(params: {
  group: Konva.Group;
  gridLayer: Konva.Layer;
  renderer?: UnderlayRenderer;
  resolveUnderlaySrc?: ResolveUnderlaySrc;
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
  contentGroup.add(placeholderRect);
  contentGroup.add(placeholderText);
  params.group.add(contentGroup);

  let currentKey: string | null = null;
  let currentUnderlay: CanvasUnderlay | null = null;
  let activeDocument: UnderlayDocument | null = null;
  let activeAbortController: AbortController | null = null;
  let baseCanvas: HTMLCanvasElement | null = null;
  let loadGeneration = 0;
  let status: UnderlayViewStatus = "empty";
  let errorCode: UnderlayRendererErrorCode | null = null;
  let cachedDimensionLimit: ProbedCanvasDimensionLimit | null = null;

  function abortActiveLoad(): void {
    if (!activeAbortController) return;
    const controller = activeAbortController;
    activeAbortController = null;
    controller.abort();
  }

  function getDimensionLimit(): ProbedCanvasDimensionLimit {
    cachedDimensionLimit ??= probeDeviceCanvasDimensionLimit();
    return cachedDimensionLimit;
  }

  function applyVisualState(): void {
    if (!currentUnderlay || status === "empty") {
      contentGroup.visible(false);
      baseImage.visible(false);
      placeholderRect.visible(false);
      placeholderText.visible(false);
      return;
    }

    const { width, height, opacity, visible } = currentUnderlay;
    contentGroup.visible(visible);

    if (status === "ready") {
      contentGroup.opacity(opacity);
      baseImage.x(0);
      baseImage.y(0);
      baseImage.width(width);
      baseImage.height(height);
      baseImage.image(baseCanvas ?? undefined);
      baseImage.visible(baseCanvas !== null);
      placeholderRect.visible(false);
      placeholderText.visible(false);
      return;
    }

    const theme = params.getUiTheme();
    const messages = resolveUnderlayMessages(params.getUiMessages());
    const fontSize = resolveStatusFontSize(width, height);

    baseImage.visible(false);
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
      if (isStale()) {
        disposeDocument(openedDoc);
        openedDoc = null;
        return;
      }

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
      if (isStale()) {
        disposeDocument(openedDoc);
        openedDoc = null;
        return;
      }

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

      const dpr =
        typeof window !== "undefined" &&
        Number.isFinite(window.devicePixelRatio) &&
        window.devicePixelRatio > 0
          ? window.devicePixelRatio
          : 1;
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
      if (isStale()) {
        disposeDocument(openedDoc);
        openedDoc = null;
        releaseCanvas(renderCanvas);
        renderCanvas = null;
        return;
      }

      if (activeAbortController?.signal === signal) {
        activeAbortController = null;
      }
      activeDocument = openedDoc;
      openedDoc = null;
      releaseCanvas(baseCanvas);
      baseCanvas = renderCanvas;
      renderCanvas = null;
      status = "ready";
      errorCode = null;

      applyVisualState();
      params.gridLayer.batchDraw();
    } catch (error) {
      if (openedDoc) {
        disposeDocument(openedDoc);
        openedDoc = null;
      }
      if (renderCanvas) {
        releaseCanvas(renderCanvas);
        renderCanvas = null;
      }
      if (isStale() || isAbortError(error)) return;
      if (activeAbortController?.signal === signal) {
        activeAbortController = null;
      }

      status = "error";
      errorCode = classifyUnderlayError(error);
      applyVisualState();
      params.gridLayer.batchDraw();
    }
  }

  function setUnderlay(nextUnderlay: CanvasUnderlay | undefined): void {
    if (params.isStageDestroyed()) return;

    if (!nextUnderlay) {
      loadGeneration += 1;
      abortActiveLoad();
      disposeDocument(activeDocument);
      activeDocument = null;
      releaseCanvas(baseCanvas);
      baseCanvas = null;
      currentKey = null;
      currentUnderlay = null;
      status = "empty";
      errorCode = null;
      baseImage.image(undefined);
      applyVisualState();
      params.gridLayer.batchDraw();
      return;
    }

    const nextSnapshot: CanvasUnderlay = {
      ...nextUnderlay,
      pageSize: { ...nextUnderlay.pageSize },
    };

    if (!params.renderer) {
      loadGeneration += 1;
      abortActiveLoad();
      disposeDocument(activeDocument);
      activeDocument = null;
      releaseCanvas(baseCanvas);
      baseCanvas = null;
      currentKey = renderKeyFor(nextSnapshot);
      currentUnderlay = nextSnapshot;
      status = "no-renderer";
      errorCode = null;
      baseImage.image(undefined);
      applyVisualState();
      params.gridLayer.batchDraw();
      return;
    }

    const nextKey = renderKeyFor(nextSnapshot);
    if (nextKey === currentKey) {
      currentUnderlay = nextSnapshot;
      applyVisualState();
      params.gridLayer.batchDraw();
      return;
    }

    loadGeneration += 1;
    const generation = loadGeneration;
    abortActiveLoad();
    disposeDocument(activeDocument);
    activeDocument = null;
    releaseCanvas(baseCanvas);
    baseCanvas = null;
    baseImage.image(undefined);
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

  function refreshTheme(): void {
    if (params.isStageDestroyed() || status === "empty" || status === "ready") return;
    applyVisualState();
    params.gridLayer.batchDraw();
  }

  function refreshMessages(): void {
    if (params.isStageDestroyed() || status === "empty" || status === "ready") return;
    applyVisualState();
    params.gridLayer.batchDraw();
  }

  function destroy(): void {
    loadGeneration += 1;
    abortActiveLoad();
    disposeDocument(activeDocument);
    activeDocument = null;
    releaseCanvas(baseCanvas);
    baseCanvas = null;
    currentKey = null;
    currentUnderlay = null;
    status = "empty";
    errorCode = null;
    baseImage.image(undefined);
  }

  return {
    setUnderlay,
    refreshTheme,
    refreshMessages,
    destroy,
  };
}
