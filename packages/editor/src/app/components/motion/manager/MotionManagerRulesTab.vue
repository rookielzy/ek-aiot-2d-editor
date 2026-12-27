<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import {
  AlertTriangle,
  BookmarkPlus,
  Compass,
  Copy,
  Crosshair,
  Link2,
  Loader2,
  MoreHorizontal,
  Play,
  Power,
  PowerOff,
  RefreshCw,
  Save,
  Search,
  Trash2,
  X,
  Zap,
} from "@lucide/vue";
import {
  buildRedirectedEventRules,
  collectMotionManagerFilterOptions,
  collectSelectionRebindGroups,
  createSetMotionEventsCommand,
  createSetNodeDeviceBindingCommand,
  decodeEventRedirectValue,
  decodeSelectValue,
  EMPTY_SELECT_VALUE,
  encodeEventRedirectValue,
  encodeSelectValue,
  filterMotionManagerRows,
  filterMotionManagerSequenceSteps,
  formatMotionPath,
  getMotionManagerKindLabel,
  groupMotionManagerRows,
  listEventRedirectCandidates,
  motionRowBadgeVariant,
  resolveMotionManagerBatchScope,
  saveMotionEntry,
  summarizeMotionManagerRows,
  type CopyWizardRequest,
  type DataDeviceListItem,
  type MaterialItem,
  type MotionBatchAction,
  type MotionManagerDataAdapter,
  type MotionManagerFilterState,
  type MotionManagerGroupBy,
  type MotionManagerKindFilter,
  type MotionManagerSequenceRow,
  type MotionManagerStatusFilter,
  type MotionRow,
  type ReadonlyEditorDocument,
  type SelectionRebindGroup,
} from "@ek-aiot/2d-editor-core";

import { Badge } from "../../../../components/ui/badge";
import { Button } from "../../../../components/ui/button";
import { Checkbox } from "../../../../components/ui/checkbox";
import { Input } from "../../../../components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "../../../../components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../../components/ui/select";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { formatMessage } from "../../dataSources/dataSourceMessages";
import { resolveMotionSlotIcon } from "../../panels/motion/motionUiHelpers";
import MotionCopyPreflightPanel from "./MotionCopyPreflightPanel.vue";

const props = defineProps<{
  doc: ReadonlyEditorDocument;
  revision: number;
  selectedNodeIds: readonly string[];
  materials: readonly MaterialItem[];
  rows: readonly MotionRow[];
  sequenceRows: readonly MotionManagerSequenceRow[];
  editable: boolean;
  adapter: MotionManagerDataAdapter;
}>();

const emit = defineEmits<{
  refresh: [];
  locate: [nodeId: string, ruleKey?: string];
  jumpTravel: [nodeId: string];
  jumpSequence: [nodeId: string];
}>();

const runtime = useEditorUiRuntime();
const labels = computed(() => runtime.messages.toolbar.motionManager);
const wb = computed(() => runtime.messages.motionManagerWorkbench);

const searchInputRef = ref<HTMLElement | null>(null);
const query = ref("");
const kindFilter = ref<MotionManagerKindFilter>("");
const statusFilter = ref<MotionManagerStatusFilter>("");
const fieldFilter = ref("");
const groupBy = ref<MotionManagerGroupBy>("");

const selectedKeys = ref<string[]>([]);
const openMenuKey = ref<string | null>(null);
const statusBanner = ref("");

type ActiveSubPanel =
  | {
      readonly kind: "batch";
      readonly action: MotionBatchAction;
      readonly rows: readonly MotionRow[];
    }
  | { readonly kind: "rebind"; readonly group: SelectionRebindGroup }
  | { readonly kind: "copy"; readonly request: CopyWizardRequest }
  | {
      readonly kind: "saveEntry";
      readonly row: MotionRow;
      readonly entryKind: "preset" | "template";
    }
  | { readonly kind: "redirect"; readonly row: MotionRow };

const activeSubPanel = ref<ActiveSubPanel | null>(null);

// Save entry form state
const saveEntryName = ref("");

// Redirect event source form state
const redirectSelection = ref("");

// Rebind sub-panel state
const rebindConnectionId = ref("");
const rebindDeviceId = ref("");
const rebindDevices = ref<readonly DataDeviceListItem[]>([]);
const rebindLoading = ref(false);
const rebindError = ref(false);
let rebindAbort: AbortController | null = null;

function abortRebindFetch(): void {
  rebindAbort?.abort();
  rebindAbort = null;
}

onBeforeUnmount(abortRebindFetch);

watch(
  () => props.editable,
  (isEditable) => {
    if (!isEditable) {
      abortRebindFetch();
      activeSubPanel.value = null;
      selectedKeys.value = [];
    }
  },
);

const filterOptions = computed(() =>
  collectMotionManagerFilterOptions(props.rows, props.sequenceRows, runtime.locale),
);

const filterState = computed<MotionManagerFilterState>(() => ({
  query: query.value,
  kind: kindFilter.value,
  status: statusFilter.value,
  fieldKey: fieldFilter.value,
}));

const visibleRows = computed(() =>
  filterMotionManagerRows(props.rows, filterState.value, runtime.locale),
);

const visibleSequenceRows = computed(() =>
  filterMotionManagerSequenceSteps(props.sequenceRows, filterState.value),
);

const summary = computed(() =>
  summarizeMotionManagerRows(
    props.rows,
    visibleRows.value,
    props.sequenceRows,
    visibleSequenceRows.value,
  ),
);

