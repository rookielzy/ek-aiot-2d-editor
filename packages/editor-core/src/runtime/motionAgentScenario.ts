import {
  createApplySequencePlanCommand,
  createSaveScenarioCommand,
} from "../commands/motionCommands";
import { cloneEditorDocument, validateEditorDocument } from "../commands/documentValue";
import type { DocumentCommand, ReadonlyEditorDocument } from "../commands/types";
import {
  discoverDeviceRealtimeProperties,
  type DiscoveredDeviceRealtimeProperty,
} from "../data-sources/runtime-bridge";
import {
  cloneSequenceStep,
  sequenceRelations,
  simulationKinds,
  validEasing,
  validScenarios,
  type Easing,
  type ScenarioFrame,
  type ScenarioInput,
  type SequenceInput,
  type SequenceKey,
  type SequenceStep,
  type SimulationScenario,
} from "../types/scenario";
import type { CanvasPurpose } from "../types/schema";
import type { MotionAgentMutationContext, MotionAgentMutationError } from "./motionAgentMutation";
import { collectRequiredBindingSources } from "./requiredBindingKeys";
import { planSequence } from "./sequence";

export type MotionSimulationKind = (typeof simulationKinds)[number];

export interface MotionScenarioInputDraft {
  connectionId: string;
  deviceId: string;
  propertyId: string;
  kind: MotionSimulationKind;
  value: string | number | boolean | null;
}

export interface MotionSequenceKeyDraft {
  at: number;
  value: number;
  easing?: Easing;
}

export interface MotionSequenceInputDraft extends MotionScenarioInputDraft {
  keyframes?: readonly MotionSequenceKeyDraft[];
}

export interface MotionSequenceStepDraft {
  targetId: string;
  duration: number;
  inputs: readonly MotionSequenceInputDraft[];
  groups?: readonly string[];
  after?: string;
  cycles?: number;
  relation?: (typeof sequenceRelations)[number]["name"];
  threshold?: number;
  signal?: string;
  timeoutMs?: number;
  onTimeout?: "stop" | "continue";
  delay?: number;
}

export interface MotionScenarioFrameDraft {
  at: number;
  inputs: readonly MotionScenarioInputDraft[];
}

export type MotionScenarioPlanInput =
  | {
      kind: "sequence";
      steps: readonly MotionSequenceStepDraft[];
      clearTargetIds?: readonly string[];
    }
  | {
      kind: "scenario";
      name: string;
      frames: readonly MotionScenarioFrameDraft[];
      overwriteExisting?: boolean;
    };

export interface MotionSequenceApplyInput {
  steps: readonly MotionSequenceStepDraft[];
  clearTargetIds?: readonly string[];
}

export interface MotionScenarioSaveInput {
  name: string;
  frames: readonly MotionScenarioFrameDraft[];
  overwriteExisting?: boolean;
}

export interface MotionSimulationMarker {
  isSimulated: true;
  source: "artificial_inputs";
  canvasPurpose: CanvasPurpose;
  liveSnapshotIncluded: false;
  deviceControlAllowed: false;
  label: string;
}

export type MotionScenarioIssueCode =
  | "missing_target"
  | "duplicate_target"
  | "missing_predecessor"
  | "dependency_cycle"
  | "unreachable_wait"
  | "inconsistent_group_parent"
  | "invalid_timing"
  | "invalid_keyframes"
  | "invalid_easing"
  | "missing_connection"
  | "unbound_input"
  | "duplicate_input"
  | "missing_field"
  | "invalid_input_type"
  | "invalid_fault_value"
  | "invalid_enum_value"
  | "invalid_scenario_name"
  | "scenario_already_exists"
  | "non_monotonic_frames"
  | "invalid_sequence_step"
  | "guaranteed_timeout_stop";

export interface MotionScenarioIssue {
  severity: "error" | "warning";
  code: MotionScenarioIssueCode;
  message: string;
  targetId?: string;
  frameIndex?: number;
  at?: number;
  after?: string;
  group?: string;
  signal?: string;
  connectionId?: string;
  deviceId?: string;
  propertyId?: string;
  cyclePath?: string[];
  repairHint?: string;
}

export interface MotionSequenceTimelineItem {
  targetId: string;
  targetName: string;
  startAt: number | null;
  endAt: number | null;
  duration: number;
  cycles: number;
  after?: string;
  relation?: (typeof sequenceRelations)[number]["name"];
  groups?: string[];
  waiting: boolean;
}

export interface MotionScenarioTimelineItem {
  frameIndex: number;
  at: number;
  inputCount: number;
  faultKinds: MotionSimulationKind[];
  targetNodeIds: string[];
}

export interface MotionScenarioWaitingSignals {
  conditions: string[];
  events: string[];
}

export type MotionScenarioApprovalReason =
  | "at_least_10_objects"
  | "at_least_3_and_quarter_document"
  | "clears_existing_sequence_steps"
  | "overwrites_existing_scenario";

export interface MotionScenarioPreviewData {
  kind: "sequence" | "scenario";
  valid: boolean;
  simulationMarker: MotionSimulationMarker;
  issues: MotionScenarioIssue[];
  durationMs: number | null;
  openEnded: boolean;
  affectedNodeIds: string[];
  sequenceTimeline?: MotionSequenceTimelineItem[];
  scenarioTimeline?: MotionScenarioTimelineItem[];
  waitingSignals?: MotionScenarioWaitingSignals;
  scenarioName?: string;
  existingScenarioWillBeOverwritten?: boolean;
  impact: {
    affectedObjectCount: number;
    documentObjectCount: number;
    documentFraction: number;
    requiresApproval: boolean;
    approvalReasons: MotionScenarioApprovalReason[];
  };
}

