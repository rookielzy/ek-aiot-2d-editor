export type {
  ReactEditorShellContext,
  ReactEditorToolbarAction,
  ReactEditorShellPanels,
} from "./hostExtensions";
export type { EditorThemeMode } from "./theme";
export { ReactEditorShell } from "./ReactEditorShell";
export type { ReactEditorAgentConfigInput, ReactEditorShellProps } from "./ReactEditorShell";
export type {
  AgentDiagnostic,
  AgentDiagnosticCode,
  AgentDiagnosticReceiver,
  AgentDocumentCommitRequest,
  AgentDocumentCommitResult,
  DocumentCommitAdapter,
} from "@ek-aiot/2d-editor-agent";

export { EditorToolbar } from "./components/EditorToolbar";
export type { EditorToolbarProps, PngPixelRatio } from "./components/EditorToolbar";

export { CanvasHost } from "./CanvasHost";
export type { CanvasHostProps } from "./CanvasHost";

export { createEditorController } from "./controller/editorController";
export type {
  CreateEditorControllerOptions,
  EditorController,
  EditorControllerActions,
  EditorControllerDocumentChangeListener,
  EditorControllerListener,
  EditorControllerSnapshot,
  EditorControllerStageProjection,
} from "./controller/editorController";

export { createReactEditorToolPort } from "./agent/editorToolPort";
export type {
  AgentHighlightCandidate,
  AgentHighlightRequest,
  CreateReactEditorToolPortOptions,
  ReactEditorToolExecutor,
  ReactEditorToolHighlightPort,
} from "./agent/editorToolPort";

export {
  CanvasSizeMode,
  CanvasUnderlayKind,
  CONNECTION_ROUTER_GEOMETRY_EPSILON,
  DEFAULT_CONNECTION_ROUTE_CLEARANCE,
  DEFAULT_CONNECTION_ROUTE_LEAD_LENGTH,
  ConnectionPortRole,
  ConnectionPortCommandErrorCode,
  ConnectionRouteMode,
  EditorLayout,
  EditorMode,
  EditorSchemaVersion,
  EditorTool,
  FIRST_ENABLED_CONNECTION_CATEGORY,
  MaterialCategory,
  PipeFlowSpeedMode,
  RuntimeVisualRuleMode,
  RuntimeVisualRuleTarget,
  UNDERLAY_MAX_WORLD_SIZE,
  UNDERLAY_PX_PER_PT,
  classifyTopologyConnectionPort,
  connectionRouter,
  createDefaultConnectionPortCatalog,
  createPromoteVisualConnectionCommand,
  createReconnectTopologyConnectionCommand,
  createRemoveCanvasUnderlayCommand,
  createRerouteConnectionCommand,
  createSetCanvasUnderlayCommand,
  createStage,
  createAddInstanceConnectionPortCommand,
  createDeleteInstanceConnectionPortCommand,
  createUpdateCanvasUnderlayCommand,
  createUpdateInstanceConnectionPortCommand,
  isInstanceConnectionPortEditableNode,
  resolveConnectionPortCatalog,
  resolveUnderlayWorldSize,
  createTopologyBranchCommand,
  createTopologyConnectionCommand,
  parseEditorDocumentJson,
  projectConnectionPortPose,
} from "@ek-aiot/2d-editor-core";
export type { DocumentChangeEvent } from "@ek-aiot/2d-editor-core";
export type {
  CanvasConfig,
  CanvasGridConfig,
  CanvasSnappingConfig,
  CanvasUnderlay,
  CanvasUnderlayKind as CanvasUnderlayKindType,
  ConnectionPort,
  ConnectionPortCatalog,
  ConnectionPortCatalogItem,
  ConnectionPortAvailability,
  ConnectionPortClarificationCandidate,
  ConnectionPortEditIntent,
  ConnectionPortEditTarget,
  ConnectionPortPlacementProposal,
  ConnectionPortNodeTransform,
  ConnectionPortProjectionInput,
  ConnectionPortRole as ConnectionPortRoleType,
  ConnectionPortOverlayContext,
  ConnectionPortOverlayTarget,
  ConnectionPortWorldPose,
  InstanceConnectionPortEditableNode,
  AddInstanceConnectionPortCommandInput,
  AddInstanceConnectionPortCommandOutput,
  AddInstanceConnectionPortDefinition,
  DeleteInstanceConnectionPortCommandInput,
  DeleteInstanceConnectionPortCommandOutput,
  ConnectionRouteBounds,
  ConnectionRouteCrossing,
  ConnectionRouteCrossingInput,
  ConnectionRouteDiagnostics,
  ConnectionRouteEndpoint,
  ConnectionRouteError,
  ConnectionRouteErrorDetails,
  ConnectionRouteFailure,
  ConnectionRouteHardObstacle,
  ConnectionRouteInput,
  ConnectionRouteResult,
  ConnectionRouteSoftRoute,
  ConnectionRouteSuccess,
  ConnectionRouteWaypoint,
  ConnectionRouter,
  ConnectionRoutingOptions,
  ConnectionRouteGeometryData,
  ConnectionRouteWaypointData,
  ConnectionRerouteRequestPayload,
  ConnectionRouteWaypointsCommitPayload,
  CreateStageOptions,
  CreateTopologyBranchCommandInput,
  CreateTopologyBranchCommandOutput,
  CreateTopologyBranchConnectionInput,
  CreateTopologyConnectionCommandInput,
  CreateTopologyConnectionCommandOutput,
  CreateTopologyConnectionCommitPayload,
  DocumentCommandDomainError,
  DefaultConnectionPortCatalogLabels,
  EditorDocument,
  EditorLayout as EditorLayoutType,
  EditorMode as EditorModeType,
  EditorSchemaVersion as EditorSchemaVersionType,
  EditorTool as EditorToolType,
  ExportPngOptions,
  HexColor,
  MaterialCategory as MaterialCategoryType,
  MaterialItem,
  MaterialRenderType,
  NodeGeometryData,
  NodeInstance,
  NodeRuntimeStyle,
  PipeFlowControlValue,
  PipeFlowSpeedMode as PipeFlowSpeedModeType,
  PipeGeometryData,
  PipePoint,
  ParseEditorDocumentResult,
  PromoteVisualConnectionCommandInput,
  PromoteVisualConnectionCommandOutput,
  ReconnectTopologyConnectionCommandInput,
  RerouteConnectionCommandInput,
  RuntimeVisualRule,
  RuntimeVisualRuleMode as RuntimeVisualRuleModeType,
  RuntimeVisualRuleTarget as RuntimeVisualRuleTargetType,
  SetCanvasUnderlayCommandOutput,
  SetCanvasUnderlayInput,
  SnappingConfig,
  StageHandle,
  StageSize,
  StageUiMessages,
  StageUiTheme,
  TopologicalConnection,
  TopologicalConnectionEndpoint,
  TopologyBranchEndpointInput,
  TopologyConnectionPortAvailability,
  TopologyConnectionPortCandidate,
  TopologyConnectionPortDescriptor,
  TopologyReconnectCommitPayload,
  UnderlaySize,
  UpdateCanvasUnderlayInput,
  UpdateTopologyConnectionCommandOutput,
  UpdateInstanceConnectionPortCommandInput,
  UpdateInstanceConnectionPortCommandOutput,
  UpdateInstanceConnectionPortPatch,
} from "@ek-aiot/2d-editor-core";

