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

export interface ModeToolHandle {
  getMode: () => EditorModeValue;
  getTool: () => EditorToolValue;
  isEditMode: () => boolean;
  setMode: (mode: EditorModeValue) => void;
  setTool: (tool: EditorToolValue) => void;
  requestToolChange: (tool: EditorToolValue) => void;
  attach: (deps: {
    selection: SelectionHandle;
    pipeDraft: PipeDraftHandle;
    getPipeEdit: () => PipeEditHandle | null;
    runtimeDisplay: RuntimeDisplayHandle;
    worldLayerBatchDraw: () => void;
    uiLayerBatchDraw: () => void;
    getInput: () => InputHandle | null;
    restorePreviewsForContextChange: () => void;
  }) => void;
}

export function createModeTool(params: {
  initialMode: EditorModeValue;
  initialTool: EditorToolValue;
  onToolRequest?: (tool: EditorToolValue) => void;
  onPipeDrawCommit?: (payload: { pointsWorld: PipePoint[] }) => void;
}): ModeToolHandle {
  let mode: EditorModeValue = params.initialMode;
  let tool: EditorToolValue = params.initialTool;

  let deps: {
    selection: SelectionHandle;
    pipeDraft: PipeDraftHandle;
    getPipeEdit: () => PipeEditHandle | null;
    runtimeDisplay: RuntimeDisplayHandle;
    worldLayerBatchDraw: () => void;
    uiLayerBatchDraw: () => void;
    getInput: () => InputHandle | null;
    restorePreviewsForContextChange: () => void;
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
    deps.worldLayerBatchDraw();
    deps.uiLayerBatchDraw();
    deps.getInput()?.updateCursor();
  }

  function setTool(nextTool: EditorToolValue): void {
    if (nextTool === tool) return;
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

    if (tool === EditorTool.DRAW_PIPE) deps.selection.detachTransformer();
    else deps.selection.applyTransformerForSelection();

    deps.getPipeEdit()?.syncHandles();
    deps.getInput()?.updateCursor();

    if (canCommitDraft) {
      params.onPipeDrawCommit?.({ pointsWorld: draftPointsWorld });
    }
  }

  function requestToolChange(nextTool: EditorToolValue): void {
    if (!isEditMode()) return;
    params.onToolRequest?.(nextTool);
    setTool(nextTool);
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
  }): void {
    deps = nextDeps;
  }

  return { getMode, getTool, isEditMode, setMode, setTool, requestToolChange, attach };
}
