export {
  MAX_FPS,
  MAX_FRAMES,
  MIN_FPS,
  sampleFrame,
  validFrameAsset,
  type FrameAsset,
} from "./materials/frameAsset";
export { bitmapSource, bitmapSources } from "./materials/bitmapLayers";
export type { BitmapLayer } from "./types/schema";
export {
  createInitialSvgPartDraft,
  decodeSvgPreviewMarkup,
  describeSvgPartStacks,
  inspectSvgPartRepairStatus,
  parseSvgPartJsonImport,
  snapSvgPivotPercent,
  toggleSvgPartLayer,
  validateSvgPartDraft,
  type SvgPartDraft,
  type SvgPartEditableDraft,
  type SvgPartJsonImportResult,
  type SvgPartRepairStatus,
  type SvgPartStackSegment,
  type SvgPartValidationResult,
} from "./runtime/svgPartEditor";
export { triggerForm } from "./runtime/triggerForm";
export {
  createTemporalTrigger,
  triggerChoices,
  validTrigger,
  type TemporalTrigger,
} from "./runtime/temporal";
export { copyRotation } from "./runtime/conditions";
export {
  compileConditions,
  conditionForm,
  conditionValue,
  startConditions,
  type ConditionDraft,
  type ConditionRow,
} from "./runtime/conditionForm";
export { evaluateCondition, type MotionCondition, type ConditionLeaf } from "./runtime/conditions";
export { parseMappingTable } from "./runtime/parameterMapping";
export { convertSpeed, type TimingValues } from "./runtime/rotationTimingForm";
export {
  createDefaultMotionRule,
  motionAvailable,
  motionChoices,
  motionPickerCatalog,
  rotorLabels,
  type CreateDefaultMotionRuleContext,
  type DefaultMotionRuleResult,
  type MotionChoice,
  type MotionPickerCatalogContext,
  type MotionPickerCatalogGroup,
  type MotionPickerCatalogItem,
  type MotionPickerCatalogResult,
  type MotionPickerChoice,
  type MotionRequest,
} from "./runtime/motionPicker";
export {
  evaluateNodeMotionHealth,
  hasNodeFlowConfig,
  normalizeMotionLocale,
  projectNodeMotionSummary,
  type MotionHealthStatus,
  type MotionRuleSlot,
  type MotionStatusReasonCode,
  type MotionViewLocale,
  type NodeMotionEntry,
  type NodeMotionGuidanceAction,
  type NodeMotionGuidanceCode,
  type NodeMotionGuidanceItem,
  type NodeMotionHealth,
  type NodeMotionItemSummary,
  type NodeMotionMaterialLike,
  type NodeMotionSummary,
  type NodeMotionViewContext,
  type NodeStyleGroupSummary,
  type NodeStyleRuleSummary,
  type NormalizedMotionLocale,
} from "./runtime/motionViewModel";
export {
  areCopyPlanRowsEqual,
  buildRedirectedEventRules,
  canEnableMotion,
  clearSequenceStepPredecessor,
  collectMotionManagerFilterOptions,
  collectSelectionRebindGroups,
  countMotionManagerTriggerIssues,
  countMotionOrchestrationIssues,
  decodeEventRedirectValue,
  encodeEventRedirectValue,
  filterMotionManagerRows,
  filterMotionManagerSequenceSteps,
  formatMotionPath,
  getMotionManagerKindLabel,
  groupMotionManagerRows,
  listEventRedirectCandidates,
  listMotionRules,
  listSceneMotionRules,
  listSequenceOrchestrationItems,
  listTravelMotionRules,
  motionKey,
  motionRowBadgeVariant,
  motionTupleKey,
  projectMotionManagerSequenceSteps,
  projectSelectionMotionNotice,
  resolveMotionManagerBatchScope,
  summarizeMotionManagerRows,
  summarizeMotionPublishIssues,
  type CopyWizardRequest,
  type EventRedirectCandidate,
  type EventRedirectTarget,
  type MotionManagerDataAdapter,
  type MotionManagerFilterOption,
  type MotionManagerFilterOptions,
  type MotionManagerFilterState,
  type MotionManagerGroupBy,
  type MotionManagerKindFilter,
  type MotionManagerRowGroup,
  type MotionManagerSequenceRow,
  type MotionManagerStatusFilter,
  type MotionManagerSummaryCounts,
  type MotionManagerTabId,
  type MotionPublishSummary,
  type MotionRow,
  type OrchestrationJumpTarget,
  type SceneMotionSummaryItem,
  type SelectionMotionNoticeSummary,
  type SelectionRebindGroup,
  type SequenceOrchestrationItem,
  type TravelMotionSummaryItem,
} from "./runtime/motionManager";
export {
  buildSceneEventRules,
  createSceneEventDraft,
  listSceneEditorNodes,
  sceneTransitionTargets,
  type BuildSceneEventRulesResult,
  type SceneEventDraft,
  type SceneEventDraftErrorCode,
  type SceneEventEffectKind,
  type SceneEventTrigger,
  type SceneTransitionTarget,
} from "./runtime/sceneEditorState";
export {
  buildSequenceStep,
  createSequenceStepDraft,
  formatSequenceStepError,
  resolveSequenceDraftVisibility,
  type BuildSequenceStepResult,
  type SequenceAfterOption,
  type SequenceDraftVisibility,
  type SequenceRelationKind,
  type SequenceStepBuildError,
  type SequenceStepDraft,
  type SequenceStepDraftModel,
} from "./runtime/sequenceEditorState";
export {
  buildTravelRule,
  createTravelDraft,
  listTravelEditorOptions,
  type BuildTravelRuleResult,
  type TravelDraft,
  type TravelDraftErrorCode,
  type TravelEditorOptions,
} from "./runtime/travelEditorState";
export {
  deviceBindingComparison,
  connectionUsage,
  motionBindingFields,
} from "./data-sources/references";
export {
  projectPipeFlowConditions,
  resolvePipeFieldSelection,
  parsePipeFlowValues,
} from "./data-sources/pipeFlow";
export {
  transformChanged,
  transformFields,
  transformForm,
  updateTransform,
} from "./runtime/bodyTransformForm";
export { editStyle, styleRows, styleForm, moveStyle, type StyleFields } from "./runtime/styleForm";
export { deviceStates, chillerStates, evaluateStyleRules } from "./runtime/styleRules";
export { evaluateBodyTransform, transformEffects } from "./runtime/bodyTransform";
export { createStage } from "./createStage";
export { stylePolicy } from "./runtime/styleForm";
export { type PolicyRow, numericPolicy, updatePolicy } from "./runtime/policyForm";
export { MOTION_PREVIEW_SCOPES, MOTION_PREVIEW_RATES } from "./stage/createStage/publicTypes";
export {
  DEFAULT_ROTATION,
  evaluateRotation,
  resolveRotationInput,
  evaluateRotationFeedback,
  ROTATION_FEEDBACK_LABELS,
} from "./runtime/rotation";
export {
  createRotationEditor,
  canPreviewRotation,
  decodeRotationDraft,
  restoredPumpRule,
  feedbackPending,
  rotationDraftValues,
  rotationInputField,
  rotationFeedbackOptions,
  rotationLimitSamples,
  rotationUsesSampleFeedback,
  pivotControls,
  rotationFormFields,
  rotationWithSpeed,
  type RotationDraftValues,
  type RotationEditor,
} from "./runtime/rotationDraft";
export { signedFlowFields } from "./runtime/signedFlow";
export {
  DEFAULT_PIPE_FLOW_SPEED,
  resolvePipeFlowState,
  resolvePipeFlowVelocity,
} from "./runtime/pipeFlow";
export {
  CANVAS_PURPOSE_VALUES,
  canvasPurposeBadgeTone,
  hasConfiguredPipeFlow,
  isCanvasPurpose,
  isIllustrativeRotation,
  projectPipeDataSummary,
  type CanvasPurposeBadgeTone,
  type PipeBindingStatusCode,
  type PipeDataSummary,
  type PipeDirectionSummary,
  type PipeFlowSummaryOverallStatus,
  type PipeSpeedSummary,
  type ProjectPipeDataSummaryInput,
} from "./runtime/motionPolicySummary";
export { DEFAULT_STAGE_UI_MESSAGES, DEFAULT_STAGE_UI_THEME } from "./stage/createStage/constants";
export * from "./headless";

