import { useEffect, useId, useMemo, useRef } from "react";
import type { AgentDomainDiffItem } from "@ek-aiot/2d-editor-core";

import type { AgentReviewController, AgentReviewStatus } from "../hooks/useAgentReview";
import type { ReactEditorMessages } from "../i18n/messages";

export type AgentDrawerProps = {
  open: boolean;
  editable: boolean;
  review: AgentReviewController;
  messages: ReactEditorMessages;
  onClose: () => void;
};

type AgentMessages = ReactEditorMessages["agent"];

type DiffGroup = {
  key: string;
  label: string;
  items: readonly AgentDomainDiffItem[];
};

const statusView = {
  idle: { label: "idle", tone: "info" },
  running: { label: "loading", tone: "info" },
  partial_proposal: { label: "partialProposal", tone: "warning" },
  proposal_ready: { label: "proposalReady", tone: "success" },
  not_configured: { label: "notConfigured", tone: "warning" },
  agent_runtime_incompatible: { label: "incompatible", tone: "error" },
  provider_error: { label: "providerError", tone: "error" },
  apply_failed: { label: "applyFailed", tone: "error" },
  stale: { label: "stale", tone: "error" },
  applied: { label: "applied", tone: "success" },
  rejected: { label: "rejected", tone: "info" },
} satisfies Record<
  AgentReviewStatus,
  { label: keyof AgentMessages; tone: "success" | "warning" | "error" | "info" }
>;

const statusToneClass = {
  info: "ek-editor-react__agent-badge ek-editor-react__agent-badge--info",
  success: "ek-editor-react__agent-badge ek-editor-react__agent-badge--success",
  warning: "ek-editor-react__agent-badge ek-editor-react__agent-badge--warning",
  error: "ek-editor-react__agent-badge ek-editor-react__agent-badge--error",
} satisfies Record<(typeof statusView)[AgentReviewStatus]["tone"], string>;

function getStatusLabel(status: AgentReviewStatus, copy: AgentMessages): string {
  return copy[statusView[status].label];
}

function getStatusClass(status: AgentReviewStatus): string {
  return statusToneClass[statusView[status].tone];
}

function getTargetSummary(review: AgentReviewController, copy: AgentMessages): string {
  const target = review.target;
  if (!target) return copy.targetRequired;
  if (target.kind === "selection") return `${copy.targetSelection}: ${target.nodeIds.length}`;
  const rect = target.rect;
  return `${copy.targetRect}: ${rect.x},${rect.y} ${rect.width}x${rect.height}`;
}

function getApplyDisabledReason(params: {
  editable: boolean;
  review: AgentReviewController;
  copy: AgentMessages;
}): string {
  if (!params.editable) return params.copy.applyDisabledReadonly;
  if (params.review.status === "running") return params.copy.applyDisabledRunning;
  if (params.review.status === "stale") return params.copy.applyDisabledStale;
  if (params.review.status === "applied" || params.review.status === "rejected") {
    return params.copy.applyDisabledStatus;
  }
  if (!params.review.proposal) return params.copy.applyDisabledMalformed;
  if (params.review.proposal.steps.length === 0) return params.copy.applyDisabledEmpty;
  return "";
}

