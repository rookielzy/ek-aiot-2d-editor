export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends readonly (infer U)[]
    ? readonly U[]
    : T[K] extends object
      ? DeepPartial<T[K]>
      : T[K];
};

export type LegacyReactAgentMessages = Partial<{
  subtitle: string;
  promptLabel: string;
  audit: string;
  propose: string;
  proposalReadonly: string;
  emptyAudit: string;
  noProposal: string;
  issues: string;
  affected: string;
  auditId: string;
  toolCalls: string;
  error: string;
  proposal: string;
  summary: string;
  rationale: string;
  risk: string;
  diff: string;
  noDiff: string;
  approve: string;
  denied: string;
  approvalWarning: string;
  blocked: string;
  unknownNode: string;
  severityInfo: string;
  severityWarning: string;
  severityError: string;
  statusOk: string;
  statusWarning: string;
  statusError: string;
  categoryDocument: string;
  categoryBinding: string;
  categoryRuntimeRule: string;
  categoryPipeFlow: string;
  categoryRuntimeDataset: string;
  categoryLayout: string;
  categoryMaterial: string;
  categorySecurity: string;
  categoryDiff: string;
  categoryUnknown: string;
}>;

export interface ReactEditorMessages {
  shell: {
    brand: string;
    nodesCount: string;
  };
  toolbar: {
    select: string;
    pipeDraw: string;
    pipeEdit: string;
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
    pngRatio: string;
    agent: string;
    drawPipeHint: string;
    editPipeHint: string;
  };
  agent: {
    title: string;
    close: string;
    prompt: string;
    promptPlaceholder: string;
    loading: string;
    idle: string;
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
    noChanges: string;
    before: string;
    after: string;
    reject: string;
    applyDisabledReadonly: string;
    applyDisabledStale: string;
    applyDisabledMalformed: string;
    applyDisabledEmpty: string;
    applyDisabledStatus: string;
    applyDisabledRunning: string;
    applyDisabledUnsafe: string;
  } & LegacyReactAgentMessages;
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
  feedback: {
    importFailedPrefix: string;
    importOverwriteConfirm: string;
    importSuccess: string;
    exportJsonSuccess: string;
    exportPngSuccess: string;
    exportPngFailedFallback: string;
    exportPngUnknownDetail: string;
    readFileFailedFallback: string;
    canvasNotReady: string;
  };
  materials: {
    title: string;
    rect: string;
    circle: string;
    polygon: string;
    textSingle: string;
    textMulti: string;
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
  runtimeRules: {
    title: string;
    bindDeviceFirst: string;
    fill: string;
    stroke: string;
    opacity: string;
    visible: string;
    blink: string;
    colorRules: string;
    weakeningRules: string;
    blinkRules: string;
    propertyIdPlaceholder: string;
    whenPlaceholder: string;
    opacityValue: string;
    blinkValue: string;
    trueDim: string;
    falseDim: string;
    valueHelper: string;
  };
  defaults: {
    newBindingName: string;
  };
}

export const DEFAULT_REACT_EDITOR_MESSAGES: ReactEditorMessages = {
  shell: {
    brand: "2D Editor",
    nodesCount: "图元",
  },
  toolbar: {
    select: "选择",
    pipeDraw: "管道",
    pipeEdit: "编辑",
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
    exportJson: "导出 JSON",
    exportPng: "导出 PNG",
    pngRatio: "PNG 倍率",
    agent: "Agent",
    drawPipeHint: "Enter/双击完成 / Esc 取消 / Shift：临时自由",
    editPipeHint: "正交默认 / Shift 临时自由 / 双击线段插点 / 双击点删点 / Esc 回到选择",
  },
  agent: {
    title: "Agent 助手",
    close: "关闭",
    prompt: "变更请求",
    promptPlaceholder: "描述希望 Agent 调整的内容",
    loading: "处理中",
    idle: "待运行",
    target: "目标",
    targetRequired: "请选择目标",
    targetSelection: "选中图元",
    targetRect: "矩形目标",
    timeline: "执行时间线",
    toolSummary: "工具摘要",
    domainDiff: "领域变更",
    createdNodes: "新增图元",
    movedNodes: "移动图元",
    createdPipes: "新增管道",
    reconnectedPipes: "重连管道",
    textChanges: "文本变更",
    nameChanges: "名称变更",
    deviceInfoChanges: "设备信息",
    unresolved: "待确认项",
    warnings: "警告",
    runtimeErrors: "运行时错误",
    skipped: "跳过上下文",
    notConfigured: "运行时未配置",
    incompatible: "运行时协议不兼容",
    providerError: "Provider 错误",
    applyFailed: "应用失败",
    stale: "画布已变化",
    applied: "已应用",
    rejected: "已拒绝",
    run: "运行",
    apply: "应用",
    cancel: "取消",
    readonly: "只读",
    partialProposal: "部分建议",
    proposalReady: "待审查",
    emptyTimeline: "暂无时间线事件",
    emptyUnresolved: "暂无待确认项",
    emptyWarnings: "暂无警告",
    noChanges: "暂无可应用变更",
    before: "变更前",
    after: "变更后",
    reject: "拒绝",
    applyDisabledReadonly: "当前模式不能应用变更",
    applyDisabledStale: "画布已变化，请重新运行",
    applyDisabledMalformed: "没有可应用的 proposal",
    applyDisabledEmpty: "proposal 没有实际变更",
    applyDisabledStatus: "proposal 已处理",
    applyDisabledRunning: "正在运行",
    applyDisabledUnsafe: "proposal 包含不安全文本，请重新生成",
  },
  dataSources: {
    title: "HTTP 数据源",
    close: "关闭",
    add: "新增数据源",
    duplicate: "复制",
    remove: "删除",
    empty: "暂无数据源",
    enabled: "启用",
    disabled: "停用",
    moveUp: "上移",
    moveDown: "下移",
    name: "名称",
    request: "请求",
    method: "方法",
    url: "URL",
    query: "Query",
    headers: "Headers",
    key: "Key",
    value: "Value",
    addQuery: "新增 Query",
    addHeader: "新增 Header",
    removeEntry: "删",
    bodyJson: "JSON Body",
    includeRequiredKeys: "携带画布所需 keys",
    requiredKeysParamName: "keys 参数名",
    intervalMs: "轮询间隔（ms）",
    timeoutMs: "超时（ms）",
    mapping: "响应映射",
    mode: "模式",
    modeV1: "v1 协议",
    modeObject: "对象映射",
    modeArray: "数组映射",
    objectPath: "对象路径",
    arrayPath: "数组路径",
    keyField: "键字段",
    valueField: "值字段",
    test: "测试",
    testDataset: "测试当前",
    clearResult: "清空结果",
    sessionVariables: "会话变量",
    variablePlaceholder: "变量值",
    requiredKeys: "Required keys",
    noRequiredKeys: "暂无 required keys",
    rawResponse: "原始响应",
    mappedValues: "映射值",
    mergedValues: "合并预览",
    conflicts: "Key 冲突",
    noConflicts: "无冲突",
    requestUrl: "请求 URL",
    idle: "未测试",
    loading: "请求中",
    success: "成功",
    error: "失败",
    outputKeys: "输出 keys",
  },
  feedback: {
    importFailedPrefix: "导入失败",
    importOverwriteConfirm: "导入会覆盖当前画布与节点，是否继续？",
    importSuccess: "导入成功",
    exportJsonSuccess: "已导出 JSON",
    exportPngSuccess: "已导出 PNG",
    exportPngFailedFallback: "导出失败",
    exportPngUnknownDetail: "发生未知导出错误",
    readFileFailedFallback: "无法读取文件",
    canvasNotReady: "画布未就绪",
  },
  materials: {
    title: "物料",
    rect: "矩形",
    circle: "圆形",
    polygon: "多边形",
    textSingle: "单行文本",
    textMulti: "多行文本",
  },
  sidebar: {
    title: "属性",
    emptySelection: "请选择一个图元",
    missingMaterialTitle: "物料缺失",
    missingMaterialBody: "当前节点未在运行时物料集中解析到定义，画布将显示告警占位。",
    missingMaterialHint: "请在宿主 materials 中补齐该 type，或切回 append。",
    missingMaterialTypePrefix: "type",
  },
  canvasSettings: {
    title: "画布设置",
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
  },
  deviceBinding: {
    title: "设备绑定",
    bound: "已绑定",
    unbound: "未绑定",
    deviceId: "设备 ID",
    deviceIdPlaceholder: "如 TOWER_01",
    deviceIdHelper: "用于数据订阅唯一标识",
    deviceName: "设备名称",
    deviceNamePlaceholder: "如 1号冷却塔",
  },
  dataBindings: {
    title: "动态测点挂载",
    add: "新增测点",
    bindDeviceFirst: "请先绑定设备后再配置测点",
    readonly: "当前模式只读，不能修改测点配置",
    empty: "暂无测点",
  },
  dataBindingCard: {
    fallbackTitle: "测点",
    remove: "删除",
    propertyId: "测点标识",
    propertyName: "测点名称",
    fontSize: "字号",
    align: "对齐",
    alignLeft: "左",
    alignCenter: "中",
    alignRight: "右",
    color: "颜色",
    visible: "显示",
    fontFamily: "字体",
    unit: "单位",
    precision: "精度",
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
    flowEnabled: "流向动画",
    directionControl: "方向控制",
    speedMapping: "速度映射",
    enableFlowHint: "先开启流向动画",
    directionHint: "严格匹配；反向优先；未配置绑定键时默认正向",
    bindingKey: "绑定键",
    bindingKeyPlaceholder: "如 CHILLER_01:flow_state",
    forwardValues: "正向值",
    forwardValuesPlaceholder: "如 1,true,forward",
    reverseValues: "反向值",
    reverseValuesPlaceholder: "如 -1,reverse",
    speedMode: "速度模式",
    speedModeFixed: "固定值",
    speedModeValue: "绑定值",
    speedLabel: "速度（px/s）",
    maxSpeedLabel: "最大速度（px/s）",
    speedHint: "单位 px/s；speed<=0 视为停止；绑定值模式：clamp(0..max)，全局 clamp 0..2000",
    speedValueHint: "留空：默认 120；0：停止",
    speedBindingKey: "速度绑定键",
    speedBindingKeyPlaceholder: "如 CHILLER_01:flow_rate_speed",
    speedBindingKeyHint: "仅绑定值模式需要",
  },
  ruleCommon: {
    keyHint: "键格式：deviceId:propertyId",
    readonly: "当前模式只读，不能修改规则",
    propertyId: "测点标识",
    propertyIdEmptyWarning: "测点标识为空则不会命中运行态值",
    mode: "模式",
    modeBoolean: "布尔",
    modeEnum: "枚举",
    modeThreshold: "阈值",
    cases: "条件列表",
    add: "新增",
    removeShort: "删",
    emptyCases: "暂无条件",
    minPlaceholder: "最小值",
    maxPlaceholder: "最大值",
    trueLabel: "真",
    falseLabel: "假",
    show: "显示",
    hide: "隐藏",
  },
  runtimeRules: {
    title: "运行态规则",
    bindDeviceFirst: "请先绑定设备后再配置运行态规则",
    fill: "填充",
    stroke: "描边",
    opacity: "透明度",
    visible: "显示",
    blink: "闪烁",
    colorRules: "颜色映射",
    weakeningRules: "弱化规则",
    blinkRules: "告警效果",
    propertyIdPlaceholder: "如 run_state",
    whenPlaceholder: "when（如 1 / true / running）",
    opacityValue: "透明度",
    blinkValue: "暗相倍率",
    trueDim: "真值暗相",
    falseDim: "假值暗相",
    valueHelper: "值：透明度/暗相倍率范围 0..1",
  },
  defaults: {
    newBindingName: "新测点",
  },
};

export function resolveReactEditorMessages(
  override: DeepPartial<ReactEditorMessages> | undefined,
): ReactEditorMessages {
  if (!override) return DEFAULT_REACT_EDITOR_MESSAGES;

  return {
    shell: {
      ...DEFAULT_REACT_EDITOR_MESSAGES.shell,
      ...override.shell,
    },
    toolbar: {
      ...DEFAULT_REACT_EDITOR_MESSAGES.toolbar,
      ...override.toolbar,
    },
    agent: {
      ...DEFAULT_REACT_EDITOR_MESSAGES.agent,
      ...override.agent,
    },
    dataSources: {
      ...DEFAULT_REACT_EDITOR_MESSAGES.dataSources,
      ...override.dataSources,
    },
    feedback: {
      ...DEFAULT_REACT_EDITOR_MESSAGES.feedback,
      ...override.feedback,
    },
    materials: {
      ...DEFAULT_REACT_EDITOR_MESSAGES.materials,
      ...override.materials,
    },
    sidebar: {
      ...DEFAULT_REACT_EDITOR_MESSAGES.sidebar,
      ...override.sidebar,
    },
    canvasSettings: {
      ...DEFAULT_REACT_EDITOR_MESSAGES.canvasSettings,
      ...override.canvasSettings,
    },
    multiSelection: {
      ...DEFAULT_REACT_EDITOR_MESSAGES.multiSelection,
      ...override.multiSelection,
    },
    nodeAppearance: {
      ...DEFAULT_REACT_EDITOR_MESSAGES.nodeAppearance,
      ...override.nodeAppearance,
    },
    nodeGeometry: {
      ...DEFAULT_REACT_EDITOR_MESSAGES.nodeGeometry,
      ...override.nodeGeometry,
    },
    nodeBusiness: {
      ...DEFAULT_REACT_EDITOR_MESSAGES.nodeBusiness,
      ...override.nodeBusiness,
    },
    deviceBinding: {
      ...DEFAULT_REACT_EDITOR_MESSAGES.deviceBinding,
      ...override.deviceBinding,
    },
    dataBindings: {
      ...DEFAULT_REACT_EDITOR_MESSAGES.dataBindings,
      ...override.dataBindings,
    },
    dataBindingCard: {
      ...DEFAULT_REACT_EDITOR_MESSAGES.dataBindingCard,
      ...override.dataBindingCard,
    },
    pipeStyle: {
      ...DEFAULT_REACT_EDITOR_MESSAGES.pipeStyle,
      ...override.pipeStyle,
    },
    ruleCommon: {
      ...DEFAULT_REACT_EDITOR_MESSAGES.ruleCommon,
      ...override.ruleCommon,
    },
    runtimeRules: {
      ...DEFAULT_REACT_EDITOR_MESSAGES.runtimeRules,
      ...override.runtimeRules,
    },
    defaults: {
      ...DEFAULT_REACT_EDITOR_MESSAGES.defaults,
      ...override.defaults,
    },
  };
}
