export const EditorMode = {
  EDIT: "edit",
  PREVIEW: "preview",
  DISPLAY: "display",
} as const;

export type EditorMode = (typeof EditorMode)[keyof typeof EditorMode];

export const EditorLayout = {
  FULL: "full",
  CANVAS_ONLY: "canvas-only",
} as const;

export type EditorLayout = (typeof EditorLayout)[keyof typeof EditorLayout];

export interface SnappingConfig {
  enabled: boolean;
  thresholdPx: number;
}
