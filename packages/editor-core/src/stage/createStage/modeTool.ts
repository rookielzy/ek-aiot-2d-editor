import type { PipePoint } from "../../types/schema";
import {
  EditorMode,
  EditorTool,
  type EditorMode as EditorModeValue,
  type EditorTool as EditorToolValue,
} from "../../types/interaction";

import type { InputHandle } from "./input";
import type { PipeDraftHandle } from "./pipeDraft";
import type { PipeEditHandle } from "./pipeEdit";
import type { RuntimeDisplayHandle } from "./runtimeDisplay";
import type { SelectionHandle } from "./selection";
import type { TopologyConnectionDraftHandle } from "./topologyConnectionDraft";

export interface ModeToolHandle {
  getMode: () => EditorModeValue;
  getTool: () => EditorToolValue;
  isEditMode: () => boolean;
  setMode: (mode: EditorModeValue) => void;
  setTool: (tool: EditorToolValue) => void;
  requestToolChange: (tool: EditorToolValue) => boolean;
  attach: (deps: {
    selection: SelectionHandle;
    pipeDraft: PipeDraftHandle;
    getPipeEdit: () => PipeEditHandle | null;
    runtimeDisplay: RuntimeDisplayHandle;
    worldLayerBatchDraw: () => void;
    uiLayerBatchDraw: () => void;
    getInput: () => InputHandle | null;
    restorePreviewsForContextChange: () => void;
    topologyConnectionDraft?: TopologyConnectionDraftHandle;
  }) => void;
}

export function createModeTool(params: {
  initialMode: EditorModeValue;
  initialTool: EditorToolValue;
  onToolRequest?: (tool: EditorToolValue) => void;
  onPipeDrawCommit?: (payload: { pointsWorld: PipePoint[] }) => void;
  isAlive: () => boolean;
  getLifecycleGeneration: () => number;
}): ModeToolHandle {
  let mode: EditorModeValue = params.initialMode;
  let tool: EditorToolValue = params.initialTool;
  let contextGeneration = 0;
  let activeToolRequest: {
    targetTool: EditorToolValue;
    acceptedEcho: boolean;
    invalidated: boolean;
  } | null = null;

  let deps: {
    selection: SelectionHandle;
    pipeDraft: PipeDraftHandle;
    getPipeEdit: () => PipeEditHandle | null;
    runtimeDisplay: RuntimeDisplayHandle;
    worldLayerBatchDraw: () => void;
    uiLayerBatchDraw: () => void;
    getInput: () => InputHandle | null;
    restorePreviewsForContextChange: () => void;
    topologyConnectionDraft?: TopologyConnectionDraftHandle;
  } | null = null;

  function getMode(): EditorModeValue {
    return mode;
  }

  function getTool(): EditorToolValue {
    return tool;
  }

  function isEditMode(): boolean {
    return mode === EditorMode.EDIT;
  }

  function setMode(nextMode: EditorModeValue): void {
    if (nextMode === mode) return;
    if (activeToolRequest) activeToolRequest.invalidated = true;
    contextGeneration += 1;
    if (!deps) {
      mode = nextMode;
      return;
    }

    deps.restorePreviewsForContextChange();
    mode = nextMode;

    deps.selection.detachTransformer();

    deps.selection.applySelection(
      mode === EditorMode.DISPLAY ? [] : deps.selection.getSelectedNodeIds(),
    );
    deps.selection.applyTransformerForSelection();
    deps.getPipeEdit()?.syncHandles();
    deps.runtimeDisplay.syncPipeFlowState();
    deps.runtimeDisplay.syncRuntimeNodeStyles();
    deps.runtimeDisplay.refreshBindingTexts();
    if (mode === EditorMode.EDIT && tool === EditorTool.CONNECT_TOPOLOGY) {
      deps.topologyConnectionDraft?.activate();
    }
    deps.worldLayerBatchDraw();
    deps.uiLayerBatchDraw();
    deps.getInput()?.updateCursor();
  }

  function setTool(nextTool: EditorToolValue): void {
    if (nextTool === tool) return;
    if (activeToolRequest) {
      if (
        !activeToolRequest.invalidated &&
        !activeToolRequest.acceptedEcho &&
        nextTool === activeToolRequest.targetTool
      ) {
        activeToolRequest.acceptedEcho = true;
      } else {
        activeToolRequest.invalidated = true;
      }
    }
    contextGeneration += 1;
    if (!deps) {
      tool = nextTool;
      return;
    }

    const prevTool = tool;
    const leavingDrawPipe = prevTool === EditorTool.DRAW_PIPE && nextTool !== EditorTool.DRAW_PIPE;

    const draftPointsWorld =
      isEditMode() && leavingDrawPipe ? deps.pipeDraft.getPointsWorld() : null;
    const canCommitDraft =
      draftPointsWorld !== null &&
      draftPointsWorld.length >= 2 &&
      draftPointsWorld.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y));

    deps.restorePreviewsForContextChange();

    tool = nextTool;

    if (tool === EditorTool.DRAW_PIPE || tool === EditorTool.CONNECT_TOPOLOGY) {
      deps.selection.detachTransformer();
    } else {
      deps.selection.applyTransformerForSelection();
    }

    deps.getPipeEdit()?.syncHandles();
    deps.getInput()?.updateCursor();
    if (tool === EditorTool.CONNECT_TOPOLOGY) deps.topologyConnectionDraft?.activate();

    if (canCommitDraft) {
      params.onPipeDrawCommit?.({ pointsWorld: draftPointsWorld });
    }
  }

  function requestToolChange(nextTool: EditorToolValue): boolean {
    if (!params.isAlive() || !isEditMode()) return false;
    if (nextTool === tool) return true;

    const lifecycleGeneration = params.getLifecycleGeneration();
    const requestGeneration = contextGeneration;
    const request = { targetTool: nextTool, acceptedEcho: false, invalidated: false };
    activeToolRequest = request;
    try {
      params.onToolRequest?.(nextTool);
    } finally {
      if (activeToolRequest === request) activeToolRequest = null;
    }

    if (
      !params.isAlive() ||
      params.getLifecycleGeneration() !== lifecycleGeneration ||
      request.invalidated
    ) {
      return false;
    }
    if (request.acceptedEcho) return tool === nextTool && isEditMode();
    if (contextGeneration !== requestGeneration || !isEditMode()) return false;

    const lifecycleBeforeSet = params.getLifecycleGeneration();
    setTool(nextTool);
    return (
      params.isAlive() &&
      params.getLifecycleGeneration() === lifecycleBeforeSet &&
      tool === nextTool
    );
  }

  function attach(nextDeps: {
    selection: SelectionHandle;
    pipeDraft: PipeDraftHandle;
    getPipeEdit: () => PipeEditHandle | null;
    runtimeDisplay: RuntimeDisplayHandle;
    worldLayerBatchDraw: () => void;
    uiLayerBatchDraw: () => void;
    getInput: () => InputHandle | null;
    restorePreviewsForContextChange: () => void;
    topologyConnectionDraft?: TopologyConnectionDraftHandle;
  }): void {
    deps = nextDeps;
  }

  return { getMode, getTool, isEditMode, setMode, setTool, requestToolChange, attach };
}
