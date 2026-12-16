export { createStage } from "./createStage";
export { DEFAULT_STAGE_UI_MESSAGES, DEFAULT_STAGE_UI_THEME } from "./stage/createStage/constants";
export * from "./headless";

export { DEFAULT_MATERIAL_ICON_URLS, createBuiltinMaterials } from "./materials/builtin";
export { cloneMaterialItem } from "./materials/materialContract";
export type { BuiltinMaterialIconName, BuiltinMaterialLabels } from "./materials/builtin";

export {
  createDefaultConnectionPortCatalog,
  resolveConnectionPortCatalog,
} from "./connectionPortCatalog";
export type {
  ConnectionPortCatalog,
  ConnectionPortCatalogItem,
  DefaultConnectionPortCatalogLabels,
} from "./connectionPortCatalog";

export { EditorLayout, EditorMode, EditorTool } from "./types/interaction";
export {
  CanvasSizeMode,
  CanvasUnderlayKind,
  ConnectionPortRole,
  EditorSchemaVersion,
  MaterialCategory,
  PipeFlowSpeedMode,
  RuntimeVisualRuleMode,
  RuntimeVisualRuleTarget,
} from "./types/schema";

export type {
  EditorLayout as EditorLayoutType,
  EditorMode as EditorModeType,
  EditorTool as EditorToolType,
  SnappingConfig,
} from "./types/interaction";
export type {
  BindingRuntimeValue,
  BindingValues,
  NodeBindingEnumLabels,
  NodeBindingValues,
} from "./types/runtime";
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
  TopologicalConnection,
  TopologicalConnectionEndpoint,
} from "./types/schema";

export {
  UNDERLAY_MAX_WORLD_SIZE,
  UNDERLAY_PX_PER_PT,
  resolveUnderlayWorldSize,
} from "./geometry/canvasUnderlay";
export type { UnderlaySize } from "./geometry/canvasUnderlay";
export {
  UnderlayRendererError,
  UnderlayRendererErrorCode,
  isUnderlayRendererError,
} from "./underlay/rendererPort";
export type {
  ResolveUnderlaySrc,
  UnderlayDocument,
  UnderlayOpenOptions,
  UnderlayRenderPageOptions,
  UnderlayRenderRegion,
  UnderlayRenderer,
  UnderlayRendererErrorCode as UnderlayRendererErrorCodeType,
  UnderlaySource,
  UploadUnderlay,
  UploadUnderlayResult,
} from "./underlay/rendererPort";
export {
  UNDERLAY_DATA_URL_WARNING_BYTES,
  createUnderlayImportSession,
  formatUnderlayImportError,
  formatUnderlayImportNotice,
} from "./underlay/importSession";
export type {
  CreateUnderlayImportSessionOptions,
  UnderlayImportError,
  UnderlayImportErrorCode,
  UnderlayImportFeedbackMessages,
  UnderlayImportNotice,
  UnderlayImportPendingPageSelection,
  UnderlayImportSession,
  UnderlayImportSnapshot,
} from "./underlay/importSession";
export {
  connectionPortAngleToOutward,
  connectionPortOutwardToAngle,
  connectionPortPercentToPosition,
  connectionPortPositionToPercent,
  deriveInitialConnectionPortOutward,
  projectConnectionPortPose,
  unprojectConnectionPortPosition,
} from "./geometry/connectionPortProjection";
export type {
  ConnectionPortNodeTransform,
  ConnectionPortProjectionInput,
  ConnectionPortWorldPose,
} from "./geometry/connectionPortProjection";
export {
  CONNECTION_ROUTER_GEOMETRY_EPSILON,
  DEFAULT_CONNECTION_ROUTE_CLEARANCE,
  DEFAULT_CONNECTION_ROUTE_LEAD_LENGTH,
  ConnectionRouteMode,
  connectionRouter,
} from "./geometry/connectionRouter";
export type {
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
} from "./geometry/connectionRouter";

export type {
  StageSize,
  StageUiMessages,
  StageUiTheme,
  StageUnderlayUiMessages,
} from "./stage/types";
export type {
  CreateStageOptions,
  AgentHighlightCandidate,
  ConnectionPortAvailability,
  ConnectionPortClarificationCandidate,
  ConnectionPortEditIntent,
  ConnectionPortEditTarget,
  ConnectionPortPlacementProposal,
  ConnectionPortOverlayContext,
  ConnectionPortOverlayTarget,
  ConnectionRerouteRequestPayload,
  ConnectionRouteWaypointsCommitPayload,
  CreateTopologyConnectionCommitPayload,
  ExportPngOptions,
  StageHandle,
  TopologyReconnectCommitPayload,
} from "./stage/createStage/publicTypes";

