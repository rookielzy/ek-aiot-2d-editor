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
    agent: string;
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
  agent: {
    title: string;
    close: string;
    prompt: string;
    promptPlaceholder: string;
    audit: string;
    propose: string;
    loading: string;
    thinking: string;
    streaming: string;
    idle: string;
    success: string;
    error: string;
    answer: string;
    auditResults: string;
    issues: string;
    noIssues: string;
    affected: string;
    toolCalls: string;
    auditId: string;
    proposal: string;
    proposalEmpty: string;
    summary: string;
    rationale: string;
    risk: string;
    riskNone: string;
    riskLow: string;
    riskMedium: string;
    riskHigh: string;
    diff: string;
    noChanges: string;
    before: string;
    after: string;
    approve: string;
    reject: string;
    approved: string;
    denied: string;
    applyDisabledReadonly: string;
    applyDisabledStale: string;
    applyDisabledMalformed: string;
    applyDisabledEmpty: string;
    applyDisabledStatus: string;
    auditWarning: string;
    unknownNode: string;
    target: string;
    targetRequired: string;
    targetSelection: string;
    targetRect: string;
    timeline: string;
    toolSummary: string;
    domainDiff: string;
    createdNodes: string;
    movedNodes: string;
    createdPipes: string;
    reconnectedPipes: string;
    textChanges: string;
    nameChanges: string;
    deviceInfoChanges: string;
    unresolved: string;
    warnings: string;
    risks: string;
    runtimeErrors: string;
    skipped: string;
    notConfigured: string;
    incompatible: string;
    providerError: string;
    applyFailed: string;
    stale: string;
    applied: string;
    rejected: string;
    run: string;
    apply: string;
    cancel: string;
    readonly: string;
    partialProposal: string;
    proposalReady: string;
    emptyTimeline: string;
    emptyUnresolved: string;
    emptyWarnings: string;
  };
  materials: {
    title: string;
    rect: string;
    circle: string;
    polygon: string;
    textSingle: string;
    textMulti: string;
    chiller: string;
    pump: string;
    coolingTower: string;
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