export { DEFAULT_MATERIAL_ICON_URLS, createBuiltinMaterials } from "./materials/builtin";
export * from "./materials/versions";
export {
  assessMaterialAdoptNodes,
  buildMaterialVersionOverview,
  canEditMaterialVersions,
  compareVersionStrings,
  prepareMaterialReleasePreview,
  type BatchAdoptNodeAssessment,
  type MaterialReleasePreviewResult,
  type MaterialVersionOption,
  type MaterialVersionOverview,
} from "./runtime/versionEditor";
export { areMaterialsEqual } from "./headless/materials";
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
  hasExternalPivot,
  transformModes,
  supportsDeviceStates,
  supportsStyleRules,
  supportsBodyTransform,
  fallbackReasons,
  rotationProperty,
  ROTATION_LIMITS,
  DEFAULT_ROTATION_TIMING,
} from "./types/schema";

export type {
  EditorLayout as EditorLayoutType,
  EditorMode as EditorModeType,
  EditorTool as EditorToolType,
  SnappingConfig,
} from "./types/interaction";
export type {
  AmbiguousBindingKey,
  BindingSource,
  ReadingDiagnostic,
  ScopedBindingValue,
  BindingRuntimeValue,
  BindingValues,
  NodeBindingEnumLabels,
  FeedbackIssues,
  NodeBindingValues,
  PipeBindingValues,
  PipeRuntimeValues,
} from "./types/runtime";
export type {
  CanvasConfig,
  CanvasGridConfig,
  CanvasPurpose,
  StyleRule,
  BodyTransform,
  FlowStyle,
  Emphasis,
  PathTrace,
  PathTravel,
  MeterRule,
  Mechanical,
  LiquidPart,
  LiquidParts,
  RangeFill,
  RotationRule,
  RotationTiming,
  RotationParameter,
  RotationFeedback,
  InputFallback,
  RotationFallback,
  FallbackReason,
  FallbackAction,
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
  PipeDataFieldBinding,
  PipeFlowControlValue,
  PipeFlowSpeedMode as PipeFlowSpeedModeType,
  PipeGeometryData,
  PipePoint,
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
  SelectedBindingTarget,
  EditBindingOverlaysPayload,
  MotionPreview,
  HostAlarms,
  MotionMetrics,
  MotionQuality,
  MotionViewer,
  MotionPreference,
  ExportPngOptions,
  StageHandle,
  TopologyReconnectCommitPayload,
} from "./stage/createStage/publicTypes";

