import {
  DocumentCommandFailureReason,
  EditorMode,
  createAddNodeDataBindingCommand,
  createAddNodeFromMaterialCommand,
  createAddInstanceConnectionPortCommand,
  createAddPipeCommand,
  createAlignNodesCommand,
  createClearNodeDeviceBindingCommand,
  createCreateDataConnectionCommand,
  createDeleteDataConnectionCommand,
  createDeleteNodesCommand,
  createDeleteInstanceConnectionPortCommand,
  createDistributeNodesCommand,
  createDuplicateDataConnectionCommand,
  createHeadlessEditor,
  createMatchNodeSizesCommand,
  createMoveNodesCommand,
  createNudgeNodesCommand,
  createPatchNodeLayersCommand,
  createPatchNodesAppearanceCommand,
  createRemoveCanvasUnderlayCommand,
  createRemoveNodeDataBindingCommand,
  createReorderNodeLayersCommand,
  createReconnectTopologyConnectionCommand,
  createReplaceDocumentCommand,
  createRerouteConnectionCommand,
  createPromoteVisualConnectionCommand,
  createSaveDataDeviceEndpointCommand,
  createSetCanvasBackgroundColorCommand,
  createSetCanvasFixedSizeCommand,
  createSetCanvasSizeModeCommand,
  createSetCanvasUnderlayCommand,
  createSaveScenarioCommand,
  type SimulationScenario,
  createSetCanvasPurposeCommand,
  createSetStyleRulesCommand,
  type StyleRule,
  createSetBodyTransformCommand,
  createSetEmphasisCommand,
  createSetTraceCommand,
  createSetCustomEffectCommand,
  createSetMechanicalCommand,
  createSetRangeFillCommand,
  type BodyTransform,
  createManageMotionCommand,
  type MotionBatchAction,
  createSetFrameAssetCommand,
  createSetBitmapLayersCommand,
  type FrameAsset,
  type BitmapLayer,
  createSetSvgPartCommand,
  type SvgPartChange,
  createSetRotationRuleCommand,
  type CanvasPurpose,
  type RotationRule,
  createSetGridColorCommand,
  createSetGridEnabledCommand,
  createSetGridOpacityCommand,
  createSetGridSizeCommand,
  createSetGridStrokeWidthCommand,
  createSetNodeDeviceBindingCommand,
  createSetNodesNameCommand,
  createSetNodeTextCommand,
  createSetNodeVisibleCommand,
  createSetNodesVisibleCommand,
  createStepNodeLayersCommand,
  createTransformNodesCommand,
  createTopologyConnectionCommand,
  createUpdateCanvasUnderlayCommand,
  createUpdateDataConnectionCommand,
  createUpdateNodeDataBindingCommand,
  createUpdateInstanceConnectionPortCommand,
  createUpdatePipeGeometryCommand,
  createUpdatePipeStyleCommand,
  cloneMaterialItem,
  type AddNodeDataBindingCommandOutput,
  type AddInstanceConnectionPortCommandOutput,
  type DeleteInstanceConnectionPortCommandOutput,
  type AddInstanceConnectionPortDefinition,
  type AddNodeFromMaterialCommandOutput,
  type AddPipeCommandInput,
  type AddPipeCommandOutput,
  type AlignKind,
  type BindingValues,
  type CanvasSizeMode,
  type ClearNodeDeviceBindingCommandInput,
  type ConnectionPortCatalog,
  type CommandManagerLifecycleResult,
  type CommandManagerExecuteOptions,
  type CommandManagerNavigationResult,
  type CommandManagerResetOptions,
  type CopySelectedNodesResult,
  type CreateDataConnectionCommandInput,
  type CreateDataConnectionCommandOutput,
  type CreateHeadlessSessionOptions,
  type DataBindingItem,
  type DeepReadonly,
  type DeleteDataConnectionCommandInput,
  type DistributeKind,
  type DocumentChangeEvent,
  type DocumentCommand,
  type DocumentCommandExecutionResult,
  type DuplicateDataConnectionCommandInput,
  type DuplicateDataConnectionCommandOutput,
  type EditorDocument,
  type EditorTool,
  type HeadlessEditorSnapshot,
  type HeadlessHotkeyAction,
  type JsonValue,
  type LayerPatch,
  type LayerReorderKind,
  type LayerStepMoveKind,
  type MatchSizeKind,
  type MaterialItem,
  type MoveNodesCommandInput,
  type NodeBindingEnumLabels,
  type NodeBindingValues,
  type NodeInstance,
  type FeedbackIssues,
  type PipeBindingValues,
  type PipeRuntimeValues,
  type ReconnectTopologyConnectionCommandInput,
  type RerouteConnectionCommandInput,
  type PromoteVisualConnectionCommandInput,
  type PromoteVisualConnectionCommandOutput,
  type PatchNodesAppearanceCommandInput,
  type PasteNodesCommandOutput,
  type PipeStylePatch,
  type ResolvedHistoryTarget,
  type ResolvedHistoryTargets,
  type SaveDataDeviceEndpointCommandInput,
  type SetCanvasUnderlayCommandOutput,
  type SetCanvasUnderlayInput,
  type SetNodeDeviceBindingCommandInput,
  type TransformNodesCommandInput,
  type CreateTopologyConnectionCommandInput,
  type CreateTopologyConnectionCommandOutput,
  type UpdateCanvasUnderlayInput,
  type UpdateDataConnectionCommandInput,
  type UpdatePipeGeometryCommandInput,
  type UpdateInstanceConnectionPortPatch,
} from "@ek-aiot/2d-editor-core";

import {
  createControlDraftCoordinator,
  createControlDraftStageProjection,
  type ControlDraftCoordinator,
  type ControlDraftStageProjection,
} from "./controlDraftCoordinator";

export type EditorControllerListener = () => void;
export type EditorControllerDocumentChangeListener = (event: DocumentChangeEvent) => void;

type ReadonlyNode = DeepReadonly<NodeInstance>;
type ReadonlyMaterial = DeepReadonly<MaterialItem>;
type ReadonlyBindingValues = DeepReadonly<BindingValues>;
type ReadonlyNodeBindingValues = DeepReadonly<NodeBindingValues>;
type ReadonlyNodeBindingEnumLabels = DeepReadonly<NodeBindingEnumLabels>;
type ReadonlyPipeBindingValues = Readonly<Record<string, Readonly<PipeRuntimeValues>>>;
type CommandResult<TOutput extends JsonValue = JsonValue> = DocumentCommandExecutionResult<TOutput>;

