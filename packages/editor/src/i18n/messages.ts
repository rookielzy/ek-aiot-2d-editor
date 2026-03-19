import {
  EditorLocale,
  type DeepPartial,
  type EditorLocale as EditorLocaleValue,
  type EditorMessages,
} from "../types/ui";

export const ZH_CN_MESSAGES: EditorMessages = {
  shell: {
    brand: "2D Editor",
    nodesCount: "Nodes",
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
  },
  materials: {
    title: "物料",
  },
  sidebar: {
    title: "属性",
    emptySelection: "请选择一个图元",
  },
  feedback: {
    importFailedPrefix: "导入失败",
    importOverwriteConfirm: "导入会覆盖当前画布与节点，是否继续？",
    importSuccess: "导入成功",
    exportJsonSuccess: "已导出 JSON",
    exportPngSuccess: "已导出 PNG",
    exportPngFailedFallback: "导出失败",
    readFileFailedFallback: "无法读取文件",
    canvasNotReady: "画布未就绪",
  },
  defaults: {
    pipeName: "管道",
    newBindingName: "新测点",
    textSingleFallback: "单行文本",
    textMultiFallback: "多行文本\n双击编辑",
  },
};

export const EN_US_MESSAGES: EditorMessages = {
  shell: {
    brand: "2D Editor",
    nodesCount: "Nodes",
  },
  toolbar: {
    select: "Select",
    pipeDraw: "Pipe",
    pipeEdit: "Edit",
    undo: "Undo",
    redo: "Redo",
    copy: "Copy",
    paste: "Paste",
    delete: "Delete",
    zoomIn: "Zoom In",
    zoomOut: "Zoom Out",
    resetView: "Reset View",
    fitToWorld: "Fit to World",
    importJson: "Import JSON",
    exportJson: "Export JSON",
    exportPng: "Export PNG",
  },
  materials: {
    title: "Materials",
  },
  sidebar: {
    title: "Properties",
    emptySelection: "Select a node",
  },
  feedback: {
    importFailedPrefix: "Import failed",
    importOverwriteConfirm: "Import will overwrite the current canvas and nodes. Continue?",
    importSuccess: "Import succeeded",
    exportJsonSuccess: "JSON exported",
    exportPngSuccess: "PNG exported",
    exportPngFailedFallback: "Export failed",
    readFileFailedFallback: "Unable to read file",
    canvasNotReady: "Canvas is not ready",
  },
  defaults: {
    pipeName: "Pipe",
    newBindingName: "New Binding",
    textSingleFallback: "Single-line Text",
    textMultiFallback: "Multiline Text\nDouble-click to edit",
  },
};

function getBuiltinEditorMessages(locale: EditorLocaleValue): EditorMessages {
  return locale === EditorLocale.EN_US ? EN_US_MESSAGES : ZH_CN_MESSAGES;
}

export function resolveEditorMessages(
  locale: EditorLocaleValue,
  override: DeepPartial<EditorMessages>,
): EditorMessages {
  const base = getBuiltinEditorMessages(locale);
  const shell = override.shell;
  const toolbar = override.toolbar;
  const materials = override.materials;
  const sidebar = override.sidebar;
  const feedback = override.feedback;
  const defaults = override.defaults;

  return {
    shell: {
      brand: shell?.brand ?? base.shell.brand,
      nodesCount: shell?.nodesCount ?? base.shell.nodesCount,
    },
    toolbar: {
      select: toolbar?.select ?? base.toolbar.select,
      pipeDraw: toolbar?.pipeDraw ?? base.toolbar.pipeDraw,
      pipeEdit: toolbar?.pipeEdit ?? base.toolbar.pipeEdit,
      undo: toolbar?.undo ?? base.toolbar.undo,
      redo: toolbar?.redo ?? base.toolbar.redo,
      copy: toolbar?.copy ?? base.toolbar.copy,
      paste: toolbar?.paste ?? base.toolbar.paste,
      delete: toolbar?.delete ?? base.toolbar.delete,
      zoomIn: toolbar?.zoomIn ?? base.toolbar.zoomIn,
      zoomOut: toolbar?.zoomOut ?? base.toolbar.zoomOut,
      resetView: toolbar?.resetView ?? base.toolbar.resetView,
      fitToWorld: toolbar?.fitToWorld ?? base.toolbar.fitToWorld,
      importJson: toolbar?.importJson ?? base.toolbar.importJson,
      exportJson: toolbar?.exportJson ?? base.toolbar.exportJson,
      exportPng: toolbar?.exportPng ?? base.toolbar.exportPng,
    },
    materials: {
      title: materials?.title ?? base.materials.title,
    },
    sidebar: {
      title: sidebar?.title ?? base.sidebar.title,
      emptySelection: sidebar?.emptySelection ?? base.sidebar.emptySelection,
    },
    feedback: {
      importFailedPrefix: feedback?.importFailedPrefix ?? base.feedback.importFailedPrefix,
      importOverwriteConfirm:
        feedback?.importOverwriteConfirm ?? base.feedback.importOverwriteConfirm,
      importSuccess: feedback?.importSuccess ?? base.feedback.importSuccess,
      exportJsonSuccess: feedback?.exportJsonSuccess ?? base.feedback.exportJsonSuccess,
      exportPngSuccess: feedback?.exportPngSuccess ?? base.feedback.exportPngSuccess,
      exportPngFailedFallback:
        feedback?.exportPngFailedFallback ?? base.feedback.exportPngFailedFallback,
      readFileFailedFallback:
        feedback?.readFileFailedFallback ?? base.feedback.readFileFailedFallback,
      canvasNotReady: feedback?.canvasNotReady ?? base.feedback.canvasNotReady,
    },
    defaults: {
      pipeName: defaults?.pipeName ?? base.defaults.pipeName,
      newBindingName: defaults?.newBindingName ?? base.defaults.newBindingName,
      textSingleFallback: defaults?.textSingleFallback ?? base.defaults.textSingleFallback,
      textMultiFallback: defaults?.textMultiFallback ?? base.defaults.textMultiFallback,
    },
  };
}
