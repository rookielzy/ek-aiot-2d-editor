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
  RuntimeHttpDatasetMappingMode,
  RuntimeHttpDatasetMethod,
  RuntimeVisualRuleMode,
  RuntimeVisualRuleTarget,
} from "./types/schema";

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
  RuntimeHttpDataset,
  RuntimeHttpDatasetEntry,
  RuntimeHttpDatasetMapping,
  RuntimeHttpDatasetMappingMode as RuntimeHttpDatasetMappingModeType,
  RuntimeHttpDatasetMethod as RuntimeHttpDatasetMethodType,
  RuntimeHttpDatasetRequest,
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

export {
  BINDING_VALUES_PROTOCOL_V1,
  parseBindingValuesServerMessageV1,
  reduceBindingValuesByServerMessageV1,
} from "./runtime/protocolV1";
export type {
  BindingValuesProtocolVersionV1,
  BindingValuesServerMessageV1,
  ParseBindingValuesServerMessageV1Result,
} from "./runtime/protocolV1";

export { stringifyBindingValuesClientMessageV1 } from "./runtime/protocolV1Client";
export type {
  BindingValuesClientMessageV1,
  StringifyBindingValuesClientMessageV1Result,
} from "./runtime/protocolV1Client";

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
  extractRuntimeDatasetPlaceholders,
  resolveRuntimeDatasetStringTemplate,
} from "./runtime/datasets/placeholders";
export type {
  ResolveRuntimeDatasetTemplateResult,
  RuntimeDatasetPlaceholderError,
  RuntimeDatasetVariableValue,
  RuntimeDatasetVariableValues,
} from "./runtime/datasets/placeholders";

export { buildRuntimeDatasetFetchRequest } from "./runtime/datasets/httpRequest";
export type {
  BuildRuntimeDatasetFetchRequestResult,
  RuntimeDatasetFetchRequest,
  RuntimeDatasetRequestBuildError,
  RuntimeDatasetRequestBuildErrorKind,
} from "./runtime/datasets/httpRequest";

export { mapRuntimeDatasetResponse } from "./runtime/datasets/mapping";
export type {
  MapRuntimeDatasetResponseResult,
  RuntimeDatasetMappingError,
  RuntimeDatasetMappingErrorKind,
} from "./runtime/datasets/mapping";

export {
  findRuntimeDatasetKeyConflicts,
  mergeRuntimeDatasetBindingValues,
} from "./runtime/datasets/conflicts";
export type {
  RuntimeDatasetKeyConflict,
  RuntimeDatasetMappedValues,
} from "./runtime/datasets/conflicts";

export { createRuntimeHttpDatasetConnector } from "./runtime/datasets/httpDatasetConnector";
export type {
  RuntimeHttpDatasetConnector,
  RuntimeHttpDatasetConnectorError,
  RuntimeHttpDatasetConnectorOptions,
} from "./runtime/datasets/httpDatasetConnector";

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
