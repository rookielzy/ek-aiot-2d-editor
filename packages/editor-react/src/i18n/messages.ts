import {
  BITMAP_COMPATIBILITY_HINT,
  MOTION_MANAGER_LABELS,
  ROTATION_FEEDBACK_LABELS,
  VIEWER_LABELS,
  type MotionEventRule,
} from "@ek-aiot/2d-editor-core";
import {
  EN_US_DATA_BINDING_MESSAGES,
  EN_US_DATA_SOURCES_MESSAGES,
  ZH_CN_DATA_BINDING_MESSAGES,
  ZH_CN_DATA_SOURCES_MESSAGES,
  type DataBindingMessages,
  type DataSourcesMessages,
} from "./dataSourceMessages";

export {
  EN_US_DATA_BINDING_MESSAGES,
  EN_US_DATA_SOURCES_MESSAGES,
  ZH_CN_DATA_BINDING_MESSAGES,
  ZH_CN_DATA_SOURCES_MESSAGES,
  formatDataBindingProblem,
  formatDataConnectionProblem,
  formatDataQueryProblem,
  formatDataQueryRunStatus,
  formatMessage,
  formatParameterTypeLabel,
  type DataBindingMessages,
  type DataSourcesMessages,
} from "./dataSourceMessages";

export type ReactEditorLocale = "zh-CN" | "en-US";

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends readonly (infer U)[]
    ? readonly U[]
    : T[K] extends object
      ? DeepPartial<T[K]>
      : T[K];
};

