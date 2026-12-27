import { useEffect, useImperativeHandle, useMemo, useRef, useState, forwardRef } from "react";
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
} from "lucide-react";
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

import {
  formatMessage,
  type ReactEditorLocale,
  type ReactEditorMessages,
} from "../../../i18n/messages";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { Checkbox, type CheckedState } from "../../ui/checkbox";
import { Input } from "../../ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "../../ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ui/select";
import { resolveMotionSlotIcon } from "../../panels/motion/motionUiHelpers";
import { MotionCopyPreflightPanel } from "./MotionCopyPreflightPanel";

export interface MotionManagerRulesTabHandle {
  focusSearch: () => void;
}

export interface MotionManagerRulesTabProps {
  doc: ReadonlyEditorDocument;
  revision: number;
  selectedNodeIds: readonly string[];
  materials: readonly MaterialItem[];
  rows: readonly MotionRow[];
  sequenceRows: readonly MotionManagerSequenceRow[];
  editable: boolean;
  locale: ReactEditorLocale;
  messages: ReactEditorMessages;
  adapter: MotionManagerDataAdapter;
  onRefresh: () => void;
  onLocate: (nodeId: string, ruleKey?: string) => void;
  onJumpTravel: (nodeId: string) => void;
  onJumpSequence: (nodeId: string) => void;
}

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

export const MotionManagerRulesTab = forwardRef<
  MotionManagerRulesTabHandle,
  MotionManagerRulesTabProps
