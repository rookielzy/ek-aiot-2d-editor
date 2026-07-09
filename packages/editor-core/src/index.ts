export { createStage } from "./createStage";
export { DEFAULT_STAGE_UI_MESSAGES, DEFAULT_STAGE_UI_THEME } from "./stage/createStage/constants";
export {
  agentRuntimeProtocolVersion,
  buildAgentCanvasContext,
  canvasIntentIrVersion,
  checkAgentProposalStale,
  checkAgentRuntimeCompatibility,
  classifyAgentCanvasScope,
  collectUnsafeAgentPayloadIssues,
  collectUnsafeAgentRuntimePayloadIssues,
  compileAgentProposal,
  createAgentRedactor,
  createAgentProposalTargetSnapshot,
  createAgentTargetFingerprint,
  defaultAgentContextBudgetPolicy,
  defaultAgentContextRedactionPolicy,
  defaultAgentSafeSummaryBudgetPolicy,
  defaultAgentDeviceInfoValidationPolicy,
  getAgentNodeWorldBounds,
  getAgentPipeWorldBounds,
  getAgentPipeWorldPoints,
  hashAgentFingerprintSource,
  isAgentPipeNode,
  matchAgentMaterialType,
  resolveAgentContextBudgetPolicy,
  resolveAgentContextRedactionPolicy,
  resolveAgentSafeSummaryBudgetPolicy,
  sanitizeAgentSafeSummary,
  sanitizeAgentTimelineEvent,
  stableAgentJsonStringify,
  summarizeAgentMaterial,
  summarizeAgentMaterials,
  summarizeAgentProposalStep,
  truncateAgentSafeSummary,
  validateAgentDeviceInfo,
  validateCanvasIntentCandidate,
  applyAgentProposalToDocument,
} from "./agent";
export type {
  AgentDeviceInfoValidationPolicy,
  AgentDeviceInfoValue,
  AgentDomainDiff,
  AgentDomainDiffItem,
  AgentCanvasContext,
  AgentCanvasTarget,
  AgentContextBudgetMetadata,
  AgentContextBudgetPolicy,
  AgentContextRedactionPolicy,
  AgentExtraBusinessContextKind,
  AgentIssueSeverity,
  AgentMaterialMatchResult,
  AgentMaterialSummary,
  AgentNodeRef,
  AgentPipeEndpointNodeRefs,
  AgentPipeEndpointNodeIds,
  AgentPipeScopeSummary,
  AgentProposal,
  AgentProposalApplySummary,
  AgentProposalStaleDetails,
  AgentProposalStep,
  AgentProposalTargetSnapshot,
  AgentPromptMetadata,
  AgentRedactionAction,
  AgentRedactionField,
  AgentRedactionMetadata,
  AgentRedactionMetadataEntry,
  AgentRedactor,
  AgentRuntimeClient,
  AgentRuntimeError,
  AgentRuntimeProtocolVersion,
  AgentRuntimeProposeRequest,
  AgentRuntimeProposeResponse,
  AgentSafeExtraBusinessContextItem,
  AgentSafeNodeSummary,
  AgentSafeSummaryBudgetPolicy,
  AgentScopeClassification,
  AgentScopeSkippedSummary,
  AgentSkippedSummary,
  AgentTargetFingerprint,
  AgentTargetSummary,
  AgentTimelineEvent,
  AgentTimelinePhase,
  AgentTimelineStatus,
  AgentTimelineToolSummary,
  AgentUnresolvedItem,
  AgentValidationIssue,
  AgentValidationIssueCode,
  AgentWorldBounds,
  AgentWorldPoint,
  AgentWorldRect,
  BuildAgentCanvasContextOptions,
  CanvasIntent,
  CanvasIntentIrVersion,
  CheckAgentRuntimeCompatibilityResult,
  CheckAgentProposalStaleResult,
  CompileAgentProposalOptions,
  ApplyAgentProposalResult,
  ValidateCanvasIntentCandidateResult,
  ValidateAgentDeviceInfoResult,
} from "./agent";
export {
  addPipeFromWorldPoints,
  addNodeFromMaterial,
  addNodeDataBinding,
  addNodeVisualRule,
  addRuntimeHttpDataset,
  alignSelectedNodes,
  applyLayerPatches,
  applyLayerReorder,
  applyLayerStepMove,
  applyHeadlessDocument,
  bringSelectedForward,
  bringSelectedToFront,
  captureHistoryCheckpoint,
  checkpointHistory,
  clearHistory,
  clearSelection,
  createDefaultDataBindingItem,
  createDefaultCanvasConfig,
  createDefaultClipboardState,
  createDefaultHistoryState,
  createDefaultSnappingConfig,
  createHeadlessState,
  createNodeFromMaterial,
  createDefaultRuntimeHttpDataset,
  createWindowHotkeysController,
  copySelectedNodes,
  deleteSelectedNodes,
  duplicateRuntimeHttpDataset,
  distributeSelectedNodes,
  dispatchHeadlessHotkey,
  executeHeadlessHotkeyAction,
  exportHeadlessDocument,
  hasWindowTextSelection,
  matchSelectedSizes,
  nudgeSelectedNodes,
  patchNodeDataBinding,
  patchNodeDeviceInfo,
  patchNodeName,
  patchNodeText,
  patchNodeVisualRule,
  patchNodesVisual,
  patchPipeGeometryStyle,
  patchPipeFromWorldPoints,
  patchRuntimeHttpDataset,
  pasteClipboard,
  redoHistory,
  removeNodeDataBinding,
  removeNodeVisualRule,
  removeRuntimeHttpDataset,
  resolveHeadlessHotkey,
  resolveHotkeyCapabilitiesFromState,
  resetHistoryMergeMeta,
  sendSelectedBackward,
  sendSelectedToBack,
  selectCanPaste,
  selectCanRedo,
  selectCanUndo,
  selectHeadlessCapabilities,
  selectSelectionCount,
  setCanvasBackgroundColor,
  setCanvasFixedSize,
  setCanvasSizeMode,
  setGridColor,
  setGridEnabled,
  setGridOpacity,
  setGridSize,
  setGridStrokeWidth,
  setMaterials,
  setActiveTool,
  setRuntimeHttpDatasetEnabled,
  setSelectedNodesVisible,
  setSelectedNodeIds,
  setSnappingEnabled,
  setSnappingThresholdPx,
  reorderRuntimeHttpDataset,
  undoHistory,
  HISTORY_MAX,
  MERGE_WINDOW_MS,
  PASTE_OFFSET_STEP,
} from "./headless";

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
  AlignKind,
  DistributeKind,
  CreateHeadlessStateOptions,
  CreateWindowHotkeysControllerOptions,
  DispatchHeadlessHotkeyOptions,
  DispatchHeadlessHotkeyResult,
  HeadlessCapabilities,
  HeadlessClipboardState,
  HeadlessHotkeyAction,
  HeadlessHotkeyCapabilities,
  HeadlessHotkeyEvent,
  HeadlessHistoryState,
  HeadlessMaterialsState,
  HeadlessState,
  LayerPatch,
  LayerReorderKind,
  LayerStepMoveKind,
  MatchSizeKind,
  ResolveHeadlessHotkeyOptions,
  ResolvedHeadlessHotkey,
  WindowHotkeysController,
} from "./headless";
export type {
  CanvasConfig,
  CanvasGridConfig,
  DataBindingItem,
  EditorDocument,
  EditorSchemaVersion as EditorSchemaVersionType,
  HexColor,
  MaterialCategory as MaterialCategoryType,
  MaterialItem,
  MaterialRenderType,
  NodeInstance,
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
