import { useEffect, useId, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, GitBranch, PackagePlus, RefreshCw } from "lucide-react";
import {
  assessMaterialAdoptNodes,
  buildMaterialVersionOverview,
  createAdoptMaterialCommand,
  createBatchAdoptMaterialCommand,
  prepareMaterialReleasePreview,
  type DeepReadonly,
  type DocumentCommand,
  type MaterialItem,
  type MaterialOverride,
  type MaterialPublisher,
  type NodeInstance,
  type prepareMaterialRelease,
} from "@ek-aiot/2d-editor-core";

import type { ReactEditorMessages } from "../../../i18n/messages";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { Checkbox, type CheckedState } from "../../ui/checkbox";
import { Input } from "../../ui/input";
import { Label } from "../../ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ui/select";
import { Separator } from "../../ui/separator";

export interface MaterialVersionEditorTabProps {
  node: DeepReadonly<NodeInstance>;
  nodes: readonly DeepReadonly<NodeInstance>[];
  materials: readonly DeepReadonly<MaterialItem>[];
  publisher?: MaterialPublisher;
  editable: boolean;
  messages: ReactEditorMessages;
  onExecuteCommand: (command: DocumentCommand) => void;
}

export function MaterialVersionEditorTab({
  node,
  nodes,
  materials,
  publisher,
  editable,
  messages,
  onExecuteCommand,
}: MaterialVersionEditorTabProps) {
  const ma = messages.motionAssets;
  const idPrefix = useId();

  const overview = useMemo(
    () => buildMaterialVersionOverview(node, nodes, materials),
    [node, nodes, materials],
  );

  const familyNodes = useMemo(() => {
    const allowed = new Set(overview.familyNodeIds);
    return nodes.filter((candidate) => allowed.has(candidate.id));
  }, [nodes, overview.familyNodeIds]);

  const canUseBatchUpgrade = familyNodes.length > 1 && overview.batchTargetOptions.length > 0;
  const hasAnyUpgradeTarget = overview.switchableOptions.length > 0 || canUseBatchUpgrade;

  const initialStartBatch = overview.switchableOptions.length === 0 && canUseBatchUpgrade;
  const [scopeMode, setScopeMode] = useState<"single" | "batch">(() =>
    initialStartBatch ? "batch" : "single",
  );
  const [selectedTargetType, setSelectedTargetType] = useState<string>(() =>
    initialStartBatch
      ? (overview.batchTargetOptions[0]?.type ?? "")
      : (overview.switchableOptions[0]?.type ?? ""),
  );
  const [selectedBatchNodeIds, setSelectedBatchNodeIds] = useState<string[]>(() => {
    if (!initialStartBatch) return [node.id];
    const target = overview.batchTargetOptions[0]?.type ?? "";
    return familyNodes
      .filter((candidate) => candidate.type !== target)
      .map((candidate) => candidate.id);
  });
  const [resetOverrides, setResetOverrides] = useState(false);
  const [relinkConfirmations, setRelinkConfirmations] = useState<Record<string, boolean>>({});

  const [releaseFamily, setReleaseFamily] = useState(overview.family);
  const [releaseVersion, setReleaseVersion] = useState("");
  const [releaseName, setReleaseName] = useState(overview.currentName);
  const [releasePreview, setReleasePreview] = useState<{
    fork: boolean;
    plan: ReturnType<typeof prepareMaterialRelease>;
  } | null>(null);
  const [releaseError, setReleaseError] = useState("");
  const [releaseSuccess, setReleaseSuccess] = useState("");

  const targetVersionOptions = useMemo(
    () => (scopeMode === "batch" ? overview.batchTargetOptions : overview.switchableOptions),
    [scopeMode, overview.batchTargetOptions, overview.switchableOptions],
  );

  const targetVersionOptionsKey = useMemo(
    () => targetVersionOptions.map((item) => item.type).join("\0"),
    [targetVersionOptions],
  );

  // Reset scope & selections only when switching target node or its material version
  useEffect(() => {
    const startBatch = overview.switchableOptions.length === 0 && canUseBatchUpgrade;
    const initialTarget = startBatch
      ? (overview.batchTargetOptions[0]?.type ?? "")
      : (overview.switchableOptions[0]?.type ?? "");
    setScopeMode(startBatch ? "batch" : "single");
    setSelectedTargetType(initialTarget);
    setSelectedBatchNodeIds(
      startBatch
        ? familyNodes
            .filter((candidate) => candidate.type !== initialTarget)
            .map((candidate) => candidate.id)
        : [node.id],
    );
    setResetOverrides(false);
    setRelinkConfirmations({});
    // Intentionally keyed on node identity/version only to avoid clobbering user batch selection
  }, [node.id, node.type]);

  // Reconcile selected target version when available options change without resetting batch state
  useEffect(() => {
    setSelectedTargetType((prev) =>
      targetVersionOptions.some((item) => item.type === prev)
        ? prev
        : (targetVersionOptions[0]?.type ?? ""),
    );
  }, [targetVersionOptionsKey, targetVersionOptions]);

  useEffect(() => {
    setReleaseFamily(overview.family);
    setReleaseVersion("");
    setReleaseName(overview.currentName);
    setReleasePreview(null);
    setReleaseError("");
    setReleaseSuccess("");
  }, [node.id, node.type, overview.family, overview.currentName]);

  useEffect(() => {
    setResetOverrides(false);
    setRelinkConfirmations({});
  }, [selectedTargetType]);

  useEffect(() => {
    setRelinkConfirmations({});
  }, [resetOverrides, scopeMode]);

  const effectiveTargetNodeIds = useMemo(
    () => (scopeMode === "single" ? [node.id] : selectedBatchNodeIds),
    [scopeMode, node.id, selectedBatchNodeIds],
  );

  const assessments = useMemo(() => {
    if (!selectedTargetType) return [];
    return assessMaterialAdoptNodes(
      nodes,
      effectiveTargetNodeIds,
      materials,
      selectedTargetType,
      resetOverrides,
    );
  }, [nodes, effectiveTargetNodeIds, materials, selectedTargetType, resetOverrides]);

  const switchableAssessments = useMemo(
    () => assessments.filter((item) => !item.alreadyTarget),
    [assessments],
  );

  const canAdopt = useMemo(() => {
    if (!editable || !selectedTargetType || switchableAssessments.length === 0) return false;
    return switchableAssessments.every(
      (item) => !item.blocked && (!item.repair || Boolean(relinkConfirmations[item.nodeId])),
    );
  }, [editable, selectedTargetType, switchableAssessments, relinkConfirmations]);

  const canPublish = Boolean(editable && publisher?.canPublish(overview.family));
  const canFork = Boolean(editable && publisher);

  function formatVersionLabel(version: string): string {
    return version || ma.versionOriginal;
  }

  function formatOverrides(overrides: readonly MaterialOverride[]): string {
    if (overrides.length === 0) return "—";
    const labels: Record<MaterialOverride, string> = {
      pivot: ma.versionOverridePivot,
      bitmapLayers: ma.versionOverrideBitmap,
      svgPart: ma.versionOverrideSvgPart,
      frameAsset: ma.versionOverrideFrame,
    };
    return overrides.map((key) => labels[key]).join(", ");
  }

  function toggleBatchNode(nodeId: string, checked: CheckedState): void {
    const include = checked === true;
    setSelectedBatchNodeIds((prev) => {
      if (include) {
        return prev.includes(nodeId) ? prev : [...prev, nodeId];
      }
      return prev.filter((id) => id !== nodeId);
    });
  }

  function handleSelectAllBatchNodes(): void {
    setSelectedBatchNodeIds(
      familyNodes
        .filter((candidate) => candidate.type !== selectedTargetType)
        .map((candidate) => candidate.id),
    );
  }

  function toggleRelinkConfirm(nodeId: string, checked: CheckedState): void {
    setRelinkConfirmations((prev) => ({
      ...prev,
      [nodeId]: checked === true,
    }));
  }

  function handleAdopt(): void {
    if (!canAdopt || !selectedTargetType) return;
    const pending = switchableAssessments;
    if (pending.length === 1) {
      const first = pending[0]!;
      const targetNode = nodes.find((item) => item.id === first.nodeId);
      if (!targetNode) return;
      onExecuteCommand(
        createAdoptMaterialCommand(
          targetNode,
          materials,
          selectedTargetType,
          first.repair,
          resetOverrides,
        ),
      );
      setResetOverrides(false);
      setRelinkConfirmations({});
      return;
    }
    onExecuteCommand(
      createBatchAdoptMaterialCommand(
        nodes,
        pending.map((item) => ({
          nodeId: item.nodeId,
          ...(item.repair ? { repair: item.repair } : {}),
        })),
        materials,
        selectedTargetType,
        resetOverrides,
      ),
    );
    setResetOverrides(false);
    setRelinkConfirmations({});
  }

  function clearReleaseTransient(): void {
    setReleasePreview(null);
    setReleaseError("");
    setReleaseSuccess("");
  }

  function handlePreviewRelease(fork: boolean): void {
    setReleaseError("");
    setReleaseSuccess("");
    const result = prepareMaterialReleasePreview(nodes, node, materials, publisher, {
      family: releaseFamily,
      version: releaseVersion,
      name: releaseName,
      fork,
    });
    if (!result.ok) {
      setReleasePreview(null);
      setReleaseError(ma.versionReleaseError);
      return;
    }
    setReleasePreview({ fork, plan: result.plan });
  }

  function handleConfirmRelease(): void {
    if (!editable || !publisher || !releasePreview) return;
    const { plan } = releasePreview;
    const ok = plan.publish(publisher);
    if (!ok) {
      setReleaseError(ma.versionReleaseError);
      return;
    }
    const publishedType = plan.type;
    setReleasePreview(null);
    setReleaseError("");
    setReleaseVersion("");
    setReleaseSuccess(ma.versionReleaseSuccess.replace("{type}", publishedType));
  }

  return (
    <div className="flex flex-col gap-3" data-testid="material-version-editor-tab">
      <div className="ek-asset-version-summary" data-testid="version-overview-summary">
        <div className="ek-asset-version-kv">
          <span className="ek-asset-hint">{ma.versionFamilyLabel}</span>
          <span className="font-semibold break-all">{overview.family}</span>
        </div>
        <div className="ek-asset-version-kv">
          <span className="ek-asset-hint">{ma.versionCurrentLabel}</span>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold tabular-nums">
              {formatVersionLabel(overview.currentVersion)}
            </span>
            {overview.currentMaterialMissing ? (
              <Badge variant="error">{ma.versionCurrentMissing}</Badge>
            ) : overview.isUpToDate ? (
              <Badge variant="live">{ma.versionUpToDate}</Badge>
            ) : (
              <Badge variant="pending">{ma.versionUpdateAvailable}</Badge>
            )}
          </div>
        </div>
        <div className="ek-asset-version-kv">
          <span className="ek-asset-hint">{ma.versionLatestLabel}</span>
          <span className="font-semibold tabular-nums">
            {overview.latestOption ? formatVersionLabel(overview.latestOption.version) : "—"}
          </span>
        </div>
      </div>

      <p className="ek-asset-hint">{ma.versionAdrHint}</p>

      {/* Section 1: Version Diff & Upgrade / Restore */}
      <section className="ek-asset-card" data-testid="version-upgrade-section">
        <div className="ek-asset-card-head">
          <h3 className="ek-asset-card-title">
            <GitBranch className="size-3.5" aria-hidden="true" />
            <span>{ma.versionUpgradeTitle}</span>
          </h3>
        </div>

        {!hasAnyUpgradeTarget ? (
          <p className="ek-asset-hint">{ma.versionNoOtherVersions}</p>
        ) : (
          <>
            <div className="ek-asset-field-grid">
              <div className="ek-asset-field ek-asset-field--full">
                <Label>{ma.versionTargetLabel}</Label>
                <Select
                  value={selectedTargetType}
                  disabled={!editable || targetVersionOptions.length === 0}
                  onValueChange={setSelectedTargetType}
                >
                  <SelectTrigger
                    size="sm"
                    name="versionTarget"
                    data-testid="version-target-select"
                    aria-label={ma.versionTargetLabel}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {targetVersionOptions.map((option) => (
                      <SelectItem key={option.type} value={option.type}>
                        {option.name} · {formatVersionLabel(option.version)}
                        {option.isLatest ? ` (${ma.versionLatestTag})` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {familyNodes.length > 1 ? (
                <div className="ek-asset-field ek-asset-field--full">
                  <Label>{ma.versionScopeLabel}</Label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant={scopeMode === "single" ? "default" : "outline"}
                      disabled={overview.switchableOptions.length === 0}
                      data-testid="version-scope-single"
                      onClick={() => setScopeMode("single")}
                    >
                      {ma.versionScopeSingle}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={scopeMode === "batch" ? "default" : "outline"}
                      disabled={overview.batchTargetOptions.length === 0}
                      data-testid="version-scope-batch"
                      onClick={() => setScopeMode("batch")}
                    >
                      {ma.versionScopeBatch.replace("{count}", String(familyNodes.length))}
                    </Button>
                    {scopeMode === "batch" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        data-testid="version-select-all"
                        onClick={handleSelectAllBatchNodes}
                      >
                        {ma.versionSelectAll}
                      </Button>
                    ) : null}
                  </div>

                  {scopeMode === "batch" ? (
                    <div
                      className="ek-asset-version-instance-list mt-1"
                      data-testid="version-batch-list"
                    >
                      {familyNodes.map((candidate) => (
                        <label
                          key={candidate.id}
                          className="flex items-center justify-between gap-2 text-xs cursor-pointer py-0.5"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <Checkbox
                              checked={selectedBatchNodeIds.includes(candidate.id)}
                              disabled={!editable || candidate.type === selectedTargetType}
                              data-testid={`version-instance-checkbox-${candidate.id}`}
                              onCheckedChange={(checked) => toggleBatchNode(candidate.id, checked)}
                            />
                            <span className="truncate font-medium">
                              {candidate.name || candidate.id}
                            </span>
                            {candidate.id === node.id ? (
                              <Badge variant="secondary">{ma.versionCurrentTag}</Badge>
                            ) : null}
                          </span>
                          {candidate.type === selectedTargetType ? (
                            <Badge variant="live" className="shrink-0">
                              {ma.versionAlreadyTarget}
                            </Badge>
                          ) : null}
                        </label>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div className="ek-asset-field ek-asset-field--full">
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                  <Checkbox
                    checked={resetOverrides}
                    disabled={!editable}
                    data-testid="version-reset-overrides"
                    onCheckedChange={(checked) => setResetOverrides(checked === true)}
                  />
                  <span>{ma.versionResetOverrides}</span>
                </label>
              </div>
            </div>

            {switchableAssessments.length > 0 ? (
              <div className="flex flex-col gap-2" data-testid="version-diff-panel">
                {switchableAssessments.map((item) => (
                  <div
                    key={item.nodeId}
                    className="ek-asset-version-instance-row"
                    data-testid={`version-diff-item-${item.nodeId}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold truncate">{item.nodeName || item.nodeId}</span>
                      <Badge variant="outline" className="tabular-nums">
                        {formatVersionLabel(item.currentVersion)}
                      </Badge>
                    </div>

                    <div className="ek-asset-version-diff-grid text-[11px]">
                      <div>
                        <span className="ek-asset-hint">{ma.versionDiffAdded}: </span>
                        <span>{item.added.join(", ") || "—"}</span>
                      </div>
                      <div>
                        <span className="ek-asset-hint">{ma.versionDiffRemoved}: </span>
                        <span>{item.removed.join(", ") || "—"}</span>
                      </div>
                      <div>
                        <span className="ek-asset-hint">{ma.versionDiffRenamed}: </span>
                        <span>{item.renamed.join(", ") || "—"}</span>
                      </div>
                      <div>
                        <span className="ek-asset-hint">{ma.versionDiffOverrides}: </span>
                        <span>{formatOverrides(item.overrides)}</span>
                      </div>
                    </div>

                    {item.blocked ? (
                      <div className="ek-asset-alert ek-asset-alert--error" role="alert">
                        <AlertCircle className="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{ma.versionBlocked}</span>
                      </div>
                    ) : item.repair ? (
                      <label className="ek-asset-alert ek-asset-alert--warning items-center cursor-pointer">
                        <Checkbox
                          checked={Boolean(relinkConfirmations[item.nodeId])}
                          disabled={!editable}
                          data-testid={`version-relink-confirm-${item.nodeId}`}
                          onCheckedChange={(checked) => toggleRelinkConfirm(item.nodeId, checked)}
                        />
                        <span>
                          {ma.versionConfirmRelink
                            .replace("{node}", item.nodeName || item.nodeId)
                            .replace("{partId}", item.repair)}
                        </span>
                      </label>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}

            <div className="flex justify-end pt-1">
              <Button
                type="button"
                size="sm"
                name="versionAdopt"
                data-testid="version-adopt-btn"
                disabled={!canAdopt}
                onClick={handleAdopt}
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
                <span>
                  {switchableAssessments.length > 1
                    ? ma.versionApplyBatch.replace("{count}", String(switchableAssessments.length))
                    : ma.versionApplySwitch}
                </span>
              </Button>
            </div>
          </>
        )}
      </section>

      <Separator />

      {/* Section 2: Publish New Version / Save as New Material */}
      <section className="ek-asset-card" data-testid="version-release-section">
        <div className="ek-asset-card-head">
          <h3 className="ek-asset-card-title">
            <PackagePlus className="size-3.5" aria-hidden="true" />
            <span>{ma.versionReleaseTitle}</span>
          </h3>
        </div>

        {overview.currentMaterialMissing ? (
          <div className="ek-asset-alert ek-asset-alert--error" role="alert">
            <AlertCircle className="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{ma.versionCurrentMissing}</span>
          </div>
        ) : (
          <>
            <div className="ek-asset-field-grid ek-asset-field-grid--3">
              <div className="ek-asset-field">
                <Label htmlFor={`${idPrefix}-family`}>{ma.versionMaterialId}</Label>
                <Input
                  id={`${idPrefix}-family`}
                  size="sm"
                  data-testid="version-release-family"
                  value={releaseFamily}
                  disabled={!editable}
                  onChange={(event) => {
                    setReleaseFamily(event.target.value);
                    clearReleaseTransient();
                  }}
                />
              </div>
              <div className="ek-asset-field">
                <Label htmlFor={`${idPrefix}-tag`}>{ma.versionReleaseTag}</Label>
                <Input
                  id={`${idPrefix}-tag`}
                  size="sm"
                  data-testid="version-release-tag"
                  value={releaseVersion}
                  disabled={!editable}
                  onChange={(event) => {
                    setReleaseVersion(event.target.value);
                    clearReleaseTransient();
                  }}
                />
              </div>
              <div className="ek-asset-field">
                <Label htmlFor={`${idPrefix}-name`}>{ma.versionReleaseName}</Label>
                <Input
                  id={`${idPrefix}-name`}
                  size="sm"
                  data-testid="version-release-name"
                  value={releaseName}
                  disabled={!editable}
                  onChange={(event) => {
                    setReleaseName(event.target.value);
                    clearReleaseTransient();
                  }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                name="versionPublish"
                data-testid="version-preview-publish"
                disabled={!canPublish}
                onClick={() => handlePreviewRelease(false)}
              >
                {ma.versionPreviewPublish}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                name="versionSave"
                data-testid="version-preview-save"
                disabled={!canFork}
                onClick={() => handlePreviewRelease(true)}
              >
                {ma.versionSaveAsNew}
              </Button>
            </div>

            {releaseError ? (
              <div
                role="alert"
                className="ek-asset-alert ek-asset-alert--error"
                data-testid="version-release-error"
              >
                <AlertCircle className="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{releaseError}</span>
              </div>
            ) : null}

            {releaseSuccess ? (
              <div
                role="status"
                className="ek-asset-alert ek-asset-alert--success"
                data-testid="version-release-success"
              >
                <CheckCircle2 className="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{releaseSuccess}</span>
              </div>
            ) : null}

            {releasePreview ? (
              <div
                className="ek-asset-alert ek-asset-alert--warning flex-col gap-2"
                data-testid="version-release-preview"
              >
                <div className="break-all font-medium">
                  {ma.versionAffectedSummary
                    .replace("{type}", releasePreview.plan.type)
                    .replace("{count}", String(releasePreview.plan.affected.length))}
                  {releasePreview.plan.affected.length > 0 ? (
                    <span> ({releasePreview.plan.affected.join(", ")})</span>
                  ) : null}
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    name="versionConfirm"
                    data-testid="version-confirm-release"
                    disabled={!editable}
                    onClick={handleConfirmRelease}
                  >
                    {releasePreview.fork ? ma.versionConfirmSave : ma.versionConfirmPublish}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setReleasePreview(null)}
                  >
                    {ma.importCancel}
                  </Button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}
