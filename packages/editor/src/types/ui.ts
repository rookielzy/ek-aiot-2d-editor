export const EditorThemeMode = {
  LIGHT: "light",
  DARK: "dark",
  SYSTEM: "system",
} as const;

export type EditorThemeMode = (typeof EditorThemeMode)[keyof typeof EditorThemeMode];

export type ResolvedEditorTheme = Exclude<EditorThemeMode, "system">;

export const EditorLocale = {
  ZH_CN: "zh-CN",
  EN_US: "en-US",
} as const;

export type EditorLocale = (typeof EditorLocale)[keyof typeof EditorLocale];

export const MaterialMergeStrategy = {
  APPEND: "append",
  REPLACE: "replace",
} as const;

export type MaterialMergeStrategy =
  (typeof MaterialMergeStrategy)[keyof typeof MaterialMergeStrategy];

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends readonly (infer U)[]
    ? readonly U[]
    : T[K] extends object
      ? DeepPartial<T[K]>
      : T[K];
};

export interface EditorMessages {
  shell: {
    brand: string;
    nodesCount: string;
  };
  toolbar: {
    select: string;
    pipeDraw: string;
    pipeEdit: string;
    undo: string;
    redo: string;
    copy: string;
    paste: string;
    delete: string;
    zoomIn: string;
    zoomOut: string;
    resetView: string;
    fitToWorld: string;
    importJson: string;
    exportJson: string;
    exportPng: string;
  };
  materials: {
    title: string;
  };
  sidebar: {
    title: string;
    emptySelection: string;
  };
  feedback: {
    importFailedPrefix: string;
    importOverwriteConfirm: string;
    importSuccess: string;
    exportJsonSuccess: string;
    exportPngSuccess: string;
    exportPngFailedFallback: string;
    readFileFailedFallback: string;
    canvasNotReady: string;
  };
  defaults: {
    pipeName: string;
    newBindingName: string;
    textSingleFallback: string;
    textMultiFallback: string;
  };
}
