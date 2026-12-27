import { useMemo } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  RefreshCw,
  Wrench,
} from "lucide-react";
import {
  sequenceReason,
  simulationLabels,
  type MotionPublishIssue,
  type MotionPublishSummary,
  type ReadonlyEditorDocument,
} from "@ek-aiot/2d-editor-core";

import type { ReactEditorLocale, ReactEditorMessages } from "../../../i18n/messages";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { formatWorkbenchMessage } from "./types";

export interface MotionManagerAuditTabProps {
  doc: ReadonlyEditorDocument;
  summary: MotionPublishSummary;
  editable: boolean;
  locale: ReactEditorLocale;
  messages: ReactEditorMessages;
  onRefresh: () => void;
  onLocate: (nodeId: string, ruleKey?: string) => void;
  onJumpSequence: (nodeId: string) => void;
}

export function MotionManagerAuditTab({
  doc,
  summary,
  editable,
  locale,
  messages,
  onRefresh,
  onLocate,
  onJumpSequence,
}: MotionManagerAuditTabProps) {
  const labels = messages.toolbar.motionManager;
  const wb = messages.motionManagerWorkbench;
  const simLabels = simulationLabels[locale];

  const nodesById = useMemo(() => new Map(doc.nodes.map((node) => [node.id, node])), [doc.nodes]);

  const issueCodeLabel = (issue: MotionPublishIssue): string => {
    const dict = labels as Record<string, string>;
    return dict[`publish_${issue.code}`] ?? issue.code;
  };

  const issueReason = (issue: MotionPublishIssue): string =>
    issue.sequence ? sequenceReason(issue.sequence, simLabels) : issue.detail;

  const issueNodeTitle = (issue: MotionPublishIssue): string => {
    if (!issue.nodeId) return wb.auditCanvasScope;
    const node = nodesById.get(issue.nodeId);
    return node ? `${node.name} · ${node.id}` : issue.nodeId;
  };

  const handlePrimaryFix = (issue: MotionPublishIssue) => {
    if (!issue.nodeId) return;
    if (issue.sequence) {
      onJumpSequence(issue.nodeId);
      return;
    }
    onLocate(issue.nodeId, issue.ruleKey);
  };

  return (
    <div className="ek-motion-mgr-stack" data-testid="motion-manager-audit-tab">
      <section
        className={`ek-motion-mgr-card${
          summary.errorCount > 0
            ? " ek-motion-mgr-card--error"
            : summary.warningCount > 0
              ? " ek-motion-mgr-card--warning"
              : ""
        }`}
        data-testid="motion-audit-summary-banner"
      >
        <div className="ek-motion-mgr-card-body">
          <div className="ek-motion-mgr-card-title">
            {summary.errorCount > 0 ? (
              <AlertCircle
                className="size-4 shrink-0"
                style={{ color: "var(--ek-ui-badge-error-fg)" }}
                aria-hidden="true"
              />
            ) : (
              <CheckCircle2
                className="size-4 shrink-0"
                style={{ color: "var(--ek-ui-badge-live-fg)" }}
                aria-hidden="true"
              />
            )}
            <span>
              {summary.errorCount > 0
                ? formatWorkbenchMessage(wb.auditBlockedTitle, { count: summary.errorCount })
                : wb.auditReadyTitle}
            </span>
            <Badge variant={summary.errorCount > 0 ? "error" : "live"}>
              {labels.error} · {summary.errorCount}
            </Badge>
            <Badge variant={summary.warningCount > 0 ? "pending" : "secondary"}>
              {labels.warning} · {summary.warningCount}
            </Badge>
          </div>
          <div className="ek-motion-mgr-card-meta">
            {summary.errorCount > 0 ? wb.auditBlockedDesc : wb.auditReadyDesc}
          </div>
        </div>

        <div className="ek-motion-mgr-card-actions">
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="motion-audit-refresh"
            onClick={onRefresh}
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            <span>{wb.auditRefresh}</span>
          </Button>
        </div>
      </section>

      {/* Blocking Errors */}
      <section className="ek-motion-mgr-section" data-testid="motion-audit-errors-section">
        <div className="ek-motion-mgr-section-head">
          <div className="ek-motion-mgr-section-title">
            <AlertCircle
              className="size-3.5"
              style={{ color: "var(--ek-ui-badge-error-fg)" }}
              aria-hidden="true"
            />
            <span>{wb.auditErrorsHeading}</span>
            <Badge variant={summary.errorCount > 0 ? "error" : "secondary"}>
              {summary.errorCount}
            </Badge>
          </div>
        </div>

        {summary.errors.length === 0 ? (
          <div className="ek-motion-mgr-empty">{wb.auditNoErrors}</div>
        ) : (
          <div className="ek-motion-mgr-card-list">
            {summary.errors.map((issue, idx) => (
              <article
                key={`error-${issue.nodeId ?? "canvas"}-${issue.code}-${issue.ruleKey ?? idx}`}
                className="ek-motion-mgr-card ek-motion-mgr-card--error"
                data-severity="error"
                data-testid={`motion-audit-error-${idx}`}
              >
                <div className="ek-motion-mgr-card-body">
                  <div className="ek-motion-mgr-card-title">
                    <span>{issueNodeTitle(issue)}</span>
                    <Badge variant="error">{issueCodeLabel(issue)}</Badge>
                  </div>
                  <div className="ek-motion-mgr-card-meta">{issueReason(issue)}</div>
                </div>

                {editable && issue.nodeId ? (
                  <div className="ek-motion-mgr-card-actions">
                    <Button
                      type="button"
                      variant="default"
                      size="sm"
                      data-testid={`motion-audit-fix-error-${idx}`}
                      onClick={() => handlePrimaryFix(issue)}
                    >
                      {issue.sequence ? (
                        <Wrench className="size-3.5" aria-hidden="true" />
                      ) : (
                        <Crosshair className="size-3.5" aria-hidden="true" />
                      )}
                      <span>{issue.sequence ? wb.auditRepairSequence : wb.auditLocateFix}</span>
                    </Button>
                    {issue.sequence ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        data-testid={`motion-audit-locate-error-${idx}`}
                        onClick={() => onLocate(issue.nodeId!)}
                      >
                        <Crosshair className="size-3.5" aria-hidden="true" />
                        <span>{labels.locate}</span>
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Warnings */}
      <section className="ek-motion-mgr-section" data-testid="motion-audit-warnings-section">
        <div className="ek-motion-mgr-section-head">
          <div className="ek-motion-mgr-section-title">
            <AlertTriangle
              className="size-3.5"
              style={{ color: "var(--ek-ui-badge-pending-fg)" }}
              aria-hidden="true"
            />
            <span>{wb.auditWarningsHeading}</span>
            <Badge variant={summary.warningCount > 0 ? "pending" : "secondary"}>
              {summary.warningCount}
            </Badge>
          </div>
        </div>

        {summary.warnings.length === 0 ? (
          <div className="ek-motion-mgr-empty">{wb.auditNoWarnings}</div>
        ) : (
          <div className="ek-motion-mgr-card-list">
            {summary.warnings.map((issue, idx) => (
              <article
                key={`warning-${issue.nodeId ?? "canvas"}-${issue.code}-${issue.ruleKey ?? idx}`}
                className="ek-motion-mgr-card ek-motion-mgr-card--warning"
                data-severity="warning"
                data-testid={`motion-audit-warning-${idx}`}
              >
                <div className="ek-motion-mgr-card-body">
                  <div className="ek-motion-mgr-card-title">
                    <span>{issueNodeTitle(issue)}</span>
                    <Badge variant="pending">{issueCodeLabel(issue)}</Badge>
                  </div>
                  <div className="ek-motion-mgr-card-meta">{issueReason(issue)}</div>
                </div>

                {editable && issue.nodeId ? (
                  <div className="ek-motion-mgr-card-actions">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-testid={`motion-audit-fix-warning-${idx}`}
                      onClick={() => handlePrimaryFix(issue)}
                    >
                      {issue.sequence ? (
                        <Wrench className="size-3.5" aria-hidden="true" />
                      ) : (
                        <Crosshair className="size-3.5" aria-hidden="true" />
                      )}
                      <span>{issue.sequence ? wb.auditRepairSequence : wb.auditLocateFix}</span>
                    </Button>
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
