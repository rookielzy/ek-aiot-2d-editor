import { createUuid } from "@ek-aiot/uuid";

import {
  hasMotionFlow,
  planMotionCopy,
  planMotionEntry,
  saveMotionEntry,
  type CopyOptions,
  type DeviceLookup,
} from "../commands/motionCopy";
import type { DeepReadonly, DocumentCommand, ReadonlyEditorDocument } from "../commands/types";
import { leaves } from "./conditions";
import type {
  MaterialItem,
  MotionDevice,
  MotionEntry,
  NodeInstance,
  PathStyle,
} from "../types/schema";
import type { MotionAgentMutationContext, MotionAgentMutationError } from "./motionAgentMutation";

export type MotionBatchSourceInput =
  | { kind: "node"; nodeId: string }
  | { kind: "library"; entryId: string }
  | { kind: "template_publish"; entryId: string; sourceNodeId: string };

export interface MotionBatchTargetQuery {
  name?: string;
  nameMatch?: "exact" | "contains";
  types?: readonly string[];
  selected?: boolean;
}

export interface MotionBatchPreviewInput {
  source: MotionBatchSourceInput;
  targetIds?: readonly string[];
  targetQuery?: MotionBatchTargetQuery;
  selectedNodeIds?: readonly string[];
  mode?: CopyOptions["mode"];
  merge?: CopyOptions["merge"];
  fieldMapping?: readonly { from: string; to: string }[];
}

export interface MotionBatchAdaptedInputItem {
  slot: string;
  propertyId: string;
  originalPropertyId?: string;
  device: MotionDevice | null;
  inheritedFromOwner: boolean;
}

export interface MotionBatchTemplateRefPair {
  id: string;
  version: string;
}

export type MotionBatchReferenceChangeKind =
  | "none"
  | "attach"
  | "update"
  | "detach"
  | "replace"
  | "keep_previous_conflict";

export interface MotionBatchReferenceChangeItem {
  before: MotionBatchTemplateRefPair | null;
  after: MotionBatchTemplateRefPair | null;
  change: MotionBatchReferenceChangeKind;
}

export interface MotionBatchIssueItem {
  code: "conflict" | "part" | "invalid" | "missing" | "pending" | "type" | "unit" | "enum";
  detail?: string;
  message: string;
}

export interface MotionBatchReferenceChangeCounts {
  attached: number;
  updated: number;
  detached: number;
  replaced: number;
  unchanged: number;
  skippedConflict: number;
}

export interface MotionBatchPreviewCompatibleRow {
  targetId: string;
  targetName: string;
  nodeType: string;
  device: MotionDevice | null;
  adaptedInputs: MotionBatchAdaptedInputItem[];
  referenceChange: MotionBatchReferenceChangeItem;
}

export interface MotionBatchPreviewNeedsRepairRow {
  targetId: string;
  targetName: string;
  nodeType: string;
  device: MotionDevice | null;
  issues: MotionBatchIssueItem[];
  repairHint: string;
  referenceChange: MotionBatchReferenceChangeItem;
}

export type MotionBatchApprovalReason = "at_least_10_objects" | "at_least_3_and_quarter_document";

export interface MotionBatchPreviewData {
  source: {
    kind: MotionBatchSourceInput["kind"];
    nodeId?: string;
    entryId?: string;
    entryName?: string;
    entryKind?: MotionEntry["kind"];
    version?: string;
    mode: NonNullable<CopyOptions["mode"]>;
    merge: NonNullable<CopyOptions["merge"]>;
  };
  compatible: MotionBatchPreviewCompatibleRow[];
  needsRepair: MotionBatchPreviewNeedsRepairRow[];
  compatibleTargetIds: string[];
  needsRepairTargetIds: string[];
  counts: {
    requested: number;
    compatible: number;
    needsRepair: number;
  };
  referenceChanges: MotionBatchReferenceChangeCounts & {
    localFields: string[];
    externalReferences: string[];
    connectionIds: string[];
  };
  impact: {
    affectedObjectCount: number;
    documentObjectCount: number;
    documentFraction: number;
    requiresApproval: boolean;
    approvalReasons: MotionBatchApprovalReason[];
  };
}

export type MotionBatchPreviewResult =
  | { ok: true; data: MotionBatchPreviewData; summary: string }
  | { ok: false; status: "failed" | "rejected"; error: MotionAgentMutationError };

export interface MotionPresetSaveInput {
  sourceNodeId: string;
  name: string;
  kind: MotionEntry["kind"];
}

