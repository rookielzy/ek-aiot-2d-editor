import type { UnderlaySize } from "../../geometry/canvasUnderlay";
import type { CanvasUnderlay } from "../../types/schema";
import type { UnderlayRenderRegion } from "../../underlay/rendererPort";

export interface UnderlayViewTransform {
  readonly scale: number;
  readonly position: { readonly x: number; readonly y: number };
}

export interface ViewportSnapshot {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly dpr: number;
}

export interface HighResPlacement {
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

export interface HighResRenderPlan {
  readonly worldX: number;
  readonly worldY: number;
  readonly worldWidth: number;
  readonly worldHeight: number;
  readonly region: UnderlayRenderRegion;
  readonly desiredWidth: number;
  readonly desiredHeight: number;
}

export function resolveDevicePixelRatio(): number {
  return typeof window !== "undefined" &&
    Number.isFinite(window.devicePixelRatio) &&
    window.devicePixelRatio > 0
    ? window.devicePixelRatio
    : 1;
}

export function viewportEquals(a: ViewportSnapshot, b: ViewportSnapshot | null): boolean {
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

export function isUnderlayRenderableForHighRes(underlay: CanvasUnderlay | null): boolean {
  return underlay !== null && underlay.visible && underlay.opacity > 0;
}

export function planHighResRender(params: {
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

export function isHighResTileSharperThanBase(params: {
  renderedWidthPx: number;
  renderedHeightPx: number;
  plan: HighResRenderPlan;
  underlay: CanvasUnderlay;
  baseCanvas: HTMLCanvasElement;
}): boolean {
  const baseCoverageWidthPx =
    (params.plan.worldWidth / params.underlay.width) * params.baseCanvas.width;
  const baseCoverageHeightPx =
    (params.plan.worldHeight / params.underlay.height) * params.baseCanvas.height;
  return (
    Math.round(params.renderedWidthPx) > Math.round(baseCoverageWidthPx) ||
    Math.round(params.renderedHeightPx) > Math.round(baseCoverageHeightPx)
  );
}