const groupedRows = computed(() => groupMotionManagerRows(visibleRows.value, groupBy.value));

const hasActiveFilter = computed(() =>
  Boolean(query.value.trim() || kindFilter.value || statusFilter.value || fieldFilter.value),
);

// Prune checked row keys when visible rows change
watch(
  () => visibleRows.value.map((row) => row.key).join("|"),
  () => {
    const visibleSet = new Set(visibleRows.value.map((row) => row.key));
    const pruned = selectedKeys.value.filter((key) => visibleSet.has(key));
    if (pruned.length !== selectedKeys.value.length) {
      selectedKeys.value = pruned;
    }
  },
);

const selectedRows = computed(() => {
  const set = new Set(selectedKeys.value);
  return visibleRows.value.filter((row) => set.has(row.key));
});

const allVisibleChecked = computed<boolean | "indeterminate">(() => {
  if (visibleRows.value.length === 0 || selectedKeys.value.length === 0) return false;
  if (selectedKeys.value.length === visibleRows.value.length) return true;
  return "indeterminate";
});

const batchEnableScope = computed(() =>
  resolveMotionManagerBatchScope(selectedRows.value, "enable"),
);
const batchDisableScope = computed(() =>
  resolveMotionManagerBatchScope(selectedRows.value, "disable"),
);
const batchDeleteScope = computed(() =>
  resolveMotionManagerBatchScope(selectedRows.value, "delete"),
);

// Rebind groups: prefer checked rows' nodes if checked and bound, otherwise canvas selected nodes
const rebindGroups = computed(() => {
  const checkedNodeIds = [...new Set(selectedRows.value.map((row) => row.nodeId))];
  const checkedGroups =
    checkedNodeIds.length > 0 ? collectSelectionRebindGroups(props.doc, checkedNodeIds) : [];
  if (checkedGroups.length > 0) return checkedGroups;
  return collectSelectionRebindGroups(props.doc, props.selectedNodeIds);
});

const nodesById = computed(() => new Map(props.doc.nodes.map((node) => [node.id, node])));

function kindLabel(kind: MotionRow["kind"]): string {
  switch (kind) {
    case "rotation":
      return labels.value.rotation;
    case "styles":
      return labels.value.styles;
    case "events":
      return labels.value.events;
    case "flow":
      return labels.value.flow;
    case "mechanical":
      return labels.value.mechanical;
    case "rangeFill":
      return labels.value.rangeFill;
    case "transform":
      return labels.value.transform;
    case "travel":
      return labels.value.travel;
    case "trace":
      return labels.value.trace;
    case "emphasis":
      return labels.value.emphasis;
    case "custom":
      return getMotionManagerKindLabel("custom", runtime.locale);
  }
}

function batchActionLabel(action: MotionBatchAction): string {
  switch (action) {
    case "enable":
      return labels.value.enable;
    case "disable":
      return labels.value.disable;
    case "delete":
      return labels.value.delete;
  }
}

function groupByLabel(group: MotionManagerGroupBy): string {
  switch (group) {
    case "object":
      return labels.value.object;
    case "layer":
      return labels.value.layer;
    case "devices":
      return labels.value.devices;
    case "fields":
      return labels.value.fields;
    case "":
      return "";
  }
}

function rowStatusText(status: MotionRow["status"]): string {
  switch (status) {
    case "active":
      return labels.value.active;
    case "enabled":
      return labels.value.enabled;
    case "disabled":
      return labels.value.disabled;
    case "pending":
      return labels.value.pending;
    case "error":
      return labels.value.error;
  }
}

function playbackText(playback: string): string {
  switch (playback) {
    case "active":
      return labels.value.active;
    case "enabled":
      return labels.value.enabled;
    case "disabled":
      return labels.value.disabled;
    case "pending":
      return labels.value.pending;
    case "error":
      return labels.value.error;
    default:
      return playback;
  }
}

function statusLabel(row: MotionRow): string {
  const base = rowStatusText(row.status);
  if (row.playback && row.playback !== row.status) {
    return `${base} · ${playbackText(row.playback)}`;
  }
  return base;
}

function getRowEventRule(row: MotionRow) {
  if (row.kind !== "events" || !row.eventId) return undefined;
  return nodesById.value.get(row.nodeId)?.motion?.events?.find((rule) => rule.id === row.eventId);
}

function hasExternalEventSource(row: MotionRow): boolean {
  const rule = getRowEventRule(row);
  return Boolean(rule && (rule.sourceId || rule.sourceRuleId));
}

function uncheckedRowDevices(row: MotionRow): string[] {
  const result: string[] = [];
  for (const [connectionId, deviceId] of row.devices) {
    if (
      connectionId &&
      deviceId &&
      props.adapter.lookupDevice(connectionId, deviceId)?.deviceId !== deviceId
    ) {
      result.push(formatMotionPath([connectionId, deviceId]));
    }
  }
  return result;
}

function toggleAllRows(checked: boolean | "indeterminate"): void {
  if (checked === true) {
    selectedKeys.value = visibleRows.value.map((row) => row.key);
  } else {
    selectedKeys.value = [];
  }
}

function toggleRow(key: string, checked: boolean | "indeterminate"): void {
  if (checked === true) {
    if (!selectedKeys.value.includes(key)) selectedKeys.value = [...selectedKeys.value, key];
  } else {
    selectedKeys.value = selectedKeys.value.filter((item) => item !== key);
  }
}

function resetFilters(): void {
  query.value = "";
  kindFilter.value = "";
  statusFilter.value = "";
  fieldFilter.value = "";
  groupBy.value = "";
}

