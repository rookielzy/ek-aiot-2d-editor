export const UNDERLAY_BASE_BITMAP_MAX_DIMENSION = 4096;
export const UNDERLAY_DEVICE_CANVAS_PROBE_CEILING = 16384;
const UNDERLAY_PAGE_BACKING_FILL = "#ffffff";

export interface ProbedCanvasDimensionLimit {
  readonly maxDimension: number;
  readonly canProbe: boolean;
}

export interface AllocatedUnderlayBitmapCanvas {
  readonly canvas: HTMLCanvasElement;
  readonly width: number;
  readonly height: number;
}

function testCanvasAllocation(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
): CanvasRenderingContext2D | null {
  canvas.width = width;
  canvas.height = height;
  if (canvas.width !== width || canvas.height !== height) {
    return null;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  try {
    ctx.fillStyle = UNDERLAY_PAGE_BACKING_FILL;
    ctx.fillRect(width - 1, height - 1, 1, 1);
    const sample = ctx.getImageData(width - 1, height - 1, 1, 1);
    return sample.data[3] !== 0 ? ctx : null;
  } catch {
    return null;
  }
}

function supportsCanvasSize(width: number, height: number): boolean {
  if (typeof document === "undefined") return true;
  const probe = document.createElement("canvas");
  try {
    return testCanvasAllocation(probe, width, height) !== null;
  } finally {
    probe.width = 0;
    probe.height = 0;
  }
}

/**
 * Probes the highest single-axis canvas dimension supported by the current device,
 * bounded by `ceiling`, using 1px-thick strips so probing uses minimal memory.
 */
export function probeDeviceCanvasDimensionLimit(
  ceiling: number = UNDERLAY_BASE_BITMAP_MAX_DIMENSION,
): ProbedCanvasDimensionLimit {
  const safeCeiling = Math.max(1, Math.floor(ceiling));
  if (typeof document === "undefined" || !supportsCanvasSize(1, 1)) {
    return { maxDimension: safeCeiling, canProbe: false };
  }
  if (supportsCanvasSize(safeCeiling, 1) && supportsCanvasSize(1, safeCeiling)) {
    return { maxDimension: safeCeiling, canProbe: true };
  }

  let low = 1;
  let high = safeCeiling - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (supportsCanvasSize(mid, 1) && supportsCanvasSize(1, mid)) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return { maxDimension: low, canProbe: true };
}

function clampDimensionsToLimit(
  desiredWidth: number,
  desiredHeight: number,
  maxDimension: number,
): { width: number; height: number } {
  const longSide = Math.max(desiredWidth, desiredHeight);
  const scale = longSide > maxDimension ? maxDimension / longSide : 1;
  const clampAxis = (exact: number): number =>
    exact === longSide && scale < 1
      ? maxDimension
      : Math.max(1, Math.min(maxDimension, Math.round(exact * scale)));
  return {
    width: clampAxis(desiredWidth),
    height: clampAxis(desiredHeight),
  };
}

function allocateBoundedBitmapCanvas(params: {
  desiredWidth: number;
  desiredHeight: number;
  maxDimension: number;
  canProbe: boolean;
}): AllocatedUnderlayBitmapCanvas {
  const safeMaxDimension = Math.max(1, Math.floor(params.maxDimension));
  const initial = clampDimensionsToLimit(
    Math.max(1, params.desiredWidth),
    Math.max(1, params.desiredHeight),
    safeMaxDimension,
  );

  const canvas = document.createElement("canvas");
  let width = initial.width;
  let height = initial.height;

  if (!params.canProbe) {
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = UNDERLAY_PAGE_BACKING_FILL;
      ctx.fillRect(0, 0, width, height);
    }
    return { canvas, width, height };
  }

  let scaleFactor = 1;
  let acceptedCtx = testCanvasAllocation(canvas, width, height);
  while (!acceptedCtx && (width > 1 || height > 1)) {
    scaleFactor *= Math.SQRT1_2;
    const nextWidth = Math.max(1, Math.floor(initial.width * scaleFactor));
    const nextHeight = Math.max(1, Math.floor(initial.height * scaleFactor));
    if (nextWidth === width && nextHeight === height) {
      width = Math.max(1, width - 1);
      height = Math.max(1, height - 1);
    } else {
      width = nextWidth;
      height = nextHeight;
    }
    acceptedCtx = testCanvasAllocation(canvas, width, height);
  }

  if (acceptedCtx) {
    acceptedCtx.fillStyle = UNDERLAY_PAGE_BACKING_FILL;
    acceptedCtx.fillRect(0, 0, width, height);
  } else {
    canvas.width = width;
    canvas.height = height;
  }

  return { canvas, width, height };
}

