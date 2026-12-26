import type { DeepReadonly } from "../commands/types";
import { hasMotionPart, resolveImpeller } from "../materials/svgImport";
import {
  allowsIllustration,
  DEFAULT_ROTATION_TIMING,
  motionInputs,
  supportsDeviceStates,
  transformModes,
  type BodyTransform,
  type CanvasPurpose,
  type EditorDocument,
  type Emphasis,
  type InputFallback,
  type MaterialItem,
  type Mechanical,
  type MotionDevice,
  type NodeInstance,
  type PathStyle,
  type PathTrace,
  type PathTravel,
  type RangeFill,
  type RotationRule,
  type RotationTiming,
  type StyleRule,
  type TransformEffect,
} from "../types/schema";
import { transformEffects } from "./bodyTransform";
import { leaves } from "./conditions";
import { effectKey, motionEffects, resolveEffect, type CustomEffect } from "./customEffect";
import type { MotionReport } from "./motionDiagnostics";
import type { MotionEventRule } from "./motionEvents";
import { rotorLabels } from "./motionPicker";
import { ROTATION_FEEDBACK_LABELS } from "./rotation";
import { canPreviewRotation } from "./rotationDraft";

export type MotionViewLocale = "zh" | "en" | "zh-CN" | "en-US";
export type NormalizedMotionLocale = "zh" | "en";

export type MotionHealthStatus = "live" | "simulated" | "pending" | "error" | "disabled";

export type MotionRuleSlot = keyof NonNullable<NodeInstance["motion"]> | "flow";

export type MotionStatusReasonCode =
  | "ok_live"
  | "ok_simulated"
  | "ok_illustrative"
  | "purpose_blocks_illustration"
  | "disabled"
  | "missing_device_binding"
  | "missing_field"
  | "missing_running_value"
  | "parameter_pending"
  | "flow_pending"
  | "broken_connection"
  | "missing_part"
  | "missing_path"
  | "broken_event_source"
  | "missing_meter_point"
  | "unregistered_custom_effect"
  | "wrong_custom_target"
  | "invalid_custom_effect"
  | "runtime_degraded";

export const MOTION_HEALTH_STATUS_PRIORITY: Readonly<Record<MotionHealthStatus, number>> =
  Object.freeze({
    error: 5,
    pending: 4,
    disabled: 3,
    simulated: 2,
    live: 1,
  });

export type NodeMotionMaterialLike = Pick<
  MaterialItem,
  "type" | "impeller" | "valveHandle" | "svgStaticOnly"
> &
  Partial<Pick<MaterialItem, "defaultVisual">>;

export interface NodeMotionViewContext {
  document?: DeepReadonly<Pick<EditorDocument, "canvas" | "dataSources" | "nodes">>;
  bindings?: DeepReadonly<EditorDocument["dataSources"]["bindings"]>;
  connections?: DeepReadonly<EditorDocument["dataSources"]["connections"]>;
  nodes?: readonly DeepReadonly<NodeInstance>[];
  canvasPurpose?: CanvasPurpose;
  materials?: readonly NodeMotionMaterialLike[];
  report?: MotionReport;
  locale?: MotionViewLocale;
}

export interface NodeStyleRuleSummary {
  id: string;
  ruleId: string;
  sourceIndex: number;
  slot: "styles";
  kind: "styles";
  title: string;
  priority: number;
  enabled: boolean;
  conditionSummary: string;
  driveSummary: string;
  colorPreview: string | null;
  secondaryColor: string | null;
  status: MotionHealthStatus;
  statusReasonCode: MotionStatusReasonCode;
  statusReason: string;
  canToggle: boolean;
  supportsToggle: true;
  canPreview: boolean;
  advancedCount: number;
}

export interface NodeStyleGroupSummary {
  entryType: "style-group";
  id: "styles";
  slot: "styles";
  kind: "styles";
  title: string;
  count: number;
  enabledCount: number;
  driveSummary: string;
  status: MotionHealthStatus;
  statusReasonCode: MotionStatusReasonCode;
  statusReason: string;
  canToggle: boolean;
  supportsToggle: true;
  canPreview: boolean;
  advancedCount: number;
  rules: readonly NodeStyleRuleSummary[];
}

export interface NodeMotionItemSummary {
  entryType: "item";
  id: string;
  slot: Exclude<MotionRuleSlot, "styles">;
  kind: Exclude<MotionRuleSlot, "styles">;
  subKind?: string;
  ruleId?: string;
  ruleIndex?: number;
  title: string;
  driveSummary: string;
  enabled: boolean;
  status: MotionHealthStatus;
  statusReasonCode: MotionStatusReasonCode;
  statusReason: string;
  canToggle: boolean;
  supportsToggle: boolean;
  canPreview: boolean;
  advancedCount: number;
  colorPreview?: string | null;
}

export type NodeMotionEntry = NodeStyleGroupSummary | NodeMotionItemSummary;

export type NodeMotionGuidanceCode =
  | "missing_device_binding"
  | "missing_field_config"
  | "illustration_blocked_by_purpose"
  | "broken_connection_ref"
  | "missing_motion_part"
  | "broken_path_ref"
  | "broken_event_source"
  | "missing_meter_point"
  | "unregistered_custom_effect"
  | "invalid_custom_effect"
  | "runtime_degraded";

export type NodeMotionGuidanceAction =
  | "bind_device"
  | "use_independent_source"
  | "configure_field"
  | "switch_canvas_purpose"
  | "repair_reference"
  | "repair_part"
  | "remove_or_register_custom";

export interface NodeMotionGuidanceItem {
  code: NodeMotionGuidanceCode;
  severity: "error" | "warning" | "info";
  title: string;
  message: string;
  ruleIds: readonly string[];
  actions: readonly NodeMotionGuidanceAction[];
}

export interface NodeMotionHealth {
  status: MotionHealthStatus | "empty";
  hasError: boolean;
  hasPending: boolean;
  missingDeviceBinding: boolean;
  illustrationBlockedByPurpose: boolean;
  hasBrokenReference: boolean;
  hasUnregisteredCustomEffect: boolean;
  canvasPurpose: CanvasPurpose;
  allowsIllustration: boolean;
  counts: {
    total: number;
    live: number;
    simulated: number;
    pending: number;
    error: number;
    disabled: number;
  };
  guidance: readonly NodeMotionGuidanceItem[];
}

export interface NodeMotionSummary {
  nodeId: string;
  nodeType: string;
  hasMotion: boolean;
  totalCount: number;
  entries: readonly NodeMotionEntry[];
  styleGroup: NodeStyleGroupSummary | null;
  items: readonly NodeMotionItemSummary[];
  health: NodeMotionHealth;
}

export function normalizeMotionLocale(locale?: MotionViewLocale): NormalizedMotionLocale {
  return locale?.toLowerCase().startsWith("en") ? "en" : "zh";
}

export function hasNodeFlowConfig(
  geometryData?: DeepReadonly<NodeInstance["geometryData"]>,
): boolean {
  if (!geometryData) return false;
  return (
    geometryData.flowEnabled !== undefined ||
    geometryData.flowPending === true ||
    geometryData.flowBinding !== undefined ||
    geometryData.flowSpeedBinding !== undefined ||
    geometryData.flowStyle !== undefined ||
    geometryData.signedFlow !== undefined
  );
}