export interface MotionPresetSaveOutput {
  sourceNodeId: string;
  entryId: string;
  version: string;
  name: string;
  kind: MotionEntry["kind"];
  templateRef: MotionBatchTemplateRefPair | null;
}

export type MotionPresetSavePreparationResult =
  | {
      ok: true;
      command: DocumentCommand;
      summary: string;
      output: MotionPresetSaveOutput;
    }
  | {
      ok: false;
      status: "failed" | "rejected";
      error: MotionAgentMutationError;
    };

export interface MotionBatchApplyInput {
  source: MotionBatchSourceInput;
  targetIds: readonly string[];
  mode?: CopyOptions["mode"];
  merge?: CopyOptions["merge"];
  fieldMapping?: readonly { from: string; to: string }[];
  skippedSubscribers?: "reject" | "keep_previous";
}

export interface MotionBatchApplyOutput {
  appliedTargetIds: string[];
  appliedCount: number;
  sourceKind: MotionBatchSourceInput["kind"];
  entryId?: string;
  entryVersion?: string;
  referenceChanges: MotionBatchReferenceChangeCounts;
  skippedTargetIds?: string[];
}

export type MotionBatchApplyPreparationResult =
  | {
      ok: true;
      command: DocumentCommand;
      summary: string;
      output: MotionBatchApplyOutput;
    }
  | {
      ok: false;
      status: "failed" | "rejected";
      error: MotionAgentMutationError;
    };

const MAX_BATCH_TARGETS = 50;

function ownerDeviceFor(document: ReadonlyEditorDocument, nodeId: string): MotionDevice | null {
  const bindings = document.dataSources.bindings;
  if (!Object.prototype.hasOwnProperty.call(bindings, nodeId)) return null;
  const binding = bindings[nodeId];
  return binding ? { connectionId: binding.connectionId, deviceId: binding.deviceId } : null;
}

function issueMessage(issue: { code: MotionBatchIssueItem["code"]; detail?: string }): string {
  const detail = issue.detail ?? "";
  switch (issue.code) {
    case "missing":
      return detail ? `目标设备缺少字段或引用：${detail}。` : "目标对象缺少所需的设备或字段。";
    case "part":
      return detail ? `目标对象缺少动效部件：${detail}。` : "目标对象缺少所需的动效部件。";
    case "type":
      return detail ? `字段 ${detail} 的数据类型与源规则不兼容。` : "字段数据类型与源规则不兼容。";
    case "unit":
      return detail ? `字段 ${detail} 的单位与源规则不兼容。` : "字段单位与源规则不兼容。";
    case "enum":
      return detail ? `字段 ${detail} 的枚举定义与源规则不兼容。` : "字段枚举定义与源规则不兼容。";
    case "conflict":
      return detail
        ? `目标对象已存在同类动效（${detail}），当前追加策略存在冲突。`
        : "目标对象已存在冲突的动效规则。";
    case "pending":
      return "源动效存在未绑定字段，无法自动适配。";
    case "invalid":
      return detail ? `目标对象不满足动效结构约束（${detail}）。` : "目标对象不满足动效结构约束。";
  }
}

function repairHintForIssues(issues: readonly MotionBatchIssueItem[]): string {
  const codes = new Set(issues.map((item) => item.code));
  const hints: string[] = [];
  if (codes.has("missing")) {
    hints.push("检查目标设备绑定与字段列表，或通过 fieldMapping 映射为目标设备的兼容字段");
  }
  if (codes.has("part")) {
    hints.push("改用标记/主体目标或先为该物料配置所需动效部件");
  }
  if (codes.has("type") || codes.has("unit") || codes.has("enum")) {
    hints.push("修正设备字段类型、单位或枚举定义，或通过 fieldMapping 映射到语义一致的字段");
  }
  if (codes.has("conflict")) {
    hints.push("可将 merge 改为 replace 或 overwrite 以替换目标对象已有同类规则");
  }
  if (codes.has("pending")) {
    hints.push("先补齐源规则的字段绑定，或使用 visual 模式生成待配置草稿");
  }
  if (codes.has("invalid")) {
    hints.push("确认目标对象类型支持该动效规则后再重新预检");
  }
  return hints.length > 0 ? `${hints.join("；")}。` : "请根据问题列表修复目标配置后重新预检。";
}

function computeReferenceChange(
  before: MotionBatchTemplateRefPair | null,
  after: MotionBatchTemplateRefPair | null,
): MotionBatchReferenceChangeItem {
  if (!before && !after) return { before: null, after: null, change: "none" };
  if (!before && after) return { before: null, after, change: "attach" };
  if (before && !after) return { before, after: null, change: "detach" };
  if (before!.id === after!.id && before!.version === after!.version) {
    return { before, after, change: "none" };
  }
  if (before!.id === after!.id) return { before, after, change: "update" };
  return { before, after, change: "replace" };
}

