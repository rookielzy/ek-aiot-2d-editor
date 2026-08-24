export const EditorThemeMode = {
  LIGHT: "light",
  DARK: "dark",
  SYSTEM: "system",
} as const;

export type EditorThemeMode = (typeof EditorThemeMode)[keyof typeof EditorThemeMode];

export type ResolvedEditorTheme = Exclude<EditorThemeMode, "system">;

export const EditorLocale = {
  ZH_CN: "zh-CN",
  EN_US: "en-US",
} as const;

export type EditorLocale = (typeof EditorLocale)[keyof typeof EditorLocale];

export const MaterialMergeStrategy = {
  APPEND: "append",
  REPLACE: "replace",
} as const;

export type MaterialMergeStrategy =
  (typeof MaterialMergeStrategy)[keyof typeof MaterialMergeStrategy];

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends readonly (infer U)[]
    ? readonly U[]
    : T[K] extends object
      ? DeepPartial<T[K]>
      : T[K];
};

export interface EditorMessages {
  shell: {
    brand: string;
    nodesCount: string;
  };
  toolbar: {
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
    exportJson: string;
    exportPng: string;
    drawPipeHint: string;
    editPipeHint: string;
    topologyConnectHint: string;
  };
  dataSources: {
    title: string;
    close: string;
    add: string;
    duplicate: string;
    remove: string;
    empty: string;
    enabled: string;
    disabled: string;
    moveUp: string;
    moveDown: string;
    name: string;
    request: string;
    method: string;
    url: string;
    query: string;
    headers: string;
    key: string;
    value: string;
    addQuery: string;
    addHeader: string;
    removeEntry: string;
    bodyJson: string;
    includeRequiredKeys: string;
    requiredKeysParamName: string;
    intervalMs: string;
    timeoutMs: string;
    mapping: string;
    mode: string;
    modeV1: string;
    modeObject: string;
    modeArray: string;
    objectPath: string;
    arrayPath: string;
    keyField: string;
    valueField: string;
    test: string;
    testDataset: string;
    clearResult: string;
    sessionVariables: string;
    variablePlaceholder: string;
    requiredKeys: string;
    noRequiredKeys: string;
    rawResponse: string;
    mappedValues: string;
    mergedValues: string;
    conflicts: string;
    noConflicts: string;
    requestUrl: string;
    idle: string;
    loading: string;
    success: string;
    error: string;
    outputKeys: string;
  };
  materials: {
    title: string;
    rect: string;
    circle: string;
    polygon: string;
    textSingle: string;
    textMulti: string;
    chiller: string;
    chillerChilledWaterInlet?: string;
    chillerChilledWaterOutlet?: string;
    chillerCoolingWaterInlet?: string;
    chillerCoolingWaterOutlet?: string;
    pump: string;
    pumpSuction?: string;
    pumpDischarge?: string;
    coolingTower: string;
    plateHeatExchanger?: string;
    airCompressor?: string;
    airDryer?: string;
    airReceiverTank?: string;
    valve?: string;
    powerCabinet?: string;
    groupControlCabinet?: string;
    flowMeter?: string;
    pressureSensor?: string;
    thermoHygrometer: string;
    electricityMeter: string;
  };
  sidebar: {
    title: string;
    emptySelection: string;
    missingMaterialTitle: string;
    missingMaterialBody: string;
    missingMaterialHint: string;
    missingMaterialTypePrefix: string;
  };
  agentWorkspace: {
    title: string;
    properties: string;
    close: string;
    send: string;
    stop: string;
    stopAndStart: string;
    executionTrace: string;
    rawReasoning: string;
    plan: string;
    version: string;
    planHistory: string;
    planCreated: string;
    planReplanned: string;
    planStepUpdated: string;
    pending: string;
    skipped: string;
    continue: string;
    budgetModel: string;
    budgetTools: string;
    budgetTime: string;
    executionBatch: string;
    partiallyCompleted: string;
    completedEffects: string;
    incompleteEffects: string;
    keepResults: string;
    undoBatch: string;
    kept: string;
    undone: string;
    connecting: string;
    ready: string;
    error: string;
    running: string;
    completed: string;
    failed: string;
    reconciliationRequired: string;
    reconciliationHint: string;
    interrupted: string;
    documentRevisionChanged: string;
    resumeOnLatestRevision: string;
    revision: string;
    rejected: string;
    expired: string;
    awaitingApproval: string;
    awaitingClarification: string;
    arguments: string;
    result: string;
    clarification: string;
    chooseCandidate: string;
    approvalTargets: string;
    approveAction: string;
    rejectAction: string;
    conversations: string;
    activeConversations: string;
    archivedConversations: string;
    newConversation: string;
    renameConversation: string;
    archiveConversation: string;
    restoreConversation: string;
    deleteConversation: string;
    deleteConversationTitle: string;
    deleteConversationBody: string;
    cancel: string;
    confirmDelete: string;
    emptyConversations: string;
    switchConversationTitle: string;
    switchConversationBody: string;
    stayCurrent: string;
    stopAndSwitch: string;
    writeLeaseAvailable: string;
    writeLeaseOwned: string;
    writeLeaseOther: string;
    awaitingWriteLease?: string;
    awaitingWriteLeaseHint?: string;
    acquireWriteLease: string;
    takeoverWriteLease: string;
    releaseWriteLease: string;
  };
  canvasSettings: {
    title: string;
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
    title: string;
    bound: string;
    unbound: string;
    deviceId: string;
    deviceIdPlaceholder: string;
    deviceIdHelper: string;
    deviceName: string;
    deviceNamePlaceholder: string;
  };
  dataBindings: {
    title: string;
    add: string;
    bindDeviceFirst: string;
    readonly: string;
    empty: string;
  };
  dataBindingCard: {
    fallbackTitle: string;
    remove: string;
    propertyId: string;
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
    directionControl: string;
    speedMapping: string;
    enableFlowHint: string;
    directionHint: string;
    bindingKey: string;
    bindingKeyPlaceholder: string;
    forwardValues: string;
    forwardValuesPlaceholder: string;
    reverseValues: string;
    reverseValuesPlaceholder: string;
    speedMode: string;
    speedModeFixed: string;
    speedModeValue: string;
    speedLabel: string;
    maxSpeedLabel: string;
    speedHint: string;
    speedValueHint: string;
    speedBindingKey: string;
    speedBindingKeyPlaceholder: string;
    speedBindingKeyHint: string;
  };
  connectionRoute: {
    title: string;
    mode: string;
    orthogonal: string;
    free: string;
    waypoints: string;
    reroute: string;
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
  ruleCommon: {
    keyHint: string;
    readonly: string;
    propertyId: string;
    propertyIdEmptyWarning: string;
    mode: string;
    modeBoolean: string;
    modeEnum: string;
    modeThreshold: string;
    cases: string;
    add: string;
    removeShort: string;
    emptyCases: string;
    minPlaceholder: string;
    maxPlaceholder: string;
    trueLabel: string;
    falseLabel: string;
    show: string;
    hide: string;
  };
  colorRules: {
    title: string;
    bindDeviceFirst: string;
    fill: string;
    stroke: string;
    propertyIdPlaceholder: string;
    fillWhenPlaceholder: string;
    strokeWhenPlaceholder: string;
  };
  weakeningRules: {
    title: string;
    bindDeviceFirst: string;
    opacity: string;
    visible: string;
    propertyIdPlaceholder: string;
    opacityWhenPlaceholder: string;
    visibleWhenPlaceholder: string;
  };
  blinkRules: {
    title: string;
    bindDeviceFirst: string;
    blink: string;
    propertyIdPlaceholder: string;
    whenPlaceholder: string;
    trueDim: string;
    falseDim: string;
    valueHelper: string;
  };
  feedback: {
    importFailedPrefix: string;
    importOverwriteConfirm: string;
    importSuccess: string;
    exportJsonSuccess: string;
    exportPngSuccess: string;
    exportPngFailedFallback: string;
    exportPngBlobFailed: string;
    exportPngInvalidCanvasSize: string;
    exportPngCanvasTooLarge: string;
    exportPngCorsRequired: string;
    exportPngUnknownDetail: string;
    readFileFailedFallback: string;
    canvasNotReady: string;
  };
  defaults: {
    pipeName: string;
    newBindingName: string;
    textSingleFallback: string;
    textMultiFallback: string;
  };
}