export {
  collectRequiredBindingKeys,
  collectRequiredBindingSources,
} from "./runtime/requiredBindingKeys";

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
  discoverDeviceRealtimeProperties,
  projectPipeFields,
  projectMeasurementPoints,
  type MeasurementField,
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
  projectEditBindingOverlays,
  scheduleReadingExpiry,
  createRuntimeProjector,
  projectDataSourceRuntimeValues,
  applyStageBindingValues,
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
  DataHeaderProblem,
  DataHeaderValidationResult,
  DataHostCapabilities,
  DataNodeDeviceRealtimeState,
  DataNodeDeviceRealtimeSubscriber,
  DataParameterLocation,
  DataParameterLocationInput,
  DataParameterType,
  DataParameterValue,
  DataPipeBindingReference,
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

export {
  createShellHotkeyScope,
  restoreShellFocus,
  shouldShellHandleEscape,
} from "./utils/shellHotkeyScope";

export {
  usesLiveInput,
  VIEWER_LABELS,
  MOTION_QUALITIES,
  formatMotionMetrics,
  viewerPreference,
  changeViewer,
  resolveViewerMotionStatus,
  resolveEffectiveViewerControlState,
  toggleViewerPause,
  isViewerModeBlockedByCanvas,
  parseViewerMode,
  parseViewerRate,
  parseViewerQuality,
  buildViewerMetricsView,
} from "./runtime/motionViewer";
export type {
  EffectiveViewerControlState,
  ViewerMetricsView,
  ViewerMotionStatus,
} from "./runtime/motionViewer";