>(function MotionManagerRulesTab(
  {
    doc,
    revision,
    selectedNodeIds,
    materials,
    rows,
    sequenceRows,
    editable,
    locale,
    messages,
    adapter,
    onRefresh,
    onLocate,
    onJumpTravel,
    onJumpSequence,
  },
  ref,
) {
  const labels = messages.toolbar.motionManager;
  const wb = messages.motionManagerWorkbench;

  const searchInputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<MotionManagerKindFilter>("");
  const [statusFilter, setStatusFilter] = useState<MotionManagerStatusFilter>("");
  const [fieldFilter, setFieldFilter] = useState("");
  const [groupBy, setGroupBy] = useState<MotionManagerGroupBy>("");
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState("");
  const [activeSubPanel, setActiveSubPanel] = useState<ActiveSubPanel | null>(null);

  const [saveEntryName, setSaveEntryName] = useState("");
  const [redirectSelection, setRedirectSelection] = useState("");

  const [rebindConnectionId, setRebindConnectionId] = useState("");
  const [rebindDeviceId, setRebindDeviceId] = useState("");
  const [rebindDevices, setRebindDevices] = useState<readonly DataDeviceListItem[]>([]);
  const [rebindLoading, setRebindLoading] = useState(false);
  const [rebindError, setRebindError] = useState(false);
  const rebindAbortRef = useRef<AbortController | null>(null);

  const abortRebindFetch = () => {
    rebindAbortRef.current?.abort();
    rebindAbortRef.current = null;
  };

  useEffect(() => abortRebindFetch, []);

  useEffect(() => {
    if (!editable) {
      abortRebindFetch();
      setActiveSubPanel(null);
      setSelectedKeys([]);
    }
  }, [editable]);

  useImperativeHandle(ref, () => ({
    focusSearch: () => {
      searchInputRef.current?.focus();
    },
  }));

  const filterOptions = useMemo(
    () => collectMotionManagerFilterOptions(rows, sequenceRows, locale),
    [rows, sequenceRows, locale],
  );

  const filterState: MotionManagerFilterState = useMemo(
    () => ({ query, kind: kindFilter, status: statusFilter, fieldKey: fieldFilter }),
    [query, kindFilter, statusFilter, fieldFilter],
  );

  const visibleRows = useMemo(
    () => filterMotionManagerRows(rows, filterState, locale),
    [rows, filterState, locale],
  );

  const visibleSequenceRows = useMemo(
    () => filterMotionManagerSequenceSteps(sequenceRows, filterState),
    [sequenceRows, filterState],
  );

  const summary = useMemo(
    () => summarizeMotionManagerRows(rows, visibleRows, sequenceRows, visibleSequenceRows),
    [rows, visibleRows, sequenceRows, visibleSequenceRows],
  );

  const groupedRows = useMemo(
    () => groupMotionManagerRows(visibleRows, groupBy),
    [visibleRows, groupBy],
  );

  const hasActiveFilter = Boolean(query.trim() || kindFilter || statusFilter || fieldFilter);

  const visibleKeysSignature = visibleRows.map((row) => row.key).join("|");
  useEffect(() => {
    const visibleSet = new Set(visibleRows.map((row) => row.key));
    setSelectedKeys((prev) => {
      const next = prev.filter((key) => visibleSet.has(key));
      return next.length === prev.length ? prev : next;
    });
  }, [visibleKeysSignature]);

  const selectedRows = useMemo(() => {
    const set = new Set(selectedKeys);
    return visibleRows.filter((row) => set.has(row.key));
  }, [visibleRows, selectedKeys]);

  const allVisibleChecked: CheckedState =
    visibleRows.length === 0 || selectedKeys.length === 0
      ? false
      : selectedKeys.length === visibleRows.length
        ? true
        : "indeterminate";

  const batchEnableScope = useMemo(
    () => resolveMotionManagerBatchScope(selectedRows, "enable"),
    [selectedRows],
  );
  const batchDisableScope = useMemo(
    () => resolveMotionManagerBatchScope(selectedRows, "disable"),
    [selectedRows],
  );
  const batchDeleteScope = useMemo(
    () => resolveMotionManagerBatchScope(selectedRows, "delete"),
    [selectedRows],
  );

  const rebindGroups = useMemo(() => {
    const checkedNodeIds = [...new Set(selectedRows.map((row) => row.nodeId))];
    const checkedGroups =
      checkedNodeIds.length > 0 ? collectSelectionRebindGroups(doc, checkedNodeIds) : [];
    if (checkedGroups.length > 0) return checkedGroups;
    return collectSelectionRebindGroups(doc, selectedNodeIds);
  }, [doc, selectedRows, selectedNodeIds]);

  const nodesById = useMemo(() => new Map(doc.nodes.map((node) => [node.id, node])), [doc.nodes]);

  const kindLabel = (kind: MotionRow["kind"]): string => {
    switch (kind) {
      case "rotation":
        return labels.rotation;
      case "styles":
        return labels.styles;
      case "events":
        return labels.events;
      case "flow":
        return labels.flow;
      case "mechanical":
        return labels.mechanical;
      case "rangeFill":
        return labels.rangeFill;
      case "transform":
        return labels.transform;
      case "travel":
        return labels.travel;
      case "trace":
        return labels.trace;
      case "emphasis":
        return labels.emphasis;
      case "custom":
        return getMotionManagerKindLabel("custom", locale);
    }
  };

  const batchActionLabel = (action: MotionBatchAction): string => {
    switch (action) {
      case "enable":
        return labels.enable;
      case "disable":
        return labels.disable;
      case "delete":
        return labels.delete;
    }
  };

  const groupByLabel = (group: MotionManagerGroupBy): string => {
    switch (group) {
      case "object":
        return labels.object;
      case "layer":
        return labels.layer;
      case "devices":
        return labels.devices;
      case "fields":
        return labels.fields;
      case "":
        return "";
    }
  };

  const rowStatusText = (status: MotionRow["status"]): string => {
    switch (status) {
      case "active":
        return labels.active;
      case "enabled":
        return labels.enabled;
      case "disabled":
        return labels.disabled;
      case "pending":
        return labels.pending;
      case "error":
        return labels.error;
    }
  };

  const playbackText = (playback: string): string => {
    switch (playback) {
      case "active":
        return labels.active;
      case "enabled":
        return labels.enabled;
      case "disabled":
        return labels.disabled;
      case "pending":
        return labels.pending;
      case "error":
        return labels.error;
      default:
        return playback;
    }
  };

  const statusLabel = (row: MotionRow): string => {
    const base = rowStatusText(row.status);
    if (row.playback && row.playback !== row.status) {
      return `${base} · ${playbackText(row.playback)}`;
    }
    return base;
  };

  const getRowEventRule = (row: MotionRow) => {
    if (row.kind !== "events" || !row.eventId) return undefined;
    return nodesById.get(row.nodeId)?.motion?.events?.find((rule) => rule.id === row.eventId);
  };

  const hasExternalEventSource = (row: MotionRow): boolean => {
    const rule = getRowEventRule(row);
    return Boolean(rule && (rule.sourceId || rule.sourceRuleId));
  };

  const uncheckedRowDevices = (row: MotionRow): string[] => {
    const result: string[] = [];
    for (const [connectionId, deviceId] of row.devices) {
      if (
        connectionId &&
        deviceId &&
        adapter.lookupDevice(connectionId, deviceId)?.deviceId !== deviceId
      ) {
        result.push(formatMotionPath([connectionId, deviceId]));
      }
    }
    return result;
  };

  const closeSubPanel = () => {
    abortRebindFetch();
    setActiveSubPanel(null);
  };

  const openBatchConfirm = (action: MotionBatchAction) => {
    if (!editable) return;
    const scope =
      action === "enable"
        ? batchEnableScope
        : action === "disable"
          ? batchDisableScope
          : batchDeleteScope;
    if (scope.length === 0) return;
    abortRebindFetch();
    setStatusBanner("");
    setActiveSubPanel({ kind: "batch", action, rows: scope });
  };

  const confirmBatchAction = () => {
    if (!editable || !activeSubPanel || activeSubPanel.kind !== "batch") return;
    const status = adapter.applyBatch(
      activeSubPanel.rows.map((row) => row.key),
      activeSubPanel.action,
    );
    setActiveSubPanel(null);
    setSelectedKeys([]);
    if (status !== "changed") setStatusBanner(labels.failed);
    onRefresh();
  };

  const loadDevicesForConnection = async (connectionId: string) => {
    abortRebindFetch();
    setRebindDeviceId("");
    setRebindDevices([]);
    setRebindError(false);
    if (!connectionId || !adapter.fetchDevices) {
      setRebindLoading(false);
      setRebindError(true);
      return;
    }
    const controller = new AbortController();
    rebindAbortRef.current = controller;
    setRebindLoading(true);
    try {
      const result = await adapter.fetchDevices(connectionId, controller.signal);
      if (controller.signal.aborted) return;
      setRebindLoading(false);
      if (!result?.ok || result.records.length === 0) {
        setRebindError(true);
        setRebindDevices([]);
        return;
      }
      setRebindDevices(result.records);
    } catch {
      if (controller.signal.aborted) return;
      setRebindLoading(false);
      setRebindError(true);
    }
  };

  const openRebindPanel = (group: SelectionRebindGroup) => {
    if (!editable) return;
    setStatusBanner("");
    setActiveSubPanel({ kind: "rebind", group });
    setRebindConnectionId(group.connectionId);
    void loadDevicesForConnection(group.connectionId);
  };

  const confirmRebind = () => {
    if (
      !editable ||
      !activeSubPanel ||
      activeSubPanel.kind !== "rebind" ||
      !rebindConnectionId ||
      !rebindDeviceId
    ) {
      return;
    }
    const { group } = activeSubPanel;
    const primaryNodeId = group.nodeIds[0];
    if (!primaryNodeId) return;
    const previous = adapter.lookupDevice(group.connectionId, group.deviceId);
    const target = adapter.lookupDevice(rebindConnectionId, rebindDeviceId);
    const status = adapter.executeCommand(
      createSetNodeDeviceBindingCommand({
        nodeId: primaryNodeId,
        additionalNodeIds: group.nodeIds.slice(1),
        connectionId: rebindConnectionId,
        deviceId: rebindDeviceId,
        ...(previous?.deviceId === group.deviceId && target?.deviceId === rebindDeviceId
          ? { comparison: { previousConnectionId: group.connectionId, previous, target } }
          : {}),
      }),
    );
    abortRebindFetch();
    setActiveSubPanel(null);
    if (status !== "changed") setStatusBanner(labels.failed);
    onRefresh();
  };

  const openCopyWizard = (row: MotionRow) => {
    if (!editable) return;
    setOpenMenuKey(null);
    abortRebindFetch();
    setStatusBanner("");
    setActiveSubPanel({
      kind: "copy",
      request: { action: "copy", object: row.object, nodeId: row.nodeId },
    });
  };

  const openSaveEntry = (row: MotionRow, entryKind: "preset" | "template") => {
    if (!editable) return;
    setOpenMenuKey(null);
    abortRebindFetch();
    setStatusBanner("");
    setSaveEntryName(row.object);
    setActiveSubPanel({ kind: "saveEntry", row, entryKind });
  };

  const confirmSaveEntry = () => {
    if (!editable || !activeSubPanel || activeSubPanel.kind !== "saveEntry") return;
    const trimmed = saveEntryName.trim();
    if (!trimmed) return;
    const status = adapter.executeCommand(
      saveMotionEntry(activeSubPanel.row.nodeId, trimmed, activeSubPanel.entryKind),
    );
    setActiveSubPanel(null);
    if (status !== "changed") setStatusBanner(labels.failed);
    onRefresh();
  };

  const redirectCandidates = useMemo(() => {
    if (!activeSubPanel || activeSubPanel.kind !== "redirect") return [];
    const rule = getRowEventRule(activeSubPanel.row);
    if (!rule) return [];
    return listEventRedirectCandidates(doc, activeSubPanel.row.nodeId, rule);
  }, [activeSubPanel, doc]);

  const openRedirectSource = (row: MotionRow) => {
    if (!editable) return;
    setOpenMenuKey(null);
    abortRebindFetch();
    setStatusBanner("");
    setRedirectSelection("");
    setActiveSubPanel({ kind: "redirect", row });
  };

  const confirmRedirectSource = () => {
    if (!editable || !activeSubPanel || activeSubPanel.kind !== "redirect" || !redirectSelection) {
      return;
    }
    const target = decodeEventRedirectValue(redirectSelection);
    if (!target) return;
    const node = nodesById.get(activeSubPanel.row.nodeId);
    const rules = node?.motion?.events;
    const eventId = activeSubPanel.row.eventId;
    if (!rules || !eventId) return;
    const nextRules = buildRedirectedEventRules(rules, eventId, target);
    if (!nextRules) return;
    const status = adapter.executeCommand(
      createSetMotionEventsCommand(activeSubPanel.row.nodeId, nextRules),
    );
    setActiveSubPanel(null);
    if (status !== "changed") setStatusBanner(labels.failed);
    onRefresh();
  };

  return (
    <div className="ek-motion-mgr-stack" data-testid="motion-manager-rules-tab">
      {/* Filter Bar */}
      <div className="ek-motion-mgr-filter-bar">
        <div className="ek-motion-mgr-search">
          <Input
            ref={searchInputRef}
            size="sm"
            name="motionSearch"
            data-testid="motion-manager-search"
            value={query}
            placeholder={labels.search}
            aria-label={labels.search}
            prefix={<Search className="size-3.5" aria-hidden="true" />}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>

        <Select
          value={encodeSelectValue(kindFilter)}
          onValueChange={(value) =>
            setKindFilter(decodeSelectValue(value) as MotionManagerKindFilter)
          }
        >
          <SelectTrigger
            size="sm"
            className="ek-motion-mgr-filter-select"
            name="motionKind"
            data-testid="motion-manager-filter-kind"
            aria-label={labels.type}
          >
            <SelectValue placeholder={wb.allTypes} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={EMPTY_SELECT_VALUE}>{wb.allTypes}</SelectItem>
            {filterOptions.kinds.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={encodeSelectValue(statusFilter)}
          onValueChange={(value) =>
            setStatusFilter(decodeSelectValue(value) as MotionManagerStatusFilter)
          }
        >
          <SelectTrigger
            size="sm"
            className="ek-motion-mgr-filter-select"
            name="motionStatus"
            data-testid="motion-manager-filter-status"
            aria-label={labels.status}
          >
            <SelectValue placeholder={wb.allStatuses} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={EMPTY_SELECT_VALUE}>{wb.allStatuses}</SelectItem>
            {filterOptions.statuses.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={encodeSelectValue(fieldFilter)}
          onValueChange={(value) => setFieldFilter(decodeSelectValue(value))}
        >
          <SelectTrigger
            size="sm"
            className="ek-motion-mgr-filter-select"
            name="motionField"
            data-testid="motion-manager-filter-field"
            aria-label={labels.field}
          >
            <SelectValue placeholder={wb.allFields} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={EMPTY_SELECT_VALUE}>{wb.allFields}</SelectItem>
            {filterOptions.fields.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={encodeSelectValue(groupBy)}
          onValueChange={(value) => setGroupBy(decodeSelectValue(value) as MotionManagerGroupBy)}
        >
          <SelectTrigger
            size="sm"
            className="ek-motion-mgr-filter-select"
            name="motionGroup"
            data-testid="motion-manager-filter-group"
            aria-label={labels.group}
          >
            <SelectValue placeholder={wb.noGroup} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={EMPTY_SELECT_VALUE}>{wb.noGroup}</SelectItem>
            <SelectItem value="object">{labels.object}</SelectItem>
            <SelectItem value="layer">{labels.layer}</SelectItem>
            <SelectItem value="devices">{labels.devices}</SelectItem>
            <SelectItem value="fields">{labels.fields}</SelectItem>
          </SelectContent>
        </Select>

        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="motion-manager-refresh"
          onClick={onRefresh}
        >
          <RefreshCw className="size-3.5" aria-hidden="true" />
          <span>{labels.refresh}</span>
        </Button>
      </div>

      {/* Compact Stats Strip & Rebind Shortcuts */}
      <div className="ek-motion-mgr-stats" role="status" data-testid="motion-manager-stats">
        <div className="ek-motion-mgr-stats-group">
          <span className="ek-motion-mgr-stat-item">
            <span>{labels.results.trim()}</span>
            <span className="ek-motion-mgr-stat-value">
              {summary.visibleCount} / {summary.totalCount}
            </span>
          </span>
          <span className="ek-motion-mgr-stat-item">
            <span>{labels.enabled}</span>
            <span className="ek-motion-mgr-stat-value">{summary.enabledCount}</span>
          </span>
          <span className="ek-motion-mgr-stat-item">
            <span>{labels.active}</span>
            <span className="ek-motion-mgr-stat-value">{summary.activeCount}</span>
          </span>
          <span className="ek-motion-mgr-stat-item">
            <span>
              {labels.error} / {labels.pending}
            </span>
            <span
              className={`ek-motion-mgr-stat-value${summary.issueCount > 0 ? " ek-motion-mgr-stat-value--error" : ""}`}
            >
              {summary.issueCount}
            </span>
          </span>
        </div>

        {editable && rebindGroups.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {rebindGroups.map((group) => (
              <Button
                key={`${group.connectionId}:${group.deviceId}`}
                type="button"
                variant="outline"
                size="sm"
                data-testid="motion-manager-rebind-trigger"
                onClick={() => openRebindPanel(group)}
              >
                <Link2 className="size-3.5" aria-hidden="true" />
                <span>
                  {labels.rebind} · {formatMotionPath([group.connectionId, group.deviceId])} (
                  {group.nodeIds.length})
                </span>
              </Button>
            ))}
          </div>
        ) : null}
      </div>

      {statusBanner ? (
        <div
          className="ek-motion-mgr-notice-banner ek-motion-mgr-notice-banner--info"
          role="status"
          data-testid="motion-manager-status-banner"
        >
          <span className="flex-1">{statusBanner}</span>
          <button
            type="button"
            className="ek-motion-icon-btn"
            aria-label={labels.close}
            onClick={() => setStatusBanner("")}
          >
            <X className="size-3" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* Dedicated Sub-Panels */}
      {activeSubPanel?.kind === "batch" ? (
        <section className="ek-motion-mgr-subpanel" data-testid="motion-batch-confirm-panel">
          <div className="ek-motion-mgr-subpanel-head">
            <div className="ek-motion-mgr-subpanel-title">
              <span>
                {formatMessage(wb.batchConfirmTitle, {
                  action: batchActionLabel(activeSubPanel.action),
                  count: activeSubPanel.rows.length,
                })}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
            {activeSubPanel.rows.map((row) => (
              <Badge key={row.key} variant="secondary">
                {row.object} / {kindLabel(row.kind)} {row.detail}
              </Badge>
            ))}
          </div>
          <div className="ek-motion-mgr-subpanel-actions">
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="motion-batch-cancel"
              onClick={closeSubPanel}
            >
              {labels.cancel}
            </Button>
            <Button
              type="button"
              variant={activeSubPanel.action === "delete" ? "destructive" : "default"}
              size="sm"
              data-testid="motion-batch-confirm"
              onClick={confirmBatchAction}
            >
              {labels.confirm}
            </Button>
          </div>
        </section>
      ) : activeSubPanel?.kind === "rebind" ? (
        <section className="ek-motion-mgr-subpanel" data-testid="motion-rebind-panel">
          <div className="ek-motion-mgr-subpanel-head">
            <div className="ek-motion-mgr-subpanel-title">
              <Link2 className="size-3.5" aria-hidden="true" />
              <span>
                {wb.rebindAction} ·{" "}
                {formatMotionPath([
                  activeSubPanel.group.connectionId,
                  activeSubPanel.group.deviceId,
                ])}
              </span>
            </div>
            <Button type="button" variant="ghost" size="sm" onClick={closeSubPanel}>
              <X className="size-3.5" aria-hidden="true" />
            </Button>
          </div>

          <div className="ek-motion-mgr-notice-banner" data-testid="motion-rebind-caution">
            <AlertTriangle className="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <div className="font-medium">
                {formatMessage(wb.rebindAffectedNodes, {
                  count: activeSubPanel.group.nodeIds.length,
                })}
                : {activeSubPanel.group.nodeIds.join(", ")}
              </div>
              <div>{labels.caution}</div>
            </div>
          </div>

          <div className="ek-motion-mgr-form-grid">
            <div className="ek-motion-field">
              <label className="ek-motion-field-label">{wb.rebindSelectConnection}</label>
              <Select
                value={rebindConnectionId}
                onValueChange={(value) => {
                  setRebindConnectionId(value);
                  void loadDevicesForConnection(value);
                }}
              >
                <SelectTrigger
                  size="sm"
                  data-testid="motion-rebind-connection-select"
                  aria-label={wb.rebindSelectConnection}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.values(doc.dataSources.connections).map((conn) => (
                    <SelectItem key={conn.id} value={conn.id}>
                      {conn.name} · {conn.id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="ek-motion-field">
              <label className="ek-motion-field-label">{wb.rebindSelectDevice}</label>
              {rebindLoading ? (
                <div
                  className="flex h-7 items-center gap-1.5 rounded-md border px-2 text-xs"
                  style={{ borderColor: "var(--ek-panel-border)", color: "var(--ek-text-muted)" }}
                  data-testid="motion-rebind-loading"
                >
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  <span>{wb.rebindLoadingDevices}</span>
                </div>
              ) : (
                <Select
                  value={encodeSelectValue(rebindDeviceId)}
                  disabled={rebindError || rebindDevices.length === 0}
                  onValueChange={(value) => setRebindDeviceId(decodeSelectValue(value))}
                >
                  <SelectTrigger
                    size="sm"
                    name="deviceId"
                    data-testid="motion-rebind-device-select"
                    aria-label={wb.rebindSelectDevice}
                  >
                    <SelectValue
                      placeholder={rebindError ? wb.rebindNoDevices : wb.rebindSelectDevice}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={EMPTY_SELECT_VALUE}>
                      {rebindError ? labels.uncheckedDevice : wb.rebindSelectDevice}
                    </SelectItem>
                    {rebindDevices.map((item) => (
                      <SelectItem key={item.deviceId} value={item.deviceId}>
                        {item.deviceName} · {item.deviceId}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          </div>

          <div className="ek-motion-mgr-subpanel-actions">
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="motion-rebind-cancel"
              onClick={closeSubPanel}
            >
              {labels.cancel}
            </Button>
            <Button
              type="button"
              variant="default"
              size="sm"
              data-testid="motion-rebind-confirm"
              disabled={rebindLoading || !rebindConnectionId || !rebindDeviceId}
              onClick={confirmRebind}
            >
              {labels.confirm}
            </Button>
          </div>
        </section>
      ) : activeSubPanel?.kind === "copy" ? (
        <MotionCopyPreflightPanel
          request={activeSubPanel.request}
          doc={doc}
          revision={revision}
          materials={materials}
          lookupDevice={adapter.lookupDevice}
          editable={editable}
          messages={messages}
          executeCommand={adapter.executeCommand}
          onCancel={closeSubPanel}
          onCompleted={(summaryText) => {
            setActiveSubPanel(null);
            setStatusBanner(summaryText);
            onRefresh();
          }}
        />
      ) : activeSubPanel?.kind === "saveEntry" ? (
        <section className="ek-motion-mgr-subpanel" data-testid="motion-save-entry-panel">
          <div className="ek-motion-mgr-subpanel-head">
            <div className="ek-motion-mgr-subpanel-title">
              <Save className="size-3.5" aria-hidden="true" />
              <span>
                {activeSubPanel.entryKind === "template" ? labels.saveTemplate : labels.savePreset}{" "}
                · {activeSubPanel.row.object}
              </span>
              <Badge variant="secondary">
                {activeSubPanel.entryKind === "template" ? labels.template : labels.preset}
              </Badge>
            </div>
          </div>
          <div className="ek-motion-field">
            <label className="ek-motion-field-label">{labels.entryName}</label>
            <Input
              size="sm"
              name="entryName"
              data-testid="motion-save-entry-name"
              aria-label={labels.entryName}
              value={saveEntryName}
              onChange={(event) => setSaveEntryName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  confirmSaveEntry();
                }
              }}
            />
          </div>
          <div className="ek-motion-mgr-subpanel-actions">
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="motion-save-entry-cancel"
              onClick={closeSubPanel}
            >
              {labels.cancel}
            </Button>
            <Button
              type="button"
              variant="default"
              size="sm"
              data-testid="motion-save-entry-confirm"
              disabled={!saveEntryName.trim()}
              onClick={confirmSaveEntry}
            >
              {labels.confirm}
            </Button>
          </div>
        </section>
      ) : activeSubPanel?.kind === "redirect" ? (
        <section className="ek-motion-mgr-subpanel" data-testid="motion-redirect-source-panel">
          <div className="ek-motion-mgr-subpanel-head">
            <div className="ek-motion-mgr-subpanel-title">
              <Zap className="size-3.5" aria-hidden="true" />
              <span>
                {wb.redirectSourceTitle} · {activeSubPanel.row.object}
              </span>
            </div>
          </div>
          <div className="ek-motion-field">
            <label className="ek-motion-field-label">{labels.redirectSource}</label>
            <Select
              value={encodeSelectValue(redirectSelection)}
              onValueChange={(value) => setRedirectSelection(decodeSelectValue(value))}
            >
              <SelectTrigger
                size="sm"
                name="redirectSource"
                data-testid="motion-redirect-source-select"
                aria-label={labels.redirectSource}
              >
                <SelectValue placeholder={wb.redirectSourcePlaceholder} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={EMPTY_SELECT_VALUE}>{wb.redirectSourcePlaceholder}</SelectItem>
                {redirectCandidates.map((candidate) => {
                  const key = candidate.sourceRuleId
                    ? `${candidate.sourceId}:${candidate.sourceRuleId}`
                    : candidate.sourceId;
                  return (
                    <SelectItem key={key} value={encodeEventRedirectValue(candidate)}>
                      {candidate.label}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>
          <div className="ek-motion-mgr-subpanel-actions">
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="motion-redirect-cancel"
              onClick={closeSubPanel}
            >
              {labels.cancel}
            </Button>
            <Button
              type="button"
              variant="default"
              size="sm"
              data-testid="motion-redirect-confirm"
              disabled={!redirectSelection}
              onClick={confirmRedirectSource}
            >
              {labels.confirm}
            </Button>
          </div>
        </section>
      ) : null}

      {/* Matching Sequence Rows */}
      {visibleSequenceRows.length > 0 ? (
        <section className="ek-motion-mgr-section" data-testid="motion-manager-sequence-matches">
          <div className="ek-motion-mgr-section-head">
            <span className="ek-motion-mgr-section-title">
              <Play className="size-3.5" aria-hidden="true" />
              <span>
                {wb.sequenceRowsHeading} ({visibleSequenceRows.length})
              </span>
            </span>
          </div>
          <div className="ek-motion-mgr-card-list">
            {visibleSequenceRows.map((step) => (
              <div
                key={step.id}
                className={`ek-motion-mgr-card${step.broken ? " ek-motion-mgr-card--error" : ""}`}
                data-testid={`motion-sequence-row-${step.id}`}
              >
                <div className="ek-motion-mgr-card-body">
                  <div className="ek-motion-mgr-card-title">
                    <span>
                      {step.nodeName} · {step.id}
                    </span>
                    <Badge variant={step.broken ? "error" : "secondary"}>
                      {step.broken ? labels.repair : wb.sequenceHealthy}
                    </Badge>
                  </div>
                  <div className="ek-motion-mgr-card-meta">{step.label}</div>
                </div>
                {editable ? (
                  <div className="ek-motion-mgr-card-actions">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-testid={`motion-sequence-repair-${step.id}`}
                      onClick={() => onJumpSequence(step.id)}
                    >
                      {wb.repairSequence}
                    </Button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Structured Rules Table */}
      {visibleRows.length === 0 && visibleSequenceRows.length === 0 ? (
        <div className="ek-motion-mgr-empty" data-testid="motion-manager-rules-empty">
          <div className="font-semibold" style={{ color: "var(--ek-text-primary)" }}>
            {hasActiveFilter ? wb.emptyFilteredTitle : wb.emptyRulesTitle}
          </div>
          <div>{wb.emptyRulesDesc}</div>
          {hasActiveFilter ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="motion-manager-reset-filters"
              onClick={() => {
                setQuery("");
                setKindFilter("");
                setStatusFilter("");
                setFieldFilter("");
                setGroupBy("");
              }}
            >
              {wb.clearFilters}
            </Button>
          ) : null}
        </div>
      ) : visibleRows.length > 0 ? (
        <div className="ek-motion-mgr-table-wrap" data-testid="motion-manager-rules-table">
          <div className="ek-motion-mgr-table-head">
            <div>
              {editable ? (
                <Checkbox
                  checked={allVisibleChecked}
                  aria-label={wb.selectAllRows}
                  data-testid="motion-manager-select-all"
                  onCheckedChange={(checked) => {
                    if (checked === true) setSelectedKeys(visibleRows.map((row) => row.key));
                    else setSelectedKeys([]);
                  }}
                />
              ) : null}
            </div>
            <div>{wb.colObject}</div>
            <div>{wb.colRule}</div>
            <div>{wb.colSource}</div>
            <div>{wb.colStatus}</div>
            <div className="text-right">{wb.colActions}</div>
          </div>

          {groupedRows.map((group) => (
            <div key={group.key || "__ungrouped__"}>
              {groupBy ? (
                <div className="ek-motion-mgr-group-heading">
                  <span>
                    {groupByLabel(groupBy)} · {group.label || "—"}
                  </span>
                  <Badge variant="outline">{group.rows.length}</Badge>
                </div>
              ) : null}

              {group.rows.map((row) => {
                const sourceText =
                  (row.fields.length ? row.fields : row.devices).map(formatMotionPath).join(", ") ||
                  "—";
                const uncheckedDevices = uncheckedRowDevices(row);
                const extEvent = hasExternalEventSource(row);
                const eventRule = getRowEventRule(row);
                const isSelected = selectedKeys.includes(row.key);
                const KindIcon = resolveMotionSlotIcon(row.kind);
                return (
                  <div
                    key={`${group.key}::${row.key}`}
                    className="ek-motion-mgr-row"
                    data-selected={isSelected ? "true" : undefined}
                    data-testid={`motion-rule-row-${row.nodeId}-${row.kind}`}
                  >
                    <div>
                      {editable ? (
                        <Checkbox
                          checked={isSelected}
                          aria-label={`${wb.selectRow} ${row.object} ${kindLabel(row.kind)}`}
                          data-testid={`motion-row-checkbox-${row.nodeId}-${row.kind}`}
                          onCheckedChange={(checked) => {
                            if (checked === true) {
                              setSelectedKeys((prev) =>
                                prev.includes(row.key) ? prev : [...prev, row.key],
                              );
                            } else {
                              setSelectedKeys((prev) => prev.filter((item) => item !== row.key));
                            }
                          }}
                        />
                      ) : null}
                    </div>

                    <div className="ek-motion-mgr-cell">
                      <span className="ek-motion-mgr-cell-primary" title={row.object}>
                        {row.object}
                      </span>
                      <span className="ek-motion-mgr-cell-meta">
                        {labels.layer} {row.layer}
                      </span>
                    </div>

                    <div className="ek-motion-mgr-cell">
                      <span className="ek-motion-mgr-cell-inline">
                        <KindIcon className="size-3.5 shrink-0" aria-hidden="true" />
                        <span className="ek-motion-mgr-cell-primary">{kindLabel(row.kind)}</span>
                      </span>
                      {row.detail ? (
                        <span className="ek-motion-mgr-cell-meta" title={row.detail}>
                          {row.detail}
                        </span>
                      ) : null}
                    </div>

                    <div className="ek-motion-mgr-cell">
                      <span className="ek-motion-mgr-cell-meta" title={sourceText}>
                        {sourceText}
                      </span>
                      <div className="flex flex-wrap items-center gap-1">
                        {uncheckedDevices.map((unchecked) => (
                          <Badge key={unchecked} variant="pending">
                            {labels.uncheckedDevice} · {unchecked}
                          </Badge>
                        ))}
                        {extEvent ? (
                          <Badge variant={row.status === "error" ? "error" : "pending"}>
                            {row.status === "error" ? labels.repair : labels.linkedSource} ·{" "}
                            {eventRule?.sourceId ?? row.nodeId}
                          </Badge>
                        ) : null}
                      </div>
                    </div>

                    <div>
                      <Badge
                        variant={motionRowBadgeVariant(row.status)}
                        data-testid={`motion-row-status-${row.nodeId}-${row.kind}`}
                      >
                        {statusLabel(row)}
                      </Badge>
                    </div>

                    <div className="ek-motion-mgr-row-actions">
                      {editable && extEvent ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          data-testid={`motion-row-redirect-${row.nodeId}`}
                          onClick={() => openRedirectSource(row)}
                        >
                          {labels.redirectSource}
                        </Button>
                      ) : null}
                      {editable && row.kind === "travel" && row.status === "error" ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          data-testid={`motion-row-repair-travel-${row.nodeId}`}
                          onClick={() => onJumpTravel(row.nodeId)}
                        >
                          {wb.repairTravel}
                        </Button>
                      ) : null}
                      {editable ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          data-testid={`motion-row-locate-${row.nodeId}-${row.kind}`}
                          onClick={() => onLocate(row.nodeId, row.key)}
                        >
                          <Crosshair className="size-3" aria-hidden="true" />
                          <span>{labels.locate}</span>
                        </Button>
                      ) : null}

                      {editable ? (
                        <Popover
                          open={openMenuKey === row.key}
                          onOpenChange={(open) => setOpenMenuKey(open ? row.key : null)}
                        >
                          <PopoverTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label={wb.moreActions}
                              data-testid={`motion-row-menu-${row.nodeId}-${row.kind}`}
                            >
                              <MoreHorizontal className="size-3.5" aria-hidden="true" />
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent align="end" className="ek-motion-mgr-menu-popover">
                            <button
                              type="button"
                              className="ek-motion-mgr-menu-item"
                              data-testid={`motion-row-copy-${row.nodeId}`}
                              onClick={() => openCopyWizard(row)}
                            >
                              <Copy className="size-3.5" aria-hidden="true" />
                              <span>{labels.copy}</span>
                            </button>
                            <button
                              type="button"
                              className="ek-motion-mgr-menu-item"
                              data-testid={`motion-row-save-preset-${row.nodeId}`}
                              onClick={() => openSaveEntry(row, "preset")}
                            >
                              <BookmarkPlus className="size-3.5" aria-hidden="true" />
                              <span>{labels.savePreset}</span>
                            </button>
                            <button
                              type="button"
                              className="ek-motion-mgr-menu-item"
                              data-testid={`motion-row-save-template-${row.nodeId}`}
                              onClick={() => openSaveEntry(row, "template")}
                            >
                              <Save className="size-3.5" aria-hidden="true" />
                              <span>{labels.saveTemplate}</span>
                            </button>
                            {row.kind === "travel" ? (
                              <button
                                type="button"
                                className="ek-motion-mgr-menu-item"
                                onClick={() => {
                                  setOpenMenuKey(null);
                                  onJumpTravel(row.nodeId);
                                }}
                              >
                                <Compass className="size-3.5" aria-hidden="true" />
                                <span>{wb.repairTravel}</span>
                              </button>
                            ) : null}
                            {extEvent ? (
                              <button
                                type="button"
                                className="ek-motion-mgr-menu-item"
                                onClick={() => openRedirectSource(row)}
                              >
                                <Zap className="size-3.5" aria-hidden="true" />
                                <span>{labels.redirectSource}</span>
                              </button>
                            ) : null}
                          </PopoverContent>
                        </Popover>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      ) : null}

      {/* Floating Sticky Batch Action Bar */}
      {editable && selectedKeys.length > 0 ? (
        <div className="ek-motion-mgr-batch-bar" data-testid="motion-manager-batch-bar">
          <div className="flex items-center gap-2">
            <Badge variant="default">
              {formatMessage(wb.selectedCount, { count: selectedKeys.length })}
            </Badge>
            <Button type="button" variant="ghost" size="sm" onClick={() => setSelectedKeys([])}>
              {wb.clearSelection}
            </Button>
          </div>
          <div className="ek-motion-mgr-batch-actions">
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="motion-batch-enable"
              disabled={batchEnableScope.length === 0}
              onClick={() => openBatchConfirm("enable")}
            >
              <Power className="size-3.5" aria-hidden="true" />
              <span>
                {labels.enable} ({batchEnableScope.length})
              </span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="motion-batch-disable"
              disabled={batchDisableScope.length === 0}
              onClick={() => openBatchConfirm("disable")}
            >
              <PowerOff className="size-3.5" aria-hidden="true" />
              <span>
                {labels.disable} ({batchDisableScope.length})
              </span>
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              data-testid="motion-batch-delete"
              disabled={batchDeleteScope.length === 0}
              onClick={() => openBatchConfirm("delete")}
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              <span>
                {labels.delete} ({batchDeleteScope.length})
              </span>
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
});
