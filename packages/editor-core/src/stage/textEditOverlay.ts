import Konva from "konva";

import type { NodeInstance } from "../types/schema";
import { isSingleLineTextType, isTextNodeType, normalizeTextForNodeType } from "../utils/nodeTypes";

import type { ActiveTextEdit, NodeRenderRef, StageUiTheme } from "./types";

export interface TextEditOverlayHandle {
  isActive: () => boolean;
  getActiveNodeId: () => string | null;
  isCanonicalTargetCompatible: (node: NodeInstance) => boolean;
  refreshPosition: () => void;
  refreshTheme: () => void;
  start: (nodeId: string) => void;
  discard: () => void;
  finish: (params: { commit: boolean; emitPatch?: boolean }) => {
    pendingPatch: { id: string; text: string } | null;
  };
}

export function createTextEditOverlay(params: {
  content: HTMLDivElement;
  minTextBoxSize: number;
  defaultTextFill: string;
  getNodeRender: (nodeId: string) => NodeRenderRef | undefined;
  getNodeModel: (nodeId: string) => NodeInstance | undefined;
  getTextContent: (node: NodeInstance) => string;
  getUiTheme: () => StageUiTheme;
  onNodeTextPatch?: (payload: { id: string; text: string }) => void;
  updateCursor: () => void;
  requestWorldDraw: () => void;
  requestUiDraw: () => void;
}): TextEditOverlayHandle {
  let activeTextEdit: ActiveTextEdit | null = null;

  function isActive(): boolean {
    return activeTextEdit !== null;
  }

  function getActiveNodeId(): string | null {
    return activeTextEdit?.nodeId ?? null;
  }

  function isCanonicalTargetCompatible(node: NodeInstance): boolean {
    const edit = activeTextEdit;
    if (!edit) return false;
    if (node.id !== edit.nodeId || node.type !== edit.nodeType) return false;
    if (!isTextNodeType(node.type) || !node.visual.visible) return false;
    return params.getTextContent(node) === edit.initialText;
  }

  function refreshPosition(): void {
    if (!activeTextEdit) return;
    updateTextEditorPosition(activeTextEdit);
  }

  function applyTextareaTheme(edit: ActiveTextEdit): void {
    const theme = params.getUiTheme();
    edit.textarea.style.border = `1px solid ${theme.accent}`;
    edit.textarea.style.background = theme.overlaySurface;
    edit.textarea.style.color = theme.overlayText;
    edit.textarea.style.caretColor = theme.accent;
  }

  function refreshTheme(): void {
    if (!activeTextEdit) return;
    applyTextareaTheme(activeTextEdit);
  }

  function updateTextEditorPosition(edit: ActiveTextEdit): void {
    const stageRect = params.content.getBoundingClientRect();
    const box = edit.textNode.getClientRect({ skipStroke: true });
    const width = Math.max(params.minTextBoxSize, box.width);
    const height = Math.max(params.minTextBoxSize, box.height);
    const scale = edit.textNode.getAbsoluteScale();
    const fontSize = Math.max(10, edit.textNode.fontSize() * Math.abs(scale.y));

    edit.textarea.style.left = `${stageRect.left + box.x}px`;
    edit.textarea.style.top = `${stageRect.top + box.y}px`;
    edit.textarea.style.width = `${width}px`;
    edit.textarea.style.height = `${height}px`;
    edit.textarea.style.fontSize = `${fontSize}px`;
  }

  function finish(options: { commit: boolean; emitPatch?: boolean }): {
    pendingPatch: { id: string; text: string } | null;
  } {
    if (!activeTextEdit) return { pendingPatch: null };
    const edit = activeTextEdit;
    activeTextEdit = null;

    const nextText = normalizeTextForNodeType(edit.nodeType, edit.textarea.value);
    const pendingPatch =
      options.commit && nextText !== edit.initialText ? { id: edit.nodeId, text: nextText } : null;

    edit.teardown();
    edit.textNode.visible(true);

    if (pendingPatch) {
      edit.textNode.text(nextText);
    } else {
      edit.textNode.text(edit.initialText);
    }

    params.requestWorldDraw();
    params.requestUiDraw();
    params.updateCursor();

    if (pendingPatch && options.emitPatch !== false) params.onNodeTextPatch?.(pendingPatch);

    return { pendingPatch };
  }

  function discard(): void {
    if (!activeTextEdit) return;
    const edit = activeTextEdit;
    activeTextEdit = null;
    edit.teardown();
    params.updateCursor();
  }

  function start(nodeId: string): void {
    const render = params.getNodeRender(nodeId);
    const model = params.getNodeModel(nodeId);
    if (!render || !model || !isTextNodeType(model.type)) return;
    if (!(render.primaryShape instanceof Konva.Text)) return;

    finish({ commit: false });

    const textNode = render.primaryShape;
    const initialText = params.getTextContent(model);
    const textarea = document.createElement("textarea");
    textarea.value = initialText;
    textarea.wrap = "off";
    textarea.spellcheck = false;
    textarea.autocapitalize = "off";
    textarea.autocomplete = "off";
    textarea.style.position = "fixed";
    textarea.style.margin = "0";
    textarea.style.padding = "0";
    textarea.style.borderRadius = "4px";
    textarea.style.outline = "none";
    textarea.style.resize = "none";
    textarea.style.overflow = "hidden";
    textarea.style.fontFamily = textNode.fontFamily() || "Arial";
    textarea.style.lineHeight = String(textNode.lineHeight());
    textarea.style.textAlign = textNode.align();
    textarea.style.whiteSpace = isSingleLineTextType(model.type) ? "pre" : "pre-wrap";
    textarea.style.zIndex = "9999";

    if (isSingleLineTextType(model.type)) {
      textarea.rows = 1;
    }

    const onWindowScrollOrResize = (): void => {
      if (!activeTextEdit) return;
      if (activeTextEdit.nodeId !== nodeId) return;
      updateTextEditorPosition(activeTextEdit);
    };

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        finish({ commit: false });
        return;
      }

      if (isSingleLineTextType(model.type) && event.key === "Enter") {
        event.preventDefault();
        finish({ commit: true });
        return;
      }

      if (
        !isSingleLineTextType(model.type) &&
        event.key === "Enter" &&
        (event.metaKey || event.ctrlKey)
      ) {
        event.preventDefault();
        finish({ commit: true });
      }
    };

    const onBlur = (): void => {
      finish({ commit: true });
    };

    const teardown = (): void => {
      textarea.removeEventListener("keydown", onKeyDown);
      textarea.removeEventListener("blur", onBlur);
      window.removeEventListener("resize", onWindowScrollOrResize);
      window.removeEventListener("scroll", onWindowScrollOrResize, true);
      textarea.remove();
    };

    textNode.visible(false);
    document.body.append(textarea);

    const edit: ActiveTextEdit = {
      nodeId,
      nodeType: model.type,
      textNode,
      textarea,
      initialText,
      teardown,
    };

    activeTextEdit = edit;
    applyTextareaTheme(edit);
    updateTextEditorPosition(edit);

    textarea.addEventListener("keydown", onKeyDown);
    textarea.addEventListener("blur", onBlur);
    window.addEventListener("resize", onWindowScrollOrResize);
    window.addEventListener("scroll", onWindowScrollOrResize, true);

    textarea.focus();
    textarea.select();
    params.requestWorldDraw();
    params.updateCursor();
  }

  return {
    isActive,
    getActiveNodeId,
    isCanonicalTargetCompatible,
    refreshPosition,
    refreshTheme,
    start,
    discard,
    finish,
  };
}