export interface ReactEditorMessages {
  shell: {
    brand: string;
    nodesCount: string;
    resources: string;
    properties: string;
    collapse: string;
    theme: string;
    light: string;
    dark: string;
    system: string;
  };
  toolbar: {
    document: string;
    noSelection: string;
    emptyClipboard: string;
    noUndo: string;
    noRedo: string;
    select: string;
    pipeDraw: string;
    pipeEdit: string;
    topologyConnect: string;
    dataSources: string;
    undo: string;
    redo: string;
    copy: string;
    paste: string;
    delete: string;
    zoomIn: string;
    zoomOut: string;
    resetView: string;
    fitToWorld: string;
    importJson: string;
    exportProject: string;
    importProject: string;
    missingProject: string;
    exportJson: string;
    motionManager: typeof import("@ek-aiot/2d-editor-core").MOTION_MANAGER_LABELS.en;
    exportPng: string;
    pngFrameHint: string;
    pngSource: string;
    pngCurrent: string;
    pngDesign: string;
    pngSimulation: string;
    pngTime: string;
    pngTransparent: string;
    pngCancel: string;
    pngSaved: string;
    frameFormat: string;
    frameEnd: string;
    frameLoops: string;
    frameHint: string;
    frameExport: string;
    frameSaved: string;
    frameStart: string;
    pngRatio: string;
    drawPipeHint: string;
    editPipeHint: string;
    topologyConnectHint: string;
  };
  dataSources: DataSourcesMessages;
  dataBinding: DataBindingMessages;
  feedback: {
    importFailedPrefix: string;
    importOverwriteConfirm: string;
    importSuccess: string;
    exportJsonSuccess: string;
    exportJsonFailedFallback: string;
    exportJsonUnknownDetail: string;
    exportPngSuccess: string;
    exportPngFailedFallback: string;
    exportPngUnderlayRenderFailed: string;
    exportPngUnknownDetail: string;
    readFileFailedFallback: string;
    canvasNotReady: string;
  };
  materials: {
    title: string;
    layersTitle?: string;
    materialSearchPlaceholder?: string;
    materialEmpty?: string;
    materialNoResults?: string;
    layerSearchPlaceholder?: string;
    layerNoResults?: string;
    layerEmpty?: string;
    unnamedObject?: string;
    hiddenObject?: string;
    pipe?: string;
    connectionRoute?: string;
    unknownType?: string;
    rect: string;
    circle: string;
    polygon: string;
    textSingle: string;
    textMulti: string;
    chiller?: string;
    chillerChilledWaterInlet?: string;
    chillerChilledWaterOutlet?: string;
    chillerCoolingWaterInlet?: string;
    chillerCoolingWaterOutlet?: string;
    pump?: string;
    pumpSuction?: string;
    pumpDischarge?: string;
    coolingTower?: string;
    plateHeatExchanger?: string;
    airCompressor?: string;
    airDryer?: string;
    airReceiverTank?: string;
    valve?: string;
    powerCabinet?: string;
    groupControlCabinet?: string;
    flowMeter?: string;
    pressureSensor?: string;
    thermoHygrometer?: string;
    electricityMeter?: string;
  };
  sidebar: {
    title: string;
    nodeName?: string;
    dataTab: string;
    styleTab: string;
    motionTab: string;
    canvasPurpose: string;
    training: string;
    mixed: string;
    monitoring: string;
    processDisplay: string;
    rotationFeedback: typeof import("@ek-aiot/2d-editor-core").ROTATION_FEEDBACK_LABELS.zh;
    rotationDriver: string;
    autonomous: string;
    currentDevice: string;
    feedbackField: string;
    runningValue: string;
    offlineValue: string;
    pendingFeedback: string;
    feedbackSample: string;
    feedbackMissing: string;
    rotationHint: string;
    illustrationBlockedNotice: string;
    goToCanvasSettings: string;
    rotationIllustration: string;
    previewRotation: string;
    pauseRotation: string;
    resumeRotation: string;
    resetRotation: string;
    exitRotation: string;
    previewScope: string;
    rule: string;
    object: string;
    canvas: string;
    previewRate: string;
    previewSource: string;
    leaveRotation: string;
    saveRotation: string;
    discardRotation: string;
    continueRotation: string;
    invalidRotation: string;
    rotationRange: string;
    addRotation: string;
    rotationEnabled: string;
    rotationDirection: string;
    clockwise: string;
    counterclockwise: string;
    rpm: string;
    pivotX: string;
    pivotY: string;
    applyRotation: string;
    cancelRotation: string;
    deleteRotation: string;
    editRotation: string;
    emptySelection: string;
    missingMaterialTitle: string;
    missingMaterialBody: string;
    missingMaterialHint: string;
    missingMaterialTypePrefix: string;
  };
  motionPanel: {
    emptyTitle: string;
    emptyDescription: string;
    addMotionAction: string;
    rulesHeading: string;
    statusLive: string;
    statusSimulated: string;
    statusSimulatedContext: string;
    statusPending: string;
    statusError: string;
    statusDisabled: string;
    configuredBadge: string;
    enableRule: string;
    previewRule: string;
    stopPreview: string;
    deleteRule: string;
    openRuleDetail: string;
    topPriorityHint: string;
    addStyleRule: string;
    dragToReorder: string;
    moveUp: string;
    moveDown: string;
    soloPreview: string;
    stopSoloPreview: string;
    diagnosticsErrorTitle: string;
    diagnosticsPendingTitle: string;
    diagnosticsBlockedTitle: string;
    inspectDiagnostics: string;
    openCanvasPurpose: string;
    searchPlaceholder: string;
    noMatchingMotion: string;
    backToList: string;
    unboundGuidanceTitle: string;
    unboundGuidanceBody: string;
    goBindDevice: string;
    useIndependentSource: string;
    advancedSettings: string;
    independentSourceLabel: string;
    independentSourceHint: string;
    previewPlay: string;
    previewStop: string;
    previewActiveNotice: string;
    previewRateLabel: string;
    previewSampleLabel: string;
    previewSamplePlaceholder: string;
    previewUnavailable: string;
    previewBlockedByPurpose: string;
    materialAssetsTrigger: string;
    materialAssetsTitle: string;
    materialAssetsDescription: string;
    contextMenuLabel: string;
    contextAddMotion: string;
    travelModeDemo: string;
    travelModeMeasured: string;
    travelPathLabel: string;
    travelFieldLabel: string;
    travelDurationLabel: string;
    travelModeLabel: string;
    travelOffsetLabel: string;
    travelEndLabel: string;
    travelFollowLabel: string;
    travelLoopLabel: string;
    travelMaxLabel: string;
    travelConnectionLabel: string;
    travelDeviceLabel: string;
    travelMissingPath: string;
    travelNoPathsHint: string;
    travelHint: string;
    eventTriggerLabel: string;
    eventEffectLabel: string;
    eventSourceLabel: string;
    eventGroupInteraction: string;
    eventGroupScene: string;
    eventGroupLifecycle: string;
    eventGroupHost: string;
    eventNameLabel: string;
    eventColorLabel: string;
    eventDurationLabel: string;
    eventCountLabel: string;
    eventRetriggerLabel: string;
    eventLimitLabel: string;
    eventEffectNone: string;
    eventEffectTransition: string;
    eventEffectSweep: string;
    eventDelayLabel: string;
    eventFadeLabel: string;
    eventSlideXLabel: string;
    eventSlideYLabel: string;
    eventScaleLabel: string;
    eventAngleLabel: string;
    eventWidthLabel: string;
    eventIntensityLabel: string;
    eventIntervalLabel: string;
    eventTargetLabel: string;
    eventMaskLabel: string;
    eventSourceSelf: string;
    eventSourceRuleLabel: string;
    eventSourceMissing: string;
    eventRetriggerRestart: string;
    eventRetriggerSmooth: string;
    eventRetriggerIgnore: string;
    eventRetriggerMerge: string;
    eventRetriggerQueue: string;
    eventRetriggerParallel: string;
    eventTargetBody: string;
    eventTargetWhole: string;
    eventTargetText: string;
    eventTargetIcon: string;
    eventNames: Record<MotionEventRule["event"], string>;
    openMotionManagerHint: string;
    driverSectionLabel: string;
    driverFeedback: string;
    driverNumeric: string;
    driverConditions: string;
    driverAuto: string;
    rotationCoreSection: string;
    conditionDialogTitle: string;
    conditionDialogDesc: string;
    editConditionsAction: string;
    mappingDialogTitle: string;
    mappingDialogDesc: string;
    editMappingAction: string;
    mappingAddRow: string;
    mappingRemoveRow: string;
    mappingInputCol: string;
    mappingStartCol: string;
    mappingEndCol: string;
    mappingOutputCol: string;
    mappingRawTableLabel: string;
    mappingPreviewTitle: string;
    syncActiveNotice: string;
    syncPendingNotice: string;
    closeDialog: string;
    pivotSectionTitle: string;
    timingSectionTitle: string;
    directionSectionTitle: string;
    customNoneOption: string;
    customBindField: string;
    customStaticValue: string;
    customNoExtensionsHint: string;
    styleVisualSection: string;
    styleFillLabel: string;
    styleStrokeLabel: string;
    styleLampLabel: string;
    styleRestorePreset: string;
    fillLiquidMasks: string;
    fillMeterTextSection: string;
    mechanicalMotionSection: string;
    transformCoreSection: string;
    transformAdvancedSection: string;
    previewPause: string;
    previewResume: string;
    previewReset: string;
    previewScopeLabel: string;
    previewTrigger: string;
    previewStopAction: string;
    previewFeedbackSample: string;
    previewLimitSample: string;
    previewNumericSample: string;
    previewDirectionSample: string;
    selectPlaceholder: string;
  };
  canvasSettings: {
    title: string;
    motionPolicyTitle: string;
    canvasPurposeLabel: string;
    purposeMonitoring: string;
    purposeProcess: string;
    purposeTraining: string;
    purposeMixed: string;
    purposeMonitoringDesc: string;
    purposeProcessDesc: string;
    purposeTrainingDesc: string;
    purposeMixedDesc: string;
    purposeMonitoringTag: string;
    purposeProcessTag: string;
    purposeTrainingTag: string;
    purposeMixedTag: string;
    purposeOpenInSettings: string;
    purposeToolbarAria: string;
    sizeMode: string;
    fit: string;
    fixed: string;
    width: string;
    height: string;
    backgroundColor: string;
    grid: string;
    spacing: string;
    color: string;
    opacity: string;
    strokeWidth: string;
    snapping: string;
    snappingThresholdPx: string;
    snappingHintPrimary: string;
    snappingHintGrid: string;
    snappingHintBindings: string;
    underlayTitle: string;
    underlayImport: string;
    underlayImporting: string;
    underlayReplace: string;
    underlayRemove: string;
    underlayVisible: string;
    underlayOpacity: string;
    underlayPageSummary: string;
    underlayUnnamedFile: string;
    underlayPageDialogTitle: string;
    underlayPageDialogDescription: string;
    underlayPageInputLabel: string;
    underlayPageInvalid: string;
    underlayPageCancel: string;
    underlayPageConfirm: string;
    underlayLargeFileWarning: string;
    underlayOutOfBoundsWarning: string;
    underlayErrorPasswordRequired: string;
    underlayErrorCorrupted: string;
    underlayErrorNotPdf: string;
    underlayErrorLoadFailed: string;
    underlayErrorUploadFailed: string;
    underlayErrorReadFailed: string;
    underlayStageLoading: string;
    underlayStageRendererUnavailable: string;
    underlayStagePasswordRequired: string;
    underlayStageCorrupted: string;
    underlayStageNotPdf: string;
    underlayStageLoadFailed: string;
  };
  multiSelection: {
    title: string;
    selectedCount: string;
    align: string;
    alignLeft: string;
    alignHCenter: string;
    alignRight: string;
    alignTop: string;
    alignVCenter: string;
    alignBottom: string;
    distribute: string;
    distributeHSpace: string;
    distributeVSpace: string;
    size: string;
    matchWidth: string;
    matchHeight: string;
    matchBoth: string;
    layer: string;
    sendToBack: string;
    sendBackward: string;
    bringForward: string;
    bringToFront: string;
    visibility: string;
    show: string;
    hide: string;
    helperDistribute: string;
    helperMatchSize: string;
    helperAspectRatio: string;
    helperRotated: string;
    helperLayerOrder: string;
    helperLayerStep: string;
    helperVisibility: string;
  };
  nodeAppearance: {
    title: string;
    fill: string;
    border: string;
    borderColor: string;
    visible: string;
    opacity: string;
  };
  nodeGeometry: {
    title: string;
    keepRatioLocked: string;
    angle: string;
    layer: string;
    sendToBack: string;
    sendBackward: string;
    bringForward: string;
    bringToFront: string;
    helperLayerOrder: string;
    helperLayerStep: string;
  };
  nodeBusiness: {
    title: string;
    connectionPorts: string;
    portCount: string;
    editPorts: string;
    addPort: string;
    cancel: string;
    confirm: string;
    placePortHint: string;
    defaultPortName: string;
    done: string;
    portName: string;
    portDescription: string;
    portId: string;
    nameConflict: string;
    portRole: string;
    selectRole: string;
    roleInlet: string;
    roleOutlet: string;
    roleBidirectional: string;
    portCategory: string;
    categoryProcessPiping: string;
    portMedium: string;
    mediumUnspecified: string;
    mediumWater: string;
    unavailableHistoricalValue: string;
    occupiedPortStatus: string;
    deletePort: string;
    occupiedPortSemanticsLocked: string;
    positionX: string;
    positionY: string;
    directionAngle: string;
  };
  deviceBinding: {
    changeDevice: string;
    cancelChange: string;
    confirmUnbind: string;
    cancelUnbind: string;
    unbindWarning: string;
    motionChange: string;
    motionUnbind: string;
    motionDisabled: string;
    title: string;
    bound: string;
    unbound: string;
  };
  dataBindings: {
    selectProperty: string;
    searchProperties: string;
    loadingProperties: string;
    noMatches: string;
    missing: string;
    replace: string;
    refresh: string;
    retry: string;
    loadFailed: string;
    title: string;
    bindDeviceFirst: string;
    readonly: string;
    empty: string;
  };
  dataBindingCard: {
    settings: string;
    back: string;
    more: string;
    showLabel: string;
    attached: string;
    deletePoint: string;
    fallbackTitle: string;
    remove: string;
    propertyName: string;
    fontSize: string;
    align: string;
    alignLeft: string;
    alignCenter: string;
    alignRight: string;
    color: string;
    visible: string;
    fontFamily: string;
    unit: string;
    precision: string;
    prefix: string;
    suffix: string;
  };
  pipeStyle: {
    title: string;
    color: string;
    strokeWidth: string;
    dashed: string;
    rounded: string;
    arrowStart: string;
    arrowEnd: string;
    flowEnabled: string;
    directionHint: string;
    field: string;
    selectField: string;
    changeField: string;
    clearField: string;
    missingSource: string;
    missingField: string;
    loading: string;
    speedModeFixed: string;
    speedModeValue: string;
    signedFlow: {
      mode: string;
      fullScale: string;
      start: string;
      stop: string;
      segments: string;
      hint: string;
      invalid: string;
    };
    speedHint: string;
    speedValueHint: string;
    directionControl: string;
    speedMapping: string;
    enableFlowHint: string;
    forwardValues: string;
    yes: string;
    no: string;
    addValue: string;
    priority: string;
    reverseValues: string;
    speedMode: string;
    speedLabel: string;
    maxSpeedLabel: string;
    summaryTitle: string;
    summaryDirection: string;
    summarySpeed: string;
    summaryStatusFlowOff: string;
    summaryStatusLive: string;
    summaryStatusIllustrative: string;
    summaryStatusIssue: string;
    summaryStatusPending: string;
    summaryBound: string;
    summaryUnbound: string;
    summarySignedDirection: string;
    summaryFixedSpeed: string;
    summaryPreservedInFixed: string;
    summarySourceMissing: string;
    summaryFieldMissing: string;
    summarySpeedNonNumeric: string;
    summaryEmptyHint: string;
    goToMotionFlow: string;
  };
  visualConnectionPromotion: {
    title: string;
    sourceNode: string;
    sourcePort: string;
    targetNode: string;
    targetPort: string;
    selectNode: string;
    selectPort: string;
    mode: string;
    orthogonal: string;
    free: string;
    promote: string;
  };
  connectionRoute: {
    title: string;
    mode: string;
    orthogonal: string;
    free: string;
    waypoints: string;
    reroute: string;
  };
  agentWorkspace: {
    title: string;
    properties: string;
    agent: string;
    conversations: string;
    activeConversations: string;
    archivedConversations: string;
    newConversation: string;
    emptyConversations: string;
    close: string;
    stopAndStart: string;
    deleteConversationTitle: string;
    deleteConversationBody: string;
    cancel: string;
    confirmDelete: string;
    switchConversationTitle: string;
    switchConversationBody: string;
    stayCurrent: string;
    stopAndSwitch: string;
    thinkingSettings: string;
    thinkingMode: string;
    thinkingEnabled: string;
    thinkingDisabled: string;
    reasoningEffort: string;
    reasoningEffortLow: string;
    reasoningEffortHigh: string;
    reasoningEffortMax: string;
    modelContinuationsLimit: string;
    toolCallsLimit: string;
    thinkingSaving: string;
    thinkingUpdateFailed: string;

    renameConversation: string;
    archiveConversation: string;
    restoreConversation: string;
    deleteConversation: string;
    rename: string;
    archive: string;
    restore: string;
    delete: string;
    save: string;
    emptyTimeline: string;
    executionTrace: string;
    rawReasoning: string;
    plan: string;
    version: string;
    arguments: string;
    result: string;
    executionBatch: string;
    budget: string;
    interrupted: string;
    documentRevisionChanged: string;
    clarification: string;
    chooseCandidate: string;
    approvalRequired: string;
    approvalTargets: string;
    revision: string;
    approveAction: string;
    rejectAction: string;
    resumeOnLatestRevision: string;
    completedEffects: string;
    incompleteEffects: string;
    keepResults: string;
    undoBatch: string;
    reconciliationTitle: string;
    reconciliationHint: string;
    connectionFailed: string;
    reconnectHint: string;
    reconnect: string;
    writeLeaseAvailable: string;
    writeLeaseOwned: string;
    writeLeaseOther: string;
    awaitingWriteLease: string;
    awaitingWriteLeaseHint: string;
    acquireWriteLease: string;
    takeoverWriteLease: string;
    releaseWriteLease: string;
    transportFailureAction: string;
    modelFailureAction: string;
    protocolFailureAction: string;
    toolFailureAction: string;
    failureAction: string;
    continueTurn: string;
    inputPlaceholder: string;
    send: string;
    stop: string;
    idle: string;
    connecting: string;
    ready: string;
    error: string;
    disposed: string;
    pending: string;
    in_progress: string;
    completed: string;
    skipped: string;
    running: string;
    awaiting_approval: string;
    awaiting_clarification: string;
    rejected: string;
    expired: string;
    reconciliation_required: string;
    failed: string;
    partially_completed: string;
    kept: string;
    undone: string;
  };
  motionManagerWorkbench: {
    subtitle: string;
    tabRules: string;
    tabLibrary: string;
    tabOrchestration: string;
    tabAudit: string;
    readonlyNotice: string;
    toolbarTooltipDefault: string;
    toolbarIssueTooltip: string;
    allTypes: string;
    allStatuses: string;
    allFields: string;
    noGroup: string;
    colObject: string;
    colRule: string;
    colSource: string;
    colStatus: string;
    colActions: string;
    selectAllRows: string;
    selectRow: string;
    selectedCount: string;
    clearSelection: string;
    batchConfirmTitle: string;
    rebindAction: string;
    rebindSelectConnection: string;
    rebindSelectDevice: string;
    rebindLoadingDevices: string;
    rebindNoDevices: string;
    rebindAffectedNodes: string;
    moreActions: string;
    repairTravel: string;
    repairSequence: string;
    emptyRulesTitle: string;
    emptyRulesDesc: string;
    emptyFilteredTitle: string;
    clearFilters: string;
    sequenceRowsHeading: string;
    copyWizardTitle: string;
    applyWizardTitle: string;
    publishWizardTitle: string;
    copyEmptyTargets: string;
    fieldRemapTitle: string;
    redirectSourceTitle: string;
    redirectSourcePlaceholder: string;
    sharedTemplatesTitle: string;
    sharedTemplatesDesc: string;
    presetsTitle: string;
    presetsDesc: string;
    referencesTitle: string;
    referencesDesc: string;
    entryTypeLabel: string;
    entryVersionLabel: string;
    entryRefsCount: string;
    entryConflictCount: string;
    publishFromNode: string;
    deleteEntry: string;
    deleteEntryConfirm: string;
    emptyTemplates: string;
    emptyPresets: string;
    emptyReferences: string;
    sceneTitle: string;
    sceneDesc: string;
    sceneNode: string;
    sceneEvent: string;
    sceneEnter: string;
    sceneExit: string;
    sceneEffect: string;
    sceneTransition: string;
    sceneSweep: string;
    sceneDelay: string;
    sceneDuration: string;
    sceneTarget: string;
    sceneTargetBody: string;
    sceneTargetWhole: string;
    sceneTargetText: string;
    sceneTargetIcon: string;
    sceneFade: string;
    sceneSlideX: string;
    sceneSlideY: string;
    sceneScale: string;
    sceneAngle: string;
    sceneWidth: string;
    sceneIntensity: string;
    sceneInterval: string;
    scenePasses: string;
    sceneColor: string;
    sceneMaskLeft: string;
    sceneMaskRight: string;
    sceneMaskTop: string;
    sceneMaskBottom: string;
    sceneSave: string;
    sceneRemove: string;
    sceneNoNodes: string;
    sceneValidationError: string;
    travelTitle: string;
    travelDesc: string;
    travelNode: string;
    travelPath: string;
    travelMissingPath: string;
    travelMissingPathHint: string;
    travelMode: string;
    travelMeasured: string;
    travelDemo: string;
    travelOffset: string;
    travelEnd: string;
    travelFollow: string;
    travelConnection: string;
    travelDevice: string;
    travelProperty: string;
    travelMax: string;
    travelDuration: string;
    travelLoop: string;
    travelSave: string;
    travelRemove: string;
    travelNoPaths: string;
    travelValidationError: string;
    sequenceTitle: string;
    sequenceDesc: string;
    sequenceEmpty: string;
    sequenceHealthy: string;
    sequenceQuickClearAfter: string;
    sequenceEditStep: string;
    sequenceExistingInputs: string;
    sequenceNoInputs: string;
    processTraceTitle: string;
    processTraceTrigger: string;
    processTraceLaunch: string;
    processTracePlaying: string;
    processTraceDesc: string;
    processTraceChoose: string;
    processTraceAdd: string;
    processTraceUndo: string;
    processTraceClear: string;
    processTraceDwell: string;
    processTraceDwellLabel: string;
    processTraceDwellRangeError: string;
    processTraceStartFailed: string;
    processTracePlay: string;
    processTraceStop: string;
    processTraceClose: string;
    processTraceBroken: string;
    processTraceLimit: string;
    auditReadyTitle: string;
    auditReadyDesc: string;
    auditBlockedTitle: string;
    auditBlockedDesc: string;
    auditErrorsHeading: string;
    auditWarningsHeading: string;
    auditRefresh: string;
    auditLocateFix: string;
    auditRepairSequence: string;
    auditCanvasScope: string;
    auditNoErrors: string;
    auditNoWarnings: string;
  };
  motionDebugDock: {
    triggerLabel: string;
    triggerTooltip: string;
    dockAriaLabel: string;
    tabSimulation: string;
    tabTimeline: string;
    tabDiagnostics: string;
    densityCompact: string;
    densityStandard: string;
    resizeHandleAria: string;
    collapseDock: string;
    capsuleSimActive: string;
    capsuleSimIdle: string;
    capsuleStopSim: string;
    capsuleTimeline: string;
    capsuleDiagIssues: string;
    capsuleDiagOk: string;
    simContextBadge: string;
    simContextHint: string;
    simIdleHint: string;
    simStartAction: string;
    simStopAction: string;
    simInputsTitle: string;
    simScenariosTitle: string;
    simSequenceTitle: string;
    simSampleExcludedHint: string;
    tlEmptyHint: string;
    tlOpenSimHint: string;
    tlTracksHeader: string;
    tlGroupTracks: string;
    tlUngroup: string;
    tlReuseWithObjects: string;
    tlSolo: string;
    tlMute: string;
    tlKeyframes: string;
    tlEditStep: string;
    tlJumpToEnd: string;
    tlZoomIn: string;
    tlZoomOut: string;
    tlSnap: string;
    tlLoop: string;
    tlLoopIn: string;
    tlLoopOut: string;
    tlAddMarker: string;
    tlPlayheadAria: string;
    tlTrimStart: string;
    tlMove: string;
    tlTrimEnd: string;
    tlKeyChannelLabel: string;
    tlKeyTimeLabel: string;
    tlKeyValueLabel: string;
    tlKeyCurveLabel: string;
    tlKeyResetLinear: string;
    tlKeySave: string;
    tlKeyDelete: string;
    diagSelectObject: string;
    diagEmpty: string;
    diagRotationTitle: string;
    diagElapsedLabel: string;
    diagAngleLabel: string;
    diagLocateRule: string;
    diagLocateBinding: string;
    diagSimulateInputs: string;
    diagSourceLabel: string;
    diagModeLabel: string;
    diagPausedBadge: string;
    diagInputsHeading: string;
    diagConditionsHeading: string;
    diagDecisionsHeading: string;
    diagFieldHeading: string;
    diagRawValue: string;
    diagOrigin: string;
    diagFeedbackLabel: string;
    diagParameterLabel: string;
    diagDirectionLabel: string;
    diagClamped: string;
    diagPriorityPrefix: string;
    diagWinnerPrefix: string;
    diagRecentChanges: string;
    diagNoRecentChanges: string;
  };
  motionViewer: {
    labels: (typeof VIEWER_LABELS)["zh-CN"];
    capsuleAria: string;
    liveShort: string;
    motionOnlyShort: string;
    reducedShort: string;
    staticShort: string;
    skipEntrance: string;
    settingsAria: string;
    sourceLabel: string;
    sourceNone: string;
    sourceLive: string;
    sourceDisplayLocked: string;
    targetLabel: string;
    targetAll: string;
    modeLabel: string;
    modeFull: string;
    modeReduced: string;
    modeStatic: string;
    systemReducedHint: string;
    rateLabel: string;
    qualityLabel: string;
    metricsFps: string;
    metricsActive: string;
    metricsLatency: string;
    metricsWaiting: string;
    localPreferenceHint: string;
  };
  motionAssets: {
    importSvgTrigger: string;
    importSvgTitle: string;
    importSvgDescription: string;
    importChooseFile: string;
    importFileHint: string;
    importFailedPrefix: string;
    importStaticPreview: string;
    importPartPreview: string;
    importMaterialName: string;
    importCandidatePart: string;
    importStaticOnly: string;
    importPartName: string;
    importUnsupportedFallback: string;
    importGroupOnCanvas: string;
    importNoPaths: string;
    importConfirm: string;
    importCancel: string;
    importDone: string;
    importAnother: string;
    importAddToCanvas: string;
    importSuccessSummary: string;
    editSvgPartTrigger: string;
    repairSvgPartTrigger: string;
    openAssetsTrigger: string;
    dialogTitle: string;
    dialogDescription: string;
    tabSvgPart: string;
    tabBitmapFrame: string;
    tabVersion: string;
    expiredNotice: string;
    svgPartCanvasHint: string;
    svgPartStacksHeading: string;
    svgPartStackBefore: string;
    svgPartStackRotor: string;
    svgPartStackBetween: string;
    svgPartStackAfter: string;
    svgPartLayersHeading: string;
    svgPartSelectedCount: string;
    svgPartNameLabel: string;
    svgPartDefaultName: string;
    svgPartPivotX: string;
    svgPartPivotY: string;
    svgPartCenterPivot: string;
    svgPartEffectLabel: string;
    svgPartEffectRotation: string;
    svgPartEffectStatic: string;
    svgPartDefaultRpm: string;
    svgPartDirectionLabel: string;
    svgPartClockwise: string;
    svgPartCounterclockwise: string;
    svgPartInitialLabel: string;
    svgPartInitialStopped: string;
    svgPartInitialPending: string;
    svgPartRunFieldLabel: string;
    svgPartPreserveRuleHint: string;
    svgPartRepairBanner: string;
    svgPartErrorMaxStacks: string;
    svgPartErrorInvalid: string;
    svgPartJsonTitle: string;
    svgPartJsonLoad: string;
    svgPartJsonGenerate: string;
    svgPartJsonInvalid: string;
    svgPartTestSpin: string;
    svgPartStopSpin: string;
    svgPartRestoreCatalog: string;
    svgPartDelete: string;
    svgPartApply: string;
    svgPartUnsavedWarning: string;
    svgPartKeepEditing: string;
    svgPartDiscardChanges: string;
    bitmapCompatibilityHint: string;
    bitmapSectionTitle: string;
    bitmapRoleBase: string;
    bitmapRoleBlade: string;
    bitmapRoleCover: string;
    bitmapChooseImage: string;
    bitmapMissing: string;
    bitmapOpacity: string;
    bitmapVisible: string;
    bitmapHidden: string;
    bitmapMoveBack: string;
    bitmapMoveForward: string;
    bitmapApply: string;
    bitmapRestoreSingle: string;
    bitmapInvalidHint: string;
    bitmapSavedNotice: string;
    frameSectionTitle: string;
    frameHint: string;
    frameImageLabel: string;
    frameAdd: string;
    frameRemoveLast: string;
    frameClear: string;
    frameListEmpty: string;
    frameColumns: string;
    frameRows: string;
    frameFps: string;
    frameStart: string;
    frameEnd: string;
    frameCycles: string;
    frameStop: string;
    frameDirection: string;
    frameDirForward: string;
    frameDirReverse: string;
    frameDirAlternate: string;
    frameApply: string;
    frameRemove: string;
    frameInvalidHint: string;
    frameSavedNotice: string;
    versionFamilyLabel: string;
    versionCurrentLabel: string;
    versionLatestLabel: string;
    versionOriginal: string;
    versionUpToDate: string;
    versionUpdateAvailable: string;
    versionCurrentMissing: string;
    versionAdrHint: string;
    versionUpgradeTitle: string;
    versionTargetLabel: string;
    versionLatestTag: string;
    versionNoOtherVersions: string;
    versionScopeLabel: string;
    versionScopeSingle: string;
    versionScopeBatch: string;
    versionSelectAll: string;
    versionCurrentTag: string;
    versionAlreadyTarget: string;
    versionResetOverrides: string;
    versionDiffAdded: string;
    versionDiffRemoved: string;
    versionDiffRenamed: string;
    versionDiffOverrides: string;
    versionOverridePivot: string;
    versionOverrideBitmap: string;
    versionOverrideSvgPart: string;
    versionOverrideFrame: string;
    versionBlocked: string;
    versionConfirmRelink: string;
    versionApplySwitch: string;
    versionApplyBatch: string;
    versionReleaseTitle: string;
    versionMaterialId: string;
    versionReleaseTag: string;
    versionReleaseName: string;
    versionPreviewPublish: string;
    versionSaveAsNew: string;
    versionConfirmPublish: string;
    versionConfirmSave: string;
    versionAffectedSummary: string;
    versionReleaseError: string;
    versionReleaseSuccess: string;
  };
  defaults: {
    newBindingName: string;
  };
}