function openBatchConfirm(action: MotionBatchAction): void {
  if (!props.editable) return;
  const scope =
    action === "enable"
      ? batchEnableScope.value
      : action === "disable"
        ? batchDisableScope.value
        : batchDeleteScope.value;
  if (scope.length === 0) return;
  abortRebindFetch();
  statusBanner.value = "";
  activeSubPanel.value = { kind: "batch", action, rows: scope };
}

function confirmBatchAction(): void {
  const panel = activeSubPanel.value;
  if (!props.editable || !panel || panel.kind !== "batch") return;
  const status = props.adapter.applyBatch(
    panel.rows.map((row) => row.key),
    panel.action,
  );
  activeSubPanel.value = null;
  selectedKeys.value = [];
  if (status !== "changed") {
    statusBanner.value = labels.value.failed;
  }
  emit("refresh");
}

async function loadDevicesForConnection(connectionId: string): Promise<void> {
  abortRebindFetch();
  rebindDeviceId.value = "";
  rebindDevices.value = [];
  rebindError.value = false;
  if (!connectionId || !props.adapter.fetchDevices) {
    rebindLoading.value = false;
    rebindError.value = true;
    return;
  }
  const controller = new AbortController();
  rebindAbort = controller;
  rebindLoading.value = true;
  try {
    const result = await props.adapter.fetchDevices(connectionId, controller.signal);
    if (controller.signal.aborted) return;
    rebindLoading.value = false;
    if (!result?.ok || result.records.length === 0) {
      rebindError.value = true;
      rebindDevices.value = [];
      return;
    }
    rebindDevices.value = result.records;
  } catch {
    if (controller.signal.aborted) return;
    rebindLoading.value = false;
    rebindError.value = true;
  }
}

function openRebindPanel(group: SelectionRebindGroup): void {
  if (!props.editable) return;
  statusBanner.value = "";
  activeSubPanel.value = { kind: "rebind", group };
  rebindConnectionId.value = group.connectionId;
  void loadDevicesForConnection(group.connectionId);
}

function handleRebindConnectionChange(value: string): void {
  rebindConnectionId.value = value;
  void loadDevicesForConnection(value);
}

function confirmRebind(): void {
  const panel = activeSubPanel.value;
  if (
    !props.editable ||
    !panel ||
    panel.kind !== "rebind" ||
    !rebindConnectionId.value ||
    !rebindDeviceId.value
  ) {
    return;
  }
  const { group } = panel;
  const primaryNodeId = group.nodeIds[0];
  if (!primaryNodeId) return;
  const previous = props.adapter.lookupDevice(group.connectionId, group.deviceId);
  const target = props.adapter.lookupDevice(rebindConnectionId.value, rebindDeviceId.value);
  const status = props.adapter.executeCommand(
    createSetNodeDeviceBindingCommand({
      nodeId: primaryNodeId,
      additionalNodeIds: group.nodeIds.slice(1),
      connectionId: rebindConnectionId.value,
      deviceId: rebindDeviceId.value,
      ...(previous?.deviceId === group.deviceId && target?.deviceId === rebindDeviceId.value
        ? { comparison: { previousConnectionId: group.connectionId, previous, target } }
        : {}),
    }),
  );
  abortRebindFetch();
  activeSubPanel.value = null;
  if (status !== "changed") {
    statusBanner.value = labels.value.failed;
  }
  emit("refresh");
}

function openCopyWizard(row: MotionRow): void {
  if (!props.editable) return;
  openMenuKey.value = null;
  abortRebindFetch();
  statusBanner.value = "";
  activeSubPanel.value = {
    kind: "copy",
    request: { action: "copy", object: row.object, nodeId: row.nodeId },
  };
}

function openSaveEntry(row: MotionRow, entryKind: "preset" | "template"): void {
  if (!props.editable) return;
  openMenuKey.value = null;
  abortRebindFetch();
  statusBanner.value = "";
  saveEntryName.value = row.object;
  activeSubPanel.value = { kind: "saveEntry", row, entryKind };
}

function confirmSaveEntry(): void {
  const panel = activeSubPanel.value;
  if (!props.editable || !panel || panel.kind !== "saveEntry") return;
  const trimmed = saveEntryName.value.trim();
  if (!trimmed) return;
  const status = props.adapter.executeCommand(
    saveMotionEntry(panel.row.nodeId, trimmed, panel.entryKind),
  );
  activeSubPanel.value = null;
  if (status !== "changed") {
    statusBanner.value = labels.value.failed;
  }
  emit("refresh");
}

const redirectCandidates = computed(() => {
  const panel = activeSubPanel.value;
  if (!panel || panel.kind !== "redirect") return [];
  const rule = getRowEventRule(panel.row);
  if (!rule) return [];
  return listEventRedirectCandidates(props.doc, panel.row.nodeId, rule);
});

function openRedirectSource(row: MotionRow): void {
  if (!props.editable) return;
  openMenuKey.value = null;
  abortRebindFetch();
  statusBanner.value = "";
  redirectSelection.value = "";
  activeSubPanel.value = { kind: "redirect", row };
}