type AddNodeFromMaterialParams = {
  readonly materialType: string;
  readonly dropWorld: { readonly x: number; readonly y: number };
  readonly textMultiFallback?: string;
  readonly fallbackTextMultiFallback?: string;
};

type StageCancelCallback = () => void;
type StageCancelSlot = { current: StageCancelCallback | null };
type StageToolSetter = (tool: EditorTool) => boolean;

const controllerStageCancelSlots = new WeakMap<EditorController, StageCancelSlot>();
const controllerStageToolSetters = new WeakMap<EditorController, StageToolSetter>();
const controllerControlDraftCoordinators = new WeakMap<EditorController, ControlDraftCoordinator>();
const COMMAND_NO_OP = Object.freeze({ status: "no-op" } as const);

export type EditorControllerStageProjection = {
  readonly canvas: HeadlessEditorSnapshot["document"]["canvas"];
  readonly nodes: HeadlessEditorSnapshot["document"]["nodes"];
  readonly selectedNodeIds: HeadlessEditorSnapshot["session"]["selectedNodeIds"];
  readonly activeTool: HeadlessEditorSnapshot["session"]["activeTool"];
  readonly snapping: HeadlessEditorSnapshot["session"]["snapping"];
  readonly materials: HeadlessEditorSnapshot["session"]["materials"];
};

export type EditorControllerSnapshot = {
  readonly revision: number;
  readonly documentRevision: number;
  readonly stageProjectionRevision: number;
  readonly document: HeadlessEditorSnapshot["document"];
  readonly session: HeadlessEditorSnapshot["session"];
  readonly mode: EditorMode;
  readonly bindingValues: ReadonlyBindingValues;
  readonly nodeBindingValues: ReadonlyNodeBindingValues;
  readonly nodeEnumLabels: ReadonlyNodeBindingEnumLabels;
  readonly feedbackIssues: FeedbackIssues;
  readonly pipeBindingValues: ReadonlyPipeBindingValues;
  readonly materials: HeadlessEditorSnapshot["session"]["materials"];
  readonly capabilities: HeadlessEditorSnapshot["capabilities"];
  readonly selectedNodeIds: HeadlessEditorSnapshot["session"]["selectedNodeIds"];
  readonly selectedNodes: readonly ReadonlyNode[];
  readonly singleSelectedNode: ReadonlyNode | null;
  readonly singleSelectedMaterial: ReadonlyMaterial | null;
  readonly stageProjection: EditorControllerStageProjection;
};

export type CreateEditorControllerOptions = {
  readonly initialDocument?: EditorDocument;
  readonly initialSession?: CreateHeadlessSessionOptions;
  readonly initialMode?: EditorMode;
  readonly initialBindingValues?: BindingValues;
};