function emptyReferenceCounts(): MotionBatchReferenceChangeCounts {
  return {
    attached: 0,
    updated: 0,
    detached: 0,
    replaced: 0,
    unchanged: 0,
    skippedConflict: 0,
  };
}

function recordReferenceChange(
  counts: MotionBatchReferenceChangeCounts,
  change: MotionBatchReferenceChangeKind,
): void {
  if (change === "attach") counts.attached += 1;
  else if (change === "update") counts.updated += 1;
  else if (change === "detach") counts.detached += 1;
  else if (change === "replace") counts.replaced += 1;
  else if (change === "keep_previous_conflict") counts.skippedConflict += 1;
  else counts.unchanged += 1;
}

function extractAdaptedInputs(
  candidate: DeepReadonly<Pick<NodeInstance, "motion" | "geometryData">>,
  ownerDevice: MotionDevice | null,
  reverseMapping: ReadonlyMap<string, string>,
): MotionBatchAdaptedInputItem[] {
  const items: MotionBatchAdaptedInputItem[] = [];
  const push = (
    slot: string,
    propertyId: string | undefined,
    explicitDevice: DeepReadonly<MotionDevice> | undefined,
  ) => {
    if (!propertyId) return;
    const inheritedFromOwner = explicitDevice === undefined;
    const device = explicitDevice
      ? { connectionId: explicitDevice.connectionId, deviceId: explicitDevice.deviceId }
      : ownerDevice
        ? { ...ownerDevice }
        : null;
    const original = inheritedFromOwner ? reverseMapping.get(propertyId) : undefined;
    items.push({
      slot,
      propertyId,
      ...(original && original !== propertyId ? { originalPropertyId: original } : {}),
      device,
      inheritedFromOwner,
    });
  };

  const motion = candidate.motion;
  if (motion?.rotation) {
    const r = motion.rotation;
    if (r.feedback && r.feedback.propertyId !== undefined) {
      push("feedback", r.feedback.propertyId, r.feedback.device);
    }
    if (r.parameter && r.parameter.source !== "constant") {
      push("parameter", r.parameter.propertyId, r.parameter.device);
    }
    if (r.directionInput) {
      push("direction", r.directionInput.propertyId, r.directionInput.device);
    }
    if (r.target?.kind === "valve" && r.target.closedPropertyId !== undefined) {
      push("valveClosed", r.target.closedPropertyId, r.target.device);
    }
    if (r.conditions) {
      leaves(r.conditions).forEach((leaf, index) => {
        push(`condition:${index}`, leaf.propertyId, leaf.device);
      });
    }
  }
  for (const style of motion?.styles ?? []) {
    push(`style:${style.id}`, style.propertyId, style.device);
  }
  if (motion?.rangeFill) {
    push("rangeFill", motion.rangeFill.propertyId, motion.rangeFill.device);
  }
  if (motion?.mechanical) {
    const mech = motion.mechanical;
    push("mechanical", mech.propertyId, mech.device);
    if (mech.kind === "compressor") {
      push("mechanical:load", mech.loadPropertyId, mech.device);
    }
    if (mech.kind === "dryer") {
      push("mechanical:fault", mech.faultPropertyId, mech.device);
    }
    if (mech.kind === "belt" && mech.speedPropertyId !== undefined) {
      push("mechanical:speed", mech.speedPropertyId, mech.device);
    }
  }
  if (motion?.travel?.mode === "measured") {
    push("travel", motion.travel.propertyId, motion.travel.device);
  }
  const geometry = candidate.geometryData as DeepReadonly<PathStyle> | undefined;
  if (geometry?.flowBinding) {
    push("flow", geometry.flowBinding.propertyId, {
      connectionId: geometry.flowBinding.connectionId,
      deviceId: geometry.flowBinding.deviceId,
    });
  }
  if (geometry?.flowSpeedBinding) {
    push("flowSpeed", geometry.flowSpeedBinding.propertyId, {
      connectionId: geometry.flowSpeedBinding.connectionId,
      deviceId: geometry.flowSpeedBinding.deviceId,
    });
  }
  return items;
}