export type MotionScenarioPreviewResult =
  | { ok: true; data: MotionScenarioPreviewData; summary: string }
  | { ok: false; status: "failed" | "rejected"; error: MotionAgentMutationError };

export interface MotionSequenceApplyOutput {
  simulationMarker: MotionSimulationMarker;
  appliedTargetIds: string[];
  clearedTargetIds: string[];
  stepCount: number;
  durationMs: number | null;
  openEnded: boolean;
  timeline: MotionSequenceTimelineItem[];
  waitingSignals: MotionScenarioWaitingSignals;
  warnings: MotionScenarioIssue[];
}

export type MotionSequenceApplyPreparationResult =
  | {
      ok: true;
      command: DocumentCommand;
      summary: string;
      output: MotionSequenceApplyOutput;
    }
  | {
      ok: false;
      status: "failed" | "rejected";
      error: MotionAgentMutationError;
    };

export interface MotionScenarioSaveOutput {
  simulationMarker: MotionSimulationMarker;
  name: string;
  overwroteExisting: boolean;
  frameCount: number;
  durationMs: number;
  affectedNodeIds: string[];
  timeline: MotionScenarioTimelineItem[];
}

export type MotionScenarioSavePreparationResult =
  | {
      ok: true;
      command: DocumentCommand;
      summary: string;
      output: MotionScenarioSaveOutput;
    }
  | {
      ok: false;
      status: "failed" | "rejected";
      error: MotionAgentMutationError;
    };

const FAULT_KINDS = new Set<MotionSimulationKind>([
  "missing",
  "empty",
  "expired",
  "offline",
  "bad",
]);

function sourceKey(connectionId: string, deviceId: string, propertyId: string): string {
  return JSON.stringify([connectionId, deviceId, propertyId]);
}

function simulationMarker(document: ReadonlyEditorDocument): MotionSimulationMarker {
  return {
    isSimulated: true,
    source: "artificial_inputs",
    canvasPurpose: document.canvas.motion?.purpose ?? "monitoring",
    liveSnapshotIncluded: false,
    deviceControlAllowed: false,
    label: "模拟演示（仅人工输入，不保存现场快照、不控制设备）",
  };
}

/**
 * Projects field schema metadata ({ key, valueType, enumEntries }) only — never retains live reading values.
 */
interface FieldSchemaMetadata {
  key: string;
  valueType: DiscoveredDeviceRealtimeProperty["valueType"];
  enumEntries: DiscoveredDeviceRealtimeProperty["enumEntries"];
}

function createFieldSchemaLookup(context: MotionAgentMutationContext) {
  const cache = new Map<string, readonly FieldSchemaMetadata[] | null>();
  return (connectionId: string, deviceId: string): readonly FieldSchemaMetadata[] | null => {
    const key = JSON.stringify([connectionId, deviceId]);
    if (cache.has(key)) return cache.get(key) ?? null;
    const device = context.lookupDevice?.(connectionId, deviceId) ?? null;
    const discovered =
      device && device.deviceId === deviceId
        ? discoverDeviceRealtimeProperties(device).map(
            ({ key: fieldKey, valueType, enumEntries }) => ({
              key: fieldKey,
              valueType,
              enumEntries,
            }),
          )
        : null;
    cache.set(key, discovered);
    return discovered;
  };
}