export * from "./runtime/pathEffects";
export * from "./runtime/rangeFill";
export { liquidEditor } from "./runtime/liquidParts";
export * from "./runtime/mechanical";
export type { ConditionStep, MotionSources, MotionReport } from "./runtime/motionDiagnostics";
export {
  findMotionRulesForAgent,
  inspectNodeMotionForAgent,
  listMotionFieldsForAgent,
  listMotionTemplatesForAgent,
} from "./runtime/motionAgentObservation";
export type {
  MotionAgentObservationContext,
  MotionDeviceSummary,
  MotionDiagnosticReason,
  MotionDiagnosticReasonCode,
  MotionFieldsObservation,
  MotionFieldsQuery,
  MotionInputRuleKind,
  MotionInputSlot,
  MotionInputSourceObservation,
  MotionInspectObservation,
  MotionPartObservation,
  MotionRepairSuggestion,
  MotionRuleIndexItem,
  MotionRuleKind,
  MotionRuleObservation,
  MotionRulesFindQuery,
  MotionRuleStatus,
  MotionScalarValue,
  MotionTemplateRefSummary,
  MotionTemplatesFilter,
  MotionTemplatesObservation,
} from "./runtime/motionAgentObservation";
export { auditMotionProjectForAgent } from "./runtime/motionAgentAudit";
export type {
  MotionAgentAuditContext,
  MotionAuditAffectedNode,
  MotionAuditBindingDiagnostic,
  MotionAuditCategory,
  MotionAuditFinding,
  MotionAuditFlaggedRow,
  MotionAuditInput,
  MotionAuditManagerEvidence,
  MotionAuditObservation,
  MotionAuditPerformanceEvidence,
  MotionAuditPreflightItem,
  MotionAuditPreflightKind,
  MotionAuditPrivacySummary,
  MotionAuditProjectPackageEvidence,
  MotionAuditPublishCheckEvidence,
  MotionAuditReadOnlyContract,
  MotionAuditRepairTool,
  MotionAuditResult,
  MotionAuditSeverity,
  MotionAuditSource,
} from "./runtime/motionAgentAudit";
export {
  prepareMotionBatchApplyForAgent,
  prepareMotionPresetSaveForAgent,
  previewMotionBatchForAgent,
} from "./runtime/motionAgentBatch";
export type {
  MotionBatchAdaptedInputItem,
  MotionBatchApplyInput,
  MotionBatchApplyOutput,
  MotionBatchApplyPreparationResult,
  MotionBatchApprovalReason,
  MotionBatchIssueItem,
  MotionBatchPreviewCompatibleRow,
  MotionBatchPreviewData,
  MotionBatchPreviewInput,
  MotionBatchPreviewNeedsRepairRow,
  MotionBatchPreviewResult,
  MotionBatchReferenceChangeCounts,
  MotionBatchReferenceChangeItem,
  MotionBatchReferenceChangeKind,
  MotionBatchSourceInput,
  MotionBatchTargetQuery,
  MotionBatchTemplateRefPair,
  MotionPresetSaveInput,
  MotionPresetSaveOutput,
  MotionPresetSavePreparationResult,
} from "./runtime/motionAgentBatch";
export {
  prepareMotionPresetApplyForAgent,
  prepareMotionRotationSetForAgent,
  prepareMotionRuleDeleteForAgent,
  prepareMotionStyleUpsertForAgent,
} from "./runtime/motionAgentMutation";
export {
  prepareMotionScenarioSaveForAgent,
  prepareMotionSequenceApplyForAgent,
  previewMotionScenarioForAgent,
} from "./runtime/motionAgentScenario";
export type {
  MotionScenarioApprovalReason,
  MotionScenarioFrameDraft,
  MotionScenarioInputDraft,
  MotionScenarioIssue,
  MotionScenarioIssueCode,
  MotionScenarioPlanInput,
  MotionScenarioPreviewData,
  MotionScenarioPreviewResult,
  MotionScenarioSaveInput,
  MotionScenarioSaveOutput,
  MotionScenarioSavePreparationResult,
  MotionScenarioTimelineItem,
  MotionScenarioWaitingSignals,
  MotionSequenceApplyInput,
  MotionSequenceApplyOutput,
  MotionSequenceApplyPreparationResult,
  MotionSequenceInputDraft,
  MotionSequenceKeyDraft,
  MotionSequenceStepDraft,
  MotionSequenceTimelineItem,
  MotionSimulationKind,
  MotionSimulationMarker,
} from "./runtime/motionAgentScenario";
export type {
  MotionAgentMutationContext,
  MotionAgentMutationError,
  MotionAgentMutationOutput,
  MotionAgentMutationResult,
  MotionPresetApplyInput,
  MotionPresetApplyInputSource,
  MotionRotationClearField,
  MotionRotationSetInput,
  MotionRuleDeleteInput,
  MotionStyleUpsertInput,
} from "./runtime/motionAgentMutation";
export {
  selectionMotionNotice,
  MOTION_MANAGER_LABELS,
  type MotionManagerLabels,
} from "./runtime/motionManagerView";
export {
  observeMotion,
  projectMotionDiagnosticsView,
  summarizeCanvasDiagnosticIssues,
  type CanvasDiagnosticIssueSummary,
  type DiagnosticBadgeTone,
  type DiagnosticConditionItem,
  type DiagnosticInputItem,
  type DiagnosticLocateLink,
  type DiagnosticRotationView,
  type DiagnosticStyleDecisionItem,
  type DiagnosticStyleRuleView,
  type InspectorView,
  type MotionDiagnosticsStructuredView,
} from "./runtime/motionInspector";
export {
  EMPTY_SELECT_VALUE,
  MOTION_CHOICE_SLOT_SPEC,
  encodeSelectValue,
  decodeSelectValue,
  parseMotionRuleId,
  motionRuleKeyToTargetRuleId,
  resolveMotionChoiceAnimation,
  reorderStyleRules,
  parsePreviewSampleText,
  ruleSupportsSampleInput,
  buildIsolatedRulePreview,
  getMaterialAssetTabs,
  hasMaterialMotionAssets,
  applyDefaultMotionRuleToStore,
  toggleMotionRuleInStore,
  deleteMotionRuleInStore,
  applyIndependentSourceBinding,
  type MaterialAssetTabId,
  type MotionPreviewRate,
  type MotionRuleDetailMeta,
  type ParsedMotionRuleId,
  type MotionStoreActions,
} from "./runtime/motionUiHelpers";
export * from "./runtime/motionEvents";
export * from "./runtime/emphasis";
export * from "./runtime/simulation";

