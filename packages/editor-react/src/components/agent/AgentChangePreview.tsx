import type { AgentDocumentDiffKind, AgentDocumentDiffRecord } from "@ek-aiot/2d-editor-agent";

import type { ReactEditorMessages } from "../../i18n/messages";
import type {
  ReactEditorAgentPendingProposal,
  ReactEditorAgentProposalApplyState,
} from "../../types/agent";
import type { ResolveAgentAffectedLabel } from "./AgentIssueList";

export interface AgentChangePreviewProps {
  proposal: ReactEditorAgentPendingProposal | null;
  applyState: ReactEditorAgentProposalApplyState;
  applying: boolean;
  messages: ReactEditorMessages;
  resolveAffectedLabel: ResolveAgentAffectedLabel;
  onApprove: () => Promise<boolean>;
  onReject: () => Promise<boolean>;
}

function diffGroupLabel(kind: AgentDocumentDiffKind, messages: ReactEditorMessages): string {
  switch (kind) {
    case "canvas":
      return messages.agent.categoryDocument;
    case "nodeAdd":
    case "nodeRemove":
    case "nodeReorder":
    case "nodeName":
    case "nodeType":
    case "nodeVisual":
      return "节点";
    case "deviceBinding":
    case "dataBinding":
      return messages.agent.categoryBinding;
    case "runtimeRule":
      return messages.agent.categoryRuntimeRule;
    case "pipeFlow":
      return messages.agent.categoryPipeFlow;
    case "runtimeDataset":
      return messages.agent.categoryRuntimeDataset;
    case "invalidInput":
      return messages.agent.categoryDiff;
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}

function groupDiffRecords(records: readonly AgentDocumentDiffRecord[]): Array<{
  key: string;
  label: string;
  records: AgentDocumentDiffRecord[];
}> {
  const groups = new Map<string, AgentDocumentDiffRecord[]>();
  const order: string[] = [];

  for (const record of records) {
    const key = record.kind;
    const existing = groups.get(key);
    if (existing) {
      existing.push(record);
      continue;
    }
    groups.set(key, [record]);
    order.push(key);
  }

  return order.map((key) => ({
    key,
    label: key,
    records: groups.get(key) ?? [],
  }));
}

export function AgentChangePreview({
  proposal,
  applyState,
  applying,
  messages,
  resolveAffectedLabel,
  onApprove,
  onReject,
}: AgentChangePreviewProps) {
  if (!proposal) {
    return <div className="ek-editor-react__agent-empty">{messages.agent.noProposal}</div>;
  }

  const approveDisabled = !applyState.canApply || applying || proposal.status !== "pending";
  const rejectDisabled = applying || proposal.status !== "pending";
  const highRisk = proposal.risk === "high" || proposal.diff.summary.highRiskCount > 0;

  return (
    <section className="ek-editor-react__agent-preview">
      <div className="ek-editor-react__agent-preview-header">
        <div>
          <div className="ek-editor-react__panel-title">{messages.agent.proposal}</div>
          <div className="ek-editor-react__agent-preview-summary">{proposal.summary}</div>
        </div>
        <span
          className={[
            "ek-editor-react__agent-badge",
            highRisk ? "ek-editor-react__agent-badge--error" : "ek-editor-react__agent-badge--info",
          ].join(" ")}
        >
          {messages.agent.risk}: {proposal.risk}
        </span>
      </div>

      {proposal.rationale ? (
        <div className="ek-editor-react__helper-text">
          {messages.agent.rationale}: {proposal.rationale}
        </div>
      ) : null}

      {proposal.affected.length > 0 ? (
        <div className="ek-editor-react__agent-chip-row">
          <span className="ek-editor-react__agent-muted">{messages.agent.affected}</span>
          {proposal.affected.map((affected, index) => (
            <span
              key={`${affected.kind}-${affected.id ?? affected.parentId ?? index}`}
              className="ek-editor-react__agent-chip"
            >
              {resolveAffectedLabel(affected)}
            </span>
          ))}
        </div>
      ) : null}

      {!proposal.candidateValidation.valid ? (
        <div className="ek-editor-react__agent-callout ek-editor-react__agent-callout--error">
          {proposal.candidateValidation.error}
        </div>
      ) : null}

      {proposal.status !== "pending" ? (
        <div className="ek-editor-react__agent-callout">
          {proposal.status === "applied" ? messages.agent.applied : messages.agent.denied}
        </div>
      ) : null}

      {proposal.diff.records.length === 0 ? (
        <div className="ek-editor-react__agent-empty">{messages.agent.noDiff}</div>
      ) : (
        <div className="ek-editor-react__agent-diff-stack">
          {groupDiffRecords(proposal.diff.records).map((group) => (
            <details key={group.key} className="ek-editor-react__agent-diff-group" open>
              <summary>
                {diffGroupLabel(group.records[0]?.kind ?? "invalidInput", messages)}
                <span className="ek-editor-react__agent-muted">{group.records.length}</span>
              </summary>
              <div className="ek-editor-react__agent-diff-records">
                {group.records.map((record) => (
                  <article key={record.id} className="ek-editor-react__agent-diff-record">
                    <div className="ek-editor-react__agent-diff-title">
                      <span>{record.path}</span>
                      <span
                        className={[
                          "ek-editor-react__agent-badge",
                          record.risk === "high"
                            ? "ek-editor-react__agent-badge--error"
                            : "ek-editor-react__agent-badge--info",
                        ].join(" ")}
                      >
                        {record.risk}
                      </span>
                    </div>
                    <div className="ek-editor-react__agent-diff-lines">
                      <span>{record.beforeSummary ?? ""}</span>
                      <span>{record.afterSummary ?? ""}</span>
                    </div>
                    {record.affected.length > 0 ? (
                      <div className="ek-editor-react__agent-chip-row">
                        {record.affected.map((affected, index) => (
                          <span
                            key={`${record.id}-${affected.kind}-${affected.id ?? index}`}
                            className="ek-editor-react__agent-chip"
                          >
                            {resolveAffectedLabel(affected)}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </article>
                ))}
              </div>
            </details>
          ))}
        </div>
      )}

      {!applyState.canApply && proposal.status === "pending" ? (
        <div className="ek-editor-react__agent-callout">
          {messages.agent.blocked}: {applyState.reason}
        </div>
      ) : null}

      <div className="ek-editor-react__agent-actions">
        <button
          type="button"
          className="ek-editor-react__button"
          disabled={approveDisabled}
          onClick={() => {
            void onApprove();
          }}
        >
          {applying ? messages.agent.loading : messages.agent.approve}
        </button>
        <button
          type="button"
          className="ek-editor-react__button"
          disabled={rejectDisabled}
          onClick={() => {
            void onReject();
          }}
        >
          {messages.agent.reject}
        </button>
      </div>
    </section>
  );
}
