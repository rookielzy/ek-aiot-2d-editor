import { allowsIllustration } from "../types/schema";
import { evaluateTable } from "./parameterMapping";
import { easeRotation, rotationSample } from "./rotationTiming";
import { rotationProperty } from "../types/schema";
import type {
  CanvasConfig,
  FallbackReason,
  NodeInstance,
  RotationParameter,
  RotationFeedback,
  RotationRule,
} from "../types/schema";
import type { BindingRuntimeValue, FeedbackIssues } from "../types/runtime";
import type { DeepReadonly } from "../commands/types";

export const DEFAULT_ROTATION: Readonly<RotationRule> = Object.freeze({
  enabled: true,
  direction: "clockwise",
  rpm: 15,
  pivotX: 50,
  pivotY: 50,
});

export const ROTATION_FEEDBACK_LABELS = {
  zh: {
    fallback: "失效策略",
    fallbackStop: "停播",
    restoreDesign: "恢复原样",
    holdLast: "保留末态",
    substitute: "替代值",
    typeMismatch: "类型不符",
    defaultPolicy: "默认",
    feedbackInput: "运行反馈",
    parameterInput: "数值参数",
    fault: "故障",
    maintenance: "检修",
    load: "负载",
    lamp: "指示灯",
    signalIcon: "图标字符",
    stateImage: "状态图物料 ID",
    signalText: "状态文字",
    panelVisible: "面板灯组",
    loadPercent: "显示负载 (%)",
    deviceStates: "主机状态",
    signalStates: "设备状态",
    powerOn: "通电",
    powerOff: "断电",
    abnormal: "异常",
    hotPath: "热路",
    coldPath: "冷路",
    restoreStates: "恢复默认状态",
    imageFailed: "状态图加载失败",
    unknownSignal: "信号未知",
    restoreValve: "恢复阀门默认值",
    valvePercent: "调节阀 · 开度",
    valveLimits: "开关阀 · 到位",
    closedField: "关到位（可选）",
    opening: "开度 (%)",
    closedAngle: "全关角度 (°)",
    openAngle: "全开角度 (°)",
    invalidValve: "请选择不同的到位字段，并设置不同的开闭角度",
    pendingValve: "待配置 · 绑定设备并选择反馈字段前，仅可模拟试播，保存后保持禁用。",
    conflict: "到位信号矛盾",
    openLimit: "开到位",
    closedLimit: "关到位",
    invalidLimit: "失效 · 需布尔到位信号",
    unconfirmed: "位置未确认",
    missingValve: "阀柄版本不匹配",
    leaveTransform: "保存对当前变换的修改？",
    inspectRules: "规则诊断",
    customEffect: "自定义效果",
    missingEffect: "未注册此版本",
    wrongTarget: "目标不支持",
    invalidEffect: "参数无效",
    waitingEffect: "等待读数",
    failedEffect: "效果执行失败",
    bindEffect: "绑定测点",
    applyEffect: "应用效果",
    removeEffect: "移除效果",
    addMotion: "添加动效",
    searchMotion: "搜索动效",
    recommended: "推荐预设",
    individual: "单项效果",
    blank: "空白条件规则",
    indicator: "运行指示",
    pulse: "呼吸强调",
    flow: "管道流动",
    meterPrefix: "替换前缀",
    meterColor: "颜色 (#RRGGBB)",
    meterSize: "字号 (8–128)",
    meterPoint: "测点文字",
    meterNone: "不指定",
    meterBold: "加粗",
    meterRoll: "数字过渡 (ms，0 为即时)",
    meterMissing: "测点已删除，撤销或重新选择",
    meterHint: "留空沿用测点格式。温湿度请分别添加测点。",
    meter: "仪表指针",
    meterStart: "起始角 (°)",
    meterEnd: "终止角 (°)",
    meterPrecision: "小数位",
    meterDuration: "指针时长 (ms)",
    meterLoad: "负载",
    meterLimit: "超限",
    rangeFill: "液位与进度",
    level: "液位",
    volume: "体积比例（示意）",
    pressure: "压力",
    horizontal: "水平进度",
    vertical: "垂直进度",
    ring: "环形进度",
    segmented: "分段进度",
    fillMin: "量程下限",
    fillMax: "量程上限",
    fillUnit: "单位",
    waveHeight: "波幅 (%)",
    clipWave: "液体与波浪",
    clipGlass: "玻璃",
    clipTicks: "刻度",
    clipNone: "无遮罩",
    clipRect: "矩形",
    clipCircle: "圆形",
    clipPolygon: "多边形",
    clipPath: "SVG 路径",
    clipPart: "部件",
    clipBox: "x y 宽 高",
    clipRadius: "圆心 x y 半径（短边 %）",
    clipPoints: "顶点 x y 坐标对",
    clipSource: "来源",
    clipTitle: "局部遮罩 · 0–100",
    clipHide: "隐藏",
    clipError: "检查遮罩",
    waveSpeed: "波速 (Hz)",
    fillApply: "应用量程",
    fillPreview: "模拟试播",
    fillStop: "停止试播",
    fillPending: "绑定设备并填写数值字段后可应用",
    trace: "轮廓描绘",
    alarmNew: "告警 · 未确认",
    alarmActive: "告警 · 已确认仍激活",
    emphasis: "局部强调",
    emphasisOff: "关闭",
    localGlow: "发光",
    glowMarker: "标记",
    glowBody: "主体",
    glowOutline: "描边",
    blink: "闪烁",
    shake: "抖动",
    frequency: "频率 (Hz)",
    cycles: "次数",
    glowRadius: "光晕半径",
    intensity: "强度",
    shakeAmplitude: "振幅",
    blinkVisibility: "显隐",
    blinkColor: "变色",
    shakeX: "水平",
    shakeY: "垂直",
    shakeRandom: "随机",
    emphasisHint: "仅工艺演示播放。监控、减少运动或多处强调时显示固定标记。",

    traceHint: "在工艺展示画布中每 2 秒描绘一次。流光长度为 0 时逐段描绘。",
    flowStyle: "流动样式",
    dash: "虚线",
    arrows: "箭头",
    particles: "粒子",
    flowPulse: "脉冲",
    glow: "光点与渐变流光",
    color: "颜色",
    width: "线宽 (px)",
    spacing: "间距 (px)",
    start: "起点 (%)",
    progress: "进度 (%)",
    length: "流光长度 (%)",
    bindMotion: "前往数据页绑定设备",
    resetPivot: "恢复默认轴心",
    localPivot: "局部坐标",
    dragPivot: "试播时拖动画布上的橙色轴心，可移至边界外。",
    tower: "冷却塔运行 · 风机",
    restoreTower: "恢复冷却塔默认值",
    frameFailed: "帧加载失败",
    frameSize: "帧尺寸不符",
    coverBudget: "封面缓存超过 64 MiB",
    coverFailed: "图片加载失败",
    frameBudget: "帧缓存超过 64 MiB",
    bitmapFailed: "图片分层不可用",
    bitmapRotation: "风机叶片旋转",
    svgRotation: "SVG 部件旋转",
    restorePart: "恢复部件默认值",
    restoreSvg: "恢复部件默认值",
    pump: "水泵运行 · 叶轮",
    marker: "运行标记",
    restorePump: "恢复水泵默认值",
    missingPart: "没有匹配的独立叶轮，可用运行标记。",
    noMotion: "没有适用的动效",
    advanced: "高级播放设置",
    styles: "状态样式",
    addStyle: "添加状态样式",
    name: "名称",
    priority: "优先级",
    propertyId: "当前设备字段 ID",
    condition: "条件",
    equals: "等于",
    range: "闭区间",
    colorMode: "表现",
    solid: "色标",
    gradient: "渐变",
    alternating: "交替",
    second: "第二色",
    fill: "填充",
    stroke: "描边",
    strokeWidth: "描边宽度",
    visible: "显隐",
    inherit: "沿用设计",
    show: "显示",
    hide: "隐藏",
    up: "上移",
    down: "下移",
    remove: "删除",
    won: "胜出",
    priorityReason: "优先级更高",
    order: "同级靠前",

    disabled: "未启用",
    invalidStyles: "请检查名称、字段、整数优先级、区间和样式数值",
    styleHelp: "同级靠前者优先。条件和模拟值支持数字、布尔和文本，数字字符串请加双引号。",
    unboundStyle: "未绑定设备，应用时将禁用规则",
    solo: "试播此条",
    styleEnabled: "启用",

    deleteTransform: "删除动效",
    enableTransform: "启用动效",
    kind: "示意动效",
    target: "作用范围",
    body: "主体",
    whole: "整体（含测点）",
    scale: "缩放",
    move: "位移",
    opacity: "透明度",
    breathe: "呼吸",
    turn: "旋转",
    degrees: "旋转角度 (°)",
    composition: "合成方式",
    add: "相加",
    multiply: "相乘",
    replace: "替换",
    effectList: "动效列表",
    newEffect: "追加动效",
    periodMs: "完整周期 (ms)",
    space: "坐标方式",
    relative: "相对位移",
    absolute: "画布绝对坐标",
    fromX: "起点 X",
    fromY: "起点 Y",
    toX: "终点 X",
    toY: "终点 Y",
    linked: "等比",
    x: "横向倍率",
    y: "纵向倍率",
    pivotX: "基准 X (%)",
    pivotY: "基准 Y (%)",
    min: "透明度下限",
    max: "透明度上限",
    invalidTransform: "周期至少 1 ms，倍率非负，透明度满足 0 ≤ 下限 ≤ 上限 ≤ 1。",
    speedUnit: "速度单位",
    perMinute: "转/分钟",
    rps: "圈/秒",
    seconds: "秒/圈",
    speed: "示意转速",
    period: "每圈时长",
    timingMode: "播放设置",
    simple: "默认循环",
    custom: "自定义",
    repeat: "播放次数",
    once: "单次",
    count: "指定次数",
    forever: "无限",
    iterations: "次数",
    alternate: "往返",
    yes: "是",
    no: "否",
    delayMs: "开始延迟 (ms)",
    intervalMs: "循环间隔 (ms)",
    initialPercent: "初始进度 (%)",
    rate: "规则倍率",
    finish: "自然结束",
    stop: "主动停止",
    hold: "保持当前角度",
    reset: "复位",
    decelerate: "减速",
    cycle: "完成当前圈",
    position: "指定位置",
    transition: "过渡到终态",
    stopPercent: "停止位置 (%)",
    stopMs: "停止时长 (ms)",
    retrigger: "重复触发",
    restart: "重启",
    ignore: "忽略重复",
    easing: "缓动曲线",
    uniform: "线性",
    easeIn: "缓入",
    easeOut: "缓出",
    easeInOut: "缓入缓出",
    sine: "正弦",
    quadratic: "二次幂",
    cubic: "三次幂",
    quartic: "四次幂",
    exponential: "指数",
    steps: "阶梯（10 级）",
    stopRotation: "停止",
    triggerRotation: "再次触发",
    invalidTiming: "检查转速和时间。倍率、时长和次数须为正数，次数须为整数，进度限 0–100%。",
    rotation: "旋转",
    independentCondition: "独立条件来源",
    independentFeedback: "独立运行条件",
    independentParameter: "独立参数来源",
    rotationTarget: "控制参数",
    rpm: "连续转速 (rpm)",
    angle: "绝对角度 (°)",
    piecewise: "分段",
    curve: "控制点曲线",
    directionSource: "方向来源（负值逆时针，其余顺时针）",
    directionSample: "方向模拟值",
    stepRows: "起点,终点,输出（左闭右开，末段含终点）",
    pointRows: "输入,输出（用 ; 分隔，按输入递增）",
    incomplete: "分支未完成",
    badBoundary: "边界必须递增",
    overlap: "区间重叠",
    gap: "区间遗漏",
    repairMapping: "待修复",
    reversed: "反向输出",
    checkUnit: "请核对输入与输出单位",
    parameterSource: "数值来源",
    constant: "常量",
    direct: "直接绑定",
    linear: "线性量程",
    parameterField: "当前设备数值",
    inputStart: "输入起点",
    inputEnd: "输入终点",
    outputStart: "输出起点",
    outputEnd: "输出终点",
    follow: "跟随方式",
    instant: "即时",
    smooth: "线性平滑",
    followMs: "过渡时长 (ms)",
    numericSample: "模拟数值",
    invalidDuration: "过渡时长须大于 0 ms",
    invalidNumber: "请填写有限数值，检查量程",
    chooseNumeric: "请绑定设备并选择数值字段",
    zeroSpan: "输入终点不能等于起点，会导致除零",
    ungated: "无需运行条件",
    simulated: "模拟",
    liveSource: "实时来源",
    measured: "实测",
    illustrated: "示意",
    flowForward: "正向",
    flowReverse: "反向",
    flowStill: "停止",
    clamped: "越界已限位",
    wrongType: "类型错误，需有限数值",
    ambiguous: "来源不明",
    expired: "未知 · 数据过期",
    bad: "未知 · 数据质量异常",
    authPaused: "认证暂停",
    missingDevice: "缺少设备",
    missingField: "缺少字段",
    conditionGroups: "组合条件",
    conditionLocale: "zh",
    conditionUnknown: "条件未知",
    waiting: "等待首包",
    empty: "未知 · 空值",
    interrupted: "未知 · 通信中断",
    running: "运行",
    mechanical: "机械动效",
    swing: "摆臂",
    belt: "输送带",
    compressor: "空压机",
    dryer: "冷干机",
    runProperty: "运行字段",
    loadPropertyId: "加载字段",
    faultPropertyId: "故障字段",
    speedPropertyId: "速度字段（可选）",
    baseAngle: "基准角 (°)",
    amplitude: "摆幅 (±°)",
    beltSpeed: "带速 (px/s)",
    verticalAxis: "纵向",
    dotTexture: "圆点纹理",
    mechanicalApply: "应用机械动效",
    mechanicalPending: "绑定设备并填写反馈字段后可应用",

    loadedState: "加载",
    unloadedState: "卸载",
    loadUnknown: "负载未知",
    noFault: "无故障",
    faultUnknown: "故障未知",
    speedUnknown: "速度未知",

    offline: "离线",
    stopped: "停机",
    unmatched: "未匹配",
  },
  en: {
    fallback: "Fallback",
    fallbackStop: "Stop playback",
    restoreDesign: "Restore design",
    holdLast: "Hold last",
    substitute: "Substitute",
    typeMismatch: "Type mismatch",
    defaultPolicy: "Default",
    feedbackInput: "Run feedback",
    parameterInput: "Numeric parameter",
    fault: "Fault",
    maintenance: "Maintenance",
    load: "Load",
    lamp: "Lamp",
    signalIcon: "Icon glyph",
    stateImage: "Image material ID",
    signalText: "Status text",
    panelVisible: "Panel lights",
    loadPercent: "Show load (%)",
    deviceStates: "Chiller states",
    signalStates: "Device states",
    powerOn: "Power on",
    powerOff: "Power off",
    abnormal: "Abnormal",
    hotPath: "Hot path",
    coldPath: "Cold path",
    restoreStates: "Restore default states",
    imageFailed: "State image failed",
    unknownSignal: "Unknown signal",
    restoreValve: "Restore valve defaults",
    valvePercent: "Control valve · Opening",
    valveLimits: "Switch valve · Limits",
    closedField: "Closed limit (optional)",
    opening: "Opening (%)",
    closedAngle: "Closed angle (°)",
    openAngle: "Open angle (°)",
    invalidValve: "Use distinct switches and distinct endpoint angles",
    pendingValve: "Simulation only. Saved disabled until a device and feedback field are selected.",
    conflict: "Conflicting limits",
    openLimit: "Fully open",
    closedLimit: "Fully closed",
    invalidLimit: "Invalid · Expected a boolean limit",
    unconfirmed: "Position unconfirmed",
    missingValve: "Valve handle version mismatch",
    leaveTransform: "Save changes to the current transform?",
    inspectRules: "Inspect rules",
    customEffect: "Custom effect",
    missingEffect: "Version unavailable",
    wrongTarget: "Unsupported target",
    invalidEffect: "Invalid parameters",
    waitingEffect: "Waiting for data",
    failedEffect: "Effect failed",
    bindEffect: "Bind property",
    applyEffect: "Apply effect",
    removeEffect: "Remove effect",
    addMotion: "Add motion",
    searchMotion: "Search motion",
    recommended: "Recommended",
    individual: "Effects",
    blank: "Blank condition",
    indicator: "Running indicator",
    pulse: "Breathing emphasis",
    flow: "Pipe flow",
    meterPrefix: "Override prefix",
    meterColor: "Color (#RRGGBB)",
    meterSize: "Size (8–128)",
    meterPoint: "Measurement text",
    meterNone: "None",
    meterBold: "Bold",
    meterRoll: "Number transition (ms, 0 for instant)",
    meterMissing: "Point removed. Undo or select another point",
    meterHint:
      "Leave overrides blank to keep point formatting. Add temperature and humidity separately.",
    meter: "Meter needle",
    meterStart: "Start (°)",
    meterEnd: "End (°)",
    meterPrecision: "Decimals",
    meterDuration: "Needle (ms)",
    meterLoad: "Load",
    meterLimit: "Out of range",
    rangeFill: "Level and progress",
    level: "Level",
    volume: "Volume ratio (illustrative)",
    pressure: "Pressure",
    horizontal: "Horizontal progress",
    vertical: "Vertical progress",
    ring: "Ring progress",
    segmented: "Segmented progress",
    fillMin: "Range minimum",
    fillMax: "Range maximum",
    fillUnit: "Unit",
    waveHeight: "Amplitude (%)",
    clipWave: "Liquid",
    clipGlass: "Glass",
    clipTicks: "Ticks",
    clipNone: "No mask",
    clipRect: "Rectangle",
    clipCircle: "Circle",
    clipPolygon: "Polygon",
    clipPath: "SVG path",
    clipPart: "Part",
    clipBox: "x y width height",
    clipRadius: "cx cy radius (% of short side)",
    clipPoints: "x y pairs",
    clipSource: "Source",
    clipTitle: "Local masks · 0–100",
    clipHide: "Hide",
    clipError: "Check mask",
    waveSpeed: "Frequency (Hz)",
    fillApply: "Apply range",
    fillPreview: "Simulate",
    fillStop: "Stop simulation",
    fillPending: "Bind a device and enter a numeric property to apply",
    trace: "Outline trace",
    alarmNew: "Alarm · unacknowledged",
    alarmActive: "Alarm · acknowledged, active",
    emphasis: "Local emphasis",
    emphasisOff: "Off",
    localGlow: "Glow",
    glowMarker: "Marker",
    glowBody: "Body",
    glowOutline: "Outline",
    blink: "Blink",
    shake: "Shake",
    frequency: "Frequency (Hz)",
    cycles: "Cycles",
    glowRadius: "Glow radius",
    intensity: "Intensity",
    shakeAmplitude: "Amplitude",
    blinkVisibility: "Visibility",
    blinkColor: "Color change",
    shakeX: "Horizontal",
    shakeY: "Vertical",
    shakeRandom: "Random",
    emphasisHint:
      "Only process scenes animate. Monitoring, reduced motion or multiple effects use fixed markers.",

    traceHint: "Traces every 2 s on process canvases. Set trail to 0 for a progressive stroke.",
    flowStyle: "Flow style",
    dash: "Dashes",
    arrows: "Arrows",
    particles: "Particles",
    flowPulse: "Pulses",
    glow: "Light dots with gradient trails",
    color: "Color",
    width: "Width (px)",
    spacing: "Spacing (px)",
    start: "Start (%)",
    progress: "Progress (%)",
    length: "Trail (%)",
    bindMotion: "Bind a device in Data",
    resetPivot: "Reset pivot",
    localPivot: "Local coordinates",
    dragPivot: "During preview, drag the orange pivot on the canvas, even outside the image.",
    tower: "Cooling tower · Fan",
    restoreTower: "Restore cooling tower defaults",
    frameFailed: "Frame unavailable",
    frameSize: "Frame size mismatch",
    coverBudget: "Cover cache exceeds 64 MiB",
    coverFailed: "Image unavailable",
    frameBudget: "Frame cache exceeds 64 MiB",
    bitmapFailed: "Image layers unavailable",
    bitmapRotation: "Rotate fan blades",
    svgRotation: "Rotate SVG part",
    restorePart: "Restore part defaults",
    restoreSvg: "Restore part defaults",
    pump: "Pump running · Impeller",
    marker: "Running marker",
    restorePump: "Restore pump defaults",
    missingPart: "No matching impeller. Use a running marker.",
    noMotion: "No applicable motion",
    advanced: "Advanced playback",
    styles: "State styles",
    addStyle: "Add style rule",
    name: "Name",
    priority: "Priority",
    propertyId: "Device field ID",
    condition: "Condition",
    equals: "Equals",
    range: "Inclusive range",
    colorMode: "Color mode",
    solid: "Solid",
    gradient: "Gradient",
    alternating: "Alternating",
    second: "Second color",
    fill: "Fill",
    stroke: "Stroke",
    strokeWidth: "Stroke width",
    visible: "Visibility",
    inherit: "Use design",
    show: "Show",
    hide: "Hide",
    up: "Move up",
    down: "Move down",
    remove: "Delete",
    won: "Wins",
    priorityReason: "Higher priority",
    order: "Earlier in list",

    disabled: "Disabled",
    invalidStyles: "Check name, field, integer priority, range and style values",
    styleHelp:
      "First wins ties. Conditions and samples accept numbers, booleans and text. Quote numeric strings.",
    unboundStyle: "Bind a device to enable saved rules",
    solo: "Play this rule",
    styleEnabled: "Enabled",

    deleteTransform: "Delete effect",
    enableTransform: "Enable effect",
    kind: "Illustrative effect",
    target: "Target",
    body: "Body",
    whole: "Whole (with readings)",
    scale: "Scale",
    move: "Move",
    opacity: "Opacity",
    breathe: "Breathe",
    turn: "Rotate",
    degrees: "Degrees (°)",
    composition: "Composition",
    add: "Add",
    multiply: "Multiply",
    replace: "Replace",
    effectList: "Effects",
    newEffect: "Add effect",
    periodMs: "Full cycle (ms)",
    space: "Coordinates",
    relative: "Relative offset",
    absolute: "Absolute canvas position",
    fromX: "Start X",
    fromY: "Start Y",
    toX: "End X",
    toY: "End Y",
    linked: "Uniform scale",
    x: "Horizontal factor",
    y: "Vertical factor",
    pivotX: "Anchor X (%)",
    pivotY: "Anchor Y (%)",
    min: "Minimum opacity",
    max: "Maximum opacity",
    invalidTransform: "Use at least 1 ms, nonnegative factors and 0 ≤ minimum ≤ maximum ≤ 1.",
    speedUnit: "Speed unit",
    perMinute: "rpm",
    rps: "Turns/s",
    seconds: "Seconds/turn",
    speed: "Illustrative speed",
    period: "Turn duration",
    timingMode: "Playback",
    simple: "Default loop",
    custom: "Custom",
    repeat: "Repeat",
    once: "Once",
    count: "Set count",
    forever: "Forever",
    iterations: "Turns",
    alternate: "Alternate",
    yes: "Yes",
    no: "No",
    delayMs: "Delay (ms)",
    intervalMs: "Gap (ms)",
    initialPercent: "Start (%)",
    rate: "Speed factor",
    finish: "On completion",
    stop: "On stop",
    hold: "Hold angle",
    reset: "Reset",
    decelerate: "Coast",
    cycle: "Finish turn",
    position: "Set position",
    transition: "Ease to end",
    stopPercent: "Stop at (%)",
    stopMs: "Stop time (ms)",
    retrigger: "Retrigger",
    restart: "Restart",
    ignore: "Ignore repeats",
    easing: "Easing",
    uniform: "Linear",
    easeIn: "Ease in",
    easeOut: "Ease out",
    easeInOut: "Ease in-out",
    sine: "Sine",
    quadratic: "Quadratic",
    cubic: "Cubic",
    quartic: "Quartic",
    exponential: "Exponential",
    steps: "Steps (10)",
    stopRotation: "Stop",
    triggerRotation: "Trigger again",
    invalidTiming:
      "Check speed and timing. Use a positive rate, duration and whole count. Progress must be 0–100%.",
    rotation: "Rotation",
    independentCondition: "Independent condition source",
    independentFeedback: "Independent run condition",
    independentParameter: "Independent parameter source",
    rotationTarget: "Parameter",
    rpm: "Speed (rpm)",
    angle: "Absolute angle (°)",
    piecewise: "Steps",
    curve: "Control points",
    directionSource: "Direction source (negative ↺, otherwise ↻)",
    directionSample: "Direction sample",
    stepRows: "Start,end,output (end excluded except last)",
    pointRows: "Input,output (separate with ; in ascending input order)",
    incomplete: "Incomplete branch",
    badBoundary: "Boundaries must increase",
    overlap: "Overlapping ranges",
    gap: "Gap between ranges",
    repairMapping: "Needs repair",
    reversed: "Reversed output",
    checkUnit: "Check input and output units",
    parameterSource: "Value source",
    constant: "Constant",
    direct: "Direct binding",
    linear: "Linear range",
    parameterField: "Device number",
    inputStart: "Input start",
    inputEnd: "Input end",
    outputStart: "Output start",
    outputEnd: "Output end",
    follow: "Follow",
    instant: "Instant",
    smooth: "Linear transition",
    followMs: "Duration (ms)",
    numericSample: "Simulated value",
    invalidDuration: "Duration must exceed 0 ms",
    invalidNumber: "Enter finite values and check the range",
    chooseNumeric: "Bind a device and select a numeric field",
    zeroSpan: "Input end must differ from start to avoid division by zero",
    ungated: "No run condition",
    simulated: "Simulated",
    liveSource: "Live source",
    measured: "Measured",
    illustrated: "Illustrative",
    flowForward: "Forward",
    flowReverse: "Reverse",
    flowStill: "Stopped",
    clamped: "Out of range · Clamped",
    wrongType: "Expected a finite number",
    ambiguous: "Ambiguous source",
    expired: "Unknown · Data expired",
    bad: "Unknown · Bad quality",
    authPaused: "Authentication paused",
    missingDevice: "Missing device",
    missingField: "Missing field",
    conditionGroups: "Condition groups",
    conditionLocale: "en",
    conditionUnknown: "Condition unknown",
    waiting: "Waiting for data",
    empty: "Unknown · Null value",
    interrupted: "Unknown · Connection lost",
    running: "Running",
    mechanical: "Mechanical motion",
    swing: "Swing arm",
    belt: "Conveyor belt",
    compressor: "Air compressor",
    dryer: "Air dryer",
    runProperty: "Run property",
    loadPropertyId: "Load property",
    faultPropertyId: "Fault property",
    speedPropertyId: "Speed property (optional)",
    baseAngle: "Base angle (°)",
    amplitude: "Amplitude (±°)",
    beltSpeed: "Belt speed (px/s)",
    verticalAxis: "Vertical axis",
    dotTexture: "Dot texture",
    mechanicalApply: "Apply motion",
    mechanicalPending: "Bind a device and enter feedback properties to apply",

    loadedState: "Loaded",
    unloadedState: "Unloaded",
    loadUnknown: "Load unknown",
    noFault: "No fault",
    faultUnknown: "Fault unknown",
    speedUnknown: "Speed unknown",

    offline: "Offline",
    stopped: "Stopped",
    unmatched: "Unmatched",
  },
};

