import { useMemo, useState } from "react";
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Link2,
  Play,
  SlidersHorizontal,
} from "lucide-react";
import {
  projectMotionDiagnosticsView,
  type InspectorView,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import type { ReactEditorMessages } from "../../../i18n/messages";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "../../ui/collapsible";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ui/select";

export interface MotionDiagnosticsTabProps {
  diagnosticNodes: readonly Pick<NodeInstance, "id" | "name">[];
  inspectId: string;
  view: InspectorView | undefined;
  locale: "zh-CN" | "en-US";
  messages: ReactEditorMessages["motionDebugDock"];
  canOpenMotion: boolean;
  canSimulate: boolean;
  simActive: boolean;
  onSelectNodeId: (id: string) => void;
  onLocateRotation: () => void;
  onLocateInput: (field: string) => void;
  onLocateStyle: (index: number, focusField?: string) => void;
  onOpenSimulation: () => void;
}

export function MotionDiagnosticsTab({
  diagnosticNodes,
  inspectId,
  view,
  locale,
  messages: dockMsg,
  canOpenMotion,
  canSimulate,
  simActive,
  onSelectNodeId,
  onLocateRotation,
  onLocateInput,
  onLocateStyle,
  onOpenSimulation,
}: MotionDiagnosticsTabProps) {
  const [recentOpen, setRecentOpen] = useState(false);

  const structured = useMemo(
    () => (view ? projectMotionDiagnosticsView(view.report, locale) : null),
    [view, locale],
  );

  const activeNode = diagnosticNodes.find((n) => n.id === inspectId);

  return (
    <div className="ek-diag-stack" data-testid="debug-diagnostics-tab">
      {diagnosticNodes.length === 0 ? (
        <div className="ek-sim-card" data-testid="diag-empty">
          <p className="m-0 text-xs text-[var(--ek-text-muted)]">{dockMsg.diagEmpty}</p>
        </div>
      ) : (
        <>
          <div className="ek-diag-head">
            <div className="ek-diag-head-left">
              <div className="ek-diag-select">
                <Select value={inspectId} onValueChange={onSelectNodeId}>
                  <SelectTrigger
                    size="sm"
                    name="diagnosticNode"
                    data-testid="diag-node-select"
                    aria-label={dockMsg.diagSelectObject}
                  >
                    <SelectValue placeholder={dockMsg.diagSelectObject} />
                  </SelectTrigger>
                  <SelectContent>
                    {diagnosticNodes.map((node) => (
                      <SelectItem key={node.id} value={node.id}>
                        {node.name ? `${node.name} (${node.id})` : node.id}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {structured ? (
                <>
                  <Badge variant={structured.sourceBadgeVariant} data-testid="diag-source-badge">
                    {dockMsg.diagSourceLabel}: {structured.sourceLabel}
                  </Badge>
                  <Badge variant="secondary">
                    {dockMsg.diagModeLabel}: {structured.modeLabel}
                  </Badge>
                  {structured.paused ? (
                    <Badge variant="pending">{dockMsg.diagPausedBadge}</Badge>
                  ) : null}
                  {structured.activeEffects.map((effect) => (
                    <Badge key={effect} variant="live">
                      {effect}
                    </Badge>
                  ))}
                </>
              ) : null}
            </div>

            {canSimulate && !simActive ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="diag-open-sim-btn"
                onClick={onOpenSimulation}
              >
                <Play className="size-3.5" aria-hidden="true" />
                <span>{dockMsg.diagSimulateInputs}</span>
              </Button>
            ) : null}
          </div>

          {structured && view ? (
            <div className="ek-diag-stack" data-motion-report="" data-testid="diag-report-panel">
              <span className="ek-shell-sr-only">
                {activeNode?.name ?? structured.nodeId} {structured.nodeId}
              </span>

              <div className="ek-diag-cards">
                {/* Rotation structured card */}
                {structured.rotation ? (
                  <section
                    className={`ek-diag-card${structured.rotation.hasIssue ? " ek-diag-card--issue" : ""}`}
                    data-testid="diag-rotation-card"
                  >
                    <div className="ek-diag-card-head">
                      <div className="ek-diag-card-title">
                        <Activity className="size-3.5" aria-hidden="true" />
                        <span>
                          {structured.rotation.targetLabel} · {dockMsg.diagRotationTitle}
                        </span>
                        <Badge variant={structured.rotation.statusVariant}>
                          {structured.rotation.statusLabel}
                        </Badge>
                        {structured.rotation.playback !== structured.rotation.status ? (
                          <Badge variant="secondary">{structured.rotation.playbackLabel}</Badge>
                        ) : null}
                      </div>
                      {canOpenMotion ? (
                        <div className="ek-diag-card-actions">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            name="locateRotation"
                            data-testid="diag-locate-rotation"
                            onClick={onLocateRotation}
                          >
                            <SlidersHorizontal className="size-3" aria-hidden="true" />
                            <span>{dockMsg.diagLocateRule}</span>
                          </Button>
                          {structured.rotation.primaryBindingField ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              data-testid="diag-locate-rotation-binding"
                              onClick={() =>
                                onLocateInput(structured.rotation!.primaryBindingField!)
                              }
                            >
                              <Link2 className="size-3" aria-hidden="true" />
                              <span>{dockMsg.diagLocateBinding}</span>
                            </Button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>

                    <div className="ek-diag-kv-grid">
                      <div className="ek-diag-kv">
                        <span className="ek-diag-kv-label">{dockMsg.diagSelectObject}</span>
                        <span className="ek-diag-kv-value">{structured.nodeId}</span>
                      </div>
                      {structured.rotation.elapsedText ? (
                        <div className="ek-diag-kv">
                          <span className="ek-diag-kv-label">{dockMsg.diagElapsedLabel}</span>
                          <span className="ek-diag-kv-value">
                            {structured.rotation.elapsedText}
                          </span>
                        </div>
                      ) : null}
                      {structured.rotation.degreesText ? (
                        <div className="ek-diag-kv">
                          <span className="ek-diag-kv-label">{dockMsg.diagAngleLabel}</span>
                          <span className="ek-diag-kv-value">
                            {structured.rotation.degreesText}
                          </span>
                        </div>
                      ) : null}
                      {structured.rotation.feedbackSummary ? (
                        <div className="ek-diag-kv">
                          <span className="ek-diag-kv-label">{dockMsg.diagFeedbackLabel}</span>
                          <span className="ek-diag-kv-value">
                            {[
                              structured.rotation.feedbackSummary.resultLabel,
                              structured.rotation.feedbackSummary.issueLabel,
                              structured.rotation.feedbackSummary.fallbackLabel,
                              structured.rotation.feedbackSummary.effectiveLabel,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </div>
                      ) : null}
                      {structured.rotation.parameterSummary ? (
                        <div className="ek-diag-kv">
                          <span className="ek-diag-kv-label">{dockMsg.diagParameterLabel}</span>
                          <span className="ek-diag-kv-value">
                            {structured.rotation.parameterSummary.source} →{" "}
                            {structured.rotation.parameterSummary.valueText}{" "}
                            {structured.rotation.parameterSummary.target}
                            {structured.rotation.parameterSummary.clamped
                              ? ` (${dockMsg.diagClamped})`
                              : ""}
                            {structured.rotation.parameterSummary.fallbackLabel
                              ? ` · ${structured.rotation.parameterSummary.fallbackLabel}`
                              : ""}
                          </span>
                        </div>
                      ) : null}
                      {structured.rotation.directionSummary ? (
                        <div className="ek-diag-kv">
                          <span className="ek-diag-kv-label">{dockMsg.diagDirectionLabel}</span>
                          <span className="ek-diag-kv-value">
                            {structured.rotation.directionSummary.source} →{" "}
                            {structured.rotation.directionSummary.valueText}{" "}
                            {structured.rotation.directionSummary.directionLabel ?? ""}
                          </span>
                        </div>
                      ) : null}
                    </div>

                    {structured.rotation.inputs.length > 0 ? (
                      <div className="ek-diag-list">
                        <span className="ek-diag-kv-label">{dockMsg.diagInputsHeading}</span>
                        {structured.rotation.inputs.map((item, idx) => (
                          <div key={`${item.slot}-${idx}`} className="ek-diag-list-row">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <Badge variant="secondary">{item.slotLabel}</Badge>
                              <span className="font-medium break-all">{item.devicePath}</span>
                              <span className="text-[var(--ek-text-muted)]">
                                {dockMsg.diagOrigin}: {item.originLabel}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="tabular-nums font-medium">
                                {dockMsg.diagRawValue}: {item.rawValueText}
                              </span>
                              <Badge variant={item.qualityVariant}>{item.qualityLabel}</Badge>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {structured.rotation.conditions.length > 0 ? (
                      <div className="ek-diag-list">
                        <span className="ek-diag-kv-label">{dockMsg.diagConditionsHeading}</span>
                        {structured.rotation.conditions.map((cond) => (
                          <div key={cond.path} className="ek-diag-list-row">
                            <span className="tabular-nums">
                              <strong>{cond.path}</strong>
                              {cond.field ? ` · ${cond.field}` : ""} · {cond.operatorLabel}
                            </span>
                            <Badge variant={cond.resultVariant}>{cond.resultSymbol}</Badge>
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {canOpenMotion && structured.rotation.locateLinks.length > 0 ? (
                      <div className="ek-sim-inline-row">
                        {structured.rotation.locateLinks.map((link) => (
                          <Button
                            key={link.name}
                            type="button"
                            variant="ghost"
                            size="sm"
                            name={link.name}
                            data-testid={`diag-${link.name}`}
                            onClick={() => onLocateInput(link.field)}
                          >
                            <Crosshair className="size-3" aria-hidden="true" />
                            <span>{link.label}</span>
                          </Button>
                        ))}
                      </div>
                    ) : null}
                  </section>
                ) : null}

                {/* Style Rules structured cards */}
                {structured.styles.map((style) => (
                  <section
                    key={style.id}
                    className={`ek-diag-card${style.hasIssue ? " ek-diag-card--issue" : ""}`}
                    data-testid={`diag-style-card-${style.id}`}
                  >
                    <div className="ek-diag-card-head">
                      <div className="ek-diag-card-title">
                        <span>{style.name}</span>
                        <Badge variant="outline">{style.id}</Badge>
                        <Badge variant="secondary">
                          {dockMsg.diagPriorityPrefix} {style.priority}
                        </Badge>
                        <Badge variant={style.statusVariant}>{style.statusLabel}</Badge>
                      </div>
                      {canOpenMotion ? (
                        <div className="ek-diag-card-actions">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            data-testid={`diag-locate-style-${style.id}`}
                            onClick={() => onLocateStyle(style.index)}
                          >
                            <SlidersHorizontal className="size-3" aria-hidden="true" />
                            <span>{dockMsg.diagLocateRule}</span>
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            data-testid={`diag-locate-style-field-${style.id}`}
                            onClick={() =>
                              onLocateStyle(style.index, `style-propertyId-${style.index}`)
                            }
                          >
                            <Link2 className="size-3" aria-hidden="true" />
                            <span>{dockMsg.diagLocateBinding}</span>
                          </Button>
                        </div>
                      ) : null}
                    </div>

                    <div className="ek-diag-list-row">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <Badge variant="secondary">{dockMsg.diagFieldHeading}</Badge>
                        <span className="font-medium break-all">{style.field.devicePath}</span>
                        <span className="text-[var(--ek-text-muted)]">
                          {style.field.originLabel}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="tabular-nums font-medium">{style.field.rawValueText}</span>
                        <Badge variant={style.field.qualityVariant}>
                          {style.field.qualityLabel}
                        </Badge>
                      </div>
                    </div>

                    {style.decisions.length > 0 ? (
                      <div className="ek-diag-list">
                        <span className="ek-diag-kv-label">{dockMsg.diagDecisionsHeading}</span>
                        {style.decisions.map((decision, idx) => (
                          <div key={`${decision.property}-${idx}`} className="ek-diag-list-row">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-medium">{decision.property}</span>
                              <span>→</span>
                              {decision.colorSwatch ? (
                                <span
                                  className="ek-diag-swatch"
                                  style={{ backgroundColor: decision.colorSwatch }}
                                  aria-hidden="true"
                                />
                              ) : null}
                              <span className="tabular-nums">{decision.finalValue}</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant={decision.isWinner ? "live" : "pending"}>
                                {decision.reasonLabel}
                              </Badge>
                              <span className="text-[var(--ek-text-muted)]">
                                {dockMsg.diagWinnerPrefix}: {decision.winner}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </section>
                ))}
              </div>

              <Collapsible open={recentOpen} onOpenChange={setRecentOpen} className="ek-diag-card">
                <CollapsibleTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="w-full justify-between px-1"
                    data-testid="diag-recent-toggle"
                  >
                    <span>
                      {dockMsg.diagRecentChanges} ({view.recent.length})
                    </span>
                    {recentOpen ? (
                      <ChevronUp className="size-3.5" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="size-3.5" aria-hidden="true" />
                    )}
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <div className="ek-diag-recent-list" data-testid="diag-recent-list">
                    {view.recent.length === 0 ? (
                      <p className="m-0">{dockMsg.diagNoRecentChanges}</p>
                    ) : (
                      view.recent.map((line, i) => (
                        <p key={i} className="m-0">
                          {line}
                        </p>
                      ))
                    )}
                  </div>
                </CollapsibleContent>
              </Collapsible>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
