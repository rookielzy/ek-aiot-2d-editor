export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends readonly (infer U)[]
    ? readonly U[]
    : T[K] extends object
      ? DeepPartial<T[K]>
      : T[K];
};

export interface ReactEditorMessages {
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
    pngRatio: string;
    drawPipeHint: string;
    editPipeHint: string;
  };
  feedback: {
    importFailedPrefix: string;
    importOverwriteConfirm: string;
    importSuccess: string;
    exportJsonSuccess: string;
    exportPngSuccess: string;
    exportPngFailedFallback: string;
    exportPngUnknownDetail: string;
    readFileFailedFallback: string;
    canvasNotReady: string;
  };
}

export const DEFAULT_REACT_EDITOR_MESSAGES: ReactEditorMessages = {
  shell: {
    brand: "2D Editor",
    nodesCount: "图元",
  },
  toolbar: {
    select: "选择",
    pipeDraw: "管道",
    pipeEdit: "编辑",
    undo: "撤销",
    redo: "重做",
    copy: "复制",
    paste: "粘贴",
    delete: "删除",
    zoomIn: "放大",
    zoomOut: "缩小",
    resetView: "重置视角",
    fitToWorld: "适配画布",
    importJson: "导入 JSON",
    exportJson: "导出 JSON",
    exportPng: "导出 PNG",
    pngRatio: "PNG 倍率",
    drawPipeHint: "Enter/双击完成 / Esc 取消 / Shift：临时自由",
    editPipeHint: "正交默认 / Shift 临时自由 / 双击线段插点 / 双击点删点 / Esc 回到选择",
  },
  feedback: {
    importFailedPrefix: "导入失败",
    importOverwriteConfirm: "导入会覆盖当前画布与节点，是否继续？",
    importSuccess: "导入成功",
    exportJsonSuccess: "已导出 JSON",
    exportPngSuccess: "已导出 PNG",
    exportPngFailedFallback: "导出失败",
    exportPngUnknownDetail: "发生未知导出错误",
    readFileFailedFallback: "无法读取文件",
    canvasNotReady: "画布未就绪",
  },
};

export function resolveReactEditorMessages(
  override: DeepPartial<ReactEditorMessages> | undefined,
): ReactEditorMessages {
  if (!override) return DEFAULT_REACT_EDITOR_MESSAGES;

  return {
    shell: {
      ...DEFAULT_REACT_EDITOR_MESSAGES.shell,
      ...override.shell,
    },
    toolbar: {
      ...DEFAULT_REACT_EDITOR_MESSAGES.toolbar,
      ...override.toolbar,
    },
    feedback: {
      ...DEFAULT_REACT_EDITOR_MESSAGES.feedback,
      ...override.feedback,
    },
  };
}
