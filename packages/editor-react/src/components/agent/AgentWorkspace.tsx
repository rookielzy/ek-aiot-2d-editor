import type {
  AgentClient,
  AgentConversationSummary,
  AgentTimelineItem,
} from "@ek-aiot/2d-editor-agent";
import { useCallback, useState, useSyncExternalStore, type FormEvent } from "react";

import type { ReactEditorMessages } from "../../i18n/messages";
import { AgentFormattedReply } from "./AgentFormattedReply";

type AgentWorkspaceMessages = ReactEditorMessages["agentWorkspace"];
type UserTimelineItem = Extract<AgentTimelineItem, { kind: "user" }>;
type AssistantTimelineItem = Extract<AgentTimelineItem, { kind: "assistant" }>;
type TraceTimelineItem = Exclude<AgentTimelineItem, UserTimelineItem | AssistantTimelineItem>;

interface TimelineTurn {
  id: string;
  userItems: UserTimelineItem[];
  assistantItems: AssistantTimelineItem[];
  traceItems: TraceTimelineItem[];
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

function TimelineItem({
  item,
  messages,
}: {
  item: AgentTimelineItem;
  messages: AgentWorkspaceMessages;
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
      </section>
    );
  }
  if (item.kind === "error") {
    return (
      <section className="ek-editor-react__agent-trace-item ek-editor-react__agent-trace-item--error">
        <strong>{item.code}</strong>
        <p>{item.message}</p>
      </section>
    );
  }
  if (item.kind === "batch") {
    return (
      <section className="ek-editor-react__agent-trace-item">
        <strong>
          {messages.executionBatch} · {messages[item.status]}
        </strong>
        <ul>
          {item.effects.map((effect) => (
            <li key={effect.toolCallId}>{effect.summary}</li>
          ))}
        </ul>
      </section>
    );
  }
  if (item.kind === "budget") {
    return (
      <section className="ek-editor-react__agent-trace-item">
        <strong>
          {messages.budget} · {item.used}/{item.limit}
        </strong>
        <p>{item.summary}</p>
      </section>
    );
  }
  return (
    <section className="ek-editor-react__agent-trace-item">
      <strong>{messages.interrupted}</strong>
      <p>
        {messages.documentRevisionChanged} · {messages.version} {item.documentRevision}
      </p>
    </section>
  );
}

function ConversationItem({
  conversation,
  active,
  activeTurn,
  client,
  messages,
}: {
  conversation: AgentConversationSummary;
  active: boolean;
  activeTurn: boolean;
  client: AgentClient;
  messages: AgentWorkspaceMessages;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(conversation.title);

  async function select(): Promise<void> {
    if (active || conversation.status === "archived") return;
    if (activeTurn) await client.stopAndSelectConversation(conversation.id);
    else await client.selectConversation(conversation.id);
  }

  async function submitRename(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!title.trim()) return;
    if (await client.renameConversation(conversation.id, title.trim())) setEditing(false);
  }

  async function archive(): Promise<void> {
    if (active && activeTurn) await client.stopAndArchiveConversation(conversation.id);
    else await client.archiveConversation(conversation.id);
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
          onClick={() => void client.deleteConversation(conversation.id)}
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
}: {
  client: AgentClient;
  messages: AgentWorkspaceMessages;
}) {
  const subscribe = useCallback((listener: () => void) => client.subscribe(listener), [client]);
  const getSnapshot = useCallback(() => client.getSnapshot(), [client]);
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [conversationsOpen, setConversationsOpen] = useState(false);
  const [conversationView, setConversationView] = useState<"active" | "archived">("active");
  const activeConversation = snapshot.conversations.find(
    (conversation) => conversation.id === snapshot.activeConversationId,
  );
  const ready = snapshot.status === "ready";
  const visibleConversations = snapshot.conversations.filter(
    (conversation) => conversation.status === conversationView,
  );
  const turns = groupTimeline(snapshot.timeline);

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

  async function createConversation(): Promise<void> {
    if (snapshot.activeTurn && snapshot.activeTurn.status !== "stopping") {
      await client.stopAndCreateConversation();
    } else {
      await client.createConversation();
    }
    setConversationView("active");
  }

  return (
    <section className="ek-editor-react__agent-workspace" data-testid="agent-workspace">
      <header className="ek-editor-react__agent-header">
        <button
          type="button"
          data-testid="agent-conversation-menu"
          aria-expanded={conversationsOpen}
          onClick={() => setConversationsOpen((open) => !open)}
        >
          <span>{activeConversation?.title ?? messages.title}</span>
          <span aria-hidden="true">▾</span>
        </button>
        <span
          className={`ek-editor-react__agent-status ek-editor-react__agent-status--${snapshot.status}`}
        >
          {messages[snapshot.status]}
        </span>
      </header>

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
              onClick={() => void createConversation()}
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
                  activeTurn={Boolean(snapshot.activeTurn)}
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
                      <TimelineItem key={item.id} item={item} messages={messages} />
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

      <form
        className="ek-editor-react__agent-composer"
        data-testid="agent-message-form"
        onSubmit={(event) => void send(event)}
      >
        <textarea
          data-testid="agent-message-input"
          value={draft}
          rows={3}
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
              disabled={!ready || sending}
              onClick={() => void stop()}
            >
              {messages.stop}
            </button>
          ) : null}
          <button type="submit" disabled={!ready || sending || !draft.trim()}>
            {messages.send}
          </button>
        </div>
      </form>
    </section>
  );
}