export { collectRequiredBindingKeys } from "./runtime/requiredBindingKeys";

export {
  CoreDataService,
  DATA_CONFIG_PROBLEM_CODES,
  DATA_DEVICE_ENDPOINT_KINDS,
  DATA_DEVICE_RUNNING_STATUS_KEY,
  DATA_QUERY_PROBLEM_MESSAGE_KEYS,
  DATA_QUERY_RUN_STATUS_MESSAGE_KEYS,
  DEFAULT_API_KEY_HEADER_NAME,
  DEFAULT_DATA_CONNECTION_TIMEOUT_MS,
  DEFAULT_DATA_MAX_RESPONSE_BYTES,
  DEFAULT_DATA_QUERY_REFRESH_INTERVAL_MS,
  MAX_DATA_QUERY_RETRY_BACKOFF_MS,
  PARAMETER_TYPE_MESSAGE_KEYS,
  RESERVED_DATA_HEADER_NAMES,
  applyClipboardDataSources,
  areDataConnectionsStructurallyEqual,
  buildDataConfigProblems,
  buildDataConnectionReferenceModel,
  buildDataQueryRequest,
  buildDataSourcesWorkspaceModel,
  buildDeleteDataConnectionCommand,
  buildDeleteNodeDeviceBindingCommand,
  buildDuplicateDataConnectionCommand,
  buildSaveDataConnectionCommand,
  buildSaveDataDeviceEndpointCommand,
  buildSaveNodeDeviceBindingCommand,
  classifyDataConfigProblems,
  collectBoundDataConnectionIds,
  collectClipboardDataSourcesForNodes,
  collectQueryOverrides,
  countDataConnectionReferences,
  createCoreDataService,
  createDataConnectionId,
  createEmptyDataSources,
  createIdleDeviceRealtimeState,
  createQueryParameterForm,
  createUnboundNodeDeviceRealtimeState,
  createUniqueDataConnectionName,
  dataQueryProblemMessageValues,
  deviceRealtimeToCatalogProperties,
  discoverDeviceRealtimeProperties,
  evaluateDataResponse,
  filterDataConnectionItems,
  findBoundNodeIdsByDevice,
  findDataHeaderName,
  formatConnectionInUseMessage,
  formatDataDisplayText,
  formatDeviceRealtimeField,
  freezeDeviceRealtimeRecords,
  getNodeDeviceBinding,
  hasStandardDeviceEndpoints,
  isBindableDeviceNode,
  isDataConfigProblemCode,
  isDataConnectionNameTaken,
  isValidDataHeaderName,
  listNodeDeviceBindings,
  normalizeDataConnectionName,
  parseDataIsoDateTime,
  parseParameterText,
  projectDataSourceRuntimeValues,
  projectDeviceRealtimeDeviceState,
  projectDeviceRealtimeNodeState,
  queryParameterFormsFromDrafts,
  reservedDataHeaderNames,
  resolveDataParameterLocations,
  resolveDataQueryParameters,
  toQueryParameterDrafts,
  validateDataConnectionDraft,
  validateDataDeviceEndpointRequest,
  validateDataHeaders,
  validateDataQueryParameterDefinitions,
  validateDataSources,
  validateDeviceEndpointResponse,
  validateNodeDeviceBindingInput,
} from "./data-sources";
export type {
  BuildDataQueryRequestOptions,
  BuildDataQueryRequestResult,
  BuildDataSourcesWorkspaceOptions,
  CoreDataServiceOptions,
  CoreDataServiceSnapshot,
  DataBindingProblem,
  DataBindingProblemCode,
  DataBindingProblemField,
  DataBindingReference,
  DataComparisonOperator,
  DataConfigProblem,
  DataConfigProblemCode,
  DataConfigProblemSeverity,
  DataConnection,
  DataConnectionAuth,
  DataConnectionAuthApiKey,
  DataConnectionAuthBearer,
  DataConnectionAuthNone,
  DataConnectionCommandBuildResult,
  DataConnectionDraft,
  DataConnectionField,
  DataConnectionId,
  DataConnectionInput,
  DataConnectionListItem,
  DataConnectionNameEntry,
  DataConnectionProblem,
  DataConnectionProblemCode,
  DataConnectionReferenceCounts,
  DataConnectionReferenceModel,
  DataConnectionValidationResult,
  DataCredentialDescriptor,
  DataDeviceEndpointKind,
  DataDeviceEndpointRecords,
  DataDeviceEndpointRequest,
  DataDeviceEndpointValidationResult,
  DataDeviceListItem,
  DataDeviceReadResult,
  DataDeviceRealtimeAuthPause,
  DataDeviceRealtimeDeviceState,
  DataDeviceRealtimeDeviceStatus,
  DataDeviceRealtimeDeviceSubscriber,
  DataDeviceRealtimeField,
  DataDeviceRealtimeItem,
  DataDeviceRealtimeNodeStatus,
  DataDeviceRealtimePhase,
  DataDeviceRealtimeProblem,
  DataDeviceRealtimeState,
  DataDeviceRealtimeStatus,
  DataDeviceRealtimeSubscriber,
  DataDisplayReference,
  DataHeaderProblem,
  DataHeaderValidationResult,
  DataHostCapabilities,
  DataNodeDeviceRealtimeState,
  DataNodeDeviceRealtimeSubscriber,
  DataParameterLocation,
  DataParameterLocationInput,
  DataParameterType,
  DataParameterValue,
  DataQueryDraft,
  DataQueryDraftExecutionOptions,
  DataQueryMethod,
  DataQueryParameterDraft,
  DataQueryParameterOverrides,
  DataQueryProblem,
  DataQueryProblemCode,
  DataQueryProblemField,
  DataQueryResponse,
  DataQueryRunHandle,
  DataQueryRunResult,
  DataQueryRunState,
  DataQueryRunStatus,
  DataReferenceIssue,
  DataRequestAuth,
  DataRequestDescriptor,
  DataRequestExecutor,
  DataRequestSummary,
  DataResponseBodyKind,
  DataResponseDescriptor,
  DataResponseEvaluation,
  DataResponseFailure,
  DataResponseFailureCode,
  DataRestoreOutcome,
  DataRestoreOutcomeKind,
  DataServiceState,
  DataServiceSubscriber,
  DataSourcesWorkspaceModel,
  DeviceRealtimeCatalogProperty,
  DiscoveredDeviceRealtimeProperty,
  EditorDataService,
  EditorDataSources,
  EvaluateDataResponseOptions,
  FilterDataConnectionsOptions,
  NodeDeviceBinding,
  NodeDeviceBindingCommandBuildResult,
  NodeDeviceBindingInput,
  NodeDeviceBindingValidationResult,
  ProjectDataSourceRuntimeValuesInput,
  ProjectedDataSourceRuntimeValues,
  QueryParameterForm,
  ResolveDataParameterLocationsResult,
  ResolveDataQueryParametersResult,
  SaveDataConnectionOptions,
} from "./data-sources";