function confirmRedirectSource(): void {
  const panel = activeSubPanel.value;
  if (!props.editable || !panel || panel.kind !== "redirect" || !redirectSelection.value) return;
  const decoded = decodeEventRedirectValue(redirectSelection.value);
  if (!decoded) return;
  const node = nodesById.value.get(panel.row.nodeId);
  const rules = node?.motion?.events;
  const eventId = panel.row.eventId;
  if (!rules || !eventId) return;
  const nextRules = buildRedirectedEventRules(rules, eventId, decoded);
  const status = props.adapter.executeCommand(
    createSetMotionEventsCommand(panel.row.nodeId, nextRules),
  );
  activeSubPanel.value = null;
  if (status !== "changed") {
    statusBanner.value = labels.value.failed;
  }
  emit("refresh");
}

function closeSubPanel(): void {
  abortRebindFetch();
  activeSubPanel.value = null;
}

function handleCopyCompleted(summaryText: string): void {
  activeSubPanel.value = null;
  statusBanner.value = summaryText;
  emit("refresh");
}

function focusSearch(): void {
  const el = searchInputRef.value;
  if (el instanceof HTMLInputElement) {
    el.focus();
  } else {
    el?.querySelector<HTMLInputElement>("input")?.focus();
  }
}

defineExpose({ focusSearch });
</script>

