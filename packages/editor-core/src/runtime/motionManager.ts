import { hasMotionPart } from "../materials/svgImport";
import {
  motionInputs,
  type MaterialItem,
  type MotionDevice,
  type NodeInstance,
  type PathTravel,
} from "../types/schema";
import type { SequenceStep } from "../types/scenario";
import type {
  DeepReadonly,
  DocumentCommand,
  DocumentCommandExecutionResult,
  ReadonlyEditorDocument,
} from "../commands/types";
import type { MotionBatchAction } from "../commands/motionCommands";
import type { CopyIssue, DeviceLookup } from "../commands/motionCopy";
import type { DataDeviceReadResult } from "../data-sources/service";
import type { StageHandle } from "../stage/createStage/publicTypes";
import { mechanicalProperties } from "./mechanical";
import type { MotionReport } from "./motionDiagnostics";
import { externalMotionSources, type MotionEventRule } from "./motionEvents";
import type { MotionPublishIssue } from "./motionPublish";
import {
  normalizeMotionLocale,
  type MotionViewLocale,
  type NormalizedMotionLocale,
} from "./motionPicker";
import { planSequence, sequenceReason } from "./sequence";
import { simulationLabels, type SimulationRow } from "./simulation";

type Kind = keyof NonNullable<NodeInstance["motion"]> | "flow";
export function motionKey(node: string, kind: Kind, id = "") {
  return JSON.stringify([node, kind, id]);
}
export type MotionRow = {
  key: string;
  nodeId: string;
  object: string;
  layer: string;
  kind: Kind;
  eventId?: string;
  detail: string;
  fields: [string, string, string][];
  devices: [string, string][];
  enabled: boolean;
  status: "pending" | "error" | "enabled" | "disabled" | "active";
  playback?: string;
};
export function canEnableMotion(row: MotionRow) {
  return !row.enabled && row.status !== "error" && row.status !== "pending";
}
type Input = { device?: MotionDevice; propertyId?: string };
export function listMotionRules(
  doc: ReadonlyEditorDocument,
  materials?: readonly (Pick<MaterialItem, "type" | "impeller" | "valveHandle" | "svgStaticOnly"> &
    Partial<Pick<MaterialItem, "defaultVisual">>)[],
  inspect?: (id: string) => MotionReport | undefined,
) {
  const rows: MotionRow[] = [];
  const { bindings, connections } = doc.dataSources;
  const nodes = new Map(doc.nodes.map((n) => [n.id, n]));
  for (const n of doc.nodes) {
    const m = n.motion,
      g = n.geometryData;
    const owner = Object.prototype.hasOwnProperty.call(bindings, n.id) ? bindings[n.id] : undefined;
    const report = (m || g) && inspect?.(n.id);
    function add(
      kind: Kind,
      enabled: boolean,
      detail = "",
      inputs: Input[] = [],
      id = "",
      invalid = false,
      pending = false,
      playback?: string,
    ) {
      const fields = new Map<string, [string, string, string]>(),
        devices = new Map<string, [string, string]>();
      for (const input of inputs) {
        const device = input.device ?? owner;
        if (!device || !input.propertyId) pending = true;
        if (device && !Object.prototype.hasOwnProperty.call(connections, device.connectionId))
          invalid = true;
        const pair: [string, string] = [device?.connectionId ?? "", device?.deviceId ?? ""];
        devices.set(JSON.stringify(pair), pair);
        const field: [string, string, string] = [...pair, input.propertyId ?? ""];
        fields.set(JSON.stringify(field), field);
      }
      if (!devices.size && owner) devices.set("owner", [owner.connectionId, owner.deviceId]);
      if (report?.activeEffects?.includes(id ? kind + ":" + id : kind)) playback = "active";
      const status =
        invalid || playback === "missingPart" || playback === "degraded"
          ? "error"
          : pending
            ? "pending"
            : !enabled
              ? "disabled"
              : ["playing", "positioned", "active"].includes(playback ?? "")
                ? "active"
                : "enabled";
      rows.push({
        key: motionKey(n.id, kind, id),
        nodeId: n.id,
        object: n.name + " · " + n.id,
        layer: String(n.visual.zIndex),
        kind,
        ...(kind === "events" ? { eventId: id } : {}),
        detail,
        fields: [...fields.values()],
        devices: [...devices.values()],
        enabled,
        status,
        playback,
      });
    }
    const rot = m?.rotation;
    if (rot) {
      const t = rot.target,
        material = materials?.find((x) => x.type === n.type);
      const invalid =
        !!materials && !!t && t.kind !== "marker" && !hasMotionPart(n, material, t, materials);
      add(
        "rotation",
        rot.enabled,
        t?.kind ?? "",
        motionInputs({ rotation: rot }).filter((i) => !!i.propertyId),
        "",
        invalid,
        rot.parameterPending ||
          (t?.kind === "valve" &&
            rot.parameter?.source === "linear" &&
            !rot.parameter.propertyId) ||
          (!!rot.feedback && (rot.feedback.running === undefined || !rot.feedback.propertyId)),
        report?.rotation?.status,
      );
    }
    for (const s of m?.styles ?? [])
      add(
        "styles",
        s.enabled,
        s.name,
        [s],
        s.id,
        false,
        false,
        report?.styles.find((x) => x.id === s.id)?.status,
      );
    if (m?.rangeFill) add("rangeFill", m.rangeFill.enabled, m.rangeFill.kind, [m.rangeFill]);
    if (m?.mechanical)
      add(
        "mechanical",
        m.mechanical.enabled,
        m.mechanical.kind,
        mechanicalProperties(m.mechanical).map((propertyId) => ({
          propertyId,
          device: m.mechanical?.device,
        })),
      );
    if (m?.transform)
      [m.transform, ...(m.transform.additional ?? [])].forEach((t, i) =>
        add("transform", t.enabled, t.kind, [], String(i)),
      );
    if (m?.emphasis) add("emphasis", m.emphasis.enabled !== false, m.emphasis.kind);
    if (m?.travel) {
      const t = m.travel;
      const path = nodes.get(t.pathId);
      add("travel", t.enabled, t.pathId, t.mode === "measured" ? [t] : [], "", !path?.geometryData);
    }
    if (m?.trace) add("trace", m.trace.enabled !== false);
    for (const e of m?.events ?? []) {
      const source = nodes.get(e.sourceId ?? n.id);
      add(
        "events",
        e.enabled !== false,
        [e.event, e.effect, e.name, e.sourceId, e.sourceRuleId, e.id].filter(Boolean).join(" · "),
        [],
        e.id,
        !source ||
          (!!e.sourceRuleId && !source.motion?.events?.some((rule) => rule.id === e.sourceRuleId)),
      );
    }
    if (g && (g.flowEnabled !== undefined || g.flowBinding || g.flowSpeedBinding || g.flowStyle))
      add(
        "flow",
        !!g.flowEnabled,
        g.flowStyle?.kind,
        [g.flowBinding, g.flowSpeedBinding]
          .filter((x) => !!x)
          .map((x) => ({ device: x, propertyId: x.propertyId })),
        "",
        false,
        g.flowPending ||
          ((g.flowSpeedMode === "signed" || g.flowSpeedMode === "value") && !g.flowSpeedBinding),
      );
  }
  return rows;
}

