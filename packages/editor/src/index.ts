export { default as EditorShell } from "./app/EditorShell.vue";
export { createEditorStore, DEFAULT_EDITOR_STORE_ID, useEditorStore } from "./stores/editor.store";

export { EditorLayout, EditorMode } from "./types/interaction";
export {
  CanvasSizeMode,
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
  DataBindingItem,
  EditorDocument,
  MaterialItem,
  NodeInstance,
  RuntimeHttpDataset,
  RuntimeHttpDatasetEntry,
  RuntimeHttpDatasetMapping,
  RuntimeHttpDatasetMappingModeType,
  RuntimeHttpDatasetMethodType,
  RuntimeHttpDatasetRequest,
} from "./types/schema";
export type {
  DeepPartial,
  EditorLocale as EditorLocaleType,
  EditorMessages,
  EditorThemeMode as EditorThemeModeType,
  MaterialMergeStrategy as MaterialMergeStrategyType,
  ResolvedEditorTheme,
} from "./types/ui";
export type {
  EditorAgentApprovalResponseRequest,
  EditorAgentApprovalStatus,
  EditorAgentAuditRequest,
  EditorAgentCreationCatalogEntry,
  EditorAgentCreationCatalogSummary,
  EditorAgentCreationMode,
  EditorAgentContextInput,
  EditorAgentDocumentDiffRecord,
  EditorAgentError,
  EditorAgentErrorResponse,
  EditorAgentIssue,
  EditorAgentIssueSeverity,
  EditorAgentMaterialSummary,
  EditorAgentProposal,
  EditorAgentProposalAppliedEvent,
  EditorAgentProposalDeniedEvent,
  EditorAgentProposalStatus,
  EditorAgentProposalSummary,
  EditorAgentProposeRequest,
  EditorAgentRequest,
  EditorAgentRequestKind,
  EditorAgentResponse,
  EditorAgentRunRequest,
  EditorAgentRunStatus,
  EditorAgentRuntime,
  EditorAgentStreamEvent,
  EditorAgentStreamOptions,
  EditorAgentSuccessResponse,
  EditorAgentToolCallTrace,
  EditorAgentToolRisk,
} from "./types/agent";

export type { EditorStore, EditorStoreDefinition } from "./stores/editor.store";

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
export { parseEditorDocumentJson } from "./utils/editorDocumentCodec";
export type { ParseEditorDocumentResult } from "@ek-aiot/2d-editor-core";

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
