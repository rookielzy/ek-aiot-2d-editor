import {
  cloneMaterialItem,
  EditorMode,
  EditorTool,
  cloneEditorDocument,
  type BindingRuntimeValue,
  type BindingValues,
  type CanvasConfig,
  type MaterialItem,
  type NodeBindingEnumLabels,
  type FeedbackIssues,
  type NodeBindingValues,
  type NodeInstance,
  type PipeBindingValues,
  type PipeRuntimeValues,
  type ReadonlyEditorDocument,
  type SnappingConfig,
  type SelectedBindingTarget,
  type EditBindingOverlaysPayload,
  type StageHandle,
  type StageUiMessages,
  type StageUiTheme,
} from "@ek-aiot/2d-editor-core";

import type { ControlDraftStageProjection } from "../stores/editor/stageProjection";

export interface StageSyncSnapshot {
  readonly document: ReadonlyEditorDocument;
  readonly documentRevision: number;
  readonly projectionRevision: number;
  readonly stageProjection?: ControlDraftStageProjection;
  readonly mode: EditorMode;
  readonly activeTool: EditorTool;
  readonly selectedNodeIds: readonly string[];
  readonly snapping: SnappingConfig;
  readonly bindingValues: BindingValues;
  readonly nodeBindingValues?: NodeBindingValues;
  readonly nodeEnumLabels?: NodeBindingEnumLabels;
  readonly feedbackIssues?: FeedbackIssues;
  readonly pipeBindingValues?: PipeBindingValues;
  readonly materials: readonly MaterialItem[];
}

export interface StageSyncAppliedState {
  readonly documentRevision: number;
  readonly projectionRevision: number;
  readonly documentSource: StageSyncSnapshot["document"];
  readonly canvasSource: CanvasConfig | ControlDraftStageProjection["canvas"];
  readonly nodesSource: readonly NodeInstance[] | ControlDraftStageProjection["nodes"];
  readonly snappingSource: SnappingConfig;
  readonly bindingValuesSource: BindingValues;
  readonly nodeBindingValuesSource?: NodeBindingValues;
  readonly nodeEnumLabelsSource?: NodeBindingEnumLabels;
  readonly feedbackIssuesSource?: FeedbackIssues;
  readonly pipeBindingValuesSource?: PipeBindingValues;
  readonly materialsSource: readonly MaterialItem[];
  readonly selectedNodeIdsSource: readonly string[];
  readonly mode: EditorMode;
  readonly tool: EditorTool;
  readonly uiThemeSource: StageUiTheme;
  readonly uiMessagesSource: StageUiMessages;
  readonly selectedBindingSource: SelectedBindingTarget;
  readonly editBindingOverlaysSource: EditBindingOverlaysPayload | null;
  readonly appliedCanvas: CanvasConfig;
  readonly appliedNodes: NodeInstance[];
  readonly appliedSnapping: SnappingConfig;
  readonly appliedBindingValues: BindingValues;
  readonly appliedNodeBindingValues?: NodeBindingValues;
  readonly appliedNodeEnumLabels?: NodeBindingEnumLabels;
  readonly appliedPipeBindingValues?: PipeBindingValues;
  readonly appliedMaterials: MaterialItem[];
  readonly appliedSelection: string[];
  readonly appliedUiTheme: StageUiTheme;
  readonly appliedUiMessages: StageUiMessages;
}

export type StageVisualPatch = {
  readonly id: string;
  readonly patch: Partial<NodeInstance["visual"]>;
};

export type ClassifiedStageVisualPatches =
  | {
      readonly kind: "move";
      readonly patches: Array<{
        id: string;
        patch: Partial<Pick<NodeInstance["visual"], "x" | "y">>;
      }>;
    }
  | { readonly kind: "transform"; readonly patches: Array<{ id: string; patch: object }> };

const MOVE_FIELDS = new Set(["x", "y"]);
const TRANSFORM_FIELDS = new Set(["x", "y", "width", "height", "rotation", "scaleX", "scaleY"]);
const EMPTY_SELECTION: readonly string[] = [];

export function classifyStageVisualPatches(
  patches: readonly StageVisualPatch[],
): ClassifiedStageVisualPatches | null {
  if (patches.length === 0) return null;
  let requiresTransform = false;
  for (const item of patches) {
    const fields = Object.keys(item.patch);
    if (fields.length === 0 || fields.some((field) => !TRANSFORM_FIELDS.has(field))) return null;
    if (fields.some((field) => !MOVE_FIELDS.has(field))) requiresTransform = true;
  }
  if (!requiresTransform) {
    return {
      kind: "move",
      patches: patches.map(({ id, patch }) => ({
        id,
        patch: {
          ...(patch.x === undefined ? {} : { x: patch.x }),
          ...(patch.y === undefined ? {} : { y: patch.y }),
        },
      })),
    };
  }
  return {
    kind: "transform",
    patches: patches.map(({ id, patch }) => ({ id, patch: { ...patch } })),
  };
}

function effectiveTool(snapshot: StageSyncSnapshot): EditorTool {
  return snapshot.mode === EditorMode.EDIT ? snapshot.activeTool : EditorTool.SELECT;
}

