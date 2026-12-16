import type {
  AgentClient,
  AgentConversationSettingsCommandCapability,
  AgentConversationSummary,
  AgentTimelineItem,
} from "@ek-aiot/2d-editor-agent";
import { useCallback, useId, useRef, useState, useSyncExternalStore, type FormEvent } from "react";

import type { ReactEditorMessages } from "../../i18n/messages";
import { Sheet, SheetOverlay, SheetContent, SheetTitle } from "../ui/sheet";
import { AgentFormattedReply } from "./AgentFormattedReply";

type AgentConversationSettings = AgentConversationSettingsCommandCapability["defaultSettings"];
type AgentReasoningEffort = AgentConversationSettingsCommandCapability["supportedEfforts"][number];
type AgentWorkspaceMessages = ReactEditorMessages["agentWorkspace"];
export function useAgentComposer() {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  return { draft, setDraft, sending, setSending };
}
type UserTimelineItem = Extract<AgentTimelineItem, { kind: "user" }>;
type AssistantTimelineItem = Extract<AgentTimelineItem, { kind: "assistant" }>;
type TraceTimelineItem = Exclude<AgentTimelineItem, UserTimelineItem | AssistantTimelineItem>;

interface TimelineTurn {
  id: string;
  userItems: UserTimelineItem[];
  assistantItems: AssistantTimelineItem[];
  traceItems: TraceTimelineItem[];
}

function AgentIcon({ kind }: { kind: "bot" | "settings" | "send" | "stop" | "newTurn" | "close" }) {
  const paths = {
    bot: "M8 4h4v4 M4 8h16v12H4z M8 13v2 M16 13v2 M1 13h3 M20 13h3",
    settings:
      "M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2 M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
    send: "M22 2L9 15 M22 2l-7 20-6-7-7-6z",
    stop: "M5 5h14v14H5z",
    newTurn: "M3 3h18v14H9l-6 4z M12 7v6 M9 10h6",
    close: "M6 6l12 12 M6 18L18 6",
  };
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[kind]} />
    </svg>
  );
}

function groupTimeline(timeline: readonly AgentTimelineItem[]): TimelineTurn[] {
  const turns: TimelineTurn[] = [];
  const turnsById = new Map<string, TimelineTurn>();
  let currentTurn: TimelineTurn | undefined;

  for (const item of timeline) {
    let turn = item.turnId ? turnsById.get(item.turnId) : undefined;
    if (!turn) {
      if (!item.turnId && item.kind !== "user" && currentTurn) {
        turn = currentTurn;
      } else {
        turn = {
          id: item.turnId ?? `turn-${item.id}`,
          userItems: [],
          assistantItems: [],
          traceItems: [],
        };
        turns.push(turn);
        if (item.turnId) turnsById.set(item.turnId, turn);
      }
    }
    currentTurn = turn;
    if (item.kind === "user") turn.userItems.push(item);
    else if (item.kind === "assistant") turn.assistantItems.push(item);
    else turn.traceItems.push(item);
  }
  return turns;
}

function executionStatus(
  status: Extract<AgentTimelineItem, { kind: "execution" }>["status"],
  messages: AgentWorkspaceMessages,
): string {
  return messages[status] ?? status;
}

function errorGuidance(code: string, messages: AgentWorkspaceMessages): string {
  if (code.includes("transport")) return messages.transportFailureAction;
  if (code.startsWith("model_")) return messages.modelFailureAction;
  if (code.includes("protocol") || code === "invalid_stream_item") {
    return messages.protocolFailureAction;
  }
  if (code.includes("tool")) return messages.toolFailureAction;
  return messages.failureAction;
}