const EVENT_LABELS: Record<NormalizedMotionLocale, Record<MotionEventRule["event"], string>> = {
  zh: {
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
  en: {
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
};

const STATUS_REASON_TEXT: Record<NormalizedMotionLocale, Record<MotionStatusReasonCode, string>> = {
  zh: {
    ok_live: "实时数据驱动",
    ok_simulated: "模拟上下文运行",
    ok_illustrative: "示意播放",
    purpose_blocks_illustration: "当前画布用途禁止示意播放",
    disabled: "已停用",
    missing_device_binding: "节点未绑定设备",
    missing_field: "缺少数据字段配置",
    missing_running_value: "缺少运行匹配值",
    parameter_pending: "数值参数待重新绑定",
    flow_pending: "待配置管道数据源",
    broken_connection: "引用的数据源连接不存在",
    missing_part: "缺少匹配的动效部件或版本不符",
    missing_path: "引用的参照路径不存在",
    broken_event_source: "引用的事件来源对象或规则不存在",
    missing_meter_point: "关联的测点文本已被删除",
    unregistered_custom_effect: "未注册该版本的自定义效果",
    wrong_custom_target: "当前图元类型不支持此自定义效果",
    invalid_custom_effect: "自定义效果参数不完整或超出范围",
    runtime_degraded: "运行诊断异常或数据降级",
  },
  en: {
    ok_live: "Driven by live telemetry",
    ok_simulated: "Running in simulation context",
    ok_illustrative: "Illustrative playback",
    purpose_blocks_illustration: "Illustrative playback is blocked by canvas purpose",
    disabled: "Disabled",
    missing_device_binding: "Node has no bound device",
    missing_field: "Data field not configured",
    missing_running_value: "Running match value not configured",
    parameter_pending: "Numeric parameter needs rebinding",
    flow_pending: "Pipe flow data source pending",
    broken_connection: "Referenced data connection is missing",
    missing_part: "Matching motion part is missing or version mismatched",
    missing_path: "Referenced path node is missing",
    broken_event_source: "Referenced event source node or rule is missing",
    missing_meter_point: "Linked measurement text binding was removed",
    unregistered_custom_effect: "Custom effect version is not registered",
    wrong_custom_target: "Custom effect does not support this node type",
    invalid_custom_effect: "Custom effect parameters are invalid",
    runtime_degraded: "Runtime diagnostics degraded",
  },
};

function hasConnection(
  connections: DeepReadonly<EditorDocument["dataSources"]["connections"]> | undefined,
  connectionId: string,
): boolean {
  if (!connections) return true;
  return Object.prototype.hasOwnProperty.call(connections, connectionId);
}

function countFallbackEntries(fallback?: DeepReadonly<InputFallback>): number {
  if (!fallback) return 0;
  return Object.values(fallback).filter((action) => action !== undefined).length;
}

function isDefaultRotationTiming(timing: DeepReadonly<RotationTiming>): boolean {
  return (
    timing.delayMs === DEFAULT_ROTATION_TIMING.delayMs &&
    timing.intervalMs === DEFAULT_ROTATION_TIMING.intervalMs &&
    timing.rate === DEFAULT_ROTATION_TIMING.rate &&
    timing.initialPercent === DEFAULT_ROTATION_TIMING.initialPercent &&
    timing.iterations === DEFAULT_ROTATION_TIMING.iterations &&
    timing.alternate === DEFAULT_ROTATION_TIMING.alternate &&
    timing.easing === DEFAULT_ROTATION_TIMING.easing &&
    timing.finish === DEFAULT_ROTATION_TIMING.finish &&
    timing.stop === DEFAULT_ROTATION_TIMING.stop &&
    timing.stopPercent === DEFAULT_ROTATION_TIMING.stopPercent &&
    timing.stopMs === DEFAULT_ROTATION_TIMING.stopMs &&
    timing.retrigger === DEFAULT_ROTATION_TIMING.retrigger
  );
}

function formatInputSource(
  device: DeepReadonly<MotionDevice> | undefined,
  propertyId: string | undefined,
  ownerBinding: DeepReadonly<MotionDevice> | undefined,
  locale: NormalizedMotionLocale,
): string {
  const prop = propertyId?.trim() ?? "";
  if (!prop) {
    return locale === "en" ? "Field pending" : "待配置字段";
  }
  if (device) {
    const path = `${device.connectionId}/${device.deviceId}.${prop}`;
    return locale === "en" ? `Cross-device · ${path}` : `跨设备 · ${path}`;
  }
  if (ownerBinding) {
    return locale === "en" ? `Current device · ${prop}` : `当前设备 · ${prop}`;
  }
  return locale === "en" ? `Unbound · ${prop}` : `未绑定设备 · ${prop}`;
}

function formatScalarValue(value: string | number | boolean): string {
  if (typeof value === "string") return `"${value}"`;
  return String(value);
}

interface RuleStatusInput {
  enabled: boolean;
  errorCode?: MotionStatusReasonCode;
  pendingCode?: MotionStatusReasonCode;
  illustrative: boolean;
  purposeAllowsIllustration: boolean;
  inSimulation: boolean;
  locale: NormalizedMotionLocale;
}

interface ResolvedRuleStatus {
  status: MotionHealthStatus;
  statusReasonCode: MotionStatusReasonCode;
  statusReason: string;
}

function resolveRuleStatus(input: RuleStatusInput): ResolvedRuleStatus {
  let status: MotionHealthStatus;
  let code: MotionStatusReasonCode;

  if (input.errorCode) {
    status = "error";
    code = input.errorCode;
  } else if (input.pendingCode) {
    status = "pending";
    code = input.pendingCode;
  } else if (!input.enabled) {
    status = "disabled";
    code = "disabled";
  } else if (input.illustrative) {
    status = "simulated";
    code = input.purposeAllowsIllustration ? "ok_illustrative" : "purpose_blocks_illustration";
  } else if (input.inSimulation) {
    status = "simulated";
    code = "ok_simulated";
  } else {
    status = "live";
    code = "ok_live";
  }

  return {
    status,
    statusReasonCode: code,
    statusReason: STATUS_REASON_TEXT[input.locale][code],
  };
}

interface HealthTracker {
  missingDeviceBindingRuleIds: string[];
  missingFieldRuleIds: string[];
  illustrationBlockedRuleIds: string[];
  brokenConnectionRuleIds: string[];
  missingPartRuleIds: string[];
  brokenPathRuleIds: string[];
  brokenEventSourceRuleIds: string[];
  missingMeterPointRuleIds: string[];
  unregisteredCustomRuleIds: string[];
  invalidCustomRuleIds: string[];
  runtimeDegradedRuleIds: string[];
  counts: NodeMotionHealth["counts"];
}

function createHealthTracker(): HealthTracker {
  return {
    missingDeviceBindingRuleIds: [],
    missingFieldRuleIds: [],
    illustrationBlockedRuleIds: [],
    brokenConnectionRuleIds: [],
    missingPartRuleIds: [],
    brokenPathRuleIds: [],
    brokenEventSourceRuleIds: [],
    missingMeterPointRuleIds: [],
    unregisteredCustomRuleIds: [],
    invalidCustomRuleIds: [],
    runtimeDegradedRuleIds: [],
    counts: {
      total: 0,
      live: 0,
      simulated: 0,
      pending: 0,
      error: 0,
      disabled: 0,
    },
  };
}

function pushUnique(list: string[], id: string): void {
  if (!list.includes(id)) list.push(id);
}

function recordRuleStatus(
  tracker: HealthTracker,
  ruleId: string,
  status: MotionHealthStatus,
  reasonCode: MotionStatusReasonCode,
): void {
  tracker.counts.total += 1;
  tracker.counts[status] += 1;

  switch (reasonCode) {
    case "missing_device_binding":
      pushUnique(tracker.missingDeviceBindingRuleIds, ruleId);
      break;
    case "missing_field":
    case "missing_running_value":
    case "parameter_pending":
    case "flow_pending":
      pushUnique(tracker.missingFieldRuleIds, ruleId);
      break;
    case "purpose_blocks_illustration":
      pushUnique(tracker.illustrationBlockedRuleIds, ruleId);
      break;
    case "broken_connection":
      pushUnique(tracker.brokenConnectionRuleIds, ruleId);
      break;
    case "missing_part":
      pushUnique(tracker.missingPartRuleIds, ruleId);
      break;
    case "missing_path":
      pushUnique(tracker.brokenPathRuleIds, ruleId);
      break;
    case "broken_event_source":
      pushUnique(tracker.brokenEventSourceRuleIds, ruleId);
      break;
    case "missing_meter_point":
      pushUnique(tracker.missingMeterPointRuleIds, ruleId);
      break;
    case "unregistered_custom_effect":
      pushUnique(tracker.unregisteredCustomRuleIds, ruleId);
      break;
    case "wrong_custom_target":
    case "invalid_custom_effect":
      pushUnique(tracker.invalidCustomRuleIds, ruleId);
      break;
    case "runtime_degraded":
      pushUnique(tracker.runtimeDegradedRuleIds, ruleId);
      break;
    default:
      break;
  }
}

function canToggleRule(enabled: boolean, status: MotionHealthStatus): boolean {
  if (enabled) return true;
  return status !== "error" && status !== "pending";
}

function projectStyleRules(
  node: DeepReadonly<NodeInstance>,
  rules: readonly DeepReadonly<StyleRule>[],
  ownerBinding: DeepReadonly<MotionDevice> | undefined,
  connections: DeepReadonly<EditorDocument["dataSources"]["connections"]> | undefined,
  report: MotionReport | undefined,
  locale: NormalizedMotionLocale,
  tracker: HealthTracker,
): NodeStyleGroupSummary {
  const labels = ROTATION_FEEDBACK_LABELS[locale];
  const inSimulation = report?.source === "simulation";

  const projected = rules.map((rule, sourceIndex): NodeStyleRuleSummary => {
    const id = `styles:${rule.id}`;
    const resolvedDevice = rule.device ?? ownerBinding;
    const reportRule = report?.styles.find((item) => item.id === rule.id);

    let errorCode: MotionStatusReasonCode | undefined;
    if (resolvedDevice && !hasConnection(connections, resolvedDevice.connectionId)) {
      errorCode = "broken_connection";
    } else if (reportRule?.status === "degraded") {
      errorCode = "runtime_degraded";
    }

    let pendingCode: MotionStatusReasonCode | undefined;
    if (!resolvedDevice) {
      pendingCode = "missing_device_binding";
    } else if (!rule.propertyId.trim()) {
      pendingCode = "missing_field";
    }

    const resolved = resolveRuleStatus({
      enabled: rule.enabled,
      errorCode,
      pendingCode,
      illustrative: false,
      purposeAllowsIllustration: true,
      inSimulation,
      locale,
    });

    recordRuleStatus(tracker, id, resolved.status, resolved.statusReasonCode);
    if (!resolvedDevice && !rule.propertyId.trim()) {
      pushUnique(tracker.missingFieldRuleIds, id);
    }

    const conditionSummary = !rule.propertyId.trim()
      ? locale === "en"
        ? "Field not set"
        : "未配置字段"
      : rule.equals !== undefined
        ? `${rule.propertyId} = ${formatScalarValue(rule.equals)}`
        : `${rule.propertyId} ∈ [${rule.min}, ${rule.max}]`;

    const colorPreview = rule.lamp ?? rule.fill ?? rule.stroke ?? null;
    const secondaryColor = rule.gradientTo ?? rule.alternateWith ?? null;

    let advancedCount = 0;
    if (rule.device) advancedCount += 1;
    if (countFallbackEntries(rule.fallback) > 0) advancedCount += 1;
    if (rule.gradientTo || rule.alternateWith) advancedCount += 1;

    return {
      id,
      ruleId: rule.id,
      sourceIndex,
      slot: "styles",
      kind: "styles",
      title: rule.name,
      priority: rule.priority,
      enabled: rule.enabled,
      conditionSummary,
      driveSummary: formatInputSource(rule.device, rule.propertyId, ownerBinding, locale),
      colorPreview,
      secondaryColor,
      status: resolved.status,
      statusReasonCode: resolved.statusReasonCode,
      statusReason: resolved.statusReason,
      canToggle: canToggleRule(rule.enabled, resolved.status),
      supportsToggle: true,
      canPreview: true,
      advancedCount,
    };
  });

  // Stable sort by priority descending; equal priorities keep original array order (top wins).
  const sortedRules = [...projected].sort((a, b) => b.priority - a.priority);
  const enabledCount = sortedRules.filter((r) => r.enabled).length;
  const advancedCount = sortedRules.reduce((sum, r) => sum + r.advancedCount, 0);

  let groupStatus: MotionHealthStatus;
  let groupReasonCode: MotionStatusReasonCode;
  const firstError = sortedRules.find((r) => r.status === "error");
  const firstPending = sortedRules.find((r) => r.status === "pending");
  const firstLive = sortedRules.find((r) => r.status === "live");
  const firstSimulated = sortedRules.find((r) => r.status === "simulated");

  if (firstError) {
    groupStatus = "error";
    groupReasonCode = firstError.statusReasonCode;
  } else if (firstPending) {
    groupStatus = "pending";
    groupReasonCode = firstPending.statusReasonCode;
  } else if (enabledCount === 0) {
    groupStatus = "disabled";
    groupReasonCode = "disabled";
  } else if (firstLive) {
    groupStatus = "live";
    groupReasonCode = firstLive.statusReasonCode;
  } else if (firstSimulated) {
    groupStatus = "simulated";
    groupReasonCode = firstSimulated.statusReasonCode;
  } else {
    groupStatus = "disabled";
    groupReasonCode = "disabled";
  }

  const title = supportsDeviceStates(node.type)
    ? node.type === "chiller"
      ? labels.deviceStates
      : labels.signalStates
    : labels.styles;

  const uniqueDrives = [...new Set(sortedRules.map((r) => r.driveSummary))];
  const driveSummary =
    uniqueDrives.length === 1
      ? uniqueDrives[0]!
      : locale === "en"
        ? `${sortedRules.length} state rules`
        : `${sortedRules.length} 条状态规则`;

  return {
    entryType: "style-group",
    id: "styles",
    slot: "styles",
    kind: "styles",
    title,
    count: sortedRules.length,
    enabledCount,
    driveSummary,
    status: groupStatus,
    statusReasonCode: groupReasonCode,
    statusReason: STATUS_REASON_TEXT[locale][groupReasonCode],
    canToggle: sortedRules.some((r) => r.canToggle),
    supportsToggle: true,
    canPreview: true,
    advancedCount,
    rules: sortedRules,
  };
}

function projectRotationItem(
  node: DeepReadonly<NodeInstance>,
  rot: DeepReadonly<RotationRule>,
  ownerBinding: DeepReadonly<MotionDevice> | undefined,
  connections: DeepReadonly<EditorDocument["dataSources"]["connections"]> | undefined,
  materials: readonly NodeMotionMaterialLike[] | undefined,
  purposeAllowsIllustration: boolean,
  report: MotionReport | undefined,
  locale: NormalizedMotionLocale,
  tracker: HealthTracker,
): NodeMotionItemSummary {
  const labels = ROTATION_FEEDBACK_LABELS[locale];
  const material = materials?.find((item) => item.type === node.type);
  const resolvedImpeller = resolveImpeller(node, material);
  const inSimulation = report?.source === "simulation";

  let errorCode: MotionStatusReasonCode | undefined;
  let missingPart = false;
  if (rot.target && rot.target.kind !== "marker" && materials) {
    if (!hasMotionPart(node, material, rot.target, materials)) {
      missingPart = true;
      errorCode = "missing_part";
    }
  }
  if (!errorCode) {
    for (const input of motionInputs({ rotation: rot })) {
      if (!input.device && !input.propertyId) continue;
      const dev = input.device ?? ownerBinding;
      if (dev && !hasConnection(connections, dev.connectionId)) {
        errorCode = "broken_connection";
        break;
      }
    }
  }
  if (!errorCode && report?.rotation) {
    if (report.rotation.status === "missingPart") {
      missingPart = true;
      errorCode = "missing_part";
    } else if (report.rotation.status === "degraded") {
      errorCode = "runtime_degraded";
    }
  }

  let pendingCode: MotionStatusReasonCode | undefined;
  let missingDevice = false;
  let missingField = false;

  if (rot.parameterPending) {
    pendingCode = "parameter_pending";
  }
  if (rot.target?.kind === "valve") {
    if (rot.parameter?.source === "linear") {
      if (!(rot.parameter.device ?? ownerBinding)) missingDevice = true;
      if (!rot.parameter.propertyId.trim()) missingField = true;
    }
    if (rot.target.closedPropertyId && !(rot.target.device ?? ownerBinding)) {
      missingDevice = true;
    }
  }
  if (rot.feedback) {
    if (!(rot.feedback.device ?? ownerBinding)) missingDevice = true;
    if (!rot.feedback.propertyId?.trim()) missingField = true;
    if (!pendingCode && !missingDevice && !missingField && rot.feedback.running === undefined) {
      pendingCode = "missing_running_value";
    }
  }
  if (rot.parameter && rot.parameter.source !== "constant") {
    if (!(rot.parameter.device ?? ownerBinding)) missingDevice = true;
    if (!rot.parameter.propertyId.trim()) missingField = true;
  }
  if (rot.directionInput) {
    if (!rot.directionInput.propertyId.trim()) missingField = true;
  }
  if (rot.conditions) {
    for (const leaf of leaves(rot.conditions)) {
      if (!leaf.propertyId.trim()) missingField = true;
    }
  }

  if (!pendingCode) {
    if (missingDevice) pendingCode = "missing_device_binding";
    else if (missingField) pendingCode = "missing_field";
  }

  const isIllustrative =
    !rot.conditions &&
    !rot.feedback &&
    !rot.directionInput &&
    (!rot.parameter || rot.parameter.source === "constant");

  const resolved = resolveRuleStatus({
    enabled: rot.enabled,
    errorCode,
    pendingCode,
    illustrative: isIllustrative,
    purposeAllowsIllustration,
    inSimulation,
    locale,
  });

  recordRuleStatus(tracker, "rotation", resolved.status, resolved.statusReasonCode);
  if (missingDevice && resolved.statusReasonCode !== "missing_device_binding") {
    pushUnique(tracker.missingDeviceBindingRuleIds, "rotation");
  }
  if (missingField && resolved.statusReasonCode !== "missing_field") {
    pushUnique(tracker.missingFieldRuleIds, "rotation");
  }

  // Title
  let title: string;
  if (rot.target?.kind === "marker") {
    title = labels.marker;
  } else if (rot.target) {
    title = labels[rotorLabels(node.type, rot.target, resolvedImpeller).preset];
  } else if (rot.feedback || rot.conditions) {
    title = labels.indicator;
  } else {
    title = labels.rotation;
  }

  // Drive summary
  let driveSummary: string;
  if (rot.conditions) {
    const conditionLeaves = leaves(rot.conditions);
    if (conditionLeaves.length === 1) {
      const leaf = conditionLeaves[0]!;
      driveSummary = formatInputSource(leaf.device, leaf.propertyId, ownerBinding, locale);
    } else {
      driveSummary =
        locale === "en"
          ? `Conditions · ${conditionLeaves.length} clauses`
          : `复合条件 · ${conditionLeaves.length} 项`;
    }
  } else if (rot.target?.kind === "valve" && rot.parameter?.source === "linear") {
    driveSummary = formatInputSource(
      rot.parameter.device,
      rot.parameter.propertyId,
      ownerBinding,
      locale,
    );
  } else if (rot.feedback) {
    driveSummary = formatInputSource(
      rot.feedback.device,
      rot.feedback.propertyId,
      ownerBinding,
      locale,
    );
  } else if (rot.parameter && rot.parameter.source !== "constant") {
    driveSummary = formatInputSource(
      rot.parameter.device,
      rot.parameter.propertyId,
      ownerBinding,
      locale,
    );
  } else if (rot.directionInput) {
    driveSummary = formatInputSource(
      rot.directionInput.device,
      rot.directionInput.propertyId,
      ownerBinding,
      locale,
    );
  } else if (rot.parameter?.source === "constant") {
    driveSummary =
      locale === "en" ? `Illustrative · ${rot.parameter.value}°` : `示意 · ${rot.parameter.value}°`;
  } else {
    driveSummary = locale === "en" ? `Illustrative · ${rot.rpm} rpm` : `示意 · ${rot.rpm} rpm`;
  }

  // Advanced count
  let advancedCount = 0;
  const hasIndependentSource = Boolean(
    rot.feedback?.device ||
    (rot.parameter && rot.parameter.source !== "constant" && rot.parameter.device) ||
    (rot.target?.kind === "valve" && rot.target.device),
  );
  if (hasIndependentSource) advancedCount += 1;
  if (
    countFallbackEntries(rot.fallback?.feedback) + countFallbackEntries(rot.fallback?.parameter) >
    0
  ) {
    advancedCount += 1;
  }
  if (rot.directionInput) advancedCount += 1;
  if (rot.conditions) advancedCount += 1;
  if (rot.trigger) advancedCount += 1;
  if (rot.timing && !isDefaultRotationTiming(rot.timing)) advancedCount += 1;
  if (rot.parameter && rot.parameter.source !== "constant") {
    const defaultFollowMs = rot.target?.kind === "valve" && rot.target.mode === "percent" ? 200 : 0;
    if (
      rot.parameter.source === "piecewise" ||
      rot.parameter.source === "curve" ||
      rot.parameter.followEasing !== undefined ||
      rot.parameter.followMs !== defaultFollowMs
    ) {
      advancedCount += 1;
    }
  }
  const defaultPivotX =
    (rot.target?.kind === "valve"
      ? material?.valveHandle?.pivotX
      : rot.target?.kind === "impeller"
        ? resolvedImpeller?.pivotX
        : 50) ?? 50;
  const defaultPivotY =
    (rot.target?.kind === "valve"
      ? material?.valveHandle?.pivotY
      : rot.target?.kind === "impeller"
        ? resolvedImpeller?.pivotY
        : 50) ?? 50;
  if (rot.pivotX !== defaultPivotX || rot.pivotY !== defaultPivotY) {
    advancedCount += 1;
  }

  return {
    entryType: "item",
    id: "rotation",
    slot: "rotation",
    kind: "rotation",
    subKind: rot.target?.kind ?? "body",
    title,
    driveSummary,
    enabled: rot.enabled,
    status: resolved.status,
    statusReasonCode: resolved.statusReasonCode,
    statusReason: resolved.statusReason,
    canToggle: canToggleRule(rot.enabled, resolved.status),
    supportsToggle: true,
    canPreview: !missingPart && canPreviewRotation(rot as RotationRule, purposeAllowsIllustration),
    advancedCount,
  };
}

function projectFlowItem(
  geometry: DeepReadonly<PathStyle>,
  connections: DeepReadonly<EditorDocument["dataSources"]["connections"]> | undefined,
  purposeAllowsIllustration: boolean,
  report: MotionReport | undefined,
  locale: NormalizedMotionLocale,
  tracker: HealthTracker,
): NodeMotionItemSummary {
  const labels = ROTATION_FEEDBACK_LABELS[locale];
  const inSimulation = report?.source === "simulation";

  let errorCode: MotionStatusReasonCode | undefined;
  if (
    (geometry.flowBinding && !hasConnection(connections, geometry.flowBinding.connectionId)) ||
    (geometry.flowSpeedBinding &&
      !hasConnection(connections, geometry.flowSpeedBinding.connectionId))
  ) {
    errorCode = "broken_connection";
  }

  let pendingCode: MotionStatusReasonCode | undefined;
  if (geometry.flowPending) {
    pendingCode = "flow_pending";
  } else if (
    (geometry.flowSpeedMode === "signed" || geometry.flowSpeedMode === "value") &&
    !geometry.flowSpeedBinding
  ) {
    pendingCode = "missing_field";
  }

  const enabled = geometry.flowEnabled === true;
  const isDataDriven = Boolean(
    geometry.flowBinding || geometry.flowSpeedBinding || geometry.flowSpeedMode === "signed",
  );
  const resolved = resolveRuleStatus({
    enabled,
    errorCode,
    pendingCode,
    illustrative: !isDataDriven,
    purposeAllowsIllustration,
    inSimulation,
    locale,
  });

  recordRuleStatus(tracker, "flow", resolved.status, resolved.statusReasonCode);

  let driveSummary: string;
  if (geometry.flowBinding) {
    driveSummary = formatInputSource(
      geometry.flowBinding,
      geometry.flowBinding.propertyId,
      undefined,
      locale,
    );
  } else if (geometry.flowSpeedBinding) {
    driveSummary = formatInputSource(
      geometry.flowSpeedBinding,
      geometry.flowSpeedBinding.propertyId,
      undefined,
      locale,
    );
  } else if (geometry.flowPending) {
    driveSummary = locale === "en" ? "Data source pending" : "待配置数据源";
  } else {
    const speed = geometry.flowSpeed ?? 1;
    driveSummary = locale === "en" ? `Illustrative · ${speed}×` : `示意 · ${speed}×`;
  }

  let advancedCount = 0;
  if (geometry.signedFlow || geometry.flowSpeedMode === "signed") advancedCount += 1;
  if (geometry.flowSpeedBinding) advancedCount += 1;
  if ((geometry.flowReverseValues?.length ?? 0) > 0) advancedCount += 1;
  if (geometry.flowStyle?.reverse) advancedCount += 1;

  return {
    entryType: "item",
    id: "flow",
    slot: "flow",
    kind: "flow",
    subKind: geometry.flowStyle?.kind ?? "dash",
    title: labels.flow,
    driveSummary,
    enabled,
    status: resolved.status,
    statusReasonCode: resolved.statusReasonCode,
    statusReason: resolved.statusReason,
    canToggle: canToggleRule(enabled, resolved.status),
    supportsToggle: true,
    canPreview: false,
    advancedCount,
    colorPreview: geometry.flowStyle?.color ?? null,
  };
}

function projectRangeFillItem(
  node: DeepReadonly<NodeInstance>,
  rule: DeepReadonly<RangeFill>,
  ownerBinding: DeepReadonly<MotionDevice> | undefined,
  connections: DeepReadonly<EditorDocument["dataSources"]["connections"]> | undefined,
  report: MotionReport | undefined,
  locale: NormalizedMotionLocale,
  tracker: HealthTracker,
): NodeMotionItemSummary {
  const labels = ROTATION_FEEDBACK_LABELS[locale];
  const resolvedDevice = rule.device ?? ownerBinding;
  const inSimulation = report?.source === "simulation";

  let errorCode: MotionStatusReasonCode | undefined;
  if (resolvedDevice && !hasConnection(connections, resolvedDevice.connectionId)) {
    errorCode = "broken_connection";
  } else if (
    rule.kind === "meter" &&
    rule.pointId &&
    !node.businessData.dataBindings.some((binding) => binding.id === rule.pointId)
  ) {
    errorCode = "missing_meter_point";
  }

  let pendingCode: MotionStatusReasonCode | undefined;
  if (!resolvedDevice) pendingCode = "missing_device_binding";
  else if (!rule.propertyId.trim()) pendingCode = "missing_field";

  const resolved = resolveRuleStatus({
    enabled: rule.enabled,
    errorCode,
    pendingCode,
    illustrative: false,
    purposeAllowsIllustration: true,
    inSimulation,
    locale,
  });

  recordRuleStatus(tracker, "rangeFill", resolved.status, resolved.statusReasonCode);
  if (!resolvedDevice && !rule.propertyId.trim()) {
    pushUnique(tracker.missingFieldRuleIds, "rangeFill");
  }

  let advancedCount = 0;
  if (rule.device) advancedCount += 1;
  if (countFallbackEntries(rule.fallback) > 0) advancedCount += 1;
  if (rule.kind === "meter") {
    if (
      (rule.pivotX !== undefined && rule.pivotX !== 50) ||
      (rule.pivotY !== undefined && rule.pivotY !== 50)
    ) {
      advancedCount += 1;
    }
    if (rule.pointId) advancedCount += 1;
  } else {
    if (rule.parts && Object.keys(rule.parts).length > 0) advancedCount += 1;
    if (rule.reverse) advancedCount += 1;
  }

  const baseDrive = formatInputSource(rule.device, rule.propertyId, ownerBinding, locale);
  const unitSuffix = rule.unit ? ` ${rule.unit}` : "";
  const driveSummary = rule.propertyId.trim()
    ? `${baseDrive} · ${rule.min}–${rule.max}${unitSuffix}`
    : baseDrive;

  return {
    entryType: "item",
    id: "rangeFill",
    slot: "rangeFill",
    kind: "rangeFill",
    subKind: rule.kind,
    title: labels[rule.kind],
    driveSummary,
    enabled: rule.enabled,
    status: resolved.status,
    statusReasonCode: resolved.statusReasonCode,
    statusReason: resolved.statusReason,
    canToggle: canToggleRule(rule.enabled, resolved.status),
    supportsToggle: true,
    canPreview: true,
    advancedCount,
  };
}

function projectMechanicalItem(
  rule: DeepReadonly<Mechanical>,
  ownerBinding: DeepReadonly<MotionDevice> | undefined,
  connections: DeepReadonly<EditorDocument["dataSources"]["connections"]> | undefined,
  report: MotionReport | undefined,
  locale: NormalizedMotionLocale,
  tracker: HealthTracker,
): NodeMotionItemSummary {
  const labels = ROTATION_FEEDBACK_LABELS[locale];
  const resolvedDevice = rule.device ?? ownerBinding;
  const inSimulation = report?.source === "simulation";

  let errorCode: MotionStatusReasonCode | undefined;
  if (resolvedDevice && !hasConnection(connections, resolvedDevice.connectionId)) {
    errorCode = "broken_connection";
  }

  const missingSecondary =
    (rule.kind === "compressor" && !rule.loadPropertyId.trim()) ||
    (rule.kind === "dryer" && !rule.faultPropertyId.trim());
  const missingPrimary = !rule.propertyId.trim();

  let pendingCode: MotionStatusReasonCode | undefined;
  if (!resolvedDevice) pendingCode = "missing_device_binding";
  else if (missingPrimary || missingSecondary) pendingCode = "missing_field";

  const resolved = resolveRuleStatus({
    enabled: rule.enabled,
    errorCode,
    pendingCode,
    illustrative: false,
    purposeAllowsIllustration: true,
    inSimulation,
    locale,
  });

  recordRuleStatus(tracker, "mechanical", resolved.status, resolved.statusReasonCode);
  if (!resolvedDevice && (missingPrimary || missingSecondary)) {
    pushUnique(tracker.missingFieldRuleIds, "mechanical");
  }

  let advancedCount = 0;
  if (rule.device) advancedCount += 1;
  if (rule.kind === "belt" && rule.speedPropertyId) advancedCount += 1;
  if (rule.kind === "swing" && (rule.pivotX !== 50 || rule.pivotY !== 50)) advancedCount += 1;

  const secondaryField =
    rule.kind === "compressor"
      ? rule.loadPropertyId
      : rule.kind === "dryer"
        ? rule.faultPropertyId
        : rule.kind === "belt"
          ? rule.speedPropertyId
          : undefined;
  const baseDrive = formatInputSource(rule.device, rule.propertyId, ownerBinding, locale);
  const driveSummary =
    rule.propertyId.trim() && secondaryField?.trim()
      ? `${baseDrive} / ${secondaryField.trim()}`
      : baseDrive;

  return {
    entryType: "item",
    id: "mechanical",
    slot: "mechanical",
    kind: "mechanical",
    subKind: rule.kind,
    title: labels[rule.kind],
    driveSummary,
    enabled: rule.enabled,
    status: resolved.status,
    statusReasonCode: resolved.statusReasonCode,
    statusReason: resolved.statusReason,
    canToggle: canToggleRule(rule.enabled, resolved.status),
    supportsToggle: true,
    canPreview: true,
    advancedCount,
  };
}

function projectTransformItems(
  transform: DeepReadonly<BodyTransform>,
  purposeAllowsIllustration: boolean,
  report: MotionReport | undefined,
  locale: NormalizedMotionLocale,
  tracker: HealthTracker,
): NodeMotionItemSummary[] {
  const labels = ROTATION_FEEDBACK_LABELS[locale];
  const inSimulation = report?.source === "simulation";
  const effects = transformEffects(transform);

  return effects.map((effect: TransformEffect, index: number): NodeMotionItemSummary => {
    const id = `transform:${index}`;
    const resolved = resolveRuleStatus({
      enabled: effect.enabled,
      illustrative: true,
      purposeAllowsIllustration,
      inSimulation,
      locale,
    });
    recordRuleStatus(tracker, id, resolved.status, resolved.statusReasonCode);

    const defaultComposition = transformModes(
      effect.kind,
      effect.kind === "move" ? effect.space : undefined,
    )[0];
    let advancedCount = 0;
    if (effect.composition !== undefined && effect.composition !== defaultComposition) {
      advancedCount += 1;
    }
    if (effect.priority !== undefined && effect.priority !== 0) advancedCount += 1;
    if (effect.target === "whole") advancedCount += 1;
    if (effect.kind === "scale" && (effect.pivotX !== 50 || effect.pivotY !== 50)) {
      advancedCount += 1;
    }

    const driveSummary =
      locale === "en" ? `Illustrative · ${effect.periodMs} ms` : `示意 · ${effect.periodMs} ms`;

    return {
      entryType: "item",
      id,
      slot: "transform",
      kind: "transform",
      subKind: effect.kind,
      ruleIndex: index,
      title: labels[effect.kind],
      driveSummary,
      enabled: effect.enabled,
      status: resolved.status,
      statusReasonCode: resolved.statusReasonCode,
      statusReason: resolved.statusReason,
      canToggle: canToggleRule(effect.enabled, resolved.status),
      supportsToggle: true,
      canPreview: purposeAllowsIllustration,
      advancedCount,
    };
  });
}

function projectEmphasisItem(
  rule: DeepReadonly<Emphasis>,
  purposeAllowsIllustration: boolean,
  report: MotionReport | undefined,
  locale: NormalizedMotionLocale,
  tracker: HealthTracker,
): NodeMotionItemSummary {
  const labels = ROTATION_FEEDBACK_LABELS[locale];
  const inSimulation = report?.source === "simulation";
  const enabled = rule.enabled !== false;

  const resolved = resolveRuleStatus({
    enabled,
    illustrative: true,
    purposeAllowsIllustration,
    inSimulation,
    locale,
  });
  recordRuleStatus(tracker, "emphasis", resolved.status, resolved.statusReasonCode);

  let advancedCount = 0;
  if (rule.kind === "glow" && rule.target !== undefined && rule.target !== "marker") {
    advancedCount += 1;
  }
  if (rule.count !== 3) advancedCount += 1;

  const kindLabel =
    rule.kind === "glow" ? labels.localGlow : rule.kind === "blink" ? labels.blink : labels.shake;

  return {
    entryType: "item",
    id: "emphasis",
    slot: "emphasis",
    kind: "emphasis",
    subKind: rule.kind,
    title: `${labels.emphasis} · ${kindLabel}`,
    driveSummary:
      locale === "en" ? `Illustrative · ${rule.frequency} Hz` : `示意 · ${rule.frequency} Hz`,
    enabled,
    status: resolved.status,
    statusReasonCode: resolved.statusReasonCode,
    statusReason: resolved.statusReason,
    canToggle: canToggleRule(enabled, resolved.status),
    supportsToggle: true,
    canPreview: false,
    advancedCount,
    colorPreview: rule.color,
  };
}

function projectTraceItem(
  rule: DeepReadonly<PathTrace>,
  purposeAllowsIllustration: boolean,
  report: MotionReport | undefined,
  locale: NormalizedMotionLocale,
  tracker: HealthTracker,
): NodeMotionItemSummary {
  const labels = ROTATION_FEEDBACK_LABELS[locale];
  const inSimulation = report?.source === "simulation";
  const enabled = rule.enabled !== false;

  const resolved = resolveRuleStatus({
    enabled,
    illustrative: true,
    purposeAllowsIllustration,
    inSimulation,
    locale,
  });
  recordRuleStatus(tracker, "trace", resolved.status, resolved.statusReasonCode);

  let advancedCount = 0;
  if (rule.start !== 0 || rule.progress !== 100) advancedCount += 1;
  if (rule.length > 0) advancedCount += 1;
  if (rule.reverse) advancedCount += 1;

  return {
    entryType: "item",
    id: "trace",
    slot: "trace",
    kind: "trace",
    title: labels.trace,
    driveSummary:
      locale === "en"
        ? `Illustrative · ${rule.start}%→${rule.progress}%`
        : `示意 · ${rule.start}%→${rule.progress}%`,
    enabled,
    status: resolved.status,
    statusReasonCode: resolved.statusReasonCode,
    statusReason: resolved.statusReason,
    canToggle: canToggleRule(enabled, resolved.status),
    supportsToggle: true,
    canPreview: false,
    advancedCount,
    colorPreview: rule.color,
  };
}

function projectTravelItem(
  rule: DeepReadonly<PathTravel>,
  ownerBinding: DeepReadonly<MotionDevice> | undefined,
  connections: DeepReadonly<EditorDocument["dataSources"]["connections"]> | undefined,
  nodesById: ReadonlyMap<string, DeepReadonly<NodeInstance>> | undefined,
  purposeAllowsIllustration: boolean,
  report: MotionReport | undefined,
  locale: NormalizedMotionLocale,
  tracker: HealthTracker,
): NodeMotionItemSummary {
  const inSimulation = report?.source === "simulation";
  const measured = rule.mode === "measured";
  const resolvedDevice = measured ? (rule.device ?? ownerBinding) : undefined;

  let errorCode: MotionStatusReasonCode | undefined;
  if (nodesById) {
    const pathNode = nodesById.get(rule.pathId);
    if (!pathNode?.geometryData) {
      errorCode = "missing_path";
    }
  }
  if (
    !errorCode &&
    measured &&
    resolvedDevice &&
    !hasConnection(connections, resolvedDevice.connectionId)
  ) {
    errorCode = "broken_connection";
  }

  let pendingCode: MotionStatusReasonCode | undefined;
  if (measured) {
    if (!resolvedDevice) pendingCode = "missing_device_binding";
    else if (!rule.propertyId.trim()) pendingCode = "missing_field";
  }

  const resolved = resolveRuleStatus({
    enabled: rule.enabled,
    errorCode,
    pendingCode,
    illustrative: !measured,
    purposeAllowsIllustration,
    inSimulation,
    locale,
  });

  recordRuleStatus(tracker, "travel", resolved.status, resolved.statusReasonCode);
  if (measured && !resolvedDevice && !rule.propertyId.trim()) {
    pushUnique(tracker.missingFieldRuleIds, "travel");
  }

  let advancedCount = 0;
  if (rule.offset !== 0) advancedCount += 1;
  if (rule.end !== 100) advancedCount += 1;
  if (!rule.follow) advancedCount += 1;
  if (
    measured &&
    rule.device &&
    (!ownerBinding ||
      rule.device.connectionId !== ownerBinding.connectionId ||
      rule.device.deviceId !== ownerBinding.deviceId)
  ) {
    advancedCount += 1;
  }

  const driveSummary = measured
    ? formatInputSource(rule.device, rule.propertyId, ownerBinding, locale)
    : locale === "en"
      ? `Illustrative · ${rule.durationMs} ms`
      : `示意 · ${rule.durationMs} ms`;

  return {
    entryType: "item",
    id: "travel",
    slot: "travel",
    kind: "travel",
    subKind: rule.mode,
    title: locale === "en" ? "Path travel" : "路径运动",
    driveSummary,
    enabled: rule.enabled,
    status: resolved.status,
    statusReasonCode: resolved.statusReasonCode,
    statusReason: resolved.statusReason,
    canToggle: canToggleRule(rule.enabled, resolved.status),
    supportsToggle: true,
    canPreview: false,
    advancedCount,
  };
}

function projectEventItems(
  node: DeepReadonly<NodeInstance>,
  events: readonly DeepReadonly<MotionEventRule>[],
  nodesById: ReadonlyMap<string, DeepReadonly<NodeInstance>> | undefined,
  purposeAllowsIllustration: boolean,
  report: MotionReport | undefined,
  locale: NormalizedMotionLocale,
  tracker: HealthTracker,
): NodeMotionItemSummary[] {
  const inSimulation = report?.source === "simulation";
  const eventLabels = EVENT_LABELS[locale];

  return events.map((rule, index): NodeMotionItemSummary => {
    const id = `events:${rule.id}`;
    const enabled = rule.enabled !== false;

    let errorCode: MotionStatusReasonCode | undefined;
    if (nodesById) {
      const sourceNode = nodesById.get(rule.sourceId ?? node.id);
      if (
        !sourceNode ||
        (rule.sourceRuleId &&
          !sourceNode.motion?.events?.some((candidate) => candidate.id === rule.sourceRuleId))
      ) {
        errorCode = "broken_event_source";
      }
    }

    const isSceneEffect = Boolean(rule.effect);
    const resolved = resolveRuleStatus({
      enabled,
      errorCode,
      illustrative: isSceneEffect,
      purposeAllowsIllustration,
      inSimulation,
      locale,
    });
    recordRuleStatus(tracker, id, resolved.status, resolved.statusReasonCode);

    let advancedCount = 0;
    if ((rule.sourceId && rule.sourceId !== node.id) || rule.sourceRuleId) advancedCount += 1;
    if (rule.retrigger !== undefined) advancedCount += 1;
    if (rule.limit !== undefined) advancedCount += 1;
    if (rule.delayMs !== undefined && rule.delayMs > 0) advancedCount += 1;
    if (
      rule.effect === "sweep" &&
      ((rule.maskLeft ?? 0) > 0 ||
        (rule.maskRight ?? 0) > 0 ||
        (rule.maskTop ?? 0) > 0 ||
        (rule.maskBottom ?? 0) > 0)
    ) {
      advancedCount += 1;
    }

    const triggerLabel = eventLabels[rule.event];
    const effectTitle =
      rule.effect === "sweep"
        ? locale === "en"
          ? "Sweep"
          : "扫光"
        : rule.effect === "transition"
          ? locale === "en"
            ? "Transition"
            : "进退场过渡"
          : locale === "en"
            ? "Event trigger"
            : "事件触发";

    const title = rule.effect
      ? `${triggerLabel} · ${effectTitle}`
      : `${effectTitle} · ${triggerLabel}`;

    let driveSummary: string;
    if (rule.effect) {
      driveSummary = locale === "en" ? `Illustrative · ${triggerLabel}` : `示意 · ${triggerLabel}`;
    } else if (rule.sourceId && rule.sourceId !== node.id) {
      driveSummary =
        locale === "en"
          ? `Cross-object · ${rule.sourceId} (${triggerLabel})`
          : `跨对象 · ${rule.sourceId}（${triggerLabel}）`;
    } else if (rule.event === "host" && rule.name) {
      driveSummary = locale === "en" ? `Host event · ${rule.name}` : `宿主事件 · ${rule.name}`;
    } else {
      driveSummary = locale === "en" ? `Trigger · ${triggerLabel}` : `交互触发 · ${triggerLabel}`;
    }

    return {
      entryType: "item",
      id,
      slot: "events",
      kind: "events",
      subKind: rule.effect ?? rule.event,
      ruleId: rule.id,
      ruleIndex: index,
      title,
      driveSummary,
      enabled,
      status: resolved.status,
      statusReasonCode: resolved.statusReasonCode,
      statusReason: resolved.statusReason,
      canToggle: canToggleRule(enabled, resolved.status),
      supportsToggle: true,
      canPreview: false,
      advancedCount,
      colorPreview: rule.color,
    };
  });
}

function projectCustomItem(
  node: DeepReadonly<NodeInstance>,
  rule: DeepReadonly<CustomEffect>,
  ownerBinding: DeepReadonly<MotionDevice> | undefined,
  connections: DeepReadonly<EditorDocument["dataSources"]["connections"]> | undefined,
  purposeAllowsIllustration: boolean,
  report: MotionReport | undefined,
  locale: NormalizedMotionLocale,
  tracker: HealthTracker,
): NodeMotionItemSummary {
  const labels = ROTATION_FEEDBACK_LABELS[locale];
  const inSimulation = report?.source === "simulation";
  const key = effectKey(rule);
  const definition = motionEffects().find((entry) => effectKey(entry) === key);

  const boundProps = Object.values(rule.params)
    .filter((value): value is { readonly propertyId: string } => typeof value !== "number")
    .map((value) => value.propertyId);

  let errorCode: MotionStatusReasonCode | undefined;
  const check = resolveEffect(rule as CustomEffect, node.type, () => 0);
  if (check === "missingEffect") {
    errorCode = "unregistered_custom_effect";
  } else if (check === "wrongTarget") {
    errorCode = "wrong_custom_target";
  } else if (check === "invalidEffect") {
    errorCode = "invalid_custom_effect";
  } else if (
    boundProps.length > 0 &&
    ownerBinding &&
    !hasConnection(connections, ownerBinding.connectionId)
  ) {
    errorCode = "broken_connection";
  }

  let pendingCode: MotionStatusReasonCode | undefined;
  if (boundProps.length > 0) {
    if (!ownerBinding) pendingCode = "missing_device_binding";
    else if (boundProps.some((prop) => !prop.trim())) pendingCode = "missing_field";
  }

  const isIllustrative = boundProps.length === 0;
  const resolved = resolveRuleStatus({
    enabled: true,
    errorCode,
    pendingCode,
    illustrative: isIllustrative,
    purposeAllowsIllustration,
    inSimulation,
    locale,
  });
  recordRuleStatus(tracker, "custom", resolved.status, resolved.statusReasonCode);

  const driveSummary =
    boundProps.length > 0
      ? boundProps.length === 1
        ? formatInputSource(undefined, boundProps[0], ownerBinding, locale)
        : ownerBinding
          ? locale === "en"
            ? `Current device · ${boundProps.join(", ")}`
            : `当前设备 · ${boundProps.join("、")}`
          : locale === "en"
            ? `Unbound · ${boundProps.join(", ")}`
            : `未绑定设备 · ${boundProps.join("、")}`
      : locale === "en"
        ? `Illustrative · ${key}`
        : `示意 · ${key}`;

  return {
    entryType: "item",
    id: "custom",
    slot: "custom",
    kind: "custom",
    subKind: key,
    title: definition ? definition.label : `${labels.customEffect} · ${key}`,
    driveSummary,
    enabled: true,
    status: resolved.status,
    statusReasonCode: resolved.statusReasonCode,
    statusReason: resolved.statusReason,
    canToggle: false,
    supportsToggle: false,
    canPreview: false,
    advancedCount: 0,
  };
}

function buildGuidanceItems(
  tracker: HealthTracker,
  purpose: CanvasPurpose,
  locale: NormalizedMotionLocale,
): NodeMotionGuidanceItem[] {
  const items: NodeMotionGuidanceItem[] = [];
  const en = locale === "en";

  if (tracker.brokenConnectionRuleIds.length > 0) {
    items.push({
      code: "broken_connection_ref",
      severity: "error",
      title: en ? "Missing data connection" : "数据源连接已失效",
      message: en
        ? "One or more motion rules reference a removed data source connection. Rebind or choose an active connection."
        : "存在动效规则引用了已删除的数据源连接，请重新绑定设备或选择有效连接。",
      ruleIds: tracker.brokenConnectionRuleIds,
      actions: ["repair_reference", "bind_device"],
    });
  }
  if (tracker.missingPartRuleIds.length > 0) {
    items.push({
      code: "missing_motion_part",
      severity: "error",
      title: en ? "Missing motion part" : "缺少匹配的动效部件",
      message: en
        ? "The target impeller or valve handle part is missing or version-mismatched. Switch to a marker or restore the part."
        : "目标叶轮或阀柄部件缺失或版本不匹配，请切换为运行标记或恢复物料部件。",
      ruleIds: tracker.missingPartRuleIds,
      actions: ["repair_part"],
    });
  }
  if (tracker.brokenPathRuleIds.length > 0) {
    items.push({
      code: "broken_path_ref",
      severity: "error",
      title: en ? "Missing reference path" : "参照路径不存在",
      message: en
        ? "The path referenced by path travel was removed. Select an existing pipe or connection route."
        : "路径运动引用的管道或连接路径已被删除，请重新选择有效路径。",
      ruleIds: tracker.brokenPathRuleIds,
      actions: ["repair_reference"],
    });
  }
  if (tracker.brokenEventSourceRuleIds.length > 0) {
    items.push({
      code: "broken_event_source",
      severity: "error",
      title: en ? "Broken event source" : "事件来源已失效",
      message: en
        ? "An event rule points to a missing source node or rule. Redirect the event source to restore triggering."
        : "事件触发规则指向了不存在的来源对象或来源规则，请重新指定事件来源。",
      ruleIds: tracker.brokenEventSourceRuleIds,
      actions: ["repair_reference"],
    });
  }
  if (tracker.missingMeterPointRuleIds.length > 0) {
    items.push({
      code: "missing_meter_point",
      severity: "error",
      title: en ? "Missing measurement binding" : "关联测点已删除",
      message: en
        ? "The meter rule references a removed measurement text binding. Re-select or clear the linked measurement."
        : "仪表指针规则关联的测点文字已被删除，请重新选择测点或取消关联。",
      ruleIds: tracker.missingMeterPointRuleIds,
      actions: ["repair_reference"],
    });
  }
  if (tracker.unregisteredCustomRuleIds.length > 0) {
    items.push({
      code: "unregistered_custom_effect",
      severity: "error",
      title: en ? "Unregistered custom effect" : "未注册自定义效果",
      message: en
        ? "The host has not registered this custom effect version. Register the extension or remove this rule."
        : "当前宿主未注册该版本的自定义效果扩展，请注册对应扩展或移除该规则。",
      ruleIds: tracker.unregisteredCustomRuleIds,
      actions: ["remove_or_register_custom"],
    });
  }
  if (tracker.invalidCustomRuleIds.length > 0) {
    items.push({
      code: "invalid_custom_effect",
      severity: "error",
      title: en ? "Invalid custom effect configuration" : "自定义效果配置无效",
      message: en
        ? "The custom effect target or parameter values do not match its registered schema."
        : "自定义效果的适用图元或参数值与已注册定义不匹配，请检查参数配置。",
      ruleIds: tracker.invalidCustomRuleIds,
      actions: ["remove_or_register_custom", "configure_field"],
    });
  }
  if (tracker.runtimeDegradedRuleIds.length > 0) {
    items.push({
      code: "runtime_degraded",
      severity: "error",
      title: en ? "Runtime data degraded" : "实时数据降级或诊断异常",
      message: en
        ? "Diagnostics reported bad, expired, or missing live readings affecting motion playback."
        : "运行诊断检测到数据异常、过期或类型不符，请打开规则诊断查看输入详情。",
      ruleIds: tracker.runtimeDegradedRuleIds,
      actions: ["configure_field"],
    });
  }
  if (tracker.missingDeviceBindingRuleIds.length > 0) {
    items.push({
      code: "missing_device_binding",
      severity: "warning",
      title: en ? "Device binding required" : "需要绑定设备",
      message: en
        ? "Data-driven motion rules stay pending until this node is bound to a device or given an independent source."
        : "数据驱动动效在节点绑定设备或指定独立跨设备数据源前处于待配置状态。",
      ruleIds: tracker.missingDeviceBindingRuleIds,
      actions: ["bind_device", "use_independent_source"],
    });
  }
  if (tracker.missingFieldRuleIds.length > 0) {
    items.push({
      code: "missing_field_config",
      severity: "warning",
      title: en ? "Incomplete field configuration" : "动效字段待补充",
      message: en
        ? "Select the required telemetry field or running match value to activate the pending motion rule."
        : "请为待配置规则补齐数据字段、运行匹配值或流向数据源后启用。",
      ruleIds: tracker.missingFieldRuleIds,
      actions: ["configure_field"],
    });
  }
  if (tracker.illustrationBlockedRuleIds.length > 0) {
    const purposeLabel =
      purpose === "monitoring"
        ? en
          ? "production monitoring"
          : "生产监控"
        : en
          ? "training demo"
          : "培训演示";
    items.push({
      code: "illustration_blocked_by_purpose",
      severity: "warning",
      title: en ? "Illustrative motion suppressed" : "当前画布用途禁止示意播放",
      message: en
        ? `Canvas purpose is "${purposeLabel}", which disables autonomous illustrative playback. Switch canvas purpose to process or mixed to play.`
        : `当前画布用途为「${purposeLabel}」，示意动效不会自动播放。可切换为工艺展示或混合场景。`,
      ruleIds: tracker.illustrationBlockedRuleIds,
      actions: ["switch_canvas_purpose"],
    });
  }

  return items;
}

function finalizeNodeHealth(
  tracker: HealthTracker,
  purpose: CanvasPurpose,
  purposeAllowsIllustration: boolean,
  locale: NormalizedMotionLocale,
): NodeMotionHealth {
  const { counts } = tracker;
  let status: NodeMotionHealth["status"];
  if (counts.total === 0) status = "empty";
  else if (counts.error > 0) status = "error";
  else if (counts.pending > 0) status = "pending";
  else if (counts.live > 0) status = "live";
  else if (counts.simulated > 0) status = "simulated";
  else status = "disabled";

  const guidance = buildGuidanceItems(tracker, purpose, locale);

  return {
    status,
    hasError: counts.error > 0,
    hasPending: counts.pending > 0,
    missingDeviceBinding: tracker.missingDeviceBindingRuleIds.length > 0,
    illustrationBlockedByPurpose: tracker.illustrationBlockedRuleIds.length > 0,
    hasBrokenReference:
      tracker.brokenConnectionRuleIds.length > 0 ||
      tracker.missingPartRuleIds.length > 0 ||
      tracker.brokenPathRuleIds.length > 0 ||
      tracker.brokenEventSourceRuleIds.length > 0 ||
      tracker.missingMeterPointRuleIds.length > 0,
    hasUnregisteredCustomEffect: tracker.unregisteredCustomRuleIds.length > 0,
    canvasPurpose: purpose,
    allowsIllustration: purposeAllowsIllustration,
    counts: { ...counts },
    guidance,
  };
}

export function projectNodeMotionSummary(
  node: DeepReadonly<NodeInstance>,
  context?: NodeMotionViewContext,
): NodeMotionSummary {
  const locale = normalizeMotionLocale(context?.locale);
  const bindings = context?.bindings ?? context?.document?.dataSources.bindings;
  const connections = context?.connections ?? context?.document?.dataSources.connections;
  const allNodes = context?.nodes ?? context?.document?.nodes;
  const nodesById = allNodes ? new Map(allNodes.map((n) => [n.id, n])) : undefined;
  const purpose: CanvasPurpose =
    context?.canvasPurpose ?? context?.document?.canvas.motion?.purpose ?? "monitoring";
  const purposeAllowsIllustration = allowsIllustration(purpose);
  const ownerBinding =
    bindings && Object.prototype.hasOwnProperty.call(bindings, node.id)
      ? bindings[node.id]
      : undefined;
  const report = context?.report;
  const tracker = createHealthTracker();

  const motion = node.motion;
  const styleGroup =
    motion?.styles && motion.styles.length > 0
      ? projectStyleRules(node, motion.styles, ownerBinding, connections, report, locale, tracker)
      : null;

  const items: NodeMotionItemSummary[] = [];

  if (motion?.rotation) {
    items.push(
      projectRotationItem(
        node,
        motion.rotation,
        ownerBinding,
        connections,
        context?.materials,
        purposeAllowsIllustration,
        report,
        locale,
        tracker,
      ),
    );
  }
  if (hasNodeFlowConfig(node.geometryData)) {
    items.push(
      projectFlowItem(
        node.geometryData!,
        connections,
        purposeAllowsIllustration,
        report,
        locale,
        tracker,
      ),
    );
  }
  if (motion?.rangeFill) {
    items.push(
      projectRangeFillItem(
        node,
        motion.rangeFill,
        ownerBinding,
        connections,
        report,
        locale,
        tracker,
      ),
    );
  }
  if (motion?.mechanical) {
    items.push(
      projectMechanicalItem(motion.mechanical, ownerBinding, connections, report, locale, tracker),
    );
  }
  if (motion?.transform) {
    items.push(
      ...projectTransformItems(
        motion.transform,
        purposeAllowsIllustration,
        report,
        locale,
        tracker,
      ),
    );
  }
  if (motion?.emphasis) {
    items.push(
      projectEmphasisItem(motion.emphasis, purposeAllowsIllustration, report, locale, tracker),
    );
  }
  if (motion?.trace) {
    items.push(projectTraceItem(motion.trace, purposeAllowsIllustration, report, locale, tracker));
  }
  if (motion?.travel) {
    items.push(
      projectTravelItem(
        motion.travel,
        ownerBinding,
        connections,
        nodesById,
        purposeAllowsIllustration,
        report,
        locale,
        tracker,
      ),
    );
  }
  if (motion?.events && motion.events.length > 0) {
    items.push(
      ...projectEventItems(
        node,
        motion.events,
        nodesById,
        purposeAllowsIllustration,
        report,
        locale,
        tracker,
      ),
    );
  }
  if (motion?.custom) {
    items.push(
      projectCustomItem(
        node,
        motion.custom,
        ownerBinding,
        connections,
        purposeAllowsIllustration,
        report,
        locale,
        tracker,
      ),
    );
  }

  const entries: NodeMotionEntry[] = styleGroup ? [styleGroup, ...items] : [...items];
  const health = finalizeNodeHealth(tracker, purpose, purposeAllowsIllustration, locale);

  return {
    nodeId: node.id,
    nodeType: node.type,
    hasMotion: entries.length > 0,
    totalCount: health.counts.total,
    entries,
    styleGroup,
    items,
    health,
  };
}

export function evaluateNodeMotionHealth(
  node: DeepReadonly<NodeInstance>,
  context?: NodeMotionViewContext,
): NodeMotionHealth {
  return projectNodeMotionSummary(node, context).health;
}
