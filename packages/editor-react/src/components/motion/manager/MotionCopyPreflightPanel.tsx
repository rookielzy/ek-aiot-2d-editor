import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Copy, RefreshCw, X } from "lucide-react";
import {
  areCopyPlanRowsEqual,
  planMotionCopy,
  planMotionEntry,
  type CopyIssue,
  type CopyOptions,
  type CopyWizardRequest,
  type DeviceLookup,
  type DocumentCommand,
  type DocumentCommandExecutionResult,
  type MaterialItem,
  type ReadonlyEditorDocument,
} from "@ek-aiot/2d-editor-core";

import type { ReactEditorMessages } from "../../../i18n/messages";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { Checkbox, type CheckedState } from "../../ui/checkbox";
import { Input } from "../../ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ui/select";

export interface MotionCopyPreflightPanelProps {
  request: CopyWizardRequest;
  doc: ReadonlyEditorDocument;
  revision: number;
  materials: readonly MaterialItem[];
  lookupDevice: DeviceLookup;
  editable: boolean;
  messages: ReactEditorMessages;
  executeCommand: (
    command: DocumentCommand,
  ) => DocumentCommandExecutionResult["status"] | undefined;
  onCancel: () => void;
  onCompleted: (summary: string) => void;
}

export function MotionCopyPreflightPanel({
  request,
  doc,
  revision,
  materials,
  lookupDevice,
  editable,
  messages,
  executeCommand,
  onCancel,
  onCompleted,
}: MotionCopyPreflightPanelProps) {
  const labels = messages.toolbar.motionManager;
  const wb = messages.motionManagerWorkbench;

  const [mode, setMode] = useState<NonNullable<CopyOptions["mode"]>>("adapt");
  const [merge, setMerge] = useState<NonNullable<CopyOptions["merge"]>>("append");
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [appliedMapping, setAppliedMapping] = useState<Record<string, string>>({});
  const [mappingDirty, setMappingDirty] = useState(false);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [keepPrevious, setKeepPrevious] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState("");

  const isPublish = request.action === "publish";
  const isCopy = request.action === "copy";

  const requestKey = `${request.action}:${request.object}:${"nodeId" in request ? request.nodeId : ""}:${"entryId" in request ? request.entryId : ""}`;

  useEffect(() => {
    setMode("adapt");
    setMerge("append");
    setMapping({});
    setAppliedMapping({});
    setMappingDirty(false);
    setCompletedIds([]);
    setSelectedIds([]);
    setKeepPrevious(false);
    setFeedbackMessage("");
  }, [requestKey]);

  const buildCurrentPlan = () => {
    if (request.action !== "copy") {
      return planMotionEntry(
        doc,
        request.entryId,
        materials,
        lookupDevice,
        request.action === "publish" ? request.nodeId : undefined,
      );
    }
    const mapEntries = new Map<string, string>();
    for (const [key, value] of Object.entries(appliedMapping)) {
      mapEntries.set(key, value);
    }
    return planMotionCopy(doc, request.nodeId, materials, lookupDevice, {
      mode,
      merge,
      mapping: mapEntries,
    });
  };

  const planResult = useMemo(() => {
    void revision;
    try {
      return buildCurrentPlan();
    } catch {
      return null;
    }
  }, [doc, revision, materials, lookupDevice, request, mode, merge, appliedMapping]);

  const remainingRows = useMemo(() => {
    const completedSet = new Set(completedIds);
    return (planResult?.rows ?? []).filter((row) => !completedSet.has(row.id));
  }, [planResult, completedIds]);

  const compatibleRows = useMemo(
    () => remainingRows.filter((row) => row.issues.length === 0),
    [remainingRows],
  );

  const compatibleSignature = compatibleRows.map((row) => row.id).join("|");
  useEffect(() => {
    const compatibleIds = compatibleRows.map((row) => row.id);
    if (isPublish) {
      setSelectedIds((prev) =>
        keepPrevious ? prev.filter((id) => compatibleIds.includes(id)) : [...compatibleIds],
      );
    } else {
      setSelectedIds((prev) => prev.filter((id) => compatibleIds.includes(id)));
    }
  }, [compatibleSignature, isPublish, keepPrevious]);

  const localSignature = (planResult?.local ?? []).join("|");
  useEffect(() => {
    const localKeys = planResult?.local ?? [];
    if (localKeys.length === 0) return;
    setMapping((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const key of localKeys) {
        if (!(key in next)) {
          next[key] = key;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [localSignature]);

  const repairCount = remainingRows.length - compatibleRows.length;
  const skippedCount = remainingRows.length - selectedIds.length;

  const titleText =
    request.action === "publish"
      ? wb.publishWizardTitle
      : request.action === "applyEntry"
        ? wb.applyWizardTitle
        : wb.copyWizardTitle;

  useEffect(() => {
    setMappingDirty(false);
    setFeedbackMessage("");
  }, [mode]);

  const remapPending = Boolean(
    isCopy && mode === "adapt" && planResult?.local.length && mappingDirty,
  );

  const canConfirm = Boolean(
    editable &&
    planResult &&
    !remapPending &&
    selectedIds.length > 0 &&
    (!isPublish || keepPrevious || compatibleRows.length === remainingRows.length),
  );

  function formatIssue(issue: CopyIssue): string {
    let label: string;
    switch (issue.code) {
      case "type":
        label = labels.mismatch;
        break;
      case "conflict":
        label = labels.conflict;
        break;
      case "part":
        label = labels.part;
        break;
      case "invalid":
        label = labels.invalid;
        break;
      case "missing":
        label = labels.missing;
        break;
      case "pending":
        label = labels.pending;
        break;
      case "unit":
        label = labels.unit;
        break;
      case "enum":
        label = labels.enum;
        break;
    }
    return [label, issue.detail].filter(Boolean).join(" ");
  }

  function handleToggleTarget(id: string, checked: CheckedState): void {
    if (checked === true) {
      setSelectedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    } else {
      setSelectedIds((prev) => prev.filter((item) => item !== id));
    }
  }

  function handleKeepPreviousChange(checked: CheckedState): void {
    const next = checked === true;
    setKeepPrevious(next);
    if (!next) {
      setSelectedIds(compatibleRows.map((row) => row.id));
    }
  }

  function handleConfirm(): void {
    if (!canConfirm || !planResult) return;
    const ids = [...selectedIds];
    const freshPlan = buildCurrentPlan();
    if (!areCopyPlanRowsEqual(freshPlan.rows, planResult.rows)) {
      setFeedbackMessage(labels.failed);
      return;
    }
    const status = executeCommand(
      freshPlan.command(ids, keepPrevious ? "keepPrevious" : undefined),
    );
    if (status !== "changed") {
      setFeedbackMessage(labels.failed);
      return;
    }
    if (!isPublish && ids.length < remainingRows.length) {
      const nextCompleted = [...completedIds, ...ids];
      setCompletedIds(nextCompleted);
      setSelectedIds([]);
      setFeedbackMessage(`${labels.applied} ${nextCompleted.length}`);
      return;
    }
    const totalApplied = completedIds.length + ids.length;
    const totalSkipped = remainingRows.length - ids.length;
    onCompleted(`${labels.applied} ${totalApplied} · ${labels.skipped} ${totalSkipped}`);
  }

  return (
    <section className="ek-motion-mgr-subpanel" data-testid="motion-copy-preflight-panel">
      <div className="ek-motion-mgr-subpanel-head">
        <div className="ek-motion-mgr-subpanel-title">
          <Copy className="size-3.5" aria-hidden="true" />
          <span>
            {titleText} · {request.object}
          </span>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="motion-copy-cancel"
          aria-label={labels.cancel}
          onClick={onCancel}
        >
          <X className="size-3.5" aria-hidden="true" />
          <span>{labels.cancel}</span>
        </Button>
      </div>

      {isCopy ? (
        <div className="ek-motion-mgr-form-grid">
          <div className="ek-motion-field">
            <label className="ek-motion-field-label">{labels.mode}</label>
            <Select
              value={mode}
              disabled={!editable}
              onValueChange={(value) => setMode(value as NonNullable<CopyOptions["mode"]>)}
            >
              <SelectTrigger
                size="sm"
                name="copyMode"
                data-testid="motion-copy-mode-select"
                aria-label={labels.mode}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="adapt">{labels.adapt}</SelectItem>
                <SelectItem value="visual">{labels.visual}</SelectItem>
                <SelectItem value="full">{labels.full}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="ek-motion-field">
            <label className="ek-motion-field-label">{labels.merge}</label>
            <Select
              value={merge}
              disabled={!editable}
              onValueChange={(value) => setMerge(value as NonNullable<CopyOptions["merge"]>)}
            >
              <SelectTrigger
                size="sm"
                name="copyMerge"
                data-testid="motion-copy-merge-select"
                aria-label={labels.merge}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="append">{labels.append}</SelectItem>
                <SelectItem value="replace">{labels.replace}</SelectItem>
                <SelectItem value="overwrite">{labels.overwrite}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      ) : null}

      {planResult?.external.length ? (
        <div className="ek-motion-mgr-notice-banner" data-testid="motion-copy-external-warning">
          <AlertTriangle className="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            {labels.external} · {planResult.external.join(", ")}
          </span>
        </div>
      ) : null}

      {isCopy && planResult?.local.length ? (
        <div
          className="flex flex-col gap-2 rounded-md border p-2.5"
          style={{ borderColor: "var(--ek-panel-border)", background: "var(--ek-panel-bg)" }}
          data-testid="motion-copy-remap-section"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold">{wb.fieldRemapTitle}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="motion-copy-remap-apply"
              disabled={!editable}
              onClick={() => {
                setAppliedMapping({ ...mapping });
                setMappingDirty(false);
                setFeedbackMessage("");
              }}
            >
              <RefreshCw className="size-3" aria-hidden="true" />
              <span>{labels.remap}</span>
            </Button>
          </div>
          <div className="ek-motion-mgr-form-grid">
            {planResult.local.map((key) => (
              <div key={key} className="ek-motion-field">
                <label className="ek-motion-field-label">{key} →</label>
                <Input
                  size="sm"
                  value={mapping[key] ?? key}
                  disabled={!editable}
                  data-testid={`motion-copy-remap-${key}`}
                  onChange={(event) => {
                    setMapping((prev) => ({ ...prev, [key]: event.target.value.trim() }));
                    setMappingDirty(true);
                  }}
                />
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums">
        <div
          className="flex flex-wrap items-center gap-2"
          role="status"
          data-testid="motion-copy-stats"
        >
          <Badge variant="live">
            {labels.compatible} {compatibleRows.length}
          </Badge>
          <Badge variant={repairCount > 0 ? "error" : "outline"}>
            {labels.repair} {repairCount}
          </Badge>
          <Badge variant="secondary">
            {labels.skipped} {skippedCount}
          </Badge>
          {completedIds.length > 0 ? (
            <Badge variant="live">
              {labels.applied} {completedIds.length}
            </Badge>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          {isPublish ? (
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px]">
              <Checkbox
                checked={keepPrevious}
                disabled={!editable}
                data-testid="motion-publish-keep-previous"
                onCheckedChange={handleKeepPreviousChange}
              />
              <span>{labels.keepPrevious}</span>
            </label>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="motion-copy-select-compatible"
              disabled={!editable || compatibleRows.length === 0}
              onClick={() => setSelectedIds(compatibleRows.map((row) => row.id))}
            >
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
              <span>{labels.selectAll}</span>
            </Button>
          )}
        </div>
      </div>

      {remainingRows.length === 0 ? (
        <div className="ek-motion-mgr-empty">{wb.copyEmptyTargets}</div>
      ) : (
        <div className="ek-motion-mgr-checklist" data-testid="motion-copy-checklist">
          {remainingRows.map((item) => (
            <div
              key={item.id}
              className="ek-motion-mgr-checklist-row"
              data-testid={`motion-copy-target-row-${item.id}`}
            >
              <label className="ek-motion-mgr-checklist-main">
                <Checkbox
                  checked={selectedIds.includes(item.id)}
                  disabled={!editable || item.issues.length > 0 || (isPublish && !keepPrevious)}
                  data-testid={`motion-copy-target-${item.id}`}
                  onCheckedChange={(checked) => handleToggleTarget(item.id, checked)}
                />
                <span className="truncate font-medium">
                  {[item.name, item.id, item.device].filter(Boolean).join(" · ")}
                </span>
              </label>
              {item.issues.length === 0 ? (
                <Badge variant="live" data-testid={`motion-copy-status-${item.id}`}>
                  {labels.compatible}
                </Badge>
              ) : (
                <Badge variant="error" data-testid={`motion-copy-status-${item.id}`}>
                  {item.issues.map(formatIssue).join(", ")}
                </Badge>
              )}
            </div>
          ))}
        </div>
      )}

      {feedbackMessage ? (
        <p className="ek-motion-inline-alert" role="status">
          {feedbackMessage}
        </p>
      ) : null}

      <div className="ek-motion-mgr-subpanel-actions">
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>
          {labels.cancel}
        </Button>
        <Button
          type="button"
          variant="default"
          size="sm"
          data-testid="motion-copy-confirm"
          disabled={!canConfirm}
          onClick={handleConfirm}
        >
          {labels.confirm}
        </Button>
      </div>
    </section>
  );
}
