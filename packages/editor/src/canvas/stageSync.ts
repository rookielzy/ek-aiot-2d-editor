import {
  cloneMaterialItem,
  EditorMode,
  EditorTool,
  cloneEditorDocument,
  type BindingValues,
  type CanvasConfig,
  type MaterialItem,
  type NodeInstance,
  type ReadonlyEditorDocument,
  type SnappingConfig,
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
  readonly materialsSource: readonly MaterialItem[];
  readonly selectedNodeIdsSource: readonly string[];
  readonly mode: EditorMode;
  readonly tool: EditorTool;
  readonly uiThemeSource: StageUiTheme;
  readonly uiMessagesSource: StageUiMessages;
  readonly appliedCanvas: CanvasConfig;
  readonly appliedNodes: NodeInstance[];
  readonly appliedSnapping: SnappingConfig;
  readonly appliedBindingValues: BindingValues;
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
    canvas: projection.canvas,
    nodes: projection.nodes,
  });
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
    materialWarning: { ...messages.materialWarning },
    exportPng: { ...messages.exportPng },
    ...(messages.underlay ? { underlay: { ...messages.underlay } } : {}),
  };
}

export function syncStage(params: {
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
    !previousApplied || previousApplied.bindingValuesSource !== snapshot.bindingValues;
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
  if (bindingValuesChanged) stage.setBindingValues(appliedBindingValues);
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
    bindingValuesSource: snapshot.bindingValues,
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
    appliedMaterials,
    appliedSelection,
    appliedUiTheme,
    appliedUiMessages,
  };
}