function parseFieldMapping(
  fieldMapping: readonly { from: string; to: string }[] | undefined,
):
  | { ok: true; forward?: Map<string, string>; reverse: Map<string, string> }
  | { ok: false; error: MotionAgentMutationError } {
  const reverse = new Map<string, string>();
  if (!fieldMapping || fieldMapping.length === 0) return { ok: true, reverse };
  const forward = new Map<string, string>();
  for (const item of fieldMapping) {
    if (forward.has(item.from)) {
      return {
        ok: false,
        error: {
          code: "invalid_motion_batch",
          message: `fieldMapping 包含重复的源字段 ${item.from}。`,
          details: { field: item.from },
        },
      };
    }
    forward.set(item.from, item.to);
    if (!reverse.has(item.to)) reverse.set(item.to, item.from);
  }
  return { ok: true, forward, reverse };
}

interface ResolvedBatchPlan {
  plan: ReturnType<typeof planMotionCopy>;
  mode: NonNullable<CopyOptions["mode"]>;
  merge: NonNullable<CopyOptions["merge"]>;
  reverseMapping: Map<string, string>;
  sourceMeta: MotionBatchPreviewData["source"];
  sourceSnapshot: DeepReadonly<Pick<NodeInstance, "motion" | "geometryData">>;
  sourceOwnerDevice: MotionDevice | null;
  targetIds: string[];
  allSubscriberIds: string[];
}

