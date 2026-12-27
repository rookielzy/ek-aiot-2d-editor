export {
  areEditorDocumentsEqual,
  cloneConnectionPort,
  cloneConnectionPorts,
  cloneAndFreezeJsonValue,
  cloneEditorDocument,
  createDefaultCanvasConfig,
  createReadonlyEditorDocumentSnapshot,
  normalizeEditorDocument,
  normalizeConnectionPorts,
  validateEditorDocument,
} from "./documentValue";
export type {
  EditorDocumentValidationError,
  EditorDocumentValidationErrorCategory,
  EditorDocumentValidationResult,
} from "./documentValue";
export {
  createSetStyleRulesCommand,
  createSetBodyTransformCommand,
  createSetMotionEventsCommand,
  createSetEmphasisCommand,
  createSetTraceCommand,
  createSetTravelCommand,
  createSetCustomEffectCommand,
  createSetMechanicalCommand,
  createSetRangeFillCommand,
  createApplySequencePlanCommand,
  createSequenceGroupCommand,
  createSetSequenceStepCommand,
  createSaveScenarioCommand,
  createSetCanvasPurposeCommand,
  createManageMotionCommand,
  type MotionBatchAction,
  createSetFrameAssetCommand,
  createSetBitmapLayersCommand,
  createSetSvgPartCommand,
  createSetRotationRuleCommand,
} from "./motionCommands";
export { CommandManager } from "./commandManager";
export { areResolvedHistoryTargetsEqual } from "./history";
export type { ResolvedHistoryTarget, ResolvedHistoryTargets } from "./history";
export type {
  CommandManagerDocumentChangeListener,
  CommandManagerExecuteOptions,
  CommandManagerLifecycleResult,
  CommandManagerListenerError,
  CommandManagerListenerErrorObserver,
  CommandManagerNavigationResult,
  CommandManagerOptions,
  CommandManagerResetOptions,
  CommandManagerSnapshot,
  CommandManagerSnapshotListener,
} from "./commandManager";
export { DocumentCommandFailureReason } from "./types";
export type {
  AnyReadonlyJsonValue,
  DeepReadonly,
  DocumentChangeEvent,
  DocumentCommand,
  DocumentCommandDomainError,
  DocumentCommandChangeEvent,
  DocumentCommandExecutionResult,
  DocumentCommandHistoryMetadata,
  DocumentCommandMergeDescriptor,
  DocumentCommandOperation,
  DocumentCommandSelectionHint,
  DocumentLifecycleChangeEvent,
  DocumentLifecycleType,
  JsonPrimitive,
  JsonValue,
  JsonValueIsolationError,
  JsonValueIsolationErrorCategory,
  JsonValueIsolationResult,
  ReadonlyEditorDocument,
  ReadonlyJsonValue,
  ReadonlyNodeIdList,
  TypedJsonValueIsolationResult,
} from "./types";
export {
  createSetCanvasBackgroundColorCommand,
  createSetCanvasFixedSizeCommand,
  createSetCanvasSizeModeCommand,
  createSetGridColorCommand,
  createSetGridEnabledCommand,
  createSetGridOpacityCommand,
  createSetGridSizeCommand,
  createSetGridStrokeWidthCommand,
  createUpdateCanvasSettingsCommand,
} from "./canvasCommands";
export type { UpdateCanvasSettingsInput } from "./canvasCommands";
export {
  createRemoveCanvasUnderlayCommand,
  createSetCanvasUnderlayCommand,
  createUpdateCanvasUnderlayCommand,
} from "./underlayCommands";
export type {
  SetCanvasUnderlayCommandOutput,
  SetCanvasUnderlayInput,
  UpdateCanvasUnderlayInput,
} from "./underlayCommands";
export {
  ConnectionPortCommandErrorCode,
  createAddInstanceConnectionPortCommand,
  createDeleteInstanceConnectionPortCommand,
  createUpdateInstanceConnectionPortCommand,
  isInstanceConnectionPortEditableNode,
} from "./connectionPortCommands";
export type {
  ConnectionPortCommandErrorCode as ConnectionPortCommandErrorCodeType,
  AddInstanceConnectionPortCommandInput,
  AddInstanceConnectionPortCommandOutput,
  AddInstanceConnectionPortDefinition,
  DeleteInstanceConnectionPortCommandInput,
  DeleteInstanceConnectionPortCommandOutput,
  InstanceConnectionPortEditableNode,
  UpdateInstanceConnectionPortCommandInput,
  UpdateInstanceConnectionPortCommandOutput,
  UpdateInstanceConnectionPortPatch,
} from "./connectionPortCommands";
export {
  createAddNodeFromMaterialCommand,
  createSetNodeTextCommand,
  createSetNodesNameCommand,
  createSetNodesTextCommand,
} from "./nodeCommands";
export type {
  AddNodeFromMaterialCommandInput,
  AddNodeFromMaterialCommandOutput,
} from "./nodeCommands";
export {
  buildDataBindingPositionPatch,
  computeNextDataBindingPosition,
  createAddNodeDataBindingCommand,
  createRemoveNodeDataBindingCommand,
  createUpdateNodeDataBindingCommand,
} from "./bindingCommands";
export type { AddNodeDataBindingCommandOutput } from "./bindingCommands";
export {
  DataSourceCommandErrorCode,
  createClearNodeDeviceBindingCommand,
  createCreateDataConnectionCommand,
  createDeleteDataConnectionCommand,
  createDuplicateDataConnectionCommand,
  createSaveDataDeviceEndpointCommand,
  createSetNodeDeviceBindingCommand,
  createUpdateDataConnectionCommand,
} from "./dataSourceCommands";
export type {
  ClearNodeDeviceBindingCommandInput,
  CreateDataConnectionCommandInput,
  CreateDataConnectionCommandOutput,
  DataSourceCommandErrorCode as DataSourceCommandErrorCodeType,
  DeleteDataConnectionCommandInput,
  DuplicateDataConnectionCommandInput,
  DuplicateDataConnectionCommandOutput,
  SaveDataDeviceEndpointCommandInput,
  SetNodeDeviceBindingCommandInput,
  UpdateDataConnectionCommandInput,
} from "./dataSourceCommands";
export { createReplaceDocumentCommand } from "./documentCommands";
export {
  createAlignNodesCommand,
  createDistributeNodesCommand,
  createMatchNodeSizesCommand,
  createMoveNodesCommand,
  createNudgeNodesCommand,
  createPatchNodesAppearanceCommand,
  createSetNodeVisibleCommand,
  createSetNodesVisibleCommand,
  createTransformNodesCommand,
} from "./geometryCommands";
export {
  createAddPipeCommand,
  createUpdatePipeGeometryCommand,
  createUpdatePipeStyleCommand,
} from "./pipeCommands";
export {
  createPromoteVisualConnectionCommand,
  createReconnectTopologyConnectionCommand,
  createRerouteConnectionCommand,
  createTopologyBranchCommand,
  createTopologyConnectionCommand,
} from "./topologyCommands";
export type {
  CreateTopologyBranchCommandInput,
  CreateTopologyBranchCommandOutput,
  CreateTopologyBranchConnectionInput,
  CreateTopologyConnectionCommandInput,
  CreateTopologyConnectionCommandOutput,
  PromoteVisualConnectionCommandInput,
  PromoteVisualConnectionCommandOutput,
  ReconnectTopologyConnectionCommandInput,
  RerouteConnectionCommandInput,
  TopologyBranchEndpointInput,
  UpdateTopologyConnectionCommandOutput,
} from "./topologyCommands";
export {
  classifyTopologyConnectionPort,
  FIRST_ENABLED_CONNECTION_CATEGORY,
  isTopologyPortOccupied,
} from "./topologyCompatibility";
export type {
  TopologyConnectionPortAvailability,
  TopologyConnectionPortCandidate,
  TopologyConnectionPortDescriptor,
} from "./topologyCompatibility";
export type {
  AddPipeCommandInput,
  AddPipeCommandOutput,
  PipeStylePatch,
  UpdatePipeGeometryCommandInput,
  UpdatePipeStyleCommandInput,
} from "./pipeCommands";
export {
  createPatchNodeLayersCommand,
  getLayerMoveAvailability,
  createReorderNodeLayersCommand,
  createStepNodeLayersCommand,
} from "./layerCommands";
export type {
  LayerPatch,
  LayerReorderKind,
  LayerStepMoveKind,
  PatchNodeLayersCommandInput,
  ReorderNodeLayersCommandInput,
  StepNodeLayersCommandInput,
} from "./layerCommands";
export type {
  AlignKind,
  AlignNodesCommandInput,
  DistributeKind,
  DistributeNodesCommandInput,
  MatchNodeSizesCommandInput,
  MatchSizeKind,
  MoveNodesCommandInput,
  MoveNodesCommandPatch,
  PatchNodesAppearanceCommandInput,
  PatchNodesAppearanceCommandPatch,
  TransformNodesCommandInput,
  TransformNodesCommandPatch,
} from "./geometryCommands";
export { createDeleteNodesCommand, createPasteNodesCommand } from "./clipboardCommands";
export type {
  DeleteNodesCommandInput,
  DeleteNodesCommandOutput,
  PasteNodesCommandInput,
  PasteNodesCommandOutput,
} from "./clipboardCommands";

export { listMotionRules, type MotionRow } from "../runtime/motionManager";
export {
  motionReferences,
  saveMotionEntry,
  deleteMotionEntry,
  planMotionEntry,
  projectMotionLibraryWorkbench,
  detachMotionTemplate,
  planMotionCopy,
  type CopyIssue,
  type CopyOptions,
  type DeviceLookup,
  type MotionLibraryEntryProjection,
  type MotionLibraryWorkbenchProjection,
  type MotionTemplateReferenceSummary,
} from "./motionCopy";

export {
  checkMotionPublish,
  type MotionPublishCode,
  type MotionPublishIssue,
  type MotionPublishOptions,
} from "../runtime/motionPublish";