export function evaluateRotationFeedback(
  feedback: RotationFeedback,
  value: BindingRuntimeValue | undefined,
) {
  if (value === undefined) return "waiting";
  if (value === null) return "empty";
  if (value === feedback.running) return "running";
  if (value === feedback.offline) return "offline";
  if (typeof value === "boolean" && typeof feedback.running === "boolean") return "stopped";
  return "unmatched";
}

function inputFailure(
  rule: RotationRule,
  slot: "feedback" | "parameter",
  raw: BindingRuntimeValue | undefined,
  issue?: FeedbackIssues[string],
): FallbackReason | undefined {
  if (issue)
    return issue === "missingDevice" || issue === "missingField" || issue === "expired"
      ? issue
      : undefined;
  if (raw === undefined) return;
  if (raw === null) return "empty";
  if (slot === "parameter")
    return typeof raw === "number" && Number.isFinite(raw) ? undefined : "wrongType";
  if (!rule.feedback) return;
  if (typeof raw !== typeof rule.feedback.running) return "wrongType";
  return evaluateRotationFeedback(rule.feedback, raw) === "unmatched" ? "unmatched" : undefined;
}

/** Waiting, transport failures and unsafe quality never imply a missing field. */
export function resolveRotationInput(
  rule: RotationRule,
  slot: "feedback" | "parameter",
  raw: BindingRuntimeValue | undefined,
  issue?: FeedbackIssues[string],
) {
  const reason = inputFailure(rule, slot, raw, issue);
  const action = reason ? rule.fallback?.[slot]?.[reason] : undefined;
  const effective =
    typeof action === "object" ? action.substitute : reason || issue ? undefined : raw;
  return { reason, action, effective };
}