function TimelineItem({
  item,
  messages,
  onResumeInterruptedTurn,
  onKeepPartialResults,
  onUndoPartialResults,
  onContinueTurn,
  canUndoPartialResults = false,
  actionDisabled = false,
}: {
  item: AgentTimelineItem;
  messages: AgentWorkspaceMessages;
  onResumeInterruptedTurn?: () => void;
  onKeepPartialResults?: () => void;
  onUndoPartialResults?: () => void;
  onContinueTurn?: () => void;
  canUndoPartialResults?: boolean;
  actionDisabled?: boolean;
}) {
  if (item.kind === "user") {
    return (
      <div className="ek-editor-react__agent-user-message" data-testid="agent-user-message">
        {item.content}
      </div>
    );
  }
  if (item.kind === "assistant") {
    return (
      <div
        className="ek-editor-react__agent-assistant-message"
        data-testid="agent-assistant-message"
      >
        <AgentFormattedReply content={item.content} />
      </div>
    );
  }
  if (item.kind === "reasoning") {
    return (
      <section className="ek-editor-react__agent-trace-item">
        <strong>{messages.rawReasoning}</strong>
        <p>{item.content}</p>
      </section>
    );
  }
  if (item.kind === "plan") {
    const current = item.versions.find((version) => version.version === item.currentVersion);
    return (
      <section className="ek-editor-react__agent-trace-item" data-testid="agent-plan">
        <strong>
          {messages.plan} · {messages.version} {item.currentVersion}
        </strong>
        <ul>
          {current?.steps.map((step) => (
            <li key={step.stepId}>
              <span>{step.title}</span>
              <span>{messages[step.status]}</span>
            </li>
          ))}
        </ul>
      </section>
    );
  }
  if (item.kind === "execution") {
    return (
      <section className="ek-editor-react__agent-trace-item" data-testid="agent-tool-process">
        <div className="ek-editor-react__agent-trace-heading">
          <code>{item.name}</code>
          <span>{executionStatus(item.status, messages)}</span>
        </div>
        <p>{item.summary}</p>
        {item.arguments || item.result ? (
          <details>
            <summary>
              {messages.arguments} / {messages.result}
            </summary>
            {item.arguments ? <pre>{JSON.stringify(item.arguments, null, 2)}</pre> : null}
            {item.result ? <pre>{JSON.stringify(item.result, null, 2)}</pre> : null}
          </details>
        ) : null}
        {item.status === "reconciliation_required" ? (
          <aside
            className="ek-editor-react__agent-reconciliation"
            data-testid="agent-reconciliation-entry"
          >
            <strong>{messages.reconciliationTitle}</strong>
            <p>{messages.reconciliationHint}</p>
          </aside>
        ) : null}
      </section>
    );
  }
  if (item.kind === "error") {
    return (
      <section
        className="ek-editor-react__agent-trace-item ek-editor-react__agent-trace-item--error"
        data-testid="agent-turn-error"
      >
        <strong>
          {messages.failed} · {item.code}
        </strong>
        <p>{item.message}</p>
        <p className="ek-editor-react__agent-error-guidance" data-testid="agent-error-guidance">
          {errorGuidance(item.code, messages)}
        </p>
      </section>
    );
  }
  if (item.kind === "batch") {
    return (
      <section
        className={`ek-editor-react__agent-trace-item${
          item.status === "partially_completed" ? " ek-editor-react__agent-trace-item--warning" : ""
        }`}
        data-testid={item.status === "partially_completed" ? "agent-partial-batch" : undefined}
      >
        <strong>
          {messages.executionBatch} · {messages[item.status]}
        </strong>
        {item.effects.length > 0 ? (
          <div>
            <p>
              {messages.completedEffects} · {item.committedEffectCount}
            </p>
            <ul>
              {item.effects.map((effect) => (
                <li key={effect.toolCallId}>{effect.summary}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {item.incomplete?.length ? (
          <div>
            <p>
              {messages.incompleteEffects} · {item.incomplete.length}
            </p>
            <ul>
              {item.incomplete.map((effect) => (
                <li key={effect.toolCallId}>{effect.summary}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {item.error ? (
          <p className="ek-editor-react__agent-batch-error">
            <code>{item.error.code}</code> · {item.error.message}
          </p>
        ) : null}
        {onKeepPartialResults && onUndoPartialResults ? (
          <div className="ek-editor-react__agent-safety-actions">
            <button type="button" data-testid="agent-keep-partial" onClick={onKeepPartialResults}>
              {messages.keepResults}
            </button>
            <button
              type="button"
              data-testid="agent-undo-partial"
              disabled={!canUndoPartialResults}
              onClick={onUndoPartialResults}
            >
              {messages.undoBatch}
            </button>
          </div>
        ) : null}
      </section>
    );
  }
  if (item.kind === "budget") {
    return (
      <section className="ek-editor-react__agent-trace-item" data-testid="agent-budget-waiting">
        <strong>
          {messages.budget} · {item.used}/{item.limit}
        </strong>
        <p>{item.summary}</p>
        {onContinueTurn ? (
          <button
            type="button"
            className="ek-editor-react__agent-recovery-action"
            data-testid="agent-continue-turn"
            disabled={actionDisabled}
            onClick={onContinueTurn}
          >
            {messages.continueTurn}
          </button>
        ) : null}
      </section>
    );
  }
  return (
    <section className="ek-editor-react__agent-trace-item" data-testid="agent-turn-interrupted">
      <strong>{messages.interrupted}</strong>
      <p>
        {messages.documentRevisionChanged} · {messages.revision} {item.documentRevision}
      </p>
      {onResumeInterruptedTurn ? (
        <button
          type="button"
          className="ek-editor-react__agent-recovery-action"
          data-testid="agent-resume-interrupted-turn"
          disabled={actionDisabled}
          onClick={onResumeInterruptedTurn}
        >
          {messages.resumeOnLatestRevision}
        </button>
      ) : null}
    </section>
  );
}

function ConversationItem({
  conversation,
  active,
  onNavigate,
  onDelete,
  client,
  messages,
}: {
  conversation: AgentConversationSummary;
  active: boolean;
  onNavigate: (action: { kind: "select" | "archive"; conversationId: string }) => void;
  onDelete: (conversationId: string) => void;
  client: AgentClient;
  messages: AgentWorkspaceMessages;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(conversation.title);

  async function select(): Promise<void> {
    if (active || conversation.status === "archived") return;
    onNavigate({ kind: "select", conversationId: conversation.id });
  }

  async function submitRename(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!title.trim()) return;
    if (await client.renameConversation(conversation.id, title.trim())) setEditing(false);
  }

  async function archive(): Promise<void> {
    onNavigate({ kind: "archive", conversationId: conversation.id });
  }

  return (
    <div
      className="ek-editor-react__agent-conversation-item"
      data-testid="agent-conversation-item"
      data-conversation-id={conversation.id}
    >
      {editing ? (
        <form
          data-testid="agent-conversation-title-form"
          onSubmit={(event) => void submitRename(event)}
        >
          <input
            data-testid="agent-conversation-title-input"
            value={title}
            maxLength={160}
            aria-label={messages.renameConversation}
            onChange={(event) => setTitle(event.currentTarget.value)}
          />
          <button type="submit">{messages.save}</button>
        </form>
      ) : (
        <button
          type="button"
          className={active ? "ek-editor-react__agent-conversation-select--active" : undefined}
          data-testid="agent-conversation-select"
          disabled={conversation.status === "archived"}
          onClick={() => void select()}
        >
          {conversation.title}
        </button>
      )}
      <div className="ek-editor-react__agent-conversation-actions">
        <button
          type="button"
          data-testid="agent-rename-conversation"
          title={messages.renameConversation}
          aria-label={messages.renameConversation}
          onClick={() => setEditing(true)}
        >
          {messages.rename}
        </button>
        {conversation.status === "active" ? (
          <button
            type="button"
            data-testid="agent-archive-conversation"
            title={messages.archiveConversation}
            onClick={() => void archive()}
          >
            {messages.archive}
          </button>
        ) : (
          <button
            type="button"
            data-testid="agent-restore-conversation"
            title={messages.restoreConversation}
            onClick={() => void client.restoreConversation(conversation.id)}
          >
            {messages.restore}
          </button>
        )}
        <button
          type="button"
          data-testid="agent-delete-conversation"
          className="ek-editor-react__agent-danger-action"
          title={messages.deleteConversation}
          onClick={() => onDelete(conversation.id)}
        >
          {messages.delete}
        </button>
      </div>
    </div>
  );
}

export function AgentWorkspace({
  client,
  messages,
  onClose,
  composerState,
}: {
  composerState?: ReturnType<typeof useAgentComposer>;
  onClose?: () => void;
  client: AgentClient;
  messages: AgentWorkspaceMessages;
}) {
  const workspaceRoot = useRef<HTMLElement>(null);
  const confirmationTrigger = useRef<HTMLElement | null>(null);
  function rememberConfirmationFocus(): void {
    confirmationTrigger.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  function restoreConfirmationFocus(event: Event): void {
    event.preventDefault();
    if (confirmationTrigger.current?.isConnected) confirmationTrigger.current.focus();
    else workspaceRoot.current?.focus();
  }
  const subscribe = useCallback((listener: () => void) => client.subscribe(listener), [client]);
  const getSnapshot = useCallback(() => client.getSnapshot(), [client]);
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const [pendingNavigation, setPendingNavigation] = useState<
    { kind: "create" } | { kind: "select" | "archive"; conversationId: string }
  >();
  const [deleteConversationId, setDeleteConversationId] = useState<string>();
  const localComposer = useAgentComposer();
  const { draft, setDraft, sending, setSending } = composerState ?? localComposer;
  const [conversationsOpen, setConversationsOpen] = useState(false);
  const [conversationView, setConversationView] = useState<"active" | "archived">("active");
  const activeConversation = snapshot.conversations.find(
    (conversation) => conversation.id === snapshot.activeConversationId,
  );
  const settingsCapability = client.getConversationSettingsCommandCapability();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pendingSettings, setPendingSettings] = useState<AgentConversationSettings>();
  const [settingsError, setSettingsError] = useState(false);
  const settingsId = useId();
  const effortName = useId();
  const confirmedSettings = activeConversation?.settings ?? settingsCapability?.defaultSettings;
  const settings = pendingSettings ?? confirmedSettings;
  const ready = snapshot.status === "ready";
  const settingsDisabled =
    !ready ||
    Boolean(pendingSettings) ||
    Boolean(snapshot.activeTurn) ||
    !activeConversation?.settings;
  async function updateSettings(next: AgentConversationSettings): Promise<void> {
    if (!settingsCapability || !activeConversation || settingsDisabled) return;
    setPendingSettings(next);
    setSettingsError(false);
    try {
      if (!(await settingsCapability.update(activeConversation.id, next))) setSettingsError(true);
    } catch {
      setSettingsError(true);
    } finally {
      setPendingSettings(undefined);
    }
  }
  async function updateBudget(
    key: "modelContinuations" | "toolCalls",
    value: number,
  ): Promise<void> {
    if (!settings || !Number.isSafeInteger(value) || value < 1) return;
    await updateSettings({ ...settings, [key]: value });
  }
  const visibleConversations = snapshot.conversations.filter(
    (conversation) => conversation.status === conversationView,
  );
  const turns = groupTimeline(snapshot.timeline);
  const canUndoPartialResults = snapshot.partialTurn ? client.canUndoPartialResults() : false;
  const writeLeaseLabel =
    snapshot.writeLease.status === "owned"
      ? messages.writeLeaseOwned
      : snapshot.writeLease.status === "other"
        ? messages.writeLeaseOther
        : messages.writeLeaseAvailable;
  const writeLeaseActionLabel =
    snapshot.writeLease.status === "owned"
      ? messages.releaseWriteLease
      : snapshot.writeLease.status === "other"
        ? messages.takeoverWriteLease
        : messages.acquireWriteLease;

  async function runClientAction(action: () => Promise<unknown>, allowed: boolean): Promise<void> {
    if (!allowed || sending) return;
    setSending(true);
    try {
      await action();
    } finally {
      setSending(false);
    }
  }

  async function send(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!ready || sending || !draft.trim()) return;
    setSending(true);
    try {
      if (await client.sendMessage(draft.trim())) setDraft("");
    } finally {
      setSending(false);
    }
  }

  async function stop(): Promise<void> {
    if (!ready || sending || !snapshot.activeTurn) return;
    setSending(true);
    try {
      await client.stopTurn();
    } finally {
      setSending(false);
    }
  }

  async function navigate(
    action: NonNullable<typeof pendingNavigation>,
    stop = false,
  ): Promise<void> {
    if (!ready || sending) return;
    if (
      snapshot.activeTurn &&
      (action.kind !== "archive" || action.conversationId === snapshot.activeConversationId) &&
      !stop
    ) {
      setPendingNavigation(action);
      return;
    }
    setSending(true);
    try {
      const accepted =
        action.kind === "create"
          ? Boolean(await (stop ? client.stopAndCreateConversation() : client.createConversation()))
          : action.kind === "select"
            ? await (stop
                ? client.stopAndSelectConversation(action.conversationId)
                : client.selectConversation(action.conversationId))
            : await (stop
                ? client.stopAndArchiveConversation(action.conversationId)
                : client.archiveConversation(action.conversationId));
      if (accepted) {
        setPendingNavigation(undefined);
        if (action.kind === "create") setConversationView("active");
      }
    } finally {
      setSending(false);
    }
  }

  function resolveClarification(candidateId: string): Promise<void> {
    return runClientAction(() => client.resolveClarification(candidateId), ready);
  }

  function resolveActionProposal(decision: "approved" | "rejected"): Promise<void> {
    return runClientAction(
      () =>
        decision === "approved" ? client.approveActionProposal() : client.rejectActionProposal(),
      ready,
    );
  }

  function resumeInterruptedTurn(): Promise<void> {
    return runClientAction(() => client.resumeInterruptedTurn(), ready);
  }

  function continueTurn(): Promise<void> {
    return runClientAction(() => client.continueTurn(), ready);
  }

  function reconnect(): Promise<void> {
    return runClientAction(() => client.start(), snapshot.status === "error");
  }

  function changeWriteLease(): Promise<void> {
    if (snapshot.writeLease.status === "owned") {
      return runClientAction(() => client.releaseWriteLease(), ready);
    }
    if (snapshot.writeLease.status === "other") {
      return runClientAction(() => client.takeoverWriteLease(), ready);
    }
    return runClientAction(() => client.acquireWriteLease(), ready);
  }

  return (
    <section
      ref={workspaceRoot}
      tabIndex={-1}
      className="ek-agent-workspace ek-editor-react__agent-workspace"
      data-testid="agent-workspace"
    >
      <header className="ek-editor-react__agent-header">
        <button
          type="button"
          data-testid="agent-conversation-menu"
          aria-expanded={conversationsOpen}
          onClick={() => {
            setConversationsOpen((open) => !open);
            setSettingsOpen(false);
          }}
        >
          <AgentIcon kind="bot" />
          <span>{activeConversation?.title ?? messages.title}</span>
          <span aria-hidden="true">▾</span>
        </button>
        {settingsCapability ? (
          <button
            type="button"
            data-testid="agent-thinking-settings-button"
            aria-label={messages.thinkingSettings}
            aria-expanded={settingsOpen}
            aria-controls={settingsId}
            onClick={() => {
              setSettingsOpen(!settingsOpen);
              setConversationsOpen(false);
              setSettingsError(false);
            }}
          >
            <AgentIcon kind="settings" />
          </button>
        ) : null}
        {onClose ? (
          <button
            type="button"
            data-testid="agent-workspace-close"
            aria-label={messages.close}
            onClick={onClose}
          >
            <AgentIcon kind="close" />
          </button>
        ) : null}
        <span
          role="status"
          className={`ek-editor-react__agent-status ek-editor-react__agent-status--${snapshot.status}`}
        >
          {messages[snapshot.status]}
        </span>
      </header>

      {settingsOpen && settingsCapability && settings ? (
        <section
          id={settingsId}
          className="ek-editor-react__agent-settings"
          aria-label={messages.thinkingSettings}
          aria-busy={Boolean(pendingSettings)}
        >
          <div className="ek-editor-react__agent-setting-row">
            <div>
              <strong>{messages.thinkingMode}</strong>
              <p>
                {settings.thinkingMode === "enabled"
                  ? messages.thinkingEnabled
                  : messages.thinkingDisabled}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              data-testid="agent-thinking-mode-toggle"
              aria-label={messages.thinkingMode}
              aria-checked={settings.thinkingMode === "enabled"}
              disabled={settingsDisabled}
              onClick={() =>
                void updateSettings({
                  ...settings,
                  thinkingMode: settings.thinkingMode === "enabled" ? "disabled" : "enabled",
                })
              }
            >
              <span aria-hidden="true" />
            </button>
          </div>
          <fieldset>
            <legend>{messages.reasoningEffort}</legend>
            <div className="ek-editor-react__agent-efforts">
              {(["low", "high", "max"] as AgentReasoningEffort[])
                .filter((effort) => settingsCapability.supportedEfforts.includes(effort))
                .map((effort) => (
                  <label key={effort}>
                    <input
                      type="radio"
                      name={effortName}
                      value={effort}
                      checked={settings.reasoningEffort === effort}
                      disabled={settingsDisabled || settings.thinkingMode === "disabled"}
                      onChange={() => void updateSettings({ ...settings, reasoningEffort: effort })}
                    />
                    <span>
                      {effort === "low"
                        ? messages.reasoningEffortLow
                        : effort === "high"
                          ? messages.reasoningEffortHigh
                          : messages.reasoningEffortMax}
                    </span>
                  </label>
                ))}
            </div>
          </fieldset>
          <div className="ek-editor-react__agent-setting-budgets">
            <label>
              <span>{messages.modelContinuationsLimit}</span>
              <input
                type="number"
                min={1}
                max={settingsCapability.defaultSettings.modelContinuations ?? 50}
                value={
                  settings.modelContinuations ??
                  settingsCapability.defaultSettings.modelContinuations ??
                  50
                }
                disabled={settingsDisabled}
                data-testid="agent-model-continuations-limit"
                onChange={(event) =>
                  void updateBudget("modelContinuations", event.currentTarget.valueAsNumber)
                }
              />
            </label>
            <label>
              <span>{messages.toolCallsLimit}</span>
              <input
                type="number"
                min={1}
                max={settingsCapability.defaultSettings.toolCalls ?? 200}
                value={settings.toolCalls ?? settingsCapability.defaultSettings.toolCalls ?? 200}
                disabled={settingsDisabled}
                data-testid="agent-tool-calls-limit"
                onChange={(event) =>
                  void updateBudget("toolCalls", event.currentTarget.valueAsNumber)
                }
              />
            </label>
          </div>
          {pendingSettings ? <p role="status">{messages.thinkingSaving}</p> : null}
          {settingsError ? <p role="alert">{messages.thinkingUpdateFailed}</p> : null}
        </section>
      ) : null}

      <div className="ek-editor-react__agent-write-lease" data-testid="agent-write-lease">
        <span>{writeLeaseLabel}</span>
        <button
          type="button"
          data-testid="agent-write-lease-action"
          disabled={!ready || sending}
          title={writeLeaseActionLabel}
          onClick={() => void changeWriteLease()}
        >
          {writeLeaseActionLabel}
        </button>
      </div>

      {snapshot.status === "error" ? (
        <section
          className="ek-editor-react__agent-connection-recovery"
          data-testid="agent-connection-recovery"
        >
          <div>
            <strong>{messages.connectionFailed}</strong>
            <p>{messages.reconnectHint}</p>
          </div>
          <button
            type="button"
            data-testid="agent-reconnect"
            disabled={sending}
            onClick={() => void reconnect()}
          >
            {messages.reconnect}
          </button>
        </section>
      ) : null}

      {conversationsOpen ? (
        <section
          className="ek-editor-react__agent-conversations"
          aria-label={messages.conversations}
        >
          <div className="ek-editor-react__agent-conversation-toolbar">
            <div role="tablist" aria-label={messages.conversations}>
              <button
                type="button"
                role="tab"
                aria-selected={conversationView === "active"}
                onClick={() => setConversationView("active")}
              >
                {messages.activeConversations}
              </button>
              <button
                type="button"
                role="tab"
                data-testid="agent-show-archived"
                aria-selected={conversationView === "archived"}
                onClick={() => setConversationView("archived")}
              >
                {messages.archivedConversations}
              </button>
            </div>
            <button
              type="button"
              data-testid="agent-new-conversation"
              disabled={!ready}
              onClick={() => void navigate({ kind: "create" })}
            >
              {messages.newConversation}
            </button>
          </div>
          <div className="ek-editor-react__agent-conversation-list">
            {visibleConversations.length === 0 ? (
              <p className="ek-editor-react__agent-empty">{messages.emptyConversations}</p>
            ) : (
              visibleConversations.map((conversation) => (
                <ConversationItem
                  key={conversation.id}
                  conversation={conversation}
                  active={conversation.id === snapshot.activeConversationId}
                  onNavigate={(action) => void navigate(action)}
                  onDelete={setDeleteConversationId}
                  client={client}
                  messages={messages}
                />
              ))
            )}
          </div>
        </section>
      ) : null}

      <div className="ek-editor-react__agent-timeline" aria-live="polite">
        {turns.length === 0 ? (
          <p className="ek-editor-react__agent-empty">{messages.emptyTimeline}</p>
        ) : (
          turns.map((turn) => (
            <div key={turn.id} className="ek-editor-react__agent-turn">
              {turn.userItems.map((item) => (
                <TimelineItem key={item.id} item={item} messages={messages} />
              ))}
              {turn.traceItems.length > 0 ? (
                <details open data-testid="agent-execution-trace">
                  <summary>{messages.executionTrace}</summary>
                  <div className="ek-editor-react__agent-trace-list">
                    {turn.traceItems.map((item) => (
                      <TimelineItem
                        key={item.id}
                        item={item}
                        messages={messages}
                        actionDisabled={!ready || sending}
                        onResumeInterruptedTurn={
                          item.kind === "interruption" &&
                          snapshot.activeTurn?.status === "interrupted" &&
                          snapshot.activeTurn.id === item.turnId
                            ? () => void resumeInterruptedTurn()
                            : undefined
                        }
                        onKeepPartialResults={
                          item.kind === "batch" &&
                          item.status === "partially_completed" &&
                          snapshot.partialTurn?.batchId === item.batchId
                            ? () => client.keepPartialResults()
                            : undefined
                        }
                        onUndoPartialResults={
                          item.kind === "batch" &&
                          item.status === "partially_completed" &&
                          snapshot.partialTurn?.batchId === item.batchId
                            ? () => client.undoPartialResults()
                            : undefined
                        }
                        onContinueTurn={
                          item.kind === "budget" &&
                          snapshot.activeTurn?.status === "awaiting_continue" &&
                          snapshot.activeTurn.id === item.turnId &&
                          snapshot.activeTurn.batchId === item.batchId
                            ? () => void continueTurn()
                            : undefined
                        }
                        canUndoPartialResults={canUndoPartialResults}
                      />
                    ))}
                  </div>
                </details>
              ) : null}
              {turn.assistantItems.map((item) => (
                <TimelineItem key={item.id} item={item} messages={messages} />
              ))}
            </div>
          ))
        )}
      </div>

      {snapshot.pendingClarification ? (
        <section className="ek-editor-react__agent-safety-panel" data-testid="agent-clarification">
          <strong>{messages.clarification}</strong>
          <div className="ek-editor-react__agent-safety-options">
            {snapshot.pendingClarification.candidates.map((candidate) => (
              <button
                key={candidate.candidateId}
                type="button"
                data-testid="agent-clarification-candidate"
                disabled={!ready || sending}
                aria-label={`${messages.chooseCandidate}: ${candidate.label}`}
                onClick={() => void resolveClarification(candidate.candidateId)}
              >
                {candidate.label}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {snapshot.pendingApproval ? (
        <section className="ek-editor-react__agent-safety-panel" data-testid="agent-approval-gate">
          <strong>
            {messages.approvalRequired} · {snapshot.pendingApproval.proposal.toolName}
          </strong>
          <p>{snapshot.pendingApproval.proposal.impact.summary}</p>
          <p>
            {messages.revision} {snapshot.pendingApproval.proposal.documentRevision}
          </p>
          <div className="ek-editor-react__agent-proposal-targets">
            <span>{messages.approvalTargets}</span>
            {snapshot.pendingApproval.proposal.targetIds.map((targetId) => (
              <code key={targetId}>{targetId}</code>
            ))}
          </div>
          <pre>{JSON.stringify(snapshot.pendingApproval.proposal.arguments, null, 2)}</pre>
          <div className="ek-editor-react__agent-safety-actions">
            <button
              type="button"
              data-testid="agent-approve-action"
              disabled={!ready || sending}
              onClick={() => void resolveActionProposal("approved")}
            >
              {messages.approveAction}
            </button>
            <button
              type="button"
              data-testid="agent-reject-action"
              className="ek-editor-react__agent-safety-action--danger"
              disabled={!ready || sending}
              onClick={() => void resolveActionProposal("rejected")}
            >
              {messages.rejectAction}
            </button>
          </div>
        </section>
      ) : null}

      {snapshot.activeTurn?.status === "awaiting_write_lease" ? (
        <section
          className="ek-editor-react__agent-safety-panel"
          data-testid="agent-write-lease-waiting"
        >
          <strong>{messages.awaitingWriteLease}</strong>
          <p>{messages.awaitingWriteLeaseHint}</p>
        </section>
      ) : null}

      <form
        className="ek-editor-react__agent-composer"
        data-testid="agent-message-form"
        onSubmit={(event) => void send(event)}
      >
        <div className="ek-editor-react__agent-composer-body">
          <textarea
            data-testid="agent-message-input"
            value={draft}
            rows={2}
            aria-label={messages.title}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.ctrlKey &&
                !event.altKey &&
                !event.metaKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder={messages.inputPlaceholder}
            disabled={!ready || sending}
            onChange={(event) => setDraft(event.currentTarget.value)}
          />
          <div>
            {snapshot.activeTurn ? (
              <button
                type="button"
                data-testid="agent-stop-turn"
                className="ek-editor-react__agent-stop"
                aria-label={messages.stop}
                title={messages.stop}
                disabled={!ready || sending || snapshot.activeTurn.status === "stopping"}
                onClick={() => void stop()}
              >
                <AgentIcon kind="stop" />
              </button>
            ) : null}
            {snapshot.activeTurn ? (
              <button
                type="button"
                data-testid="agent-stop-and-start-turn"
                aria-label={messages.stopAndStart}
                title={messages.stopAndStart}
                disabled={!ready || sending || !draft.trim()}
                onClick={() =>
                  void runClientAction(
                    async () => {
                      if (await client.stopAndStartNewTurn(draft.trim())) setDraft("");
                    },
                    ready && Boolean(draft.trim()),
                  )
                }
              >
                <AgentIcon kind="newTurn" />
              </button>
            ) : null}
            <button
              type="submit"
              aria-label={messages.send}
              title={messages.send}
              disabled={!ready || sending || !draft.trim()}
            >
              <AgentIcon kind="send" />
            </button>
          </div>
        </div>
      </form>
      <Sheet
        open={Boolean(pendingNavigation)}
        onOpenChange={(open) => {
          if (!open) setPendingNavigation(undefined);
        }}
      >
        <SheetOverlay className="ek-agent-confirmation-backdrop">
          <SheetContent
            role="alertdialog"
            data-testid="agent-switch-confirmation"
            className="ek-agent-confirmation"
            aria-describedby={undefined}
            onOpenAutoFocus={rememberConfirmationFocus}
            onCloseAutoFocus={restoreConfirmationFocus}
          >
            <SheetTitle>{messages.switchConversationTitle}</SheetTitle>
            <p>{messages.switchConversationBody}</p>
            <div>
              <button
                type="button"
                data-testid="agent-stay-current"
                onClick={() => setPendingNavigation(undefined)}
              >
                {messages.stayCurrent}
              </button>
              <button
                type="button"
                data-testid="agent-stop-and-switch"
                disabled={sending}
                onClick={() => pendingNavigation && void navigate(pendingNavigation, true)}
              >
                {messages.stopAndSwitch}
              </button>
            </div>
          </SheetContent>
        </SheetOverlay>
      </Sheet>
      <Sheet
        open={Boolean(deleteConversationId)}
        onOpenChange={(open) => {
          if (!open) setDeleteConversationId(undefined);
        }}
      >
        <SheetOverlay className="ek-agent-confirmation-backdrop">
          <SheetContent
            role="alertdialog"
            data-testid="agent-delete-confirmation"
            className="ek-agent-confirmation"
            aria-describedby={undefined}
            onOpenAutoFocus={rememberConfirmationFocus}
            onCloseAutoFocus={restoreConfirmationFocus}
          >
            <SheetTitle>{messages.deleteConversationTitle}</SheetTitle>
            <p>{messages.deleteConversationBody}</p>
            <div>
              <button type="button" onClick={() => setDeleteConversationId(undefined)}>
                {messages.cancel}
              </button>
              <button
                type="button"
                data-testid="agent-confirm-delete"
                disabled={sending}
                onClick={() =>
                  void runClientAction(async () => {
                    if (
                      deleteConversationId &&
                      (await client.deleteConversation(deleteConversationId))
                    )
                      setDeleteConversationId(undefined);
                  }, ready)
                }
              >
                {messages.confirmDelete}
              </button>
            </div>
          </SheetContent>
        </SheetOverlay>
      </Sheet>
    </section>
  );
}
