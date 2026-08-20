export { default as EditorShell } from "./app/EditorShell.vue";
export { createEditorStore, DEFAULT_EDITOR_STORE_ID, useEditorStore } from "./stores/editor.store";
export { materials as builtinMaterials, createBuiltinMaterials } from "./materials";

export { EditorLayout, EditorMode } from "./types/interaction";
export {
  CanvasSizeMode,
  ConnectionPortRole,
  EditorSchemaVersion,
  MaterialCategory,
  RuntimeHttpDatasetMappingMode,
  RuntimeHttpDatasetMethod,
} from "./types/schema";
export { EditorLocale, EditorThemeMode, MaterialMergeStrategy } from "./types/ui";
export type {
  EditorLayout as EditorLayoutType,
  EditorMode as EditorModeType,
} from "./types/interaction";
export type { BindingRuntimeValue, BindingValues } from "./types/runtime";
export type {
  CanvasConfig,
  CanvasGridConfig,
  ConnectionPort,
  ConnectionPortRole as ConnectionPortRoleType,
  ConnectionRouteGeometryData,
  ConnectionRouteWaypointData,
  DataBindingItem,
  EditorDocument,
  MaterialItem,
  NodeInstance,
  NodeGeometryData,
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
  classifyTopologyConnectionPort,
  connectionRouter,
  createPromoteVisualConnectionCommand,
  createReconnectTopologyConnectionCommand,
  createRerouteConnectionCommand,
  createTopologyBranchCommand,
  createTopologyConnectionCommand,
  projectConnectionPortPose,
} from "@ek-aiot/2d-editor-core";
export type {
  ConnectionPortNodeTransform,
  ConnectionPortProjectionInput,
  ConnectionPortWorldPose,
  ConnectionRouteBounds,
  ConnectionRouteCrossing,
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
  CreateTopologyBranchCommandInput,
  CreateTopologyBranchCommandOutput,
  CreateTopologyBranchConnectionInput,
  CreateTopologyConnectionCommandInput,
  CreateTopologyConnectionCommandOutput,
  DocumentCommandDomainError,
  PromoteVisualConnectionCommandInput,
  PromoteVisualConnectionCommandOutput,
  ReconnectTopologyConnectionCommandInput,
  RerouteConnectionCommandInput,
  TopologyBranchEndpointInput,
  TopologyConnectionPortAvailability,
  TopologyConnectionPortCandidate,
  TopologyConnectionPortDescriptor,
  UpdateTopologyConnectionCommandOutput,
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
