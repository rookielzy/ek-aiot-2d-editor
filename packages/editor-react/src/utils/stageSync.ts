import {
  EditorMode,
  EditorTool,
  cloneEditorDocument,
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

const EMPTY_SELECTION: readonly string[] = Object.freeze([]);

type StageProjection = EditorControllerSnapshot["stageProjection"];

export type StageSyncAppliedState = {
  mode: EditorControllerSnapshot["mode"];
  tool: StageProjection["activeTool"];
  documentRevision: number;
  stageProjectionRevision: number;
  documentSource: EditorControllerSnapshot["document"];
  stageProjectionSource: StageProjection;
  canvasSource: StageProjection["canvas"];
  nodesSource: StageProjection["nodes"];
  snappingSource: StageProjection["snapping"];
  selectionSource: StageProjection["selectedNodeIds"] | typeof EMPTY_SELECTION;
  bindingValuesSource: EditorControllerSnapshot["bindingValues"];
  materialsSource: StageProjection["materials"];
  uiThemeSource: StageUiTheme;
  uiMessagesSource: StageUiMessages;
  appliedCanvas: CanvasConfig;
  appliedNodes: NodeInstance[];
  appliedSnapping: SnappingConfig;
  appliedSelection: string[];
  appliedBindingValues: BindingValues;
  appliedMaterials: MaterialItem[];
  appliedUiTheme: StageUiTheme;
  appliedUiMessages: StageUiMessages;
};

function resolveEffectiveTool(snapshot: EditorControllerSnapshot): StageProjection["activeTool"] {
  if (snapshot.mode !== EditorMode.EDIT) return EditorTool.SELECT;
  return snapshot.stageProjection.activeTool;
}

function resolveEffectiveSelection(
  snapshot: EditorControllerSnapshot,
): StageProjection["selectedNodeIds"] | typeof EMPTY_SELECTION {
  if (snapshot.mode !== EditorMode.EDIT) return EMPTY_SELECTION;
  return snapshot.stageProjection.selectedNodeIds;
}

function detachSnapping(snapping: StageProjection["snapping"]): SnappingConfig {
  return {
    enabled: snapping.enabled,
    thresholdPx: snapping.thresholdPx,
  };
}

function detachBindingValues(values: EditorControllerSnapshot["bindingValues"]): BindingValues {
  return { ...values };
}

function detachMaterials(materials: StageProjection["materials"]): MaterialItem[] {
  return materials.map((material) => ({
    type: material.type,
    name: material.name,
    category: material.category,
    thumbnail: material.thumbnail,
    defaultVisual: {
      width: material.defaultVisual.width,
      height: material.defaultVisual.height,
      renderType: material.defaultVisual.renderType,
      ...(material.defaultVisual.src === undefined ? {} : { src: material.defaultVisual.src }),
    },
  }));
}

function detachUiTheme(theme: StageUiTheme): StageUiTheme {
  return { ...theme };
}

function detachUiMessages(messages: StageUiMessages): StageUiMessages {
  return {
    ...messages,
    materialWarning: { ...messages.materialWarning },
    exportPng: { ...messages.exportPng },
  };
}

export function syncStageFromControllerSnapshot(params: {
  stage: StageHandle | null;
  snapshot: EditorControllerSnapshot;
  uiTheme: StageUiTheme;
  uiMessages: StageUiMessages;
  previousApplied: StageSyncAppliedState | null;
  materialsRef: { current: MaterialItem[] };
  forceCanvas?: boolean;
  forceNodes?: boolean;
}): StageSyncAppliedState | null {
  const {
    stage,
    snapshot,
    uiTheme,
    uiMessages,
    previousApplied,
    materialsRef,
    forceCanvas = false,
    forceNodes = false,
  } = params;
  const projection = snapshot.stageProjection;
  const tool = resolveEffectiveTool(snapshot);
  const selection = resolveEffectiveSelection(snapshot);
  const documentChanged =
    !previousApplied || previousApplied.documentRevision !== snapshot.documentRevision;
  const materialsChanged =
    !previousApplied || previousApplied.materialsSource !== projection.materials;

  const appliedMaterials = materialsChanged
    ? detachMaterials(projection.materials)
    : previousApplied.appliedMaterials;
  materialsRef.current = appliedMaterials;

  if (!stage) return null;

  let detachedProjectionDocument: ReturnType<typeof cloneEditorDocument> | null = null;
  const getDetachedProjectionDocument = (): ReturnType<typeof cloneEditorDocument> => {
    detachedProjectionDocument ??= cloneEditorDocument({
      schemaVersion: snapshot.document.schemaVersion,
      canvas: projection.canvas,
      nodes: projection.nodes,
      ...(snapshot.document.runtimeDatasets === undefined
        ? {}
        : { runtimeDatasets: snapshot.document.runtimeDatasets }),
    });
    return detachedProjectionDocument;
  };

  if (!previousApplied || previousApplied.mode !== snapshot.mode) {
    stage.setMode(snapshot.mode);
  }

  if (!previousApplied || previousApplied.tool !== tool) {
    stage.setTool(tool);
  }

  const shouldSetCanvas =
    forceCanvas || documentChanged || previousApplied.canvasSource !== projection.canvas;
  const appliedCanvas = shouldSetCanvas
    ? getDetachedProjectionDocument().canvas
    : previousApplied.appliedCanvas;
  if (shouldSetCanvas) stage.setCanvasConfig(appliedCanvas);

  const snappingChanged =
    !previousApplied || previousApplied.snappingSource !== projection.snapping;
  const appliedSnapping = snappingChanged
    ? detachSnapping(projection.snapping)
    : previousApplied.appliedSnapping;
  if (snappingChanged) stage.setSnappingConfig(appliedSnapping);

  const shouldSetNodes =
    forceNodes || documentChanged || previousApplied.nodesSource !== projection.nodes;
  const appliedNodes = shouldSetNodes
    ? getDetachedProjectionDocument().nodes
    : previousApplied.appliedNodes;
  if (shouldSetNodes) stage.setNodes(appliedNodes);

  const selectionChanged = !previousApplied || previousApplied.selectionSource !== selection;
  const appliedSelection = selectionChanged ? [...selection] : previousApplied.appliedSelection;
  if (selectionChanged) stage.setSelection(appliedSelection);

  const bindingValuesChanged =
    !previousApplied || previousApplied.bindingValuesSource !== snapshot.bindingValues;
  const appliedBindingValues = bindingValuesChanged
    ? detachBindingValues(snapshot.bindingValues)
    : previousApplied.appliedBindingValues;
  if (bindingValuesChanged) stage.setBindingValues(appliedBindingValues);

  const uiThemeChanged = !previousApplied || previousApplied.uiThemeSource !== uiTheme;
  const appliedUiTheme = uiThemeChanged ? detachUiTheme(uiTheme) : previousApplied.appliedUiTheme;
  if (uiThemeChanged) stage.setUiTheme(appliedUiTheme);

  const uiMessagesChanged = !previousApplied || previousApplied.uiMessagesSource !== uiMessages;
  const appliedUiMessages = uiMessagesChanged
    ? detachUiMessages(uiMessages)
    : previousApplied.appliedUiMessages;
  if (uiMessagesChanged) stage.setUiMessages(appliedUiMessages);

  if (materialsChanged) stage.refreshMaterialDependentNodes();

  return {
    mode: snapshot.mode,
    tool,
    documentRevision: snapshot.documentRevision,
    stageProjectionRevision: snapshot.stageProjectionRevision,
    documentSource: snapshot.document,
    stageProjectionSource: projection,
    canvasSource: projection.canvas,
    nodesSource: projection.nodes,
    snappingSource: projection.snapping,
    selectionSource: selection,
    bindingValuesSource: snapshot.bindingValues,
    materialsSource: projection.materials,
    uiThemeSource: uiTheme,
    uiMessagesSource: uiMessages,
    appliedCanvas,
    appliedNodes,
    appliedSnapping,
    appliedSelection,
    appliedBindingValues,
    appliedMaterials,
    appliedUiTheme,
    appliedUiMessages,
  };
}