<template>
  <div class="ek-motion-mgr-stack" data-testid="motion-manager-rules-tab">
    <!-- Filter Bar -->
    <div class="ek-motion-mgr-filter-bar">
      <div ref="searchInputRef" class="ek-motion-mgr-search">
        <Input
          v-model="query"
          size="sm"
          name="motionSearch"
          data-testid="motion-manager-search"
          :placeholder="labels.search"
          :aria-label="labels.search"
        >
          <template #prefix>
            <Search class="size-3.5" aria-hidden="true" />
          </template>
        </Input>
      </div>

      <Select
        :model-value="encodeSelectValue(kindFilter)"
        @update:model-value="
          kindFilter = decodeSelectValue(String($event)) as MotionManagerKindFilter
        "
      >
        <SelectTrigger
          size="sm"
          class="ek-motion-mgr-filter-select"
          name="motionKind"
          data-testid="motion-manager-filter-kind"
          :aria-label="labels.type"
        >
          <SelectValue :placeholder="wb.allTypes" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem :value="EMPTY_SELECT_VALUE">{{ wb.allTypes }}</SelectItem>
          <SelectItem v-for="opt in filterOptions.kinds" :key="opt.value" :value="opt.value">
            {{ opt.label }}
          </SelectItem>
        </SelectContent>
      </Select>

      <Select
        :model-value="encodeSelectValue(statusFilter)"
        @update:model-value="
          statusFilter = decodeSelectValue(String($event)) as MotionManagerStatusFilter
        "
      >
        <SelectTrigger
          size="sm"
          class="ek-motion-mgr-filter-select"
          name="motionStatus"
          data-testid="motion-manager-filter-status"
          :aria-label="labels.status"
        >
          <SelectValue :placeholder="wb.allStatuses" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem :value="EMPTY_SELECT_VALUE">{{ wb.allStatuses }}</SelectItem>
          <SelectItem v-for="opt in filterOptions.statuses" :key="opt.value" :value="opt.value">
            {{ opt.label }}
          </SelectItem>
        </SelectContent>
      </Select>

      <Select
        :model-value="encodeSelectValue(fieldFilter)"
        @update:model-value="fieldFilter = decodeSelectValue(String($event))"
      >
        <SelectTrigger
          size="sm"
          class="ek-motion-mgr-filter-select"
          name="motionField"
          data-testid="motion-manager-filter-field"
          :aria-label="labels.field"
        >
          <SelectValue :placeholder="wb.allFields" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem :value="EMPTY_SELECT_VALUE">{{ wb.allFields }}</SelectItem>
          <SelectItem v-for="opt in filterOptions.fields" :key="opt.value" :value="opt.value">
            {{ opt.label }}
          </SelectItem>
        </SelectContent>
      </Select>

      <Select
        :model-value="encodeSelectValue(groupBy)"
        @update:model-value="groupBy = decodeSelectValue(String($event)) as MotionManagerGroupBy"
      >
        <SelectTrigger
          size="sm"
          class="ek-motion-mgr-filter-select"
          name="motionGroup"
          data-testid="motion-manager-filter-group"
          :aria-label="labels.group"
        >
          <SelectValue :placeholder="wb.noGroup" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem :value="EMPTY_SELECT_VALUE">{{ wb.noGroup }}</SelectItem>
          <SelectItem value="object">{{ labels.object }}</SelectItem>
          <SelectItem value="layer">{{ labels.layer }}</SelectItem>
          <SelectItem value="devices">{{ labels.devices }}</SelectItem>
          <SelectItem value="fields">{{ labels.fields }}</SelectItem>
        </SelectContent>
      </Select>

      <Button
        type="button"
        variant="outline"
        size="sm"
        data-testid="motion-manager-refresh"
        @click="emit('refresh')"
      >
        <RefreshCw class="size-3.5" aria-hidden="true" />
        <span>{{ labels.refresh }}</span>
      </Button>
    </div>

    <!-- Compact Stats Strip & Rebind Shortcuts -->
    <div class="ek-motion-mgr-stats" role="status" data-testid="motion-manager-stats">
      <div class="ek-motion-mgr-stats-group">
        <span class="ek-motion-mgr-stat-item">
          <span>{{ labels.results.trim() }}</span>
          <span class="ek-motion-mgr-stat-value">
            {{ summary.visibleCount }} / {{ summary.totalCount }}
          </span>
        </span>
        <span class="ek-motion-mgr-stat-item">
          <span>{{ labels.enabled }}</span>
          <span class="ek-motion-mgr-stat-value">{{ summary.enabledCount }}</span>
        </span>
        <span class="ek-motion-mgr-stat-item">
          <span>{{ labels.active }}</span>
          <span class="ek-motion-mgr-stat-value">{{ summary.activeCount }}</span>
        </span>
        <span class="ek-motion-mgr-stat-item">
          <span>{{ labels.error }} / {{ labels.pending }}</span>
          <span
            class="ek-motion-mgr-stat-value"
            :class="summary.issueCount > 0 && 'ek-motion-mgr-stat-value--error'"
          >
            {{ summary.issueCount }}
          </span>
        </span>
      </div>

      <div
        v-if="props.editable && rebindGroups.length > 0"
        class="flex flex-wrap items-center gap-1.5"
      >
        <Button
          v-for="group in rebindGroups"
          :key="`${group.connectionId}:${group.deviceId}`"
          type="button"
          variant="outline"
          size="sm"
          data-testid="motion-manager-rebind-trigger"
          @click="openRebindPanel(group)"
        >
          <Link2 class="size-3.5" aria-hidden="true" />
          <span>
            {{ labels.rebind }} · {{ formatMotionPath([group.connectionId, group.deviceId]) }} ({{
              group.nodeIds.length
            }})
          </span>
        </Button>
      </div>
    </div>

    <div
      v-if="statusBanner"
      class="ek-motion-mgr-notice-banner ek-motion-mgr-notice-banner--info"
      role="status"
      data-testid="motion-manager-status-banner"
    >
      <span class="flex-1">{{ statusBanner }}</span>
      <button
        type="button"
        class="ek-motion-icon-btn"
        :aria-label="labels.close"
        @click="statusBanner = ''"
      >
        <X class="size-3" aria-hidden="true" />
      </button>
    </div>

    <!-- Dedicated Sub-Panel: Batch Confirm -->
    <section
      v-if="activeSubPanel?.kind === 'batch'"
      class="ek-motion-mgr-subpanel"
      data-testid="motion-batch-confirm-panel"
    >
      <div class="ek-motion-mgr-subpanel-head">
        <div class="ek-motion-mgr-subpanel-title">
          <span>
            {{
              formatMessage(wb.batchConfirmTitle, {
                action: batchActionLabel(activeSubPanel.action),
                count: activeSubPanel.rows.length,
              })
            }}
          </span>
        </div>
      </div>
      <div class="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
        <Badge v-for="row in activeSubPanel.rows" :key="row.key" variant="secondary">
          {{ row.object }} / {{ kindLabel(row.kind) }} {{ row.detail }}
        </Badge>
      </div>
      <div class="ek-motion-mgr-subpanel-actions">
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="motion-batch-cancel"
          @click="closeSubPanel"
        >
          {{ labels.cancel }}
        </Button>
        <Button
          type="button"
          :variant="activeSubPanel.action === 'delete' ? 'destructive' : 'default'"
          size="sm"
          data-testid="motion-batch-confirm"
          @click="confirmBatchAction"
        >
          {{ labels.confirm }}
        </Button>
      </div>
    </section>

    <!-- Dedicated Sub-Panel: Batch Rebind -->
    <section
      v-else-if="activeSubPanel?.kind === 'rebind'"
      class="ek-motion-mgr-subpanel"
      data-testid="motion-rebind-panel"
    >
      <div class="ek-motion-mgr-subpanel-head">
        <div class="ek-motion-mgr-subpanel-title">
          <Link2 class="size-3.5" aria-hidden="true" />
          <span>
            {{ wb.rebindAction }} ·
            {{
              formatMotionPath([activeSubPanel.group.connectionId, activeSubPanel.group.deviceId])
            }}
          </span>
        </div>
        <Button type="button" variant="ghost" size="sm" @click="closeSubPanel">
          <X class="size-3.5" aria-hidden="true" />
        </Button>
      </div>

      <div class="ek-motion-mgr-notice-banner" data-testid="motion-rebind-caution">
        <AlertTriangle class="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          <div class="font-medium">
            {{
              formatMessage(wb.rebindAffectedNodes, {
                count: activeSubPanel.group.nodeIds.length,
              })
            }}: {{ activeSubPanel.group.nodeIds.join(", ") }}
          </div>
          <div>{{ labels.caution }}</div>
        </div>
      </div>

      <div class="ek-motion-mgr-form-grid">
        <div class="ek-motion-field">
          <label class="ek-motion-field-label">{{ wb.rebindSelectConnection }}</label>
          <Select
            :model-value="rebindConnectionId"
            @update:model-value="handleRebindConnectionChange(String($event))"
          >
            <SelectTrigger
              size="sm"
              data-testid="motion-rebind-connection-select"
              :aria-label="wb.rebindSelectConnection"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="conn in Object.values(props.doc.dataSources.connections)"
                :key="conn.id"
                :value="conn.id"
              >
                {{ conn.name }} · {{ conn.id }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div class="ek-motion-field">
          <label class="ek-motion-field-label">{{ wb.rebindSelectDevice }}</label>
          <div
            v-if="rebindLoading"
            class="flex h-7 items-center gap-1.5 rounded-md border px-2 text-xs"
            style="border-color: var(--ek-panel-border); color: var(--ek-text-muted)"
            data-testid="motion-rebind-loading"
          >
            <Loader2 class="size-3.5 animate-spin" aria-hidden="true" />
            <span>{{ wb.rebindLoadingDevices }}</span>
          </div>
          <Select
            v-else
            :model-value="encodeSelectValue(rebindDeviceId)"
            :disabled="rebindError || rebindDevices.length === 0"
            @update:model-value="rebindDeviceId = decodeSelectValue(String($event))"
          >
            <SelectTrigger
              size="sm"
              name="deviceId"
              data-testid="motion-rebind-device-select"
              :aria-label="wb.rebindSelectDevice"
            >
              <SelectValue
                :placeholder="rebindError ? wb.rebindNoDevices : wb.rebindSelectDevice"
              />
            </SelectTrigger>
            <SelectContent>
              <SelectItem :value="EMPTY_SELECT_VALUE">
                {{ rebindError ? labels.uncheckedDevice : wb.rebindSelectDevice }}
              </SelectItem>
              <SelectItem v-for="item in rebindDevices" :key="item.deviceId" :value="item.deviceId">
                {{ item.deviceName }} · {{ item.deviceId }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div class="ek-motion-mgr-subpanel-actions">
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="motion-rebind-cancel"
          @click="closeSubPanel"
        >
          {{ labels.cancel }}
        </Button>
        <Button
          type="button"
          variant="default"
          size="sm"
          data-testid="motion-rebind-confirm"
          :disabled="rebindLoading || !rebindConnectionId || !rebindDeviceId"
          @click="confirmRebind"
        >
          {{ labels.confirm }}
        </Button>
      </div>
    </section>

    <!-- Dedicated Sub-Panel: Copy Preflight Wizard -->
    <MotionCopyPreflightPanel
      v-else-if="activeSubPanel?.kind === 'copy'"
      :request="activeSubPanel.request"
      :doc="props.doc"
      :revision="props.revision"
      :materials="props.materials"
      :lookup-device="props.adapter.lookupDevice"
      :editable="props.editable"
      :execute-command="props.adapter.executeCommand"
      @cancel="closeSubPanel"
      @completed="handleCopyCompleted"
    />

    <!-- Dedicated Sub-Panel: Save Preset / Shared Template -->
    <section
      v-else-if="activeSubPanel?.kind === 'saveEntry'"
      class="ek-motion-mgr-subpanel"
      data-testid="motion-save-entry-panel"
    >
      <div class="ek-motion-mgr-subpanel-head">
        <div class="ek-motion-mgr-subpanel-title">
          <Save class="size-3.5" aria-hidden="true" />
          <span>
            {{ activeSubPanel.entryKind === "template" ? labels.saveTemplate : labels.savePreset }}
            · {{ activeSubPanel.row.object }}
          </span>
          <Badge variant="secondary">
            {{ activeSubPanel.entryKind === "template" ? labels.template : labels.preset }}
          </Badge>
        </div>
      </div>
      <div class="ek-motion-field">
        <label class="ek-motion-field-label">{{ labels.entryName }}</label>
        <Input
          v-model="saveEntryName"
          size="sm"
          name="entryName"
          data-testid="motion-save-entry-name"
          :aria-label="labels.entryName"
          @keydown.enter.prevent="confirmSaveEntry"
        />
      </div>
      <div class="ek-motion-mgr-subpanel-actions">
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="motion-save-entry-cancel"
          @click="closeSubPanel"
        >
          {{ labels.cancel }}
        </Button>
        <Button
          type="button"
          variant="default"
          size="sm"
          data-testid="motion-save-entry-confirm"
          :disabled="!saveEntryName.trim()"
          @click="confirmSaveEntry"
        >
          {{ labels.confirm }}
        </Button>
      </div>
    </section>

    <!-- Dedicated Sub-Panel: Redirect Event Source -->
    <section
      v-else-if="activeSubPanel?.kind === 'redirect'"
      class="ek-motion-mgr-subpanel"
      data-testid="motion-redirect-source-panel"
    >
      <div class="ek-motion-mgr-subpanel-head">
        <div class="ek-motion-mgr-subpanel-title">
          <Zap class="size-3.5" aria-hidden="true" />
          <span>{{ wb.redirectSourceTitle }} · {{ activeSubPanel.row.object }}</span>
        </div>
      </div>
      <div class="ek-motion-field">
        <label class="ek-motion-field-label">{{ labels.redirectSource }}</label>
        <Select
          :model-value="encodeSelectValue(redirectSelection)"
          @update:model-value="redirectSelection = decodeSelectValue(String($event))"
        >
          <SelectTrigger
            size="sm"
            name="redirectSource"
            data-testid="motion-redirect-source-select"
            :aria-label="labels.redirectSource"
          >
            <SelectValue :placeholder="wb.redirectSourcePlaceholder" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem :value="EMPTY_SELECT_VALUE">
              {{ wb.redirectSourcePlaceholder }}
            </SelectItem>
            <SelectItem
              v-for="candidate in redirectCandidates"
              :key="
                candidate.sourceRuleId
                  ? `${candidate.sourceId}:${candidate.sourceRuleId}`
                  : candidate.sourceId
              "
              :value="encodeEventRedirectValue(candidate)"
            >
              {{ candidate.label }}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div class="ek-motion-mgr-subpanel-actions">
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="motion-redirect-cancel"
          @click="closeSubPanel"
        >
          {{ labels.cancel }}
        </Button>
        <Button
          type="button"
          variant="default"
          size="sm"
          data-testid="motion-redirect-confirm"
          :disabled="!redirectSelection"
          @click="confirmRedirectSource"
        >
          {{ labels.confirm }}
        </Button>
      </div>
    </section>

    <!-- Matching Sequence Rows (when present) -->
    <section
      v-if="visibleSequenceRows.length > 0"
      class="ek-motion-mgr-section"
      data-testid="motion-manager-sequence-matches"
    >
      <div class="ek-motion-mgr-section-head">
        <span class="ek-motion-mgr-section-title">
          <Play class="size-3.5" aria-hidden="true" />
          <span>{{ wb.sequenceRowsHeading }} ({{ visibleSequenceRows.length }})</span>
        </span>
      </div>
      <div class="ek-motion-mgr-card-list">
        <div
          v-for="step in visibleSequenceRows"
          :key="step.id"
          class="ek-motion-mgr-card"
          :class="step.broken && 'ek-motion-mgr-card--error'"
          :data-testid="`motion-sequence-row-${step.id}`"
        >
          <div class="ek-motion-mgr-card-body">
            <div class="ek-motion-mgr-card-title">
              <span>{{ step.nodeName }} · {{ step.id }}</span>
              <Badge :variant="step.broken ? 'error' : 'secondary'">
                {{ step.broken ? labels.repair : wb.sequenceHealthy }}
              </Badge>
            </div>
            <div class="ek-motion-mgr-card-meta">{{ step.label }}</div>
          </div>
          <div v-if="props.editable" class="ek-motion-mgr-card-actions">
            <Button
              type="button"
              variant="outline"
              size="sm"
              :data-testid="`motion-sequence-repair-${step.id}`"
              @click="emit('jumpSequence', step.id)"
            >
              {{ wb.repairSequence }}
            </Button>
          </div>
        </div>
      </div>
    </section>

    <!-- Structured Rules Table -->
    <div
      v-if="visibleRows.length === 0 && visibleSequenceRows.length === 0"
      class="ek-motion-mgr-empty"
      data-testid="motion-manager-rules-empty"
    >
      <div class="font-semibold" style="color: var(--ek-text-primary)">
        {{ hasActiveFilter ? wb.emptyFilteredTitle : wb.emptyRulesTitle }}
      </div>
      <div>{{ wb.emptyRulesDesc }}</div>
      <Button
        v-if="hasActiveFilter"
        type="button"
        variant="outline"
        size="sm"
        data-testid="motion-manager-reset-filters"
        @click="resetFilters"
      >
        {{ wb.clearFilters }}
      </Button>
    </div>

    <div
      v-else-if="visibleRows.length > 0"
      class="ek-motion-mgr-table-wrap"
      data-testid="motion-manager-rules-table"
    >
      <div class="ek-motion-mgr-table-head">
        <div>
          <Checkbox
            v-if="props.editable"
            :model-value="allVisibleChecked"
            :aria-label="wb.selectAllRows"
            data-testid="motion-manager-select-all"
            @update:model-value="toggleAllRows"
          />
        </div>
        <div>{{ wb.colObject }}</div>
        <div>{{ wb.colRule }}</div>
        <div>{{ wb.colSource }}</div>
        <div>{{ wb.colStatus }}</div>
        <div class="text-right">{{ wb.colActions }}</div>
      </div>

      <div v-for="group in groupedRows" :key="group.key || '__ungrouped__'">
        <div v-if="groupBy" class="ek-motion-mgr-group-heading">
          <span> {{ groupByLabel(groupBy) }} · {{ group.label || "—" }} </span>
          <Badge variant="outline">{{ group.rows.length }}</Badge>
        </div>

        <div
          v-for="row in group.rows"
          :key="`${group.key}::${row.key}`"
          class="ek-motion-mgr-row"
          :data-selected="selectedKeys.includes(row.key) ? 'true' : undefined"
          :data-testid="`motion-rule-row-${row.nodeId}-${row.kind}`"
        >
          <div>
            <Checkbox
              v-if="props.editable"
              :model-value="selectedKeys.includes(row.key)"
              :aria-label="`${wb.selectRow} ${row.object} ${kindLabel(row.kind)}`"
              :data-testid="`motion-row-checkbox-${row.nodeId}-${row.kind}`"
              @update:model-value="toggleRow(row.key, $event)"
            />
          </div>

          <!-- Object & Layer -->
          <div class="ek-motion-mgr-cell">
            <span class="ek-motion-mgr-cell-primary" :title="row.object">{{ row.object }}</span>
            <span class="ek-motion-mgr-cell-meta">{{ labels.layer }} {{ row.layer }}</span>
          </div>

          <!-- Motion Kind Icon & Detail -->
          <div class="ek-motion-mgr-cell">
            <span class="ek-motion-mgr-cell-inline">
              <component
                :is="resolveMotionSlotIcon(row.kind)"
                class="size-3.5 shrink-0"
                aria-hidden="true"
              />
              <span class="ek-motion-mgr-cell-primary">{{ kindLabel(row.kind) }}</span>
            </span>
            <span v-if="row.detail" class="ek-motion-mgr-cell-meta" :title="row.detail">
              {{ row.detail }}
            </span>
          </div>

          <!-- Data Source / Device Path -->
          <div class="ek-motion-mgr-cell">
            <span
              class="ek-motion-mgr-cell-meta"
              :title="
                (row.fields.length ? row.fields : row.devices).map(formatMotionPath).join(', ')
              "
            >
              {{
                (row.fields.length ? row.fields : row.devices).map(formatMotionPath).join(", ") ||
                "—"
              }}
            </span>
            <div class="flex flex-wrap items-center gap-1">
              <Badge
                v-for="unchecked in uncheckedRowDevices(row)"
                :key="unchecked"
                variant="pending"
              >
                {{ labels.uncheckedDevice }} · {{ unchecked }}
              </Badge>
              <Badge
                v-if="hasExternalEventSource(row)"
                :variant="row.status === 'error' ? 'error' : 'pending'"
              >
                {{ row.status === "error" ? labels.repair : labels.linkedSource }} ·
                {{ getRowEventRule(row)?.sourceId ?? row.nodeId }}
              </Badge>
            </div>
          </div>

          <!-- Status Badge -->
          <div>
            <Badge
              :variant="motionRowBadgeVariant(row.status)"
              :data-testid="`motion-row-status-${row.nodeId}-${row.kind}`"
            >
              {{ statusLabel(row) }}
            </Badge>
          </div>

          <!-- Quick Actions -->
          <div class="ek-motion-mgr-row-actions">
            <Button
              v-if="props.editable && hasExternalEventSource(row)"
              type="button"
              variant="outline"
              size="sm"
              :data-testid="`motion-row-redirect-${row.nodeId}`"
              @click="openRedirectSource(row)"
            >
              {{ labels.redirectSource }}
            </Button>
            <Button
              v-if="props.editable && row.kind === 'travel' && row.status === 'error'"
              type="button"
              variant="outline"
              size="sm"
              :data-testid="`motion-row-repair-travel-${row.nodeId}`"
              @click="emit('jumpTravel', row.nodeId)"
            >
              {{ wb.repairTravel }}
            </Button>
            <Button
              v-if="props.editable"
              type="button"
              variant="outline"
              size="sm"
              :data-testid="`motion-row-locate-${row.nodeId}-${row.kind}`"
              @click="emit('locate', row.nodeId, row.key)"
            >
              <Crosshair class="size-3" aria-hidden="true" />
              <span>{{ labels.locate }}</span>
            </Button>

            <Popover
              v-if="props.editable"
              :open="openMenuKey === row.key"
              @update:open="openMenuKey = $event ? row.key : null"
            >
              <PopoverTrigger as-child>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  :aria-label="wb.moreActions"
                  :data-testid="`motion-row-menu-${row.nodeId}-${row.kind}`"
                >
                  <MoreHorizontal class="size-3.5" aria-hidden="true" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" class="ek-motion-mgr-menu-popover">
                <button
                  type="button"
                  class="ek-motion-mgr-menu-item"
                  :data-testid="`motion-row-copy-${row.nodeId}`"
                  @click="openCopyWizard(row)"
                >
                  <Copy class="size-3.5" aria-hidden="true" />
                  <span>{{ labels.copy }}</span>
                </button>
                <button
                  type="button"
                  class="ek-motion-mgr-menu-item"
                  :data-testid="`motion-row-save-preset-${row.nodeId}`"
                  @click="openSaveEntry(row, 'preset')"
                >
                  <BookmarkPlus class="size-3.5" aria-hidden="true" />
                  <span>{{ labels.savePreset }}</span>
                </button>
                <button
                  type="button"
                  class="ek-motion-mgr-menu-item"
                  :data-testid="`motion-row-save-template-${row.nodeId}`"
                  @click="openSaveEntry(row, 'template')"
                >
                  <Save class="size-3.5" aria-hidden="true" />
                  <span>{{ labels.saveTemplate }}</span>
                </button>
                <button
                  v-if="row.kind === 'travel'"
                  type="button"
                  class="ek-motion-mgr-menu-item"
                  @click="
                    openMenuKey = null;
                    emit('jumpTravel', row.nodeId);
                  "
                >
                  <Compass class="size-3.5" aria-hidden="true" />
                  <span>{{ wb.repairTravel }}</span>
                </button>
                <button
                  v-if="hasExternalEventSource(row)"
                  type="button"
                  class="ek-motion-mgr-menu-item"
                  @click="openRedirectSource(row)"
                >
                  <Zap class="size-3.5" aria-hidden="true" />
                  <span>{{ labels.redirectSource }}</span>
                </button>
              </PopoverContent>
            </Popover>
          </div>
        </div>
      </div>
    </div>

    <!-- Floating Sticky Batch Action Bar -->
    <div
      v-if="props.editable && selectedKeys.length > 0"
      class="ek-motion-mgr-batch-bar"
      data-testid="motion-manager-batch-bar"
    >
      <div class="flex items-center gap-2">
        <Badge variant="default">
          {{ formatMessage(wb.selectedCount, { count: selectedKeys.length }) }}
        </Badge>
        <Button type="button" variant="ghost" size="sm" @click="selectedKeys = []">
          {{ wb.clearSelection }}
        </Button>
      </div>
      <div class="ek-motion-mgr-batch-actions">
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="motion-batch-enable"
          :disabled="batchEnableScope.length === 0"
          @click="openBatchConfirm('enable')"
        >
          <Power class="size-3.5" aria-hidden="true" />
          <span>{{ labels.enable }} ({{ batchEnableScope.length }})</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="motion-batch-disable"
          :disabled="batchDisableScope.length === 0"
          @click="openBatchConfirm('disable')"
        >
          <PowerOff class="size-3.5" aria-hidden="true" />
          <span>{{ labels.disable }} ({{ batchDisableScope.length }})</span>
        </Button>
        <Button
          type="button"
          variant="destructive"
          size="sm"
          data-testid="motion-batch-delete"
          :disabled="batchDeleteScope.length === 0"
          @click="openBatchConfirm('delete')"
        >
          <Trash2 class="size-3.5" aria-hidden="true" />
          <span>{{ labels.delete }} ({{ batchDeleteScope.length }})</span>
        </Button>
      </div>
    </div>
  </div>
</template>
