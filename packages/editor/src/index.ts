export type {
  EditorShellContext,
  EditorToolbarAction,
  EditorShellPanels,
} from "./app/hostExtensions";
export { default as EditorShell } from "./app/EditorShell.vue";
export { createEditorStore, DEFAULT_EDITOR_STORE_ID, useEditorStore } from "./stores/editor.store";
export { materials as builtinMaterials, createBuiltinMaterials } from "./materials";

export { EditorLayout, EditorMode, EditorTool } from "./types/interaction";
export {
  CanvasSizeMode,
  CanvasUnderlayKind,
  ConnectionPortRole,
  EditorSchemaVersion,
  MaterialCategory,
  PipeFlowSpeedMode,
  RuntimeHttpDatasetMappingMode,
  RuntimeHttpDatasetMethod,
  RuntimeVisualRuleMode,
  RuntimeVisualRuleTarget,
} from "./types/schema";
export { EditorLocale, EditorThemeMode, MaterialMergeStrategy } from "./types/ui";
export type {
  EditorLayout as EditorLayoutType,
  EditorMode as EditorModeType,
  EditorTool as EditorToolType,
  SnappingConfig,
} from "./types/interaction";
export type { BindingRuntimeValue, BindingValues } from "./types/runtime";
export type {
  CanvasConfig,
  CanvasGridConfig,
  CanvasSnappingConfig,
  CanvasUnderlay,
  CanvasUnderlayKind as CanvasUnderlayKindType,
  ConnectionPort,
  ConnectionPortRole as ConnectionPortRoleType,
  ConnectionRouteGeometryData,
  ConnectionRouteWaypointData,
  DataBindingItem,
  EditorDocument,
  EditorSchemaVersion as EditorSchemaVersionType,
  HexColor,
  MaterialCategory as MaterialCategoryType,
  MaterialItem,
  MaterialRenderType,
  NodeInstance,
  NodeGeometryData,
  NodeRuntimeStyle,
  PipeFlowControlValue,
  PipeFlowSpeedMode as PipeFlowSpeedModeType,
  PipeGeometryData,
  PipePoint,
  RuntimeVisualRule,
  RuntimeVisualRuleMode as RuntimeVisualRuleModeType,
  RuntimeVisualRuleTarget as RuntimeVisualRuleTargetType,
  RuntimeHttpDataset,
  RuntimeHttpDatasetEntry,
  RuntimeHttpDatasetMapping,
  RuntimeHttpDatasetMappingModeType,
  RuntimeHttpDatasetMethodType,
  RuntimeHttpDatasetRequest,
  TopologicalConnection,
  TopologicalConnectionEndpoint,
} from "./types/schema";

