import Konva from "konva";

import type { MaterialRenderType, NodeInstance } from "../../types/schema";
import {
  EditorMode,
  EditorTool,
  type EditorMode as EditorModeValue,
  type EditorTool as EditorToolValue,
} from "../../types/interaction";
import { shouldKeepRatioForRenderType } from "../../utils/render";

import type { NodeRenderRef } from "../types";

export interface SelectionHandle {
  getSelectedNodeIds: () => string[];
  setSelection: (selectedNodeIds: string[]) => void;
  requestSelectionChange: (selectedNodeIds: string[]) => void;
  applySelection: (selectedNodeIds: string[]) => void;
  detachTransformer: () => void;
  applyTransformerForSelection: () => void;
}

export function createSelection(params: {
  getMode: () => EditorModeValue;
  getTool: () => EditorToolValue;
  nodeIdToRender: Map<string, NodeRenderRef>;
  nodeIdToNode: Map<string, NodeInstance>;
  transformer: Konva.Transformer;
  uiLayer: Konva.Layer;
  worldLayer: Konva.Layer;
  resolveRenderTypeForNodeType: (nodeType: string) => MaterialRenderType | null;
  onSelectionChange?: (selectedNodeIds: string[]) => void;
  syncPipeEditHandles: () => void;
  onBeforeSelectionChange: () => void;
}): SelectionHandle {
  let selectedNodeIds: string[] = [];
  let selectionGeneration = 0;

  function normalizeSelection(ids: readonly string[]): string[] {
    return [...new Set(ids)];
  }

  function hasSameSelectionSet(ids: readonly string[]): boolean {
    if (ids.length !== selectedNodeIds.length) return false;
    const currentIds = new Set(selectedNodeIds);
    return ids.every((id) => currentIds.has(id));
  }

  function isEditMode(): boolean {
    return params.getMode() === EditorMode.EDIT;
  }

  function getSelectedNodeIds(): string[] {
    return [...selectedNodeIds];
  }

  function applySelection(nextSelectedNodeIds: string[]): void {
    const set = new Set(nextSelectedNodeIds);
    for (const [id, render] of params.nodeIdToRender) {
      const selected = set.has(id);
      render.selectionOutline.visible(selected);
    }
    params.worldLayer.batchDraw();
  }

  function detachTransformer(): void {
    if (params.transformer.nodes().length === 0 && !params.transformer.visible()) return;
    params.transformer.nodes([]);
    params.transformer.visible(false);
    params.uiLayer.batchDraw();
  }

  function applyTransformerForSelection(): void {
    if (!isEditMode()) {
      detachTransformer();
      return;
    }

    if (selectedNodeIds.length !== 1) {
      detachTransformer();
      return;
    }

    const id = selectedNodeIds[0];
    if (!id) {
      detachTransformer();
      return;
    }

    const render = params.nodeIdToRender.get(id);
    const model = params.nodeIdToNode.get(id);
    if (!render || !model) {
      detachTransformer();
      return;
    }

    if (!model.visual.visible) {
      detachTransformer();
      return;
    }

    const renderType = params.resolveRenderTypeForNodeType(model.type);
    if (renderType === "pipe_path") {
      detachTransformer();
      return;
    }

    params.transformer.keepRatio(shouldKeepRatioForRenderType(renderType));
    params.transformer.nodes([render.group]);
    params.transformer.visible(true);
    params.transformer.forceUpdate();
    params.uiLayer.batchDraw();
  }

  function setSelection(nextSelectedNodeIds: string[]): void {
    const normalizedIds = normalizeSelection(nextSelectedNodeIds);
    if (hasSameSelectionSet(normalizedIds)) return;

    const generationBeforeCancel = selectionGeneration;
    params.onBeforeSelectionChange();
    if (selectionGeneration !== generationBeforeCancel) return;

    selectionGeneration += 1;
    selectedNodeIds = normalizedIds;
    applySelection(selectedNodeIds);
    applyTransformerForSelection();
    params.syncPipeEditHandles();
  }

  function requestSelectionChange(nextSelectedNodeIds: string[]): void {
    if (!isEditMode()) return;
    if (params.getTool() === EditorTool.DRAW_PIPE) return;
    const normalizedIds = normalizeSelection(nextSelectedNodeIds);
    if (hasSameSelectionSet(normalizedIds)) return;

    const generationBeforeRequest = selectionGeneration;
    params.onSelectionChange?.([...normalizedIds]);
    if (selectionGeneration !== generationBeforeRequest) return;
    setSelection(normalizedIds);
  }

  return {
    getSelectedNodeIds,
    setSelection,
    requestSelectionChange,
    applySelection,
    detachTransformer,
    applyTransformerForSelection,
  };
}
