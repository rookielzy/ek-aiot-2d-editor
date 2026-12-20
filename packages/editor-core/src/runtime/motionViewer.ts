import { EditorMode } from "../types/interaction";
import type { MotionPreference, MotionViewer } from "../stage/createStage/publicTypes";

export const VIEWER_LABELS = {
  "zh-CN": {
    title: "观看控制",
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
