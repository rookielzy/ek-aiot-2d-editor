export { createStage } from "./createStage";
export { DEFAULT_STAGE_UI_MESSAGES, DEFAULT_STAGE_UI_THEME } from "./stage/createStage/constants";
export * from "./headless";

export { DEFAULT_MATERIAL_ICON_URLS, createBuiltinMaterials } from "./materials/builtin";
export type { BuiltinMaterialIconName, BuiltinMaterialLabels } from "./materials/builtin";

export { EditorLayout, EditorMode, EditorTool } from "./types/interaction";
export {
  CanvasSizeMode,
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
  DataBindingItem,
  DataBindingResolutionStatus,
  EditorDocument,
  EditorSchemaVersion as EditorSchemaVersionType,
  HexColor,
  MaterialCategory as MaterialCategoryType,
  MaterialItem,
  MaterialPortDefinition,
  MaterialPortDirection,
  MaterialRenderType,
  NodeInstance,
  NodeRuntimeStyle,
  PendingDataBindingItem,
  PendingDataBindingReason,
  PipeFlowControlValue,
  PipeFlowSpeedMode as PipeFlowSpeedModeType,
  PipeGeometryData,
  PipeConnectionData,
  PipeConnectionEndpoint,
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
} from "./types/schema";

export type { StageSize, StageUiMessages, StageUiTheme } from "./stage/types";
export type {
  CreateStageOptions,
  ExportPngOptions,
  StageHandle,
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

export {
  resolveNodePortWorldPoint,
  resolveNodeWorldBounds,
  transformNodeLocalPointToWorld,
} from "./geometry/ports";
export type {
  OrthogonalDirection,
  ResolvedNodePortWorldPoint,
  ResolveNodePortWorldPointResult,
  WorldRect,
} from "./geometry/ports";
export { LAYERED_GRID_ALGORITHM_REVISION, layoutLayeredGrid } from "./geometry/layout";
export type {
  LayeredGridLayoutInput,
  LayeredGridLayoutResult,
  LayoutDirection,
  LayoutRegion,
  LayoutSpacingPreset,
} from "./geometry/layout";
export { ORTHOGONAL_ROUTING_ALGORITHM_REVISION, routeOrthogonalPath } from "./geometry/routing";
export type {
  OrthogonalRouteEndpoint,
  OrthogonalRouteInput,
  OrthogonalRouteResult,
} from "./geometry/routing";
export { routeSemanticConnection } from "./geometry/semanticRouting";
export type {
  RouteSemanticConnectionResult,
  SemanticConnectionFailureCode,
} from "./geometry/semanticRouting";