function resolveBatchPlan(
  context: MotionAgentMutationContext,
  input: {
    source: MotionBatchSourceInput;
    targetIds?: readonly string[];
    targetQuery?: MotionBatchTargetQuery;
    selectedNodeIds?: readonly string[];
    mode?: CopyOptions["mode"];
    merge?: CopyOptions["merge"];
    fieldMapping?: readonly { from: string; to: string }[];
  },
):
  | { ok: true; resolved: ResolvedBatchPlan }
  | { ok: false; status: "failed" | "rejected"; error: MotionAgentMutationError } {
  if (input.targetIds !== undefined && input.targetQuery !== undefined) {
    return {
      ok: false,
      status: "failed",
      error: {
        code: "invalid_motion_batch",
        message: "targetIds 与 targetQuery 互斥，只能提供其中之一。",
        details: {},
      },
    };
  }
  const mappingResult = parseFieldMapping(input.fieldMapping);
  if (!mappingResult.ok) {
    return { ok: false, status: "failed", error: mappingResult.error };
  }

  const mode: NonNullable<CopyOptions["mode"]> = input.mode ?? "adapt";
  const merge: NonNullable<CopyOptions["merge"]> =
    input.merge ?? (input.source.kind === "node" ? "append" : "overwrite");
  const lookup: DeviceLookup = context.lookupDevice ?? (() => null);
  const materials = context.materials as readonly MaterialItem[];
  const options: CopyOptions = {
    mode,
    merge,
    ...(mappingResult.forward ? { mapping: mappingResult.forward } : {}),
  };

  let plan: ReturnType<typeof planMotionCopy>;
  let sourceMeta: MotionBatchPreviewData["source"];
  let sourceSnapshot: DeepReadonly<Pick<NodeInstance, "motion" | "geometryData">>;
  let sourceOwnerDevice: MotionDevice | null;
  let excludedSourceNodeId: string | undefined;
  let allSubscriberIds: string[] = [];

  if (input.source.kind === "node") {
    const sourceNodeId = input.source.nodeId;
    const sourceNode = context.document.nodes.find((node) => node.id === sourceNodeId);
    if (!sourceNode) {
      return {
        ok: false,
        status: "failed",
        error: {
          code: "target_not_found",
          message: `未找到源对象 ${sourceNodeId}。`,
          details: { nodeId: sourceNodeId },
        },
      };
    }
    if (!sourceNode.motion && !hasMotionFlow(sourceNode as NodeInstance)) {
      return {
        ok: false,
        status: "failed",
        error: {
          code: "motion_source_invalid",
          message: `源对象 ${sourceNode.id} 上没有可复制的动效或流动配置。`,
          details: { nodeId: sourceNode.id },
        },
      };
    }
    excludedSourceNodeId = sourceNode.id;
    plan = planMotionCopy(context.document, sourceNode.id, materials, lookup, options);
    sourceSnapshot = { motion: sourceNode.motion, geometryData: sourceNode.geometryData };
    sourceOwnerDevice = ownerDeviceFor(context.document, sourceNode.id);
    sourceMeta = {
      kind: "node",
      nodeId: sourceNode.id,
      mode,
      merge,
    };
  } else if (input.source.kind === "library") {
    const entryId = input.source.entryId;
    const saved = context.document.canvas.motion?.library?.find((item) => item.id === entryId);
    if (!saved) {
      return {
        ok: false,
        status: "failed",
        error: {
          code: "motion_template_not_found",
          message: `未找到预设或共享模板 ${entryId}。`,
          details: { entryId },
        },
      };
    }
    plan = planMotionEntry(context.document, saved.id, materials, lookup, undefined, options);
    sourceSnapshot = {
      motion: saved.motion,
      geometryData: saved.flow as DeepReadonly<NodeInstance["geometryData"]>,
    };
    sourceOwnerDevice = saved.device
      ? { connectionId: saved.device.connectionId, deviceId: saved.device.deviceId }
      : null;
    sourceMeta = {
      kind: "library",
      entryId: saved.id,
      entryName: saved.name,
      entryKind: saved.kind,
      version: saved.version,
      mode,
      merge,
    };
  } else {
    const { entryId, sourceNodeId } = input.source;
    const saved = context.document.canvas.motion?.library?.find((item) => item.id === entryId);
    if (!saved) {
      return {
        ok: false,
        status: "failed",
        error: {
          code: "motion_template_not_found",
          message: `未找到共享模板 ${entryId}。`,
          details: { entryId },
        },
      };
    }
    const sourceNode = context.document.nodes.find((node) => node.id === sourceNodeId);
    if (!sourceNode) {
      return {
        ok: false,
        status: "failed",
        error: {
          code: "target_not_found",
          message: `未找到模板发布源对象 ${sourceNodeId}。`,
          details: { sourceNodeId },
        },
      };
    }
    if (
      saved.kind !== "template" ||
      sourceNode.motionTemplate?.id !== saved.id ||
      sourceNode.motionTemplate.version !== saved.version ||
      (!sourceNode.motion && !hasMotionFlow(sourceNode as NodeInstance))
    ) {
      return {
        ok: false,
        status: "failed",
        error: {
          code: "invalid_motion_template_source",
          message: `对象 ${sourceNodeId} 不是共享模板 ${entryId} 当前版本的有效发布源。`,
          details: { entryId, sourceNodeId },
        },
      };
    }
    plan = planMotionEntry(context.document, saved.id, materials, lookup, sourceNodeId, options);
    allSubscriberIds = plan.rows.map((row) => row.id);
    sourceSnapshot = { motion: sourceNode.motion, geometryData: sourceNode.geometryData };
    sourceOwnerDevice = ownerDeviceFor(context.document, sourceNode.id);
    sourceMeta = {
      kind: "template_publish",
      nodeId: sourceNode.id,
      entryId: saved.id,
      entryName: saved.name,
      entryKind: saved.kind,
      version: plan.entry?.version ?? saved.version,
      mode,
      merge,
    };
  }

  const nodesById = new Map(context.document.nodes.map((node) => [node.id, node]));
  let resolvedTargetIds: string[];

  if (input.targetIds !== undefined) {
    const missingTargetIds = input.targetIds.filter((id) => !nodesById.has(id));
    if (missingTargetIds.length > 0) {
      return {
        ok: false,
        status: "failed",
        error: {
          code: "target_not_found",
          message: `未找到目标对象：${missingTargetIds.join(", ")}。`,
          details: { missingTargetIds },
        },
      };
    }
    if (excludedSourceNodeId && input.targetIds.includes(excludedSourceNodeId)) {
      return {
        ok: false,
        status: "failed",
        error: {
          code: "invalid_motion_batch",
          message: `批量目标列表不能包含源对象自身 (${excludedSourceNodeId})。`,
          details: { sourceNodeId: excludedSourceNodeId },
        },
      };
    }
    if (input.source.kind === "template_publish") {
      const subscriberSet = new Set(allSubscriberIds);
      const nonSubscribers = input.targetIds.filter((id) => !subscriberSet.has(id));
      if (nonSubscribers.length > 0) {
        return {
          ok: false,
          status: "failed",
          error: {
            code: "invalid_motion_template_subscriber",
            message: `以下对象未引用当前版本共享模板，不能纳入模板发布：${nonSubscribers.join(", ")}。`,
            details: { entryId: input.source.entryId, nonSubscribers },
          },
        };
      }
    }
    resolvedTargetIds = [...input.targetIds];
  } else if (input.targetQuery !== undefined) {
    const query = input.targetQuery;
    const selectedSet = new Set(input.selectedNodeIds ?? []);
    const nameMatch = query.nameMatch ?? "contains";
    const normalizedName = query.name?.toLocaleLowerCase();
    const subscriberSet =
      input.source.kind === "template_publish" ? new Set(allSubscriberIds) : undefined;
    const matches = context.document.nodes.filter((node) => {
      if (excludedSourceNodeId && node.id === excludedSourceNodeId) return false;
      if (subscriberSet && !subscriberSet.has(node.id)) return false;
      if (query.types && !query.types.includes(node.type)) return false;
      if (query.selected !== undefined && selectedSet.has(node.id) !== query.selected) return false;
      if (normalizedName !== undefined) {
        const nodeName = node.name.toLocaleLowerCase();
        if (
          nameMatch === "exact" ? nodeName !== normalizedName : !nodeName.includes(normalizedName)
        ) {
          return false;
        }
      }
      return true;
    });
    if (matches.length === 0) {
      return {
        ok: false,
        status: "failed",
        error: {
          code: "target_not_found",
          message: "未找到符合条件的目标对象。",
          details: {},
        },
      };
    }
    if (matches.length > MAX_BATCH_TARGETS) {
      return {
        ok: false,
        status: "rejected",
        error: {
          code: "too_many_target_candidates",
          message: `匹配到 ${matches.length} 个目标对象，超过单次批量上限 ${MAX_BATCH_TARGETS}，请收紧查询条件。`,
          details: { matchCount: matches.length, limit: MAX_BATCH_TARGETS },
        },
      };
    }
    resolvedTargetIds = matches.map((node) => node.id);
  } else if (input.source.kind === "template_publish") {
    if (allSubscriberIds.length > MAX_BATCH_TARGETS) {
      return {
        ok: false,
        status: "rejected",
        error: {
          code: "too_many_target_candidates",
          message: `共享模板引用对象有 ${allSubscriberIds.length} 个，超过单次批量上限 ${MAX_BATCH_TARGETS}。`,
          details: { matchCount: allSubscriberIds.length, limit: MAX_BATCH_TARGETS },
        },
      };
    }
    resolvedTargetIds = [...allSubscriberIds];
  } else {
    return {
      ok: false,
      status: "failed",
      error: {
        code: "invalid_motion_batch",
        message: "必须提供 targetIds 或 targetQuery 以指定批量适配目标。",
        details: {},
      },
    };
  }

  return {
    ok: true,
    resolved: {
      plan,
      mode,
      merge,
      reverseMapping: mappingResult.reverse,
      sourceMeta,
      sourceSnapshot,
      sourceOwnerDevice,
      targetIds: resolvedTargetIds,
      allSubscriberIds,
    },
  };
}