export const DEFAULT_REACT_EDITOR_MESSAGES = {
  shell: {
    brand: "2D Editor",
    nodesCount: "图元",
    resources: "资源面板",
    properties: "属性面板",
    collapse: "收起面板",
    theme: "主题",
    light: "浅色",
    dark: "深色",
    system: "跟随系统",
  },
  toolbar: {
    document: "文档",
    noSelection: "请先选择图元",
    emptyClipboard: "请先复制图元",
    noUndo: "没有可撤销的操作",
    noRedo: "没有可重做的操作",
    select: "选择",
    pipeDraw: "管道",
    pipeEdit: "编辑",
    topologyConnect: "拓扑连接",
    dataSources: "数据源",
    undo: "撤销",
    redo: "重做",
    copy: "复制",
    paste: "粘贴",
    delete: "删除",
    zoomIn: "放大",
    zoomOut: "缩小",
    resetView: "重置视角",
    fitToWorld: "适配画布",
    importJson: "导入 JSON",
    exportProject: "导出工程包",
    importProject: "导入工程包",
    missingProject: "缺失物料、部件或模板",
    exportJson: "导出 JSON",
    exportPng: "导出 PNG",
    motionManager: MOTION_MANAGER_LABELS.zh,
    pngFrameHint: "当前帧可能包含真实读数，请在分享前检查图片。",
    pngSource: "PNG 来源",
    pngCurrent: "当前帧（可能含真实读数）",
    pngDesign: "设计图",
    pngSimulation: "模拟帧",
    pngTime: "模拟时刻 (ms)",
    pngTransparent: "透明背景",
    pngCancel: "取消导出",
    pngSaved: "已导出 PNG",
    frameFormat: "导出格式",
    frameEnd: "结束时间 (ms)",
    frameLoops: "播放次数",
    frameHint:
      "仅用模拟场景，分享前检查敏感读数与底图。仅 PNG 支持透明。最多 600 帧（视频含重复播放），每帧 8 MP，累计 PNG 与编码各限 128 MiB。",
    frameExport: "导出动画",
    frameSaved: "动画已导出",
    frameStart: "开始时间 (ms)",
    pngRatio: "PNG 倍率",
    drawPipeHint: "Enter/双击完成 / Esc 取消 / Shift：临时自由",
    editPipeHint: "正交默认 / Shift 临时自由 / 双击线段插点 / 双击点删点 / Esc 回到选择",
    topologyConnectHint: "从可用出口开始，在兼容且空闲的入口结束 / Esc 取消",
  },
  dataSources: ZH_CN_DATA_SOURCES_MESSAGES,
  dataBinding: ZH_CN_DATA_BINDING_MESSAGES,
  feedback: {
    importFailedPrefix: "导入失败",
    importOverwriteConfirm: "导入会覆盖当前画布与节点，是否继续？",
    importSuccess: "导入成功",
    exportJsonSuccess: "已导出 JSON",
    exportJsonFailedFallback: "JSON 导出失败",
    exportJsonUnknownDetail: "发生未知 JSON 导出错误",
    exportPngSuccess: "已导出 PNG，当前帧可能包含真实读数",
    exportPngFailedFallback: "导出失败",
    exportPngUnderlayRenderFailed: "底图渲染失败",
    exportPngUnknownDetail: "发生未知导出错误",
    readFileFailedFallback: "无法读取文件",
    canvasNotReady: "画布未就绪",
  },
  materials: {
    title: "物料",
    layersTitle: "图层",
    materialSearchPlaceholder: "搜索物料",
    materialEmpty: "暂无可用物料",
    materialNoResults: "没有匹配的物料",
    layerSearchPlaceholder: "搜索画布对象",
    layerNoResults: "没有匹配的画布对象",
    layerEmpty: "画布中暂无对象",
    unnamedObject: "未命名对象",
    hiddenObject: "已隐藏",
    pipe: "管道",
    connectionRoute: "连接路径",
    unknownType: "未知类型",
    rect: "矩形",
    circle: "圆形",
    polygon: "多边形",
    textSingle: "单行文本",
    textMulti: "多行文本",
    chiller: "主机",
    chillerChilledWaterInlet: "冷冻水入口",
    chillerChilledWaterOutlet: "冷冻水出口",
    chillerCoolingWaterInlet: "冷却水入口",
    chillerCoolingWaterOutlet: "冷却水出口",
    pump: "水泵",
    pumpSuction: "吸入口",
    pumpDischarge: "排出口",
    coolingTower: "冷却塔",
    plateHeatExchanger: "板换",
    airCompressor: "空压机",
    airDryer: "冷干机",
    airReceiverTank: "储气罐",
    valve: "阀门",
    powerCabinet: "供电箱",
    groupControlCabinet: "群控柜",
    flowMeter: "流量计",
    pressureSensor: "压力传感器",
    thermoHygrometer: "温湿度计",
    electricityMeter: "电表",
  },
  sidebar: {
    title: "属性",
    nodeName: "名称",
    dataTab: "数据",
    styleTab: "样式",
    motionTab: "动效",
    canvasPurpose: "画布用途",
    training: "培训演示",
    mixed: "混合场景",
    monitoring: "生产监控",
    processDisplay: "工艺展示",
    rotationHint: "生产监控需要设备反馈。工艺展示与混合场景允许示意播放。固定转速为示意值。",
    illustrationBlockedNotice: "当前画布用途（{purpose}）禁止示意动效自动播放。",
    goToCanvasSettings: "前往画布设置",
    rotationFeedback: ROTATION_FEEDBACK_LABELS.zh,
    rotationDriver: "驱动方式",
    autonomous: "自主播放",
    currentDevice: "当前设备反馈",
    feedbackField: "设备字段",
    runningValue: "运行值",
    offlineValue: "离线值（可选）",
    pendingFeedback: "待配置 · 请绑定设备并选择字段和运行值。保存后保持禁用。",
    feedbackSample: "模拟输入",
    feedbackMissing: "未读取到枚举或布尔字段，请检查设备绑定和接口。",
    rotationIllustration: "示意旋转",
    previewRotation: "试播",
    pauseRotation: "暂停",
    resumeRotation: "恢复",
    resetRotation: "复位",
    exitRotation: "退出试播",
    previewScope: "试播范围",
    rule: "单条规则",
    object: "当前对象",
    canvas: "整张画布",
    previewRate: "播放倍率",
    previewSource: "示意 · 不接入实时数据",
    leaveRotation: "保存对旋转规则的修改？",
    saveRotation: "保存",
    discardRotation: "放弃",
    continueRotation: "继续编辑",
    invalidRotation: "目标或规则已变更，试播已结束。",
    rotationRange: "拖动调整转速",
    addRotation: "添加示意旋转",
    rotationEnabled: "启用旋转",
    rotationDirection: "方向",
    clockwise: "顺时针",
    counterclockwise: "逆时针",
    rpm: "示意转速（转/分钟）",
    pivotX: "轴心 X (%)",
    pivotY: "轴心 Y (%)",
    applyRotation: "应用",
    cancelRotation: "取消",
    deleteRotation: "删除旋转",
    editRotation: "编辑旋转",
    emptySelection: "请选择一个图元",
    missingMaterialTitle: "物料缺失",
    missingMaterialBody: "当前节点未在运行时物料集中解析到定义，画布将显示告警占位。",
    missingMaterialHint: "请在宿主 materials 中补齐该 type，或切回 append。",
    missingMaterialTypePrefix: "type",
  },
  motionPanel: {
    emptyTitle: "尚未配置动效",
    emptyDescription: "按需添加旋转、状态样式、液位、强调或流动效果。",
    addMotionAction: "添加动效",
    rulesHeading: "已配置动效",
    statusLive: "实时",
    statusSimulated: "示意",
    statusSimulatedContext: "模拟",
    statusPending: "待配置",
    statusError: "异常",
    statusDisabled: "已停用",
    configuredBadge: "已配置",
    enableRule: "启用规则",
    previewRule: "孤立试播",
    stopPreview: "停止试播",
    deleteRule: "删除规则",
    openRuleDetail: "编辑规则详情",
    topPriorityHint: "上方优先",
    addStyleRule: "新增状态规则",
    dragToReorder: "拖拽调整优先级",
    moveUp: "上移优先级",
    moveDown: "下移优先级",
    soloPreview: "独奏试播",
    stopSoloPreview: "停止独奏",
    diagnosticsErrorTitle: "{count} 项动效异常",
    diagnosticsPendingTitle: "{count} 项动效待配置",
    diagnosticsBlockedTitle: "当前画布用途禁止示意播放",
    inspectDiagnostics: "查看诊断",
    openCanvasPurpose: "切换用途",
    searchPlaceholder: "搜索动效或预设（支持中英文）…",
    noMatchingMotion: "未找到匹配的动效",
    backToList: "返回动效列表",
    unboundGuidanceTitle: "节点尚未绑定设备",
    unboundGuidanceBody: "数据驱动动效需绑定设备，或为本规则指定独立数据源。",
    goBindDevice: "去绑定设备",
    useIndependentSource: "改用独立数据源",
    advancedSettings: "高级设置",
    independentSourceLabel: "独立跨设备数据源",
    independentSourceHint: "可不绑定当前节点，直接选择任意连接中的设备与字段驱动本规则。",
    previewPlay: "试播",
    previewStop: "停止",
    previewActiveNotice: "孤立试播中，不修改文档",
    previewRateLabel: "试播倍速",
    previewSampleLabel: "临时样本值",
    previewSamplePlaceholder: "如 true / 42",
    previewUnavailable: "当前规则暂不支持孤立试播",
    previewBlockedByPurpose: "当前画布用途禁止示意试播",
    materialAssetsTrigger: "部件与物料资源…",
    materialAssetsTitle: "部件与物料资源",
    materialAssetsDescription: "管理当前图元的 SVG 部件、位图分层、帧序列与物料版本。",
    contextMenuLabel: "对象动效菜单",
    contextAddMotion: "添加动效…",
    travelModeDemo: "示意行程",
    travelModeMeasured: "实测里程",
    travelPathLabel: "参照路径",
    travelFieldLabel: "里程字段",
    travelDurationLabel: "行程时长",
    travelModeLabel: "驱动方式",
    travelOffsetLabel: "法向偏移",
    travelEndLabel: "终点比例",
    travelFollowLabel: "跟随路径朝向",
    travelLoopLabel: "循环往返",
    travelMaxLabel: "终点里程值",
    travelConnectionLabel: "数据连接",
    travelDeviceLabel: "设备 ID",
    travelMissingPath: "缺少原参照路径",
    travelNoPathsHint: "画布中尚无可用管道或连接路径。",
    travelHint: "实测仅跟随里程；示意仅在工艺展示或混合画布播放。",
    eventTriggerLabel: "触发事件",
    eventEffectLabel: "视觉效果",
    eventSourceLabel: "事件来源",
    eventGroupInteraction: "交互触发",
    eventGroupScene: "场景进退场",
    eventGroupLifecycle: "动效生命周期",
    eventGroupHost: "宿主事件",
    eventNameLabel: "宿主事件名",
    eventColorLabel: "提示颜色",
    eventDurationLabel: "持续时长",
    eventCountLabel: "播放次数",
    eventRetriggerLabel: "重复触发策略",
    eventLimitLabel: "并发上限",
    eventEffectNone: "高亮反馈",
    eventEffectTransition: "进退场过渡",
    eventEffectSweep: "扫光效果",
    eventDelayLabel: "延迟启动",
    eventFadeLabel: "淡入淡出",
    eventSlideXLabel: "水平位移",
    eventSlideYLabel: "垂直位移",
    eventScaleLabel: "初始缩放",
    eventAngleLabel: "扫光角度",
    eventWidthLabel: "光带宽度",
    eventIntensityLabel: "光带强度",
    eventIntervalLabel: "循环间隔",
    eventTargetLabel: "作用目标",
    eventMaskLabel: "遮罩边距 (%)",
    eventSourceSelf: "当前对象自身",
    eventSourceRuleLabel: "来源规则 ID",
    eventSourceMissing: "引用的来源对象不存在",
    eventRetriggerRestart: "重新开始",
    eventRetriggerSmooth: "平滑衔接",
    eventRetriggerIgnore: "忽略新触发",
    eventRetriggerMerge: "合并触发",
    eventRetriggerQueue: "排队播放",
    eventRetriggerParallel: "并行播放",
    eventTargetBody: "图元主体",
    eventTargetWhole: "整体（含文字）",
    eventTargetText: "仅文字",
    eventTargetIcon: "仅图标",
    eventNames: {
      click: "单击",
      dblclick: "双击",
      enter: "移入",
      leave: "移出",
      press: "按下",
      release: "松开",
      longpress: "长按",
      focus: "聚焦",
      blur: "失焦",
      confirm: "确认",
      "scene-enter": "场景进场",
      "scene-exit": "场景退场",
      start: "开始时",
      cycle: "循环时",
      complete: "完成时",
      stop: "停止时",
      host: "宿主事件",
    },
    openMotionManagerHint: "可在顶部「动效管理」中进行跨对象高级编排。",
    driverSectionLabel: "驱动方式",
    driverFeedback: "设备反馈",
    driverNumeric: "数值跟随",
    driverConditions: "复合条件",
    driverAuto: "示意自主",
    rotationCoreSection: "转速与方向",
    conditionDialogTitle: "复合条件树与表达式",
    conditionDialogDesc: "配置嵌套逻辑组、跨设备字段、安全计算表达式与时序触发器。",
    editConditionsAction: "编辑复合条件与触发器…",
    mappingDialogTitle: "映射曲线与分段编辑",
    mappingDialogDesc: "以结构化表格或曲线预览编辑输入到转速/角度的映射关系。",
    editMappingAction: "编辑映射表 / 曲线…",
    mappingAddRow: "新增分段点",
    mappingRemoveRow: "删除此行",
    mappingInputCol: "输入值",
    mappingStartCol: "起始输入",
    mappingEndCol: "结束输入",
    mappingOutputCol: "输出值",
    mappingRawTableLabel: "映射表原始表达式",
    mappingPreviewTitle: "传输曲线预览",
    syncActiveNotice: "更改已实时同步到文档（支持 Ctrl+Z 撤销）",
    syncPendingNotice: "存在未完成或无效项，修正后将自动同步",
    closeDialog: "完成",
    pivotSectionTitle: "轴心坐标与目标部件",
    timingSectionTitle: "周期、缓动与停止方式",
    directionSectionTitle: "动态方向映射",
    customNoneOption: "未选择",
    customBindField: "绑定字段",
    customStaticValue: "固定数值",
    customNoExtensionsHint: "当前图元类型暂无已注册的自定义动效扩展。",
    styleVisualSection: "视觉变化",
    styleFillLabel: "填充色",
    styleStrokeLabel: "描边色",
    styleLampLabel: "状态灯颜色",
    styleRestorePreset: "恢复预设状态集",
    fillLiquidMasks: "液位遮罩与可见部件",
    fillMeterTextSection: "关联测点滚数样式",
    mechanicalMotionSection: "运动参数",
    transformCoreSection: "核心效果参数",
    transformAdvancedSection: "合成与作用目标",
    previewPause: "暂停",
    previewResume: "继续",
    previewReset: "复位",
    previewScopeLabel: "试播范围",
    previewTrigger: "触发",
    previewStopAction: "停止测试",
    previewFeedbackSample: "反馈样本",
    previewLimitSample: "限位样本",
    previewNumericSample: "数值样本",
    previewDirectionSample: "方向样本",
    selectPlaceholder: "请选择…",
  },
  canvasSettings: {
    title: "画布设置",
    motionPolicyTitle: "画布用途 / 动效策略",
    canvasPurposeLabel: "画布用途",
    purposeMonitoring: "生产监控",
    purposeProcess: "工艺展示",
    purposeTraining: "培训演示",
    purposeMixed: "混合场景",
    purposeMonitoringDesc: "仅依赖设备实时反馈播放，禁止无绑定示意动效。",
    purposeProcessDesc: "允许明确标注的示意与自主播放，适合工艺流程展示。",
    purposeTrainingDesc: "面向模拟工况与教学演示，禁止无依据的自主示意播放。",
    purposeMixedDesc: "按对象区分真实反馈与示意动效，可同时使用两类表现。",
    purposeMonitoringTag: "实测驱动",
    purposeProcessTag: "允许示意",
    purposeTrainingTag: "模拟教学",
    purposeMixedTag: "按对象区分",
    purposeOpenInSettings: "在画布设置中查看…",
    purposeToolbarAria: "画布用途",
    sizeMode: "尺寸模式",
    fit: "自适应",
    fixed: "固定",
    width: "宽",
    height: "高",
    backgroundColor: "背景色",
    grid: "网格",
    spacing: "间距",
    color: "颜色",
    opacity: "透明度",
    strokeWidth: "线宽",
    snapping: "吸附",
    snappingThresholdPx: "阈值（px）",
    snappingHintPrimary: "拖拽节点 / 绘制管道点位 / 拖拽管道拐点时生效；默认关闭",
    snappingHintGrid:
      "网格吸附依赖“网格”已开启；对象吸附支持节点 bbox 边/中线（管道点位不吸附管道）",
    snappingHintBindings: "业务测点文本不参与吸附边界",
    underlayTitle: "底图",
    underlayImport: "导入 PDF",
    underlayImporting: "正在导入底图…",
    underlayReplace: "替换",
    underlayRemove: "移除",
    underlayVisible: "显示底图",
    underlayOpacity: "透明度",
    underlayPageSummary: "第 {page} 页",
    underlayUnnamedFile: "未命名 PDF",
    underlayPageDialogTitle: "选择底图页码",
    underlayPageDialogDescription: "“{fileName}”共 {count} 页，请选择要导入的页面。",
    underlayPageInputLabel: "页码（1–{count}）",
    underlayPageInvalid: "请输入 1 到 {count} 之间的整数页码",
    underlayPageCancel: "取消",
    underlayPageConfirm: "确认导入",
    underlayLargeFileWarning: "文件超过 10 MB，当前以内嵌方式保存，可能导致文档体积较大。",
    underlayOutOfBoundsWarning: "有 {count} 个节点位于新画布范围外，原有位置已保留。",
    underlayErrorPasswordRequired: "PDF 受密码保护，无法导入。",
    underlayErrorCorrupted: "PDF 文件已损坏，无法读取。",
    underlayErrorNotPdf: "所选文件不是有效的 PDF 文件。",
    underlayErrorLoadFailed: "PDF 加载失败，请重试。",
    underlayErrorUploadFailed: "底图上传失败，文档未修改。",
    underlayErrorReadFailed: "无法读取所选文件，文档未修改。",
    underlayStageLoading: "底图加载中...",
    underlayStageRendererUnavailable: "未配置 PDF 底图渲染器",
    underlayStagePasswordRequired: "底图受密码保护，无法加载",
    underlayStageCorrupted: "底图文件已损坏，无法加载",
    underlayStageNotPdf: "底图文件不是有效的 PDF",
    underlayStageLoadFailed: "底图加载失败",
  },
  multiSelection: {
    title: "多选",
    selectedCount: "已选 {count} 个图元",
    align: "对齐",
    alignLeft: "左",
    alignHCenter: "水平中",
    alignRight: "右",
    alignTop: "上",
    alignVCenter: "垂直中",
    alignBottom: "下",
    distribute: "分布",
    distributeHSpace: "水平间距",
    distributeVSpace: "垂直间距",
    size: "尺寸",
    matchWidth: "等宽",
    matchHeight: "等高",
    matchBoth: "等宽高",
    layer: "图层",
    sendToBack: "置底",
    sendBackward: "下移",
    bringForward: "上移",
    bringToFront: "置顶",
    visibility: "可见性",
    show: "显示",
    hide: "隐藏",
    helperDistribute: "至少 3 个图元；按未旋转框等间距分布",
    helperMatchSize: "至少 2 个图元；等宽/等高取集合最大尺寸",
    helperAspectRatio: "图片/多边形等图元：等宽/等高保持比例；等宽高直接匹配尺寸",
    helperRotated: "旋转节点按未旋转框对齐",
    helperLayerOrder: "多选图层：置顶/置底按当前渲染顺序保留选中集合内部顺序",
    helperLayerStep: "上移/下移：按相邻交换移动一步；连续选中块整体移动一步",
    helperVisibility: "批量显隐：隐藏后保留选中，可用“显示”恢复",
  },
  nodeAppearance: {
    title: "外观",
    fill: "填充",
    border: "边框",
    borderColor: "边框色",
    visible: "显示",
    opacity: "透明度",
  },
  nodeGeometry: {
    title: "几何",
    keepRatioLocked: "保持比例：锁定",
    angle: "角度",
    layer: "图层",
    sendToBack: "置底",
    sendBackward: "下移",
    bringForward: "上移",
    bringToFront: "置顶",
    helperLayerOrder: "置顶/置底按当前渲染顺序处理层级",
    helperLayerStep: "上移/下移：按当前渲染顺序相邻交换",
  },
  nodeBusiness: {
    title: "业务属性",
    connectionPorts: "连接端口",
    portCount: "共 {count} 个",
    editPorts: "编辑端口",
    addPort: "新增端口",
    cancel: "取消",
    confirm: "确认",
    placePortHint: "在对象范围内单击以放置端口",
    defaultPortName: "端口 {index}",
    done: "完成",
    portName: "名称",
    portDescription: "描述",
    portId: "端口 ID",
    nameConflict: "名称冲突",
    portRole: "角色",
    selectRole: "请选择角色",
    roleInlet: "入口",
    roleOutlet: "出口",
    roleBidirectional: "双向",
    portCategory: "连接类别",
    categoryProcessPiping: "工艺管道",
    portMedium: "介质",
    mediumUnspecified: "未指定",
    mediumWater: "水",
    unavailableHistoricalValue: "{value}（不可用历史值）",
    occupiedPortStatus: "已占用",
    deletePort: "删除端口",
    occupiedPortSemanticsLocked: "端口已连接，请先断开后再修改角色、类别、介质或删除端口",
    positionX: "X (%)",
    positionY: "Y (%)",
    directionAngle: "方向 (°)",
  },
  deviceBinding: {
    changeDevice: "更换设备",
    cancelChange: "取消更换",
    confirmUnbind: "确认解绑",
    cancelUnbind: "取消",
    unbindWarning: "解除绑定将同时清空当前 {count} 个测点，可通过撤销恢复。",
    motionChange: "动效引用 {fields}。换绑仅保留兼容规则的启用状态，请在动效页检查停用项。",
    motionUnbind: "解绑将停用引用 {fields} 的动效，可撤销恢复。",
    motionDisabled: "已停用动效引用 {fields}，请在动效页核对后启用。",
    title: "① 绑定设备",
    bound: "已绑定",
    unbound: "未绑定",
  },
  dataBindings: {
    selectProperty: "选择测点",
    searchProperties: "搜索测点",
    loadingProperties: "正在加载测点…",
    noMatches: "没有匹配测点",
    missing: "以下测点在新设备中未找到",
    replace: "更换数据项",
    refresh: "刷新",
    retry: "重试",
    loadFailed: "测点加载失败",
    title: "② 勾选测点",
    bindDeviceFirst: "先在上方选择一台设备，即可勾选要显示的测点",
    readonly: "当前模式只读，不能修改测点配置",
    empty: "设备暂无可用数据项",
  },
  dataBindingCard: {
    settings: "设置",
    back: "← 返回组件",
    more: "更多格式与位置",
    showLabel: "显示名称",
    attached: "已添加",
    deletePoint: "删除此测点",
    fallbackTitle: "测点",
    remove: "删除",
    propertyName: "显示名称",
    fontSize: "字号",
    align: "对齐",
    alignLeft: "左",
    alignCenter: "中",
    alignRight: "右",
    color: "颜色",
    visible: "画布显示",
    fontFamily: "字体",
    unit: "单位",
    precision: "小数位数",
    prefix: "前缀",
    suffix: "后缀",
  },
  pipeStyle: {
    title: "管道样式",
    color: "颜色",
    strokeWidth: "线宽",
    dashed: "虚线",
    rounded: "圆角",
    arrowStart: "起点箭头",
    arrowEnd: "终点箭头",
    flowEnabled: "开启流向动画",
    directionHint: "未绑定方向时，正向流动仅作示意。",
    field: "数据项",
    selectField: "选择数据项",
    changeField: "更换",
    clearField: "清除",
    missingSource: "数据源缺失或接口未配置，已保留绑定。",
    missingField: "实时数据中找不到此数据项，已保留绑定。",
    loading: "正在加载数据项…",
    speedModeFixed: "固定速度",
    speedModeValue: "跟随数据项",
    signedFlow: {
      mode: "有符号流量 / 功率",
      fullScale: "满量程",
      start: "启动阈值",
      stop: "停止阈值",
      segments: "分段速度（流量绝对值=px/s）",
      hint: "正负号决定方向。停止阈值 ≤ 启动阈值 ≤ 满量程。分段按流量递增填写，如 25=40, 50=70，留空按比例换算。",
      invalid: "请检查阈值和分段范围。",
    },
    speedHint: "请选择数值型数据项来控制速度。",
    speedValueHint: "留空时使用 120 px/s，设为 0 时停止。",
    directionControl: "方向控制",
    speedMapping: "速度映射",
    enableFlowHint: "先开启流向动画",
    forwardValues: "正向值",
    yes: "是 (true)",
    no: "否 (false)",
    addValue: "输入值，按逗号或回车添加",
    priority: "未匹配时停止，同时匹配时反向优先。",
    reverseValues: "反向值",
    speedMode: "速度模式",
    speedLabel: "速度（px/s）",
    maxSpeedLabel: "最大速度（px/s）",
    summaryTitle: "管道数据绑定",
    summaryDirection: "方向绑定",
    summarySpeed: "速度绑定",
    summaryStatusFlowOff: "未启用流动",
    summaryStatusLive: "数据驱动",
    summaryStatusIllustrative: "示意流动",
    summaryStatusIssue: "来源异常",
    summaryStatusPending: "待配置",
    summaryBound: "已绑定",
    summaryUnbound: "未绑定",
    summarySignedDirection: "跟随有符号流量",
    summaryFixedSpeed: "固定速度 · {speed} px/s",
    summaryPreservedInFixed: "（固定速度模式下保留）",
    summarySourceMissing: "数据源缺失",
    summaryFieldMissing: "字段缺失",
    summarySpeedNonNumeric: "非数值字段",
    summaryEmptyHint: "管道流向、速度数据绑定与流动样式均在「动效」标签页配置。",
    goToMotionFlow: "前往动效配置流动 →",
  },
  visualConnectionPromotion: {
    title: "升级连接",
    sourceNode: "源节点",
    sourcePort: "源端口",
    targetNode: "目标节点",
    targetPort: "目标端口",
    selectNode: "请选择节点",
    selectPort: "请选择端口",
    mode: "路线模式",
    orthogonal: "正交",
    free: "自由",
    promote: "升级连接",
  },
  connectionRoute: {
    title: "连接路径",
    mode: "路线模式",
    orthogonal: "正交",
    free: "自由",
    waypoints: "途经点",
    reroute: "重新布线",
  },
  agentWorkspace: {
    title: "Agent",
    properties: "属性",
    agent: "Agent",
    conversations: "Agent 会话",
    activeConversations: "活动",
    archivedConversations: "已归档",
    newConversation: "新建会话",
    emptyConversations: "暂无会话",
    close: "关闭 Agent",
    stopAndStart: "停止并开始新回合",
    deleteConversationTitle: "删除此会话？",
    deleteConversationBody: "会话轨迹将被删除，已经产生的画布效果不会改变。",
    cancel: "取消",
    confirmDelete: "确认删除",
    switchConversationTitle: "停止当前回合后切换？",
    switchConversationBody: "当前回合不能在隐藏会话中继续。已完成的内容和画布效果会保留。",
    stayCurrent: "留在当前会话",
    stopAndSwitch: "停止并切换",
    thinkingSettings: "思考设置",
    thinkingMode: "思考模式",
    thinkingEnabled: "已开启",
    thinkingDisabled: "已关闭",
    reasoningEffort: "思考强度",
    reasoningEffortLow: "低",
    reasoningEffortHigh: "高",
    reasoningEffortMax: "最高",
    modelContinuationsLimit: "对话轮次上限",
    toolCallsLimit: "工具调用上限",
    thinkingSaving: "正在保存思考设置",
    thinkingUpdateFailed: "思考设置保存失败，请重试。",

    renameConversation: "重命名会话",
    archiveConversation: "归档会话",
    restoreConversation: "恢复会话",
    deleteConversation: "删除会话",
    rename: "改名",
    archive: "归档",
    restore: "恢复",
    delete: "删除",
    save: "保存",
    emptyTimeline: "发送一条意图开始协作",
    executionTrace: "执行过程",
    rawReasoning: "模型原始推理",
    plan: "执行计划",
    version: "版本",
    arguments: "参数",
    result: "结果",
    executionBatch: "执行批次",
    budget: "自主运行预算",
    interrupted: "回合已中断",
    documentRevisionChanged: "画布文档已变化",
    clarification: "请选择 Agent 高亮的目标",
    chooseCandidate: "选择目标",
    approvalRequired: "此操作需要确认",
    approvalTargets: "目标",
    revision: "revision",
    approveAction: "批准操作",
    rejectAction: "拒绝操作",
    resumeOnLatestRevision: "基于最新画布继续",
    completedEffects: "已提交效果",
    incompleteEffects: "未完成效果",
    keepResults: "保留已提交效果",
    undoBatch: "撤销整个批次",
    reconciliationTitle: "需要人工核对",
    reconciliationHint: "请对照当前画布确认该操作是否已生效，系统不会猜测性重试。",
    connectionFailed: "Agent 连接已中断",
    reconnectHint: "重新连接会从最后确认的事件游标继续同步。",
    reconnect: "重新连接",
    writeLeaseAvailable: "写权限可取得",
    writeLeaseOwned: "本编辑器持有写权限",
    writeLeaseOther: "其他编辑器持有写权限",
    awaitingWriteLease: "等待写入权限",
    awaitingWriteLeaseHint: "Agent 将在当前会话获得写入权限后自动继续。",
    acquireWriteLease: "取得写权限",
    takeoverWriteLease: "接管写权限",
    releaseWriteLease: "释放写权限",
    transportFailureAction: "连接异常时请重新连接；恢复会从最后确认的事件游标继续。",
    modelFailureAction: "有限自动重试已停止，可重新发送意图。",
    protocolFailureAction: "请检查客户端与服务端的协议兼容性后再继续。",
    toolFailureAction: "请根据错误详情调整意图后重新发送。",
    failureAction: "请根据错误详情决定是否调整意图后重新发送。",
    continueTurn: "继续原回合",
    inputPlaceholder: "描述希望 Agent 完成的画布工作",
    send: "发送",
    stop: "停止当前回合",
    idle: "待连接",
    connecting: "连接中",
    ready: "已连接",
    error: "连接失败",
    disposed: "已关闭",
    pending: "待处理",
    in_progress: "进行中",
    completed: "已完成",
    skipped: "已跳过",
    running: "执行中",
    awaiting_approval: "等待确认",
    awaiting_clarification: "等待澄清",
    rejected: "已拒绝",
    expired: "已失效",
    reconciliation_required: "需要核对",
    failed: "失败",
    partially_completed: "部分完成",
    kept: "已保留",
    undone: "已撤销",
  },
  motionManagerWorkbench: {
    subtitle: "集中管理画布动效规则、模板预设、编排与交付检查",
    tabRules: "规则总览",
    tabLibrary: "模板与预设库",
    tabOrchestration: "场景与编排",
    tabAudit: "交付检查",
    readonlyNotice: "当前为只读或预览模式，仅可查看与诊断，写操作已禁用。",
    toolbarTooltipDefault: "打开全局动效管理台",
    toolbarIssueTooltip: "{count} 项动效待配置或异常",
    allTypes: "全部类型",
    allStatuses: "全部状态",
    allFields: "全部字段",
    noGroup: "不分组",
    colObject: "对象与图层",
    colRule: "动效类型与详情",
    colSource: "数据源 / 设备路径",
    colStatus: "状态",
    colActions: "操作",
    selectAllRows: "全选当前筛选规则",
    selectRow: "勾选规则",
    selectedCount: "已选 {count} 项",
    clearSelection: "取消选择",
    batchConfirmTitle: "确认批量{action}（{count} 项）",
    rebindAction: "批量换绑选中对象",
    rebindSelectConnection: "目标连接",
    rebindSelectDevice: "目标设备",
    rebindLoadingDevices: "正在加载设备列表…",
    rebindNoDevices: "未获取到可用设备，请检查数据源连接",
    rebindAffectedNodes: "受影响对象（{count}）",
    moreActions: "更多操作",
    repairTravel: "修复路径",
    repairSequence: "修复编排",
    emptyRulesTitle: "当前画布暂无动效规则",
    emptyRulesDesc: "选中画布对象并在右侧「动效」面板添加动效，或从模板库套用。",
    emptyFilteredTitle: "没有符合筛选条件的规则",
    clearFilters: "重置筛选",
    sequenceRowsHeading: "匹配的演示编排步骤",
    copyWizardTitle: "复制动效预检向导",
    applyWizardTitle: "套用模板 / 预设预检",
    publishWizardTitle: "发布共享模板更新预检",
    copyEmptyTargets: "画布中没有其他可套用的目标对象。",
    fieldRemapTitle: "字段映射",
    redirectSourceTitle: "更改事件触发来源",
    redirectSourcePlaceholder: "选择新的来源对象或事件",
    sharedTemplatesTitle: "共享模板",
    sharedTemplatesDesc: "编辑任一关联节点后，可预览并将更新发布到全部引用节点。",
    presetsTitle: "独立预设",
    presetsDesc: "一次性套用并覆盖目标对象的全部动效，套用后与预设保持独立。",
    referencesTitle: "画布模板引用状态",
    referencesDesc: "查看每个已绑定共享模板的对象，支持发布更新或转为独立配置。",
    entryTypeLabel: "适用图元",
    entryVersionLabel: "版本",
    entryRefsCount: "{count} 处引用",
    entryConflictCount: "{count} 处冲突",
    publishFromNode: "预览更新全部引用",
    deleteEntry: "删除",
    deleteEntryConfirm:
      "确认删除「{name}」？已关联节点的现有动效会保留并标记为模板缺失（支持撤销）。",
    emptyTemplates: "暂无共享模板，可在「规则总览」中将对象动效保存为共享模板。",
    emptyPresets: "暂无独立预设，可在「规则总览」中将对象动效另存为预设。",
    emptyReferences: "当前画布没有引用共享模板的对象。",
    sceneTitle: "1. 场景进退场与扫光",
    sceneDesc: "仅在工艺展示或混合画布播放。为不同对象设置不同延迟可错峰进场。",
    sceneNode: "对象",
    sceneEvent: "时机",
    sceneEnter: "进场",
    sceneExit: "退场",
    sceneEffect: "效果",
    sceneTransition: "淡入淡出、滑动、缩放",
    sceneSweep: "扫光",
    sceneDelay: "延迟 (ms)",
    sceneDuration: "时长 (ms)",
    sceneTarget: "作用范围",
    sceneTargetBody: "主体",
    sceneTargetWhole: "含测点",
    sceneTargetText: "文本",
    sceneTargetIcon: "图标",
    sceneFade: "淡入淡出",
    sceneSlideX: "水平位移 X (px)",
    sceneSlideY: "垂直位移 Y (px)",
    sceneScale: "缩放倍数",
    sceneAngle: "角度 (°)",
    sceneWidth: "光带宽度 (px)",
    sceneIntensity: "强度 (0–1)",
    sceneInterval: "间隔 (ms)",
    scenePasses: "次数",
    sceneColor: "颜色",
    sceneMaskLeft: "左遮罩 (%)",
    sceneMaskRight: "右遮罩 (%)",
    sceneMaskTop: "上遮罩 (%)",
    sceneMaskBottom: "下遮罩 (%)",
    sceneSave: "保存场景效果",
    sceneRemove: "移除规则",
    sceneNoNodes: "当前画布没有支持场景进退场的对象。",
    sceneValidationError: "请检查输入范围（时长 100–60000 ms，对边遮罩之和须小于 100%）。",
    travelTitle: "2. 路径运动（Path Travel）",
    travelDesc:
      "实测模式仅跟随里程；示意模式仅在工艺展示或混合画布播放。缺少路径时请重新选择管道或连接路径。",
    travelNode: "目标对象",
    travelPath: "参照路径",
    travelMissingPath: "缺少路径 · {id}",
    travelMissingPathHint: "原参照路径「{id}」已缺失，请重新选择有效管道或连接路径后保存。",
    travelMode: "驱动来源",
    travelMeasured: "实测里程",
    travelDemo: "示意行程",
    travelOffset: "法向偏移 (px)",
    travelEnd: "终点 (%)",
    travelFollow: "跟随朝向",
    travelConnection: "数据源连接",
    travelDevice: "设备 ID",
    travelProperty: "里程字段",
    travelMax: "终点里程",
    travelDuration: "时长 (ms)",
    travelLoop: "循环播放",
    travelSave: "保存路径运动",
    travelRemove: "移除路径运动",
    travelNoPaths: "画布中暂无管道或连接路径可供选择。",
    travelValidationError: "请补全必填路径、设备与里程字段，并确认数值合法。",
    sequenceTitle: "3. 跨对象演示编排（Sequence）",
    sequenceDesc: "管理多对象编排依赖链、触发条件/事件与超时策略，高亮错误依赖或环路并一键修复。",
    sequenceEmpty: "当前画布暂无演示编排步骤。",
    sequenceHealthy: "依赖有效",
    sequenceQuickClearAfter: "解除断链前置",
    sequenceEditStep: "编辑",
    sequenceExistingInputs: "已录制输入",
    sequenceNoInputs: "该对象尚无已录制输入，请先通过模拟面板保存初始步骤。",
    processTraceTitle: "工艺追踪",
    processTraceTrigger: "工艺追踪",
    processTraceLaunch: "启动画布工艺追踪",
    processTracePlaying: "追踪中 · 按 Esc 停止",
    processTraceDesc: "按拓扑连接顺序高亮画布路径，不修改文档与撤销历史。",
    processTraceChoose: "选择下一条连接",
    processTraceAdd: "添加",
    processTraceUndo: "移除末步",
    processTraceClear: "清空",
    processTraceDwell: "每步停留 (ms)",
    processTraceDwellLabel: "每步停留",
    processTraceDwellRangeError: "停留时长需为 {min}–{max} ms 的整数",
    processTraceStartFailed: "断路或路径不可用，请重新选择",
    processTracePlay: "播放追踪",
    processTraceStop: "停止追踪",
    processTraceClose: "关闭工艺追踪",
    processTraceBroken: "断路，检查第 {step} 步",
    processTraceLimit: "已达到追踪上限 {limit} 步",
    auditReadyTitle: "交付检查通过",
    auditReadyDesc: "未发现阻断发布的动效错误。",
    auditBlockedTitle: "发现 {count} 项阻断错误",
    auditBlockedDesc: "请先定位并修复阻断错误后再交付。",
    auditErrorsHeading: "阻断错误（Error）",
    auditWarningsHeading: "建议警告（Warning）",
    auditRefresh: "重新检查",
    auditLocateFix: "定位修复",
    auditRepairSequence: "修复编排",
    auditCanvasScope: "画布全局",
    auditNoErrors: "暂无阻断错误",
    auditNoWarnings: "暂无建议警告",
  },
  motionDebugDock: {
    triggerLabel: "动效调试",
    triggerTooltip: "展开或收起底部动效调试工作区（模拟 / 时间轴 / 诊断）",
    dockAriaLabel: "动效调试工作区",
    tabSimulation: "模拟与场景",
    tabTimeline: "时间轴与关键帧",
    tabDiagnostics: "规则诊断",
    densityCompact: "紧凑高度",
    densityStandard: "标准高度",
    resizeHandleAria: "拖拽调整调试面板高度",
    collapseDock: "收起调试面板",
    capsuleSimActive: "模拟中",
    capsuleSimIdle: "模拟工况",
    capsuleStopSim: "退出模拟",
    capsuleTimeline: "时间轴",
    capsuleDiagIssues: "{count} 条动效异常",
    capsuleDiagOk: "动效诊断",
    simContextBadge: "模拟上下文",
    simContextHint: "与真实设备数据严格隔离，退出或切模式自动清理",
    simIdleHint: "开启模拟工况以覆写临时输入、录制人工场景或编排跨对象步骤。",
    simStartAction: "开启模拟",
    simStopAction: "模拟中 · 退出",
    simInputsTitle: "模拟输入项",
    simScenariosTitle: "场景录制与回放",
    simSequenceTitle: "演示编排（Sequence）",
    simSampleExcludedHint: "取最近样例不会自动保存到场景",
    tlEmptyHint: "请先配置可确定起止时间的有限步骤",
    tlOpenSimHint: "前往模拟与场景记录步骤",
    tlTracksHeader: "轨道与依赖",
    tlGroupTracks: "编组",
    tlUngroup: "解组",
    tlReuseWithObjects: "复用（含对象）",
    tlSolo: "独播",
    tlMute: "静音",
    tlKeyframes: "关键帧",
    tlEditStep: "编辑步骤",
    tlJumpToEnd: "跳至终态",
    tlZoomIn: "放大时间轴",
    tlZoomOut: "缩小时间轴",
    tlSnap: "吸附",
    tlLoop: "循环",
    tlLoopIn: "起点",
    tlLoopOut: "终点",
    tlAddMarker: "+ 标记",
    tlPlayheadAria: "播放头（毫秒）",
    tlTrimStart: "裁剪起点",
    tlMove: "移动",
    tlTrimEnd: "裁剪终点",
    tlKeyChannelLabel: "模拟输入（不改变输入映射）",
    tlKeyTimeLabel: "轮内毫秒",
    tlKeyValueLabel: "模拟值",
    tlKeyCurveLabel: "时间缓动（到此帧）",
    tlKeyResetLinear: "重置线性",
    tlKeySave: "新增或更新关键帧",
    tlKeyDelete: "删除",
    diagSelectObject: "诊断对象",
    diagEmpty: "当前画布暂无可诊断的旋转或状态样式动效对象。",
    diagRotationTitle: "旋转动效",
    diagElapsedLabel: "已运行",
    diagAngleLabel: "当前角度",
    diagLocateRule: "定位到规则设置",
    diagLocateBinding: "定位到字段绑定",
    diagSimulateInputs: "模拟输入",
    diagSourceLabel: "输入来源",
    diagModeLabel: "播放模式",
    diagPausedBadge: "已暂停",
    diagInputsHeading: "输入与数据质量",
    diagConditionsHeading: "条件命中链路",
    diagDecisionsHeading: "合成胜出与覆盖原因",
    diagFieldHeading: "绑定字段",
    diagRawValue: "原始值",
    diagOrigin: "来源",
    diagFeedbackLabel: "运行反馈",
    diagParameterLabel: "参数映射",
    diagDirectionLabel: "方向映射",
    diagClamped: "已限幅",
    diagPriorityPrefix: "优先级",
    diagWinnerPrefix: "胜出规则",
    diagRecentChanges: "近期状态变化",
    diagNoRecentChanges: "暂无状态变化记录",
  },
  motionViewer: {
    labels: VIEWER_LABELS["zh-CN"],
    capsuleAria: "播放与观看控制",
    liveShort: "实时",
    motionOnlyShort: "仅动效",
    reducedShort: "已减弱",
    staticShort: "静态",
    skipEntrance: "跳过进场",
    settingsAria: "展开观看设置",
    sourceLabel: "数据来源",
    sourceNone: "无实时数据",
    sourceLive: "只读实时数据",
    sourceDisplayLocked: "展示模式锁定实时数据",
    targetLabel: "作用范围",
    targetAll: "全部对象",
    modeLabel: "动效偏好",
    modeFull: "完整",
    modeReduced: "减少动效",
    modeStatic: "静态",
    systemReducedHint: "系统已开启「减少动效」，非必要动画已自动减弱。",
    rateLabel: "播放倍速",
    qualityLabel: "渲染画质",
    metricsFps: "帧率",
    metricsActive: "活跃规则",
    metricsLatency: "延迟",
    metricsWaiting: "等待实时帧指标…",
    localPreferenceHint: "仅影响本地观看，不修改文档或阻断实时数据",
  },
  motionAssets: {
    importSvgTrigger: "导入 SVG",
    importSvgTitle: "导入自定义 SVG 物料",
    importSvgDescription: "安全清洗 SVG 矢量并可选识别活动部件，确认后加入当前物料库。",
    importChooseFile: "选择 SVG 文件",
    importFileHint: "支持最大 1 MB 的安全 SVG 文件，脚本与外链资源将被拦截。",
    importFailedPrefix: "无法导入 · ",
    importStaticPreview: "静态预览",
    importPartPreview: "所选部件预览",
    importMaterialName: "物料名称",
    importCandidatePart: "候选部件",
    importStaticOnly: "仅静态图",
    importPartName: "部件名称",
    importUnsupportedFallback: "仅保留安全静态图，已略过 {detail}",
    importGroupOnCanvas: "添加到画布后，选中实例并打开「编辑 SVG 部件」组合路径。",
    importNoPaths: "无可选活动路径，将以静态图导入。",
    importConfirm: "确认导入",
    importCancel: "取消",
    importDone: "完成",
    importAnother: "继续导入其他 SVG",
    importAddToCanvas: "添加到画布 · {name}",
    importSuccessSummary: "已导入物料「{name}」",
    editSvgPartTrigger: "编辑 SVG 部件",
    repairSvgPartTrigger: "修复 SVG 部件",
    openAssetsTrigger: "部件与物料资源",
    dialogTitle: "部件与物料资源",
    dialogDescription: "管理当前图元的 SVG 动效部件、位图分层、帧动画资源与物料版本。",
    tabSvgPart: "SVG 动效部件",
    tabBitmapFrame: "位图分层与帧资源",
    tabVersion: "物料版本与升级",
    expiredNotice: "编辑目标或模式已更改，部件草稿已失效。",
    svgPartCanvasHint: "点选图形或勾选图层组合，拖动十字校准轴心。",
    svgPartStacksHeading: "遮挡层级预览",
    svgPartStackBefore: "后景静态层",
    svgPartStackRotor: "旋转层",
    svgPartStackBetween: "夹层静态",
    svgPartStackAfter: "前景遮挡层",
    svgPartLayersHeading: "图层结构",
    svgPartSelectedCount: "已选图层 · {count}",
    svgPartNameLabel: "部件名称",
    svgPartDefaultName: "叶轮",
    svgPartPivotX: "轴心 X %",
    svgPartPivotY: "轴心 Y %",
    svgPartCenterPivot: "恢复中心",
    svgPartEffectLabel: "可用效果",
    svgPartEffectRotation: "旋转",
    svgPartEffectStatic: "仅静态",
    svgPartDefaultRpm: "默认转速 (rpm)",
    svgPartDirectionLabel: "方向",
    svgPartClockwise: "顺时针",
    svgPartCounterclockwise: "逆时针",
    svgPartInitialLabel: "初始状态",
    svgPartInitialStopped: "静止",
    svgPartInitialPending: "生成待绑定规则",
    svgPartRunFieldLabel: "待绑运行字段",
    svgPartPreserveRuleHint: "保留已有旋转规则及其参数。",
    svgPartRepairBanner: "修复时沿用原部件 ID 和版本 · {partId}",
    svgPartErrorMaxStacks: "最多 8 段分离的旋转图层",
    svgPartErrorInvalid: "请选择图层，并检查名称及参数。",
    svgPartJsonTitle: "部件定义 JSON",
    svgPartJsonLoad: "载入定义",
    svgPartJsonGenerate: "生成定义",
    svgPartJsonInvalid: "定义无效或图稿不匹配",
    svgPartTestSpin: "试转",
    svgPartStopSpin: "停止",
    svgPartRestoreCatalog: "恢复目录定义",
    svgPartDelete: "删除部件",
    svgPartApply: "应用部件定义",
    svgPartUnsavedWarning: "修改尚未应用。",
    svgPartKeepEditing: "继续编辑",
    svgPartDiscardChanges: "放弃修改",
    bitmapCompatibilityHint: BITMAP_COMPATIBILITY_HINT["zh-CN"],
    bitmapSectionTitle: "位图分层（底图 / 叶片 / 前盖）",
    bitmapRoleBase: "底图",
    bitmapRoleBlade: "叶片",
    bitmapRoleCover: "前盖",
    bitmapChooseImage: "选择不同的图片",
    bitmapMissing: "缺失 · {type}",
    bitmapOpacity: "不透明度",
    bitmapVisible: "显示",
    bitmapHidden: "隐藏",
    bitmapMoveBack: "后移",
    bitmapMoveForward: "前移",
    bitmapApply: "应用分层",
    bitmapRestoreSingle: "恢复单图并保留动效配置",
    bitmapInvalidHint: "请选择三张互不相同的图片（叶片不可与原图相同）。",
    bitmapSavedNotice: "分层已保存，可在动效列表中配置位图旋转。",
    frameSectionTitle: "帧动画资源（帧序列 / 雪碧图）",
    frameHint:
      "按顺序添加 PNG/WebP。精灵图只添加一张，按行读取。帧号从 1 开始，工艺或混合画布预览时播放。",
    frameImageLabel: "图片",
    frameAdd: "添加帧",
    frameRemoveLast: "移除末帧",
    frameClear: "清空",
    frameListEmpty: "尚未添加帧图片",
    frameColumns: "列",
    frameRows: "行",
    frameFps: "帧率 (FPS)",
    frameStart: "起始帧",
    frameEnd: "结束帧",
    frameCycles: "次数（0 无限）",
    frameStop: "停止帧（0 保持）",
    frameDirection: "方向",
    frameDirForward: "正向",
    frameDirReverse: "反向",
    frameDirAlternate: "交替",
    frameApply: "应用帧动画",
    frameRemove: "删除帧动画",
    frameInvalidHint: "检查图片、帧区间、帧率 ({min}–{max}) 和网格，最多 {maxFrames} 帧。",
    frameSavedNotice: "帧动画资源已保存。",
    versionFamilyLabel: "物料家族",
    versionCurrentLabel: "当前实例版本",
    versionLatestLabel: "库最新版本",
    versionOriginal: "原版",
    versionUpToDate: "已是最新",
    versionUpdateAvailable: "可升级",
    versionCurrentMissing: "当前版本缺失",
    versionAdrHint:
      "共享模板更新同步到引用者。发布物料不会自动升级已有实例，升级或恢复需显式确认且支持撤销。",
    versionUpgradeTitle: "版本差异对比与实例升级 / 恢复",
    versionTargetLabel: "目标版本",
    versionLatestTag: "最新",
    versionNoOtherVersions: "物料库中暂无该家族的其他版本。",
    versionScopeLabel: "升级范围",
    versionScopeSingle: "仅当前实例",
    versionScopeBatch: "批量选择同家族实例 ({count})",
    versionSelectAll: "全选可切换实例",
    versionCurrentTag: "当前",
    versionAlreadyTarget: "已是目标版本",
    versionResetOverrides: "改用目标版本的图层、帧和轴心",
    versionDiffAdded: "新增",
    versionDiffRemoved: "删除",
    versionDiffRenamed: "改名",
    versionDiffOverrides: "实例覆盖",
    versionOverridePivot: "轴心",
    versionOverrideBitmap: "分层",
    versionOverrideSvgPart: "SVG 部件",
    versionOverrideFrame: "帧",
    versionBlocked: "部件不可用，请重置覆盖或选择兼容版本。",
    versionConfirmRelink: "确认将「{node}」重新关联到 {partId}",
    versionApplySwitch: "切换到所选版本",
    versionApplyBatch: "批量切换 {count} 个实例",
    versionReleaseTitle: "发布新版本 / 另存为新物料",
    versionMaterialId: "物料 ID",
    versionReleaseTag: "版本",
    versionReleaseName: "名称",
    versionPreviewPublish: "预览发布范围",
    versionSaveAsNew: "另存为新物料",
    versionConfirmPublish: "确认发布",
    versionConfirmSave: "确认另存",
    versionAffectedSummary: "{type} · 本图实例 {count}",
    versionReleaseError: "请检查物料 ID、版本、部件和发布权限。新物料需使用未占用的 ID。",
    versionReleaseSuccess: "已发布物料 {type}，画布已有实例未改动。",
  },
  defaults: {
    newBindingName: "新测点",
  },
} satisfies ReactEditorMessages;

