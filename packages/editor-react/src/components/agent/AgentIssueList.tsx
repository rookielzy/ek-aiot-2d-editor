import type {
  AgentAffectedRef,
  AgentIssue,
  AgentIssueCategory,
  AgentIssueSeverity,
} from "@ek-aiot/2d-editor-agent";

import type { ReactEditorMessages } from "../../i18n/messages";

export type ResolveAgentAffectedLabel = (affected: AgentAffectedRef) => string;

export interface AgentIssueListProps {
  issues: readonly AgentIssue[];
  messages: ReactEditorMessages;
  resolveAffectedLabel: ResolveAgentAffectedLabel;
}

function severityLabel(severity: AgentIssueSeverity, messages: ReactEditorMessages): string {
  switch (severity) {
    case "info":
      return messages.agent.severityInfo;
    case "warning":
      return messages.agent.severityWarning;
    case "error":
      return messages.agent.severityError;
    default: {
      const exhaustive: never = severity;
      return exhaustive;
    }
  }
}

function categoryLabel(category: AgentIssueCategory, messages: ReactEditorMessages): string {
  switch (category) {
    case "document":
      return messages.agent.categoryDocument;
    case "binding":
      return messages.agent.categoryBinding;
    case "runtime-rule":
      return messages.agent.categoryRuntimeRule;
    case "pipe-flow":
      return messages.agent.categoryPipeFlow;
    case "runtime-dataset":
      return messages.agent.categoryRuntimeDataset;
    case "layout":
      return messages.agent.categoryLayout;
    case "material":
      return messages.agent.categoryMaterial;
    case "security":
      return messages.agent.categorySecurity;
    case "diff":
      return messages.agent.categoryDiff;
    default: {
      const exhaustive: never = category;
      return exhaustive;
    }
  }
}

function groupIssues(issues: readonly AgentIssue[]): Array<{
  key: string;
  severity: AgentIssueSeverity;
  category: AgentIssueCategory;
  issues: AgentIssue[];
}> {
  const groups = new Map<string, AgentIssue[]>();
  const order: Array<{ key: string; severity: AgentIssueSeverity; category: AgentIssueCategory }> =
    [];

  for (const issue of issues) {
    const key = `${issue.severity}:${issue.category}`;
    const existing = groups.get(key);
    if (existing) {
      existing.push(issue);
      continue;
    }

    groups.set(key, [issue]);
    order.push({ key, severity: issue.severity, category: issue.category });
  }

  return order.map((item) => ({
    ...item,
    issues: groups.get(item.key) ?? [],
  }));
}

export function AgentIssueList({ issues, messages, resolveAffectedLabel }: AgentIssueListProps) {
  if (issues.length === 0) {
    return <div className="ek-editor-react__agent-empty">{messages.agent.emptyAudit}</div>;
  }

  return (
    <div className="ek-editor-react__agent-issue-list">
      {groupIssues(issues).map((group) => (
        <section key={group.key} className="ek-editor-react__agent-issue-group">
          <div className="ek-editor-react__agent-group-heading">
            <span
              className={[
                "ek-editor-react__agent-badge",
                `ek-editor-react__agent-badge--${group.severity}`,
              ].join(" ")}
            >
              {severityLabel(group.severity, messages)}
            </span>
            <span>{categoryLabel(group.category, messages)}</span>
            <span className="ek-editor-react__agent-muted">{group.issues.length}</span>
          </div>

          <div className="ek-editor-react__agent-issue-stack">
            {group.issues.map((issue) => (
              <article key={issue.id} className="ek-editor-react__agent-issue">
                <div className="ek-editor-react__agent-issue-title">{issue.message}</div>
                {issue.suggestion ? (
                  <div className="ek-editor-react__helper-text">{issue.suggestion}</div>
                ) : null}
                {issue.affected.length > 0 ? (
                  <div className="ek-editor-react__agent-chip-row">
                    <span className="ek-editor-react__agent-muted">{messages.agent.affected}</span>
                    {issue.affected.map((affected, index) => (
                      <span
                        key={`${issue.id}-${affected.kind}-${affected.id ?? index}`}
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
        </section>
      ))}
    </div>
  );
}
