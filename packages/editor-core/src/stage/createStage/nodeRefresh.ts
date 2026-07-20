import type { NodeInstance } from "../../types/schema";
import { EditorTool, type EditorTool as EditorToolValue } from "../../types/interaction";

import type { NodeTreeHandle } from "./nodeTree";
import type { PipeDraftHandle } from "./pipeDraft";
import type { PipeEditHandle } from "./pipeEdit";
import type { RuntimeDisplayHandle } from "./runtimeDisplay";
import type { SelectionHandle } from "./selection";

export interface NodeRefreshHandle {
  setNodes: (nodes: NodeInstance[]) => void;
  refreshMaterialDependentNodes: () => void;
}

export function createNodeRefresh(params: {
  getTool: () => EditorToolValue;
  isStageDestroyed: () => boolean;
  nodeTree: NodeTreeHandle;
  pipeDraft: PipeDraftHandle;
  getPipeEdit: () => PipeEditHandle | null;
  selection: SelectionHandle;
  runtimeDisplay: RuntimeDisplayHandle;
  requestWorldDraw: () => void;
  discardSpatialPreviews: () => void;
  discardRenderBoundPreviews: () => void;
}): NodeRefreshHandle {
  let nodesState: NodeInstance[] = [];

  function prepareNodeTreeRefresh(kind: "nodes" | "material"): void {
    if (kind === "material") params.discardRenderBoundPreviews();
    else params.discardSpatialPreviews();
    if (params.getTool() === EditorTool.DRAW_PIPE) params.pipeDraft.markReferenceDirty();
  }

  function finishNodeTreeRefresh(): void {
    params.nodeTree.reconcileActiveTextEdit();
    params.selection.applySelection(params.selection.getSelectedNodeIds());
    params.selection.applyTransformerForSelection();
    params.getPipeEdit()?.syncHandles();
    params.runtimeDisplay.refreshBindingTexts();
    params.runtimeDisplay.syncPipeFlowState();
    params.runtimeDisplay.syncRuntimeNodeStyles();
    params.requestWorldDraw();
  }

  function setNodes(nodes: NodeInstance[]): void {
    nodesState = [...nodes];
    prepareNodeTreeRefresh("nodes");
    params.nodeTree.setNodes(nodes);
    finishNodeTreeRefresh();
  }

  function refreshMaterialDependentNodes(): void {
    if (params.isStageDestroyed()) return;

    prepareNodeTreeRefresh("material");
    params.nodeTree.rebuildAllNodes(nodesState);
    finishNodeTreeRefresh();
  }

  return { setNodes, refreshMaterialDependentNodes };
}
