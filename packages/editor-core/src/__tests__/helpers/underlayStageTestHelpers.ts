import { vi } from "vitest";

import {
  CanvasSizeMode,
  CanvasUnderlayKind,
  type CanvasConfig,
  type CanvasUnderlay,
} from "../../types/schema";
import type {
  UnderlayDocument,
  UnderlayRenderer,
  UnderlayRenderPageOptions,
} from "../../underlay/rendererPort";

export interface RecordedCanvasFill {
  canvas: HTMLCanvasElement;
  fillStyle: string | CanvasGradient | CanvasPattern;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RecordedCanvasOp {
  readonly kind: "fill" | "fillRect" | "drawImage" | "stroke";
  readonly targetCanvas: HTMLCanvasElement;
  readonly fillStyle?: string | CanvasGradient | CanvasPattern;
  readonly strokeStyle?: string | CanvasGradient | CanvasPattern;
  readonly globalAlpha: number;
  readonly image?: CanvasImageSource;
  readonly imageWidth?: number;
  readonly imageHeight?: number;
}

export interface CanvasMockLimits {
  maxDimension?: number;
  maxArea?: number;
}

export interface UnderlayCanvasMockState {
  readonly recordedFills: RecordedCanvasFill[];
  readonly recordedOps: RecordedCanvasOp[];
  setLimits: (limits: CanvasMockLimits) => void;
}

export function installUnderlayCanvasMock(): UnderlayCanvasMockState {
  const recordedFills: RecordedCanvasFill[] = [];
  const recordedOps: RecordedCanvasOp[] = [];
  let limits: CanvasMockLimits = {};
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
          recordedOps.push({
            kind: "fill",
            targetCanvas: this,
            fillStyle: state.fillStyle,
            globalAlpha: state.globalAlpha,
          });
        }),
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
          recordedOps.push({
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
          recordedOps.push({
            kind: "drawImage",
            targetCanvas: this,
            globalAlpha: state.globalAlpha,
            image,
            ...dims,
          });
        }),
        stroke: vi.fn(() => {
          paintedCanvases.add(this);
          recordedOps.push({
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

  return {
    recordedFills,
    recordedOps,
    setLimits(nextLimits: CanvasMockLimits): void {
      limits = nextLimits;
    },
  };
}

export function createStageContainer(width = 800, height = 600): HTMLDivElement {
  const container = document.createElement("div");
  Object.defineProperty(container, "clientWidth", { value: width, configurable: true });
  Object.defineProperty(container, "clientHeight", { value: height, configurable: true });
  document.body.append(container);
  return container;
}

export function createTestUnderlay(overrides: Partial<CanvasUnderlay> = {}): CanvasUnderlay {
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

export function createTestCanvasConfig(overrides: Partial<CanvasConfig> = {}): CanvasConfig {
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

export function mockStageContentBounds(content: HTMLDivElement, width = 800, height = 600): void {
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

export async function flushMicrotasks(rounds = 8): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await Promise.resolve();
  }
}

export function panStage(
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

export function createRecordingUnderlayRenderer(options?: {
  pageSize?: { width: number; height: number };
  onRenderPage?: (opts: UnderlayRenderPageOptions) => Promise<void> | void;
}): {
  renderer: UnderlayRenderer;
  renderCalls: UnderlayRenderPageOptions[];
} {
  const pageSize = options?.pageSize ?? { width: 720, height: 540 };
  const renderCalls: UnderlayRenderPageOptions[] = [];
  const renderer: UnderlayRenderer = {
    open: async (): Promise<UnderlayDocument> => ({
      pageCount: 1,
      getPageSize: async () => pageSize,
      renderPage: async (opts) => {
        renderCalls.push(opts);
        await options?.onRenderPage?.(opts);
      },
      dispose: vi.fn(),
    }),
  };
  return { renderer, renderCalls };
}