export { allowsIllustration } from "./types/schema";

export { sequenceRelations } from "./types/scenario";
export type {
  SequenceKey,
  SequenceStep,
  SimulationScenario,
  ScenarioFrame,
  ScenarioInput,
} from "./types/scenario";
export * from "./runtime/scenarioPlayer";
export * from "./runtime/sequence";

export { type CustomEffect } from "./runtime/customEffect";

export { registerRiveEffect, type RiveEffect } from "./runtime/riveEffect";
export { registerLottieEffect, type LottieEffect } from "./runtime/lottieEffect";
export { registerMotionEffect, type MotionEffect } from "./runtime/customEffect";
export {
  motionEffects,
  observeMotionEffects,
  effectKey,
  resolveEffect,
} from "./runtime/customEffect";

export type { SvgPart, SvgPartChange } from "./materials/svgPart";
export {
  SVG_MAX_BYTES,
  resolvePartMaterial,
  resolveImpeller,
  editableSvg,
  createMaterialImports,
  inspectSvg,
  svgLayers,
} from "./materials/svgImport";
export {
  buildSvgImportPlacement,
  canConfirmSvgImport,
  defaultSvgPartName,
  resolveSvgImportNoteKind,
  stripSvgFileExtension,
  validateSvgFileSize,
  type SvgImportDraft,
  type SvgImportNoteKind,
  type SvgImportValidationError,
} from "./runtime/svgImportForm";

export {
  BITMAP_COMPATIBILITY_HINT,
  BITMAP_LAYER_ROLES,
  canEditBitmapNode,
  createBitmapLayersDraft,
  isBitmapLayerOptionDisabled,
  listBitmapMaterialOptions,
  moveBitmapLayer,
  validateBitmapLayersDraft,
} from "./runtime/bitmapEditor";
export {
  buildFrameAssetFromDraft,
  canAddFrameType,
  computeDefaultEndFrame,
  computeFrameGridCount,
  createFrameAssetDraft,
  validateFrameAssetDraft,
  type FrameAssetDraft,
  type FrameAssetDraftValidationResult,
} from "./runtime/frameEditor";
export * from "./materials/projectPackage";
export * from "./runtime/timeline";
export * from "./runtime/keyframeEditor";

export {
  planProcessTrace,
  traceLimits,
  listProcessTraceConnections,
  parseProcessTraceDwell,
  isValidProcessTraceDwell,
  evaluateProcessTraceState,
  type ProcessTracePlanResult,
  type ProcessTraceConnectionOption,
  type ProcessTraceStepView,
  type ProcessTraceStatusKind,
  type ProcessTraceViewModel,
} from "./runtime/processTrace";

export * from "./runtime/frameExport";
