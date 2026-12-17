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
  requestSelectionChange: (selectedNodeIds: string[]) => boolean;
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
  onBeforeSelectionChange: (options: { preserveInputGesture: boolean }) => void;
  isAlive: () => boolean;
  getLifecycleGeneration: () => number;
  hasSelectedBinding?: () => boolean;
  onSelectionApplied?: (selectedNodeIds: readonly string[]) => void;
}): SelectionHandle {
  let selectedNodeIds: string[] = [];
  let selectionGeneration = 0;
  let activeSelectionRequest: {
    targetIds: string[];
    acceptedEchoGeneration: number | null;
    invalidated: boolean;
  } | null = null;

  function normalizeSelection(ids: readonly string[]): string[] {
    return [...new Set(ids)];
  }

  function hasSameIdSet(left: readonly string[], right: readonly string[]): boolean {
    if (left.length !== right.length) return false;
    const rightIds = new Set(right);
    return left.every((id) => rightIds.has(id));
  }

  function hasSameSelectionSet(ids: readonly string[]): boolean {
    return hasSameIdSet(ids, selectedNodeIds);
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
    params.onSelectionApplied?.(nextSelectedNodeIds);
    params.worldLayer.batchDraw();
  }

  function detachTransformer(): void {
    if (params.transformer.nodes().length === 0 && !params.transformer.visible()) return;
    params.transformer.nodes([]);
    params.transformer.visible(false);
    params.uiLayer.batchDraw();
  }

  function applyTransformerForSelection(): void {
    if (!isEditMode() || params.hasSelectedBinding?.()) {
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
    if (renderType === "pipe_path" || model.type === "connection_route") {
      detachTransformer();
      return;
    }

    params.transformer.keepRatio(shouldKeepRatioForRenderType(renderType));
    params.transformer.nodes([render.group]);
    params.transformer.visible(true);
    params.transformer.forceUpdate();
    params.uiLayer.batchDraw();
  }

  function setSelectionInternal(
    nextSelectedNodeIds: string[],
    options: { preserveInputGesture: boolean },
  ): boolean {
    const normalizedIds = normalizeSelection(nextSelectedNodeIds);
    if (hasSameSelectionSet(normalizedIds)) return true;

    const activeRequest = activeSelectionRequest;
    const isExpectedEcho =
      activeRequest !== null &&
      !activeRequest.invalidated &&
      activeRequest.acceptedEchoGeneration === null &&
      hasSameIdSet(normalizedIds, activeRequest.targetIds);
    if (activeRequest && !isExpectedEcho) activeRequest.invalidated = true;

    const generationBeforeCancel = selectionGeneration;
    const lifecycleGeneration = params.getLifecycleGeneration();
    params.onBeforeSelectionChange({
      preserveInputGesture: options.preserveInputGesture || isExpectedEcho,
    });
    if (
      !params.isAlive() ||
      params.getLifecycleGeneration() !== lifecycleGeneration ||
      selectionGeneration !== generationBeforeCancel
    ) {
      if (activeRequest) activeRequest.invalidated = true;
      return false;
    }

    selectionGeneration += 1;
    selectedNodeIds = normalizedIds;
    if (isExpectedEcho && activeRequest) {
      activeRequest.acceptedEchoGeneration = selectionGeneration;
    }
    applySelection(selectedNodeIds);
    applyTransformerForSelection();
    params.syncPipeEditHandles();
    return true;
  }

  function setSelection(nextSelectedNodeIds: string[]): void {
    setSelectionInternal(nextSelectedNodeIds, { preserveInputGesture: false });
  }

  function requestSelectionChange(nextSelectedNodeIds: string[]): boolean {
    if (!params.isAlive() || !isEditMode()) return false;
    if (
      params.getTool() === EditorTool.DRAW_PIPE ||
      params.getTool() === EditorTool.CONNECT_TOPOLOGY
    ) {
      return false;
    }
    const normalizedIds = normalizeSelection(nextSelectedNodeIds);
    if (hasSameSelectionSet(normalizedIds)) return true;

    const lifecycleGeneration = params.getLifecycleGeneration();
    const generationBeforeRequest = selectionGeneration;
    const modeBeforeRequest = params.getMode();
    const toolBeforeRequest = params.getTool();
    const request = {
      targetIds: normalizedIds,
      acceptedEchoGeneration: null,
      invalidated: false,
    };
    activeSelectionRequest = request;
    try {
      params.onSelectionChange?.([...normalizedIds]);
    } finally {
      if (activeSelectionRequest === request) activeSelectionRequest = null;
    }

    if (
      !params.isAlive() ||
      params.getLifecycleGeneration() !== lifecycleGeneration ||
      params.getMode() !== modeBeforeRequest ||
      params.getTool() !== toolBeforeRequest ||
      request.invalidated
    ) {
      return false;
    }
    if (request.acceptedEchoGeneration !== null) {
      return (
        selectionGeneration === request.acceptedEchoGeneration && hasSameSelectionSet(normalizedIds)
      );
    }
    if (selectionGeneration !== generationBeforeRequest) return false;
    return setSelectionInternal(normalizedIds, { preserveInputGesture: true });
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
