import { createUuid } from "@ek-aiot/uuid";
import type { DeepReadonly, ReadonlyEditorDocument } from "../commands/types";
import { hasControlChars } from "../data-sources/json";
import { sequenceRelations, validSequenceStep, type SequenceStep } from "../types/scenario";
import {
  motionInputs,
  supportsBodyTransform,
  type MotionDevice,
  type NodeInstance,
  type PathTravel,
} from "../types/schema";
import { isTextNodeType } from "../utils/nodeTypes";
import { externalMotionSources, validMotionEvents, type MotionEventRule } from "./motionEvents";
import { canEnableMotion, type MotionRow } from "./motionManager";
import { normalizeMotionLocale, type MotionViewLocale } from "./motionViewModel";
import { planSequence, sequenceReason, sequenceTargets } from "./sequence";
import { simulationLabels, type SimulationRow } from "./simulation";

// ---------------------------------------------------------------------------
// 1. Motion Manager Workbench pure state helpers (extracted from motionManagerDialog.ts)
// ---------------------------------------------------------------------------

export type MotionManagerGroupBy = "" | "object" | "layer" | "devices" | "fields";

export interface MotionManagerFilterState {
  query: string;
  kind: string;
  status: string;
  fieldKey: string;
}

export interface MotionManagerFilterOption {
  value: string;
  label: string;
}

export interface MotionManagerFilterOptions {
  kinds: readonly MotionManagerFilterOption[];
  fields: readonly MotionManagerFilterOption[];
  statuses: readonly MotionManagerFilterOption[];
}

export interface MotionManagerSequenceRow {
  id: string;
  nodeName: string;
  after?: string;
  afterName?: string;
  relation?: SequenceStep["relation"];
  signal?: string;
  fields: readonly string[];
  fieldLabels: readonly string[];
  broken: boolean;
  issue?: ReturnType<typeof planSequence>["issues"][number];
  label: string;
}

export interface MotionManagerSummaryCounts {
  visibleCount: number;
  totalCount: number;
  enabledCount: number;
  activeCount: number;
  pendingCount: number;
  errorCount: number;
  brokenSequenceCount: number;
  issueCount: number;
}

export interface MotionManagerRowGroup {
  key: string;
  label: string;
  rows: readonly MotionRow[];
}

export interface SelectionRebindGroup {
  connectionId: string;
  deviceId: string;
  nodeIds: readonly string[];
}

export interface EventRedirectCandidate {
  sourceId: string;
  sourceRuleId?: string;
  label: string;
}

export interface SelectionMotionNoticeSummary {
  externalSources: readonly { nodeId: string; missing: boolean }[];
  devices: readonly MotionDevice[];
  hasIssues: boolean;
}

const MANAGER_KIND_LABELS: Record<"zh" | "en", Record<string, string>> = {
  zh: {
    rotation: "旋转",
    styles: "状态样式",
    events: "事件",
    flow: "管道流向",
    mechanical: "机械",
    rangeFill: "数值填充",
    transform: "变换",
    travel: "路径运动",
    trace: "描边",
    emphasis: "强调",
    custom: "自定义效果",
    sequence: "演示编排",
  },
  en: {
    rotation: "Rotation",
    styles: "State style",
    events: "Event",
    flow: "Flow",
    mechanical: "Mechanical",
    rangeFill: "Range fill",
    transform: "Transform",
    travel: "Path travel",
    trace: "Trace",
    emphasis: "Emphasis",
    custom: "Custom effect",
    sequence: "Demo sequence",
  },
};

const MANAGER_STATUS_LABELS: Record<"zh" | "en", Record<string, string>> = {
  zh: {
    active: "生效",
    enabled: "已启用",
    disabled: "已禁用",
    pending: "待配置",
    error: "异常",
  },
  en: {
    active: "Active",
    enabled: "Enabled",
    disabled: "Disabled",
    pending: "Pending",
    error: "Error",
  },
};

export function formatMotionPath(parts: readonly string[]): string {
  return parts.map((segment) => segment || "—").join(" / ");
}

function kindLabel(kind: string, locale: "zh" | "en"): string {
  return MANAGER_KIND_LABELS[locale][kind] ?? kind.replace(/([A-Z])/g, " $1").toLowerCase();
}