export type EditorControllerActions = {
  execute: <TOutput extends JsonValue>(
    command: DocumentCommand<TOutput>,
    options?: CommandManagerExecuteOptions,
  ) => DocumentCommandExecutionResult<TOutput>;
  undo: () => CommandManagerNavigationResult;
  redo: () => CommandManagerNavigationResult;
  getResolvedHistoryTargets: () => ResolvedHistoryTargets;
  undoResolved: (target: ResolvedHistoryTarget) => CommandManagerNavigationResult;
  redoResolved: (target: ResolvedHistoryTarget) => CommandManagerNavigationResult;
  canUndoBatch: (batchId: string) => boolean;
  undoBatch: (batchId: string) => CommandManagerNavigationResult;
  rollbackLatestBatchEntry: (batchId: string) => CommandManagerNavigationResult;
  breakMerge: () => void;

  setSelectedNodeIds: (nodeIds: readonly string[]) => boolean;
  clearSelection: () => boolean;
  setActiveTool: (tool: EditorTool) => boolean;
  setSnappingEnabled: (enabled: boolean) => boolean;
  setSnappingThresholdPx: (thresholdPx: number) => boolean;
  copySelectedNodes: () => CopySelectedNodesResult;
  pasteClipboard: () => DocumentCommandExecutionResult<PasteNodesCommandOutput>;
  dispatchHotkeyAction: (action: HeadlessHotkeyAction) => void;

  setCanvasSizeMode: (mode: CanvasSizeMode) => CommandResult;
  setCanvasFixedSize: (width: number, height: number) => CommandResult;
  setCanvasBackgroundColor: (color: string) => CommandResult;
  saveScenario: (scenario: SimulationScenario) => CommandResult;
  setCanvasPurpose: (purpose: CanvasPurpose) => CommandResult;
  setStyleRules: (id: string, rules: StyleRule[]) => CommandResult;
  setEmphasis: (
    id: string,
    rule: import("@ek-aiot/2d-editor-core").Emphasis | null,
  ) => CommandResult;
  setTrace: (id: string, rule: import("@ek-aiot/2d-editor-core").PathTrace | null) => CommandResult;
  setCustomEffect: (
    id: string,
    rule: import("@ek-aiot/2d-editor-core").CustomEffect | null,
  ) => CommandResult;
  setMechanical: (
    id: string,
    rule: import("@ek-aiot/2d-editor-core").Mechanical | null,
  ) => CommandResult;
  setRangeFill: (
    id: string,
    rule: import("@ek-aiot/2d-editor-core").RangeFill | null,
  ) => CommandResult;
  setBodyTransform: (id: string, rule: BodyTransform | null) => CommandResult;
  manageMotion: (keys: string[], action: MotionBatchAction) => CommandResult;
  setFrameAsset: (id: string, asset: FrameAsset | null) => CommandResult;
  setBitmapLayers: (id: string, layers: BitmapLayer[] | null) => CommandResult;
  setSvgPart: (id: string, part: SvgPartChange) => CommandResult;
  setRotationRule: (id: string, rule: RotationRule | null) => CommandResult;
  setCanvasUnderlay: (
    input: SetCanvasUnderlayInput,
  ) => CommandResult<SetCanvasUnderlayCommandOutput>;
  removeCanvasUnderlay: () => CommandResult;
  updateCanvasUnderlay: (input: UpdateCanvasUnderlayInput) => CommandResult;
  setGridEnabled: (enabled: boolean) => CommandResult;
  setGridSize: (size: number) => CommandResult;
  setGridColor: (color: string) => CommandResult;
  setGridOpacity: (opacity: number) => CommandResult;
  setGridStrokeWidth: (strokeWidth: number) => CommandResult;

  addNodeFromMaterial: (
    params: AddNodeFromMaterialParams,
  ) => CommandResult<AddNodeFromMaterialCommandOutput>;
  patchNodeText: (params: { readonly id: string; readonly text: string }) => CommandResult;
  setNodesName: (params: {
    readonly targetIds: readonly string[];
    readonly name: string;
  }) => CommandResult;
  patchInstanceConnectionPort: (params: {
    readonly nodeId: string;
    readonly portId: string;
    readonly patch: UpdateInstanceConnectionPortPatch;
    readonly catalog?: ConnectionPortCatalog;
  }) => CommandResult;
  deleteInstanceConnectionPort: (params: {
    readonly nodeId: string;
    readonly portId: string;
  }) => CommandResult<DeleteInstanceConnectionPortCommandOutput>;
  addInstanceConnectionPort: (params: {
    readonly nodeId: string;
    readonly port: AddInstanceConnectionPortDefinition;
    readonly catalog?: ConnectionPortCatalog;
  }) => CommandResult<AddInstanceConnectionPortCommandOutput>;

  addNodeDataBinding: (params: {
    readonly nodeId: string;
    readonly propertyName?: string;
    readonly fallbackPropertyName?: string;
    readonly propertyId?: string;
    readonly unit?: string;
    readonly showLabel?: boolean;
    readonly relativeVisual?: Partial<DataBindingItem["relativeVisual"]>;
  }) => CommandResult<AddNodeDataBindingCommandOutput>;
  patchNodeDataBinding: (params: {
    readonly nodeId: string;
    readonly binding: DataBindingItem;
  }) => CommandResult;
  removeNodeDataBinding: (params: {
    readonly nodeId: string;
    readonly bindingId: string;
  }) => CommandResult;

  createDataConnection: (
    params: CreateDataConnectionCommandInput,
  ) => CommandResult<CreateDataConnectionCommandOutput>;
  updateDataConnection: (params: UpdateDataConnectionCommandInput) => CommandResult;
  duplicateDataConnection: (
    params: DuplicateDataConnectionCommandInput,
  ) => CommandResult<DuplicateDataConnectionCommandOutput>;
  deleteDataConnection: (params: DeleteDataConnectionCommandInput) => CommandResult;
  saveDataDeviceEndpoint: (params: SaveDataDeviceEndpointCommandInput) => CommandResult;
  setNodeDeviceBinding: (params: SetNodeDeviceBindingCommandInput) => CommandResult;
  clearNodeDeviceBinding: (params: ClearNodeDeviceBindingCommandInput) => CommandResult;

  moveNodes: (patches: MoveNodesCommandInput) => CommandResult;
  transformNodes: (patches: TransformNodesCommandInput) => CommandResult;
  patchNodesAppearance: (patches: PatchNodesAppearanceCommandInput) => CommandResult;
  setNodeVisible: (params: { readonly nodeId: string; readonly visible: boolean }) => CommandResult;
  alignSelectedNodes: (params: { readonly kind: AlignKind }) => CommandResult;
  distributeSelectedNodes: (params: { readonly kind: DistributeKind }) => CommandResult;
  matchSelectedSizes: (params: { readonly kind: MatchSizeKind }) => CommandResult;

  applyLayerPatches: (patches: readonly LayerPatch[]) => CommandResult;
  applyLayerReorder: (kind: LayerReorderKind) => CommandResult;
  applyLayerStepMove: (kind: LayerStepMoveKind) => CommandResult;
  bringSelectedToFront: () => CommandResult;
  sendSelectedToBack: () => CommandResult;
  bringSelectedForward: () => CommandResult;
  sendSelectedBackward: () => CommandResult;

  addPipeFromWorldPoints: (params: AddPipeCommandInput) => CommandResult<AddPipeCommandOutput>;
  createTopologyConnection: (
    params: CreateTopologyConnectionCommandInput,
  ) => CommandResult<CreateTopologyConnectionCommandOutput>;
  reconnectTopologyConnection: (params: ReconnectTopologyConnectionCommandInput) => CommandResult;
  promoteVisualConnection: (
    params: PromoteVisualConnectionCommandInput,
  ) => CommandResult<PromoteVisualConnectionCommandOutput>;
  rerouteConnection: (params: RerouteConnectionCommandInput) => CommandResult;
  patchPipeFromWorldPoints: (params: UpdatePipeGeometryCommandInput) => CommandResult;
  patchPipeGeometryStyle: (params: {
    readonly id: string;
    readonly patch: PipeStylePatch;
  }) => CommandResult;

  deleteSelectedNodes: () => CommandResult;
  setSelectedNodesVisible: (visible: boolean) => CommandResult;
  nudgeSelectedNodes: (params: { readonly dx: number; readonly dy: number }) => CommandResult;
};

export type EditorController = {
  subscribe: (listener: EditorControllerListener) => () => void;
  subscribeDocumentChanges: (listener: EditorControllerDocumentChangeListener) => () => void;
  getSnapshot: () => EditorControllerSnapshot;
  exportDocument: () => EditorDocument;
  importDocument: (document: EditorDocument) => CommandResult;
  resetDocument: (
    document: EditorDocument,
    options: CommandManagerResetOptions,
  ) => CommandManagerLifecycleResult;
  setMode: (mode: EditorMode) => boolean;
  setBindingValues: (
    values: BindingValues,
    nodeValues?: NodeBindingValues,
    nodeEnumLabels?: NodeBindingEnumLabels,
    pipeValues?: PipeBindingValues,
    issues?: FeedbackIssues,
  ) => boolean;
  setMaterials: (materials: readonly DeepReadonly<MaterialItem>[]) => boolean;
  actions: EditorControllerActions;
};

function normalizeMode(mode: EditorMode | undefined): EditorMode {
  if (mode === EditorMode.EDIT || mode === EditorMode.PREVIEW || mode === EditorMode.DISPLAY) {
    return mode;
  }
  return EditorMode.EDIT;
}

function cloneBindingValues(values: BindingValues | undefined): ReadonlyBindingValues {
  return Object.freeze({ ...(values ?? {}) });
}

function cloneNodeBindingValues(values: NodeBindingValues | undefined): ReadonlyNodeBindingValues {
  if (!values) return Object.freeze({});
  const result: Record<string, Readonly<Record<string, BindingValues[string]>>> = {};
  for (const [nodeId, entries] of Object.entries(values)) {
    result[nodeId] = Object.freeze({ ...entries });
  }
  return Object.freeze(result);
}

function cloneNodeEnumLabels(
  labels: NodeBindingEnumLabels | undefined,
): ReadonlyNodeBindingEnumLabels {
  if (!labels) return Object.freeze({});
  const result: Record<string, Readonly<Record<string, string>>> = {};
  for (const [nodeId, entries] of Object.entries(labels)) {
    result[nodeId] = Object.freeze({ ...entries });
  }
  return Object.freeze(result);
}

