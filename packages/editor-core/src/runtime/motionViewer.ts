import { EditorMode } from "../types/interaction";
import type {
  MotionPreference,
  MotionViewer,
  MotionMetrics,
} from "../stage/createStage/publicTypes";

export const VIEWER_LABELS = {
  "zh-CN": {
    title: "观看控制",
    quality: "播放画质",
    auto: "自动",
    high: "高质量",
    balanced: "均衡",
    performance: "性能优先",
    transitions: "仅过渡",
    slow: "连续慢帧",
    zoom: "低缩放",
    hidden: "后台",
    offscreen: "屏外",
    manual: "手动",
    active: "活动",
    interval: "帧间隔",
    latency: "更新延迟",
    target: "播放范围",
    all: "整张画布",
    pause: "暂停",
    resume: "继续",
    mode: "运动偏好",
    full: "完整",
    reduced: "减少运动",
    static: "静态",
    rate: "视觉倍率",
    source: "输入来源",
    none: "不接入实时",
    live: "只读实时",
    system: "系统已减少运动",
  },
  "en-US": {
    title: "Playback",
    quality: "Playback quality",
    auto: "Auto",
    high: "High",
    balanced: "Balanced",
    performance: "Performance",
    transitions: "Transitions only",
    slow: "Slow frames",
    zoom: "Zoomed out",
    hidden: "Hidden",
    offscreen: "Offscreen",
    manual: "Manual",
    active: "Active",
    interval: "Frame interval",
    latency: "Update latency",
    target: "Playback scope",
    all: "Canvas",
    pause: "Pause",
    resume: "Resume",
    mode: "Motion preference",
    full: "Full",
    reduced: "Reduced",
    static: "Static",
    rate: "Visual rate",
    source: "Input source",
    none: "No live input",
    live: "Live (read-only)",
    system: "System reduced motion",
  },
};

const emptyPreference: MotionPreference = Object.freeze({});
export function viewerPreference(viewer: MotionViewer, id: string): MotionPreference {
  if (!id) return viewer;
  return viewer.objects && Object.prototype.hasOwnProperty.call(viewer.objects, id)
    ? (viewer.objects[id] ?? emptyPreference)
    : emptyPreference;
}

export function changeViewer(
  viewer: MotionViewer,
  id: string,
  patch: MotionPreference,
): MotionViewer {
  if (!id) return { ...viewer, ...patch };
  return {
    ...viewer,
    objects: { ...viewer.objects, [id]: { ...viewerPreference(viewer, id), ...patch } },
  };
}

export function usesLiveInput(mode: EditorMode, source: MotionViewer["previewSource"]) {
  return mode === EditorMode.DISPLAY || (mode === EditorMode.PREVIEW && source === "live");
}

export const MOTION_QUALITIES = ["auto", "high", "balanced", "performance", "static"] as const;

export type ViewerMotionStatus = "full" | "reduced" | "static";

export function resolveViewerMotionStatus(
  viewer: MotionViewer,
  preference: MotionPreference,
  systemReducedMotion: boolean,
): ViewerMotionStatus {
  if (viewer.quality === "static" || viewer.mode === "static" || preference.mode === "static") {
    return "static";
  }
  if (systemReducedMotion || viewer.mode === "reduced" || preference.mode === "reduced") {
    return "reduced";
  }
  return "full";
}

export interface ViewerMetricsView {
  level: MotionMetrics["level"];
  levelLabel: string;
  reason: MotionMetrics["reason"];
  reasonLabel: string | null;
  activeCount: number;
  fps: number | null;
  frameIntervalText: string;
  updateLatencyText: string;
  degraded: boolean;
}

export function buildViewerMetricsView(
  labels: (typeof VIEWER_LABELS)["en-US"],
  metrics?: MotionMetrics,
): ViewerMetricsView | null {
  if (!metrics) return null;
  const formatMs = (value: number | null) => (value === null ? "—" : `${value.toFixed(1)} ms`);
  const fps =
    metrics.frameIntervalMs !== null &&
    Number.isFinite(metrics.frameIntervalMs) &&
    metrics.frameIntervalMs > 0
      ? Math.round(1000 / metrics.frameIntervalMs)
      : null;
  return {
    level: metrics.level,
    levelLabel: labels[metrics.level],
    reason: metrics.reason,
    reasonLabel: metrics.reason ? labels[metrics.reason] : null,
    activeCount: metrics.activeCount,
    fps,
    frameIntervalText: formatMs(metrics.frameIntervalMs),
    updateLatencyText: formatMs(metrics.updateLatencyMs),
    degraded: metrics.reason !== null && metrics.reason !== "manual",
  };
}

export function formatMotionMetrics(
  labels: (typeof VIEWER_LABELS)["en-US"],
  metrics?: MotionMetrics,
) {
  if (!metrics) return "";
  const ms = (value: number | null) => (value === null ? "—" : value.toFixed(1) + " ms");
  const { level, reason, activeCount, frameIntervalMs, updateLatencyMs } = metrics;
  return [
    labels[level],
    reason && labels[reason],
    labels.active + " " + activeCount,
    labels.interval + " " + ms(frameIntervalMs),
    labels.latency + " " + ms(updateLatencyMs),
  ]
    .filter(Boolean)
    .join(" · ");
}