function effectiveSelection(snapshot: StageSyncSnapshot): readonly string[] {
  return snapshot.mode === EditorMode.EDIT ? snapshot.selectedNodeIds : EMPTY_SELECTION;
}

function detachDocument(
  snapshot: StageSyncSnapshot,
  projection: ControlDraftStageProjection,
): ReturnType<typeof cloneEditorDocument> {
  return cloneEditorDocument({
    schemaVersion: snapshot.document.schemaVersion,
    topologicalConnections: snapshot.document.topologicalConnections,
    dataSources: snapshot.document.dataSources,
    canvas: projection.canvas,
    nodes: projection.nodes,
  });
}

function detachNodeBindingValues(
  nodeBindingValues: NodeBindingValues | undefined,
): NodeBindingValues | undefined {
  if (!nodeBindingValues) return undefined;
  const output: Record<string, Readonly<Record<string, BindingRuntimeValue>>> = {};
  for (const [nodeId, entries] of Object.entries(nodeBindingValues)) {
    output[nodeId] = { ...entries };
  }
  return output;
}

function detachNodeEnumLabels(
  nodeEnumLabels: NodeBindingEnumLabels | undefined,
): NodeBindingEnumLabels | undefined {
  if (!nodeEnumLabels) return undefined;
  const output: Record<string, Readonly<Record<string, string>>> = {};
  for (const [nodeId, entries] of Object.entries(nodeEnumLabels)) {
    output[nodeId] = { ...entries };
  }
  return output;
}

function detachPipeBindingValues(
  pipeBindingValues: PipeBindingValues | undefined,
): PipeBindingValues | undefined {
  if (!pipeBindingValues) return undefined;
  const output: Record<string, PipeRuntimeValues> = {};
  for (const [pipeId, entries] of Object.entries(pipeBindingValues)) {
    output[pipeId] = { ...entries };
  }
  return output;
}

function detachSnapping(snapping: SnappingConfig): SnappingConfig {
  return { enabled: snapping.enabled, thresholdPx: snapping.thresholdPx };
}

function detachMaterials(materials: readonly MaterialItem[]): MaterialItem[] {
  return materials.map((material, index) => cloneMaterialItem(material, `materials[${index}]`));
}

function detachMessages(messages: StageUiMessages): StageUiMessages {
  return {
    ...messages,
    ...(messages.rotationFeedback ? { rotationFeedback: { ...messages.rotationFeedback } } : {}),
    materialWarning: { ...messages.materialWarning },
    exportPng: { ...messages.exportPng },
    ...(messages.underlay ? { underlay: { ...messages.underlay } } : {}),
  };
}