function clonePipeBindingValues(values: PipeBindingValues | undefined): ReadonlyPipeBindingValues {
  if (!values) return Object.freeze({});
  const result: Record<string, Readonly<PipeRuntimeValues>> = {};
  for (const [nodeId, entry] of Object.entries(values)) {
    result[nodeId] = Object.freeze({
      ...(entry.flow !== undefined ? { flow: entry.flow } : {}),
      ...(entry.speed !== undefined ? { speed: entry.speed } : {}),
    });
  }
  return Object.freeze(result);
}

function arePipeBindingValuesEqual(
  left: ReadonlyPipeBindingValues,
  right: ReadonlyPipeBindingValues,
): boolean {
  if (left === right) return true;
  const leftNodeIds = Object.keys(left);
  const rightNodeIds = Object.keys(right);
  if (leftNodeIds.length !== rightNodeIds.length) return false;
  return leftNodeIds.every((nodeId) => {
    if (!Object.prototype.hasOwnProperty.call(right, nodeId)) return false;
    const leftEntry = left[nodeId];
    const rightEntry = right[nodeId];
    if (!leftEntry || !rightEntry) return leftEntry === rightEntry;
    return (
      Object.is(leftEntry.flow, rightEntry.flow) && Object.is(leftEntry.speed, rightEntry.speed)
    );
  });
}

function areBindingValuesEqual(left: ReadonlyBindingValues, right: ReadonlyBindingValues): boolean {
  if (left === right) return true;
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) return false;
  return leftKeys.every(
    (key) => Object.prototype.hasOwnProperty.call(right, key) && Object.is(left[key], right[key]),
  );
}

function areNestedRecordsEqual<TValue>(
  left: Readonly<Record<string, Readonly<Record<string, TValue>>>>,
  right: Readonly<Record<string, Readonly<Record<string, TValue>>>>,
): boolean {
  if (left === right) return true;
  const leftNodeIds = Object.keys(left);
  const rightNodeIds = Object.keys(right);
  if (leftNodeIds.length !== rightNodeIds.length) return false;
  return leftNodeIds.every((nodeId) => {
    if (!Object.prototype.hasOwnProperty.call(right, nodeId)) return false;
    const leftEntry = left[nodeId];
    const rightEntry = right[nodeId];
    if (!leftEntry || !rightEntry) return leftEntry === rightEntry;
    const leftKeys = Object.keys(leftEntry);
    const rightKeys = Object.keys(rightEntry);
    if (leftKeys.length !== rightKeys.length) return false;
    return leftKeys.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(rightEntry, key) &&
        Object.is(leftEntry[key], rightEntry[key]),
    );
  });
}

function cloneMaterial(material: ReadonlyMaterial): MaterialItem {
  return cloneMaterialItem(material);
}

function areConnectionPortsEqual(
  left: ReadonlyMaterial["connectionPorts"],
  right: ReadonlyMaterial["connectionPorts"],
): boolean {
  if (left === right) return true;
  if (!left || !right || left.length !== right.length) return false;
  return left.every((port, index) => {
    const other = right[index];
    return (
      other !== undefined &&
      port.id === other.id &&
      port.name === other.name &&
      port.description === other.description &&
      port.role === other.role &&
      port.category === other.category &&
      port.medium === other.medium &&
      port.position.x === other.position.x &&
      port.position.y === other.position.y &&
      port.outward.x === other.outward.x &&
      port.outward.y === other.outward.y
    );
  });
}

function areMaterialsEqual(
  left: readonly ReadonlyMaterial[],
  right: readonly ReadonlyMaterial[],
): boolean {
  if (left === right) return true;
  if (left.length !== right.length) return false;
  return left.every((material, index) => {
    const other = right[index];
    return (
      other !== undefined &&
      material.type === other.type &&
      material.name === other.name &&
      material.category === other.category &&
      material.thumbnail === other.thumbnail &&
      material.defaultVisual.width === other.defaultVisual.width &&
      material.defaultVisual.height === other.defaultVisual.height &&
      material.defaultVisual.renderType === other.defaultVisual.renderType &&
      material.defaultVisual.src === other.defaultVisual.src &&
      material.defaultVisual.panelOffSrc === other.defaultVisual.panelOffSrc &&
      areConnectionPortsEqual(material.connectionPorts, other.connectionPorts)
    );
  });
}

function buildSnapshot(
  revision: number,
  facadeSnapshot: HeadlessEditorSnapshot,
  mode: EditorMode,
  bindingValues: ReadonlyBindingValues,
  nodeBindingValues: ReadonlyNodeBindingValues,
  nodeEnumLabels: ReadonlyNodeBindingEnumLabels,
  pipeBindingValues: ReadonlyPipeBindingValues,
  feedbackIssues: FeedbackIssues,
  stageProjectionRevision: number,
  activeStageProjection: ControlDraftStageProjection | null,
  previousSnapshot?: EditorControllerSnapshot,
): EditorControllerSnapshot {
  const selectionSourcesUnchanged =
    previousSnapshot?.document.nodes === facadeSnapshot.document.nodes &&
    previousSnapshot.selectedNodeIds === facadeSnapshot.session.selectedNodeIds;
  let selectedNodes: readonly ReadonlyNode[];
  let singleSelectedNode: ReadonlyNode | null;
  if (selectionSourcesUnchanged) {
    selectedNodes = previousSnapshot.selectedNodes;
    singleSelectedNode = previousSnapshot.singleSelectedNode;
  } else {
    const nodeById = new Map<string, ReadonlyNode>();
    for (const node of facadeSnapshot.document.nodes) nodeById.set(node.id, node);
    const nextSelectedNodes: ReadonlyNode[] = [];
    for (const id of facadeSnapshot.session.selectedNodeIds) {
      const node = nodeById.get(id);
      if (node) nextSelectedNodes.push(node);
    }
    Object.freeze(nextSelectedNodes);
    selectedNodes = nextSelectedNodes;
    singleSelectedNode = selectedNodes.length === 1 ? (selectedNodes[0] ?? null) : null;
  }

  const materials = facadeSnapshot.session.materials;
  const singleSelectedMaterial =
    selectionSourcesUnchanged && previousSnapshot.materials === materials
      ? previousSnapshot.singleSelectedMaterial
      : singleSelectedNode
        ? (materials.find((material) => material.type === singleSelectedNode.type) ?? null)
        : null;
  const stageProjection: EditorControllerStageProjection = Object.freeze({
    canvas: activeStageProjection?.canvas ?? facadeSnapshot.document.canvas,
    nodes: activeStageProjection?.nodes ?? facadeSnapshot.document.nodes,
    selectedNodeIds: facadeSnapshot.session.selectedNodeIds,
    activeTool: facadeSnapshot.session.activeTool,
    snapping: facadeSnapshot.session.snapping,
    materials,
  });

  return Object.freeze({
    revision,
    documentRevision: facadeSnapshot.documentRevision,
    stageProjectionRevision,
    document: facadeSnapshot.document,
    session: facadeSnapshot.session,
    mode,
    bindingValues,
    nodeBindingValues,
    nodeEnumLabels,
    pipeBindingValues,
    feedbackIssues,
    materials,
    capabilities: facadeSnapshot.capabilities,
    selectedNodeIds: facadeSnapshot.session.selectedNodeIds,
    selectedNodes,
    singleSelectedNode,
    singleSelectedMaterial,
    stageProjection,
  });
}

