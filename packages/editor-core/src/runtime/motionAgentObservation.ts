import type { DeepReadonly, ReadonlyEditorDocument } from "../commands/types";
import type { DataDeviceRealtimeItem } from "../data-sources/device-response";
import { discoverDeviceRealtimeProperties } from "../data-sources/runtime-bridge";
import { hasMotionPart, resolveImpeller } from "../materials/svgImport";
import { type MaterialItem, type MotionDevice, type MotionEntry } from "../types/schema";
import type { BindingRuntimeValue, ReadingDiagnostic } from "../types/runtime";
import type { MotionReport } from "./motionDiagnostics";
import { zh as motionLabels } from "./motionInspector";
import { listMotionRules, type MotionRow } from "./motionManager";

export type MotionRuleKind = MotionRow["kind"];
export type MotionRuleStatus = MotionRow["status"];

export interface MotionDeviceSummary {
  connectionId: string;
  connectionName?: string;
  deviceId: string;
  deviceName?: string;
}

export interface MotionTemplateRefSummary {
  id: string;
  version: string;
  name?: string;
  kind?: "preset" | "template";
  libraryVersion?: string;
  versionMismatch?: boolean;
  missing?: boolean;
}

export interface MotionPartObservation {
  kind: "body" | "marker" | "impeller" | "valve";
  partId?: string;
  version?: string;
  available: boolean;
  pivotX?: number;
  pivotY?: number;
  source?: "builtin" | "material" | "svg_part" | "bitmap_layers" | "configured_missing";
}

export type MotionInputSlot =
  | "feedback"
  | "parameter"
  | "direction"
  | "condition"
  | "style"
  | "rangeFill"
  | "mechanical"
  | "travel"
  | "flow"
  | "flowSpeed";

export type MotionInputRuleKind =
  | "rotation"
  | "styles"
  | "rangeFill"
  | "mechanical"
  | "travel"
  | "flow";

export type MotionScalarValue = string | number | boolean | null;

export interface MotionInputSourceObservation {
  slot: MotionInputSlot;
  ruleKind: MotionInputRuleKind;
  ruleId?: string;
  propertyId: string;
  device: MotionDeviceSummary | null;
  inheritedFromOwner: boolean;
  origin?: string;
  sourceId?: string;
  sampledAt?: number;
  receivedAt?: number;
  quality: string;
  valueVisible: boolean;
  value?: MotionScalarValue;
  authorizedSummary: string;
}

export type MotionDiagnosticReasonCode =
  | "missing_speed"
  | "rule_overridden"
  | "playback_paused"
  | "static_mode"
  | "reduced_motion"
  | "design_mode"
  | "rule_disabled"
  | "missing_part"
  | "condition_delayed"
  | "waiting_for_data"
  | "feedback_offline"
  | "feedback_stopped"
  | "feedback_issue"
  | "style_degraded"
  | "rule_unmatched"
  | "auth_paused"
  | "value_redacted";

export interface MotionDiagnosticReason {
  code: MotionDiagnosticReasonCode;
  severity: "info" | "warning" | "error";
  message: string;
  ruleKind?: string;
  ruleId?: string;
  ruleName?: string;
  slot?: string;
  propertyId?: string;
  issue?: string;
  fallback?: string;
  property?: string;
  overriddenBy?: "priority" | "order";
  winnerRuleId?: string;
  winnerRuleName?: string;
}

export interface MotionRepairSuggestion {
  code: string;
  message: string;
  targetSlot?: string;
  ruleId?: string;
  propertyId?: string;
}

export interface MotionRuleObservation {
  key: string;
  kind: MotionRuleKind;
  ruleId?: string;
  name?: string;
  detail: string;
  enabled: boolean;
  priority?: number;
  status: MotionRuleStatus;
  playback?: string;
  target?: string;
  templateRef?: { id: string; version: string };
}

export interface MotionInspectObservation {
  resolvedTarget: {
    id: string;
    name: string;
    type: string;
    visible: boolean;
    materialType: string;
    templateRef?: MotionTemplateRefSummary;
  };
  parts: MotionPartObservation[];
  effectiveSources: {
    ownerDevice: MotionDeviceSummary | null;
    inputs: MotionInputSourceObservation[];
  };
  rules: MotionRuleObservation[];
  diagnostics: {
    available: boolean;
    source: "live" | "simulation" | "design" | "illustration";
    mode: "full" | "reduced" | "static";
    paused: boolean;
    activeEffects: string[];
    redactedInputCount: number;
    rotation?: {
      status: string;
      playback: string;
      target: string;
      feedback?: string;
      feedbackIssue?: string;
      feedbackFallback?: string;
      effectiveFeedback?: string;
      parameterIssue?: string;
      fallback?: string;
      parameter?: {
        source: string;
        target: string;
        value?: number;
        clamped?: boolean;
      };
      direction?: {
        source: string;
        value?: MotionScalarValue;
        direction?: string;
      };
      conditions?: {
        path: string;
        op: string;
        field?: string;
        result: boolean | null;
      }[];
      elapsedMs?: number;
      degrees?: number;
      current?: number;
    };
    styles: {
      id: string;
      name: string;
      priority: number;
      status: string;
      decisions: {
        property: string;
        id: string;
        winner: string;
        reason: "won" | "order" | "priority";
        final?: string | number | boolean;
      }[];
    }[];
    reasons: MotionDiagnosticReason[];
    suggestions: MotionRepairSuggestion[];
  };
}

export interface MotionRulesFindQuery {
  nodeIds?: readonly string[];
  kinds?: readonly MotionRuleKind[];
  connectionId?: string;
  deviceId?: string;
  propertyId?: string;
  statuses?: readonly MotionRuleStatus[];
  templateId?: string;
}

export interface MotionRuleIndexItem {
  key: string;
  nodeId: string;
  nodeName: string;
  nodeType: string;
  layer: string;
  kind: MotionRuleKind;
  ruleId?: string;
  detail: string;
  enabled: boolean;
  status: MotionRuleStatus;
  playback?: string;
  templateRef?: { id: string; version: string };
  sources: { connectionId: string; deviceId: string; propertyId: string }[];
  devices: { connectionId: string; deviceId: string }[];
}