function buildPreviewData(
  document: ReadonlyEditorDocument,
  resolved: ResolvedBatchPlan,
): MotionBatchPreviewData {
  const {
    plan,
    mode,
    reverseMapping,
    sourceMeta,
    sourceSnapshot,
    sourceOwnerDevice,
    targetIds,
    allSubscriberIds,
  } = resolved;
  const rowsById = new Map(plan.rows.map((row) => [row.id, row]));
  const nodesById = new Map(document.nodes.map((node) => [node.id, node]));
  const sourceInputs =
    mode === "visual" ? [] : extractAdaptedInputs(sourceSnapshot, sourceOwnerDevice, new Map());

  const compatible: MotionBatchPreviewCompatibleRow[] = [];
  const needsRepair: MotionBatchPreviewNeedsRepairRow[] = [];
  const refCounts = emptyReferenceCounts();
  const localFields = new Set<string>();
  const externalReferences = new Set<string>();
  const connectionIds = new Set<string>();

  for (const inputItem of sourceInputs) {
    if (inputItem.inheritedFromOwner && mode === "adapt") {
      localFields.add(inputItem.propertyId);
    }
    if (!inputItem.inheritedFromOwner || mode === "full") {
      if (inputItem.device) {
        externalReferences.add(
          [inputItem.device.connectionId, inputItem.device.deviceId, inputItem.propertyId].join(
            " / ",
          ),
        );
        connectionIds.add(inputItem.device.connectionId);
      }
    }
  }
  if (mode !== "visual") {
    for (const eventRule of sourceSnapshot.motion?.events ?? []) {
      if (eventRule.sourceId) externalReferences.add(eventRule.sourceId);
    }
  }

  for (const targetId of targetIds) {
    const node = nodesById.get(targetId)!;
    const row = rowsById.get(targetId);
    const ownerDevice = ownerDeviceFor(document, targetId);
    const beforeRef: MotionBatchTemplateRefPair | null = node.motionTemplate
      ? { id: node.motionTemplate.id, version: node.motionTemplate.version }
      : null;

    if (!row || row.issues.length > 0) {
      const rawIssues = row?.issues ?? [{ code: "invalid" as const, detail: "target" }];
      const issues: MotionBatchIssueItem[] = rawIssues.map((item) => ({
        code: item.code,
        ...(item.detail === undefined ? {} : { detail: item.detail }),
        message: issueMessage(item),
      }));
      const referenceChange: MotionBatchReferenceChangeItem =
        sourceMeta.kind === "template_publish" && beforeRef
          ? { before: beforeRef, after: beforeRef, change: "keep_previous_conflict" }
          : { before: beforeRef, after: beforeRef, change: "none" };
      recordReferenceChange(refCounts, referenceChange.change);
      if (mode !== "visual" && ownerDevice && localFields.size > 0) {
        connectionIds.add(ownerDevice.connectionId);
      }
      needsRepair.push({
        targetId: node.id,
        targetName: node.name,
        nodeType: node.type,
        device: ownerDevice,
        issues,
        repairHint: repairHintForIssues(issues),
        referenceChange,
      });
      continue;
    }

    const candidate = plan.candidate(targetId);
    const afterRef: MotionBatchTemplateRefPair | null = candidate?.motionTemplate
      ? { id: candidate.motionTemplate.id, version: candidate.motionTemplate.version }
      : null;
    const referenceChange = computeReferenceChange(beforeRef, afterRef);
    recordReferenceChange(refCounts, referenceChange.change);
    const adaptedInputs = candidate
      ? extractAdaptedInputs(candidate, ownerDevice, reverseMapping)
      : [];
    for (const inputItem of adaptedInputs) {
      if (inputItem.device) {
        connectionIds.add(inputItem.device.connectionId);
        if (!inputItem.inheritedFromOwner) {
          externalReferences.add(
            [inputItem.device.connectionId, inputItem.device.deviceId, inputItem.propertyId].join(
              " / ",
            ),
          );
        }
      }
    }
    compatible.push({
      targetId: node.id,
      targetName: node.name,
      nodeType: node.type,
      device: ownerDevice,
      adaptedInputs,
      referenceChange,
    });
  }

  if (sourceMeta.kind === "template_publish") {
    const requestedSet = new Set(targetIds);
    const omittedCount = allSubscriberIds.filter((id) => !requestedSet.has(id)).length;
    refCounts.skippedConflict += omittedCount;
  }

  const affectedObjectCount = compatible.length;
  const documentObjectCount = document.nodes.length;
  const documentFraction =
    documentObjectCount > 0 ? Math.min(1, affectedObjectCount / documentObjectCount) : 0;
  const approvalReasons: MotionBatchApprovalReason[] = [];
  if (affectedObjectCount >= 10) approvalReasons.push("at_least_10_objects");
  if (affectedObjectCount >= 3 && documentFraction >= 0.25) {
    approvalReasons.push("at_least_3_and_quarter_document");
  }

  return {
    source: sourceMeta,
    compatible,
    needsRepair,
    compatibleTargetIds: compatible.map((item) => item.targetId),
    needsRepairTargetIds: needsRepair.map((item) => item.targetId),
    counts: {
      requested: targetIds.length,
      compatible: compatible.length,
      needsRepair: needsRepair.length,
    },
    referenceChanges: {
      ...refCounts,
      localFields: [...localFields],
      externalReferences: [...externalReferences],
      connectionIds: [...connectionIds].sort(),
    },
    impact: {
      affectedObjectCount,
      documentObjectCount,
      documentFraction,
      requiresApproval: approvalReasons.length > 0,
      approvalReasons,
    },
  };
}

