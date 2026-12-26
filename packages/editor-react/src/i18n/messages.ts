import {
  MOTION_MANAGER_LABELS,
  ROTATION_FEEDBACK_LABELS,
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
    defaults: {
      ...base.defaults,
      ...override.defaults,
    },
  };
}
