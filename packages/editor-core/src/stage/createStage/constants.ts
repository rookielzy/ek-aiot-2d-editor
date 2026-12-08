import type { StageUiMessages, StageUiTheme, StageUnderlayUiMessages } from "../types";

export const MIN_ZOOM_SCALE = 0.1;
export const MAX_ZOOM_SCALE = 5;
export const ZOOM_SCALE_BY = 1.05;
export const DEFAULT_POLYGON_SIDES = 6;
export const DEFAULT_TEXT_FONT_SIZE = 22;
export const DEFAULT_TEXT_FILL = "#0f172a";
export const MIN_TEXT_BOX_SIZE = 24;
export const DEFAULT_SNAPPING_THRESHOLD_PX = 6;
export const PIPE_FLOW_OVERLAY_DASH = [14, 10];
export const PIPE_FLOW_OVERLAY_COLOR = "#22c55e";
export const PIPE_FLOW_OVERLAY_OPACITY = 0.9;

export const TRANSPARENT_FILL = "rgba(0,0,0,0)";

export const DEFAULT_STAGE_UI_THEME: StageUiTheme = {
  accent: "#2563eb",
  accentSoftFill: "rgba(37, 99, 235, 0.12)",
  borderMuted: "#94a3b8",
  overlaySurface: "#ffffff",
  overlayText: "#0f172a",
  placeholderFill: "#f1f5f9",
  warning: "#d97706",
  worldBoundsStroke: "#94a3b8",
};

export const DEFAULT_STAGE_UNDERLAY_UI_MESSAGES: StageUnderlayUiMessages = {
  loading: "底图加载中...",
  rendererUnavailable: "未配置 PDF 底图渲染器",
  passwordRequired: "底图受密码保护，无法加载",
  corrupted: "底图文件已损坏，无法加载",
  notPdf: "底图文件不是有效的 PDF",
  loadFailed: "底图加载失败",
};

export const DEFAULT_STAGE_UI_MESSAGES: StageUiMessages = {
  textSingleFallback: "单行文本",
  textMultiFallback: "多行文本\n双击编辑",
  materialWarning: {
    title: "物料缺失",
    typePrefix: "type",
  },
  exportPng: {
    blobFailed: "无法生成图片（可能跨域资源导致画布被污染）",
    invalidCanvasSize: "画布尺寸非法",
    canvasTooLarge: "画布过大或倍率过高",
    corsRequired: "图片包含跨域资源，需配置 CORS",
    unknownDetail: "发生未知导出错误",
    underlayRenderFailed: "底图渲染失败",
  },
  underlay: { ...DEFAULT_STAGE_UNDERLAY_UI_MESSAGES },
};