export const ZH_CN_REACT_EDITOR_MESSAGES: ReactEditorMessages = DEFAULT_REACT_EDITOR_MESSAGES;

export const EN_US_REACT_EDITOR_MESSAGES: ReactEditorMessages = {
  ...DEFAULT_REACT_EDITOR_MESSAGES,
  canvasSettings: {
    ...DEFAULT_REACT_EDITOR_MESSAGES.canvasSettings,
    title: "Canvas settings",
    motionPolicyTitle: "Canvas Purpose / Motion Policy",
    canvasPurposeLabel: "Canvas purpose",
    purposeMonitoring: "Production monitoring",
    purposeProcess: "Process presentation",
    purposeTraining: "Training",
    purposeMixed: "Mixed",
    purposeMonitoringDesc:
      "Plays from live device telemetry only; autonomous illustrative motion is disabled.",
    purposeProcessDesc: "Allows labeled illustrative and autonomous playback for process displays.",
    purposeTrainingDesc:
      "Supports simulation scenarios for training; ungrounded illustrative autoplay is disabled.",
    purposeMixedDesc: "Distinguishes live feedback and illustrative motion per object.",
    purposeMonitoringTag: "Live only",
    purposeProcessTag: "Illustrative",
    purposeTrainingTag: "Simulation",
    purposeMixedTag: "Per-object",
    purposeOpenInSettings: "Open in Canvas Settings…",
    purposeToolbarAria: "Canvas purpose",
  },
  feedback: {
    ...DEFAULT_REACT_EDITOR_MESSAGES.feedback,
    exportPngSuccess: "PNG exported. The current frame may contain live readings.",
  },
  shell: {
    brand: "2D Editor",
    nodesCount: "Nodes",
    resources: "Resources panel",
    properties: "Properties panel",
    collapse: "Collapse panel",
    theme: "Theme",
    light: "Light",
    dark: "Dark",
    system: "System",
  },
  toolbar: {
    ...DEFAULT_REACT_EDITOR_MESSAGES.toolbar,
    document: "Document",
    noSelection: "Select an object first",
    emptyClipboard: "Copy an object first",
    noUndo: "Nothing to undo",
    noRedo: "Nothing to redo",
    select: "Select",
    pipeDraw: "Pipe",
    pipeEdit: "Edit",
    topologyConnect: "Topology",
    dataSources: "Data sources",
    undo: "Undo",
    redo: "Redo",
    copy: "Copy",
    paste: "Paste",
    delete: "Delete",
    zoomIn: "Zoom In",
    zoomOut: "Zoom Out",
    resetView: "Reset View",
    fitToWorld: "Fit to World",
    importJson: "Import JSON",
    exportProject: "Export project",
    importProject: "Import project",
    missingProject: "Missing materials, parts or templates",
    exportJson: "Export JSON",
    exportPng: "Export PNG",
    motionManager: MOTION_MANAGER_LABELS.en,
    pngFrameHint: "The current frame may contain live readings. Check the image before sharing.",
    pngSource: "PNG source",
    pngCurrent: "Current frame (may include live readings)",
    pngDesign: "Design",
    pngSimulation: "Simulation",
    pngTime: "Simulation time (ms)",
    pngTransparent: "Transparent background",
    pngCancel: "Cancel export",
    pngSaved: "PNG exported",
    frameFormat: "Export format",
    frameEnd: "End time (ms)",
    frameLoops: "Plays",
    frameHint:
      "Simulation only. Check for sensitive readings and images before sharing. Only PNG supports transparency. 600 frames (including video repeats), 8 MP/frame, 128 MiB each for PNG total and encoded output.",
    frameExport: "Export animation",
    frameSaved: "Animation exported",
    frameStart: "Start time (ms)",
    pngRatio: "PNG scale",
  },
  sidebar: {
    ...DEFAULT_REACT_EDITOR_MESSAGES.sidebar,
    title: "Properties",
    nodeName: "Name",
    emptySelection: "Select a node",
    dataTab: "Data",
    styleTab: "Style",
    motionTab: "Motion",
    canvasPurpose: "Canvas purpose",
    training: "Training",
    mixed: "Mixed",
    monitoring: "Production monitoring",
    processDisplay: "Process presentation",
    rotationHint:
      "Monitoring requires device feedback. Autoplay is available in process and mixed scenes. Fixed speed is illustrative.",
    illustrationBlockedNotice:
      "Current canvas purpose ({purpose}) disables illustrative motion playback.",
    goToCanvasSettings: "Canvas settings",
    rotationFeedback: ROTATION_FEEDBACK_LABELS.en,
    rotationDriver: "Driver",
    autonomous: "Autoplay",
    currentDevice: "Current device feedback",
    feedbackField: "Device field",
    runningValue: "Running value",
    offlineValue: "Offline value (optional)",
    pendingFeedback:
      "Pending setup · Bind a device and select a field and running value. Saved disabled.",
    feedbackSample: "Simulated input",
    feedbackMissing: "No enum or boolean fields available. Check the device and connection.",
    rotationIllustration: "Illustrative rotation",
    previewRotation: "Play draft",
    pauseRotation: "Pause",
    resumeRotation: "Resume",
    resetRotation: "Reset",
    exitRotation: "Exit preview",
    previewScope: "Preview scope",
    rule: "Single rule",
    object: "This object",
    canvas: "Entire canvas",
    previewRate: "Playback speed",
    previewSource: "Illustration · No live data",
    leaveRotation: "Save changes to this rotation?",
    saveRotation: "Save",
    discardRotation: "Discard",
    continueRotation: "Keep editing",
    invalidRotation: "The target or rule changed. Preview ended.",
    rotationRange: "Drag to adjust speed",
    addRotation: "Add illustrative rotation",
    rotationEnabled: "Enable rotation",
    rotationDirection: "Direction",
    clockwise: "Clockwise",
    counterclockwise: "Counterclockwise",
    rpm: "Illustrative speed (rpm)",
    pivotX: "Pivot X (%)",
    pivotY: "Pivot Y (%)",
    applyRotation: "Apply",
    cancelRotation: "Cancel",
    deleteRotation: "Delete rotation",
    editRotation: "Edit rotation",
  },
  motionPanel: {
    emptyTitle: "No motion configured",
    emptyDescription: "Add rotation, state styles, level fill, emphasis, or pipe flow on demand.",
    addMotionAction: "Add motion",
    rulesHeading: "Configured motion",
    statusLive: "Live",
    statusSimulated: "Illustrative",
    statusSimulatedContext: "Simulated",
    statusPending: "Pending",
    statusError: "Error",
    statusDisabled: "Disabled",
    configuredBadge: "Configured",
    enableRule: "Enable rule",
    previewRule: "Isolated preview",
    stopPreview: "Stop preview",
    deleteRule: "Delete rule",
    openRuleDetail: "Edit rule details",
    topPriorityHint: "Top wins",
    addStyleRule: "Add state rule",
    dragToReorder: "Drag to reorder priority",
    moveUp: "Move up",
    moveDown: "Move down",
    soloPreview: "Solo preview",
    stopSoloPreview: "Stop solo preview",
    diagnosticsErrorTitle: "{count} motion error(s)",
    diagnosticsPendingTitle: "{count} rule(s) pending setup",
    diagnosticsBlockedTitle: "Illustrative playback blocked by canvas purpose",
    inspectDiagnostics: "Diagnostics",
    openCanvasPurpose: "Canvas purpose",
    searchPlaceholder: "Search motion or presets…",
    noMatchingMotion: "No matching motion",
    backToList: "Back to motion list",
    unboundGuidanceTitle: "No device bound to node",
    unboundGuidanceBody:
      "Data-driven rules need a device binding on this node or an independent source.",
    goBindDevice: "Bind device",
    useIndependentSource: "Use independent source",
    advancedSettings: "Advanced settings",
    independentSourceLabel: "Independent cross-device source",
    independentSourceHint:
      "Select any connection, device, and field to drive this rule without binding the node.",
    previewPlay: "Preview",
    previewStop: "Stop",
    previewActiveNotice: "Isolated preview active · document unchanged",
    previewRateLabel: "Preview speed",
    previewSampleLabel: "Temporary sample",
    previewSamplePlaceholder: "e.g. true / 42",
    previewUnavailable: "Isolated preview is unavailable for this rule",
    previewBlockedByPurpose: "Illustrative preview is blocked by canvas purpose",
    materialAssetsTrigger: "Parts & material resources…",
    materialAssetsTitle: "Parts & material resources",
    materialAssetsDescription:
      "Manage SVG parts, bitmap layers, frame sequences, and material versions for this node.",
    contextMenuLabel: "Object motion menu",
    contextAddMotion: "Add motion…",
    travelModeDemo: "Illustrative trip",
    travelModeMeasured: "Measured mileage",
    travelPathLabel: "Reference path",
    travelFieldLabel: "Mileage field",
    travelDurationLabel: "Duration",
    travelModeLabel: "Drive mode",
    travelOffsetLabel: "Normal offset",
    travelEndLabel: "Endpoint",
    travelFollowLabel: "Follow path direction",
    travelLoopLabel: "Loop playback",
    travelMaxLabel: "Endpoint mileage",
    travelConnectionLabel: "Connection",
    travelDeviceLabel: "Device ID",
    travelMissingPath: "Missing reference path",
    travelNoPathsHint: "No pipe or connection route exists on this canvas yet.",
    travelHint: "Measured travel follows mileage only; demos play on process or mixed canvases.",
    eventTriggerLabel: "Trigger event",
    eventEffectLabel: "Visual effect",
    eventSourceLabel: "Event source",
    eventGroupInteraction: "Interaction",
    eventGroupScene: "Scene transitions",
    eventGroupLifecycle: "Motion lifecycle",
    eventGroupHost: "Host events",
    eventNameLabel: "Host event name",
    eventColorLabel: "Highlight color",
    eventDurationLabel: "Duration",
    eventCountLabel: "Repeat count",
    eventRetriggerLabel: "Retrigger policy",
    eventLimitLabel: "Concurrency limit",
    eventEffectNone: "Highlight feedback",
    eventEffectTransition: "Entrance/exit transition",
    eventEffectSweep: "Light sweep",
    eventDelayLabel: "Start delay",
    eventFadeLabel: "Fade opacity",
    eventSlideXLabel: "Slide X",
    eventSlideYLabel: "Slide Y",
    eventScaleLabel: "Initial scale",
    eventAngleLabel: "Sweep angle",
    eventWidthLabel: "Band width",
    eventIntensityLabel: "Intensity",
    eventIntervalLabel: "Repeat interval",
    eventTargetLabel: "Target",
    eventMaskLabel: "Mask insets (%)",
    eventSourceSelf: "This node (self)",
    eventSourceRuleLabel: "Source rule ID",
    eventSourceMissing: "Referenced source node no longer exists",
    eventRetriggerRestart: "Restart",
    eventRetriggerSmooth: "Smooth",
    eventRetriggerIgnore: "Ignore",
    eventRetriggerMerge: "Merge",
    eventRetriggerQueue: "Queue",
    eventRetriggerParallel: "Parallel",
    eventTargetBody: "Body",
    eventTargetWhole: "Whole node",
    eventTargetText: "Text only",
    eventTargetIcon: "Icon only",
    eventNames: {
      click: "Click",
      dblclick: "Double click",
      enter: "Pointer enter",
      leave: "Pointer leave",
      press: "Press",
      release: "Release",
      longpress: "Long press",
      focus: "Focus",
      blur: "Blur",
      confirm: "Confirm",
      "scene-enter": "Scene entrance",
      "scene-exit": "Scene exit",
      start: "On start",
      cycle: "On cycle",
      complete: "On complete",
      stop: "On stop",
      host: "Host event",
    },
    openMotionManagerHint: "Use Motion Manager in the top toolbar for cross-object choreography.",
    driverSectionLabel: "Driver mode",
    driverFeedback: "Device feedback",
    driverNumeric: "Value follow",
    driverConditions: "Conditions",
    driverAuto: "Illustrative",
    rotationCoreSection: "Speed & direction",
    conditionDialogTitle: "Condition Tree & Expressions",
    conditionDialogDesc:
      "Build nested logic groups, cross-device fields, safe expressions, and temporal triggers.",
    editConditionsAction: "Edit conditions & trigger…",
    mappingDialogTitle: "Mapping Table & Curve Editor",
    mappingDialogDesc:
      "Edit input-to-speed/angle mappings with structured rows and a live curve preview.",
    editMappingAction: "Edit mapping / curve…",
    mappingAddRow: "Add row",
    mappingRemoveRow: "Remove row",
    mappingInputCol: "Input",
    mappingStartCol: "From",
    mappingEndCol: "To",
    mappingOutputCol: "Output",
    mappingRawTableLabel: "Raw mapping expression",
    mappingPreviewTitle: "Transfer curve preview",
    syncActiveNotice: "Changes auto-commit immediately (undoable with Ctrl+Z)",
    syncPendingNotice: "Incomplete or invalid fields — will sync once fixed",
    closeDialog: "Done",
    pivotSectionTitle: "Pivot & target part",
    timingSectionTitle: "Timing, easing & stop mode",
    directionSectionTitle: "Dynamic direction input",
    customNoneOption: "None",
    customBindField: "Bind field",
    customStaticValue: "Static value",
    customNoExtensionsHint: "No custom motion extensions are registered for this node type.",
    styleVisualSection: "Visual changes",
    styleFillLabel: "Fill color",
    styleStrokeLabel: "Stroke color",
    styleLampLabel: "Indicator lamp",
    styleRestorePreset: "Restore preset states",
    fillLiquidMasks: "Liquid masks & parts",
    fillMeterTextSection: "Measurement point roll style",
    mechanicalMotionSection: "Motion parameters",
    transformCoreSection: "Effect parameters",
    transformAdvancedSection: "Composition & target",
    previewPause: "Pause",
    previewResume: "Resume",
    previewReset: "Reset",
    previewScopeLabel: "Scope",
    previewTrigger: "Trigger",
    previewStopAction: "Test stop",
    previewFeedbackSample: "Feedback sample",
    previewLimitSample: "Limit sample",
    previewNumericSample: "Numeric sample",
    previewDirectionSample: "Direction sample",
    selectPlaceholder: "Select…",
  },
  materials: {
    ...DEFAULT_REACT_EDITOR_MESSAGES.materials,
    title: "Materials",
    layersTitle: "Layers",
    layerSearchPlaceholder: "Search layers",
  },
  nodeAppearance: {
    title: "Appearance",
    fill: "Fill",
    border: "Border",
    borderColor: "Border Color",
    visible: "Visible",
    opacity: "Opacity",
  },
  nodeGeometry: {
    title: "Geometry",
    keepRatioLocked: "Aspect Ratio: Locked",
    angle: "Angle",
    layer: "Layer",
    sendToBack: "Send to Back",
    sendBackward: "Send Backward",
    bringForward: "Bring Forward",
    bringToFront: "Bring to Front",
    helperLayerOrder: "Bring to front/send to back follows current render order",
    helperLayerStep: "Bring forward/send backward swaps with adjacent render order",
  },
  nodeBusiness: {
    title: "Business",
    connectionPorts: "Connection Ports",
    portCount: "{count} total",
    editPorts: "Edit Ports",
    addPort: "Add Port",
    cancel: "Cancel",
    confirm: "Confirm",
    placePortHint: "Click within the object to place a port",
    defaultPortName: "Port {index}",
    done: "Done",
    portName: "Name",
    portDescription: "Description",
    portId: "Port ID",
    nameConflict: "Name conflict",
    portRole: "Role",
    selectRole: "Select a role",
    roleInlet: "Inlet",
    roleOutlet: "Outlet",
    roleBidirectional: "Bidirectional",
    portCategory: "Connection Category",
    categoryProcessPiping: "Process piping",
    portMedium: "Medium",
    mediumUnspecified: "Unspecified",
    mediumWater: "Water",
    unavailableHistoricalValue: "{value} (unavailable historical value)",
    occupiedPortStatus: "Occupied",
    deletePort: "Delete port",
    occupiedPortSemanticsLocked:
      "Disconnect this port before changing its role, category, medium, or deleting it",
    positionX: "X (%)",
    positionY: "Y (%)",
    directionAngle: "Direction (°)",
  },
  dataBindingCard: {
    settings: "Settings",
    back: "← Back to component",
    more: "More formatting and position",
    showLabel: "Show name",
    attached: "Already added",
    deletePoint: "Delete measurement point",
    fallbackTitle: "Measurement",
    remove: "Remove",
    propertyName: "Display name",
    fontSize: "Font size",
    align: "Align",
    alignLeft: "Left",
    alignCenter: "Center",
    alignRight: "Right",
    color: "Color",
    visible: "Show on canvas",
    fontFamily: "Font",
    unit: "Unit",
    precision: "Decimal places",
    prefix: "Prefix",
    suffix: "Suffix",
  },
  pipeStyle: {
    title: "Pipe Style",
    color: "Color",
    strokeWidth: "Stroke Width",
    dashed: "Dashed",
    rounded: "Rounded",
    arrowStart: "Start Arrow",
    arrowEnd: "End Arrow",
    flowEnabled: "Flow Animation",
    directionHint: "Without a direction field, forward flow is illustrative.",
    field: "Data item",
    selectField: "Select a data item",
    changeField: "Change",
    clearField: "Clear",
    missingSource: "Source unavailable or incomplete. The binding is preserved.",
    missingField: "Field missing from live data. The binding is preserved.",
    loading: "Loading data items…",
    speedModeFixed: "Fixed speed",
    speedModeValue: "Follow data item",
    signedFlow: {
      mode: "Signed flow / power",
      fullScale: "Full scale",
      start: "Start threshold",
      stop: "Stop threshold",
      segments: "Speed knots (absolute flow=px/s)",
      hint: "The sign sets direction. Stop ≤ start ≤ full scale. Enter knots in ascending order, e.g. 25=40, 50=70. Leave blank for linear scaling.",
      invalid: "Check thresholds and speed knots.",
    },
    speedHint: "Only numeric fields can drive speed.",
    speedValueHint: "Leave blank for 120 px/s. Set to 0 to stop.",
    directionControl: "Direction Control",
    speedMapping: "Speed Mapping",
    enableFlowHint: "Enable flow animation first",
    forwardValues: "Forward Values",
    yes: "Yes (true)",
    no: "No (false)",
    addValue: "Add a value with comma or Enter",
    priority: "No match stops the flow. Reverse takes priority.",
    reverseValues: "Reverse Values",
    speedMode: "Speed Mode",
    speedLabel: "Speed (px/s)",
    maxSpeedLabel: "Max Speed (px/s)",
    summaryTitle: "Pipe Data Bindings",
    summaryDirection: "Direction binding",
    summarySpeed: "Speed binding",
    summaryStatusFlowOff: "Flow off",
    summaryStatusLive: "Live driven",
    summaryStatusIllustrative: "Illustrative",
    summaryStatusIssue: "Source issue",
    summaryStatusPending: "Pending",
    summaryBound: "Bound",
    summaryUnbound: "Unbound",
    summarySignedDirection: "Driven by signed flow",
    summaryFixedSpeed: "Fixed speed · {speed} px/s",
    summaryPreservedInFixed: "(preserved in fixed mode)",
    summarySourceMissing: "Source unavailable",
    summaryFieldMissing: "Field missing",
    summarySpeedNonNumeric: "Non-numeric field",
    summaryEmptyHint:
      "Configure pipe flow direction, speed bindings, and flow styles in the Motion tab.",
    goToMotionFlow: "Configure flow in Motion →",
  },
  connectionRoute: {
    title: "Connection Route",
    mode: "Route Mode",
    orthogonal: "Orthogonal",
    free: "Free",
    waypoints: "Waypoints",
    reroute: "Reroute",
  },
  visualConnectionPromotion: {
    title: "Promote Connection",
    sourceNode: "Source node",
    sourcePort: "Source port",
    targetNode: "Target node",
    targetPort: "Target port",
    selectNode: "Select a node",
    selectPort: "Select a port",
    mode: "Route mode",
    orthogonal: "Orthogonal",
    free: "Free",
    promote: "Promote connection",
  },
  dataSources: EN_US_DATA_SOURCES_MESSAGES,
  dataBinding: EN_US_DATA_BINDING_MESSAGES,
  deviceBinding: {
    ...DEFAULT_REACT_EDITOR_MESSAGES.deviceBinding,
    changeDevice: "Change device",
    cancelChange: "Cancel change",
    confirmUnbind: "Confirm unbind",
    cancelUnbind: "Cancel",
    unbindWarning: "Unbinding will remove all measurement points ({count}). Undo restores them.",
    motionChange:
      "Motion fields {fields}. Only compatible rules stay active. Check disabled rules in Motion.",
    motionUnbind: "Unbinding disables motion using {fields}. Undo restores it.",
    motionDisabled: "Disabled motion fields {fields}. Review in Motion before enabling.",
    title: "① Bind device",
    bound: "Bound",
    unbound: "Unbound",
  },
  dataBindings: {
    ...DEFAULT_REACT_EDITOR_MESSAGES.dataBindings,
    selectProperty: "Select measurement",
    searchProperties: "Search measurements",
    loadingProperties: "Loading measurements…",
    noMatches: "No matching measurements",
    missing: "Measurements missing from the new device",
    replace: "Replace field",
    refresh: "Refresh",
    retry: "Retry",
    loadFailed: "Could not load measurements.",
    title: "② Select measurement points",
    bindDeviceFirst: "Select a device above to choose which measurements to show.",
    readonly: "Read-only mode; data bindings cannot be edited",
    empty: "No fields available for this device.",
  },
  motionManagerWorkbench: {
    subtitle: "Manage canvas motion rules, templates, orchestration, and publish checks",
    tabRules: "Rules",
    tabLibrary: "Templates & Presets",
    tabOrchestration: "Orchestration",
    tabAudit: "Publish Audit",
    readonlyNotice:
      "Read-only / preview mode. Inspection is available; write actions are disabled.",
    toolbarTooltipDefault: "Open global motion manager",
    toolbarIssueTooltip: "{count} motion rule(s) pending or failing",
    allTypes: "All types",
    allStatuses: "All statuses",
    allFields: "All fields",
    noGroup: "No grouping",
    colObject: "Object & layer",
    colRule: "Motion & detail",
    colSource: "Data source / path",
    colStatus: "Status",
    colActions: "Actions",
    selectAllRows: "Select all visible rules",
    selectRow: "Select rule",
    selectedCount: "{count} selected",
    clearSelection: "Clear",
    batchConfirmTitle: "Confirm batch {action} ({count})",
    rebindAction: "Rebind selection",
    rebindSelectConnection: "Target connection",
    rebindSelectDevice: "Target device",
    rebindLoadingDevices: "Loading devices…",
    rebindNoDevices: "No devices available; verify connection",
    rebindAffectedNodes: "Affected objects ({count})",
    moreActions: "More actions",
    repairTravel: "Repair path",
    repairSequence: "Repair sequence",
    emptyRulesTitle: "No motion rules on this canvas",
    emptyRulesDesc:
      "Select an object to add motion in the Motion panel, or apply from the library.",
    emptyFilteredTitle: "No rules match the current filters",
    clearFilters: "Reset filters",
    sequenceRowsHeading: "Matching sequence steps",
    copyWizardTitle: "Copy motion preflight wizard",
    applyWizardTitle: "Apply library entry preflight",
    publishWizardTitle: "Publish shared template update preflight",
    copyEmptyTargets: "No other target objects available on this canvas.",
    fieldRemapTitle: "Field remapping",
    redirectSourceTitle: "Change event trigger source",
    redirectSourcePlaceholder: "Choose a new source object or event",
    sharedTemplatesTitle: "Shared Templates",
    sharedTemplatesDesc:
      "Edit any linked node, then preview and publish updates to all referencing nodes.",
    presetsTitle: "Independent Presets",
    presetsDesc: "Apply and overwrite target motion once; targets remain independent afterward.",
    referencesTitle: "Canvas Template References",
    referencesDesc: "Inspect every node linked to a shared template, publish updates, or detach.",
    entryTypeLabel: "Target type",
    entryVersionLabel: "Version",
    entryRefsCount: "{count} ref(s)",
    entryConflictCount: "{count} conflict(s)",
    publishFromNode: "Preview update to all references",
    deleteEntry: "Delete",
    deleteEntryConfirm:
      'Delete "{name}"? Linked nodes keep their current motion and are flagged as missing template (undoable).',
    emptyTemplates:
      "No shared templates yet. Save an object's motion as a shared template from Rules.",
    emptyPresets: "No presets yet. Save an object's motion as a preset from Rules.",
    emptyReferences: "No canvas objects currently reference a shared template.",
    sceneTitle: "1. Scene Transitions & Sweep",
    sceneDesc: "Plays on process and mixed canvases. Set different delays to stagger objects.",
    sceneNode: "Object",
    sceneEvent: "Event",
    sceneEnter: "Entrance",
    sceneExit: "Exit",
    sceneEffect: "Effect",
    sceneTransition: "Fade, slide, scale",
    sceneSweep: "Sweep",
    sceneDelay: "Delay (ms)",
    sceneDuration: "Duration (ms)",
    sceneTarget: "Target",
    sceneTargetBody: "Body",
    sceneTargetWhole: "Include readings",
    sceneTargetText: "Text",
    sceneTargetIcon: "Icon",
    sceneFade: "Fade",
    sceneSlideX: "Slide X (px)",
    sceneSlideY: "Slide Y (px)",
    sceneScale: "Scale",
    sceneAngle: "Angle (°)",
    sceneWidth: "Band width (px)",
    sceneIntensity: "Intensity (0–1)",
    sceneInterval: "Interval (ms)",
    scenePasses: "Passes",
    sceneColor: "Color",
    sceneMaskLeft: "Left inset (%)",
    sceneMaskRight: "Right inset (%)",
    sceneMaskTop: "Top inset (%)",
    sceneMaskBottom: "Bottom inset (%)",
    sceneSave: "Save scene effect",
    sceneRemove: "Remove rule",
    sceneNoNodes: "No movable objects on this canvas support scene transitions.",
    sceneValidationError:
      "Check value ranges (duration 100–60000 ms; opposing insets must sum to < 100%).",
    travelTitle: "2. Path Travel",
    travelDesc:
      "Measured travel uses mileage only. Demos play on process or mixed canvases. Replace a missing path with a pipe or route.",
    travelNode: "Target object",
    travelPath: "Reference path",
    travelMissingPath: "Missing path · {id}",
    travelMissingPathHint:
      'Original reference path "{id}" is missing. Select a valid pipe or connection route and save.',
    travelMode: "Source",
    travelMeasured: "Measured mileage",
    travelDemo: "Illustrative trip",
    travelOffset: "Normal offset (px)",
    travelEnd: "Endpoint (%)",
    travelFollow: "Follow direction",
    travelConnection: "Connection",
    travelDevice: "Device ID",
    travelProperty: "Mileage field",
    travelMax: "Mileage at endpoint",
    travelDuration: "Duration (ms)",
    travelLoop: "Loop",
    travelSave: "Save path travel",
    travelRemove: "Remove path travel",
    travelNoPaths: "No pipes or connection routes exist on this canvas.",
    travelValidationError: "Complete required path, device, and mileage fields with valid values.",
    sequenceTitle: "3. Cross-Object Sequence Orchestration",
    sequenceDesc:
      "Manage step dependency chains, trigger conditions/events, and timeouts. Highlights broken dependencies or cycles for quick repair.",
    sequenceEmpty: "No sequence steps configured yet.",
    sequenceHealthy: "Valid",
    sequenceQuickClearAfter: "Clear broken predecessor",
    sequenceEditStep: "Edit",
    sequenceExistingInputs: "Captured inputs",
    sequenceNoInputs: "No captured inputs yet. Save initial inputs from simulation first.",
    processTraceTitle: "Process Trace",
    processTraceTrigger: "Process trace",
    processTraceLaunch: "Launch canvas process trace",
    processTracePlaying: "Tracing · Press Esc to stop",
    processTraceDesc: "Highlight connected routes in sequence without mutating the document.",
    processTraceChoose: "Choose next connection",
    processTraceAdd: "Add",
    processTraceUndo: "Remove last",
    processTraceClear: "Clear",
    processTraceDwell: "Dwell (ms)",
    processTraceDwellLabel: "Dwell",
    processTraceDwellRangeError: "Dwell must be an integer between {min} and {max} ms",
    processTraceStartFailed: "Disconnected or route unavailable. Check the selected steps.",
    processTracePlay: "Play trace",
    processTraceStop: "Stop trace",
    processTraceClose: "Close process trace",
    processTraceBroken: "Disconnected at step {step}",
    processTraceLimit: "Trace limit reached ({limit} steps)",
    auditReadyTitle: "Publish checks passed",
    auditReadyDesc: "No blocking motion errors found.",
    auditBlockedTitle: "{count} blocking error(s) found",
    auditBlockedDesc: "Locate and resolve blocking errors before publishing.",
    auditErrorsHeading: "Blocking Errors",
    auditWarningsHeading: "Warnings",
    auditRefresh: "Re-run checks",
    auditLocateFix: "Locate & fix",
    auditRepairSequence: "Repair sequence",
    auditCanvasScope: "Canvas",
    auditNoErrors: "No blocking errors",
    auditNoWarnings: "No warnings",
  },
  motionDebugDock: {
    triggerLabel: "Motion Debug",
    triggerTooltip: "Toggle bottom motion debug dock (Simulation / Timeline / Diagnostics)",
    dockAriaLabel: "Motion debug dock",
    tabSimulation: "Simulation & Scenarios",
    tabTimeline: "Timeline & Keyframes",
    tabDiagnostics: "Diagnostics",
    densityCompact: "Compact height",
    densityStandard: "Standard height",
    resizeHandleAria: "Drag to resize debug dock height",
    collapseDock: "Collapse debug dock",
    capsuleSimActive: "Simulating",
    capsuleSimIdle: "Simulate",
    capsuleStopSim: "Exit simulation",
    capsuleTimeline: "Timeline",
    capsuleDiagIssues: "{count} motion issues",
    capsuleDiagOk: "Diagnostics",
    simContextBadge: "Simulated context",
    simContextHint: "Isolated from live telemetry; cleared on exit or mode change",
    simIdleHint: "Start simulation to override inputs, record scenarios, or edit sequence steps.",
    simStartAction: "Start simulation",
    simStopAction: "Simulating · Exit",
    simInputsTitle: "Simulated inputs",
    simScenariosTitle: "Scenario recording & replay",
    simSequenceTitle: "Demo sequence",
    simSampleExcludedHint: "Latest sample is not saved into scenarios",
    tlEmptyHint: "Configure finite steps with known start and end times",
    tlOpenSimHint: "Capture steps in Simulation",
    tlTracksHeader: "Tracks & dependencies",
    tlGroupTracks: "Group tracks",
    tlUngroup: "Ungroup",
    tlReuseWithObjects: "Reuse with objects",
    tlSolo: "Solo",
    tlMute: "Mute",
    tlKeyframes: "Keyframes",
    tlEditStep: "Edit step",
    tlJumpToEnd: "Jump to end",
    tlZoomIn: "Zoom in timeline",
    tlZoomOut: "Zoom out timeline",
    tlSnap: "Snap",
    tlLoop: "Loop",
    tlLoopIn: "In",
    tlLoopOut: "Out",
    tlAddMarker: "+ Marker",
    tlPlayheadAria: "Playhead (ms)",
    tlTrimStart: "Trim start",
    tlMove: "Move",
    tlTrimEnd: "Trim end",
    tlKeyChannelLabel: "Simulated input (mapping unchanged)",
    tlKeyTimeLabel: "Cycle ms",
    tlKeyValueLabel: "Simulated value",
    tlKeyCurveLabel: "Time easing (incoming)",
    tlKeyResetLinear: "Reset linear",
    tlKeySave: "Add or update key",
    tlKeyDelete: "Delete",
    diagSelectObject: "Diagnostic object",
    diagEmpty: "No nodes with rotation or style motion diagnostics on this canvas.",
    diagRotationTitle: "Rotation",
    diagElapsedLabel: "Elapsed",
    diagAngleLabel: "Angle",
    diagLocateRule: "Locate rule settings",
    diagLocateBinding: "Locate field binding",
    diagSimulateInputs: "Simulate inputs",
    diagSourceLabel: "Source",
    diagModeLabel: "Mode",
    diagPausedBadge: "Paused",
    diagInputsHeading: "Inputs & data quality",
    diagConditionsHeading: "Condition evaluation",
    diagDecisionsHeading: "Composition & override reasons",
    diagFieldHeading: "Bound field",
    diagRawValue: "Raw value",
    diagOrigin: "Origin",
    diagFeedbackLabel: "Feedback",
    diagParameterLabel: "Parameter",
    diagDirectionLabel: "Direction",
    diagClamped: "clamped",
    diagPriorityPrefix: "Priority",
    diagWinnerPrefix: "Winner",
    diagRecentChanges: "Recent changes",
    diagNoRecentChanges: "No recent state transitions",
  },
  motionViewer: {
    labels: VIEWER_LABELS["en-US"],
    capsuleAria: "Playback & viewer controls",
    liveShort: "Live",
    motionOnlyShort: "Motion only",
    reducedShort: "Reduced",
    staticShort: "Static",
    skipEntrance: "Skip entrance",
    settingsAria: "Open playback settings",
    sourceLabel: "Data source",
    sourceNone: "No live data",
    sourceLive: "Read-only live data",
    sourceDisplayLocked: "Live data locked in display mode",
    targetLabel: "Scope",
    targetAll: "All objects",
    modeLabel: "Motion preference",
    modeFull: "Full",
    modeReduced: "Reduced motion",
    modeStatic: "Static",
    systemReducedHint: "System reduced motion is active; non-essential animations are softened.",
    rateLabel: "Playback speed",
    qualityLabel: "Render quality",
    metricsFps: "FPS",
    metricsActive: "Active",
    metricsLatency: "Latency",
    metricsWaiting: "Waiting for live frame metrics…",
    localPreferenceHint: "Local viewer preference only; never edits document or blocks live data",
  },
  motionAssets: {
    importSvgTrigger: "Import SVG",
    importSvgTitle: "Import Custom SVG Material",
    importSvgDescription:
      "Sanitize SVG geometry and optionally select a moving part before adding to the catalog.",
    importChooseFile: "Choose SVG file",
    importFileHint:
      "Supports safe SVG files up to 1 MB. Scripts and external references are blocked.",
    importFailedPrefix: "Import failed · ",
    importStaticPreview: "Static preview",
    importPartPreview: "Selected part preview",
    importMaterialName: "Material name",
    importCandidatePart: "Candidate part",
    importStaticOnly: "Static only",
    importPartName: "Part name",
    importUnsupportedFallback: "Static fallback, skipped {detail}",
    importGroupOnCanvas: "Place on canvas, then open Edit SVG part to group paths.",
    importNoPaths: "No selectable paths found; importing as static artwork.",
    importConfirm: "Confirm import",
    importCancel: "Cancel",
    importDone: "Done",
    importAnother: "Import another SVG",
    importAddToCanvas: "Add to canvas · {name}",
    importSuccessSummary: 'Imported material "{name}"',
    editSvgPartTrigger: "Edit SVG part",
    repairSvgPartTrigger: "Repair SVG part",
    openAssetsTrigger: "Parts & material resources",
    dialogTitle: "Parts & Material Resources",
    dialogDescription:
      "Manage SVG motion parts, bitmap layers, frame animation assets, and material versions.",
    tabSvgPart: "SVG Motion Part",
    tabBitmapFrame: "Bitmap Layers & Frames",
    tabVersion: "Material Versions",
    expiredNotice: "Target or mode changed. Part draft expired.",
    svgPartCanvasHint: "Select shapes or layers to group. Drag the cross to set the pivot.",
    svgPartStacksHeading: "Occlusion layer order",
    svgPartStackBefore: "Back static",
    svgPartStackRotor: "Rotating",
    svgPartStackBetween: "Middle static",
    svgPartStackAfter: "Front cover",
    svgPartLayersHeading: "Layers",
    svgPartSelectedCount: "Selected layers · {count}",
    svgPartNameLabel: "Part name",
    svgPartDefaultName: "Impeller",
    svgPartPivotX: "Pivot X %",
    svgPartPivotY: "Pivot Y %",
    svgPartCenterPivot: "Center pivot",
    svgPartEffectLabel: "Effect",
    svgPartEffectRotation: "Rotation",
    svgPartEffectStatic: "Static only",
    svgPartDefaultRpm: "Default rpm",
    svgPartDirectionLabel: "Direction",
    svgPartClockwise: "Clockwise",
    svgPartCounterclockwise: "Counterclockwise",
    svgPartInitialLabel: "Initial state",
    svgPartInitialStopped: "Stopped",
    svgPartInitialPending: "Create pending rule",
    svgPartRunFieldLabel: "Run field to bind",
    svgPartPreserveRuleHint: "Existing rule and parameters are preserved.",
    svgPartRepairBanner: "Repair keeps the original ID and version · {partId}",
    svgPartErrorMaxStacks: "Up to 8 separate rotating stacks",
    svgPartErrorInvalid: "Select layers and check the name and values.",
    svgPartJsonTitle: "Part definition JSON",
    svgPartJsonLoad: "Load definition",
    svgPartJsonGenerate: "Generate definition",
    svgPartJsonInvalid: "Invalid definition or artwork mismatch",
    svgPartTestSpin: "Test spin",
    svgPartStopSpin: "Stop",
    svgPartRestoreCatalog: "Restore catalog part",
    svgPartDelete: "Delete part",
    svgPartApply: "Apply part",
    svgPartUnsavedWarning: "Unsaved changes.",
    svgPartKeepEditing: "Keep editing",
    svgPartDiscardChanges: "Discard",
    bitmapCompatibilityHint: BITMAP_COMPATIBILITY_HINT["en-US"],
    bitmapSectionTitle: "Bitmap Layers (Base / Blades / Cover)",
    bitmapRoleBase: "Base",
    bitmapRoleBlade: "Blades",
    bitmapRoleCover: "Cover",
    bitmapChooseImage: "Choose distinct images",
    bitmapMissing: "Missing · {type}",
    bitmapOpacity: "Opacity",
    bitmapVisible: "Visible",
    bitmapHidden: "Hidden",
    bitmapMoveBack: "Back",
    bitmapMoveForward: "Forward",
    bitmapApply: "Apply layers",
    bitmapRestoreSingle: "Restore original and keep rules",
    bitmapInvalidHint:
      "Select three distinct images for base, blades, and cover (blades must differ from the original image).",
    bitmapSavedNotice: "Layers saved. Configure bitmap rotation in Motion.",
    frameSectionTitle: "Frame Animation (Sequence / Sprite Sheet)",
    frameHint:
      "Add PNG/WebP in order. Use one sheet in row order. Frames start at 1. Preview in process or mixed mode.",
    frameImageLabel: "Image",
    frameAdd: "Add frame",
    frameRemoveLast: "Remove last",
    frameClear: "Clear",
    frameListEmpty: "No frames added yet",
    frameColumns: "Columns",
    frameRows: "Rows",
    frameFps: "FPS",
    frameStart: "First frame",
    frameEnd: "Last frame",
    frameCycles: "Cycles (0 forever)",
    frameStop: "Stop frame (0 hold)",
    frameDirection: "Direction",
    frameDirForward: "Forward",
    frameDirReverse: "Reverse",
    frameDirAlternate: "Alternate",
    frameApply: "Apply frames",
    frameRemove: "Remove frames",
    frameInvalidHint: "Check images, range, FPS ({min}–{max}) and grid. Max {maxFrames} frames.",
    frameSavedNotice: "Frame animation asset saved.",
    versionFamilyLabel: "Material family",
    versionCurrentLabel: "Current version",
    versionLatestLabel: "Latest in catalog",
    versionOriginal: "Original",
    versionUpToDate: "Up to date",
    versionUpdateAvailable: "Update available",
    versionCurrentMissing: "Current version missing",
    versionAdrHint:
      "Template updates sync to subscribers. Publishing leaves instances unchanged. Switching is explicit and undoable.",
    versionUpgradeTitle: "Version Diff & Instance Upgrade / Restore",
    versionTargetLabel: "Target version",
    versionLatestTag: "Latest",
    versionNoOtherVersions: "No other versions of this family exist in the catalog.",
    versionScopeLabel: "Target instances",
    versionScopeSingle: "Current instance only",
    versionScopeBatch: "Batch select family instances ({count})",
    versionSelectAll: "Select all switchable",
    versionCurrentTag: "Current",
    versionAlreadyTarget: "Already target",
    versionResetOverrides: "Use target layers, frames and pivot",
    versionDiffAdded: "Added",
    versionDiffRemoved: "Removed",
    versionDiffRenamed: "Renamed",
    versionDiffOverrides: "Overrides",
    versionOverridePivot: "Pivot",
    versionOverrideBitmap: "Layers",
    versionOverrideSvgPart: "SVG part",
    versionOverrideFrame: "Frames",
    versionBlocked: "Part unavailable. Reset overrides or choose a compatible version.",
    versionConfirmRelink: 'Confirm relinking "{node}" to {partId}',
    versionApplySwitch: "Switch to selected version",
    versionApplyBatch: "Switch {count} instances",
    versionReleaseTitle: "Publish New Version / Save as New Material",
    versionMaterialId: "Material ID",
    versionReleaseTag: "Version",
    versionReleaseName: "Name",
    versionPreviewPublish: "Preview publication",
    versionSaveAsNew: "Save as new material",
    versionConfirmPublish: "Confirm publication",
    versionConfirmSave: "Confirm save",
    versionAffectedSummary: "{type} · Instances in document {count}",
    versionReleaseError:
      "Check ID, version, parts and permissions. New materials need an unused ID.",
    versionReleaseSuccess: "Published {type}. Existing canvas instances remain unchanged.",
  },
  defaults: {
    newBindingName: "New property",
  },
};