export interface MotionFieldsQuery {
  nodeId?: string;
  connectionId?: string;
  deviceId?: string;
  includeConnections?: boolean;
}

export interface MotionFieldsObservation {
  resolvedTarget?: { id: string; name: string; type: string };
  ownerDevice?: MotionDeviceSummary | null;
  effectiveSources: {
    device: MotionDeviceSummary;
    origin?: string;
    sourceId?: string;
    sampledAt?: number;
    receivedAt?: number;
    quality: string;
    valueVisible: boolean;
    authorizedSummary: string;
  }[];
  fields: {
    propertyId: string;
    label: string;
    source: "runningStatus" | "data";
    valueType: string;
    unit: string | null;
    enumEntries: { value: string | number | boolean; desc: string }[];
    device: MotionDeviceSummary;
    quality: string;
    valueVisible: boolean;
    value?: MotionScalarValue;
    authorizedSummary: string;
  }[];
  connections?: { id: string; name: string; enabled: boolean }[];
}

export interface MotionTemplatesFilter {
  kind?: "preset" | "template";
  name?: string;
  templateId?: string;
  nodeId?: string;
}

export interface MotionTemplatesObservation {
  items: {
    id: string;
    version: string;
    name: string;
    kind: "preset" | "template";
    materialType: string;
    ruleKinds: string[];
    referenceCount: number;
    referencedBy: {
      nodeId: string;
      nodeName: string;
      version: string;
      versionMismatch: boolean;
    }[];
  }[];
  missingReferences: {
    nodeId: string;
    nodeName: string;
    templateId: string;
    version: string;
  }[];
}

export interface MotionAgentObservationContext {
  readonly document: ReadonlyEditorDocument;
  readonly materials: readonly MaterialItem[];
  readonly inspectMotion?: (nodeId: string) => MotionReport | undefined;
  readonly readings?: readonly ReadingDiagnostic[];
  readonly canRead?: (nodeId: string, propertyId: string, device?: MotionDevice) => boolean;
  readonly lookupDevice?: (connectionId: string, deviceId: string) => DataDeviceRealtimeItem | null;
  readonly getDeviceName?: (connectionId: string, deviceId: string) => string | undefined;
}

export function toScalarValue(
  value: BindingRuntimeValue | undefined,
): MotionScalarValue | undefined {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }
  return undefined;
}

export function qualityLabel(quality: string): string {
  return motionLabels[quality] ?? quality;
}

export function buildAuthorizedSummary(quality: string, valueVisible: boolean): string {
  if (quality === "authPaused") return "授权暂停（原值不可见）";
  if (!valueVisible) return `质量：${qualityLabel(quality)}（原值未授权，不可见）`;
  return `质量：${qualityLabel(quality)}`;
}

export function safeConnectionName(
  document: ReadonlyEditorDocument,
  connectionId: string,
): string | undefined {
  const connections = document.dataSources.connections;
  if (!Object.prototype.hasOwnProperty.call(connections, connectionId)) return undefined;
  const connection = connections[connectionId];
  return connection ? connection.name : undefined;
}

export function summarizeDevice(
  context: MotionAgentObservationContext,
  device: MotionDevice | undefined,
): MotionDeviceSummary | null {
  if (!device) return null;
  const connectionName = safeConnectionName(context.document, device.connectionId);
  const deviceName = context.getDeviceName?.(device.connectionId, device.deviceId);
  return {
    connectionId: device.connectionId,
    ...(connectionName === undefined ? {} : { connectionName }),
    deviceId: device.deviceId,
    ...(deviceName === undefined ? {} : { deviceName }),
  };
}

export function findReading(
  readings: readonly ReadingDiagnostic[] | undefined,
  device: MotionDevice | undefined,
  propertyId: string,
): ReadingDiagnostic | undefined {
  if (!readings || !device) return undefined;
  return readings.find(
    (item) =>
      item.connectionId === device.connectionId &&
      item.deviceId === device.deviceId &&
      item.propertyId === propertyId,
  );
}

function canReadValue(
  context: MotionAgentObservationContext,
  nodeId: string,
  propertyId: string,
  device: MotionDevice | undefined,
  quality: string,
): boolean {
  if (quality === "authPaused") return false;
  return context.canRead?.(nodeId, propertyId, device) === true;
}

function isSameDevice(a: MotionDevice | undefined, b: MotionDevice | undefined): boolean {
  if (!a || !b) return false;
  return a.connectionId === b.connectionId && a.deviceId === b.deviceId;
}

function buildTemplateRef(
  document: ReadonlyEditorDocument,
  node: ReadonlyEditorDocument["nodes"][number],
): MotionTemplateRefSummary | undefined {
  const ref = node.motionTemplate;
  if (!ref) return undefined;
  const library = document.canvas.motion?.library ?? [];
  const entry = library.find((item) => item.id === ref.id);
  if (!entry) {
    return { id: ref.id, version: ref.version, missing: true };
  }
  return {
    id: ref.id,
    version: ref.version,
    name: entry.name,
    kind: entry.kind,
    libraryVersion: entry.version,
    versionMismatch: entry.version !== ref.version,
  };
}