export function previewMotionBatchForAgent(
  context: MotionAgentMutationContext,
  input: MotionBatchPreviewInput,
): MotionBatchPreviewResult {
  const resolution = resolveBatchPlan(context, input);
  if (!resolution.ok) {
    return { ok: false, status: resolution.status, error: resolution.error };
  }
  const data = buildPreviewData(context.document, resolution.resolved);
  const approvalNote = data.impact.requiresApproval ? "，执行前需要用户确认" : "";
  const summary = `预检 ${data.counts.requested} 个对象：${data.counts.compatible} 个兼容，${data.counts.needsRepair} 个待修复${approvalNote}。`;
  return { ok: true, data, summary };
}

export function prepareMotionPresetSaveForAgent(
  context: MotionAgentMutationContext,
  input: MotionPresetSaveInput,
): MotionPresetSavePreparationResult {
  const node = context.document.nodes.find((item) => item.id === input.sourceNodeId);
  if (!node) {
    return {
      ok: false,
      status: "failed",
      error: {
        code: "target_not_found",
        message: `未找到源对象 ${input.sourceNodeId}。`,
        details: { sourceNodeId: input.sourceNodeId },
      },
    };
  }
  const trimmedName = input.name.trim();
  if (!trimmedName) {
    return {
      ok: false,
      status: "failed",
      error: {
        code: "invalid_motion_preset",
        message: "预设或共享模板名称不能为空。",
        details: { sourceNodeId: node.id },
      },
    };
  }
  if (!node.motion && !hasMotionFlow(node as NodeInstance)) {
    return {
      ok: false,
      status: "failed",
      error: {
        code: "motion_source_invalid",
        message: `源对象 ${node.id} 没有可保存的动效或流动配置。`,
        details: { sourceNodeId: node.id },
      },
    };
  }
  const entryId = createUuid();
  const version = createUuid();
  const command = saveMotionEntry(node.id, trimmedName, input.kind, { id: entryId, version });
  const label = input.kind === "template" ? "共享模板" : "独立预设";
  return {
    ok: true,
    command,
    summary: `已从 ${node.name} (${node.id}) 创建${label}「${trimmedName}」。`,
    output: {
      sourceNodeId: node.id,
      entryId,
      version,
      name: trimmedName,
      kind: input.kind,
      templateRef: input.kind === "template" ? { id: entryId, version } : null,
    },
  };
}