export function evaluateRotationParameter(parameter: RotationParameter, raw?: BindingRuntimeValue) {
  if (parameter.source === "constant") return { value: parameter.value, clamped: false };
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  if (parameter.source === "direct") return { raw, value: raw, clamped: false };
  if (parameter.source !== "linear") return evaluateTable(parameter, raw);
  const { inputStart, inputEnd, outputStart, outputEnd } = parameter;
  const span = inputEnd - inputStart;
  if (!span || !Number.isFinite(span)) return null;
  const ratio = (raw - inputStart) / span;
  const value =
    ratio <= 0
      ? outputStart
      : ratio >= 1
        ? outputEnd
        : outputStart + (outputEnd - outputStart) * ratio;
  return Number.isFinite(value) ? { raw, value, clamped: ratio < 0 || ratio > 1 } : null;
}

export function valveLimit(
  open: BindingRuntimeValue | undefined,
  closed: BindingRuntimeValue | undefined,
  paired: boolean,
) {
  if (open === undefined || (paired && closed === undefined)) return "waiting";
  if (open === null || (paired && closed === null)) return "empty";
  if (typeof open !== "boolean" || (paired && typeof closed !== "boolean")) return "invalidLimit";
  if (open && paired && closed) return "conflict";
  if (open) return "openLimit";
  if (paired && closed) return "closedLimit";
  return "unconfirmed";
}

