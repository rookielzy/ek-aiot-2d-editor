import type { EditorMode } from "@ek-aiot/2d-editor-core";
import { useState } from "react";

import type { UseEditorAgentSessionResult } from "../../hooks/useEditorAgentSession";
import type { ReactEditorMessages } from "../../i18n/messages";
import { AgentChangePreview } from "./AgentChangePreview";
import { AgentIssueList, type ResolveAgentAffectedLabel } from "./AgentIssueList";

export interface AgentPanelProps {
  open: boolean;
  mode: EditorMode;
  messages: ReactEditorMessages;
  session: UseEditorAgentSessionResult;
  resolveAffectedLabel: ResolveAgentAffectedLabel;
  onClose: () => void;
}

function statusLabel(
  status: "ok" | "warning" | "error" | undefined,
  messages: ReactEditorMessages,
): string {
  switch (status) {
    case "ok":
      return messages.agent.statusOk;
    case "warning":
      return messages.agent.statusWarning;
    case "error":
      return messages.agent.statusError;
    default:
      return messages.agent.emptyAudit;
  }
}

export function AgentPanel({
  open,
  mode,
  messages,
  session,
  resolveAffectedLabel,
  onClose,
}: AgentPanelProps) {
  const [prompt, setPrompt] = useState("");
  if (!open) return null;

  const copy = messages.agent;
  const audit = session.latestAudit;
  const loading = session.status === "loading";
  const proposalDisabled = mode !== "edit" || loading || prompt.trim().length === 0;
  const applyState = session.getPendingProposalApplyState();

  return (
    <div className="ek-editor-react__agent-drawer-backdrop">
      <div className="ek-editor-react__agent-drawer" role="dialog" aria-label={copy.title}>
        <header className="ek-editor-react__agent-drawer-header">
          <div className="ek-editor-react__agent-title-group">
            <div className="ek-editor-react__panel-title">{copy.title}</div>
            <div className="ek-editor-react__helper-text">{copy.subtitle}</div>
          </div>
          <button type="button" className="ek-editor-react__button" onClick={onClose}>
            {copy.close}
          </button>
        </header>

        <div className="ek-editor-react__agent-drawer-body">
          <section className="ek-editor-react__panel-card">
            <label className="ek-editor-react__field">
              <span className="ek-editor-react__field-label">{copy.promptLabel}</span>
              <textarea
                className="ek-editor-react__input ek-editor-react__agent-textarea"
                value={prompt}
                placeholder={copy.promptPlaceholder}
                onChange={(event) => setPrompt(event.currentTarget.value)}
              />
            </label>

            <div className="ek-editor-react__agent-actions">
              <button
                type="button"
                className="ek-editor-react__button"
                disabled={loading}
                onClick={() => {
                  void session.runAudit();
                }}
              >
                {session.activeRequest === "audit" ? copy.loading : copy.audit}
              </button>
              <button
                type="button"
                className="ek-editor-react__button"
                disabled={proposalDisabled}
                title={mode !== "edit" ? copy.proposalReadonly : undefined}
                onClick={() => {
                  void session.requestProposal(prompt);
                }}
              >
                {session.activeRequest === "proposal" ? copy.loading : copy.propose}
              </button>
            </div>

            {mode !== "edit" ? (
              <div className="ek-editor-react__helper-text">{copy.proposalReadonly}</div>
            ) : null}

            {session.error ? (
              <div className="ek-editor-react__agent-callout ek-editor-react__agent-callout--error">
                {copy.error}: {session.error}
              </div>
            ) : null}
            {session.applyError ? (
              <div className="ek-editor-react__agent-callout ek-editor-react__agent-callout--error">
                {copy.error}: {session.applyError}
              </div>
            ) : null}
            {session.approvalWarning ? (
              <div className="ek-editor-react__agent-callout">
                {copy.approvalWarning}: {session.approvalWarning}
              </div>
            ) : null}
          </section>

          <section className="ek-editor-react__panel-card">
            <div className="ek-editor-react__agent-section-heading">
              <span className="ek-editor-react__panel-title">{copy.issues}</span>
              {audit ? (
                <span className="ek-editor-react__agent-badge">
                  {statusLabel(audit.status, messages)}
                </span>
              ) : null}
            </div>

            {audit?.summary ? (
              <div className="ek-editor-react__helper-text">{audit.summary}</div>
            ) : null}

            {audit?.id || audit?.toolCalls?.length ? (
              <div className="ek-editor-react__agent-meta-grid">
                {audit.id ? (
                  <>
                    <span>{copy.auditId}</span>
                    <span>{audit.id}</span>
                  </>
                ) : null}
                {audit.toolCalls?.length ? (
                  <>
                    <span>{copy.toolCalls}</span>
                    <span>{audit.toolCalls.map((tool) => tool.name).join(", ")}</span>
                  </>
                ) : null}
              </div>
            ) : null}

            {audit ? (
              <AgentIssueList
                issues={audit.issues}
                messages={messages}
                resolveAffectedLabel={resolveAffectedLabel}
              />
            ) : (
              <div className="ek-editor-react__agent-empty">{copy.emptyAudit}</div>
            )}
          </section>

          <section className="ek-editor-react__panel-card">
            <AgentChangePreview
              proposal={session.pendingProposal}
              applyState={applyState}
              applying={session.applying}
              messages={messages}
              resolveAffectedLabel={resolveAffectedLabel}
              onApprove={session.applyProposal}
              onReject={() => session.rejectProposal("user-denied")}
            />
          </section>
        </div>
      </div>
    </div>
  );
}