function isNonBlank(value: string | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function validateInputEntry(params: {
  input: MotionScenarioInputDraft;
  seen: Set<string>;
  document: ReadonlyEditorDocument;
  isBound: (key: string) => boolean;
  lookupFields: ReturnType<typeof createFieldSchemaLookup>;
  issues: MotionScenarioIssue[];
  location: { targetId?: string; frameIndex?: number; at?: number };
}): void {
  const { input, seen, document, isBound, lookupFields, issues, location } = params;
  const key = sourceKey(input.connectionId, input.deviceId, input.propertyId);
  const baseLoc = {
    ...location,
    connectionId: input.connectionId,
    deviceId: input.deviceId,
    propertyId: input.propertyId,
  };

  if (seen.has(key)) {
    issues.push({
      severity: "error",
      code: "duplicate_input",
      message: `同一时间步或帧中重复指定了输入 ${input.connectionId}/${input.deviceId}/${input.propertyId}。`,
      ...baseLoc,
      repairHint: "每个设备字段在同一步骤或同一帧中只能出现一次。",
    });
    return;
  }
  seen.add(key);

  if (!Object.prototype.hasOwnProperty.call(document.dataSources.connections, input.connectionId)) {
    issues.push({
      severity: "error",
      code: "missing_connection",
      message: `数据源连接 ${input.connectionId} 不存在于当前文档。`,
      ...baseLoc,
      repairHint: "请先通过 motion.fields.list 查询文档中真实存在的连接和设备。",
    });
    return;
  }

  if (!isBound(key)) {
    issues.push({
      severity: "error",
      code: "unbound_input",
      message: `输入 ${input.connectionId}/${input.deviceId}/${input.propertyId} 未被目标对象或画布动效/测点/管道绑定。`,
      ...baseLoc,
      repairHint: "请仅使用目标对象实际绑定或引用的设备字段。",
    });
  }

  if (FAULT_KINDS.has(input.kind)) {
    if (input.value !== null) {
      issues.push({
        severity: "error",
        code: "invalid_fault_value",
        message: `故障/缺失类型 ${input.kind} 的 value 必须为 null。`,
        ...baseLoc,
        repairHint: "将故障输入的值设置为 null。",
      });
    }
    return;
  }

  if (typeof input.value === "number" && !Number.isFinite(input.value)) {
    issues.push({
      severity: "error",
      code: "invalid_input_type",
      message: `输入 ${input.propertyId} 的数值必须是有限数字。`,
      ...baseLoc,
    });
    return;
  }

  const basicTypeValid =
    input.kind === "enum"
      ? input.value === null || ["number", "boolean", "string"].includes(typeof input.value)
      : typeof input.value === input.kind;

  if (!basicTypeValid) {
    issues.push({
      severity: "error",
      code: "invalid_input_type",
      message: `输入 ${input.propertyId} 声明类型为 ${input.kind}，但实际值类型不匹配。`,
      ...baseLoc,
      repairHint: "请确保 value 的 JSON 类型与 kind 一致。",
    });
    return;
  }

  const fields = lookupFields(input.connectionId, input.deviceId);
  if (!fields) return;
  const field = fields.find((item) => item.key === input.propertyId);
  if (!field) {
    issues.push({
      severity: "error",
      code: "missing_field",
      message: `设备 ${input.connectionId}/${input.deviceId} 的字段清单中不存在 ${input.propertyId}。`,
      ...baseLoc,
      repairHint: "请先通过 motion.fields.list 核实真实字段。",
    });
    return;
  }

  if (input.kind === "enum") {
    if (field.enumEntries.length > 0 && input.value !== null) {
      const matched = field.enumEntries.some((entry) => entry.value === input.value);
      if (!matched) {
        issues.push({
          severity: "error",
          code: "invalid_enum_value",
          message: `字段 ${input.propertyId} 的枚举值 ${String(input.value)} 不在设备定义范围内。`,
          ...baseLoc,
          repairHint: "请从设备声明的 enumEntries 中选择合法枚举值。",
        });
      }
    }
    return;
  }

  if (
    field.valueType === "number" ||
    field.valueType === "boolean" ||
    field.valueType === "string"
  ) {
    if (input.kind !== field.valueType) {
      issues.push({
        severity: "error",
        code: "invalid_input_type",
        message: `字段 ${input.propertyId} 的设备类型为 ${field.valueType}，不能按 ${input.kind} 输入。`,
        ...baseLoc,
        repairHint: `请将 kind 调整为 ${field.valueType} 并提供匹配类型的值。`,
      });
    }
  }
}

function validateSequenceStepTimingAndKeyframes(
  step: MotionSequenceStepDraft,
  issues: MotionScenarioIssue[],
): boolean {
  let hasIssue = false;
  if (!Number.isSafeInteger(step.duration) || step.duration <= 0) {
    hasIssue = true;
    issues.push({
      severity: "error",
      code: "invalid_timing",
      targetId: step.targetId,
      message: `步骤 ${step.targetId} 的 duration 必须为正整数毫秒。`,
    });
  }
  if (step.cycles !== undefined && (!Number.isSafeInteger(step.cycles) || step.cycles < 0)) {
    hasIssue = true;
    issues.push({
      severity: "error",
      code: "invalid_timing",
      targetId: step.targetId,
      message: `步骤 ${step.targetId} 的 cycles 必须为非负整数（0 表示无限循环）。`,
    });
  }
  if (step.groups !== undefined) {
    if (
      step.groups.length === 0 ||
      step.groups.some((group) => !isNonBlank(group)) ||
      new Set(step.groups).size !== step.groups.length
    ) {
      hasIssue = true;
      issues.push({
        severity: "error",
        code: "invalid_sequence_step",
        targetId: step.targetId,
        message: `步骤 ${step.targetId} 的 groups 必须为非空且不重复的组名列表。`,
      });
    }
  }

  const mode = sequenceRelations.find((item) => item.name === step.relation);
  if (step.after === undefined) {
    if (step.relation !== undefined) {
      hasIssue = true;
      issues.push({
        severity: "error",
        code: "invalid_timing",
        targetId: step.targetId,
        message: `步骤 ${step.targetId} 指定了 relation（${step.relation}），但缺少前驱步骤 after。`,
      });
    }
  } else if (!isNonBlank(step.after) || !mode) {
    hasIssue = true;
    issues.push({
      severity: "error",
      code: "invalid_timing",
      targetId: step.targetId,
      message: `步骤 ${step.targetId} 的 after 与 relation 必须成对且合法。`,
    });
  }

  if (mode?.field === "threshold") {
    if (
      typeof step.threshold !== "number" ||
      !Number.isSafeInteger(step.threshold) ||
      step.threshold < 1 ||
      (step.relation === "progress" && step.threshold > 100)
    ) {
      hasIssue = true;
      issues.push({
        severity: "error",
        code: "invalid_timing",
        targetId: step.targetId,
        message:
          step.relation === "progress"
            ? `步骤 ${step.targetId} 的 progress 阈值必须为 1–100 的整数。`
            : `步骤 ${step.targetId} 的 cycles 阈值必须为大于等于 1 的整数。`,
      });
    }
  } else if (step.threshold !== undefined) {
    hasIssue = true;
    issues.push({
      severity: "error",
      code: "invalid_timing",
      targetId: step.targetId,
      message: `步骤 ${step.targetId} 的关系 ${step.relation ?? "root"} 不接受 threshold。`,
    });
  }

  if (mode?.field === "signal") {
    if (!isNonBlank(step.signal)) {
      hasIssue = true;
      issues.push({
        severity: "error",
        code: "invalid_timing",
        targetId: step.targetId,
        message: `步骤 ${step.targetId} 的 ${step.relation} 关系必须提供非空 signal。`,
      });
    }
  } else if (step.signal !== undefined) {
    hasIssue = true;
    issues.push({
      severity: "error",
      code: "invalid_timing",
      targetId: step.targetId,
      message: `步骤 ${step.targetId} 的关系 ${step.relation ?? "root"} 不接受 signal。`,
    });
  }

  if (step.timeoutMs !== undefined) {
    if (
      !mode?.timeout ||
      !Number.isSafeInteger(step.timeoutMs) ||
      step.timeoutMs <= 0 ||
      (step.onTimeout !== "stop" && step.onTimeout !== "continue")
    ) {
      hasIssue = true;
      issues.push({
        severity: "error",
        code: "invalid_timing",
        targetId: step.targetId,
        message: `步骤 ${step.targetId} 的 timeoutMs 仅可用于可等待关系，且必须搭配 onTimeout（stop/continue）。`,
      });
    }
  } else if (step.onTimeout !== undefined) {
    hasIssue = true;
    issues.push({
      severity: "error",
      code: "invalid_timing",
      targetId: step.targetId,
      message: `步骤 ${step.targetId} 指定了 onTimeout，但未设置 timeoutMs。`,
    });
  }

  if (step.delay !== undefined) {
    if (!Number.isSafeInteger(step.delay) || step.delay < 0 || step.relation === "same") {
      hasIssue = true;
      issues.push({
        severity: "error",
        code: "invalid_timing",
        targetId: step.targetId,
        message:
          step.relation === "same"
            ? `步骤 ${step.targetId} 的 same（同时）关系不能设置 delay。`
            : `步骤 ${step.targetId} 的 delay 必须为非负整数毫秒。`,
      });
    }
  }

  for (const input of step.inputs) {
    if (input.keyframes === undefined) continue;
    if (input.kind !== "number") {
      hasIssue = true;
      issues.push({
        severity: "error",
        code: "invalid_keyframes",
        targetId: step.targetId,
        connectionId: input.connectionId,
        deviceId: input.deviceId,
        propertyId: input.propertyId,
        message: `输入 ${input.propertyId} 仅在 kind 为 number 时支持 keyframes。`,
      });
      continue;
    }
    if (input.keyframes.length === 0) {
      hasIssue = true;
      issues.push({
        severity: "error",
        code: "invalid_keyframes",
        targetId: step.targetId,
        connectionId: input.connectionId,
        deviceId: input.deviceId,
        propertyId: input.propertyId,
        message: `输入 ${input.propertyId} 的 keyframes 不能为空。`,
      });
      continue;
    }
    let last = -1;
    for (const keyframe of input.keyframes) {
      if (
        !Number.isSafeInteger(keyframe.at) ||
        keyframe.at <= last ||
        keyframe.at > step.duration ||
        !Number.isFinite(keyframe.value)
      ) {
        hasIssue = true;
        issues.push({
          severity: "error",
          code: "invalid_keyframes",
          targetId: step.targetId,
          connectionId: input.connectionId,
          deviceId: input.deviceId,
          propertyId: input.propertyId,
          at: Number.isSafeInteger(keyframe.at) && keyframe.at >= 0 ? keyframe.at : undefined,
          message: `输入 ${input.propertyId} 的关键帧时间必须严格递增且位于 [0, ${step.duration}] ms 内，值为有限数字。`,
        });
        break;
      }
      last = keyframe.at;
      if (keyframe.easing !== undefined && !validEasing(keyframe.easing)) {
        hasIssue = true;
        issues.push({
          severity: "error",
          code: "invalid_easing",
          targetId: step.targetId,
          connectionId: input.connectionId,
          deviceId: input.deviceId,
          propertyId: input.propertyId,
          at: keyframe.at,
          message: `输入 ${input.propertyId} 在 ${keyframe.at} ms 的缓动曲线参数无效（x1/x2 需在 [0,1]，|y1|/|y2| ≤ 10）。`,
        });
      }
    }
  }
  return hasIssue;
}

function toSequenceStep(step: MotionSequenceStepDraft): SequenceStep {
  return cloneSequenceStep({
    duration: step.duration,
    inputs: step.inputs.map((input): SequenceInput => {
      const converted: SequenceInput = {
        connectionId: input.connectionId,
        deviceId: input.deviceId,
        propertyId: input.propertyId,
        kind: input.kind,
        value: input.value,
      };
      if (input.keyframes) {
        converted.keyframes = input.keyframes.map(
          (keyframe): SequenceKey => ({
            at: keyframe.at,
            value: keyframe.value,
            ...(keyframe.easing === undefined
              ? {}
              : {
                  easing:
                    typeof keyframe.easing === "string" ? keyframe.easing : { ...keyframe.easing },
                }),
          }),
        );
      }
      return converted;
    }),
    ...(step.groups === undefined ? {} : { groups: [...step.groups] }),
    ...(step.after === undefined ? {} : { after: step.after }),
    ...(step.cycles === undefined ? {} : { cycles: step.cycles }),
    ...(step.relation === undefined ? {} : { relation: step.relation }),
    ...(step.threshold === undefined ? {} : { threshold: step.threshold }),
    ...(step.signal === undefined ? {} : { signal: step.signal }),
    ...(step.timeoutMs === undefined ? {} : { timeoutMs: step.timeoutMs }),
    ...(step.onTimeout === undefined ? {} : { onTimeout: step.onTimeout }),
    ...(step.delay === undefined ? {} : { delay: step.delay }),
  });
}

function checkGroupHierarchyConsistency(
  candidateDoc: ReadonlyEditorDocument,
  issues: MotionScenarioIssue[],
): void {
  const parents = new Map<string, string | null>();
  for (const node of candidateDoc.nodes) {
    const groups = node.sequence?.groups;
    if (!groups) continue;
    for (let index = 0; index < groups.length; index += 1) {
      const group = groups[index]!;
      const parent = index > 0 ? groups[index - 1]! : null;
      if (parents.has(group) && parents.get(group) !== parent) {
        const previousParent = parents.get(group);
        issues.push({
          severity: "error",
          code: "inconsistent_group_parent",
          targetId: node.id,
          group,
          message: `嵌套组「${group}」在节点 ${node.id} 中的父组（${parent ?? "根"}）与先前声明（${previousParent ?? "根"}）冲突。`,
          repairHint: "请保持同一嵌套组在所有步骤中的父组层级一致。",
        });
      } else {
        parents.set(group, parent);
      }
    }
  }
}

function traceCyclePath(startId: string, byId: ReadonlyMap<string, { after?: string }>): string[] {
  const path: string[] = [];
  const indexById = new Map<string, number>();
  let cursor: string | undefined = startId;
  while (cursor && byId.has(cursor)) {
    if (indexById.has(cursor)) {
      return [...path.slice(indexById.get(cursor)!), cursor];
    }
    indexById.set(cursor, path.length);
    path.push(cursor);
    cursor = byId.get(cursor)?.after;
  }
  return [startId];
}

function evaluateSequencePlan(
  context: MotionAgentMutationContext,
  input: MotionSequenceApplyInput,
): {
  data: MotionScenarioPreviewData;
  summary: string;
  normalizedSteps: Array<{ nodeId: string; step: SequenceStep }>;
  clearedTargetIds: string[];
} {
  const doc = context.document;
  const marker = simulationMarker(doc);
  const issues: MotionScenarioIssue[] = [];
  const lookupFields = createFieldSchemaLookup(context);
  const nodesById = new Map(doc.nodes.map((node) => [node.id, node]));
  const stepTargetSet = new Set<string>();
  const clearTargetIds = [...new Set(input.clearTargetIds ?? [])];
  const clearTargetSet = new Set(clearTargetIds);
  const flaggedTargets = new Set<string>();

  for (const clearId of clearTargetIds) {
    if (!nodesById.has(clearId)) {
      issues.push({
        severity: "error",
        code: "missing_target",
        targetId: clearId,
        message: `待清除步骤的目标对象 ${clearId} 不存在。`,
      });
    }
  }

  for (const step of input.steps) {
    if (stepTargetSet.has(step.targetId)) {
      flaggedTargets.add(step.targetId);
      issues.push({
        severity: "error",
        code: "duplicate_target",
        targetId: step.targetId,
        message: `目标对象 ${step.targetId} 在步骤列表中重复出现。`,
      });
    }
    stepTargetSet.add(step.targetId);
    if (clearTargetSet.has(step.targetId)) {
      flaggedTargets.add(step.targetId);
      issues.push({
        severity: "error",
        code: "duplicate_target",
        targetId: step.targetId,
        message: `目标对象 ${step.targetId} 不能同时出现在 steps 和 clearTargetIds 中。`,
      });
    }
    const node = nodesById.get(step.targetId);
    if (!node) {
      flaggedTargets.add(step.targetId);
      issues.push({
        severity: "error",
        code: "missing_target",
        targetId: step.targetId,
        message: `序列目标对象 ${step.targetId} 不存在于当前画布。`,
        repairHint: "请先查询画布节点并使用稳定 ID。",
      });
      continue;
    }

    const timingBad = validateSequenceStepTimingAndKeyframes(step, issues);
    if (timingBad) flaggedTargets.add(step.targetId);

    const boundKeys = new Set(
      collectRequiredBindingSources({ nodes: [node], dataSources: doc.dataSources }).map((s) =>
        sourceKey(s.connectionId, s.deviceId, s.propertyId),
      ),
    );
    const seen = new Set<string>();
    const issueCountBefore = issues.length;
    for (const entry of step.inputs) {
      validateInputEntry({
        input: entry,
        seen,
        document: doc,
        isBound: (key) => boundKeys.has(key),
        lookupFields,
        issues,
        location: { targetId: step.targetId },
      });
    }
    if (issues.length > issueCountBefore) flaggedTargets.add(step.targetId);
  }

  const candidateDoc = cloneEditorDocument(doc);
  const candidateById = new Map(candidateDoc.nodes.map((node) => [node.id, node]));
  for (const clearId of clearTargetIds) {
    const node = candidateById.get(clearId);
    if (node) delete node.sequence;
  }
  const normalizedSteps: Array<{ nodeId: string; step: SequenceStep }> = [];
  for (const step of input.steps) {
    const node = candidateById.get(step.targetId);
    if (!node || flaggedTargets.has(step.targetId)) continue;
    const normalized = toSequenceStep(step);
    normalizedSteps.push({ nodeId: step.targetId, step: normalized });
    node.sequence = cloneSequenceStep(normalized);
  }

  checkGroupHierarchyConsistency(candidateDoc, issues);

  const plan = planSequence(candidateDoc);
  const seqById = new Map(
    candidateDoc.nodes.flatMap((node) =>
      node.sequence ? [[node.id, node.sequence] as const] : [],
    ),
  );
  const reportedCycles = new Set<string>();

  for (const problem of plan.issues) {
    if (problem.error === "timeoutStop") {
      issues.push({
        severity: "warning",
        code: "guaranteed_timeout_stop",
        targetId: problem.id,
        ...(problem.after === undefined ? {} : { after: problem.after }),
        message: `步骤 ${problem.id} 的超时时间早于前驱触发点（${problem.after ?? "未知"}），回放将在超时时刻主动停止。`,
      });
      continue;
    }
    if (problem.error === "missing") {
      // Do not emit a misleading missing_predecessor when the predecessor was submitted but omitted due to its own validation error.
      if (problem.after && flaggedTargets.has(problem.after)) continue;
      const targetExists = nodesById.has(problem.after ?? "");
      issues.push({
        severity: "error",
        code: "missing_predecessor",
        targetId: problem.id,
        ...(problem.after === undefined ? {} : { after: problem.after }),
        message: targetExists
          ? `步骤 ${problem.id} 引用的前驱对象 ${problem.after} 未配置序列步骤。`
          : `步骤 ${problem.id} 引用的前驱对象 ${problem.after ?? ""} 不存在。`,
        repairHint: "请为前驱对象配置有效步骤或更改 after 引用。",
      });
      continue;
    }
    if (problem.error === "cycle") {
      const cyclePath = traceCyclePath(problem.id, seqById);
      const members = [...new Set(cyclePath)].sort().join("->");
      if (!reportedCycles.has(members)) {
        reportedCycles.add(members);
        issues.push({
          severity: "error",
          code: "dependency_cycle",
          targetId: problem.id,
          ...(problem.after === undefined ? {} : { after: problem.after }),
          cyclePath,
          message: `检测到序列依赖环：${cyclePath.join(" → ")}。`,
          repairHint: "请断开环中的某个 after 依赖，使其成为有向无环序列。",
        });
      }
      continue;
    }
    if (problem.error === "unreachable") {
      const parent = problem.after ? seqById.get(problem.after) : undefined;
      const step = seqById.get(problem.id);
      const detail =
        step?.relation === "finish" && (parent?.cycles ?? 1) === 0
          ? `步骤 ${problem.id} 等待无限循环步骤 ${problem.after} 完成（finish），永远不可达。`
          : `步骤 ${problem.id} 等待步骤 ${problem.after} 完成第 ${step?.threshold ?? "?"} 周期，超过其有限周期数（${parent?.cycles ?? 1}）。`;
      issues.push({
        severity: "error",
        code: "unreachable_wait",
        targetId: problem.id,
        ...(problem.after === undefined ? {} : { after: problem.after }),
        message: detail,
        repairHint:
          step?.relation === "finish"
            ? "请为前驱步骤设置有限 cycles，或改用 progress / cycles / event 关系。"
            : "请将 threshold 调整为不超过前驱步骤 cycles 的数值，或将前驱 cycles 设为 0。",
      });
      continue;
    }
    if (problem.error === "time") {
      issues.push({
        severity: "error",
        code: "invalid_timing",
        targetId: problem.id,
        message: `步骤 ${problem.id} 的时间范围溢出安全整数。`,
      });
      continue;
    }
    if (problem.error === "input" && !flaggedTargets.has(problem.id)) {
      issues.push({
        severity: "error",
        code: "invalid_sequence_step",
        targetId: problem.id,
        message: `步骤 ${problem.id} 的输入或结构不符合序列校验要求。`,
      });
    }
  }

  const hasErrors = issues.some((issue) => issue.severity === "error");
  if (!hasErrors) {
    const validated = validateEditorDocument(candidateDoc);
    if (!validated.ok) {
      issues.push({
        severity: "error",
        code: "invalid_sequence_step",
        message: `文档校验未通过（${validated.error.path}）：${validated.error.message}`,
      });
    }
  }

  const valid = !issues.some((issue) => issue.severity === "error");
  const waitingSignals: MotionScenarioWaitingSignals = {
    conditions: [
      ...new Set(
        candidateDoc.nodes.flatMap((n) =>
          n.sequence?.relation === "condition" && n.sequence.signal ? [n.sequence.signal] : [],
        ),
      ),
    ],
    events: [
      ...new Set(
        candidateDoc.nodes.flatMap((n) =>
          n.sequence?.relation === "event" && n.sequence.signal ? [n.sequence.signal] : [],
        ),
      ),
    ],
  };

  const sequenceTimeline: MotionSequenceTimelineItem[] = candidateDoc.nodes
    .flatMap((node): MotionSequenceTimelineItem[] => {
      if (!node.sequence) return [];
      const startAt = plan.error ? null : (plan.starts.get(node.id) ?? null);
      const cycles = node.sequence.cycles ?? 1;
      const endAt =
        startAt === null || cycles === 0 ? null : startAt + node.sequence.duration * cycles;
      const waiting = !plan.error && plan.waiting.has(node.id);
      return [
        {
          targetId: node.id,
          targetName: node.name,
          startAt,
          endAt,
          duration: node.sequence.duration,
          cycles,
          ...(node.sequence.after === undefined ? {} : { after: node.sequence.after }),
          ...(node.sequence.relation === undefined ? {} : { relation: node.sequence.relation }),
          ...(node.sequence.groups === undefined ? {} : { groups: [...node.sequence.groups] }),
          waiting,
        },
      ];
    })
    .sort((left, right) => {
      const leftOrder = left.startAt ?? Number.MAX_SAFE_INTEGER;
      const rightOrder = right.startAt ?? Number.MAX_SAFE_INTEGER;
      if (leftOrder !== rightOrder) return leftOrder - rightOrder;
      return left.targetId.localeCompare(right.targetId);
    });

  const affectedNodeIds = [
    ...new Set([...input.steps.map((step) => step.targetId), ...clearTargetIds]),
  ].sort();
  const documentObjectCount = doc.nodes.length;
  const affectedObjectCount = affectedNodeIds.length;
  const documentFraction =
    documentObjectCount > 0 ? Math.min(1, affectedObjectCount / documentObjectCount) : 0;
  const approvalReasons: MotionScenarioApprovalReason[] = [];
  if (affectedObjectCount >= 10) approvalReasons.push("at_least_10_objects");
  if (affectedObjectCount >= 3 && documentFraction >= 0.25) {
    approvalReasons.push("at_least_3_and_quarter_document");
  }
  if (clearTargetIds.length > 0) approvalReasons.push("clears_existing_sequence_steps");

  const openEnded = !plan.error && !Number.isFinite(plan.duration);
  const durationMs = !plan.error && Number.isFinite(plan.duration) ? plan.duration : null;
  const errorCount = issues.filter((i) => i.severity === "error").length;
  const summary = valid
    ? `模拟序列预检通过：${normalizedSteps.length} 个步骤${openEnded ? "（含等待/无限循环）" : `，总时长 ${durationMs ?? 0} ms`}${approvalReasons.length > 0 ? "，执行前需要用户确认" : ""}。`
    : `模拟序列预检未通过：发现 ${errorCount} 个阻断问题，未执行写入。`;

  return {
    data: {
      kind: "sequence",
      valid,
      simulationMarker: marker,
      issues,
      durationMs,
      openEnded,
      affectedNodeIds,
      sequenceTimeline,
      waitingSignals,
      impact: {
        affectedObjectCount,
        documentObjectCount,
        documentFraction,
        requiresApproval: approvalReasons.length > 0,
        approvalReasons,
      },
    },
    summary,
    normalizedSteps,
    clearedTargetIds: clearTargetIds,
  };
}

function evaluateScenarioPlan(
  context: MotionAgentMutationContext,
  input: MotionScenarioSaveInput,
): {
  data: MotionScenarioPreviewData;
  summary: string;
  scenario: SimulationScenario;
  overwroteExisting: boolean;
} {
  const doc = context.document;
  const marker = simulationMarker(doc);
  const issues: MotionScenarioIssue[] = [];
  const lookupFields = createFieldSchemaLookup(context);
  const trimmedName = input.name.trim();

  if (!trimmedName) {
    issues.push({
      severity: "error",
      code: "invalid_scenario_name",
      message: "模拟场景名称不能为空。",
    });
  }

  const existing = (doc.canvas.motion?.scenarios ?? []).some((item) => item.name === trimmedName);
  if (existing && !input.overwriteExisting) {
    issues.push({
      severity: "error",
      code: "scenario_already_exists",
      message: `模拟场景「${trimmedName}」已存在，未设置 overwriteExisting 为 true。`,
      repairHint: "请更换场景名称，或显式设置 overwriteExisting: true 经确认后覆盖。",
    });
  }

  // Map every required binding source to the nodeIds that consume it.
  const sourceOwners = new Map<string, string[]>();
  for (const node of doc.nodes) {
    const sources = collectRequiredBindingSources({ nodes: [node], dataSources: doc.dataSources });
    for (const source of sources) {
      const key = sourceKey(source.connectionId, source.deviceId, source.propertyId);
      const list = sourceOwners.get(key) ?? [];
      list.push(node.id);
      sourceOwners.set(key, list);
    }
  }

  const affectedNodeSet = new Set<string>();
  const scenarioTimeline: MotionScenarioTimelineItem[] = [];
  const normalizedFrames: ScenarioFrame[] = [];
  let lastAt = -1;

  input.frames.forEach((frame, frameIndex) => {
    if (!Number.isSafeInteger(frame.at) || frame.at < 0 || frame.at <= lastAt) {
      issues.push({
        severity: "error",
        code: "non_monotonic_frames",
        frameIndex,
        ...(Number.isSafeInteger(frame.at) && frame.at >= 0 ? { at: frame.at } : {}),
        message: `第 ${frameIndex} 帧的时间戳 ${frame.at} ms 必须为严格递增的非负整数。`,
        repairHint: "请按时间顺序排列关键帧并确保相邻帧时间戳不同。",
      });
    } else {
      lastAt = frame.at;
    }

    const seen = new Set<string>();
    const faultKinds = new Set<MotionSimulationKind>();
    const frameNodeIds = new Set<string>();
    const inputs: ScenarioInput[] = [];

    if (frame.inputs.length === 0) {
      issues.push({
        severity: "error",
        code: "invalid_sequence_step",
        frameIndex,
        ...(Number.isSafeInteger(frame.at) && frame.at >= 0 ? { at: frame.at } : {}),
        message: `第 ${frameIndex} 帧的 inputs 不能为空。`,
        repairHint: "每帧至少需要包含一个模拟输入。",
      });
    }

    for (const entry of frame.inputs) {
      const key = sourceKey(entry.connectionId, entry.deviceId, entry.propertyId);
      validateInputEntry({
        input: entry,
        seen,
        document: doc,
        isBound: (k) => sourceOwners.has(k),
        lookupFields,
        issues,
        location: {
          frameIndex,
          at: Number.isSafeInteger(frame.at) && frame.at >= 0 ? frame.at : undefined,
        },
      });
      if (FAULT_KINDS.has(entry.kind)) faultKinds.add(entry.kind);
      for (const ownerId of sourceOwners.get(key) ?? []) {
        frameNodeIds.add(ownerId);
        affectedNodeSet.add(ownerId);
      }
      inputs.push({
        connectionId: entry.connectionId,
        deviceId: entry.deviceId,
        propertyId: entry.propertyId,
        kind: entry.kind,
        value: entry.value,
      });
    }

    normalizedFrames.push({ at: frame.at, inputs });
    scenarioTimeline.push({
      frameIndex,
      at: frame.at,
      inputCount: inputs.length,
      faultKinds: [...faultKinds].sort(),
      targetNodeIds: [...frameNodeIds].sort(),
    });
  });

  const scenario: SimulationScenario = { name: trimmedName, frames: normalizedFrames };
  const hasErrors = issues.some((issue) => issue.severity === "error");
  if (!hasErrors) {
    if (!validScenarios([scenario])) {
      issues.push({
        severity: "error",
        code: "invalid_sequence_step",
        message: "模拟场景结构不符合 Schema v6 校验要求。",
      });
    } else {
      const candidateDoc = cloneEditorDocument(doc);
      const motion = (candidateDoc.canvas.motion ??= { purpose: "monitoring" });
      motion.scenarios = [
        ...(motion.scenarios ?? []).filter((item) => item.name !== trimmedName),
        structuredClone(scenario),
      ];
      const validated = validateEditorDocument(candidateDoc);
      if (!validated.ok) {
        issues.push({
          severity: "error",
          code: "invalid_sequence_step",
          message: `文档校验未通过（${validated.error.path}）：${validated.error.message}`,
        });
      }
    }
  }

  const valid = !issues.some((issue) => issue.severity === "error");
  const overwroteExisting = existing && input.overwriteExisting === true;
  const durationMs = normalizedFrames[normalizedFrames.length - 1]?.at ?? 0;
  const documentObjectCount = doc.nodes.length;
  const affectedObjectCount = 1;
  const documentFraction =
    documentObjectCount > 0 ? Math.min(1, affectedObjectCount / documentObjectCount) : 0;
  const approvalReasons: MotionScenarioApprovalReason[] = [];
  if (input.overwriteExisting === true) approvalReasons.push("overwrites_existing_scenario");

  const errorCount = issues.filter((i) => i.severity === "error").length;
  const summary = valid
    ? `模拟场景「${trimmedName}」预检通过：${normalizedFrames.length} 帧，总时长 ${durationMs} ms${input.overwriteExisting === true ? (existing ? "（将覆盖同名场景，需用户确认）" : "（已启用覆盖模式，需用户确认）") : ""}。`
    : `模拟场景预检未通过：发现 ${errorCount} 个阻断问题，未执行保存。`;

  return {
    data: {
      kind: "scenario",
      valid,
      simulationMarker: marker,
      issues,
      durationMs,
      openEnded: false,
      affectedNodeIds: [...affectedNodeSet].sort(),
      scenarioTimeline,
      scenarioName: trimmedName || undefined,
      existingScenarioWillBeOverwritten: existing,
      impact: {
        affectedObjectCount,
        documentObjectCount,
        documentFraction,
        requiresApproval: approvalReasons.length > 0,
        approvalReasons,
      },
    },
    summary,
    scenario,
    overwroteExisting,
  };
}

export function previewMotionScenarioForAgent(
  context: MotionAgentMutationContext,
  plan: MotionScenarioPlanInput,
): MotionScenarioPreviewResult {
  if (plan.kind === "sequence") {
    const evaluated = evaluateSequencePlan(context, plan);
    return { ok: true, data: evaluated.data, summary: evaluated.summary };
  }
  const evaluated = evaluateScenarioPlan(context, plan);
  return { ok: true, data: evaluated.data, summary: evaluated.summary };
}

function invalidScenarioFailure(
  kind: "sequence" | "scenario",
  message: string,
  data: MotionScenarioPreviewData,
): { ok: false; status: "failed"; error: MotionAgentMutationError } {
  return {
    ok: false,
    status: "failed",
    error: {
      code: "motion_scenario_invalid",
      message,
      details: {
        kind,
        issues: data.issues,
        simulationMarker: data.simulationMarker,
      },
    },
  };
}

export function prepareMotionSequenceApplyForAgent(
  context: MotionAgentMutationContext,
  input: MotionSequenceApplyInput,
): MotionSequenceApplyPreparationResult {
  const evaluated = evaluateSequencePlan(context, input);
  if (!evaluated.data.valid) {
    return invalidScenarioFailure("sequence", evaluated.summary, evaluated.data);
  }
  const command = createApplySequencePlanCommand({
    steps: evaluated.normalizedSteps,
    clearNodeIds: evaluated.clearedTargetIds,
  });
  const warnings = evaluated.data.issues.filter((issue) => issue.severity === "warning");
  return {
    ok: true,
    command,
    summary: `已应用 ${evaluated.normalizedSteps.length} 个模拟演示序列步骤（未保存现场快照、未控制设备）。`,
    output: {
      simulationMarker: evaluated.data.simulationMarker,
      appliedTargetIds: evaluated.normalizedSteps.map((entry) => entry.nodeId),
      clearedTargetIds: evaluated.clearedTargetIds,
      stepCount: evaluated.normalizedSteps.length,
      durationMs: evaluated.data.durationMs,
      openEnded: evaluated.data.openEnded,
      timeline: evaluated.data.sequenceTimeline ?? [],
      waitingSignals: evaluated.data.waitingSignals ?? { conditions: [], events: [] },
      warnings,
    },
  };
}

export function prepareMotionScenarioSaveForAgent(
  context: MotionAgentMutationContext,
  input: MotionScenarioSaveInput,
): MotionScenarioSavePreparationResult {
  const evaluated = evaluateScenarioPlan(context, input);
  if (!evaluated.data.valid) {
    return invalidScenarioFailure("scenario", evaluated.summary, evaluated.data);
  }
  const command = createSaveScenarioCommand(evaluated.scenario);
  return {
    ok: true,
    command,
    summary: `已保存模拟场景「${evaluated.scenario.name}」（仅人工输入，不保存现场快照）。`,
    output: {
      simulationMarker: evaluated.data.simulationMarker,
      name: evaluated.scenario.name,
      overwroteExisting: evaluated.overwroteExisting,
      frameCount: evaluated.scenario.frames.length,
      durationMs: evaluated.data.durationMs ?? 0,
      affectedNodeIds: evaluated.data.affectedNodeIds,
      timeline: evaluated.data.scenarioTimeline ?? [],
    },
  };
}