export { EditorControllerProvider } from "./controller/editorControllerContext";
export type { EditorControllerProviderProps } from "./controller/editorControllerContext";

export { useEditorController, useEditorSnapshot } from "./hooks/useEditorController";
export { useEditorHotkeys } from "./hooks/useEditorHotkeys";
export type { UseEditorHotkeysOptions } from "./hooks/useEditorHotkeys";

export {
  MATERIAL_DND_MIME_TYPE,
  getMaterialDragPayload,
  setMaterialDragPayload,
} from "./utils/materialDnd";

export { builtinMaterials, createBuiltinMaterials } from "./materials";
export {
  MaterialMergeStrategy,
  cloneMaterialItem,
  cloneMaterials,
  resolveReactEditorMaterials,
} from "./materials/resolve";
export type { MaterialMergeStrategy as MaterialMergeStrategyType } from "./materials/resolve";

export {
  RuntimeHttpDatasetMappingMode,
  RuntimeHttpDatasetMethod,
  buildRuntimeDatasetFetchRequest,
  createRuntimeHttpDatasetConnector,
  extractRuntimeDatasetPlaceholders,
  findRuntimeDatasetKeyConflicts,
  mapRuntimeDatasetResponse,
  mergeRuntimeDatasetBindingValues,
  resolveRuntimeDatasetStringTemplate,
} from "@ek-aiot/2d-editor-core";
export type {
  BuildRuntimeDatasetFetchRequestResult,
  MapRuntimeDatasetResponseResult,
  ResolveRuntimeDatasetTemplateResult,
  RuntimeDatasetFetchRequest,
  RuntimeDatasetKeyConflict,
  RuntimeDatasetMappedValues,
  RuntimeDatasetMappingError,
  RuntimeDatasetMappingErrorKind,
  RuntimeDatasetPlaceholderError,
  RuntimeDatasetRequestBuildError,
  RuntimeDatasetRequestBuildErrorKind,
  RuntimeDatasetVariableValue,
  RuntimeDatasetVariableValues,
  RuntimeHttpDataset,
  RuntimeHttpDatasetConnector,
  RuntimeHttpDatasetConnectorError,
  RuntimeHttpDatasetConnectorOptions,
  RuntimeHttpDatasetEntry,
  RuntimeHttpDatasetMapping,
  RuntimeHttpDatasetRequest,
} from "@ek-aiot/2d-editor-core";

export { createStaticBindingCatalog } from "@ek-aiot/2d-editor-core";
export type {
  BindingCatalog,
  CatalogDevice,
  CatalogProperty,
  CatalogQuery,
  CatalogPage,
  CatalogResolution,
} from "@ek-aiot/2d-editor-core";