function phaseDelta(rpm: number, seconds: number) {
  const rpmSeconds = seconds * rpm;
  // For extreme finite readings reduce the elapsed time before multiplying.
  if (!Number.isFinite(rpmSeconds)) return (seconds % (60 / rpm)) * rpm * 6;
  return (rpmSeconds % 60) * 6;
}

export function rotationDegrees(rule: DeepReadonly<RotationRule>, seconds: number) {
  if (rule.timing) return rotationSample(rule, seconds * 1000 * rule.timing.rate).degrees;
  const angle = phaseDelta(rule.rpm, seconds);
  return angle && rule.direction === "counterclockwise" ? -angle : angle;
}

export function mapDirection(
  input: import("../types/schema").DirectionInput,
  raw?: BindingRuntimeValue,
) {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  const result =
    input.source === "direct"
      ? { raw, value: raw, clamped: false }
      : evaluateTable({ source: input.source, points: input.points }, raw);
  if (!result) return null;
  const direction: RotationRule["direction"] = result.value < 0 ? "counterclockwise" : "clockwise";
  return { ...result, direction };
}

/** Local rotation relative to the design transform, in seconds of active playback. */
export function evaluateRotation(
  canvas: DeepReadonly<CanvasConfig>,
  node: DeepReadonly<NodeInstance>,
  seconds: number,
  value?: BindingRuntimeValue,
  numericValue?: BindingRuntimeValue,
  directionValue?: BindingRuntimeValue,
) {
  let rule = node.motion?.rotation;
  const mappedDirection = rule?.directionInput && mapDirection(rule.directionInput, directionValue);
  if (mappedDirection === null) return null;
  if (rule && mappedDirection) rule = { ...rule, direction: mappedDirection.direction };
  if (
    rule?.parameterPending ||
    (rule?.conditions
      ? value !== true
      : rule?.feedback
        ? evaluateRotationFeedback(rule.feedback, value) !== "running"
        : !rule?.directionInput &&
          !rotationProperty(rule) &&
          !allowsIllustration(canvas.motion?.purpose)) ||
    (rule?.target ? rule.target.kind === "marker" : node.type !== "rect") ||
    !node.visual.visible ||
    !rule?.enabled
  )
    return null;
  if (rule.target?.kind === "valve" && rule.target.mode === "limits") {
    const openLimit = numericValue,
      closedLimit = value;
    const limit = valveLimit(openLimit, closedLimit, !!rule.target.closedPropertyId);
    if (limit !== "openLimit" && limit !== "closedLimit") return null;
    numericValue = limit === "openLimit" ? 100 : 0;
  }
  const parameter = rule.parameter && evaluateRotationParameter(rule.parameter, numericValue);
  if (parameter === null) return null;
  const degrees =
    rule.parameter?.target === "angle" && parameter
      ? parameter.value
      : rotationDegrees(parameter ? { ...rule, rpm: parameter.value } : rule, seconds);
  if (!Number.isFinite(degrees)) return null;
  return {
    ...(mappedDirection ? { mappedDirection } : {}),
    ...(parameter ? { parameter } : {}),
    degrees,
    pivotX: (node.visual.width * rule.pivotX) / 100,
    pivotY: (node.visual.height * rule.pivotY) / 100,
  };
}