export function syncStage(params: {
  selectedBinding?: SelectedBindingTarget;
  editBindingOverlays?: EditBindingOverlaysPayload | null;
  readonly stage: StageHandle | null;
  readonly snapshot: StageSyncSnapshot;
  readonly uiTheme: StageUiTheme;
  readonly uiMessages: StageUiMessages;
  readonly previousApplied: StageSyncAppliedState | null;
  readonly forceCanvas?: boolean;
  readonly forceNodes?: boolean;
  readonly onMaterialSnapshot?: (materials: readonly MaterialItem[]) => void;
}): StageSyncAppliedState | null {
  const { stage, snapshot, uiTheme, uiMessages, previousApplied } = params;
  if (!stage) return null;

  const tool = effectiveTool(snapshot);
  const selection = effectiveSelection(snapshot);
  const projection =
    snapshot.stageProjection ??
    ({
      canvas: snapshot.document.canvas,
      nodes: snapshot.document.nodes,
    } as ControlDraftStageProjection);
  const documentChanged =
    !previousApplied ||
    previousApplied.documentRevision !== snapshot.documentRevision ||
    previousApplied.documentSource !== snapshot.document;
  const shouldSetCanvas =
    params.forceCanvas || documentChanged || previousApplied?.canvasSource !== projection.canvas;
  const shouldSetNodes =
    params.forceNodes || documentChanged || previousApplied?.nodesSource !== projection.nodes;

  let detachedDocument: ReturnType<typeof cloneEditorDocument> | null = null;
  const getDetachedDocument = () => (detachedDocument ??= detachDocument(snapshot, projection));
  const appliedCanvas = shouldSetCanvas
    ? getDetachedDocument().canvas
    : (previousApplied?.appliedCanvas as CanvasConfig);
  const appliedNodes = shouldSetNodes
    ? getDetachedDocument().nodes
    : (previousApplied?.appliedNodes as NodeInstance[]);
  const snappingChanged = !previousApplied || previousApplied.snappingSource !== snapshot.snapping;
  const bindingValuesChanged =
    !previousApplied ||
    previousApplied.bindingValuesSource !== snapshot.bindingValues ||
    previousApplied.nodeBindingValuesSource !== snapshot.nodeBindingValues ||
    previousApplied.nodeEnumLabelsSource !== snapshot.nodeEnumLabels ||
    previousApplied.feedbackIssuesSource !== snapshot.feedbackIssues ||
    previousApplied.pipeBindingValuesSource !== snapshot.pipeBindingValues;
  const materialsChanged =
    !previousApplied || previousApplied.materialsSource !== snapshot.materials;
  const selectionChanged = !previousApplied || previousApplied.selectedNodeIdsSource !== selection;
  const uiThemeChanged = !previousApplied || previousApplied.uiThemeSource !== uiTheme;
  const uiMessagesChanged = !previousApplied || previousApplied.uiMessagesSource !== uiMessages;

  const appliedSnapping = snappingChanged
    ? detachSnapping(snapshot.snapping)
    : (previousApplied?.appliedSnapping as SnappingConfig);
  const appliedBindingValues = bindingValuesChanged
    ? { ...snapshot.bindingValues }
    : (previousApplied?.appliedBindingValues as BindingValues);
  const appliedNodeBindingValues = bindingValuesChanged
    ? detachNodeBindingValues(snapshot.nodeBindingValues)
    : previousApplied?.appliedNodeBindingValues;
  const appliedNodeEnumLabels = bindingValuesChanged
    ? detachNodeEnumLabels(snapshot.nodeEnumLabels)
    : previousApplied?.appliedNodeEnumLabels;
  const appliedPipeBindingValues = bindingValuesChanged
    ? detachPipeBindingValues(snapshot.pipeBindingValues)
    : previousApplied?.appliedPipeBindingValues;
  const appliedMaterials = materialsChanged
    ? detachMaterials(snapshot.materials)
    : (previousApplied?.appliedMaterials as MaterialItem[]);
  const appliedSelection = selectionChanged
    ? [...selection]
    : (previousApplied?.appliedSelection as string[]);
  const appliedUiTheme = uiThemeChanged
    ? { ...uiTheme }
    : (previousApplied?.appliedUiTheme as StageUiTheme);
  const appliedUiMessages = uiMessagesChanged
    ? detachMessages(uiMessages)
    : (previousApplied?.appliedUiMessages as StageUiMessages);

  if (materialsChanged) params.onMaterialSnapshot?.(appliedMaterials);
  if (!previousApplied || previousApplied.mode !== snapshot.mode) stage.setMode(snapshot.mode);
  if (!previousApplied || previousApplied.tool !== tool) stage.setTool(tool);
  if (shouldSetCanvas) stage.setCanvasConfig(appliedCanvas);
  if (shouldSetNodes) stage.setNodes(appliedNodes);
  if (documentChanged) {
    stage.setTopologicalConnections(getDetachedDocument().topologicalConnections);
  }
  if (snappingChanged) stage.setSnappingConfig(appliedSnapping);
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
  if (bindingValuesChanged) {
    if (snapshot.feedbackIssues && Object.keys(snapshot.feedbackIssues).length) {
      stage.setBindingValues(
        appliedBindingValues,
        appliedNodeBindingValues,
        appliedNodeEnumLabels,
        appliedPipeBindingValues,
        { ...snapshot.feedbackIssues },
      );
    } else if (appliedPipeBindingValues !== undefined) {
      stage.setBindingValues(
        appliedBindingValues,
        appliedNodeBindingValues,
        appliedNodeEnumLabels,
        appliedPipeBindingValues,
      );
    } else if (appliedNodeEnumLabels !== undefined) {
      stage.setBindingValues(appliedBindingValues, appliedNodeBindingValues, appliedNodeEnumLabels);
    } else if (appliedNodeBindingValues !== undefined) {
      stage.setBindingValues(appliedBindingValues, appliedNodeBindingValues);
    } else {
      stage.setBindingValues(appliedBindingValues);
    }
  }
  if (uiThemeChanged) stage.setUiTheme(appliedUiTheme);
  if (uiMessagesChanged) stage.setUiMessages(appliedUiMessages);
  if (materialsChanged) stage.refreshMaterialDependentNodes();

  return {
    documentRevision: snapshot.documentRevision,
    projectionRevision: snapshot.projectionRevision,
    documentSource: snapshot.document,
    canvasSource: projection.canvas,
    nodesSource: projection.nodes,
    snappingSource: snapshot.snapping,
    selectedBindingSource,
    editBindingOverlaysSource,
    bindingValuesSource: snapshot.bindingValues,
    nodeBindingValuesSource: snapshot.nodeBindingValues,
    nodeEnumLabelsSource: snapshot.nodeEnumLabels,
    feedbackIssuesSource: snapshot.feedbackIssues,
    pipeBindingValuesSource: snapshot.pipeBindingValues,
    materialsSource: snapshot.materials,
    selectedNodeIdsSource: selection,
    mode: snapshot.mode,
    tool,
    uiThemeSource: uiTheme,
    uiMessagesSource: uiMessages,
    appliedCanvas,
    appliedNodes,
    appliedSnapping,
    appliedBindingValues,
    appliedNodeBindingValues,
    appliedNodeEnumLabels,
    appliedPipeBindingValues,
    appliedMaterials,
    appliedSelection,
    appliedUiTheme,
    appliedUiMessages,
  };
}