export {
  CONNECTION_ROUTER_GEOMETRY_EPSILON,
  DEFAULT_CONNECTION_ROUTE_CLEARANCE,
  DEFAULT_CONNECTION_ROUTE_LEAD_LENGTH,
  ConnectionRouteMode,
  FIRST_ENABLED_CONNECTION_CATEGORY,
  classifyTopologyConnectionPort,
  connectionRouter,
  createDefaultConnectionPortCatalog,
  createStage,
  createAddInstanceConnectionPortCommand,
  createDeleteInstanceConnectionPortCommand,
  createRemoveCanvasUnderlayCommand,
  createSetCanvasUnderlayCommand,
  createUpdateCanvasUnderlayCommand,
  createUpdateInstanceConnectionPortCommand,
  isInstanceConnectionPortEditableNode,
  isUnderlayRendererError,
  resolveConnectionPortCatalog,
  resolveUnderlayWorldSize,
  UNDERLAY_DATA_URL_WARNING_BYTES,
  UNDERLAY_MAX_WORLD_SIZE,
  UNDERLAY_PX_PER_PT,
  UnderlayRendererError,
  UnderlayRendererErrorCode,
  createPromoteVisualConnectionCommand,
  createReconnectTopologyConnectionCommand,
  createRerouteConnectionCommand,
  createTopologyBranchCommand,
  createTopologyConnectionCommand,
  parseEditorDocumentJson,
  projectConnectionPortPose,
} from "@ek-aiot/2d-editor-core";
export type {
  AgentHighlightCandidate,
  ConnectionPortNodeTransform,
  ConnectionPortAvailability,
  ConnectionPortCatalog,
  ConnectionPortCatalogItem,
  ConnectionPortClarificationCandidate,
  ConnectionPortEditIntent,
  ConnectionPortEditTarget,
  ConnectionPortPlacementProposal,
  ConnectionPortOverlayContext,
  ConnectionPortOverlayTarget,
  ConnectionPortProjectionInput,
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
  ConnectionRerouteRequestPayload,
  ConnectionRouteWaypointsCommitPayload,
  CreateStageOptions,
  CreateTopologyConnectionCommitPayload,
  DefaultConnectionPortCatalogLabels,
  CreateTopologyBranchCommandInput,
  CreateTopologyBranchCommandOutput,
  CreateTopologyBranchConnectionInput,
  CreateTopologyConnectionCommandInput,
  CreateTopologyConnectionCommandOutput,
  DocumentCommandDomainError,
  ExportPngOptions,
  PromoteVisualConnectionCommandInput,
  PromoteVisualConnectionCommandOutput,
  ParseEditorDocumentResult,
  ReconnectTopologyConnectionCommandInput,
  RerouteConnectionCommandInput,
  ResolveUnderlaySrc,
  SetCanvasUnderlayCommandOutput,
  SetCanvasUnderlayInput,
  StageHandle,
  StageSize,
  StageUiMessages,
  StageUiTheme,
  StageUnderlayUiMessages,
  TopologyBranchEndpointInput,
  TopologyConnectionPortAvailability,
  TopologyConnectionPortCandidate,
  TopologyConnectionPortDescriptor,
  TopologyReconnectCommitPayload,
  UnderlayDocument,
  UnderlayOpenOptions,
  UnderlayRenderPageOptions,
  UnderlayRenderRegion,
  UnderlayRenderer,
  UnderlayRendererErrorCodeType,
  UnderlaySize,
  UnderlaySource,
  UpdateCanvasUnderlayInput,
  UpdateTopologyConnectionCommandOutput,
  UpdateInstanceConnectionPortCommandInput,
  UpdateInstanceConnectionPortCommandOutput,
  UpdateInstanceConnectionPortPatch,
  UploadUnderlay,
  UploadUnderlayResult,
} from "@ek-aiot/2d-editor-core";
export type {
  DeepPartial,
  EditorLocale as EditorLocaleType,
  EditorMessages,
  EditorThemeMode as EditorThemeModeType,
  MaterialMergeStrategy as MaterialMergeStrategyType,
  ResolvedEditorTheme,
} from "./types/ui";

export type { EditorStore, EditorStoreDefinition } from "./stores/editor.store";

export { createEditorAgentRuntime, resolveEditorAgentConfig } from "./app/agent";
export type {
  AgentDiagnostic,
  AgentDiagnosticCode,
  AgentDiagnosticReceiver,
  AgentDocumentCommitRequest,
  AgentDocumentCommitResult,
  AgentConversationSummary,
  AgentTimelineItem,
  AgentPlanVersion,
  CreateEditorAgentRuntimeOptions,
  DocumentCommitAdapter,
  EditorAgentConfig,
  EditorAgentConfigInput,
  EditorAgentRuntime,
  EditorAgentRuntimeState,
  EditorWriteLeaseState,
  ResolvedEditorAgentConfig,
} from "./app/agent";

export {
  BINDING_VALUES_PROTOCOL_V1,
  parseBindingValuesServerMessageV1,
  reduceBindingValuesByServerMessageV1,
} from "./runtime/protocolV1";
export type {
  BindingValuesProtocolVersionV1,
  BindingValuesServerMessageV1,
} from "./runtime/protocolV1";

export { stringifyBindingValuesClientMessageV1 } from "./runtime/protocolV1Client";
export type { BindingValuesClientMessageV1 } from "./runtime/protocolV1Client";

export { createHttpPollingBindingValuesConnector } from "./runtime/connectors/httpPolling";
export type {
  BindingValuesConnector,
  HttpPollingBindingValuesConnectorOptions,
  HttpPollingConnectorError,
} from "./runtime/connectors/httpPolling";

export { createWebSocketBindingValuesConnector } from "./runtime/connectors/webSocket";
export type {
  WebSocketBindingValuesConnectorOptions,
  WebSocketConnectorError,
} from "./runtime/connectors/webSocket";

export { collectRequiredBindingKeys } from "./runtime/requiredBindingKeys";

export {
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
  RuntimeHttpDatasetConnector,
  RuntimeHttpDatasetConnectorError,
  RuntimeHttpDatasetConnectorOptions,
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