function renderDiffItem(item: AgentDomainDiffItem, copy: AgentMessages) {
  return (
    <div key={item.id} className="ek-editor-react__agent-diff-record">
      <div className="ek-editor-react__agent-issue-title">{item.safeSummary}</div>
      {item.before !== undefined || item.after !== undefined ? (
        <div className="ek-editor-react__agent-diff-lines">
          {item.before !== undefined ? (
            <span>
              {copy.before}: {item.before}
            </span>
          ) : null}
          {item.after !== undefined ? (
            <span>
              {copy.after}: {item.after}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function AgentDrawer({ open, editable, review, messages, onClose }: AgentDrawerProps) {
  const copy = messages.agent;
  const titleId = useId();
  const promptRef = useRef<HTMLTextAreaElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return undefined;
    promptRef.current?.focus();

    function onKeyDown(event: KeyboardEvent): void {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onCloseRef.current();
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const diffGroups = useMemo<DiffGroup[]>(() => {
    const diff = review.proposal?.domainDiff;
    if (!diff) return [];
    return [
      { key: "createdNodes", label: copy.createdNodes, items: diff.createdNodes },
      { key: "movedNodes", label: copy.movedNodes, items: diff.movedNodes },
      { key: "createdPipes", label: copy.createdPipes, items: diff.createdPipes },
      { key: "reconnectedPipes", label: copy.reconnectedPipes, items: diff.reconnectedPipes },
      { key: "textChanges", label: copy.textChanges, items: diff.textChanges },
      { key: "nameChanges", label: copy.nameChanges, items: diff.nameChanges },
      { key: "deviceInfoChanges", label: copy.deviceInfoChanges, items: diff.deviceInfoChanges },
    ].filter((group) => group.items.length > 0);
  }, [copy, review.proposal]);

  if (!open) return null;

  const riskItems = review.proposal?.domainDiff.risks ?? [];
  const hasWarnings =
    review.warnings.length > 0 ||
    review.validationIssues.length > 0 ||
    riskItems.length > 0 ||
    review.skipped.length > 0;
  const canReject =
    review.proposal !== null && review.status !== "applied" && review.status !== "rejected";
  const runDisabled = !editable || !review.canRun;
  const applyDisabled = !editable || !review.canApply;
  const applyDisabledReason = getApplyDisabledReason({ editable, review, copy });

  return (
    <div className="ek-editor-react__agent-drawer-backdrop">
      <aside
        className="ek-editor-react__agent-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="ek-editor-react__agent-drawer-header">
          <div className="ek-editor-react__agent-title-group">
            <div id={titleId} className="ek-editor-react__panel-title">
              {copy.title}
            </div>
            <span className={getStatusClass(review.status)}>
              {getStatusLabel(review.status, copy)}
            </span>
          </div>
          <button type="button" className="ek-editor-react__button" onClick={onClose}>
            {copy.close}
          </button>
        </header>

        <main className="ek-editor-react__agent-drawer-body">
          <section className="ek-editor-react__panel-card">
            <label className="ek-editor-react__field">
              <span className="ek-editor-react__field-label">{copy.prompt}</span>
              <textarea
                ref={promptRef}
                className="ek-editor-react__input ek-editor-react__agent-textarea"
                disabled={!editable || review.status === "running"}
                placeholder={copy.promptPlaceholder}
                value={review.prompt}
                onChange={(event) => review.setPrompt(event.currentTarget.value)}
              />
            </label>
            <div className="ek-editor-react__agent-actions">
              <button
                type="button"
                className="ek-editor-react__button ek-editor-react__button--primary"
                disabled={runDisabled}
                onClick={() => {
                  void review.run();
                }}
              >
                {copy.run}
              </button>
              {!editable ? (
                <span className="ek-editor-react__agent-muted">{copy.readonly}</span>
              ) : null}
            </div>
            <div className="ek-editor-react__agent-meta-grid">
              <span>{copy.target}</span>
              <span>{getTargetSummary(review, copy)}</span>
            </div>
          </section>

          <section className="ek-editor-react__panel-card ek-editor-react__agent-preview">
            <h3 className="ek-editor-react__agent-section-title">{copy.timeline}</h3>
            {review.timeline.length > 0 ? (
              <ol className="ek-editor-react__agent-issue-stack">
                {review.timeline.map((event) => (
                  <li key={event.id} className="ek-editor-react__agent-issue">
                    <div className="ek-editor-react__agent-issue-title">{event.safeSummary}</div>
                    {event.tool ? (
                      <details className="ek-editor-react__agent-callout">
                        <summary>
                          {copy.toolSummary}: {event.tool.toolName}
                        </summary>
                        {event.tool.inputSummary ? <div>{event.tool.inputSummary}</div> : null}
                        {event.tool.outputSummary ? <div>{event.tool.outputSummary}</div> : null}
                        {event.tool.outputCount !== undefined ? (
                          <div>{event.tool.outputCount}</div>
                        ) : null}
                      </details>
                    ) : null}
                  </li>
                ))}
              </ol>
            ) : (
              <div className="ek-editor-react__agent-empty">{copy.emptyTimeline}</div>
            )}
          </section>

          <section className="ek-editor-react__panel-card ek-editor-react__agent-diff-stack">
            <h3 className="ek-editor-react__agent-section-title">{copy.domainDiff}</h3>
            {diffGroups.length > 0 ? (
              diffGroups.map((group) => (
                <details key={group.key} className="ek-editor-react__agent-diff-group" open>
                  <summary>{group.label}</summary>
                  <div className="ek-editor-react__agent-diff-records">
                    {group.items.map((item) => renderDiffItem(item, copy))}
                  </div>
                </details>
              ))
            ) : (
              <div className="ek-editor-react__agent-empty">{copy.noChanges}</div>
            )}
          </section>

          <section className="ek-editor-react__agent-review-grid">
            <div className="ek-editor-react__panel-card ek-editor-react__agent-issue-stack">
              <h3 className="ek-editor-react__agent-section-title">{copy.unresolved}</h3>
              {review.unresolved.length > 0 ? (
                review.unresolved.map((item) => (
                  <div
                    key={`${item.code}-${item.targetId ?? item.safeSummary}`}
                    className="ek-editor-react__agent-issue"
                  >
                    <div className="ek-editor-react__agent-issue-title">{item.safeSummary}</div>
                  </div>
                ))
              ) : (
                <div className="ek-editor-react__agent-empty">{copy.emptyUnresolved}</div>
              )}
            </div>

            <div className="ek-editor-react__panel-card ek-editor-react__agent-issue-stack">
              <h3 className="ek-editor-react__agent-section-title">{copy.warnings}</h3>
              {hasWarnings ? (
                <>
                  {review.warnings.map((item) => (
                    <div
                      key={`warning-${item.code}-${item.path ?? item.safeSummary}`}
                      className="ek-editor-react__agent-issue ek-editor-react__agent-issue--warning"
                    >
                      {item.safeSummary}
                    </div>
                  ))}
                  {review.validationIssues.map((item) => (
                    <div
                      key={`issue-${item.code}-${item.path ?? item.safeSummary}`}
                      className="ek-editor-react__agent-issue ek-editor-react__agent-issue--error"
                    >
                      {item.safeSummary}
                    </div>
                  ))}
                  {riskItems.map((item) => (
                    <div
                      key={`risk-${item.id}`}
                      className="ek-editor-react__agent-issue ek-editor-react__agent-issue--warning"
                    >
                      {item.safeSummary}
                    </div>
                  ))}
                  {review.skipped.map((item) => (
                    <div
                      key={`skipped-${item.kind}-${item.id ?? item.safeSummary}`}
                      className="ek-editor-react__agent-issue"
                    >
                      {copy.skipped}: {item.safeSummary}
                    </div>
                  ))}
                </>
              ) : (
                <div className="ek-editor-react__agent-empty">{copy.emptyWarnings}</div>
              )}
            </div>
          </section>

          {review.runtimeErrors.length > 0 ? (
            <section className="ek-editor-react__panel-card ek-editor-react__agent-issue-stack">
              <h3 className="ek-editor-react__agent-section-title">{copy.runtimeErrors}</h3>
              {review.runtimeErrors.map((error) => (
                <div
                  key={error.code}
                  className="ek-editor-react__agent-issue ek-editor-react__agent-issue--error"
                >
                  {error.safeSummary}
                </div>
              ))}
            </section>
          ) : null}
        </main>

        <footer className="ek-editor-react__agent-footer">
          <button
            type="button"
            className="ek-editor-react__button"
            disabled={!canReject}
            onClick={review.reject}
          >
            {copy.reject}
          </button>
          <div className="ek-editor-react__agent-footer-actions">
            {applyDisabledReason ? (
              <span className="ek-editor-react__agent-muted">{applyDisabledReason}</span>
            ) : null}
            <button type="button" className="ek-editor-react__button" onClick={onClose}>
              {copy.cancel}
            </button>
            <button
              type="button"
              className="ek-editor-react__button ek-editor-react__button--primary"
              disabled={applyDisabled}
              title={applyDisabledReason}
              onClick={review.confirm}
            >
              {copy.apply}
            </button>
          </div>
        </footer>
      </aside>
    </div>
  );
}
