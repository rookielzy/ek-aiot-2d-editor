import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Activity, AlertCircle, AlertTriangle, Package, Sparkles } from "lucide-react";
import {
  createDefaultMotionRule,
  getNodeDeviceBinding,
  mountBitmapEditor,
  mountSvgPartEditor,
  mountVersionEditor,
  projectNodeMotionSummary,
  resolvePartMaterial,
  type DeepReadonly,
  type MaterialItem,
  type MotionReport,
  type MotionRequest,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import { useEditorController, useEditorSnapshot } from "../../../hooks/useEditorController";
import type { ReactEditorMessages } from "../../../i18n/messages";
import { useMotionNavigation } from "../../../motionNavigation";
import { CanvasSettingsNavigationContext } from "../../canvasSettingsNavigation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../../ui/dialog";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../../ui/tooltip";
import { MotionPicker } from "../MotionPicker";
import { MotionRuleCard } from "./MotionRuleCard";
import { StyleRulesGroupCard } from "./StyleRulesGroupCard";
import { BodyTransformRuleEditor } from "./editors/BodyTransformRuleEditor";
import { CustomEffectRuleEditor } from "./editors/CustomEffectRuleEditor";
import { EmphasisRuleEditor } from "./editors/EmphasisRuleEditor";
import { MechanicalRuleEditor } from "./editors/MechanicalRuleEditor";
import { MotionEventRuleEditor } from "./editors/MotionEventRuleEditor";
import { PathTraceRuleEditor } from "./editors/PathTraceRuleEditor";
import { PathTravelRuleEditor } from "./editors/PathTravelRuleEditor";
import { PipeFlowRuleEditor } from "./editors/PipeFlowRuleEditor";
import { RangeFillRuleEditor } from "./editors/RangeFillRuleEditor";
import { RotationRuleEditor } from "./editors/RotationRuleEditor";
import { StyleRuleEditor } from "./editors/StyleRuleEditor";
import {
  applyDefaultMotionRuleToStore,
  buildIsolatedRulePreview,
  deleteMotionRuleInStore,
  hasMaterialMotionAssets,
  parseMotionRuleId,
  reorderStyleRules,
  toggleMotionRuleInStore,
  type MotionPreviewRate,
  type MotionRuleDetailMeta,
} from "./motionUiHelpers";

export interface NodeMotionPanelProps {
  node: DeepReadonly<NodeInstance>;
  editable: boolean;
  request?: MotionRequest;
  messages: ReactEditorMessages;
  onBind: () => void;
  onRequestConsumed?: () => void;
}

export function NodeMotionPanel({
  node,
  editable,
  request,
  messages,
  onBind,
  onRequestConsumed,
}: NodeMotionPanelProps) {
  const controller = useEditorController();
  const snapshot = useEditorSnapshot();
  const nav = useMotionNavigation();
  const canvasNav = useContext(CanvasSettingsNavigationContext);

  const locale = nav?.locale ?? (nav?.english ? "en-US" : "zh-CN");
  const mp = messages.motionPanel;

  const [activeRuleId, setActiveRuleId] = useState<string | null>(null);
  const [activeFocusField, setActiveFocusField] = useState<string | undefined>(undefined);
  const [previewRate, setPreviewRate] = useState<MotionPreviewRate>(1);
  const [sampleText, setSampleText] = useState("");
  const [assetsDialogOpen, setAssetsDialogOpen] = useState(false);

  const sourceMaterial = useMemo(
    () => snapshot.materials.find((material) => material.type === node.type),
    [snapshot.materials, node.type],
  );
  const resolvedMaterial = useMemo(
    () => resolvePartMaterial(node, sourceMaterial, snapshot.materials),
    [node, sourceMaterial, snapshot.materials],
  );

  // Sample runtime motion diagnostics for the node
  const [runtimeReport, setRuntimeReport] = useState<MotionReport | undefined>(undefined);
  const hasMotionOrGeometry = Boolean(node.motion || node.geometryData);
  const inspectMotionFn = nav?.inspectMotion;
  const diagnosticsRevision = nav?.diagnosticsRevision;

  useEffect(() => {
    void snapshot.documentRevision;
    void diagnosticsRevision;
    if (!inspectMotionFn || !hasMotionOrGeometry) {
      setRuntimeReport(undefined);
      return;
    }
    let lastKey = "";
    const sample = () => {
      const next = inspectMotionFn(node.id);
      const key = next ? JSON.stringify(next) : "";
      if (key !== lastKey) {
        lastKey = key;
        setRuntimeReport(next);
      }
    };
    sample();
    const timer = setInterval(sample, 250);
    return () => clearInterval(timer);
  }, [
    inspectMotionFn,
    hasMotionOrGeometry,
    node.id,
    snapshot.documentRevision,
    diagnosticsRevision,
  ]);

  const summary = useMemo(
    () =>
      projectNodeMotionSummary(node, {
        document: snapshot.document,
        materials: snapshot.materials,
        report: runtimeReport,
        locale,
      }),
    [node, snapshot.document, snapshot.materials, runtimeReport, locale],
  );

  const hasDeviceBinding = Boolean(getNodeDeviceBinding(snapshot.document, node.id));
  const canInspectDiagnostics = Boolean(
    nav?.inspect && (node.motion?.rotation || (node.motion?.styles?.length ?? 0) > 0),
  );
  const hasMaterialAssets = useMemo(
    () => hasMaterialMotionAssets(node, snapshot.materials),
    [node, snapshot.materials],
  );

  const activePreviewRuleId =
    nav?.isolatedPreview && nav.isolatedPreview.nodeId === node.id
      ? nav.isolatedPreview.ruleId
      : null;

  const navRef = useRef(nav);
  navRef.current = nav;

  const stopIsolatedPreview = useCallback((): void => {
    const currentNav = navRef.current;
    if (currentNav?.isolatedPreview?.nodeId === node.id) {
      currentNav.setIsolatedPreview?.(null);
    }
  }, [node.id]);

  const activeDetail = useMemo<MotionRuleDetailMeta | null>(() => {
    if (!activeRuleId) return null;
    const parsed = parseMotionRuleId(activeRuleId);
    if (!parsed) return null;

    if (parsed.kind === "styles") {
      const match = summary.styleGroup?.rules.find((rule) => rule.id === activeRuleId);
      if (!match) return null;
      return {
        id: match.id,
        slot: "styles",
        title: match.title,
        status: match.status,
        statusReasonCode: match.statusReasonCode,
        statusReason: match.statusReason,
        enabled: match.enabled,
        supportsToggle: match.supportsToggle,
        canToggle: match.canToggle,
        canPreview: match.canPreview,
        advancedCount: match.advancedCount,
        styleRuleId: match.ruleId,
      };
    }

    const item = summary.items.find((entry) => entry.id === activeRuleId);
    if (!item) return null;
    return {
      id: item.id,
      slot: item.slot,
      subKind: item.subKind,
      title: item.title,
      status: item.status,
      statusReasonCode: item.statusReasonCode,
      statusReason: item.statusReason,
      enabled: item.enabled,
      supportsToggle: item.supportsToggle,
      canToggle: item.canToggle,
      canPreview: item.canPreview,
      advancedCount: item.advancedCount,
      transformIndex: item.slot === "transform" ? item.ruleIndex : undefined,
      eventRuleId: item.slot === "events" ? item.ruleId : undefined,
    };
  }, [activeRuleId, summary]);

  const diagnosticBar = useMemo<{
    severity: "error" | "warning";
    message: string;
    actionKind: "inspect" | "purpose" | "bind" | null;
  } | null>(() => {
    const health = summary.health;
    if (health.hasError) {
      return {
        severity: "error",
        message: mp.diagnosticsErrorTitle.replace("{count}", String(health.counts.error)),
        actionKind: canInspectDiagnostics ? "inspect" : null,
      };
    }
    if (health.hasPending) {
      return {
        severity: "warning",
        message: mp.diagnosticsPendingTitle.replace("{count}", String(health.counts.pending)),
        actionKind: canInspectDiagnostics ? "inspect" : health.missingDeviceBinding ? "bind" : null,
      };
    }
    if (health.illustrationBlockedByPurpose) {
      return {
        severity: "warning",
        message: mp.diagnosticsBlockedTitle,
        actionKind: "purpose",
      };
    }
    return null;
  }, [summary.health, mp, canInspectDiagnostics]);

  const showUnboundGuidance = useMemo(() => {
    if (!activeDetail || activeDetail.status !== "pending" || hasDeviceBinding) return false;
    return summary.health.guidance.some(
      (item) => item.code === "missing_device_binding" && item.ruleIds.includes(activeDetail.id),
    );
  }, [activeDetail, hasDeviceBinding, summary.health.guidance]);

  // Reset drill-down and preview when switching selected node
  const prevNodeIdRef = useRef(node.id);
  useEffect(() => {
    if (prevNodeIdRef.current !== node.id) {
      prevNodeIdRef.current = node.id;
      stopIsolatedPreview();
      setActiveRuleId(null);
      setActiveFocusField(undefined);
      setPreviewRate(1);
      setSampleText("");
      setAssetsDialogOpen(false);
    }
  }, [node.id, stopIsolatedPreview]);

  // If the active rule was deleted (or undone via Ctrl+Z), return cleanly to the list
  useEffect(() => {
    if (activeRuleId && !activeDetail) {
      stopIsolatedPreview();
      setActiveRuleId(null);
      setActiveFocusField(undefined);
    }
  }, [activeRuleId, activeDetail, stopIsolatedPreview]);

  // Stop isolated preview if canvas purpose or rule changes make the active preview rule non-previewable
  useEffect(() => {
    if (!activePreviewRuleId) return;
    const parsed = parseMotionRuleId(activePreviewRuleId);
    if (!parsed) {
      stopIsolatedPreview();
      return;
    }
    const stillPreviewable =
      parsed.kind === "styles"
        ? Boolean(
            summary.styleGroup?.rules.some(
              (rule) => rule.id === activePreviewRuleId && rule.canPreview,
            ),
          )
        : Boolean(summary.items.some((item) => item.id === activePreviewRuleId && item.canPreview));
    if (!stillPreviewable) stopIsolatedPreview();
  }, [summary, activePreviewRuleId, stopIsolatedPreview]);

  // Stop isolated preview when leaving edit mode
  useEffect(() => {
    if (!editable) {
      stopIsolatedPreview();
      setAssetsDialogOpen(false);
    }
  }, [editable, stopIsolatedPreview]);

  // When an external "add motion" request arrives while inside a rule detail view, return to list so MotionPicker opens
  useEffect(() => {
    if (request && !request.locate && editable && request.nodeId === node.id) {
      if (activeRuleId !== null) {
        stopIsolatedPreview();
        setActiveRuleId(null);
      }
    }
  }, [request, editable, node.id, activeRuleId, stopIsolatedPreview]);

  // Support deep-link drill-down from diagnostics locateRule / locateInput
  const targetRuleId = nav?.targetRuleId;
  const targetFocusField = nav?.targetFocusField;
  const clearTargetNavigation = nav?.clearTargetNavigation;
  useEffect(() => {
    if (!targetRuleId) return;
    setActiveRuleId(targetRuleId);
    setActiveFocusField(targetFocusField);
    clearTargetNavigation?.();
  }, [targetRuleId, targetFocusField, clearTargetNavigation]);

  // Clear isolated preview and reset sample input on any rule transition (matching Vue watch(activeRuleId))
  const prevActiveRuleIdRef = useRef<string | null>(activeRuleId);
  useEffect(() => {
    if (prevActiveRuleIdRef.current !== activeRuleId) {
      prevActiveRuleIdRef.current = activeRuleId;
      stopIsolatedPreview();
      setSampleText("");
    }
  }, [activeRuleId, stopIsolatedPreview]);

  // Clean up isolated preview on unmount
  useEffect(() => {
    return () => {
      stopIsolatedPreview();
    };
  }, [stopIsolatedPreview]);

  function openRule(ruleId: string): void {
    stopIsolatedPreview();
    setSampleText("");
    setActiveFocusField(undefined);
    setActiveRuleId(ruleId);
  }

  function goBackToList(): void {
    stopIsolatedPreview();
    setSampleText("");
    setActiveFocusField(undefined);
    setActiveRuleId(null);
  }

  function handleToggleRule(ruleId: string, enabled: boolean): void {
    if (!editable) return;
    toggleMotionRuleInStore(controller.actions, node, ruleId, enabled);
  }

  function handleDeleteRule(ruleId: string): void {
    if (!editable) return;
    if (activePreviewRuleId === ruleId) stopIsolatedPreview();
    deleteMotionRuleInStore(controller.actions, node, ruleId);
    if (activeRuleId === ruleId) setActiveRuleId(null);
  }

  function handleStyleReorder(fromIndex: number, toIndex: number): void {
    if (!editable || !node.motion?.styles || !summary.styleGroup) return;
    stopIsolatedPreview();
    const displayedIds = summary.styleGroup.rules.map((rule) => rule.ruleId);
    const reordered = reorderStyleRules(node.motion.styles, displayedIds, fromIndex, toIndex);
    if (reordered) controller.actions.setStyleRules(node.id, reordered);
  }

  function handleAddStyleRule(): void {
    if (!editable) return;
    const created = createDefaultMotionRule("styles", {
      node,
      document: snapshot.document,
      materials: snapshot.materials,
      material: resolvedMaterial,
      locale,
    });
    if (!created) return;
    applyDefaultMotionRuleToStore(controller.actions, node.id, created);
    openRule(created.targetRuleId);
  }

  function startOrUpdateIsolatedPreview(
    ruleId: string,
    overrides?: { rate?: MotionPreviewRate; sampleText?: string },
  ): void {
    if (!editable || !nav?.setIsolatedPreview) return;
    const preview = buildIsolatedRulePreview(node, ruleId, {
      rate: overrides?.rate ?? previewRate,
      sampleText: overrides?.sampleText ?? sampleText,
    });
    if (!preview) return;
    nav.setIsolatedPreview({
      nodeId: node.id,
      ruleId,
      preview,
    });
  }

  function handleTogglePreview(ruleId: string): void {
    if (!editable) return;
    if (activePreviewRuleId === ruleId) {
      stopIsolatedPreview();
      return;
    }
    startOrUpdateIsolatedPreview(ruleId);
  }

  function handlePreviewRateChange(rate: MotionPreviewRate): void {
    setPreviewRate(rate);
    if (
      activeDetail &&
      activeDetail.slot !== "rotation" &&
      activePreviewRuleId === activeDetail.id
    ) {
      startOrUpdateIsolatedPreview(activeDetail.id, { rate });
    }
  }

  function handleSampleTextChange(value: string): void {
    setSampleText(value);
    if (
      activeDetail &&
      activeDetail.slot !== "rotation" &&
      activePreviewRuleId === activeDetail.id
    ) {
      startOrUpdateIsolatedPreview(activeDetail.id, { sampleText: value });
    }
  }

  function handleDiagnosticAction(): void {
    if (!diagnosticBar?.actionKind) return;
    if (diagnosticBar.actionKind === "inspect") {
      nav?.inspect?.(node.id);
    } else if (diagnosticBar.actionKind === "purpose") {
      canvasNav?.openCanvasSettings();
    } else if (diagnosticBar.actionKind === "bind") {
      onBind();
    }
  }

  // Temporary bridge for material asset editors inside secondary Dialog (replaced by Ticket 11)
  const [versionAssetRoot, setVersionAssetRoot] = useState<HTMLDivElement | null>(null);
  const [bitmapAssetRoot, setBitmapAssetRoot] = useState<HTMLDivElement | null>(null);
  const [partAssetRoot, setPartAssetRoot] = useState<HTMLDivElement | null>(null);
  const english = locale === "en-US";

  useEffect(() => {
    if (!assetsDialogOpen || !versionAssetRoot) return;
    return mountVersionEditor(
      versionAssetRoot,
      english,
      node,
      snapshot.document.nodes,
      snapshot.materials,
      nav?.publisher,
      (command) => {
        if (editable) controller.actions.execute(command);
      },
    );
  }, [
    assetsDialogOpen,
    versionAssetRoot,
    english,
    node,
    snapshot.document.nodes,
    snapshot.materials,
    nav?.publisher,
    editable,
    controller.actions,
  ]);

  useEffect(() => {
    if (!assetsDialogOpen || !bitmapAssetRoot) return;
    return mountBitmapEditor(
      bitmapAssetRoot,
      english,
      node,
      snapshot.materials,
      (layers) => {
        if (editable) controller.actions.setBitmapLayers(node.id, layers);
      },
      (asset) => {
        if (editable) controller.actions.setFrameAsset(node.id, asset);
      },
    );
  }, [
    assetsDialogOpen,
    bitmapAssetRoot,
    english,
    node,
    snapshot.materials,
    editable,
    controller.actions,
  ]);

  useEffect(() => {
    if (!assetsDialogOpen || !partAssetRoot || resolvedMaterial?.impeller) return;
    return mountSvgPartEditor(
      partAssetRoot,
      english,
      node,
      sourceMaterial as MaterialItem | undefined,
      (part) => {
        if (editable) controller.actions.setSvgPart(node.id, part);
      },
    );
  }, [
    assetsDialogOpen,
    partAssetRoot,
    resolvedMaterial?.impeller,
    english,
    node,
    sourceMaterial,
    editable,
    controller.actions,
  ]);

  function renderDetailEditor() {
    if (!activeDetail) return null;
    const sharedProps = {
      node,
      detail: activeDetail,
      editable,
      previewing: activePreviewRuleId === activeDetail.id,
      previewRate,
      focusField: activeFocusField,
      messages,
      onBack: goBackToList,
      onToggle: (enabled: boolean) => handleToggleRule(activeDetail.id, enabled),
      onDelete: () => handleDeleteRule(activeDetail.id),
      onBindDevice: onBind,
      onPreviewRateChange: handlePreviewRateChange,
      onFocusFieldHandled: () => setActiveFocusField(undefined),
    };

    switch (activeDetail.slot) {
      case "rotation":
        return (
          <RotationRuleEditor
            key={`rotation:${node.id}`}
            {...sharedProps}
            showUnboundGuidance={showUnboundGuidance}
          />
        );
      case "styles":
        return activeDetail.styleRuleId ? (
          <StyleRuleEditor
            key={activeDetail.id}
            {...sharedProps}
            styleRuleId={activeDetail.styleRuleId}
            showUnboundGuidance={showUnboundGuidance}
            sampleText={sampleText}
            onTogglePreview={() => handleTogglePreview(activeDetail.id)}
            onSampleTextChange={handleSampleTextChange}
          />
        ) : null;
      case "rangeFill":
        return (
          <RangeFillRuleEditor
            key={`rangeFill:${node.id}`}
            {...sharedProps}
            showUnboundGuidance={showUnboundGuidance}
            sampleText={sampleText}
            onTogglePreview={() => handleTogglePreview(activeDetail.id)}
            onSampleTextChange={handleSampleTextChange}
          />
        );
      case "mechanical":
        return (
          <MechanicalRuleEditor
            key={`mechanical:${node.id}`}
            {...sharedProps}
            showUnboundGuidance={showUnboundGuidance}
            onTogglePreview={() => handleTogglePreview(activeDetail.id)}
          />
        );
      case "transform":
        return activeDetail.transformIndex !== undefined ? (
          <BodyTransformRuleEditor
            key={activeDetail.id}
            {...sharedProps}
            transformIndex={activeDetail.transformIndex}
            onTogglePreview={() => handleTogglePreview(activeDetail.id)}
          />
        ) : null;
      case "emphasis":
        return (
          <EmphasisRuleEditor
            key={`emphasis:${node.id}`}
            {...sharedProps}
            onTogglePreview={() => handleTogglePreview(activeDetail.id)}
          />
        );
      case "trace":
        return (
          <PathTraceRuleEditor
            key={`trace:${node.id}`}
            {...sharedProps}
            onTogglePreview={() => handleTogglePreview(activeDetail.id)}
          />
        );
      case "flow":
        return (
          <PipeFlowRuleEditor
            key={`flow:${node.id}`}
            {...sharedProps}
            onTogglePreview={() => handleTogglePreview(activeDetail.id)}
          />
        );
      case "travel":
        return (
          <PathTravelRuleEditor
            key={`travel:${node.id}`}
            {...sharedProps}
            showUnboundGuidance={showUnboundGuidance}
            onTogglePreview={() => handleTogglePreview(activeDetail.id)}
          />
        );
      case "events":
        return activeDetail.eventRuleId ? (
          <MotionEventRuleEditor
            key={activeDetail.id}
            {...sharedProps}
            eventRuleId={activeDetail.eventRuleId}
            onTogglePreview={() => handleTogglePreview(activeDetail.id)}
          />
        ) : null;
      case "custom":
        return (
          <CustomEffectRuleEditor
            key={`custom:${node.id}`}
            {...sharedProps}
            onTogglePreview={() => handleTogglePreview(activeDetail.id)}
          />
        );
    }
  }

  return (
    <TooltipProvider delayDuration={300}>
      <div className="ek-motion-panel" data-testid="node-motion-panel">
        {activeDetail ? (
          renderDetailEditor()
        ) : (
          <>
            {/* Diagnostics / Issues Compact Status Bar */}
            {diagnosticBar ? (
              <div
                className={`ek-motion-diag-bar ${
                  diagnosticBar.severity === "error"
                    ? "ek-motion-diag-bar--error"
                    : "ek-motion-diag-bar--warning"
                }`}
                role="status"
                data-testid="motion-diagnostics-bar"
              >
                <div className="ek-motion-diag-bar-main">
                  {diagnosticBar.severity === "error" ? (
                    <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
                  ) : (
                    <AlertTriangle size={14} className="shrink-0" aria-hidden="true" />
                  )}
                  <span className="ek-motion-diag-bar-text">{diagnosticBar.message}</span>
                </div>
                {diagnosticBar.actionKind ? (
                  <button
                    type="button"
                    className="ek-motion-diag-bar-btn"
                    name={diagnosticBar.actionKind === "inspect" ? "inspectRule" : undefined}
                    data-testid={
                      diagnosticBar.actionKind === "inspect"
                        ? "motion-diagnostics-inspect"
                        : diagnosticBar.actionKind === "purpose"
                          ? "motion-diagnostics-purpose"
                          : "motion-diagnostics-bind"
                    }
                    onClick={handleDiagnosticAction}
                  >
                    {diagnosticBar.actionKind === "inspect"
                      ? mp.inspectDiagnostics
                      : diagnosticBar.actionKind === "purpose"
                        ? mp.openCanvasPurpose
                        : mp.goBindDevice}
                  </button>
                ) : null}
              </div>
            ) : null}

            {/* Empty State (no form wall!) */}
            {!summary.hasMotion ? (
              <section className="ek-motion-empty" data-testid="motion-empty-state">
                <span className="ek-motion-empty-icon" aria-hidden="true">
                  <Sparkles size={18} />
                </span>
                <div className="ek-motion-empty-title">{mp.emptyTitle}</div>
                <p className="ek-motion-empty-desc">{mp.emptyDescription}</p>
                <MotionPicker
                  key={`picker-empty-${node.id}`}
                  node={node}
                  editable={editable}
                  request={request}
                  variant="primary"
                  messages={messages}
                  onSelectRule={openRule}
                  onRequestConsumed={onRequestConsumed}
                />
              </section>
            ) : (
              <>
                <div className="ek-motion-list-header">
                  <div className="ek-motion-list-heading">
                    <span>{mp.rulesHeading}</span>
                    <span className="tabular-nums">· {summary.totalCount}</span>
                  </div>
                  <div className="ek-motion-list-actions">
                    {canInspectDiagnostics && !diagnosticBar ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            className="ek-motion-icon-btn"
                            name="inspectRule"
                            data-testid="motion-header-inspect"
                            aria-label={mp.inspectDiagnostics}
                            onClick={() => nav?.inspect?.(node.id)}
                          >
                            <Activity size={14} aria-hidden="true" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent>{mp.inspectDiagnostics}</TooltipContent>
                      </Tooltip>
                    ) : null}

                    <MotionPicker
                      key={`picker-list-${node.id}`}
                      node={node}
                      editable={editable}
                      request={request}
                      variant="compact"
                      messages={messages}
                      onSelectRule={openRule}
                      onRequestConsumed={onRequestConsumed}
                    />
                  </div>
                </div>

                <div className="ek-motion-rule-list" data-testid="motion-rules-list">
                  {summary.entries.map((entry) =>
                    entry.entryType === "style-group" ? (
                      <StyleRulesGroupCard
                        key={entry.id}
                        group={entry}
                        editable={editable}
                        previewingRuleId={activePreviewRuleId}
                        messages={messages}
                        onOpenRule={openRule}
                        onReorder={handleStyleReorder}
                        onSoloPreview={handleTogglePreview}
                        onAddRule={handleAddStyleRule}
                      />
                    ) : (
                      <MotionRuleCard
                        key={entry.id}
                        item={entry}
                        editable={editable}
                        previewing={activePreviewRuleId === entry.id}
                        messages={messages}
                        onOpen={openRule}
                        onToggle={handleToggleRule}
                        onPreview={handleTogglePreview}
                        onDelete={handleDeleteRule}
                      />
                    ),
                  )}
                </div>
              </>
            )}

            {/* Discreet Secondary Material Resources Entry (Ticket 11 replaces dialog contents) */}
            {hasMaterialAssets ? (
              <footer className="ek-motion-assets-footer">
                <button
                  type="button"
                  className="ek-motion-assets-trigger"
                  disabled={!editable}
                  data-testid="motion-material-assets-trigger"
                  onClick={() => setAssetsDialogOpen(true)}
                >
                  <Package size={13} aria-hidden="true" />
                  <span>{mp.materialAssetsTrigger}</span>
                </button>

                <Dialog open={assetsDialogOpen} onOpenChange={setAssetsDialogOpen}>
                  <DialogContent
                    data-testid="motion-material-assets-dialog"
                    closeLabel={messages.dataSources.cancel}
                  >
                    <DialogHeader>
                      <DialogTitle>{mp.materialAssetsTitle}</DialogTitle>
                      <DialogDescription>{mp.materialAssetsDescription}</DialogDescription>
                    </DialogHeader>
                    <div className="flex flex-col gap-2">
                      <div ref={setVersionAssetRoot} className="ek-svg-import break-all" />
                      <div ref={setBitmapAssetRoot} className="ek-svg-import" />
                      {!resolvedMaterial?.impeller ? (
                        <div ref={setPartAssetRoot} className="ek-svg-import" />
                      ) : null}
                    </div>
                  </DialogContent>
                </Dialog>
              </footer>
            ) : null}
          </>
        )}
      </div>
    </TooltipProvider>
  );
}
