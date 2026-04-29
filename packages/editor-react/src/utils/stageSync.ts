import {
  EditorMode,
  EditorTool,
  type BindingValues,
  type CanvasConfig,
  type MaterialItem,
  type NodeInstance,
  type SnappingConfig,
  type StageHandle,
  type StageUiMessages,
  type StageUiTheme,
} from "@ek-aiot/2d-editor-core";

import type { EditorControllerSnapshot } from "../controller/editorController";

type DocumentStamp = {
  lastRecordedAt: number;
  pastLength: number;
  futureLength: number;
  nodesLength: number;
};

const EMPTY_SELECTION: string[] = [];

export type StageSyncAppliedState = {
  mode: EditorControllerSnapshot["mode"];
  tool: EditorControllerSnapshot["headlessState"]["activeTool"];
  canvas: CanvasConfig;
  snapping: SnappingConfig;
  selection: string[];
  bindingValues: BindingValues;
  uiTheme: StageUiTheme;
  uiMessages: StageUiMessages;
  materials: MaterialItem[];
  nodesRef: NodeInstance[];
  documentStamp: DocumentStamp;
};

function computeDocumentStamp(snapshot: EditorControllerSnapshot): DocumentStamp {
  const history = snapshot.headlessState.history;
  return {
    lastRecordedAt: history.lastRecordedAt,
    pastLength: history.past.length,
    futureLength: history.future.length,
    nodesLength: snapshot.headlessState.nodes.length,
  };
}

function resolveEffectiveTool(
  snapshot: EditorControllerSnapshot,
): EditorControllerSnapshot["headlessState"]["activeTool"] {
  if (snapshot.mode !== EditorMode.EDIT) return EditorTool.SELECT;
  return snapshot.headlessState.activeTool;
}

function resolveEffectiveSelection(snapshot: EditorControllerSnapshot): string[] {
  if (snapshot.mode !== EditorMode.EDIT) return EMPTY_SELECTION;
  return snapshot.headlessState.selectedNodeIds;
}

export function syncStageFromControllerSnapshot(params: {
  stage: StageHandle | null;
  snapshot: EditorControllerSnapshot;
  uiTheme: StageUiTheme;
  uiMessages: StageUiMessages;
  previousApplied: StageSyncAppliedState | null;
  materialsRef: { current: MaterialItem[] };
}): StageSyncAppliedState | null {
  const { stage, snapshot, uiTheme, uiMessages, previousApplied, materialsRef } = params;
  if (!stage) {
    materialsRef.current = snapshot.materials;
    return null;
  }

  const tool = resolveEffectiveTool(snapshot);
  const selection = resolveEffectiveSelection(snapshot);
  const canvas = snapshot.headlessState.canvas;
  const snapping = snapshot.headlessState.snapping;
  const bindingValues = snapshot.bindingValues;
  const materials = snapshot.materials;
  const nodesRef = snapshot.headlessState.nodes;
  const documentStamp = computeDocumentStamp(snapshot);

  if (!previousApplied || previousApplied.mode !== snapshot.mode) {
    stage.setMode(snapshot.mode);
  }

  if (!previousApplied || previousApplied.tool !== tool) {
    stage.setTool(tool);
  }

  if (!previousApplied || previousApplied.canvas !== canvas) {
    stage.setCanvasConfig(canvas);
  }

  if (!previousApplied || previousApplied.snapping !== snapping) {
    stage.setSnappingConfig(snapping);
  }

  const previousStamp = previousApplied?.documentStamp;
  const documentChanged =
    !previousStamp ||
    previousStamp.lastRecordedAt !== documentStamp.lastRecordedAt ||
    previousStamp.pastLength !== documentStamp.pastLength ||
    previousStamp.futureLength !== documentStamp.futureLength ||
    previousStamp.nodesLength !== documentStamp.nodesLength ||
    previousApplied.nodesRef !== nodesRef;

  if (documentChanged) {
    stage.setNodes(nodesRef);
  }

  if (!previousApplied || previousApplied.selection !== selection) {
    stage.setSelection(selection);
  }

  if (!previousApplied || previousApplied.bindingValues !== bindingValues) {
    stage.setBindingValues(bindingValues);
  }

  if (!previousApplied || previousApplied.uiTheme !== uiTheme) {
    stage.setUiTheme(uiTheme);
  }

  if (!previousApplied || previousApplied.uiMessages !== uiMessages) {
    stage.setUiMessages(uiMessages);
  }

  materialsRef.current = materials;

  if (!previousApplied || previousApplied.materials !== materials) {
    stage.refreshMaterialDependentNodes();
  }

  return {
    mode: snapshot.mode,
    tool,
    canvas,
    snapping,
    selection,
    bindingValues,
    uiTheme,
    uiMessages,
    materials,
    nodesRef,
    documentStamp,
  };
}