/** Per-playback state. Only the latest destination and the visible value are retained. */
export interface RotationState {
  angle: boolean;
  degrees: number;
  current: number;
  goal: number;
  remaining: number;
  smooth?: { from: number; duration: number };
}

export function retargetRotation(
  rule: RotationRule,
  value: number,
  previous?: RotationState,
): RotationState {
  const angle = rule.parameter?.target === "angle";
  const goal = angle || rule.direction === "clockwise" ? value : -value;
  const duration =
    rule.parameter && rule.parameter.source !== "constant" ? rule.parameter.followMs / 1000 : 0;
  const start = previous?.angle === angle ? previous : undefined;
  const remaining =
    !start || start.current === goal || !duration
      ? 0
      : start.goal === goal
        ? start.remaining
        : duration;
  const current = remaining && start ? start.current : goal;
  const smooth =
    remaining &&
    rule.parameter &&
    rule.parameter.source !== "constant" &&
    rule.parameter.followEasing
      ? start?.goal === goal && start.smooth?.duration === duration
        ? start.smooth
        : { from: current, duration: remaining }
      : undefined;
  return {
    smooth,
    angle,
    current,
    goal,
    remaining,
    degrees: angle ? current : (start?.degrees ?? 0),
  };
}

export function advanceRotation(state: RotationState, seconds: number) {
  const before = state.current;
  const ramp = Math.min(seconds, state.remaining);
  let average = before;
  if (ramp && state.smooth) {
    const { from, duration } = state.smooth;
    const a = 1 - state.remaining / duration;
    state.remaining -= ramp;
    const b = 1 - state.remaining / duration;
    const t = easeRotation("easeInOut", b);
    state.current = from * (1 - t) + state.goal * t;
    // Average of smoothstep on [a,b], using its cubic integral without dividing by a tiny frame interval.
    const weight = a * a + a * b + b * b - ((a + b) * (a * a + b * b)) / 2;
    average = from * (1 - weight) + state.goal * weight;
  } else if (ramp) {
    const t = ramp / state.remaining;
    state.current = t === 1 ? state.goal : before * (1 - t) + state.goal * t;
    state.remaining -= ramp;
    average = before / 2 + state.current / 2;
  }
  if (state.angle) state.degrees = state.current;
  else {
    // Integrate the ramp and any constant-speed tail in the same frame.
    const transition = phaseDelta(average, ramp);
    const steady = phaseDelta(state.current, seconds - ramp);
    state.degrees = (state.degrees + transition + steady) % 360;
  }
}