export function prepareMotionBatchApplyForAgent(
  context: MotionAgentMutationContext,
  input: MotionBatchApplyInput,
): MotionBatchApplyPreparationResult {
  if (input.targetIds.length === 0) {
    return {
      ok: false,
      status: "failed",
      error: {
        code: "invalid_motion_batch",
        message: "批量应用必须指定至少一个目标对象。",
        details: {},
      },
    };
  }
  const resolution = resolveBatchPlan(context, {
    source: input.source,
    targetIds: input.targetIds,
    mode: input.mode,
    merge: input.merge,
    fieldMapping: input.fieldMapping,
  });
  if (!resolution.ok) {
    return { ok: false, status: resolution.status, error: resolution.error };
  }
  const { plan, sourceMeta, targetIds, allSubscriberIds } = resolution.resolved;
  const preview = buildPreviewData(context.document, resolution.resolved);

  if (preview.needsRepair.length > 0) {
    return {
      ok: false,
      status: "failed",
      error: {
        code: "motion_batch_incompatible",
        message: `批量目标包含 ${preview.needsRepair.length} 个待修复对象，未执行任何写入。`,
        details: {
          completedTargetIds: [],
          incompleteTargetIds: [...targetIds],
          compatibleTargetIds: preview.compatibleTargetIds,
          incompatibleTargets: preview.needsRepair.map((row) => ({
            targetId: row.targetId,
            targetName: row.targetName,
            issues: row.issues,
            repairHint: row.repairHint,
          })),
        },
      },
    };
  }

  let skippedTargetIds: string[] | undefined;
  const refCounts: MotionBatchReferenceChangeCounts = {
    attached: preview.referenceChanges.attached,
    updated: preview.referenceChanges.updated,
    detached: preview.referenceChanges.detached,
    replaced: preview.referenceChanges.replaced,
    unchanged: preview.referenceChanges.unchanged,
    skippedConflict: preview.referenceChanges.skippedConflict,
  };

  if (input.source.kind === "template_publish") {
    const selectedSet = new Set(targetIds);
    const omitted = allSubscriberIds.filter((id) => !selectedSet.has(id));
    if (omitted.length > 0) {
      if (input.skippedSubscribers !== "keep_previous") {
        return {
          ok: false,
          status: "failed",
          error: {
            code: "motion_template_subscribers_omitted",
            message: `仍有 ${omitted.length} 个共享模板引用对象未纳入发布，请先修复或显式设置 skippedSubscribers 为 keep_previous。`,
            details: {
              entryId: input.source.entryId,
              completedTargetIds: [],
              skippedTargetIds: omitted,
            },
          },
        };
      }
      skippedTargetIds = omitted;
      refCounts.skippedConflict += omitted.length;
    }
  }

  const command = plan.command(
    [...targetIds],
    skippedTargetIds && skippedTargetIds.length > 0 ? "keepPrevious" : undefined,
  );
  return {
    ok: true,
    command,
    summary: `已将动效批量应用至 ${targetIds.length} 个兼容对象。`,
    output: {
      appliedTargetIds: [...targetIds],
      appliedCount: targetIds.length,
      sourceKind: input.source.kind,
      ...(sourceMeta.entryId === undefined ? {} : { entryId: sourceMeta.entryId }),
      ...(sourceMeta.version === undefined ? {} : { entryVersion: sourceMeta.version }),
      referenceChanges: refCounts,
      ...(skippedTargetIds ? { skippedTargetIds } : {}),
    },
  };
}