export function projectMotionManagerSequenceSteps(
  doc: ReadonlyEditorDocument,
  locale?: MotionViewLocale,
): MotionManagerSequenceRow[] {
  const normalized = normalizeMotionLocale(locale);
  const sim = simulationLabels[normalized === "en" ? "en-US" : "zh-CN"];
  const nodesById = new Map(doc.nodes.map((node) => [node.id, node]));
  const issuesById = new Map(planSequence(doc).issues.map((issue) => [issue.id, issue]));

  return doc.nodes.flatMap((node): MotionManagerSequenceRow[] => {
    const step = node.sequence;
    if (!step) return [];
    const issue = issuesById.get(node.id);
    const afterName = step.after ? nodesById.get(step.after)?.name : undefined;
    const rawInputs = step.inputs.map((input) => [
      input.connectionId,
      input.deviceId,
      input.propertyId,
    ]);
    const fields = rawInputs.map((parts) => JSON.stringify(parts));
    const fieldLabels = rawInputs.map(formatMotionPath);
    const relationLabel =
      step.relation === "start" ? sim.afterStart : step.relation ? sim[step.relation] : undefined;
    const label = [
      sim.sequence,
      afterName,
      step.after,
      step.after ? "→" : sim.root,
      node.name,
      node.id,
      relationLabel,
      step.signal,
      ...fieldLabels,
      issue && sequenceReason(issue, sim),
    ]
      .filter(Boolean)
      .join(" ");

    return [
      {
        id: node.id,
        nodeName: node.name,
        after: step.after,
        afterName,
        relation: step.relation,
        signal: step.signal,
        fields,
        fieldLabels,
        broken: Boolean(issue),
        issue,
        label,
      },
    ];
  });
}

export function collectMotionManagerFilterOptions(
  rows: readonly MotionRow[],
  steps: readonly MotionManagerSequenceRow[] = [],
  locale?: MotionViewLocale,
): MotionManagerFilterOptions {
  const normalized = normalizeMotionLocale(locale);
  const kindSet = new Set<string>([
    ...rows.map((row) => row.kind),
    ...(steps.length > 0 ? ["sequence"] : []),
  ]);
  const kinds: MotionManagerFilterOption[] = [...kindSet].map((value) => ({
    value,
    label: kindLabel(value, normalized),
  }));

  const fieldMap = new Map<string, string>();
  for (const row of rows) {
    for (const parts of row.fields) {
      fieldMap.set(JSON.stringify(parts), formatMotionPath(parts));
    }
  }
  for (const step of steps) {
    step.fields.forEach((fieldKey, index) => {
      if (!fieldMap.has(fieldKey)) {
        fieldMap.set(fieldKey, step.fieldLabels[index] ?? fieldKey);
      }
    });
  }
  const fields: MotionManagerFilterOption[] = [...fieldMap.entries()].map(([value, label]) => ({
    value,
    label,
  }));

  const statuses: MotionManagerFilterOption[] = (
    ["active", "enabled", "disabled", "pending", "error"] as const
  ).map((value) => ({
    value,
    label: MANAGER_STATUS_LABELS[normalized][value]!,
  }));

  return { kinds, fields, statuses };
}