function resolveParts(
  node: ReadonlyEditorDocument["nodes"][number],
  materials: readonly MaterialItem[],
): MotionPartObservation[] {
  const parts: MotionPartObservation[] = [
    { kind: "body", available: true, source: "builtin" },
    { kind: "marker", available: true, source: "builtin" },
  ];
  const material = materials.find((item) => item.type === node.type);
  const rotation = node.motion?.rotation;
  const resolvedImpeller = resolveImpeller(node, material);
  const bitmapValid =
    !node.bitmapLayers ||
    hasMotionPart(
      node,
      material,
      {
        kind: "impeller",
        partId: resolvedImpeller?.partId ?? "",
        version: resolvedImpeller?.version ?? "",
      },
      materials,
    );

  if (resolvedImpeller && bitmapValid) {
    parts.push({
      kind: "impeller",
      partId: resolvedImpeller.partId,
      version: resolvedImpeller.version,
      available: true,
      pivotX: rotation?.pivotX ?? resolvedImpeller.pivotX,
      pivotY: rotation?.pivotY ?? resolvedImpeller.pivotY,
      source: node.bitmapLayers ? "bitmap_layers" : node.svgPart ? "svg_part" : "material",
    });
  }

  if (material?.valveHandle) {
    parts.push({
      kind: "valve",
      partId: material.valveHandle.partId,
      version: material.valveHandle.version,
      available: true,
      pivotX: rotation?.pivotX ?? material.valveHandle.pivotX,
      pivotY: rotation?.pivotY ?? material.valveHandle.pivotY,
      source: "material",
    });
  }

  const target = rotation?.target;
  if (target && target.kind !== "marker" && !hasMotionPart(node, material, target, materials)) {
    parts.push({
      kind: target.kind,
      partId: target.partId,
      version: target.version,
      available: false,
      source: "configured_missing",
    });
  }

  return parts;
}