export type MotionManagerGroupBy = "" | "object" | "layer" | "devices" | "fields";
export type MotionManagerKindFilter = "" | MotionRow["kind"] | "sequence";
export type MotionManagerStatusFilter = "" | MotionRow["status"];

export interface MotionManagerFilterState {
  query: string;
  kind: MotionManagerKindFilter;
  status: MotionManagerStatusFilter;
  fieldKey: string;
}

export interface MotionManagerFilterOption<T extends string = string> {
  value: T;
  label: string;
}

export interface MotionManagerFilterOptions {
  kinds: readonly MotionManagerFilterOption<Exclude<MotionManagerKindFilter, "">>[];
  fields: readonly MotionManagerFilterOption[];
  statuses: readonly MotionManagerFilterOption<Exclude<MotionManagerStatusFilter, "">>[];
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

const MANAGER_KIND_LABELS: Readonly<
  Record<NormalizedMotionLocale, Readonly<Record<Exclude<MotionManagerKindFilter, "">, string>>>
> = {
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

const MANAGER_STATUS_LABELS: Readonly<
  Record<NormalizedMotionLocale, Readonly<Record<MotionRow["status"], string>>>
> = {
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

const MANAGER_STATUS_ORDER: readonly MotionRow["status"][] = [
  "active",
  "enabled",
  "disabled",
  "pending",
  "error",
];

export function getMotionManagerKindLabel(
  kind: Exclude<MotionManagerKindFilter, "">,
  locale: MotionViewLocale = "zh-CN",
): string {
  return MANAGER_KIND_LABELS[normalizeMotionLocale(locale)][kind];
}

export function formatMotionPath(parts: readonly string[]): string {
  return parts.map((segment) => segment || "—").join(" / ");
}

export function motionTupleKey(parts: readonly string[]): string {
  return JSON.stringify(parts);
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
    const fields = rawInputs.map(motionTupleKey);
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
  const kindSet = new Set<Exclude<MotionManagerKindFilter, "">>([
    ...rows.map((row) => row.kind),
    ...(steps.length > 0 ? (["sequence"] as const) : []),
  ]);
  const kinds = [...kindSet].map((value) => ({
    value,
    label: MANAGER_KIND_LABELS[normalized][value],
  }));

  const fieldMap = new Map<string, string>();
  for (const row of rows) {
    for (const parts of row.fields) {
      fieldMap.set(motionTupleKey(parts), formatMotionPath(parts));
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

  const statuses = MANAGER_STATUS_ORDER.map((value) => ({
    value,
    label: MANAGER_STATUS_LABELS[normalized][value],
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
    if (filter.fieldKey && !row.fields.some((parts) => motionTupleKey(parts) === filter.fieldKey)) {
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
      MANAGER_KIND_LABELS[normalized][row.kind],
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
            key: motionTupleKey(parts),
            label: formatMotionPath(parts),
          }))
        : groupBy === "devices"
          ? row.devices.map((parts) => ({
              key: motionTupleKey(parts),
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
    const key = motionTupleKey([owner.connectionId, owner.deviceId]);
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
      deviceMap.set(motionTupleKey([binding.connectionId, binding.deviceId]), {
        connectionId: binding.connectionId,
        deviceId: binding.deviceId,
      });
    }
    for (const input of motionInputs(node.motion)) {
      if (input.device) {
        deviceMap.set(motionTupleKey([input.device.connectionId, input.device.deviceId]), {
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

export interface SceneMotionSummaryItem {
  nodeId: string;
  nodeName: string;
  rule: DeepReadonly<MotionEventRule>;
}

export function listSceneMotionRules(doc: ReadonlyEditorDocument): SceneMotionSummaryItem[] {
  const items: SceneMotionSummaryItem[] = [];
  for (const node of doc.nodes) {
    for (const rule of node.motion?.events ?? []) {
      if (rule.event === "scene-enter" || rule.event === "scene-exit") {
        items.push({
          nodeId: node.id,
          nodeName: node.name,
          rule,
        });
      }
    }
  }
  return items;
}

export interface TravelMotionSummaryItem {
  nodeId: string;
  nodeName: string;
  travel: DeepReadonly<PathTravel>;
  pathMissing: boolean;
  pathName?: string;
}

export function listTravelMotionRules(doc: ReadonlyEditorDocument): TravelMotionSummaryItem[] {
  const pathNodes = new Map(
    doc.nodes.filter((node) => Boolean(node.geometryData)).map((node) => [node.id, node]),
  );
  const items: TravelMotionSummaryItem[] = [];
  for (const node of doc.nodes) {
    const travel = node.motion?.travel;
    if (!travel) continue;
    const pathNode = pathNodes.get(travel.pathId);
    items.push({
      nodeId: node.id,
      nodeName: node.name,
      travel,
      pathMissing: !pathNode,
      pathName: pathNode?.name,
    });
  }
  return items;
}

export interface SequenceOrchestrationItem {
  nodeId: string;
  nodeName: string;
  step: DeepReadonly<SequenceStep>;
  afterName?: string;
  issue?: ReturnType<typeof planSequence>["issues"][number];
  issueSeverity?: "error" | "warning";
  issueReason?: string;
  canClearPredecessor: boolean;
}

export function listSequenceOrchestrationItems(
  doc: ReadonlyEditorDocument,
  locale?: MotionViewLocale,
): SequenceOrchestrationItem[] {
  const normalized = normalizeMotionLocale(locale);
  const sim = simulationLabels[normalized === "en" ? "en-US" : "zh-CN"];
  const nodesById = new Map(doc.nodes.map((node) => [node.id, node]));
  const issuesById = new Map(planSequence(doc).issues.map((issue) => [issue.id, issue]));

  const items: SequenceOrchestrationItem[] = [];
  for (const node of doc.nodes) {
    const step = node.sequence;
    if (!step) continue;
    const issue = issuesById.get(node.id);
    const issueSeverity = issue ? (issue.error === "timeoutStop" ? "warning" : "error") : undefined;
    items.push({
      nodeId: node.id,
      nodeName: node.name,
      step,
      afterName: step.after ? nodesById.get(step.after)?.name : undefined,
      issue,
      issueSeverity,
      issueReason: issue ? sequenceReason(issue, sim) : undefined,
      canClearPredecessor: Boolean(
        step.after &&
        issue &&
        (issue.error === "missing" || issue.error === "cycle" || issue.error === "unreachable"),
      ),
    });
  }
  return items;
}

export interface MotionPublishSummary {
  errors: readonly MotionPublishIssue[];
  warnings: readonly MotionPublishIssue[];
  errorCount: number;
  warningCount: number;
  totalCount: number;
}

export function summarizeMotionPublishIssues(
  issues: readonly MotionPublishIssue[],
): MotionPublishSummary {
  const errors = issues.filter((issue) => issue.severity === "error");
  const warnings = issues.filter((issue) => issue.severity === "warning");
  return {
    errors,
    warnings,
    errorCount: errors.length,
    warningCount: warnings.length,
    totalCount: issues.length,
  };
}

export type MotionManagerTabId = "rules" | "library" | "orchestration" | "audit";

export type CopyWizardRequest =
  | { readonly action: "copy"; readonly object: string; readonly nodeId: string }
  | { readonly action: "applyEntry"; readonly object: string; readonly entryId: string }
  | {
      readonly action: "publish";
      readonly object: string;
      readonly entryId: string;
      readonly nodeId: string;
    };

export type OrchestrationJumpTarget =
  | { readonly section: "scene"; readonly nodeId?: string; readonly nonce: number }
  | { readonly section: "travel"; readonly nodeId?: string; readonly nonce: number }
  | { readonly section: "sequence"; readonly nodeId?: string; readonly nonce: number };

export interface MotionManagerDataAdapter {
  readonly fetchDevices?: (
    connectionId: string,
    signal: AbortSignal,
  ) => Promise<DataDeviceReadResult<"deviceList">> | undefined;
  readonly lookupDevice: DeviceLookup;
  readonly inspectMotion?: (
    nodeId: string,
  ) => ReturnType<NonNullable<StageHandle["inspectMotion"]>>;
  readonly setProcessTrace?: StageHandle["setProcessTrace"];
  readonly getSimulationRows?: () => SimulationRow[];
  readonly executeCommand: (
    command: DocumentCommand,
  ) => DocumentCommandExecutionResult["status"] | undefined;
  readonly applyBatch: (
    keys: string[],
    action: MotionBatchAction,
  ) => DocumentCommandExecutionResult["status"] | undefined;
}

export function motionRowBadgeVariant(
  status: MotionRow["status"],
): "live" | "secondary" | "outline" | "pending" | "error" {
  switch (status) {
    case "active":
      return "live";
    case "enabled":
      return "secondary";
    case "disabled":
      return "outline";
    case "pending":
      return "pending";
    case "error":
      return "error";
  }
}

export function countMotionManagerTriggerIssues(
  doc: ReadonlyEditorDocument,
  materials?: Parameters<typeof listMotionRules>[1],
): number {
  const rows = listMotionRules(doc, materials);
  const brokenRules = rows.filter(
    (row) => row.status === "error" || row.status === "pending",
  ).length;
  const brokenSeq = planSequence(doc).issues.filter(
    (issue) => issue.error !== "timeoutStop",
  ).length;
  return brokenRules + brokenSeq;
}

export function countMotionOrchestrationIssues(
  doc: ReadonlyEditorDocument,
  locale?: MotionViewLocale,
): number {
  const brokenTravel = listTravelMotionRules(doc).filter((item) => item.pathMissing).length;
  const brokenSeq = listSequenceOrchestrationItems(doc, locale).filter(
    (item) => item.issueSeverity === "error",
  ).length;
  return brokenTravel + brokenSeq;
}

export function clearSequenceStepPredecessor(step: DeepReadonly<SequenceStep>): SequenceStep {
  return {
    ...(step.groups ? { groups: [...step.groups] } : {}),
    duration: step.duration,
    ...(step.delay !== undefined ? { delay: step.delay } : {}),
    ...(step.cycles !== undefined ? { cycles: step.cycles } : {}),
    inputs: step.inputs.map(({ keyframes, ...rest }) => ({
      ...rest,
      ...(keyframes
        ? {
            keyframes: keyframes.map((kf) => ({
              ...kf,
              ...(typeof kf.easing === "object" ? { easing: { ...kf.easing } } : {}),
            })),
          }
        : {}),
    })),
  };
}

export interface EventRedirectTarget {
  readonly sourceId: string;
  readonly sourceRuleId?: string;
}

export function encodeEventRedirectValue(candidate: EventRedirectTarget): string {
  return candidate.sourceRuleId
    ? JSON.stringify({ sourceId: candidate.sourceId, sourceRuleId: candidate.sourceRuleId })
    : JSON.stringify({ sourceId: candidate.sourceId });
}

export function decodeEventRedirectValue(raw: string): EventRedirectTarget | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const record = parsed as Record<string, unknown>;
    if (typeof record.sourceId !== "string" || !record.sourceId) return null;
    if (record.sourceRuleId !== undefined && typeof record.sourceRuleId !== "string") return null;
    return record.sourceRuleId
      ? { sourceId: record.sourceId, sourceRuleId: record.sourceRuleId }
      : { sourceId: record.sourceId };
  } catch {
    return null;
  }
}

export function buildRedirectedEventRules(
  rules: readonly DeepReadonly<MotionEventRule>[],
  eventId: string,
  target: EventRedirectTarget,
): MotionEventRule[] {
  return rules.map((item) => {
    const copy: MotionEventRule = { ...item };
    if (item.id !== eventId) return copy;
    copy.sourceId = target.sourceId;
    if (target.sourceRuleId) copy.sourceRuleId = target.sourceRuleId;
    else delete copy.sourceRuleId;
    return copy;
  });
}

export function areCopyPlanRowsEqual(
  left: readonly {
    readonly id: string;
    readonly name: string;
    readonly device?: string;
    readonly issues: readonly CopyIssue[];
  }[],
  right: readonly {
    readonly id: string;
    readonly name: string;
    readonly device?: string;
    readonly issues: readonly CopyIssue[];
  }[],
): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    const a = left[i]!;
    const b = right[i]!;
    if (a.id !== b.id || a.name !== b.name || a.device !== b.device) return false;
    if (a.issues.length !== b.issues.length) return false;
    for (let j = 0; j < a.issues.length; j += 1) {
      if (a.issues[j]!.code !== b.issues[j]!.code || a.issues[j]!.detail !== b.issues[j]!.detail) {
        return false;
      }
    }
  }
  return true;
}