function commandPreparationFailure<TOutput extends JsonValue>(
  error: unknown,
): DocumentCommandExecutionResult<TOutput> {
  return Object.freeze({
    status: "failed",
    reason: DocumentCommandFailureReason.INVALID_COMMAND,
    message: error instanceof Error ? error.message : "Could not prepare document command",
  });
}

function getControllerStageCancelSlot(controller: EditorController): StageCancelSlot {
  const slot = controllerStageCancelSlots.get(controller);
  if (!slot) throw new TypeError("Unknown editor controller");
  return slot;
}

// Package-private bridge used by CanvasHost and the control coordinator.
export function registerEditorControllerStageCancel(
  controller: EditorController,
  cancel: StageCancelCallback,
): () => void {
  const slot = getControllerStageCancelSlot(controller);
  slot.current = cancel;
  let registered = true;
  return () => {
    if (!registered) return;
    registered = false;
    if (slot.current === cancel) slot.current = null;
  };
}

// Package-private lifecycle entry point; it intentionally is not re-exported from the package root.
export function cancelEditorControllerStagePreview(controller: EditorController): void {
  getControllerStageCancelSlot(controller).current?.();
}

// Package-private stage request path: the stage owns cleanup for its completed interaction.
export function setEditorControllerActiveToolFromStage(
  controller: EditorController,
  tool: EditorTool,
): boolean {
  const setTool = controllerStageToolSetters.get(controller);
  if (!setTool) throw new TypeError("Unknown editor controller");
  return setTool(tool);
}

function getControllerControlDraftCoordinator(
  controller: EditorController,
): ControlDraftCoordinator {
  const coordinator = controllerControlDraftCoordinators.get(controller);
  if (!coordinator) throw new TypeError("Unknown editor controller");
  return coordinator;
}

// Package-private control port used by React draft hooks and provider lifecycle cleanup.
export function getEditorControllerControlDraftCoordinator(
  controller: EditorController,
): ControlDraftCoordinator {
  return getControllerControlDraftCoordinator(controller);
}

export function cancelEditorControllerControlDraft(controller: EditorController): boolean {
  return getControllerControlDraftCoordinator(controller).cancelActive();
}