function parseRuleIdFromKey(key: string): string | undefined {
  try {
    const parsed = JSON.parse(key) as unknown;
    if (Array.isArray(parsed) && typeof parsed[2] === "string" && parsed[2].length > 0) {
      return parsed[2];
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function buildEntryRuleKinds(entry: DeepReadonly<Pick<MotionEntry, "motion" | "flow">>): string[] {
  const kinds = new Set<string>();
  const motion = entry.motion;
  if (motion?.rotation) kinds.add("rotation");
  if (motion?.styles?.length) kinds.add("styles");
  if (motion?.rangeFill) kinds.add("rangeFill");
  if (motion?.mechanical) kinds.add("mechanical");
  if (motion?.transform) kinds.add("transform");
  if (motion?.emphasis) kinds.add("emphasis");
  if (motion?.travel) kinds.add("travel");
  if (motion?.trace) kinds.add("trace");
  if (motion?.events?.length) kinds.add("events");
  if (motion?.custom) kinds.add("custom");
  if (entry.flow) kinds.add("flow");
  return [...kinds];
}

function addUniqueInput(
  target: MotionInputSourceObservation[],
  seen: Set<string>,
  entry: MotionInputSourceObservation,
): void {
  const key = JSON.stringify([
    entry.slot,
    entry.ruleKind,
    entry.ruleId ?? "",
    entry.propertyId,
    entry.device?.connectionId ?? "",
    entry.device?.deviceId ?? "",
  ]);
  if (seen.has(key)) return;
  seen.add(key);
  target.push(entry);
}

function resolveInputFromConfig(
  context: MotionAgentObservationContext,
  nodeId: string,
  ownerDevice: MotionDevice | undefined,
  slot: MotionInputSlot,
  ruleKind: MotionInputRuleKind,
  propertyId: string,
  explicitDevice?: MotionDevice,
  ruleId?: string,
): MotionInputSourceObservation {
  const device = explicitDevice ?? ownerDevice;
  const reading = findReading(context.readings, device, propertyId);
  const quality = reading?.status ?? (!device || !propertyId ? "missingField" : "waiting");
  const valueVisible = canReadValue(context, nodeId, propertyId, device, quality);
  return {
    slot,
    ruleKind,
    ...(ruleId === undefined ? {} : { ruleId }),
    propertyId,
    device: summarizeDevice(context, device),
    inheritedFromOwner: !explicitDevice && isSameDevice(device, ownerDevice),
    ...(reading?.origin === undefined ? {} : { origin: reading.origin }),
    ...(reading?.sourceId === undefined ? {} : { sourceId: reading.sourceId }),
    ...(reading?.sampledAt === undefined ? {} : { sampledAt: reading.sampledAt }),
    ...(reading?.receivedAt === undefined ? {} : { receivedAt: reading.receivedAt }),
    quality,
    valueVisible,
    authorizedSummary: buildAuthorizedSummary(quality, valueVisible),
  };
}

function collectNodeInputs(
  context: MotionAgentObservationContext,
  node: ReadonlyEditorDocument["nodes"][number],
  ownerDevice: MotionDevice | undefined,
  report: MotionReport | undefined,
): MotionInputSourceObservation[] {
  const inputs: MotionInputSourceObservation[] = [];
  const seen = new Set<string>();
  const styleNameMap = new Map<string, MotionDevice | undefined>();
  for (const style of node.motion?.styles ?? []) {
    styleNameMap.set(style.id, style.device);
  }

  if (report?.rotation) {
    for (const item of report.rotation.inputs) {
      const explicitDevice =
        item.slot === "feedback"
          ? node.motion?.rotation?.feedback?.device
          : item.slot === "parameter" && node.motion?.rotation?.parameter?.source !== "constant"
            ? node.motion?.rotation?.parameter?.device
            : item.slot === "direction"
              ? node.motion?.rotation?.directionInput?.device
              : undefined;
      const valueVisible =
        item.visible && canReadValue(context, node.id, item.propertyId, item.device, item.quality);
      const scalar = toScalarValue(item.value);
      addUniqueInput(inputs, seen, {
        slot: item.slot,
        ruleKind: "rotation",
        propertyId: item.propertyId,
        device: summarizeDevice(context, item.device),
        inheritedFromOwner:
          item.slot === "condition"
            ? false
            : !explicitDevice && isSameDevice(item.device, ownerDevice),
        origin: item.origin,
        ...(item.sourceId === undefined ? {} : { sourceId: item.sourceId }),
        ...(item.sampledAt === undefined ? {} : { sampledAt: item.sampledAt }),
        ...(item.receivedAt === undefined ? {} : { receivedAt: item.receivedAt }),
        quality: item.quality,
        valueVisible,
        ...(valueVisible && scalar !== undefined ? { value: scalar } : {}),
        authorizedSummary: buildAuthorizedSummary(item.quality, valueVisible),
      });
    }
  } else if (node.motion?.rotation) {
    const rotation = node.motion.rotation;
    if (rotation.feedback?.propertyId) {
      addUniqueInput(
        inputs,
        seen,
        resolveInputFromConfig(
          context,
          node.id,
          ownerDevice,
          "feedback",
          "rotation",
          rotation.feedback.propertyId,
          rotation.feedback.device,
        ),
      );
    }
    if (rotation.parameter && rotation.parameter.source !== "constant") {
      addUniqueInput(
        inputs,
        seen,
        resolveInputFromConfig(
          context,
          node.id,
          ownerDevice,
          "parameter",
          "rotation",
          rotation.parameter.propertyId,
          rotation.parameter.device,
        ),
      );
    }
    if (rotation.directionInput) {
      addUniqueInput(
        inputs,
        seen,
        resolveInputFromConfig(
          context,
          node.id,
          ownerDevice,
          "direction",
          "rotation",
          rotation.directionInput.propertyId,
          rotation.directionInput.device,
        ),
      );
    }
  }

  if (report?.styles.length) {
    for (const style of report.styles) {
      const item = style.field;
      const explicitDevice = styleNameMap.get(style.id);
      const valueVisible =
        item.visible && canReadValue(context, node.id, item.propertyId, item.device, item.quality);
      const scalar = toScalarValue(item.value);
      addUniqueInput(inputs, seen, {
        slot: "style",
        ruleKind: "styles",
        ruleId: style.id,
        propertyId: item.propertyId,
        device: summarizeDevice(context, item.device),
        inheritedFromOwner: !explicitDevice && isSameDevice(item.device, ownerDevice),
        origin: item.origin,
        ...(item.sourceId === undefined ? {} : { sourceId: item.sourceId }),
        ...(item.sampledAt === undefined ? {} : { sampledAt: item.sampledAt }),
        ...(item.receivedAt === undefined ? {} : { receivedAt: item.receivedAt }),
        quality: item.quality,
        valueVisible,
        ...(valueVisible && scalar !== undefined ? { value: scalar } : {}),
        authorizedSummary: buildAuthorizedSummary(item.quality, valueVisible),
      });
    }
  } else {
    for (const style of node.motion?.styles ?? []) {
      addUniqueInput(
        inputs,
        seen,
        resolveInputFromConfig(
          context,
          node.id,
          ownerDevice,
          "style",
          "styles",
          style.propertyId,
          style.device,
          style.id,
        ),
      );
    }
  }

  if (node.motion?.rangeFill) {
    addUniqueInput(
      inputs,
      seen,
      resolveInputFromConfig(
        context,
        node.id,
        ownerDevice,
        "rangeFill",
        "rangeFill",
        node.motion.rangeFill.propertyId,
        node.motion.rangeFill.device,
      ),
    );
  }
  if (node.motion?.mechanical?.propertyId) {
    addUniqueInput(
      inputs,
      seen,
      resolveInputFromConfig(
        context,
        node.id,
        ownerDevice,
        "mechanical",
        "mechanical",
        node.motion.mechanical.propertyId,
        node.motion.mechanical.device,
      ),
    );
  }
  if (node.motion?.travel?.mode === "measured" && node.motion.travel.propertyId) {
    addUniqueInput(
      inputs,
      seen,
      resolveInputFromConfig(
        context,
        node.id,
        ownerDevice,
        "travel",
        "travel",
        node.motion.travel.propertyId,
        node.motion.travel.device,
      ),
    );
  }
  if (node.geometryData?.flowBinding) {
    const binding = node.geometryData.flowBinding;
    addUniqueInput(
      inputs,
      seen,
      resolveInputFromConfig(context, node.id, ownerDevice, "flow", "flow", binding.propertyId, {
        connectionId: binding.connectionId,
        deviceId: binding.deviceId,
      }),
    );
  }
  if (node.geometryData?.flowSpeedBinding) {
    const binding = node.geometryData.flowSpeedBinding;
    addUniqueInput(
      inputs,
      seen,
      resolveInputFromConfig(
        context,
        node.id,
        ownerDevice,
        "flowSpeed",
        "flow",
        binding.propertyId,
        { connectionId: binding.connectionId, deviceId: binding.deviceId },
      ),
    );
  }

  return inputs;
}

function buildReasonsAndSuggestions(
  node: ReadonlyEditorDocument["nodes"][number],
  report: MotionReport | undefined,
  inputs: readonly MotionInputSourceObservation[],
  parts: readonly MotionPartObservation[],
): {
  reasons: MotionDiagnosticReason[];
  suggestions: MotionRepairSuggestion[];
  redactedInputCount: number;
} {
  const reasons: MotionDiagnosticReason[] = [];
  const suggestions: MotionRepairSuggestion[] = [];
  const addedSuggestions = new Set<string>();
  const addSuggestion = (suggestion: MotionRepairSuggestion) => {
    const key = JSON.stringify([
      suggestion.code,
      suggestion.targetSlot,
      suggestion.ruleId,
      suggestion.propertyId,
    ]);
    if (addedSuggestions.has(key)) return;
    addedSuggestions.add(key);
    suggestions.push(suggestion);
  };

  const redactedInputCount = inputs.filter((input) => !input.valueVisible).length;
  const hasAuthPaused = inputs.some((input) => input.quality === "authPaused");

  if (report?.paused || report?.rotation?.playback === "paused") {
    reasons.push({
      code: "playback_paused",
      severity: "info",
      message: "当前播放已暂停，动效画面保持静止，恢复播放后按最新状态更新。",
      ruleKind: "rotation",
    });
    addSuggestion({
      code: "resume_playback",
      message: "请恢复整图或当前对象的播放控制以查看实时动效。",
    });
  }

  if (report?.mode === "static") {
    reasons.push({
      code: "static_mode",
      severity: "info",
      message: "当前处于静态观看模式，动画效果已停止，仅保留状态与读数判读。",
    });
    addSuggestion({
      code: "check_viewer_mode",
      message: "如需观察运动效果，请将观看偏好从静态模式切回完整播放。",
    });
  } else if (report?.mode === "reduced") {
    reasons.push({
      code: "reduced_motion",
      severity: "info",
      message: "当前处于减少运动模式，连续装饰动效已降低。",
    });
  }

  if (report?.source === "design") {
    reasons.push({
      code: "design_mode",
      severity: "info",
      message: "当前处于设计态（编辑模式未试播），默认保持静止。",
    });
    addSuggestion({
      code: "enter_preview_or_display",
      message: "如需查看运行表现，请开启单规则/对象试播或切换到预览、展示模式。",
    });
  }

  const missingPart = parts.find((part) => !part.available);
  if (missingPart || report?.rotation?.playback === "missingPart") {
    reasons.push({
      code: "missing_part",
      severity: "error",
      message: `缺少动效目标部件 ${missingPart?.kind ?? report?.rotation?.target ?? ""}${missingPart?.partId ? ` (${missingPart.partId})` : ""}。`,
      ruleKind: "rotation",
    });
    addSuggestion({
      code: "check_part_definition",
      message: "请检查物料部件定义或将动效目标改为可用的主体/状态标记。",
      targetSlot: "target",
    });
  }

  const rotationRule = node.motion?.rotation;
  const rotationReport = report?.rotation;
  if (rotationRule && !rotationRule.enabled) {
    reasons.push({
      code: "rule_disabled",
      severity: "info",
      message: "旋转动效规则已禁用。",
      ruleKind: "rotation",
    });
    addSuggestion({
      code: "enable_rule",
      message: "如配置已就绪，请在动效面板中启用该旋转规则。",
      targetSlot: "rotation",
    });
  }

  if (rotationReport) {
    if (rotationReport.playback === "delayed") {
      reasons.push({
        code: "condition_delayed",
        severity: "info",
        message: "触发条件已进入，但尚未达到进入延迟或防抖时间。",
        ruleKind: "rotation",
      });
    }
    if (rotationReport.playback === "waiting" && !rotationReport.parameterIssue) {
      reasons.push({
        code: "waiting_for_data",
        severity: "info",
        message: "正在等待首包设备数据，不伪造运行状态。",
        ruleKind: "rotation",
      });
    }
    if (rotationReport.feedback === "offline") {
      reasons.push({
        code: "feedback_offline",
        severity: "warning",
        message: "设备运行反馈为离线，依赖运行的旋转已停止。",
        ruleKind: "rotation",
        slot: "feedback",
        propertyId: rotationRule?.feedback?.propertyId,
      });
    } else if (rotationReport.feedback === "stopped") {
      reasons.push({
        code: "feedback_stopped",
        severity: "info",
        message: "设备运行反馈为停机，旋转保持停止。",
        ruleKind: "rotation",
        slot: "feedback",
        propertyId: rotationRule?.feedback?.propertyId,
      });
    } else if (rotationReport.feedbackIssue) {
      reasons.push({
        code: "feedback_issue",
        severity: "warning",
        message: `运行反馈输入异常：${qualityLabel(rotationReport.feedbackIssue)}。`,
        ruleKind: "rotation",
        slot: "feedback",
        propertyId: rotationRule?.feedback?.propertyId,
        issue: rotationReport.feedbackIssue,
        ...(rotationReport.feedbackFallback === undefined
          ? {}
          : { fallback: rotationReport.feedbackFallback }),
      });
      addSuggestion({
        code: "check_feedback_binding",
        message: "请检查运行反馈字段的数据来源与失效策略。",
        targetSlot: "feedback",
        propertyId: rotationRule?.feedback?.propertyId,
      });
    }

    const parameterInput = inputs.find(
      (input) => input.ruleKind === "rotation" && input.slot === "parameter",
    );
    const parameterIssue =
      rotationReport.parameterIssue ??
      (parameterInput && parameterInput.quality !== "ok" && parameterInput.quality !== "waiting"
        ? parameterInput.quality
        : undefined);
    if (
      parameterIssue &&
      parameterIssue !== "authPaused" &&
      rotationRule?.parameter?.source !== "constant"
    ) {
      const propertyId = rotationRule?.parameter?.propertyId;
      reasons.push({
        code: "missing_speed",
        severity: "warning",
        message:
          rotationReport.feedback === "running"
            ? `运行反馈已命中，但转速输入异常（${qualityLabel(parameterIssue)}），叶轮已停止转动。`
            : `转速输入异常（${qualityLabel(parameterIssue)}）。`,
        ruleKind: "rotation",
        slot: "parameter",
        ...(propertyId === undefined ? {} : { propertyId }),
        issue: parameterIssue,
        ...(rotationReport.fallback === undefined ? {} : { fallback: rotationReport.fallback }),
      });
      addSuggestion({
        code: "check_speed_binding",
        message: "请核对转速字段绑定与数据源读数，或调整转速失效策略（如示意图固定转速）。",
        targetSlot: "parameter",
        ...(propertyId === undefined ? {} : { propertyId }),
      });
    }
  } else if (rotationRule?.parameter && rotationRule.parameter.source !== "constant") {
    const parameterInput = inputs.find(
      (input) => input.ruleKind === "rotation" && input.slot === "parameter",
    );
    if (
      parameterInput &&
      parameterInput.quality !== "ok" &&
      parameterInput.quality !== "waiting" &&
      parameterInput.quality !== "authPaused"
    ) {
      reasons.push({
        code: "missing_speed",
        severity: "warning",
        message: `转速输入异常（${qualityLabel(parameterInput.quality)}）。`,
        ruleKind: "rotation",
        slot: "parameter",
        propertyId: parameterInput.propertyId,
        issue: parameterInput.quality,
      });
      addSuggestion({
        code: "check_speed_binding",
        message: "请核对转速字段绑定与数据源读数，或配置失效策略。",
        targetSlot: "parameter",
        propertyId: parameterInput.propertyId,
      });
    }
  }

  const styleNameById = new Map<string, string>();
  for (const style of node.motion?.styles ?? []) {
    styleNameById.set(style.id, style.name);
  }
  for (const style of report?.styles ?? []) {
    if (style.status === "disabled") {
      reasons.push({
        code: "rule_disabled",
        severity: "info",
        message: `样式规则「${style.name}」已禁用。`,
        ruleKind: "styles",
        ruleId: style.id,
        ruleName: style.name,
      });
    } else if (style.status === "degraded") {
      reasons.push({
        code: "style_degraded",
        severity: "warning",
        message: `样式规则「${style.name}」数据质量下降或缺失输入。`,
        ruleKind: "styles",
        ruleId: style.id,
        ruleName: style.name,
        propertyId: style.field.propertyId,
        issue: style.field.quality,
      });
      addSuggestion({
        code: "check_style_input",
        message: `请检查样式规则「${style.name}」绑定的字段 ${style.field.propertyId}。`,
        targetSlot: "style",
        ruleId: style.id,
        propertyId: style.field.propertyId,
      });
    } else if (style.status === "unmatched") {
      reasons.push({
        code: "rule_unmatched",
        severity: "info",
        message: `样式规则「${style.name}」当前未命中条件。`,
        ruleKind: "styles",
        ruleId: style.id,
        ruleName: style.name,
      });
    } else if (style.status === "overridden" || style.status === "active") {
      for (const decision of style.decisions) {
        if (decision.reason === "won") continue;
        const winnerName = styleNameById.get(decision.winner) ?? decision.winner;
        const reasonLabel = decision.reason === "priority" ? "更高优先级" : "同级规则顺序";
        reasons.push({
          code: "rule_overridden",
          severity: "info",
          message: `样式规则「${style.name}」的 ${decision.property} 属性被${reasonLabel}规则「${winnerName}」覆盖。`,
          ruleKind: "styles",
          ruleId: style.id,
          ruleName: style.name,
          property: decision.property,
          overriddenBy: decision.reason,
          winnerRuleId: decision.winner,
          winnerRuleName: winnerName,
        });
        addSuggestion({
          code: "adjust_rule_priority",
          message: `如需让「${style.name}」生效，可调整其优先级或同级顺序，使之高于「${winnerName}」。`,
          targetSlot: "style",
          ruleId: style.id,
        });
      }
    }
  }

  if (hasAuthPaused) {
    reasons.push({
      code: "auth_paused",
      severity: "warning",
      message: "部分数据来源处于授权暂停状态，未展示原始读数。",
    });
    addSuggestion({
      code: "check_authorization",
      message: "请联系宿主检查数据读取授权后再查看原值；Agent 不读取凭证。",
    });
  }

  if (redactedInputCount > 0) {
    reasons.push({
      code: "value_redacted",
      severity: "info",
      message: `有 ${redactedInputCount} 项输入未授权读取原值，仅返回获准状态摘要。`,
    });
    addSuggestion({
      code: "request_value_permission",
      message: "如需查看具体读数，请由宿主授予对应字段的读取权限。",
    });
  }

  return { reasons, suggestions, redactedInputCount };
}

export function inspectNodeMotionForAgent(
  context: MotionAgentObservationContext,
  nodeId: string,
): MotionInspectObservation | null {
  const node = context.document.nodes.find((item) => item.id === nodeId);
  if (!node) return null;
  const bindings = context.document.dataSources.bindings;
  const ownerDevice = Object.prototype.hasOwnProperty.call(bindings, nodeId)
    ? bindings[nodeId]
    : undefined;
  const report = context.inspectMotion?.(nodeId);
  const parts = resolveParts(node, context.materials);
  const inputs = collectNodeInputs(context, node, ownerDevice, report);
  const templateRef = buildTemplateRef(context.document, node);
  const styleMeta = new Map(
    (node.motion?.styles ?? []).map((style) => [
      style.id,
      { name: style.name, priority: style.priority },
    ]),
  );

  const rules: MotionRuleObservation[] = listMotionRules(
    context.document,
    context.materials,
    context.inspectMotion,
  )
    .filter((row) => row.nodeId === nodeId)
    .map((row) => {
      const ruleId = parseRuleIdFromKey(row.key);
      const style = row.kind === "styles" && ruleId ? styleMeta.get(ruleId) : undefined;
      return {
        key: row.key,
        kind: row.kind,
        ...(ruleId === undefined ? {} : { ruleId }),
        ...(style ? { name: style.name, priority: style.priority } : {}),
        detail: row.detail,
        enabled: row.enabled,
        status: row.status,
        ...(row.playback === undefined ? {} : { playback: row.playback }),
        ...(row.kind === "rotation" && node.motion?.rotation?.target?.kind
          ? { target: node.motion.rotation.target.kind }
          : {}),
        ...(node.motionTemplate ? { templateRef: { ...node.motionTemplate } } : {}),
      };
    });

  const { reasons, suggestions, redactedInputCount } = buildReasonsAndSuggestions(
    node,
    report,
    inputs,
    parts,
  );

  const allInputsVisible =
    inputs.length > 0
      ? inputs.every((input) => input.valueVisible)
      : node.motion?.rotation?.parameter?.source === "constant";
  const parameterInput = inputs.find(
    (input) => input.ruleKind === "rotation" && input.slot === "parameter",
  );
  const directionInput = inputs.find(
    (input) => input.ruleKind === "rotation" && input.slot === "direction",
  );
  const parameterVisible =
    node.motion?.rotation?.parameter?.source === "constant" ||
    parameterInput?.valueVisible === true;
  const directionVisible = directionInput?.valueVisible === true;

  return {
    resolvedTarget: {
      id: node.id,
      name: node.name,
      type: node.type,
      visible: node.visual.visible,
      materialType: node.type,
      ...(templateRef === undefined ? {} : { templateRef }),
    },
    parts,
    effectiveSources: {
      ownerDevice: summarizeDevice(context, ownerDevice),
      inputs,
    },
    rules,
    diagnostics: {
      available: report !== undefined,
      source: report?.source ?? "design",
      mode: report?.mode ?? "full",
      paused: report?.paused ?? false,
      activeEffects: [...(report?.activeEffects ?? [])],
      redactedInputCount,
      ...(report?.rotation
        ? {
            rotation: {
              status: report.rotation.status,
              playback: report.rotation.playback,
              target: report.rotation.target,
              ...(report.rotation.feedback === undefined
                ? {}
                : { feedback: report.rotation.feedback }),
              ...(report.rotation.feedbackIssue === undefined
                ? {}
                : { feedbackIssue: report.rotation.feedbackIssue }),
              ...(report.rotation.feedbackFallback === undefined
                ? {}
                : { feedbackFallback: report.rotation.feedbackFallback }),
              ...(report.rotation.effectiveFeedback === undefined
                ? {}
                : { effectiveFeedback: report.rotation.effectiveFeedback }),
              ...(report.rotation.parameterIssue === undefined
                ? {}
                : { parameterIssue: report.rotation.parameterIssue }),
              ...(report.rotation.fallback === undefined
                ? {}
                : { fallback: report.rotation.fallback }),
              ...(report.rotation.parameter
                ? {
                    parameter: {
                      source: report.rotation.parameter.source,
                      target: report.rotation.parameter.target,
                      ...(parameterVisible && report.rotation.parameter.value !== undefined
                        ? { value: report.rotation.parameter.value }
                        : {}),
                      ...(parameterVisible && report.rotation.parameter.clamped !== undefined
                        ? { clamped: report.rotation.parameter.clamped }
                        : {}),
                    },
                  }
                : {}),
              ...(report.rotation.direction
                ? {
                    direction: {
                      source: report.rotation.direction.source,
                      ...(directionVisible && report.rotation.direction.value !== undefined
                        ? {
                            value: toScalarValue(report.rotation.direction.value),
                          }
                        : {}),
                      ...(directionVisible && report.rotation.direction.direction !== undefined
                        ? { direction: report.rotation.direction.direction }
                        : {}),
                    },
                  }
                : {}),
              ...(report.rotation.conditions
                ? {
                    conditions: report.rotation.conditions.map((step) => ({
                      path: step.path,
                      op: step.op,
                      ...(step.field === undefined ? {} : { field: step.field }),
                      result: step.result,
                    })),
                  }
                : {}),
              ...(report.rotation.elapsedMs === undefined
                ? {}
                : { elapsedMs: report.rotation.elapsedMs }),
              ...(allInputsVisible && report.rotation.degrees !== undefined
                ? { degrees: report.rotation.degrees }
                : {}),
              ...(allInputsVisible && report.rotation.current !== undefined
                ? { current: report.rotation.current }
                : {}),
            },
          }
        : {}),
      styles: (report?.styles ?? []).map((style) => ({
        id: style.id,
        name: style.name,
        priority: style.priority,
        status: style.status,
        decisions: style.decisions.map((decision) => ({
          property: decision.property,
          id: decision.id,
          winner: decision.winner,
          reason: decision.reason,
          ...(decision.final !== undefined &&
          (typeof decision.final === "string" ||
            typeof decision.final === "number" ||
            typeof decision.final === "boolean")
            ? { final: decision.final }
            : {}),
        })),
      })),
      reasons,
      suggestions,
    },
  };
}

export function findMotionRulesForAgent(
  context: MotionAgentObservationContext,
  query: MotionRulesFindQuery = {},
): MotionRuleIndexItem[] {
  const nodesById = new Map(context.document.nodes.map((node) => [node.id, node]));
  const nodeIds = query.nodeIds ? new Set(query.nodeIds) : undefined;
  const kinds = query.kinds ? new Set(query.kinds) : undefined;
  const statuses = query.statuses ? new Set(query.statuses) : undefined;

  return listMotionRules(context.document, context.materials, context.inspectMotion)
    .filter((row) => {
      const node = nodesById.get(row.nodeId);
      if (nodeIds && !nodeIds.has(row.nodeId)) return false;
      if (kinds && !kinds.has(row.kind)) return false;
      if (statuses && !statuses.has(row.status)) return false;
      if (query.templateId && node?.motionTemplate?.id !== query.templateId) return false;
      if (query.connectionId) {
        const matchesSource = row.fields.some(
          ([connectionId]) => connectionId === query.connectionId,
        );
        const matchesDevice = row.devices.some(
          ([connectionId]) => connectionId === query.connectionId,
        );
        if (!matchesSource && !matchesDevice) return false;
      }
      if (query.deviceId) {
        const matchesSource = row.fields.some(([, deviceId]) => deviceId === query.deviceId);
        const matchesDevice = row.devices.some(([, deviceId]) => deviceId === query.deviceId);
        if (!matchesSource && !matchesDevice) return false;
      }
      if (query.propertyId) {
        const matchesProperty = row.fields.some(
          ([, , propertyId]) => propertyId === query.propertyId,
        );
        if (!matchesProperty) return false;
      }
      return true;
    })
    .map((row) => {
      const node = nodesById.get(row.nodeId);
      const ruleId = parseRuleIdFromKey(row.key);
      return {
        key: row.key,
        nodeId: row.nodeId,
        nodeName: node?.name ?? row.nodeId,
        nodeType: node?.type ?? "unknown",
        layer: row.layer,
        kind: row.kind,
        ...(ruleId === undefined ? {} : { ruleId }),
        detail: row.detail,
        enabled: row.enabled,
        status: row.status,
        ...(row.playback === undefined ? {} : { playback: row.playback }),
        ...(node?.motionTemplate ? { templateRef: { ...node.motionTemplate } } : {}),
        sources: row.fields.map(([connectionId, deviceId, propertyId]) => ({
          connectionId,
          deviceId,
          propertyId,
        })),
        devices: row.devices.map(([connectionId, deviceId]) => ({ connectionId, deviceId })),
      };
    });
}

export function listMotionFieldsForAgent(
  context: MotionAgentObservationContext,
  input: MotionFieldsQuery = {},
): MotionFieldsObservation {
  const bindings = context.document.dataSources.bindings;
  const node = input.nodeId
    ? context.document.nodes.find((item) => item.id === input.nodeId)
    : undefined;
  const ownerDevice = node
    ? Object.prototype.hasOwnProperty.call(bindings, node.id)
      ? bindings[node.id]
      : undefined
    : undefined;

  const targetDevices = new Map<string, MotionDevice>();
  const addDevice = (device: MotionDevice | undefined) => {
    if (!device) return;
    targetDevices.set(JSON.stringify([device.connectionId, device.deviceId]), device);
  };

  if (input.connectionId && input.deviceId) {
    addDevice({ connectionId: input.connectionId, deviceId: input.deviceId });
  } else if (node) {
    addDevice(ownerDevice);
    const rules = findMotionRulesForAgent(context, { nodeIds: [node.id] });
    for (const rule of rules) {
      for (const device of rule.devices) {
        if (device.connectionId && device.deviceId) addDevice(device);
      }
    }
  }

  const effectiveSources: MotionFieldsObservation["effectiveSources"] = [];
  const fields: MotionFieldsObservation["fields"] = [];
  const nodeIdForAuth = node?.id ?? "";

  for (const device of targetDevices.values()) {
    const deviceSummary = summarizeDevice(context, device)!;
    const deviceReadings = (context.readings ?? []).filter(
      (item) => item.connectionId === device.connectionId && item.deviceId === device.deviceId,
    );
    const readingPriority = (status: string): number => {
      if (status === "authPaused") return 4;
      if (status === "ok") return 0;
      if (status === "waiting") return 1;
      return 3;
    };
    const worstReading = deviceReadings.reduce<ReadingDiagnostic | undefined>(
      (worst, candidate) =>
        !worst || readingPriority(candidate.status) > readingPriority(worst.status)
          ? candidate
          : worst,
      undefined,
    );
    const sourceQuality = worstReading?.status ?? "waiting";
    const sourceVisible = deviceReadings.length
      ? deviceReadings.every((item) =>
          canReadValue(context, nodeIdForAuth, item.propertyId, device, item.status),
        )
      : false;
    const commonOrigin =
      deviceReadings.length > 0 &&
      deviceReadings.every((item) => item.origin === deviceReadings[0]?.origin)
        ? deviceReadings[0]?.origin
        : undefined;
    effectiveSources.push({
      device: deviceSummary,
      ...(commonOrigin === undefined ? {} : { origin: commonOrigin }),
      ...(worstReading?.sourceId === undefined ? {} : { sourceId: worstReading.sourceId }),
      ...(worstReading?.sampledAt === undefined ? {} : { sampledAt: worstReading.sampledAt }),
      ...(worstReading?.receivedAt === undefined ? {} : { receivedAt: worstReading.receivedAt }),
      quality: sourceQuality,
      valueVisible: sourceVisible,
      authorizedSummary: buildAuthorizedSummary(sourceQuality, sourceVisible),
    });

    const record = context.lookupDevice?.(device.connectionId, device.deviceId) ?? null;
    if (!record) continue;
    for (const prop of discoverDeviceRealtimeProperties(record)) {
      const reading = findReading(context.readings, device, prop.key);
      const quality =
        reading?.status ??
        (prop.value === null ? "empty" : prop.value === undefined ? "waiting" : "ok");
      const valueVisible = canReadValue(context, nodeIdForAuth, prop.key, device, quality);
      const scalar = toScalarValue(prop.value);
      fields.push({
        propertyId: prop.key,
        label: prop.label,
        source: prop.source,
        valueType: prop.valueType,
        unit: prop.unit,
        enumEntries: prop.enumEntries.map((entry) => ({
          value: entry.value,
          desc: entry.desc,
        })),
        device: deviceSummary,
        quality,
        valueVisible,
        ...(valueVisible && scalar !== undefined ? { value: scalar } : {}),
        authorizedSummary: buildAuthorizedSummary(quality, valueVisible),
      });
    }
  }

  const connections = input.includeConnections
    ? Object.values(context.document.dataSources.connections).map((connection) => ({
        id: connection.id,
        name: connection.name,
        enabled: Boolean(connection.deviceEndpoints?.deviceRealtime),
      }))
    : undefined;

  return {
    ...(node ? { resolvedTarget: { id: node.id, name: node.name, type: node.type } } : {}),
    ...(node ? { ownerDevice: summarizeDevice(context, ownerDevice) } : {}),
    effectiveSources,
    fields,
    ...(connections === undefined ? {} : { connections }),
  };
}

export function listMotionTemplatesForAgent(
  context: MotionAgentObservationContext,
  filter: MotionTemplatesFilter = {},
): MotionTemplatesObservation {
  const library = context.document.canvas.motion?.library ?? [];
  const libraryById = new Map(library.map((entry) => [entry.id, entry]));
  const normalizedName = filter.name?.toLocaleLowerCase();

  const items = library
    .filter((entry) => {
      if (filter.kind && entry.kind !== filter.kind) return false;
      if (filter.templateId && entry.id !== filter.templateId) return false;
      if (normalizedName && !entry.name.toLocaleLowerCase().includes(normalizedName)) return false;
      if (filter.nodeId) {
        const node = context.document.nodes.find((candidate) => candidate.id === filter.nodeId);
        if (!node || node.motionTemplate?.id !== entry.id) return false;
      }
      return true;
    })
    .map((entry) => {
      const referencedBy = context.document.nodes
        .filter((node) => node.motionTemplate?.id === entry.id)
        .map((node) => ({
          nodeId: node.id,
          nodeName: node.name,
          version: node.motionTemplate!.version,
          versionMismatch: node.motionTemplate!.version !== entry.version,
        }));
      return {
        id: entry.id,
        version: entry.version,
        name: entry.name,
        kind: entry.kind,
        materialType: entry.type,
        ruleKinds: buildEntryRuleKinds(entry),
        referenceCount: referencedBy.length,
        referencedBy,
      };
    });

  const missingReferences = context.document.nodes
    .filter((node) => {
      if (!node.motionTemplate) return false;
      if (filter.nodeId && node.id !== filter.nodeId) return false;
      if (filter.templateId && node.motionTemplate.id !== filter.templateId) return false;
      return !libraryById.has(node.motionTemplate.id);
    })
    .map((node) => ({
      nodeId: node.id,
      nodeName: node.name,
      templateId: node.motionTemplate!.id,
      version: node.motionTemplate!.version,
    }));

  return { items, missingReferences };
}