export function filterMotionManagerRows(
  rows: readonly MotionRow[],
  filter: MotionManagerFilterState,
  locale?: MotionViewLocale,
): MotionRow[] {
  const normalized = normalizeMotionLocale(locale);
  const query = filter.query.trim().toLowerCase();

  return rows.filter((row) => {
    if (filter.kind && filter.kind !== row.kind) return false;
    if (filter.fieldKey && !row.fields.some((parts) => JSON.stringify(parts) === filter.fieldKey)) {
      return false;
    }
    if (filter.status) {
      if (filter.status === "enabled") {
        if (!row.enabled) return false;
      } else if (filter.status === "disabled") {
        if (row.enabled) return false;
      } else if (filter.status === "error") {
        if (row.status !== "pending" && row.status !== "error") return false;
      } else if (row.status !== filter.status) {
        return false;
      }
    }
    if (!query) return true;
    const haystack = [
      row.object,
      row.layer,
      row.detail,
      kindLabel(row.kind, normalized),
      ...row.devices.map(formatMotionPath),
      ...row.fields.map(formatMotionPath),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  });
}

export function filterMotionManagerSequenceSteps(
  steps: readonly MotionManagerSequenceRow[],
  filter: MotionManagerFilterState,
): MotionManagerSequenceRow[] {
  const query = filter.query.trim().toLowerCase();
  return steps.filter((step) => {
    if (filter.kind && filter.kind !== "sequence") return false;
    if (filter.status && !(filter.status === "error" && step.broken)) return false;
    if (filter.fieldKey && !step.fields.includes(filter.fieldKey)) return false;
    if (query && !step.label.toLowerCase().includes(query)) return false;
    return true;
  });
}

export function summarizeMotionManagerRows(
  allRows: readonly MotionRow[],
  visibleRows: readonly MotionRow[],
  allSteps: readonly MotionManagerSequenceRow[] = [],
  visibleSteps: readonly MotionManagerSequenceRow[] = [],
): MotionManagerSummaryCounts {
  const enabledCount = visibleRows.filter((row) => row.enabled).length;
  const activeCount = visibleRows.filter((row) => row.status === "active").length;
  const pendingCount = visibleRows.filter((row) => row.status === "pending").length;
  const errorCount = visibleRows.filter((row) => row.status === "error").length;
  const brokenSequenceCount = visibleSteps.filter((step) => step.broken).length;

  return {
    visibleCount: visibleRows.length + visibleSteps.length,
    totalCount: allRows.length + allSteps.length,
    enabledCount,
    activeCount,
    pendingCount,
    errorCount,
    brokenSequenceCount,
    issueCount: pendingCount + errorCount + brokenSequenceCount,
  };
}

export function groupMotionManagerRows(
  rows: readonly MotionRow[],
  groupBy: MotionManagerGroupBy,
): MotionManagerRowGroup[] {
  if (!groupBy) {
    return rows.length > 0 ? [{ key: "", label: "", rows: [...rows] }] : [];
  }

  const buckets = new Map<string, { label: string; rows: MotionRow[] }>();
  for (const row of rows) {
    const entries: Array<{ key: string; label: string }> =
      groupBy === "fields"
        ? row.fields.map((parts) => ({
            key: JSON.stringify(parts),
            label: formatMotionPath(parts),
          }))
        : groupBy === "devices"
          ? row.devices.map((parts) => ({
              key: JSON.stringify(parts),
              label: formatMotionPath(parts),
            }))
          : groupBy === "layer"
            ? [{ key: row.layer, label: row.layer }]
            : [{ key: row.object, label: row.object }];

    const effective = entries.length > 0 ? entries : [{ key: "", label: "—" }];
    for (const entry of effective) {
      const existing = buckets.get(entry.key);
      if (existing) existing.rows.push(row);
      else buckets.set(entry.key, { label: entry.label, rows: [row] });
    }
  }

  return [...buckets.entries()].map(([key, bucket]) => ({
    key,
    label: bucket.label,
    rows: bucket.rows,
  }));
}

export function resolveMotionManagerBatchScope(
  rows: readonly MotionRow[],
  action: "enable" | "disable" | "delete",
): MotionRow[] {
  if (action === "delete") return [...rows];
  if (action === "disable") return rows.filter((row) => row.enabled);
  return rows.filter((row) => canEnableMotion(row));
}

export function collectSelectionRebindGroups(
  doc: ReadonlyEditorDocument,
  selection: readonly string[],
): SelectionRebindGroup[] {
  const groups = new Map<string, { connectionId: string; deviceId: string; nodeIds: string[] }>();
  for (const nodeId of selection) {
    const owner = Object.prototype.hasOwnProperty.call(doc.dataSources.bindings, nodeId)
      ? doc.dataSources.bindings[nodeId]
      : undefined;
    if (!owner?.deviceId) continue;
    const key = JSON.stringify([owner.connectionId, owner.deviceId]);
    const existing = groups.get(key);
    if (existing) existing.nodeIds.push(nodeId);
    else {
      groups.set(key, {
        connectionId: owner.connectionId,
        deviceId: owner.deviceId,
        nodeIds: [nodeId],
      });
    }
  }
  return [...groups.values()];
}

export function listEventRedirectCandidates(
  doc: ReadonlyEditorDocument,
  nodeId: string,
  rule: DeepReadonly<MotionEventRule>,
): EventRedirectCandidate[] {
  const candidates: EventRedirectCandidate[] = [];
  for (const node of doc.nodes) {
    const title = `${node.name} · ${node.id}`;
    if (rule.sourceRuleId) {
      for (const event of node.motion?.events ?? []) {
        if (node.id === nodeId && event.id === rule.id) continue;
        candidates.push({
          sourceId: node.id,
          sourceRuleId: event.id,
          label: `${title} · ${event.id}`,
        });
      }
    } else {
      candidates.push({
        sourceId: node.id,
        label: title,
      });
    }
  }
  return candidates;
}

export function projectSelectionMotionNotice(
  doc: ReadonlyEditorDocument,
  selection: readonly string[],
): SelectionMotionNoticeSummary {
  if (!selection.length) {
    return { externalSources: [], devices: [], hasIssues: false };
  }
  const selectedIds = new Set(selection);
  const existingNodeIds = new Set(doc.nodes.map((node) => node.id));
  const selectedNodes = doc.nodes.filter(
    (node) => selectedIds.has(node.id) && (node.motion || node.sequence),
  );
  const externalSources = externalMotionSources(selectedNodes, selectedIds).map((nodeId) => ({
    nodeId,
    missing: !existingNodeIds.has(nodeId),
  }));

  const deviceMap = new Map<string, MotionDevice>();
  for (const node of selectedNodes) {
    const binding = Object.prototype.hasOwnProperty.call(doc.dataSources.bindings, node.id)
      ? doc.dataSources.bindings[node.id]
      : undefined;
    if (binding?.deviceId) {
      deviceMap.set(JSON.stringify([binding.connectionId, binding.deviceId]), {
        connectionId: binding.connectionId,
        deviceId: binding.deviceId,
      });
    }
    for (const input of motionInputs(node.motion)) {
      if (input.device) {
        deviceMap.set(JSON.stringify([input.device.connectionId, input.device.deviceId]), {
          connectionId: input.device.connectionId,
          deviceId: input.device.deviceId,
        });
      }
    }
  }

  return {
    externalSources,
    devices: [...deviceMap.values()],
    hasIssues: externalSources.some((source) => source.missing),
  };
}

// ---------------------------------------------------------------------------
// 2. Scene Editor pure state helpers (extracted from sceneEditor.ts)
// ---------------------------------------------------------------------------

export type SceneEventTrigger = "scene-enter" | "scene-exit";
export type SceneEventEffectKind = "transition" | "sweep";
export type SceneTransitionTarget = "body" | "whole" | "text" | "icon";

export interface SceneEventDraft {
  existingId?: string;
  event: SceneEventTrigger;
  effect: SceneEventEffectKind;
  delayMs: number;
  durationMs: number;
  color: string;
  // transition fields
  target: SceneTransitionTarget;
  fade: boolean;
  slideX: number;
  slideY: number;
  scale: number;
  // sweep fields
  angle: number;
  width: number;
  intensity: number;
  intervalMs: number;
  count: number;
  maskLeft: number;
  maskRight: number;
  maskTop: number;
  maskBottom: number;
}

export type SceneEventDraftErrorCode =
  | "rule_limit"
  | "invalid_delay"
  | "invalid_duration"
  | "invalid_color"
  | "invalid_slide"
  | "invalid_scale"
  | "invalid_angle"
  | "invalid_width"
  | "invalid_intensity"
  | "invalid_interval"
  | "invalid_count"
  | "invalid_mask"
  | "invalid_rule";

export type BuildSceneEventRulesResult =
  | { ok: true; rule: MotionEventRule; rules: MotionEventRule[] }
  | { ok: false; errors: readonly SceneEventDraftErrorCode[] };

export function listSceneEditorNodes(
  doc: ReadonlyEditorDocument,
): readonly DeepReadonly<NodeInstance>[] {
  return doc.nodes.filter((node) => supportsBodyTransform(node.type));
}

export function sceneTransitionTargets(node: DeepReadonly<NodeInstance>): SceneTransitionTarget[] {
  const targets: SceneTransitionTarget[] = ["body", "whole"];
  if (isTextNodeType(node.type) || node.businessData.dataBindings.length > 0) {
    targets.push("text");
  }
  if (
    !isTextNodeType(node.type) &&
    node.type !== "rect" &&
    node.type !== "circle" &&
    node.type !== "polygon"
  ) {
    targets.push("icon");
  }
  return targets;
}

export function createSceneEventDraft(
  node: DeepReadonly<NodeInstance>,
  event: SceneEventTrigger,
  effect: SceneEventEffectKind,
): SceneEventDraft {
  const prior = node.motion?.events?.find((rule) => rule.event === event && rule.effect === effect);
  return {
    existingId: prior?.id,
    event,
    effect,
    delayMs: prior?.delayMs ?? 0,
    durationMs: prior?.durationMs ?? 1000,
    color: prior?.color ?? "#ffffff",
    target: prior?.target ?? "body",
    fade: prior?.fade ?? true,
    slideX: prior?.slideX ?? 0,
    slideY: prior?.slideY ?? 0,
    scale: prior?.scale ?? 1,
    angle: prior?.angle ?? 0,
    width: prior?.width ?? 32,
    intensity: prior?.intensity ?? 0.6,
    intervalMs: prior?.intervalMs ?? 0,
    count: prior?.count ?? 1,
    maskLeft: prior?.maskLeft ?? 0,
    maskRight: prior?.maskRight ?? 0,
    maskTop: prior?.maskTop ?? 0,
    maskBottom: prior?.maskBottom ?? 0,
  };
}

function isIntInRange(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

function isFiniteInRange(value: number, min: number, max: number): boolean {
  return Number.isFinite(value) && value >= min && value <= max;
}

export function buildSceneEventRules(
  existingRules: readonly DeepReadonly<MotionEventRule>[],
  draft: SceneEventDraft,
  createId: () => string = createUuid,
): BuildSceneEventRulesResult {
  const errors: SceneEventDraftErrorCode[] = [];
  const cloned = existingRules.map((rule) => ({ ...rule }));
  const priorIndex = draft.existingId
    ? cloned.findIndex((rule) => rule.id === draft.existingId)
    : cloned.findIndex((rule) => rule.event === draft.event && rule.effect === draft.effect);

  if (priorIndex < 0 && cloned.length >= 32) {
    errors.push("rule_limit");
  }
  if (!isIntInRange(draft.delayMs, 0, 60000)) errors.push("invalid_delay");
  if (!isIntInRange(draft.durationMs, 100, 60000)) errors.push("invalid_duration");
  if (!/^#[0-9a-f]{6}$/i.test(draft.color)) errors.push("invalid_color");

  if (draft.effect === "sweep") {
    if (!isIntInRange(draft.angle, -360, 360)) errors.push("invalid_angle");
    if (!isIntInRange(draft.width, 1, 4096)) errors.push("invalid_width");
    if (!isFiniteInRange(draft.intensity, 0, 1)) errors.push("invalid_intensity");
    if (!isIntInRange(draft.intervalMs, 0, 60000)) errors.push("invalid_interval");
    if (!isIntInRange(draft.count, 1, 10)) errors.push("invalid_count");
    const masksValid =
      isIntInRange(draft.maskLeft, 0, 99) &&
      isIntInRange(draft.maskRight, 0, 99) &&
      isIntInRange(draft.maskTop, 0, 99) &&
      isIntInRange(draft.maskBottom, 0, 99) &&
      draft.maskLeft + draft.maskRight < 100 &&
      draft.maskTop + draft.maskBottom < 100;
    if (!masksValid) errors.push("invalid_mask");
  } else {
    if (!isIntInRange(draft.slideX, -10000, 10000) || !isIntInRange(draft.slideY, -10000, 10000)) {
      errors.push("invalid_slide");
    }
    if (!isFiniteInRange(draft.scale, 0, 10)) errors.push("invalid_scale");
  }

  if (errors.length > 0) return { ok: false, errors };

  const prior = priorIndex >= 0 ? cloned[priorIndex] : undefined;
  const id = prior?.id ?? draft.existingId ?? createId();
  const rule: MotionEventRule =
    draft.effect === "sweep"
      ? {
          id,
          event: draft.event,
          effect: "sweep",
          color: draft.color,
          delayMs: draft.delayMs,
          durationMs: draft.durationMs,
          angle: draft.angle,
          width: draft.width,
          intensity: draft.intensity,
          intervalMs: draft.intervalMs,
          count: draft.count,
          maskLeft: draft.maskLeft,
          maskRight: draft.maskRight,
          maskTop: draft.maskTop,
          maskBottom: draft.maskBottom,
        }
      : {
          id,
          event: draft.event,
          effect: "transition",
          color: draft.color,
          delayMs: draft.delayMs,
          durationMs: draft.durationMs,
          target: draft.target,
          fade: draft.fade,
          slideX: draft.slideX,
          slideY: draft.slideY,
          scale: draft.scale,
        };

  if (priorIndex >= 0) cloned[priorIndex] = rule;
  else cloned.push(rule);

  if (!validMotionEvents(cloned)) {
    return { ok: false, errors: ["invalid_rule"] };
  }
  return { ok: true, rule, rules: cloned };
}

// ---------------------------------------------------------------------------
// 3. Sequence Editor pure state helpers (extracted from sequenceEditor.ts)
// ---------------------------------------------------------------------------

export type SequenceRelationKind = (typeof sequenceRelations)[number]["name"];

export interface SequenceStepDraft {
  nodeId: string;
  after: string;
  relation: SequenceRelationKind;
  delay: number;
  duration: number;
  repeats: number;
  progress: number;
  cycles: number;
  signal: string;
  timeoutMs: number;
  onTimeout: "stop" | "continue";
}

export interface SequenceDraftVisibility {
  relationEnabled: boolean;
  delayEnabled: boolean;
  showProgress: boolean;
  showCycles: boolean;
  showSignal: boolean;
  showTimeout: boolean;
  showOnTimeout: boolean;
}

export interface SequenceAfterOption {
  id: string;
  name: string;
  missing: boolean;
}

export interface SequenceStepDraftModel {
  draft: SequenceStepDraft;
  afterOptions: readonly SequenceAfterOption[];
  hasStep: boolean;
  visibility: SequenceDraftVisibility;
  existingInputsSummary: string;
}

export type SequenceStepBuildError =
  | { code: "missing_inputs" }
  | { code: "invalid_duration" }
  | { code: "invalid_delay" }
  | { code: "invalid_repeats" }
  | { code: "invalid_threshold" }
  | { code: "missing_signal" }
  | { code: "invalid_timeout" }
  | { code: "keyframe_exceeds_duration"; minDuration: number }
  | { code: "invalid_step" };

export type BuildSequenceStepResult =
  | { ok: true; step: SequenceStep }
  | { ok: false; error: SequenceStepBuildError };

export function resolveSequenceDraftVisibility(
  draft: Pick<SequenceStepDraft, "after" | "relation" | "timeoutMs">,
): SequenceDraftVisibility {
  const hasAfter = Boolean(draft.after);
  const mode = hasAfter ? draft.relation : "";
  const config = sequenceRelations.find((item) => item.name === mode);
  const showTimeout = Boolean(config?.timeout);
  return {
    relationEnabled: hasAfter,
    delayEnabled: !(hasAfter && draft.relation === "same"),
    showProgress: mode === "progress",
    showCycles: mode === "cycles",
    showSignal: config?.field === "signal",
    showTimeout,
    showOnTimeout: showTimeout && draft.timeoutMs > 0,
  };
}

export function createSequenceStepDraft(
  doc: ReadonlyEditorDocument,
  nodeId: string,
  rows: SimulationRow[] = [],
): SequenceStepDraftModel {
  const targets = sequenceTargets(doc, rows);
  const current = targets.find((target) => target.id === nodeId);
  const step = current?.step;

  const afterOptions: SequenceAfterOption[] = targets
    .filter((item) => item.id !== nodeId && Boolean(item.step))
    .map((item) => ({ id: item.id, name: item.name, missing: false }));

  if (step?.after && !afterOptions.some((option) => option.id === step.after)) {
    afterOptions.push({ id: step.after, name: step.after, missing: true });
  }

  const draft: SequenceStepDraft = {
    nodeId,
    after: step?.after ?? "",
    relation: step?.relation ?? "same",
    delay: step?.delay ?? 0,
    duration: step?.duration ?? 1000,
    repeats: step?.cycles ?? 1,
    progress: step?.relation === "progress" && step.threshold !== undefined ? step.threshold : 50,
    cycles: step?.relation === "cycles" && step.threshold !== undefined ? step.threshold : 1,
    signal: step?.signal ?? "",
    timeoutMs: step?.timeoutMs ?? 0,
    onTimeout: step?.onTimeout ?? "stop",
  };

  return {
    draft,
    afterOptions,
    hasStep: Boolean(step),
    visibility: resolveSequenceDraftVisibility(draft),
    existingInputsSummary:
      step?.inputs.map((input) => `${input.propertyId} = ${String(input.value)}`).join(", ") ?? "",
  };
}

export function buildSequenceStep(
  doc: ReadonlyEditorDocument,
  draft: SequenceStepDraft,
  options: { keepExistingInputs: boolean; rows?: SimulationRow[] },
): BuildSequenceStepResult {
  const visibility = resolveSequenceDraftVisibility(draft);
  if (!Number.isSafeInteger(draft.duration) || draft.duration < 1) {
    return { ok: false, error: { code: "invalid_duration" } };
  }
  if (visibility.delayEnabled && (!Number.isSafeInteger(draft.delay) || draft.delay < 0)) {
    return { ok: false, error: { code: "invalid_delay" } };
  }
  if (!Number.isSafeInteger(draft.repeats) || draft.repeats < 0) {
    return { ok: false, error: { code: "invalid_repeats" } };
  }
  if (
    visibility.showProgress &&
    (!Number.isSafeInteger(draft.progress) || draft.progress < 1 || draft.progress > 100)
  ) {
    return { ok: false, error: { code: "invalid_threshold" } };
  }
  if (visibility.showCycles && (!Number.isSafeInteger(draft.cycles) || draft.cycles < 1)) {
    return { ok: false, error: { code: "invalid_threshold" } };
  }
  if (visibility.showSignal && !draft.signal.trim()) {
    return { ok: false, error: { code: "missing_signal" } };
  }
  if (visibility.showTimeout && (!Number.isSafeInteger(draft.timeoutMs) || draft.timeoutMs < 0)) {
    return { ok: false, error: { code: "invalid_timeout" } };
  }

  const current = sequenceTargets(doc, options.rows ?? []).find(
    (target) => target.id === draft.nodeId,
  );
  const rawInputs = options.keepExistingInputs ? current?.step?.inputs : current?.inputs;
  if (!rawInputs?.length) {
    return { ok: false, error: { code: "missing_inputs" } };
  }

  const step: SequenceStep = {
    ...(current?.step?.groups ? { groups: [...current.step.groups] } : {}),
    duration: draft.duration,
    inputs: rawInputs.map(({ connectionId, deviceId, propertyId, kind, value }) => ({
      connectionId,
      deviceId,
      propertyId,
      kind,
      value,
    })),
  };

  for (const input of step.inputs) {
    const prior = current?.step?.inputs.find(
      (candidate) =>
        candidate.connectionId === input.connectionId &&
        candidate.deviceId === input.deviceId &&
        candidate.propertyId === input.propertyId,
    );
    if (prior?.keyframes && input.kind === "number") {
      const lastAt = prior.keyframes[prior.keyframes.length - 1]!.at;
      if (lastAt > step.duration) {
        return {
          ok: false,
          error: { code: "keyframe_exceeds_duration", minDuration: lastAt },
        };
      }
      input.keyframes = prior.keyframes.map((keyframe) => ({
        ...keyframe,
        ...(typeof keyframe.easing === "object" ? { easing: { ...keyframe.easing } } : {}),
      }));
    }
  }

  if (draft.repeats !== 1) step.cycles = draft.repeats;
  if (draft.after) {
    step.after = draft.after;
    step.relation = sequenceRelations.find((item) => item.name === draft.relation)?.name;
    if (visibility.showProgress) step.threshold = draft.progress;
    if (visibility.showCycles) step.threshold = draft.cycles;
    if (visibility.showSignal) step.signal = draft.signal.trim();
    if (visibility.showTimeout && draft.timeoutMs > 0) {
      step.timeoutMs = draft.timeoutMs;
      step.onTimeout = draft.onTimeout;
    }
  }
  if (visibility.delayEnabled && draft.delay > 0) {
    step.delay = draft.delay;
  }

  if (!validSequenceStep(step)) {
    return { ok: false, error: { code: "invalid_step" } };
  }
  return { ok: true, step };
}

// ---------------------------------------------------------------------------
// 4. Travel Editor pure state helpers (extracted from travelEditor.ts)
// ---------------------------------------------------------------------------

export interface TravelEditorOptions {
  movableNodes: readonly DeepReadonly<NodeInstance>[];
  pathNodes: readonly DeepReadonly<NodeInstance>[];
  connections: readonly { id: string; name: string }[];
}

export interface TravelDraft {
  nodeId: string;
  pathId: string;
  pathMissing: boolean;
  mode: "measured" | "demo";
  offset: number;
  end: number;
  follow: boolean;
  enabled: boolean;
  // measured fields
  connectionId: string;
  deviceId: string;
  propertyId: string;
  max: number;
  // demo fields
  durationMs: number;
  loop: boolean;
}

export type TravelDraftErrorCode =
  | "missing_path"
  | "invalid_offset"
  | "invalid_end"
  | "invalid_duration"
  | "missing_connection"
  | "invalid_device"
  | "invalid_property"
  | "invalid_max";

export type BuildTravelRuleResult =
  | { ok: true; rule: PathTravel }
  | { ok: false; errors: readonly TravelDraftErrorCode[] };

export function listTravelEditorOptions(doc: ReadonlyEditorDocument): TravelEditorOptions {
  return {
    movableNodes: doc.nodes.filter((node) => supportsBodyTransform(node.type)),
    pathNodes: doc.nodes.filter((node) => Boolean(node.geometryData)),
    connections: Object.values(doc.dataSources.connections).map((connection) => ({
      id: connection.id,
      name: connection.name,
    })),
  };
}

export function createTravelDraft(doc: ReadonlyEditorDocument, nodeId: string): TravelDraft {
  const options = listTravelEditorOptions(doc);
  const node = doc.nodes.find((candidate) => candidate.id === nodeId);
  const prior = node?.motion?.travel;
  const measured = prior?.mode === "measured" ? prior : undefined;
  const demo = prior?.mode === "demo" ? prior : undefined;
  const binding = Object.prototype.hasOwnProperty.call(doc.dataSources.bindings, nodeId)
    ? doc.dataSources.bindings[nodeId]
    : undefined;
  const device = measured?.device ?? binding;
  const pathExists = prior?.pathId
    ? options.pathNodes.some((pathNode) => pathNode.id === prior.pathId)
    : false;

  return {
    nodeId,
    pathId: pathExists ? prior!.pathId : (options.pathNodes[0]?.id ?? ""),
    pathMissing: Boolean(prior?.pathId && !pathExists),
    mode: prior?.mode ?? "measured",
    offset: prior?.offset ?? 0,
    end: prior?.end ?? 100,
    follow: prior?.follow ?? true,
    enabled: measured && !measured.device ? true : (prior?.enabled ?? true),
    connectionId: device?.connectionId ?? options.connections[0]?.id ?? "",
    deviceId: device?.deviceId ?? "",
    propertyId: measured?.propertyId ?? "",
    max: measured?.max ?? 100,
    durationMs: demo?.durationMs ?? 5000,
    loop: demo?.loop ?? false,
  };
}

export function buildTravelRule(
  draft: TravelDraft,
  prior?: DeepReadonly<PathTravel>,
): BuildTravelRuleResult {
  const errors: TravelDraftErrorCode[] = [];
  const pathId = draft.pathId.trim();
  if (!pathId) errors.push("missing_path");
  if (!isFiniteInRange(draft.offset, -100000, 100000)) errors.push("invalid_offset");
  if (!isFiniteInRange(draft.end, 0, 100)) errors.push("invalid_end");

  const enabled = prior?.mode === "measured" && !prior.device ? true : draft.enabled;

  if (draft.mode === "demo") {
    if (!isFiniteInRange(draft.durationMs, 100, 86400000)) errors.push("invalid_duration");
    if (errors.length > 0) return { ok: false, errors };
    return {
      ok: true,
      rule: {
        mode: "demo",
        enabled,
        pathId,
        offset: draft.offset,
        end: draft.end,
        follow: draft.follow,
        durationMs: draft.durationMs,
        loop: draft.loop,
      },
    };
  }

  const connectionId = draft.connectionId.trim();
  const deviceId = draft.deviceId.trim();
  const propertyId = draft.propertyId.trim();

  if (!connectionId) errors.push("missing_connection");
  if (!deviceId || hasControlChars(deviceId) || deviceId.includes(":")) {
    errors.push("invalid_device");
  }
  if (!propertyId || hasControlChars(propertyId) || propertyId.includes(":")) {
    errors.push("invalid_property");
  }
  if (!Number.isFinite(draft.max) || draft.max <= 0) {
    errors.push("invalid_max");
  }

  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    rule: {
      mode: "measured",
      enabled,
      pathId,
      offset: draft.offset,
      end: draft.end,
      follow: draft.follow,
      device: { connectionId, deviceId },
      propertyId,
      max: draft.max,
    },
  };
}
