import {
  cloneMaterialItem,
  EditorMode,
  EditorTool,
  cloneEditorDocument,
  type BindingValues,
  type CanvasConfig,
  type MaterialItem,
  type NodeBindingEnumLabels,
  type FeedbackIssues,
  type NodeBindingValues,
  type NodeInstance,
  type PipeBindingValues,
  type PipeRuntimeValues,
  type SnappingConfig,
  type SelectedBindingTarget,
  type EditBindingOverlaysPayload,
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
  nodeBindingValuesSource: EditorControllerSnapshot["nodeBindingValues"];
  nodeEnumLabelsSource: EditorControllerSnapshot["nodeEnumLabels"];
  feedbackIssuesSource?: FeedbackIssues;
  pipeBindingValuesSource: EditorControllerSnapshot["pipeBindingValues"];
  materialsSource: StageProjection["materials"];
  uiThemeSource: StageUiTheme;
  uiMessagesSource: StageUiMessages;
  readonly selectedBindingSource: SelectedBindingTarget;
  readonly editBindingOverlaysSource: EditBindingOverlaysPayload | null;
  appliedCanvas: CanvasConfig;
  appliedNodes: NodeInstance[];
  appliedSnapping: SnappingConfig;
  appliedSelection: string[];
  appliedBindingValues: BindingValues;
  appliedNodeBindingValues: NodeBindingValues;
  appliedNodeEnumLabels: NodeBindingEnumLabels;
  appliedPipeBindingValues: PipeBindingValues;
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

function detachNodeBindingValues(
  values: EditorControllerSnapshot["nodeBindingValues"],
): NodeBindingValues {
  const result: Record<string, Readonly<Record<string, BindingValues[string]>>> = {};
  for (const [nodeId, entries] of Object.entries(values)) {
    result[nodeId] = { ...entries };
  }
  return result;
}

function detachNodeEnumLabels(
  labels: EditorControllerSnapshot["nodeEnumLabels"],
): NodeBindingEnumLabels {
  const result: Record<string, Readonly<Record<string, string>>> = {};
  for (const [nodeId, entries] of Object.entries(labels)) {
    result[nodeId] = { ...entries };
  }
  return result;
}

function detachPipeBindingValues(
  values: EditorControllerSnapshot["pipeBindingValues"],
): PipeBindingValues {
  const result: Record<string, PipeRuntimeValues> = {};
  for (const [nodeId, entry] of Object.entries(values)) {
    result[nodeId] = {
      ...(entry.flow !== undefined ? { flow: entry.flow } : {}),
      ...(entry.speed !== undefined ? { speed: entry.speed } : {}),
    };
  }
  return result;
}

function detachMaterials(materials: StageProjection["materials"]): MaterialItem[] {
  return materials.map((material, index) => cloneMaterialItem(material, `materials[${index}]`));
}

function detachUiTheme(theme: StageUiTheme): StageUiTheme {
  return { ...theme };
}

function detachUiMessages(messages: StageUiMessages): StageUiMessages {
  return {
    ...messages,
    ...(messages.rotationFeedback ? { rotationFeedback: { ...messages.rotationFeedback } } : {}),
    materialWarning: { ...messages.materialWarning },
    exportPng: { ...messages.exportPng },
    ...(messages.underlay ? { underlay: { ...messages.underlay } } : {}),
  };
}

export function syncStageFromControllerSnapshot(params: {
  selectedBinding?: SelectedBindingTarget;
  editBindingOverlays?: EditBindingOverlaysPayload | null;
  readonly stage: StageHandle | null;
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
      topologicalConnections: snapshot.document.topologicalConnections,
      canvas: projection.canvas,
      nodes: projection.nodes,
      dataSources: snapshot.document.dataSources,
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
  if (documentChanged) {
    stage.setTopologicalConnections(getDetachedProjectionDocument().topologicalConnections);
  }

  const selectionChanged = !previousApplied || previousApplied.selectionSource !== selection;
  const appliedSelection = selectionChanged ? [...selection] : previousApplied.appliedSelection;
  if (selectionChanged) stage.setSelection(appliedSelection);
  const selectedBindingSource =
    snapshot.mode === EditorMode.EDIT && tool === EditorTool.SELECT
      ? (params.selectedBinding ?? null)
      : null;
  if (previousApplied?.selectedBindingSource !== selectedBindingSource) {
    stage.setSelectedBinding(selectedBindingSource ? { ...selectedBindingSource } : null);
  }
  const editBindingOverlaysSource =
    snapshot.mode === EditorMode.DISPLAY ? null : (params.editBindingOverlays ?? null);
  if (previousApplied?.editBindingOverlaysSource !== editBindingOverlaysSource) {
    stage.setEditBindingOverlays(structuredClone(editBindingOverlaysSource));
  }

  const bindingValuesChanged =
    !previousApplied ||
    previousApplied.bindingValuesSource !== snapshot.bindingValues ||
    previousApplied.nodeBindingValuesSource !== snapshot.nodeBindingValues ||
    previousApplied.nodeEnumLabelsSource !== snapshot.nodeEnumLabels ||
    previousApplied.feedbackIssuesSource !== snapshot.feedbackIssues ||
    previousApplied.pipeBindingValuesSource !== snapshot.pipeBindingValues;
  const appliedBindingValues = bindingValuesChanged
    ? detachBindingValues(snapshot.bindingValues)
    : previousApplied.appliedBindingValues;
  const appliedNodeBindingValues = bindingValuesChanged
    ? detachNodeBindingValues(snapshot.nodeBindingValues)
    : previousApplied.appliedNodeBindingValues;
  const appliedNodeEnumLabels = bindingValuesChanged
    ? detachNodeEnumLabels(snapshot.nodeEnumLabels)
    : previousApplied.appliedNodeEnumLabels;
  const appliedPipeBindingValues = bindingValuesChanged
    ? detachPipeBindingValues(snapshot.pipeBindingValues)
    : previousApplied.appliedPipeBindingValues;
  if (bindingValuesChanged) {
    const hasPipeScoped = Object.keys(appliedPipeBindingValues).length > 0;
    const hasNodeScoped =
      Object.keys(appliedNodeBindingValues).length > 0 ||
      Object.keys(appliedNodeEnumLabels).length > 0;
    if (snapshot.feedbackIssues && Object.keys(snapshot.feedbackIssues).length) {
      stage.setBindingValues(
        appliedBindingValues,
        appliedNodeBindingValues,
        appliedNodeEnumLabels,
        appliedPipeBindingValues,
        { ...snapshot.feedbackIssues },
      );
    } else if (hasPipeScoped) {
      stage.setBindingValues(
        appliedBindingValues,
        appliedNodeBindingValues,
        appliedNodeEnumLabels,
        appliedPipeBindingValues,
      );
    } else if (hasNodeScoped) {
      stage.setBindingValues(appliedBindingValues, appliedNodeBindingValues, appliedNodeEnumLabels);
    } else {
      stage.setBindingValues(appliedBindingValues);
    }
  }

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
    selectedBindingSource,
    editBindingOverlaysSource,
    bindingValuesSource: snapshot.bindingValues,
    nodeBindingValuesSource: snapshot.nodeBindingValues,
    nodeEnumLabelsSource: snapshot.nodeEnumLabels,
    feedbackIssuesSource: snapshot.feedbackIssues,
    pipeBindingValuesSource: snapshot.pipeBindingValues,
    materialsSource: projection.materials,
    uiThemeSource: uiTheme,
    uiMessagesSource: uiMessages,
    appliedCanvas,
    appliedNodes,
    appliedSnapping,
    appliedSelection,
    appliedBindingValues,
    appliedNodeBindingValues,
    appliedNodeEnumLabels,
    appliedPipeBindingValues,
    appliedMaterials,
    appliedUiTheme,
    appliedUiMessages,
  };
}