export { parseEditorDocumentJson } from "./utils/editorDocumentCodec";
export type { ParseEditorDocumentResult } from "./utils/editorDocumentCodec";

export {
  isSingleLineTextType,
  isTextNodeType,
  MULTI_LINE_TEXT_TYPE,
  normalizeTextForNodeType,
  SINGLE_LINE_TEXT_TYPE,
} from "./utils/nodeTypes";
export {
  fallbackRenderTypeForNodeType,
  MIN_NODE_SIZE,
  requiresMaterialDefinition,
  shouldKeepRatioForRenderType,
} from "./utils/render";
export { isEditableTarget } from "./utils/dom";

export { createShellHotkeyScope, restoreShellFocus } from "./utils/shellHotkeyScope";
export { createStaticBindingCatalog } from "./catalog/bindingCatalog";
export { createDeviceCatalogSession } from "./catalog/deviceCatalogSession";
export type { DeviceCatalogSession, DeviceCatalogSnapshot } from "./catalog/deviceCatalogSession";
export type {
  BindingCatalog,
  CatalogDevice,
  CatalogProperty,
  CatalogQuery,
  CatalogPage,
  CatalogResolution,
} from "./catalog/bindingCatalog";

export {
  createPropertyCatalogSession,
  createBindingCatalogPickerSession,
  toCatalogPickerItem,
  projectCatalogResolution,
} from "./catalog/deviceCatalogSession";
export type { CatalogPickerItem, PropertyCatalogSession } from "./catalog/deviceCatalogSession";

export {
  createObservedBindingIndex,
  observedBindingKeySignature,
  DEFAULT_OBSERVED_BINDING_LIMIT,
} from "./catalog/observedBindingCandidates";
export type { ObservedBindingIndex } from "./catalog/observedBindingCandidates";

export {
  createBindingValidationSession,
  DEFAULT_BINDING_VALIDATION_CONCURRENCY,
  DEFAULT_BINDING_VALIDATION_CACHE_LIMIT,
} from "./catalog/bindingValidation";
export type {
  BindingValidationRequest,
  BindingValidationSession,
} from "./catalog/bindingValidation";