export function createEditorController(
  options: CreateEditorControllerOptions = {},
): EditorController {
  const facade = createHeadlessEditor({
    ...(options.initialDocument === undefined ? {} : { initialDocument: options.initialDocument }),
    ...(options.initialSession === undefined ? {} : { initialSession: options.initialSession }),
  });
  let mode = normalizeMode(options.initialMode);
  let bindingValues = cloneBindingValues(options.initialBindingValues);
  let nodeBindingValues = cloneNodeBindingValues(undefined);
  let nodeEnumLabels = cloneNodeEnumLabels(undefined);
  let feedbackIssues: FeedbackIssues = Object.freeze({});
  let pipeBindingValues = clonePipeBindingValues(undefined);
  let revision = 0;
  let stageProjectionRevision = 0;
  let activeStageProjection: ControlDraftStageProjection | null = null;
  let draftCommitPending = false;
  let pendingDocumentEvent: DocumentChangeEvent | null = null;
  let cachedSnapshot = buildSnapshot(
    revision,
    facade.getSnapshot(),
    mode,
    bindingValues,
    nodeBindingValues,
    nodeEnumLabels,
    pipeBindingValues,
    feedbackIssues,
    stageProjectionRevision,
    activeStageProjection,
  );
  const stageCancelSlot: StageCancelSlot = { current: null };

  const snapshotListeners = new Set<EditorControllerListener>();
  const documentListeners = new Set<EditorControllerDocumentChangeListener>();

  function notifySnapshotListeners(listeners: readonly EditorControllerListener[]): void {
    for (const listener of listeners) {
      try {
        listener();
      } catch {
        // A consumer listener cannot roll back or block an already committed transition.
      }
    }
  }

  function publishCombinedSnapshot(): void {
    revision += 1;
    cachedSnapshot = buildSnapshot(
      revision,
      facade.getSnapshot(),
      mode,
      bindingValues,
      nodeBindingValues,
      nodeEnumLabels,
      pipeBindingValues,
      feedbackIssues,
      stageProjectionRevision,
      activeStageProjection,
      cachedSnapshot,
    );
    draftCommitPending = false;

    const event = pendingDocumentEvent;
    pendingDocumentEvent = null;
    const currentDocumentListeners = event ? [...documentListeners] : [];
    const currentSnapshotListeners = [...snapshotListeners];

    if (event) {
      for (const listener of currentDocumentListeners) {
        try {
          listener(event);
        } catch {
          // Document observers are isolated from the committed snapshot and each other.
        }
      }
    }
    notifySnapshotListeners(currentSnapshotListeners);
  }

  facade.subscribeDocumentChanges((event) => {
    pendingDocumentEvent = event;
  });
  facade.subscribe(publishCombinedSnapshot);

  function publishViewState(): void {
    revision += 1;
    cachedSnapshot = buildSnapshot(
      revision,
      facade.getSnapshot(),
      mode,
      bindingValues,
      nodeBindingValues,
      nodeEnumLabels,
      pipeBindingValues,
      feedbackIssues,
      stageProjectionRevision,
      activeStageProjection,
      cachedSnapshot,
    );
    notifySnapshotListeners([...snapshotListeners]);
  }

  const controlDraftCoordinator = createControlDraftCoordinator({
    getDocumentRevision: () => facade.getSnapshot().documentRevision,
    cancelStagePreview: () => stageCancelSlot.current?.(),
    applyProjection: (descriptor) => {
      const projection = createControlDraftStageProjection(
        facade.getSnapshot().document,
        descriptor,
      );
      if (!projection) return false;
      activeStageProjection = projection;
      stageProjectionRevision += 1;
      publishViewState();
      return true;
    },
    restoreProjection: (notify) => {
      if (activeStageProjection) {
        activeStageProjection = null;
        stageProjectionRevision += 1;
        if (notify) publishViewState();
      }
      if (!notify) draftCommitPending = true;
    },
    finishCommit: (changed) => {
      if (changed) return;
      draftCommitPending = false;
      publishViewState();
    },
  });

  function subscribe(listener: EditorControllerListener): () => void {
    snapshotListeners.add(listener);
    return () => {
      snapshotListeners.delete(listener);
    };
  }

  function subscribeDocumentChanges(listener: EditorControllerDocumentChangeListener): () => void {
    documentListeners.add(listener);
    return () => {
      documentListeners.delete(listener);
    };
  }

  function cancelStagePreview(): void {
    stageCancelSlot.current?.();
  }

  function cancelAllPreviews(): void {
    controlDraftCoordinator.cancelActive();
    cancelStagePreview();
  }

  function executeCreatedCommand<TOutput extends JsonValue>(
    createCommand: () => DocumentCommand<TOutput>,
  ): DocumentCommandExecutionResult<TOutput> {
    try {
      const command = createCommand();
      if (!draftCommitPending) cancelAllPreviews();
      return facade.execute(command);
    } catch (error) {
      return commandPreparationFailure<TOutput>(error);
    }
  }

  function selectedTargetIds(): readonly string[] {
    return Object.freeze([...facade.getSnapshot().session.selectedNodeIds]);
  }

  function setMode(nextMode: EditorMode): boolean {
    const normalized = normalizeMode(nextMode);
    if (normalized === mode) return false;
    cancelAllPreviews();
    mode = normalized;
    publishViewState();
    return true;
  }

  function setBindingValues(
    nextValues: BindingValues,
    nextNodeValues?: NodeBindingValues,
    nextNodeEnumLabels?: NodeBindingEnumLabels,
    nextPipeValues?: PipeBindingValues,
    issues: FeedbackIssues = {},
  ): boolean {
    const normalized = cloneBindingValues(nextValues);
    const normalizedNodeValues = cloneNodeBindingValues(nextNodeValues);
    const normalizedNodeEnumLabels = cloneNodeEnumLabels(nextNodeEnumLabels);
    const normalizedPipeValues = clonePipeBindingValues(nextPipeValues);
    if (
      areBindingValuesEqual(feedbackIssues, issues) &&
      areBindingValuesEqual(bindingValues, normalized) &&
      areNestedRecordsEqual(nodeBindingValues, normalizedNodeValues) &&
      areNestedRecordsEqual(nodeEnumLabels, normalizedNodeEnumLabels) &&
      arePipeBindingValuesEqual(pipeBindingValues, normalizedPipeValues)
    ) {
      return false;
    }
    bindingValues = normalized;
    nodeBindingValues = normalizedNodeValues;
    nodeEnumLabels = normalizedNodeEnumLabels;
    feedbackIssues = Object.freeze({ ...issues });
    pipeBindingValues = normalizedPipeValues;
    publishViewState();
    return true;
  }

  function importDocument(document: EditorDocument): CommandResult {
    return executeCreatedCommand(() => createReplaceDocumentCommand(document));
  }

  function resetDocument(
    document: EditorDocument,
    resetOptions: CommandManagerResetOptions,
  ): CommandManagerLifecycleResult {
    cancelAllPreviews();
    return facade.resetDocument(document, resetOptions);
  }

  const actions: EditorControllerActions = {
    execute: (command, executeOptions) => {
      if (!draftCommitPending) cancelAllPreviews();
      return facade.execute(command, executeOptions);
    },
    undo: () => {
      cancelAllPreviews();
      return facade.undo();
    },
    redo: () => {
      cancelAllPreviews();
      return facade.redo();
    },
    getResolvedHistoryTargets: () => facade.getResolvedHistoryTargets(),
    undoResolved: (target) => {
      cancelAllPreviews();
      return facade.undoResolved(target);
    },
    redoResolved: (target) => {
      cancelAllPreviews();
      return facade.redoResolved(target);
    },
    canUndoBatch: (batchId) => facade.canUndoBatch(batchId),
    undoBatch: (batchId) => {
      cancelAllPreviews();
      return facade.undoBatch(batchId);
    },
    rollbackLatestBatchEntry: (batchId) => {
      cancelAllPreviews();
      return facade.rollbackLatestBatchEntry(batchId);
    },
    breakMerge: () => facade.breakMerge(),
    setSelectedNodeIds: (nodeIds) => {
      const selectedNodeIds = facade.getSnapshot().session.selectedNodeIds;
      if (
        selectedNodeIds.length === nodeIds.length &&
        selectedNodeIds.every((id, index) => id === nodeIds[index])
      ) {
        return false;
      }
      cancelAllPreviews();
      return facade.setSelectedNodeIds(Object.freeze([...nodeIds]));
    },
    clearSelection: () => {
      if (facade.getSnapshot().session.selectedNodeIds.length === 0) return false;
      cancelAllPreviews();
      return facade.clearSelection();
    },
    setActiveTool: (tool) => {
      if (facade.getSnapshot().session.activeTool === tool) return false;
      cancelAllPreviews();
      return facade.setActiveTool(tool);
    },
    setSnappingEnabled: (enabled) => facade.setSnappingEnabled(enabled),
    setSnappingThresholdPx: (thresholdPx) => facade.setSnappingThresholdPx(thresholdPx),
    copySelectedNodes: () => facade.copySelectedNodes(),
    pasteClipboard: () => {
      cancelAllPreviews();
      return facade.pasteClipboard();
    },
    dispatchHotkeyAction: (action) => {
      if (action.kind !== "copy-selected") cancelAllPreviews();
      facade.dispatchHotkeyAction(action);
    },

    setCanvasSizeMode: (nextMode) =>
      executeCreatedCommand(() => createSetCanvasSizeModeCommand(nextMode)),
    setCanvasFixedSize: (width, height) =>
      executeCreatedCommand(() => createSetCanvasFixedSizeCommand(width, height)),
    setCanvasBackgroundColor: (color) =>
      executeCreatedCommand(() => createSetCanvasBackgroundColorCommand(color)),
    saveScenario: (scenario: SimulationScenario) =>
      executeCreatedCommand(() => createSaveScenarioCommand(scenario)),
    setCanvasPurpose: (purpose) =>
      executeCreatedCommand(() => createSetCanvasPurposeCommand(purpose)),
    setStyleRules: (id, rules) =>
      executeCreatedCommand(() => createSetStyleRulesCommand(id, rules)),
    setEmphasis: (id, rule) => executeCreatedCommand(() => createSetEmphasisCommand(id, rule)),
    setTrace: (id, rule) => executeCreatedCommand(() => createSetTraceCommand(id, rule)),
    setCustomEffect: (id, rule) =>
      executeCreatedCommand(() => createSetCustomEffectCommand(id, rule)),

    setMechanical: (id, rule) => executeCreatedCommand(() => createSetMechanicalCommand(id, rule)),
    setRangeFill: (id, rule) => executeCreatedCommand(() => createSetRangeFillCommand(id, rule)),
    setBodyTransform: (id, rule) =>
      executeCreatedCommand(() => createSetBodyTransformCommand(id, rule)),
    manageMotion: (keys, action) =>
      executeCreatedCommand(() => createManageMotionCommand(keys, action)),
    setFrameAsset: (id, asset) =>
      executeCreatedCommand(() => createSetFrameAssetCommand(id, asset)),
    setBitmapLayers: (id, layers) =>
      executeCreatedCommand(() => createSetBitmapLayersCommand(id, layers)),
    setSvgPart: (id, part) => executeCreatedCommand(() => createSetSvgPartCommand(id, part)),
    setRotationRule: (id, rule) =>
      executeCreatedCommand(() => createSetRotationRuleCommand(id, rule)),
    setCanvasUnderlay: (input) =>
      executeCreatedCommand(() =>
        createSetCanvasUnderlayCommand({
          ...input,
          pageSize: { ...input.pageSize },
        }),
      ),
    removeCanvasUnderlay: () => executeCreatedCommand(() => createRemoveCanvasUnderlayCommand()),
    updateCanvasUnderlay: (input) =>
      executeCreatedCommand(() => createUpdateCanvasUnderlayCommand({ ...input })),
    setGridEnabled: (enabled) => executeCreatedCommand(() => createSetGridEnabledCommand(enabled)),
    setGridSize: (size) => executeCreatedCommand(() => createSetGridSizeCommand(size)),
    setGridColor: (color) => executeCreatedCommand(() => createSetGridColorCommand(color)),
    setGridOpacity: (opacity) => executeCreatedCommand(() => createSetGridOpacityCommand(opacity)),
    setGridStrokeWidth: (strokeWidth) =>
      executeCreatedCommand(() => createSetGridStrokeWidthCommand(strokeWidth)),

    addNodeFromMaterial: (params) => {
      const material = facade
        .getSnapshot()
        .session.materials.find((item) => item.type === params.materialType);
      if (!material) return COMMAND_NO_OP;
      const frozenInput = Object.freeze({
        material: cloneMaterial(material),
        dropWorld: Object.freeze({ ...params.dropWorld }),
        ...(params.textMultiFallback === undefined
          ? {}
          : { textMultiFallback: params.textMultiFallback }),
        ...(params.fallbackTextMultiFallback === undefined
          ? {}
          : { fallbackTextMultiFallback: params.fallbackTextMultiFallback }),
      });
      return executeCreatedCommand(() => createAddNodeFromMaterialCommand(frozenInput));
    },
    patchNodeText: (params) =>
      executeCreatedCommand(() => createSetNodeTextCommand(params.id, params.text)),
    setNodesName: (params) =>
      executeCreatedCommand(() => createSetNodesNameCommand(params.targetIds, params.name)),
    patchInstanceConnectionPort: (params) => {
      const snapshot = facade.getSnapshot();
      const node = snapshot.document.nodes.find((candidate) => candidate.id === params.nodeId);
      const material = snapshot.session.materials.find(
        (candidate) => candidate.type === node?.type,
      );
      return executeCreatedCommand(() =>
        createUpdateInstanceConnectionPortCommand({
          nodeId: params.nodeId,
          portId: params.portId,
          patch: { ...params.patch },
          catalog: params.catalog,
          objectRenderType: material?.defaultVisual.renderType ?? null,
        }),
      );
    },
    deleteInstanceConnectionPort: (params) => {
      const snapshot = facade.getSnapshot();
      const node = snapshot.document.nodes.find((candidate) => candidate.id === params.nodeId);
      const material = snapshot.session.materials.find(
        (candidate) => candidate.type === node?.type,
      );
      return executeCreatedCommand(() =>
        createDeleteInstanceConnectionPortCommand({
          nodeId: params.nodeId,
          portId: params.portId,
          objectRenderType: material?.defaultVisual.renderType ?? null,
        }),
      );
    },
    addInstanceConnectionPort: (params) => {
      const snapshot = facade.getSnapshot();
      const node = snapshot.document.nodes.find((candidate) => candidate.id === params.nodeId);
      const material = snapshot.session.materials.find(
        (candidate) => candidate.type === node?.type,
      );
      return executeCreatedCommand(() =>
        createAddInstanceConnectionPortCommand({
          nodeId: params.nodeId,
          existingPortIds: node?.connectionPorts?.map((port) => port.id) ?? [],
          port: structuredClone(params.port),
          catalog: params.catalog,
          objectRenderType: material?.defaultVisual.renderType ?? null,
        }),
      );
    },

    addNodeDataBinding: (params) =>
      executeCreatedCommand(() => createAddNodeDataBindingCommand({ ...params })),
    patchNodeDataBinding: (params) =>
      executeCreatedCommand(() => createUpdateNodeDataBindingCommand({ ...params })),
    removeNodeDataBinding: (params) =>
      executeCreatedCommand(() => createRemoveNodeDataBindingCommand({ ...params })),

    createDataConnection: (params) =>
      executeCreatedCommand(() => createCreateDataConnectionCommand(params)),
    updateDataConnection: (params) =>
      executeCreatedCommand(() => createUpdateDataConnectionCommand(params)),
    duplicateDataConnection: (params) =>
      executeCreatedCommand(() => createDuplicateDataConnectionCommand(params)),
    deleteDataConnection: (params) =>
      executeCreatedCommand(() => createDeleteDataConnectionCommand(params)),
    saveDataDeviceEndpoint: (params) =>
      executeCreatedCommand(() => createSaveDataDeviceEndpointCommand(params)),
    setNodeDeviceBinding: (params) =>
      executeCreatedCommand(() => createSetNodeDeviceBindingCommand(params)),
    clearNodeDeviceBinding: (params) =>
      executeCreatedCommand(() => createClearNodeDeviceBindingCommand(params)),

    moveNodes: (patches) =>
      executeCreatedCommand(() =>
        createMoveNodesCommand(patches.map((item) => ({ id: item.id, patch: { ...item.patch } }))),
      ),
    transformNodes: (patches) =>
      executeCreatedCommand(() =>
        createTransformNodesCommand(
          patches.map((item) => ({ id: item.id, patch: { ...item.patch } })),
        ),
      ),
    patchNodesAppearance: (patches) =>
      executeCreatedCommand(() =>
        createPatchNodesAppearanceCommand(
          patches.map((item) => ({ id: item.id, patch: { ...item.patch } })),
        ),
      ),
    setNodeVisible: (params) =>
      executeCreatedCommand(() => createSetNodeVisibleCommand(params.nodeId, params.visible)),
    alignSelectedNodes: (params) => {
      const targetIds = selectedTargetIds();
      return executeCreatedCommand(() => createAlignNodesCommand({ targetIds, ...params }));
    },
    distributeSelectedNodes: (params) => {
      const targetIds = selectedTargetIds();
      return executeCreatedCommand(() => createDistributeNodesCommand({ targetIds, ...params }));
    },
    matchSelectedSizes: (params) => {
      const snapshot = facade.getSnapshot();
      const targetIds = Object.freeze([...snapshot.session.selectedNodeIds]);
      const nodes = snapshot.document.nodes;
      const materials = snapshot.session.materials;
      return executeCreatedCommand(() =>
        createMatchNodeSizesCommand({ targetIds, nodes, materials, ...params }),
      );
    },

    applyLayerPatches: (patches) =>
      executeCreatedCommand(() =>
        createPatchNodeLayersCommand(patches.map((patch) => ({ ...patch }))),
      ),
    applyLayerReorder: (kind) => {
      const targetIds = selectedTargetIds();
      return executeCreatedCommand(() => createReorderNodeLayersCommand({ targetIds, kind }));
    },
    applyLayerStepMove: (kind) => {
      const targetIds = selectedTargetIds();
      return executeCreatedCommand(() => createStepNodeLayersCommand({ targetIds, kind }));
    },
    bringSelectedToFront: () => {
      const targetIds = selectedTargetIds();
      return executeCreatedCommand(() =>
        createReorderNodeLayersCommand({ targetIds, kind: "front" }),
      );
    },
    sendSelectedToBack: () => {
      const targetIds = selectedTargetIds();
      return executeCreatedCommand(() =>
        createReorderNodeLayersCommand({ targetIds, kind: "back" }),
      );
    },
    bringSelectedForward: () => {
      const targetIds = selectedTargetIds();
      return executeCreatedCommand(() =>
        createStepNodeLayersCommand({ targetIds, kind: "forward" }),
      );
    },
    sendSelectedBackward: () => {
      const targetIds = selectedTargetIds();
      return executeCreatedCommand(() =>
        createStepNodeLayersCommand({ targetIds, kind: "backward" }),
      );
    },

    addPipeFromWorldPoints: (params) =>
      executeCreatedCommand(() =>
        createAddPipeCommand({ ...params, points: params.points.map((point) => ({ ...point })) }),
      ),
    createTopologyConnection: (params) =>
      executeCreatedCommand(() =>
        createTopologyConnectionCommand({
          source: { ...params.source },
          target: { ...params.target },
          ...(params.routeMode ? { routeMode: params.routeMode } : {}),
          ...(params.waypoints
            ? {
                waypoints: params.waypoints.map((waypoint) => ({
                  id: waypoint.id,
                  position: { ...waypoint.position },
                })),
              }
            : {}),
        }),
      ),
    reconnectTopologyConnection: (params) =>
      executeCreatedCommand(() =>
        createReconnectTopologyConnectionCommand({
          connectionId: params.connectionId,
          endpoint: params.endpoint,
          replacement: { ...params.replacement },
          ...(params.routeMode ? { routeMode: params.routeMode } : {}),
          ...(params.waypoints
            ? {
                waypoints: params.waypoints.map((waypoint) => ({
                  id: waypoint.id,
                  position: { ...waypoint.position },
                })),
              }
            : {}),
        }),
      ),
    promoteVisualConnection: (params) =>
      executeCreatedCommand(() => createPromoteVisualConnectionCommand(params)),
    rerouteConnection: (params) =>
      executeCreatedCommand(() =>
        createRerouteConnectionCommand({
          connectionId: params.connectionId,
          ...(params.routeMode ? { routeMode: params.routeMode } : {}),
          ...(params.waypoints
            ? {
                waypoints: params.waypoints.map((waypoint) => ({
                  id: waypoint.id,
                  position: { ...waypoint.position },
                })),
              }
            : {}),
        }),
      ),
    patchPipeFromWorldPoints: (params) =>
      executeCreatedCommand(() =>
        createUpdatePipeGeometryCommand({
          ...params,
          pointsWorld: params.pointsWorld.map((point) => ({ ...point })),
        }),
      ),
    patchPipeGeometryStyle: (params) =>
      executeCreatedCommand(() =>
        createUpdatePipeStyleCommand({ id: params.id, patch: { ...params.patch } }),
      ),

    deleteSelectedNodes: () => {
      const targetIds = selectedTargetIds();
      return executeCreatedCommand(() => createDeleteNodesCommand({ targetIds }));
    },
    setSelectedNodesVisible: (visible) => {
      const targetIds = selectedTargetIds();
      return executeCreatedCommand(() => createSetNodesVisibleCommand(targetIds, visible));
    },
    nudgeSelectedNodes: (params) => {
      const targetIds = selectedTargetIds();
      return executeCreatedCommand(() => createNudgeNodesCommand(targetIds, { ...params }));
    },
  };

  const controller: EditorController = {
    subscribe,
    subscribeDocumentChanges,
    getSnapshot: () => cachedSnapshot,
    exportDocument: () => facade.exportDocument(),
    importDocument,
    resetDocument,
    setMode,
    setBindingValues,
    setMaterials: (materials) => {
      if (areMaterialsEqual(facade.getSnapshot().session.materials, materials)) return false;
      cancelAllPreviews();
      return facade.setMaterials(materials);
    },
    actions,
  };
  controllerStageCancelSlots.set(controller, stageCancelSlot);
  controllerStageToolSetters.set(controller, (tool) => {
    if (facade.getSnapshot().session.activeTool === tool) return false;
    controlDraftCoordinator.cancelActive();
    return facade.setActiveTool(tool);
  });
  controllerControlDraftCoordinators.set(controller, controlDraftCoordinator);
  return controller;
}