export function resolveReactEditorMessages(
  override: DeepPartial<ReactEditorMessages> | undefined,
  locale: ReactEditorLocale = "zh-CN",
): ReactEditorMessages {
  const base = locale === "en-US" ? EN_US_REACT_EDITOR_MESSAGES : DEFAULT_REACT_EDITOR_MESSAGES;
  if (!override) return base;

  return {
    shell: {
      ...base.shell,
      ...override.shell,
    },
    toolbar: {
      ...base.toolbar,
      ...override.toolbar,
      motionManager: { ...base.toolbar.motionManager, ...override.toolbar?.motionManager },
    },
    dataSources: {
      ...base.dataSources,
      ...override.dataSources,
      connectionProblems: {
        ...base.dataSources.connectionProblems,
        ...override.dataSources?.connectionProblems,
      },
      queryProblems: {
        ...base.dataSources.queryProblems,
        ...override.dataSources?.queryProblems,
      },
    },
    dataBinding: {
      ...base.dataBinding,
      ...override.dataBinding,
      problems: {
        ...base.dataBinding.problems,
        ...override.dataBinding?.problems,
      },
    },
    feedback: {
      ...base.feedback,
      ...override.feedback,
    },
    materials: {
      ...base.materials,
      ...override.materials,
    },
    sidebar: {
      ...base.sidebar,
      ...override.sidebar,
      rotationFeedback: { ...base.sidebar.rotationFeedback, ...override.sidebar?.rotationFeedback },
    },
    motionPanel: {
      ...base.motionPanel,
      ...override.motionPanel,
      eventNames: {
        ...base.motionPanel.eventNames,
        ...override.motionPanel?.eventNames,
      },
    },
    canvasSettings: {
      ...base.canvasSettings,
      ...override.canvasSettings,
    },
    multiSelection: {
      ...base.multiSelection,
      ...override.multiSelection,
    },
    nodeAppearance: {
      ...base.nodeAppearance,
      ...override.nodeAppearance,
    },
    nodeGeometry: {
      ...base.nodeGeometry,
      ...override.nodeGeometry,
    },
    nodeBusiness: {
      ...base.nodeBusiness,
      ...override.nodeBusiness,
    },
    deviceBinding: {
      ...base.deviceBinding,
      ...override.deviceBinding,
    },
    dataBindings: {
      ...base.dataBindings,
      ...override.dataBindings,
    },
    dataBindingCard: {
      ...base.dataBindingCard,
      ...override.dataBindingCard,
    },
    pipeStyle: {
      ...base.pipeStyle,
      ...override.pipeStyle,
      signedFlow: { ...base.pipeStyle.signedFlow, ...override.pipeStyle?.signedFlow },
    },
    visualConnectionPromotion: {
      ...base.visualConnectionPromotion,
      ...override.visualConnectionPromotion,
    },
    connectionRoute: {
      ...base.connectionRoute,
      ...override.connectionRoute,
    },
    agentWorkspace: {
      ...base.agentWorkspace,
      ...override.agentWorkspace,
    },
    motionManagerWorkbench: {
      ...base.motionManagerWorkbench,
      ...override.motionManagerWorkbench,
    },
    motionDebugDock: {
      ...base.motionDebugDock,
      ...override.motionDebugDock,
    },
    motionViewer: {
      ...base.motionViewer,
      ...override.motionViewer,
      labels: { ...base.motionViewer.labels, ...override.motionViewer?.labels },
    },
    motionAssets: {
      ...base.motionAssets,
      ...override.motionAssets,
    },
    defaults: {
      ...base.defaults,
      ...override.defaults,
    },
  };
}
