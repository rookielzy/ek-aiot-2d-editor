import type { UnderlaySize } from "../geometry/canvasUnderlay";

/** 底图渲染端口区分的四类失败原因。 */
export const UnderlayRendererErrorCode = {
  PASSWORD_REQUIRED: "password-required",
  CORRUPTED: "corrupted",
  NOT_PDF: "not-pdf",
  LOAD_FAILED: "load-failed",
} as const;

export type UnderlayRendererErrorCode =
  (typeof UnderlayRendererErrorCode)[keyof typeof UnderlayRendererErrorCode];

const UNDERLAY_RENDERER_ERROR_CODES = new Set<string>(Object.values(UnderlayRendererErrorCode));

/** 底图渲染端口抛出的结构化错误。 */
export class UnderlayRendererError extends Error {
  readonly code: UnderlayRendererErrorCode;
  readonly cause?: unknown;

  constructor(code: UnderlayRendererErrorCode, message?: string, options?: { cause?: unknown }) {
    super(message ?? code);
    this.name = "UnderlayRendererError";
    this.code = code;
    if (options && "cause" in options) {
      this.cause = options.cause;
    }
  }
}

export function isUnderlayRendererError(value: unknown): value is UnderlayRendererError {
  if (value instanceof UnderlayRendererError) return true;
  if (!(value instanceof Error) || value.name !== "UnderlayRendererError" || !("code" in value)) {
    return false;
  }
  const code = (value as { code?: unknown }).code;
  return typeof code === "string" && UNDERLAY_RENDERER_ERROR_CODES.has(code);
}

/** 底图打开输入：URL/dataURL 字符串或二进制数据。 */
export type UnderlaySource = string | ArrayBuffer | Uint8Array;

/** 宿主可选的底图引用解析函数（ADR-0076）。 */
export type ResolveUnderlaySrc = (src: string) => Promise<string | ArrayBuffer>;

/** 宿主可选底图上传函数的返回值（ADR-0076）。 */
export interface UploadUnderlayResult {
  readonly src: string;
}

/** 宿主可选的底图文件上传函数（ADR-0076）。 */
export type UploadUnderlay = (file: File) => Promise<UploadUnderlayResult>;

export interface UnderlayOpenOptions {
  readonly signal?: AbortSignal;
}

/** 旋转后页面坐标系（单位 pt，左上角为原点）中的渲染区域。 */
export interface UnderlayRenderRegion {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface UnderlayRenderPageOptions {
  /** 从 1 开始的页码。 */
  readonly page: number;
  /** 目标绘制 canvas。 */
  readonly canvas: HTMLCanvasElement;
  /** 像素与 PDF pt 的缩放比（canvas px / pt）。 */
  readonly scale: number;
  /** 可选页面局部区域（pt）；省略时渲染整页。 */
  readonly region?: UnderlayRenderRegion;
  /** 可选取消信号，取消后不应继续写入目标 canvas。 */
  readonly signal?: AbortSignal;
}

/** 已打开的底图文档句柄。 */
export interface UnderlayDocument {
  readonly pageCount: number;
  /** 读取指定页（1-based）应用页面旋转后的 CropBox 尺寸（pt）。 */
  getPageSize: (page: number) => Promise<UnderlaySize>;
  /** 按指定缩放和页面区域将指定页渲染到目标 canvas。 */
  renderPage: (options: UnderlayRenderPageOptions) => Promise<void>;
  /** 释放文档及相关 worker 资源；重复调用必须安全。 */
  dispose: () => Promise<void> | void;
}

/** 框架无关的底图渲染端口（ADR-0074）。 */
export interface UnderlayRenderer {
  open: (source: UnderlaySource, options?: UnderlayOpenOptions) => Promise<UnderlayDocument>;
}