/**
 * Allocates an offscreen canvas for the underlay base bitmap, bounded by both
 * 4096 px and the current device's canvas dimension/area limits, and paints
 * a white backing across it.
 */
export function allocateUnderlayBaseBitmapCanvas(params: {
  worldWidth: number;
  worldHeight: number;
  devicePixelRatio: number;
  dimensionLimit: ProbedCanvasDimensionLimit;
}): AllocatedUnderlayBitmapCanvas {
  const dpr =
    Number.isFinite(params.devicePixelRatio) && params.devicePixelRatio > 0
      ? params.devicePixelRatio
      : 1;
  const maxDimension = Math.min(
    UNDERLAY_BASE_BITMAP_MAX_DIMENSION,
    Math.max(1, Math.floor(params.dimensionLimit.maxDimension)),
  );
  return allocateBoundedBitmapCanvas({
    desiredWidth: Math.max(1, params.worldWidth) * dpr,
    desiredHeight: Math.max(1, params.worldHeight) * dpr,
    maxDimension,
    canProbe: params.dimensionLimit.canProbe,
  });
}

/**
 * Allocates an offscreen canvas for a zoomed high-resolution underlay tile,
 * bounded by the current device's canvas dimension/area limits, and paints
 * a white backing across it.
 */
export function allocateUnderlayHighResBitmapCanvas(params: {
  desiredWidth: number;
  desiredHeight: number;
  dimensionLimit: ProbedCanvasDimensionLimit;
}): AllocatedUnderlayBitmapCanvas {
  return allocateBoundedBitmapCanvas({
    desiredWidth: params.desiredWidth,
    desiredHeight: params.desiredHeight,
    maxDimension: params.dimensionLimit.maxDimension,
    canProbe: params.dimensionLimit.canProbe,
  });
}

/**
 * Allocates an offscreen canvas at exact export pixel dimensions, verifying
 * backing-store allocation (including silent WebKit drops when probing is
 * supported) and painting a white backing. Returns `null` if the device cannot
 * allocate the requested dimensions.
 */
export function allocateUnderlayExactBitmapCanvas(params: {
  width: number;
  height: number;
  dimensionLimit: ProbedCanvasDimensionLimit;
}): AllocatedUnderlayBitmapCanvas | null {
  const width = Math.max(1, Math.round(params.width));
  const height = Math.max(1, Math.round(params.height));
  const canvas = document.createElement("canvas");

  if (!params.dimensionLimit.canProbe) {
    canvas.width = width;
    canvas.height = height;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = 0;
      canvas.height = 0;
      return null;
    }
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = UNDERLAY_PAGE_BACKING_FILL;
      ctx.fillRect(0, 0, width, height);
    }
    return { canvas, width, height };
  }

  const acceptedCtx = testCanvasAllocation(canvas, width, height);
  if (!acceptedCtx) {
    canvas.width = 0;
    canvas.height = 0;
    return null;
  }

  acceptedCtx.fillStyle = UNDERLAY_PAGE_BACKING_FILL;
  acceptedCtx.fillRect(0, 0, width, height);
  return { canvas, width, height };
}
