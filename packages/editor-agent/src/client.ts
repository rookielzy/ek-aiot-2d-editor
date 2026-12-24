import { createUuid } from "@ek-aiot/uuid";
import {
  AGENT_PROTOCOL_V2,
  AGENT_TOOL_CATALOG_VERSION,
  DEFAULT_MODEL_CONTINUATIONS,
  DEFAULT_TOOL_CALLS,
  SUPPORTED_AGENT_PROTOCOL_VERSIONS,
  isPersistentCanvasToolCall,
  negotiateAgentProtocol,
  parseAgentEditorToolResult,
  parseAgentStreamItem,
  type ActionProposal,
  type ActiveContentBlock,
  type ActiveContentSnapshot,
  type AgentAutonomyBudget,
  type AgentCommand,
  type AgentConversationSettings,
  type AgentEditorToolCall,
  type AgentEditorToolResult,
  type AgentExecutionReceipt,
  type ContentDelta,
  type AgentEvent,
  type AgentEventSubscription,
  type AgentPlanStep,
  type AgentProtocolNegotiation,
  type AgentReasoningEffort,
  type AgentStreamItem,
  type AgentThinkingMode,
  type AgentWriteLease,
} from "@ek-aiot/agent-protocol";

export interface AgentExecutionBatchEffect {
  toolCallId: string;
  name: AgentEditorToolCall["name"];
  summary: string;
}

import type { AgentClientConfig, AgentDiagnostic } from "./config";
import type { AgentClientToolPort, AgentHighlightCandidate } from "./tool-port";
import {
  createActionProposal,
  evaluateAgentToolRisk,
  isActionProposalCurrent,
} from "./risk-policy";

export type AgentTimelineItem =
  | { id: string; turnId?: string; kind: "user"; content: string; steering?: true }
  | { id: string; turnId?: string; kind: "reasoning"; content: string }
  | { id: string; turnId?: string; kind: "assistant"; content: string }
  | { id: string; turnId?: string; kind: "error"; code: string; message: string }
  | {
      id: string;
      turnId?: string;
      kind: "execution";
      name: string;
      summary: string;
      status:
        | "running"
        | "awaiting_approval"
        | "awaiting_clarification"
        | "completed"
        | "rejected"
        | "expired"
        | "reconciliation_required"
        | "failed";
      arguments?: AgentEditorToolCall["arguments"];
      result?: AgentEditorToolResult;
      proposal?: ActionProposal;
    }
  | {
      id: string;
      turnId: string;
      batchId?: string;
      kind: "plan";
      currentVersion: number;
      versions: AgentPlanVersion[];
    }
  | {
      id: string;
      turnId: string;
      batchId?: string;
      kind: "budget";
      exhausted: "model_continuations" | "tool_calls" | "runtime_ms";
      used: number;
      limit: number;
      summary: string;
    }
  | {
      id: string;
      turnId: string;
      batchId: string;
      kind: "batch";
      status: "in_progress" | "partially_completed" | "completed" | "kept" | "undone";
      effects: AgentExecutionBatchEffect[];
      committedEffectCount: number;
      incomplete?: AgentExecutionBatchEffect[];
      error?: { code: string; message: string };
    }
  | {
      id: string;
      turnId: string;
      batchId?: string;
      kind: "interruption";
      reason: "document_revision_changed";
      previousDocumentRevision: number;
      documentRevision: number;
    };

type AgentBatchTimelineItem = Extract<AgentTimelineItem, { kind: "batch" }>;

export interface AgentPlanVersion {
  version: number;
  previousVersion?: number;
  change: "created" | "replanned" | "step_updated";
  steps: AgentPlanStep[];
}

export interface AgentConversationSummary {
  id: string;
  title: string;
  status: "active" | "archived";
  updatedAt: string;
  lastUsedAt: string;
  settings?: Readonly<AgentConversationSettings>;
}

export interface AgentClientSnapshot {
  status: "idle" | "connecting" | "ready" | "error" | "disposed";
  cursor?: string;
  conversations: AgentConversationSummary[];
  activeConversationId?: string;
  activeTurn?: AgentTurnSummary;
  partialTurn?: AgentPartialTurnSummary;
  pendingClarification?: AgentPendingClarification;
  pendingApproval?: AgentPendingApproval;
  writeLease: AgentWriteLeaseState;
  timeline: AgentTimelineItem[];
}

export type AgentWriteLeaseState =
  | { status: "none" }
  | (AgentWriteLease & { status: "owned" | "other" });

export interface AgentPendingClarification {
  turnId: string;
  toolCallId: string;
  candidates: AgentHighlightCandidate[];
}

export interface AgentPendingApproval {
  turnId: string;
  proposal: ActionProposal;
}

export type AgentTurnStatus =
  | "queued"
  | "running"
  | "awaiting_approval"
  | "awaiting_clarification"
  | "awaiting_tool_result"
  | "awaiting_write_lease"
  | "awaiting_continue"
  | "interrupted"
  | "stopping";

export interface AgentTurnSummary {
  id: string;
  conversationId: string;
  status: AgentTurnStatus;
  batchId?: string;
  continueBudget?: AgentAutonomyBudget;
}

export interface AgentPartialTurnSummary {
  id: string;
  conversationId: string;
  batchId: string;
  completed: AgentExecutionBatchEffect[];
  incomplete: AgentExecutionBatchEffect[];
  error: { code: string; message: string };
}

export interface AgentClient {
  getSnapshot(): Readonly<AgentClientSnapshot>;
  subscribe(listener: () => void): () => void;
  getConversationSettingsCommandCapability():
    | Readonly<AgentConversationSettingsCommandCapability>
    | undefined;
  start(): Promise<boolean>;
  createConversation(): Promise<string>;
  selectConversation(conversationId: string): Promise<boolean>;
  renameConversation(conversationId: string, title: string): Promise<boolean>;
  archiveConversation(conversationId: string): Promise<boolean>;
  restoreConversation(conversationId: string): Promise<boolean>;
  deleteConversation(conversationId: string): Promise<boolean>;
  sendMessage(content: string): Promise<boolean>;
  stopTurn(): Promise<boolean>;
  continueTurn(): Promise<boolean>;
  keepPartialResults(): boolean;
  canUndoPartialResults(): boolean;
  undoPartialResults(): boolean;
  resolveClarification(candidateId: string): Promise<boolean>;
  invalidateClarification(documentRevision: number): Promise<boolean>;
  approveActionProposal(): Promise<boolean>;
  rejectActionProposal(): Promise<boolean>;
  invalidateApproval(documentRevision: number): Promise<boolean>;
  notifyDocumentRevisionChanged(documentRevision: number): Promise<boolean>;
  resumeInterruptedTurn(): Promise<boolean>;
  acquireWriteLease(): Promise<boolean>;
  renewWriteLease(): Promise<boolean>;
  releaseWriteLease(): Promise<boolean>;
  takeoverWriteLease(): Promise<boolean>;
  clearHighlights(): void;
  stopAndStartNewTurn(content: string): Promise<boolean>;
  stopAndSelectConversation(conversationId: string): Promise<boolean>;
  stopAndCreateConversation(): Promise<string | undefined>;
  stopAndArchiveConversation(conversationId: string): Promise<boolean>;
  dispose(): void;
}

export interface AgentConversationSettingsCommandCapability {
  supportedModes: readonly AgentThinkingMode[];
  supportedEfforts: readonly AgentReasoningEffort[];
  defaultSettings: Readonly<AgentConversationSettings>;
  update(conversationId: string, settings: AgentConversationSettings): Promise<boolean>;
}

export interface CreateAgentClientOptions<TDocument = unknown> {
  config: AgentClientConfig<TDocument>;
  toolPort?: AgentClientToolPort<TDocument>;
  createId?: () => string;
  ownerId?: string;
  clock?: () => Date;
  writeLeaseRenewIntervalMs?: number;
}

function rejected(acceptance: { status: string; outcome?: string }): boolean {
  return acceptance.status === "rejected" || acceptance.outcome === "rejected";
}

function findBatchTimelineItem(
  timeline: AgentTimelineItem[] | undefined,
  batchId: string,
): AgentBatchTimelineItem | undefined {
  const item = timeline?.find(
    (candidate) => candidate.kind === "batch" && candidate.id === batchId,
  );
  return item?.kind === "batch" ? item : undefined;
}

function upsertBatchTimelineItem(
  timeline: AgentTimelineItem[],
  item: AgentBatchTimelineItem,
): void {
  const existingIndex = timeline.findIndex(
    (candidate) => candidate.kind === "batch" && candidate.id === item.id,
  );
  if (existingIndex === -1) timeline.push(item);
  else timeline.splice(existingIndex, 1, item);
}

function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== "object" || Object.isFrozen(value)) return value;
  for (const nested of Object.values(value)) deepFreeze(nested);
  return Object.freeze(value);
}

export function createAgentClient<TDocument = unknown>(
  options: CreateAgentClientOptions<TDocument>,
): AgentClient {
  const listeners = new Set<() => void>();
  let currentSnapshot: AgentClientSnapshot;
  let publishedSnapshot: Readonly<AgentClientSnapshot>;

  function notifyListeners(): void {
    for (const listener of listeners) listener();
  }

  function proxiedSnapshot(value: AgentClientSnapshot): AgentClientSnapshot {
    return new Proxy(value, {
      set(_target, property: keyof AgentClientSnapshot, nextValue): boolean {
        const nextSnapshot = { ...currentSnapshot, [property]: nextValue };
        currentSnapshot = proxiedSnapshot(nextSnapshot);
        publishedSnapshot = deepFreeze(structuredClone(nextSnapshot));
        notifyListeners();
        return true;
      },
    });
  }

  function replaceSnapshot(value: AgentClientSnapshot): void {
    currentSnapshot = proxiedSnapshot(value);
    publishedSnapshot = deepFreeze(structuredClone(value));
    notifyListeners();
  }

  const initialSnapshot: AgentClientSnapshot = {
    status: "idle",
    conversations: [],
    writeLease: { status: "none" },
    timeline: [],
  };
  currentSnapshot = proxiedSnapshot(initialSnapshot);
  publishedSnapshot = deepFreeze(structuredClone(initialSnapshot));
  const state = {
    get value(): AgentClientSnapshot {
      return currentSnapshot;
    },
    set value(value: AgentClientSnapshot) {
      replaceSnapshot(value);
    },
  };
  const conversations = new Map<string, AgentConversationSummary>();
  const timelines = new Map<string, AgentTimelineItem[]>();
  const activeTurns = new Map<string, AgentTurnSummary>();
  const partialTurns = new Map<string, AgentPartialTurnSummary>();
  const deletedConversationIds = new Set<string>();
  const seenEventIds = new Set<string>();
  const pendingConversationSettingsEvents = new Map<string, boolean>();
  const activeBlocks = new Map<string, ActiveContentBlock & { text: string }>();
  const supersededAttempts = new Map<string, Set<string>>();
  const editorToolRuns = new Map<
    string,
    {
      result: AgentEditorToolResult;
      commandId?: string;
      receipt?: AgentExecutionReceipt;
    }
  >();
  const editorToolExecutions = new Map<string, Promise<void>>();
  const approvalRecords = new Map<
    string,
    {
      turnId: string;
      proposal: ActionProposal;
      decision: "pending" | "approved" | "rejected" | "expired";
    }
  >();
  const proposalIdsByToolCall = new Map<string, string>();
  const turnBatchIds = new Map<string, string>();
  const interruptedTurnIds = new Set<string>();
  const stoppedTurnIds = new Set<string>();
  const replayEditorRequests = new Map<
    string,
    {
      event: Extract<AgentEvent, { eventType: "tool_call.requested" }>;
      timeline: AgentTimelineItem[];
    }
  >();
  const createId = options.createId ?? createUuid;
  const ownerId = options.ownerId ?? createUuid();
  const clock = options.clock ?? (() => new Date());
  const writeLeaseRenewIntervalMs = options.writeLeaseRenewIntervalMs ?? 10_000;
  if (!Number.isSafeInteger(writeLeaseRenewIntervalMs) || writeLeaseRenewIntervalMs < 1) {
    throw new Error("writeLeaseRenewIntervalMs must be a positive safe integer.");
  }
  let subscription: AgentEventSubscription | undefined;
  let writeLeaseRenewalTimer: ReturnType<typeof setInterval> | undefined;
  let writeLeaseExpiryTimer: ReturnType<typeof setTimeout> | undefined;
  let writeLeaseRenewalInFlight = false;
  let startPromise: Promise<boolean> | undefined;
  let protocolNegotiation: AgentProtocolNegotiation | undefined;
  let conversationSettingsCommandCapability:
    | Readonly<AgentConversationSettingsCommandCapability>
    | undefined;
  let disposed = false;
  let replayCaughtUp = false;
  let documentRevision = options.toolPort?.getDocumentRevision?.() ?? 0;
  let agentDocumentMutationDepth = 0;

  function unsubscribeTransport(): void {
    const currentSubscription = subscription;
    subscription = undefined;
    currentSubscription?.unsubscribe();
  }

  function report(diagnostic: AgentDiagnostic): void {
    options.config.onDiagnostic(diagnostic);
  }

  function negotiatedProtocolVersion(): AgentProtocolNegotiation["protocolVersion"] {
    if (!protocolNegotiation) throw new Error("Agent protocol has not been negotiated.");
    return protocolNegotiation.protocolVersion;
  }

  function exposeNegotiatedCapabilities(negotiation: AgentProtocolNegotiation): void {
    protocolNegotiation = negotiation;
    if (negotiation.mode !== "v2-thinking") {
      conversationSettingsCommandCapability = undefined;
      return;
    }
    const thinking = negotiation.serverCapabilities.capabilities.thinking;
    conversationSettingsCommandCapability = Object.freeze({
      supportedModes: Object.freeze([...thinking.supportedModes]),
      supportedEfforts: Object.freeze([...thinking.supportedEfforts]),
      defaultSettings: Object.freeze({
        thinkingMode: thinking.defaultMode,
        reasoningEffort: thinking.defaultEffort,
        modelContinuations: DEFAULT_MODEL_CONTINUATIONS,
        toolCalls: DEFAULT_TOOL_CALLS,
      }),
      update: updateConversationSettings,
    });
  }

  function clearToolAttention(): void {
    state.value.pendingClarification = undefined;
    state.value.pendingApproval = undefined;
    options.toolPort?.clearHighlights();
  }

  function expireTurnApprovals(turnId: string): void {
    for (const [proposalId, record] of approvalRecords) {
      if (
        record.turnId === turnId &&
        (record.decision === "pending" || record.decision === "approved")
      ) {
        approvalRecords.set(proposalId, { ...record, decision: "expired" });
      }
    }
    if (state.value.pendingApproval?.turnId === turnId) {
      state.value.pendingApproval = undefined;
    }
    for (const [toolCallId, request] of replayEditorRequests) {
      if (request.event.turnId === turnId) replayEditorRequests.delete(toolCallId);
    }
  }

  function markTurnStopped(turnId: string): void {
    stoppedTurnIds.add(turnId);
    expireTurnApprovals(turnId);
  }

  function runAgentDocumentMutation<T>(mutation: () => T): T {
    agentDocumentMutationDepth += 1;
    try {
      return mutation();
    } finally {
      agentDocumentMutationDepth -= 1;
    }
  }

  function clearCurrentWriteLease(): void {
    state.value.writeLease = { status: "none" };
    stopWriteLeaseRenewal();
    stopWriteLeaseExpiry();
  }

  function upsertInterruptionTimelineItem(
    conversationId: string,
    item: Extract<AgentTimelineItem, { kind: "interruption" }>,
  ): void {
    const timeline = timelines.get(conversationId) ?? [];
    timelines.set(conversationId, timeline);
    const index = timeline.findIndex(
      (candidate) => candidate.kind === "interruption" && candidate.turnId === item.turnId,
    );
    if (index === -1) timeline.push(item);
    else timeline.splice(index, 1, item);
  }

  function interruptLocalTurn(
    conversationId: string,
    activeTurn: AgentTurnSummary,
    previousDocumentRevision: number,
    nextDocumentRevision: number,
    itemId: string,
  ): void {
    interruptedTurnIds.add(activeTurn.id);
    activeTurns.set(conversationId, { ...activeTurn, status: "interrupted" });
    for (const [toolCallId, request] of replayEditorRequests) {
      if (request.event.turnId === activeTurn.id) replayEditorRequests.delete(toolCallId);
    }
    const timeline = timelines.get(conversationId);
    if (timeline) {
      for (let index = 0; index < timeline.length; index += 1) {
        const item = timeline[index];
        if (
          item?.kind === "execution" &&
          item.turnId === activeTurn.id &&
          (item.status === "running" ||
            item.status === "awaiting_approval" ||
            item.status === "awaiting_clarification")
        ) {
          timeline.splice(index, 1, { ...item, status: "expired" });
          const proposalId = proposalIdsByToolCall.get(item.id);
          const approval = proposalId ? approvalRecords.get(proposalId) : undefined;
          if (proposalId && approval) {
            approvalRecords.set(proposalId, { ...approval, decision: "expired" });
          }
        }
      }
    }
    clearToolAttention();
    clearCurrentWriteLease();
    upsertInterruptionTimelineItem(conversationId, {
      id: itemId,
      turnId: activeTurn.id,
      ...(activeTurn.batchId ? { batchId: activeTurn.batchId } : {}),
      kind: "interruption",
      reason: "document_revision_changed",
      previousDocumentRevision,
      documentRevision: nextDocumentRevision,
    });
    if (state.value.activeConversationId === conversationId) syncState();
  }

  function stopWriteLeaseRenewal(): void {
    if (writeLeaseRenewalTimer) clearInterval(writeLeaseRenewalTimer);
    writeLeaseRenewalTimer = undefined;
  }

  function stopWriteLeaseExpiry(): void {
    if (writeLeaseExpiryTimer) clearTimeout(writeLeaseExpiryTimer);
    writeLeaseExpiryTimer = undefined;
  }

  function scheduleWriteLeaseRenewal(): void {
    stopWriteLeaseRenewal();
    if (disposed || state.value.writeLease.status !== "owned") return;
    writeLeaseRenewalTimer = setInterval(() => {
      void renewWriteLease().catch((error: unknown) => {
        report({
          code: "transport_error",
          severity: "error",
          message: error instanceof Error ? error.message : "Failed to renew the write lease.",
        });
      });
    }, writeLeaseRenewIntervalMs);
  }

  function projectWriteLease(lease: AgentWriteLease): void {
    stopWriteLeaseExpiry();
    const expiresInMs = new Date(lease.expiresAt).getTime() - clock().getTime();
    if (expiresInMs <= 0) {
      state.value.writeLease = { status: "none" };
      stopWriteLeaseRenewal();
      return;
    }
    state.value.writeLease = {
      ...lease,
      status: lease.ownerId === ownerId ? "owned" : "other",
    };
    if (state.value.writeLease.status === "owned") scheduleWriteLeaseRenewal();
    else stopWriteLeaseRenewal();
    writeLeaseExpiryTimer = setTimeout(() => {
      clearWriteLease(lease.ownerId, lease.fencingToken);
    }, expiresInMs);
  }

  function clearWriteLease(owner: string, fencingToken: number): void {
    const current = state.value.writeLease;
    if (
      current.status !== "none" &&
      current.ownerId === owner &&
      current.fencingToken === fencingToken
    ) {
      state.value.writeLease = { status: "none" };
      stopWriteLeaseRenewal();
      stopWriteLeaseExpiry();
    }
  }

  function syncState(): void {
    state.value.conversations = [...conversations.values()];
    state.value.timeline = state.value.activeConversationId
      ? [...(timelines.get(state.value.activeConversationId) ?? [])]
      : [];
    state.value.activeTurn = state.value.activeConversationId
      ? activeTurns.get(state.value.activeConversationId)
      : undefined;
    state.value.partialTurn = state.value.activeConversationId
      ? partialTurns.get(state.value.activeConversationId)
      : undefined;
  }

  function chooseRecentConversation(): string | undefined {
    return [...conversations.values()]
      .filter((conversation) => conversation.status === "active")
      .sort((left, right) => right.lastUsedAt.localeCompare(left.lastUsedAt))[0]?.id;
  }

  function updateConversation(
    conversationId: string,
    update: Partial<AgentConversationSummary>,
  ): void {
    const existing = conversations.get(conversationId);
    if (!existing) return;
    conversations.set(conversationId, { ...existing, ...update });
  }

  function selectLocally(conversationId: string, occurredAt: string): void {
    const conversation = conversations.get(conversationId);
    if (!conversation || conversation.status !== "active") return;
    if (
      state.value.activeConversationId !== undefined &&
      state.value.activeConversationId !== conversationId
    ) {
      clearToolAttention();
    }
    state.value.activeConversationId = conversationId;
    updateConversation(conversationId, { lastUsedAt: occurredAt, updatedAt: occurredAt });
    syncState();
  }

  function projectTurnState(event: AgentEvent): boolean {
    if (!event.turnId) return false;
    let status: AgentTurnStatus | undefined;
    if (event.eventType === "turn.queued" || event.eventType === "turn.continued") {
      status = "queued";
    } else if (event.eventType === "turn.started") status = "running";
    else if (event.eventType === "turn.waiting") status = event.payload.status;
    else if (event.eventType === "turn.interrupted") status = "interrupted";
    else if (event.eventType === "turn.stop_requested") {
      status = "stopping";
      markTurnStopped(event.turnId);
    }
    if (status) {
      if (status === "interrupted") interruptedTurnIds.add(event.turnId);
      else interruptedTurnIds.delete(event.turnId);
      partialTurns.delete(event.conversationId);
      activeTurns.set(event.conversationId, {
        id: event.turnId,
        conversationId: event.conversationId,
        status,
        ...(event.batchId ? { batchId: event.batchId } : {}),
        ...(event.eventType === "turn.waiting" && event.payload.status === "awaiting_continue"
          ? { continueBudget: event.payload.continueBudget }
          : {}),
      });
      if (state.value.activeConversationId === event.conversationId) syncState();
      return true;
    }
    if (event.eventType === "turn.partially_completed") {
      clearToolAttention();
      if (activeTurns.get(event.conversationId)?.id === event.turnId) {
        activeTurns.delete(event.conversationId);
      }
      partialTurns.set(event.conversationId, {
        id: event.turnId,
        conversationId: event.conversationId,
        batchId: event.batchId,
        completed: event.payload.completed.map((effect) => ({ ...effect })),
        incomplete: event.payload.incomplete.map((effect) => ({ ...effect })),
        error: { ...event.payload.error },
      });
      if (state.value.activeConversationId === event.conversationId) syncState();
      return false;
    }
    if (
      event.eventType === "turn.completed" ||
      event.eventType === "turn.stopped" ||
      event.eventType === "turn.failed" ||
      event.eventType === "turn.reconciliation_required"
    ) {
      if (event.eventType === "turn.stopped") {
        markTurnStopped(event.turnId);
      }
      interruptedTurnIds.delete(event.turnId);
      clearToolAttention();
      partialTurns.delete(event.conversationId);
      if (activeTurns.get(event.conversationId)?.id === event.turnId) {
        activeTurns.delete(event.conversationId);
      }
      if (state.value.activeConversationId === event.conversationId) syncState();
    }
    return false;
  }

  function updateExecution(event: AgentEvent, timeline: AgentTimelineItem[]): void {
    if (
      event.eventType !== "tool_call.execution_started" &&
      event.eventType !== "tool_call.completed" &&
      event.eventType !== "tool_call.failed"
    ) {
      return;
    }
    const status =
      event.eventType === "tool_call.execution_started"
        ? "running"
        : event.eventType === "tool_call.completed"
          ? "completed"
          : "result" in event.payload && event.payload.result.status === "reconciliation_required"
            ? "reconciliation_required"
            : "failed";
    if ("result" in event.payload) {
      const result = event.payload.result;
      const cached = editorToolRuns.get(result.toolCallId);
      editorToolRuns.set(result.toolCallId, {
        result: structuredClone(result),
        ...(cached?.commandId ? { commandId: cached.commandId } : {}),
        ...(cached?.receipt ? { receipt: structuredClone(cached.receipt) } : {}),
      });
      const existingIndex = timeline.findIndex(
        (candidate) => candidate.kind === "execution" && candidate.id === result.toolCallId,
      );
      const existing = timeline[existingIndex];
      const item: AgentTimelineItem = {
        id: result.toolCallId,
        turnId: event.turnId ?? existing?.turnId,
        kind: "execution",
        name: result.name,
        summary: event.payload.summary,
        status,
        ...(existing?.kind === "execution" && existing.arguments
          ? { arguments: existing.arguments }
          : {}),
        result,
      };
      if (existingIndex === -1) timeline.push(item);
      else timeline.splice(existingIndex, 1, item);
      return;
    }
    if (!("toolCallId" in event.payload)) return;
    const payload = event.payload;
    const existingIndex = timeline.findIndex(
      (candidate) => candidate.kind === "execution" && candidate.id === payload.toolCallId,
    );
    const existing = timeline[existingIndex];
    const item: AgentTimelineItem = {
      id: payload.toolCallId,
      turnId: event.turnId ?? existing?.turnId,
      kind: "execution",
      name: payload.name,
      summary: payload.summary,
      status,
      ...(existing?.kind === "execution" && existing.arguments
        ? { arguments: existing.arguments }
        : {}),
      ...(existing?.kind === "execution" && existing.result ? { result: existing.result } : {}),
      ...(existing?.kind === "execution" && existing.proposal
        ? { proposal: existing.proposal }
        : {}),
    };
    if (existingIndex === -1) timeline.push(item);
    else timeline.splice(existingIndex, 1, item);
  }

  function clarificationCandidates(
    result: AgentEditorToolResult,
  ): AgentHighlightCandidate[] | undefined {
    if (result.status !== "needs_clarification" || !("candidates" in result.data)) {
      return undefined;
    }
    return result.data.candidates.map((candidate) => ({ ...candidate }));
  }

  function upsertEditorExecution(
    timeline: AgentTimelineItem[],
    input: {
      turnId: string;
      toolCall: AgentEditorToolCall;
      summary: string;
      status:
        | "running"
        | "awaiting_approval"
        | "awaiting_clarification"
        | "completed"
        | "rejected"
        | "expired"
        | "reconciliation_required"
        | "failed";
      result?: AgentEditorToolResult;
      proposal?: ActionProposal;
    },
  ): void {
    const existingIndex = timeline.findIndex(
      (candidate) => candidate.kind === "execution" && candidate.id === input.toolCall.toolCallId,
    );
    const item: AgentTimelineItem = {
      id: input.toolCall.toolCallId,
      turnId: input.turnId,
      kind: "execution",
      name: input.toolCall.name,
      summary: input.summary,
      status: input.status,
      arguments: structuredClone(input.toolCall.arguments),
      ...(input.result ? { result: structuredClone(input.result) } : {}),
      ...(input.proposal ? { proposal: structuredClone(input.proposal) } : {}),
    };
    if (existingIndex === -1) timeline.push(item);
    else timeline.splice(existingIndex, 1, item);
  }

  function rejectedByRiskPolicy(
    toolCall: AgentEditorToolCall,
    code: "risk_policy_rejected" | "stale_approval" | "read_only_mode",
    summary: string,
  ): AgentEditorToolResult {
    return parseAgentEditorToolResult({
      toolCallId: toolCall.toolCallId,
      name: toolCall.name,
      status: "rejected",
      summary,
      data: {
        documentRevision: options.toolPort?.getDocumentRevision?.() ?? 0,
        error: { code, message: summary },
      },
    });
  }

  function currentRiskContext(): { documentObjectCount: number; documentRevision: number } {
    return {
      documentObjectCount: options.toolPort?.getDocumentNodeCount() ?? Number.NaN,
      documentRevision: options.toolPort?.getDocumentRevision?.() ?? Number.NaN,
    };
  }

  function discardLocalActionProposal(proposal: ActionProposal): void {
    approvalRecords.delete(proposal.proposalId);
    if (proposalIdsByToolCall.get(proposal.toolCallId) === proposal.proposalId) {
      proposalIdsByToolCall.delete(proposal.toolCallId);
    }
    if (state.value.pendingApproval?.proposal.proposalId === proposal.proposalId) {
      state.value.pendingApproval = undefined;
    }
  }

  async function requestActionApproval(
    event: Extract<AgentEvent, { eventType: "tool_call.requested" }>,
    timeline: AgentTimelineItem[],
  ): Promise<void> {
    const toolCall = event.payload.toolCall;
    const existingProposalId = proposalIdsByToolCall.get(toolCall.toolCallId);
    const existing = existingProposalId ? approvalRecords.get(existingProposalId) : undefined;
    const proposal =
      existing?.decision === "pending"
        ? existing.proposal
        : createActionProposal(toolCall, currentRiskContext(), createId());
    approvalRecords.set(proposal.proposalId, {
      turnId: event.turnId,
      proposal,
      decision: "pending",
    });
    proposalIdsByToolCall.set(toolCall.toolCallId, proposal.proposalId);
    upsertEditorExecution(timeline, {
      turnId: event.turnId,
      toolCall,
      summary: proposal.impact.summary,
      status: "awaiting_approval",
      proposal,
    });
    if (state.value.activeConversationId === event.conversationId) {
      state.value.pendingApproval = { turnId: event.turnId, proposal: structuredClone(proposal) };
      syncState();
    }
    if (existing?.decision === "pending") return;
    try {
      const accepted = await sendManagementCommand({
        protocolVersion: negotiatedProtocolVersion(),
        commandId: createId(),
        commandType: "tool.request_approval",
        documentRef: options.config.documentRef,
        conversationId: event.conversationId,
        payload: { turnId: event.turnId, proposal },
      });
      if (!accepted) throw new Error("The Action Proposal request was rejected.");
    } catch (error) {
      discardLocalActionProposal(proposal);
      throw error;
    }
  }

  async function executeRequestedEditorTool(
    event: Extract<AgentEvent, { eventType: "tool_call.requested" }>,
    timeline: AgentTimelineItem[],
    replayed = false,
  ): Promise<void> {
    if (interruptedTurnIds.has(event.turnId) || stoppedTurnIds.has(event.turnId)) return;
    if (!options.toolPort || disposed) return;
    const toolCall = event.payload.toolCall;
    const cached = editorToolRuns.get(toolCall.toolCallId);
    let result = cached?.result;
    let commandId = cached?.commandId;
    let receipt = cached?.receipt;
    if (!result) {
      try {
        if (isPersistentCanvasToolCall(toolCall)) {
          if (options.toolPort.canWrite && !options.toolPort.canWrite()) {
            result = rejectedByRiskPolicy(
              toolCall,
              "read_only_mode",
              "当前处于只读或非编辑模式，禁止执行画布写入。",
            );
          }
          const approvedProposalId = event.payload.approvedProposalId;
          if (!result && approvedProposalId) {
            const approval = approvalRecords.get(approvedProposalId);
            const currentRevision = options.toolPort.getDocumentRevision?.() ?? 0;
            if (
              approval?.decision !== "approved" ||
              !isActionProposalCurrent(approval.proposal, toolCall, currentRevision)
            ) {
              result = rejectedByRiskPolicy(
                toolCall,
                "stale_approval",
                "批准的操作提案已过期或与当前请求不一致。",
              );
            }
          } else if (!result) {
            const assessment = evaluateAgentToolRisk(toolCall, currentRiskContext());
            if (assessment.decision === "approval_required") {
              await requestActionApproval(event, timeline);
              return;
            }
            if (assessment.decision === "rejected") {
              result = rejectedByRiskPolicy(
                toolCall,
                "risk_policy_rejected",
                "风险策略拒绝了基于过期文档状态的写入。",
              );
            }
          }
        }
        if (!result && isPersistentCanvasToolCall(toolCall)) {
          const lease = state.value.writeLease;
          const invalidLease =
            lease.status !== "owned" ||
            lease.fencingToken !== toolCall.arguments.fencingToken ||
            new Date(lease.expiresAt).getTime() <= clock().getTime();
          if (replayed) {
            result = parseAgentEditorToolResult({
              toolCallId: toolCall.toolCallId,
              name: toolCall.name,
              status: "reconciliation_required",
              summary: "无法证明恢复前的画布写入是否已经提交。",
              data: {
                documentRevision: options.toolPort.getDocumentRevision?.() ?? 0,
                error: {
                  code: "missing_execution_receipt",
                  message: "A replayed write request has no durable Execution Receipt.",
                },
              },
            });
          } else if (invalidLease) {
            result = parseAgentEditorToolResult({
              toolCallId: toolCall.toolCallId,
              name: toolCall.name,
              status: "rejected",
              summary: "当前编辑器不持有该写执行租约。",
              data: {
                documentRevision: options.toolPort.getDocumentRevision?.() ?? 0,
                error: {
                  code: "invalid_write_lease",
                  message: "The write request fencing token is not currently owned.",
                },
              },
            });
          } else if (
            typeof event.payload.argumentsHash !== "string" ||
            !options.toolPort.exportDocument ||
            !options.toolPort.restoreDocument
          ) {
            result = parseAgentEditorToolResult({
              toolCallId: toolCall.toolCallId,
              name: toolCall.name,
              status: "failed",
              summary: "编辑器缺少持久画布写入能力。",
              data: {
                documentRevision: options.toolPort.getDocumentRevision?.() ?? 0,
                error: {
                  code: "missing_document_commit_capability",
                  message: "The write request cannot produce a committed Execution Receipt.",
                },
              },
            });
          } else {
            const existingBatchId =
              event.batchId ??
              activeTurns.get(event.conversationId)?.batchId ??
              turnBatchIds.get(event.turnId);
            const batchId = existingBatchId ?? createId();
            const beforeRevision = options.toolPort.getDocumentRevision?.() ?? 0;
            const beforeDocument: TDocument = options.toolPort.exportDocument();
            result = runAgentDocumentMutation(() =>
              options.toolPort?.execute(toolCall, { batchId }),
            );
            if (!result) return;
            if (result.status === "changed") {
              const afterRevision = result.data.documentRevision;
              const document = options.toolPort.exportDocument();
              try {
                const commit = await options.config.documentCommitAdapter.commitAgentDocument({
                  documentRef: options.config.documentRef,
                  toolCallId: toolCall.toolCallId,
                  batchId,
                  fencingToken: toolCall.arguments.fencingToken,
                  expectedRevision: toolCall.arguments.expectedRevision,
                  beforeRevision,
                  afterRevision,
                  document,
                });
                receipt = {
                  documentRef: options.config.documentRef,
                  toolCallId: toolCall.toolCallId,
                  batchId,
                  fencingToken: toolCall.arguments.fencingToken,
                  argumentsHash: event.payload.argumentsHash,
                  expectedRevision: toolCall.arguments.expectedRevision,
                  beforeRevision,
                  afterRevision,
                  result,
                  commit: { commitId: commit.commitId, revision: commit.revision },
                };
                turnBatchIds.set(event.turnId, batchId);
              } catch (error) {
                const restored = runAgentDocumentMutation(
                  () =>
                    options.toolPort?.rollbackLatestBatchEntry?.(batchId) ??
                    options.toolPort?.restoreDocument?.(beforeDocument) ??
                    false,
                );
                result = parseAgentEditorToolResult({
                  toolCallId: toolCall.toolCallId,
                  name: toolCall.name,
                  status: restored ? "failed" : "reconciliation_required",
                  summary: restored
                    ? "宿主文档提交失败，已恢复最后确认状态。"
                    : "宿主文档提交失败且无法恢复确认状态。",
                  data: {
                    documentRevision: options.toolPort.getDocumentRevision?.() ?? beforeRevision,
                    error: {
                      code: restored ? "document_commit_failed" : "document_restore_failed",
                      message: error instanceof Error ? error.message : String(error),
                    },
                  },
                });
              }
            }
          }
        } else if (!result) {
          result = runAgentDocumentMutation(() => options.toolPort?.execute(toolCall));
          if (!result) return;
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        result = parseAgentEditorToolResult({
          toolCallId: toolCall.toolCallId,
          name: toolCall.name,
          status: "failed",
          summary: "编辑器工具执行失败。",
          data: {
            documentRevision: options.toolPort.getDocumentRevision?.() ?? 0,
            error: { code: "editor_tool_execution_failed", message },
          },
        });
      }
      commandId = createId();
      editorToolRuns.set(toolCall.toolCallId, {
        result,
        commandId,
        ...(receipt ? { receipt } : {}),
      });
    }
    if (!commandId) return;
    if (result.status === "failed") {
      report({
        code: "editor_tool_execution_failed",
        severity: "error",
        message: "Agent editor tool execution failed.",
        details: { cause: result.summary },
      });
    }
    const candidates = clarificationCandidates(result);
    upsertEditorExecution(timeline, {
      turnId: event.turnId,
      toolCall: event.payload.toolCall,
      summary: result.summary,
      status:
        result.status === "needs_clarification"
          ? "awaiting_clarification"
          : result.status === "failed" ||
              result.status === "rejected" ||
              result.status === "revision_conflict"
            ? "failed"
            : result.status === "reconciliation_required"
              ? "reconciliation_required"
              : "completed",
      result,
    });
    state.value.pendingClarification = candidates
      ? {
          turnId: event.turnId,
          toolCallId: result.toolCallId,
          candidates,
        }
      : undefined;
    if (!candidates) options.toolPort.clearHighlights();
    if (state.value.activeConversationId === event.conversationId) syncState();
    const accepted = receipt
      ? await sendManagementCommand({
          protocolVersion: negotiatedProtocolVersion(),
          commandId,
          commandType: "tool.receipt",
          documentRef: options.config.documentRef,
          conversationId: event.conversationId,
          payload: { turnId: event.turnId, receipt },
        })
      : await sendManagementCommand({
          protocolVersion: negotiatedProtocolVersion(),
          commandId,
          commandType: "tool.result",
          documentRef: options.config.documentRef,
          conversationId: event.conversationId,
          payload: { turnId: event.turnId, result },
        });
    if (!accepted) clearToolAttention();
  }

  function scheduleEditorToolExecution(
    event: Extract<AgentEvent, { eventType: "tool_call.requested" }>,
    timeline: AgentTimelineItem[],
    replayed = false,
  ): void {
    if (interruptedTurnIds.has(event.turnId) || stoppedTurnIds.has(event.turnId)) return;
    const existing = editorToolExecutions.get(event.payload.toolCall.toolCallId);
    if (existing) {
      void existing.then(() => executeRequestedEditorTool(event, timeline, replayed));
      return;
    }
    const execution = executeRequestedEditorTool(event, timeline, replayed).finally(() => {
      editorToolExecutions.delete(event.payload.toolCall.toolCallId);
    });
    editorToolExecutions.set(event.payload.toolCall.toolCallId, execution);
  }

  function projectConversationEvent(event: AgentEvent): boolean {
    if (event.eventType === "conversation.created") {
      deletedConversationIds.delete(event.conversationId);
      conversations.set(event.conversationId, {
        id: event.conversationId,
        title: event.payload.title,
        status: "active",
        updatedAt: event.occurredAt,
        lastUsedAt: event.occurredAt,
        ...("settings" in event.payload ? { settings: { ...event.payload.settings } } : {}),
      });
      timelines.set(event.conversationId, timelines.get(event.conversationId) ?? []);
      syncState();
      return true;
    }
    if (event.eventType === "conversation.settings_updated") {
      if (pendingConversationSettingsEvents.has(event.causationId)) {
        pendingConversationSettingsEvents.set(event.causationId, true);
      }
      updateConversation(event.conversationId, {
        settings: {
          ...conversations.get(event.conversationId)?.settings,
          ...event.payload,
        },
        updatedAt: event.occurredAt,
      });
      syncState();
      return true;
    }
    if (event.eventType === "conversation.title_updated") {
      updateConversation(event.conversationId, {
        title: event.payload.title,
        updatedAt: event.occurredAt,
      });
      syncState();
      return true;
    }
    if (event.eventType === "conversation.selected") {
      selectLocally(event.conversationId, event.occurredAt);
      return true;
    }
    if (event.eventType === "conversation.archived") {
      updateConversation(event.conversationId, {
        status: "archived",
        updatedAt: event.occurredAt,
      });
      if (state.value.activeConversationId === event.conversationId) {
        state.value.activeConversationId = chooseRecentConversation();
      }
      syncState();
      return true;
    }
    if (event.eventType === "conversation.restored") {
      updateConversation(event.conversationId, {
        status: "active",
        updatedAt: event.occurredAt,
      });
      syncState();
      return true;
    }
    if (event.eventType === "conversation.deleted") {
      deletedConversationIds.add(event.conversationId);
      conversations.delete(event.conversationId);
      timelines.delete(event.conversationId);
      if (state.value.activeConversationId === event.conversationId) {
        state.value.activeConversationId = chooseRecentConversation();
      }
      syncState();
      return true;
    }
    return false;
  }

  function projectEvent(event: AgentEvent): void {
    if (projectConversationEvent(event)) return;
    if (event.eventType === "write_lease.acquired" || event.eventType === "write_lease.renewed") {
      projectWriteLease(event.payload);
      return;
    }
    if (event.eventType === "write_lease.lost" || event.eventType === "write_lease.released") {
      clearWriteLease(event.payload.ownerId, event.payload.fencingToken);
      return;
    }
    projectTurnState(event);
    const timeline = timelines.get(event.conversationId) ?? [];
    timelines.set(event.conversationId, timeline);
    if (event.eventType === "tool_call.requested") {
      const turnBlocked = interruptedTurnIds.has(event.turnId) || stoppedTurnIds.has(event.turnId);
      upsertEditorExecution(timeline, {
        turnId: event.turnId,
        toolCall: event.payload.toolCall,
        summary: event.payload.summary,
        status: turnBlocked ? "expired" : "running",
      });
      if (!turnBlocked) {
        if (replayCaughtUp) scheduleEditorToolExecution(event, timeline);
        else replayEditorRequests.set(event.payload.toolCall.toolCallId, { event, timeline });
      }
    } else if (event.eventType === "tool_call.approval_requested") {
      const proposal = structuredClone(event.payload.proposal);
      const turnBlocked = interruptedTurnIds.has(event.turnId) || stoppedTurnIds.has(event.turnId);
      approvalRecords.set(proposal.proposalId, {
        turnId: event.turnId,
        proposal,
        decision: turnBlocked ? "expired" : "pending",
      });
      proposalIdsByToolCall.set(proposal.toolCallId, proposal.proposalId);
      replayEditorRequests.delete(proposal.toolCallId);
      const existing = timeline.find(
        (candidate) => candidate.kind === "execution" && candidate.id === proposal.toolCallId,
      );
      if (existing?.kind === "execution") {
        timeline.splice(timeline.indexOf(existing), 1, {
          ...existing,
          summary: proposal.impact.summary,
          status: turnBlocked ? "expired" : "awaiting_approval",
          proposal,
        });
      } else {
        timeline.push({
          id: proposal.toolCallId,
          turnId: event.turnId,
          kind: "execution",
          name: proposal.toolName,
          summary: proposal.impact.summary,
          status: turnBlocked ? "expired" : "awaiting_approval",
          arguments: structuredClone(proposal.arguments) as AgentEditorToolCall["arguments"],
          proposal,
        });
      }
      if (!turnBlocked && state.value.activeConversationId === event.conversationId) {
        state.value.pendingApproval = { turnId: event.turnId, proposal };
      }
    } else if (event.eventType === "tool_call.approval_resolved") {
      const turnBlocked = interruptedTurnIds.has(event.turnId) || stoppedTurnIds.has(event.turnId);
      const record = approvalRecords.get(event.payload.proposalId);
      const locallyTerminated = record?.decision === "rejected" || record?.decision === "expired";
      const effectiveDecision =
        event.payload.decision === "approved" && (turnBlocked || locallyTerminated)
          ? record?.decision === "rejected"
            ? "rejected"
            : "expired"
          : event.payload.decision;
      if (record) {
        approvalRecords.set(event.payload.proposalId, {
          ...record,
          decision: effectiveDecision,
        });
      }
      const existing = timeline.find(
        (candidate) => candidate.kind === "execution" && candidate.id === event.payload.toolCallId,
      );
      if (existing?.kind === "execution") {
        timeline.splice(timeline.indexOf(existing), 1, {
          ...existing,
          summary: event.payload.reason ?? existing.summary,
          status:
            effectiveDecision === "approved"
              ? "running"
              : effectiveDecision === "expired"
                ? "expired"
                : "rejected",
        });
      }
      replayEditorRequests.delete(event.payload.toolCallId);
      if (state.value.pendingApproval?.proposal.proposalId === event.payload.proposalId) {
        state.value.pendingApproval = undefined;
      }
    } else if (event.eventType === "tool_call.needs_clarification") {
      editorToolRuns.set(event.payload.result.toolCallId, {
        result: structuredClone(event.payload.result),
      });
      const existing = timeline.find(
        (candidate) =>
          candidate.kind === "execution" && candidate.id === event.payload.result.toolCallId,
      );
      const candidates = clarificationCandidates(event.payload.result);
      if (existing?.kind === "execution") {
        timeline.splice(timeline.indexOf(existing), 1, {
          ...existing,
          summary: event.payload.summary,
          status: "awaiting_clarification",
          result: structuredClone(event.payload.result),
        });
      }
      state.value.pendingClarification = candidates
        ? {
            turnId: event.turnId,
            toolCallId: event.payload.result.toolCallId,
            candidates,
          }
        : undefined;
    } else if (event.eventType === "user_message.created") {
      timeline.push({
        id: event.payload.messageId,
        turnId: event.turnId,
        kind: "user",
        content: event.payload.content,
      });
    } else if (event.eventType === "steering_message.created") {
      expireTurnApprovals(event.turnId);
      timeline.push({
        id: event.payload.messageId,
        turnId: event.turnId,
        kind: "user",
        content: event.payload.content,
        steering: true,
      });
    } else if (event.eventType === "content_block.completed") {
      const item: AgentTimelineItem = {
        id: event.payload.blockId,
        turnId: event.turnId,
        kind: event.payload.kind,
        content: event.payload.text,
      };
      const existingIndex = timeline.findIndex(
        (candidate) =>
          candidate.id === event.payload.blockId &&
          (candidate.kind === "reasoning" || candidate.kind === "assistant"),
      );
      if (existingIndex === -1) timeline.push(item);
      else timeline.splice(existingIndex, 1, item);
      activeBlocks.delete(event.payload.blockId);
    } else if (event.eventType === "batch.effect_committed") {
      const existing = findBatchTimelineItem(timeline, event.batchId);
      const effects = existing
        ? [
            ...existing.effects.filter(
              (effect) => effect.toolCallId !== event.payload.effect.toolCallId,
            ),
            { ...event.payload.effect },
          ]
        : [{ ...event.payload.effect }];
      const item: AgentBatchTimelineItem = {
        id: event.batchId,
        turnId: event.turnId,
        batchId: event.batchId,
        kind: "batch",
        status: "in_progress",
        effects,
        committedEffectCount: event.payload.committedEffectCount,
      };
      upsertBatchTimelineItem(timeline, item);
    } else if (event.eventType === "turn.partially_completed") {
      const item: AgentBatchTimelineItem = {
        id: event.batchId,
        turnId: event.turnId,
        batchId: event.batchId,
        kind: "batch",
        status: "partially_completed",
        effects: event.payload.completed.map((effect) => ({ ...effect })),
        committedEffectCount: event.payload.completed.length,
        incomplete: event.payload.incomplete.map((effect) => ({ ...effect })),
        error: { ...event.payload.error },
      };
      upsertBatchTimelineItem(timeline, item);
    } else if (event.eventType === "turn.interrupted") {
      interruptLocalTurn(
        event.conversationId,
        activeTurns.get(event.conversationId) ?? {
          id: event.turnId,
          conversationId: event.conversationId,
          status: "interrupted",
          ...(event.batchId ? { batchId: event.batchId } : {}),
        },
        event.payload.previousDocumentRevision,
        event.payload.documentRevision,
        event.eventId,
      );
    } else if (event.eventType === "turn.completed" && event.batchId) {
      const existing = findBatchTimelineItem(timeline, event.batchId);
      if (existing) {
        upsertBatchTimelineItem(timeline, {
          ...existing,
          status: "completed",
          incomplete: undefined,
          error: undefined,
        });
      }
    } else if (event.eventType === "turn.failed") {
      timeline.push({
        id: event.eventId,
        turnId: event.turnId,
        kind: "error",
        code: event.payload.error.code,
        message: event.payload.error.message,
      });
    } else if (event.eventType === "plan.created" || event.eventType === "plan.updated") {
      const existingIndex = timeline.findIndex(
        (candidate) => candidate.kind === "plan" && candidate.id === event.payload.planId,
      );
      const existing = timeline[existingIndex];
      const version: AgentPlanVersion = {
        version: event.payload.version,
        ...(event.eventType === "plan.updated"
          ? { previousVersion: event.payload.previousVersion }
          : {}),
        change: event.payload.change,
        steps: event.payload.steps.map((step) => ({ ...step })),
      };
      const versions =
        existing?.kind === "plan"
          ? [
              ...existing.versions.filter((candidate) => candidate.version !== version.version),
              version,
            ]
          : [version];
      versions.sort((left, right) => left.version - right.version);
      const item: AgentTimelineItem = {
        id: event.payload.planId,
        turnId: event.turnId,
        ...(event.batchId ? { batchId: event.batchId } : {}),
        kind: "plan",
        currentVersion: Math.max(...versions.map((candidate) => candidate.version)),
        versions,
      };
      if (existingIndex === -1) timeline.push(item);
      else timeline.splice(existingIndex, 1, item);
    } else if (event.eventType === "turn.waiting" && event.payload.status === "awaiting_continue") {
      timeline.push({
        id: event.eventId,
        turnId: event.turnId,
        ...(event.batchId ? { batchId: event.batchId } : {}),
        kind: "budget",
        exhausted: event.payload.budget.exhausted,
        used: event.payload.budget.used,
        limit: event.payload.budget.limit,
        summary: event.payload.summary,
      });
    } else {
      updateExecution(event, timeline);
    }
    if (state.value.activeConversationId === event.conversationId) syncState();
  }

  function rememberSupersededAttempt(blockId: string, attemptId: string): void {
    const attempts = supersededAttempts.get(blockId) ?? new Set<string>();
    attempts.add(attemptId);
    supersededAttempts.set(blockId, attempts);
  }

  function upsertActiveBlock(block: ActiveContentBlock): void {
    const timeline = timelines.get(block.conversationId) ?? [];
    timelines.set(block.conversationId, timeline);
    const item: AgentTimelineItem = {
      id: block.blockId,
      turnId: block.turnId,
      kind: block.kind,
      content: block.text,
    };
    const existingIndex = timeline.findIndex(
      (candidate) =>
        candidate.id === block.blockId &&
        (candidate.kind === "reasoning" || candidate.kind === "assistant"),
    );
    if (existingIndex === -1) timeline.push(item);
    else timeline.splice(existingIndex, 1, item);
    if (state.value.activeConversationId === block.conversationId) syncState();
  }

  function removeActiveBlock(block: ActiveContentBlock): void {
    const timeline = timelines.get(block.conversationId);
    if (!timeline) return;
    const existingIndex = timeline.findIndex(
      (candidate) =>
        candidate.id === block.blockId &&
        (candidate.kind === "reasoning" || candidate.kind === "assistant"),
    );
    if (existingIndex !== -1) timeline.splice(existingIndex, 1);
    if (state.value.activeConversationId === block.conversationId) syncState();
  }

  function projectActiveSnapshot(item: ActiveContentSnapshot): void {
    const currentBlockIds = new Set(item.blocks.map((block) => block.blockId));
    for (const [blockId, block] of activeBlocks) {
      if (currentBlockIds.has(blockId)) continue;
      rememberSupersededAttempt(blockId, block.attemptId);
      removeActiveBlock(block);
      activeBlocks.delete(blockId);
    }
    for (const block of item.blocks) {
      const previous = activeBlocks.get(block.blockId);
      if (previous && previous.attemptId !== block.attemptId) {
        rememberSupersededAttempt(block.blockId, previous.attemptId);
      }
      activeBlocks.set(block.blockId, block);
      upsertActiveBlock(block);
    }
  }

  function projectContentDelta(delta: ContentDelta): void {
    const previous = activeBlocks.get(delta.blockId);
    if (previous?.attemptId !== delta.attemptId) {
      if (supersededAttempts.get(delta.blockId)?.has(delta.attemptId) || delta.offset !== 0) return;
      if (previous) rememberSupersededAttempt(delta.blockId, previous.attemptId);
      const block = { ...delta, text: delta.text } satisfies ActiveContentBlock;
      activeBlocks.set(delta.blockId, block);
      upsertActiveBlock(block);
      return;
    }

    if (delta.offset > previous.text.length) return;
    const overlapLength = Math.min(previous.text.length - delta.offset, delta.text.length);
    if (
      previous.text.slice(delta.offset, delta.offset + overlapLength) !==
      delta.text.slice(0, overlapLength)
    ) {
      return;
    }
    const text = `${previous.text}${delta.text.slice(overlapLength)}`;
    if (text === previous.text) return;
    const block = { ...previous, text };
    activeBlocks.set(delta.blockId, block);
    upsertActiveBlock(block);
  }

  function onItem(value: unknown): void {
    if (disposed) return;
    let item: AgentStreamItem;
    try {
      item = parseAgentStreamItem(value);
    } catch (error) {
      report({
        code: "invalid_stream_item",
        severity: "error",
        message: "Agent transport emitted an invalid stream item.",
        details: { cause: error instanceof Error ? error.message : String(error) },
      });
      return;
    }
    if (item.protocolVersion !== negotiatedProtocolVersion()) {
      report({
        code: "invalid_stream_item",
        severity: "error",
        message: "Agent stream item uses a protocol version different from the negotiation.",
        details: {
          negotiatedProtocolVersion: negotiatedProtocolVersion(),
          receivedProtocolVersion: item.protocolVersion,
        },
      });
      return;
    }
    if (item.documentRef !== options.config.documentRef) {
      report({
        code: "mismatched_document_ref",
        severity: "error",
        message: "Agent stream item belongs to a different documentRef.",
        details: { receivedDocumentRef: item.documentRef },
      });
      return;
    }
    if (item.streamItemType === "active_content_snapshot") {
      projectActiveSnapshot(item);
      return;
    }
    if (item.streamItemType === "content_delta") {
      projectContentDelta(item);
      return;
    }
    if (seenEventIds.has(item.eventId)) return;
    seenEventIds.add(item.eventId);
    projectEvent(item);
    state.value.cursor = item.cursor;
  }

  async function sendManagementCommand(command: AgentCommand): Promise<boolean> {
    let acceptance;
    try {
      acceptance = await options.config.transport.sendCommand(command);
    } catch (error) {
      report({
        code: "transport_error",
        severity: "error",
        message: "Agent conversation command could not be sent.",
        details: { cause: error instanceof Error ? error.message : String(error) },
      });
      return false;
    }
    if (!rejected(acceptance)) return true;
    report({
      code: "command_rejected",
      severity: "error",
      message: "Agent conversation command was rejected.",
      details: { reason: acceptance.reason },
    });
    return false;
  }

  async function updateConversationSettings(
    conversationId: string,
    settings: AgentConversationSettings,
  ): Promise<boolean> {
    const capability = conversationSettingsCommandCapability;
    if (disposed || state.value.status !== "ready" || !capability) return false;
    if (activeTurns.has(conversationId) || !conversations.has(conversationId)) return false;
    if (
      !capability.supportedModes.includes(settings.thinkingMode) ||
      !capability.supportedEfforts.includes(settings.reasoningEffort)
    ) {
      return false;
    }
    const commandId = createId();
    pendingConversationSettingsEvents.set(commandId, false);
    const accepted = await sendManagementCommand({
      protocolVersion: AGENT_PROTOCOL_V2,
      commandId,
      commandType: "conversation.settings.update",
      documentRef: options.config.documentRef,
      conversationId,
      payload: settings,
    });
    const eventObserved = pendingConversationSettingsEvents.get(commandId) ?? false;
    pendingConversationSettingsEvents.delete(commandId);
    if (!accepted) return false;
    if (!eventObserved) {
      updateConversation(conversationId, { settings: { ...settings } });
      syncState();
    }
    return true;
  }

  function activeConversationIdForLease(): string | undefined {
    if (disposed || state.value.status !== "ready") return undefined;
    return state.value.activeConversationId;
  }

  async function acquireWriteLease(): Promise<boolean> {
    const conversationId = activeConversationIdForLease();
    if (!conversationId) return false;
    const acceptance = await options.config.transport.sendCommand({
      protocolVersion: negotiatedProtocolVersion(),
      commandId: createId(),
      commandType: "write_lease.acquire",
      documentRef: options.config.documentRef,
      conversationId,
      payload: { ownerId },
    });
    if (acceptance.writeLease) projectWriteLease(acceptance.writeLease);
    return !rejected(acceptance);
  }

  async function renewWriteLease(): Promise<boolean> {
    const conversationId = activeConversationIdForLease();
    const lease = state.value.writeLease;
    if (!conversationId || lease.status !== "owned" || writeLeaseRenewalInFlight) return false;
    writeLeaseRenewalInFlight = true;
    try {
      const acceptance = await options.config.transport.sendCommand({
        protocolVersion: negotiatedProtocolVersion(),
        commandId: createId(),
        commandType: "write_lease.renew",
        documentRef: options.config.documentRef,
        conversationId,
        payload: { ownerId, fencingToken: lease.fencingToken },
      });
      if (acceptance.writeLease) projectWriteLease(acceptance.writeLease);
      else if (rejected(acceptance)) clearWriteLease(ownerId, lease.fencingToken);
      return !rejected(acceptance);
    } finally {
      writeLeaseRenewalInFlight = false;
    }
  }

  async function releaseWriteLease(): Promise<boolean> {
    const conversationId = activeConversationIdForLease();
    const lease = state.value.writeLease;
    if (!conversationId || lease.status !== "owned") return false;
    stopWriteLeaseRenewal();
    const acceptance = await options.config.transport.sendCommand({
      protocolVersion: negotiatedProtocolVersion(),
      commandId: createId(),
      commandType: "write_lease.release",
      documentRef: options.config.documentRef,
      conversationId,
      payload: { ownerId, fencingToken: lease.fencingToken },
    });
    if (acceptance.writeLease) projectWriteLease(acceptance.writeLease);
    else if (!rejected(acceptance)) clearWriteLease(ownerId, lease.fencingToken);
    else scheduleWriteLeaseRenewal();
    return !rejected(acceptance);
  }

  async function takeoverWriteLease(): Promise<boolean> {
    const conversationId = activeConversationIdForLease();
    if (!conversationId) return false;
    const acceptance = await options.config.transport.sendCommand({
      protocolVersion: negotiatedProtocolVersion(),
      commandId: createId(),
      commandType: "write_lease.takeover",
      documentRef: options.config.documentRef,
      conversationId,
      payload: { ownerId },
    });
    if (acceptance.writeLease) projectWriteLease(acceptance.writeLease);
    return !rejected(acceptance);
  }

  async function createConversation(): Promise<string> {
    if (state.value.activeTurn && state.value.activeTurn.status !== "stopping") {
      throw new Error("Cannot create a conversation while the active turn is running.");
    }
    return createConversationWithoutGuard();
  }

  async function createConversationWithoutGuard(): Promise<string> {
    if (disposed || (state.value.status !== "ready" && state.value.status !== "connecting")) {
      throw new Error("Agent runtime is not ready.");
    }
    const generatedId = createId();
    const conversationId =
      conversations.size === 0 && !deletedConversationIds.has("conversation-default")
        ? "conversation-default"
        : `conversation-${generatedId}`;
    const accepted = await sendManagementCommand({
      protocolVersion: negotiatedProtocolVersion(),
      commandId:
        conversationId === "conversation-default"
          ? "conversation-create-default"
          : `conversation-create-${generatedId}`,
      commandType: "conversation.create",
      documentRef: options.config.documentRef,
      conversationId,
      payload: {},
    });
    if (!accepted) throw new Error("Agent conversation could not be created.");
    const occurredAt = new Date().toISOString();
    if (!conversations.has(conversationId)) {
      conversations.set(conversationId, {
        id: conversationId,
        title: "新会话",
        status: "active",
        updatedAt: occurredAt,
        lastUsedAt: occurredAt,
      });
      timelines.set(conversationId, []);
    }
    selectLocally(conversationId, occurredAt);
    return conversationId;
  }

  async function selectConversation(conversationId: string): Promise<boolean> {
    const conversation = conversations.get(conversationId);
    if (!conversation || conversation.status !== "active") return false;
    if (state.value.activeConversationId === conversationId) return true;
    if (state.value.activeTurn && state.value.activeTurn.status !== "stopping") return false;
    return selectConversationWithoutGuard(conversationId);
  }

  async function selectConversationWithoutGuard(conversationId: string): Promise<boolean> {
    const accepted = await sendManagementCommand({
      protocolVersion: negotiatedProtocolVersion(),
      commandId: createId(),
      commandType: "conversation.select",
      documentRef: options.config.documentRef,
      conversationId,
      payload: {},
    });
    if (accepted) selectLocally(conversationId, new Date().toISOString());
    return accepted;
  }

  async function renameConversation(conversationId: string, title: string): Promise<boolean> {
    const normalizedTitle = title.trim();
    if (!normalizedTitle) throw new Error("Agent conversation title cannot be empty.");
    const accepted = await sendManagementCommand({
      protocolVersion: negotiatedProtocolVersion(),
      commandId: createId(),
      commandType: "conversation.rename",
      documentRef: options.config.documentRef,
      conversationId,
      payload: { title: normalizedTitle },
    });
    if (accepted) {
      updateConversation(conversationId, {
        title: normalizedTitle,
        updatedAt: new Date().toISOString(),
      });
      syncState();
    }
    return accepted;
  }

  async function setConversationStatus(
    conversationId: string,
    commandType: "conversation.archive" | "conversation.restore",
  ): Promise<boolean> {
    const accepted = await sendManagementCommand({
      protocolVersion: negotiatedProtocolVersion(),
      commandId: createId(),
      commandType,
      documentRef: options.config.documentRef,
      conversationId,
      payload: {},
    });
    if (!accepted) return false;
    updateConversation(conversationId, {
      status: commandType === "conversation.archive" ? "archived" : "active",
      updatedAt: new Date().toISOString(),
    });
    if (
      commandType === "conversation.archive" &&
      state.value.activeConversationId === conversationId
    ) {
      state.value.activeConversationId = chooseRecentConversation();
    }
    syncState();
    if (!state.value.activeConversationId) await createConversation();
    return true;
  }

  async function deleteConversation(conversationId: string): Promise<boolean> {
    const accepted = await sendManagementCommand({
      protocolVersion: negotiatedProtocolVersion(),
      commandId: createId(),
      commandType: "conversation.delete",
      documentRef: options.config.documentRef,
      conversationId,
      payload: {},
    });
    if (!accepted) return false;
    deletedConversationIds.add(conversationId);
    conversations.delete(conversationId);
    timelines.delete(conversationId);
    if (state.value.activeConversationId === conversationId) {
      state.value.activeConversationId = chooseRecentConversation();
    }
    syncState();
    if (!state.value.activeConversationId) await createConversation();
    return true;
  }

  async function startOnce(): Promise<boolean> {
    state.value.status = "connecting";
    replayCaughtUp = false;
    let transportFailed = false;
    try {
      const negotiated = await options.config.transport.negotiateCapabilities({
        supportedProtocolVersions: SUPPORTED_AGENT_PROTOCOL_VERSIONS,
        toolCatalogVersion: AGENT_TOOL_CATALOG_VERSION,
      });
      exposeNegotiatedCapabilities(negotiateAgentProtocol(negotiated));
      if (disposed) return false;
      let caughtUp!: () => void;
      let replayFailed!: (error: Error) => void;
      const replayCompleted = new Promise<void>((resolve, reject) => {
        caughtUp = resolve;
        replayFailed = reject;
      });
      subscription = options.config.transport.subscribe(
        { documentRef: options.config.documentRef, afterCursor: state.value.cursor },
        {
          onItem,
          onCaughtUp: caughtUp,
          onError: (error) => {
            if (disposed) return;
            transportFailed = true;
            unsubscribeTransport();
            const normalizedError = error instanceof Error ? error : new Error(String(error));
            state.value.status = "error";
            report({
              code: "transport_error",
              severity: "error",
              message: "Agent event subscription failed.",
              details: { cause: normalizedError.message },
            });
            replayFailed(normalizedError);
          },
        },
      );
      await replayCompleted;
      if (disposed) return false;
      replayCaughtUp = true;
      for (const { event, timeline } of replayEditorRequests.values()) {
        scheduleEditorToolExecution(event, timeline, true);
      }
      replayEditorRequests.clear();
      state.value.activeConversationId =
        state.value.activeConversationId ?? chooseRecentConversation();
      syncState();
      if (!state.value.activeConversationId) await createConversation();
      state.value.status = "ready";
      return true;
    } catch (error) {
      unsubscribeTransport();
      protocolNegotiation = undefined;
      conversationSettingsCommandCapability = undefined;
      if (disposed) return false;
      if (transportFailed) return false;
      state.value.status = "error";
      report({
        code: "capability_negotiation_failed",
        severity: "error",
        message: "Agent capability negotiation failed.",
        details: { cause: error instanceof Error ? error.message : String(error) },
      });
      return false;
    }
  }

  function start(): Promise<boolean> {
    if (disposed) return Promise.resolve(false);
    if (state.value.status === "ready") return Promise.resolve(true);
    if (startPromise) return startPromise;
    startPromise = startOnce().finally(() => {
      startPromise = undefined;
    });
    return startPromise;
  }

  async function sendMessage(content: string): Promise<boolean> {
    if (disposed || state.value.status !== "ready" || !state.value.activeConversationId) {
      throw new Error("Agent runtime is not ready.");
    }
    const normalizedContent = content.trim();
    if (!normalizedContent) throw new Error("Agent message cannot be empty.");
    const projectedTurn = activeTurns.get(state.value.activeConversationId);
    if (projectedTurn?.status === "interrupted") return false;
    const activeTurn = projectedTurn?.status === "stopping" ? undefined : projectedTurn;
    const partialTurn = partialTurns.get(state.value.activeConversationId);
    const acceptance = await options.config.transport.sendCommand(
      activeTurn
        ? {
            protocolVersion: negotiatedProtocolVersion(),
            commandId: createId(),
            commandType: "turn.steer",
            documentRef: options.config.documentRef,
            conversationId: state.value.activeConversationId,
            payload: { turnId: activeTurn.id, content: normalizedContent },
          }
        : partialTurn
          ? {
              protocolVersion: negotiatedProtocolVersion(),
              commandId: createId(),
              commandType: "turn.continue",
              documentRef: options.config.documentRef,
              conversationId: state.value.activeConversationId,
              payload: {
                turnId: partialTurn.id,
                batchId: partialTurn.batchId,
                content: normalizedContent,
              },
            }
          : {
              protocolVersion: negotiatedProtocolVersion(),
              commandId: createId(),
              commandType: "turn.start",
              documentRef: options.config.documentRef,
              conversationId: state.value.activeConversationId,
              payload: { content: normalizedContent },
            },
    );
    if (rejected(acceptance)) {
      report({
        code: "command_rejected",
        severity: "error",
        message: "Agent command was rejected.",
        details: { reason: acceptance.reason },
      });
      return false;
    }
    return true;
  }

  async function stopTurnInConversation(
    conversationId: string,
    activeTurn: AgentTurnSummary,
  ): Promise<boolean> {
    const accepted = await sendManagementCommand({
      protocolVersion: negotiatedProtocolVersion(),
      commandId: createId(),
      commandType: "turn.stop",
      documentRef: options.config.documentRef,
      conversationId,
      payload: { turnId: activeTurn.id },
    });
    if (accepted) {
      markTurnStopped(activeTurn.id);
      clearToolAttention();
    }
    return accepted;
  }

  async function stopTurn(): Promise<boolean> {
    const conversationId = state.value.activeConversationId;
    if (!conversationId) return false;
    const activeTurn = activeTurns.get(conversationId);
    if (!activeTurn) return false;
    return stopTurnInConversation(conversationId, activeTurn);
  }

  async function continueTurn(): Promise<boolean> {
    const conversationId = state.value.activeConversationId;
    if (!conversationId) return false;
    const activeTurn = activeTurns.get(conversationId);
    if (!activeTurn || activeTurn.status !== "awaiting_continue" || !activeTurn.continueBudget) {
      return false;
    }
    return sendManagementCommand({
      protocolVersion: negotiatedProtocolVersion(),
      commandId: createId(),
      commandType: "turn.continue",
      documentRef: options.config.documentRef,
      conversationId,
      payload: {
        turnId: activeTurn.id,
        ...(activeTurn.batchId ? { batchId: activeTurn.batchId } : {}),
        budget: activeTurn.continueBudget,
      },
    });
  }

  async function notifyDocumentRevisionChanged(nextDocumentRevision: number): Promise<boolean> {
    if (!Number.isSafeInteger(nextDocumentRevision) || nextDocumentRevision < 0) {
      throw new Error("Document revision must be a non-negative safe integer.");
    }
    const previousDocumentRevision = documentRevision;
    documentRevision = nextDocumentRevision;
    if (
      disposed ||
      nextDocumentRevision === previousDocumentRevision ||
      agentDocumentMutationDepth > 0
    ) {
      return false;
    }
    const conversationId = state.value.activeConversationId;
    const activeTurn = conversationId ? activeTurns.get(conversationId) : undefined;
    if (!conversationId || !activeTurn || activeTurn.status === "interrupted") return false;

    interruptLocalTurn(
      conversationId,
      activeTurn,
      previousDocumentRevision,
      nextDocumentRevision,
      `local-interruption:${activeTurn.id}`,
    );
    return sendManagementCommand({
      protocolVersion: negotiatedProtocolVersion(),
      commandId: createId(),
      commandType: "turn.interrupt",
      documentRef: options.config.documentRef,
      conversationId,
      payload: {
        turnId: activeTurn.id,
        previousDocumentRevision,
        documentRevision: nextDocumentRevision,
        reason: "document_revision_changed",
      },
    });
  }

  async function resumeInterruptedTurn(): Promise<boolean> {
    const conversationId = state.value.activeConversationId;
    const activeTurn = conversationId ? activeTurns.get(conversationId) : undefined;
    if (!conversationId || !activeTurn || activeTurn.status !== "interrupted") return false;
    const nextDocumentRevision = options.toolPort?.getDocumentRevision?.() ?? documentRevision;
    documentRevision = nextDocumentRevision;
    return sendManagementCommand({
      protocolVersion: negotiatedProtocolVersion(),
      commandId: createId(),
      commandType: "turn.resume",
      documentRef: options.config.documentRef,
      conversationId,
      payload: { turnId: activeTurn.id, documentRevision: nextDocumentRevision },
    });
  }

  function keepPartialResults(): boolean {
    const conversationId = state.value.activeConversationId;
    const partialTurn = conversationId ? partialTurns.get(conversationId) : undefined;
    if (!conversationId || !partialTurn) return false;
    settlePartialResults(conversationId, partialTurn, "kept");
    return true;
  }

  function canUndoPartialResults(): boolean {
    const conversationId = state.value.activeConversationId;
    const partialTurn = conversationId ? partialTurns.get(conversationId) : undefined;
    return partialTurn ? (options.toolPort?.canUndoBatch?.(partialTurn.batchId) ?? false) : false;
  }

  function undoPartialResults(): boolean {
    const conversationId = state.value.activeConversationId;
    const partialTurn = conversationId ? partialTurns.get(conversationId) : undefined;
    if (!conversationId || !partialTurn || !canUndoPartialResults()) return false;
    if (
      runAgentDocumentMutation(() => options.toolPort?.undoBatch?.(partialTurn.batchId)) !== true
    ) {
      return false;
    }
    settlePartialResults(conversationId, partialTurn, "undone");
    return true;
  }

  function settlePartialResults(
    conversationId: string,
    partialTurn: AgentPartialTurnSummary,
    status: "kept" | "undone",
  ): void {
    const batch = findBatchTimelineItem(timelines.get(conversationId), partialTurn.batchId);
    if (batch) batch.status = status;
    partialTurns.delete(conversationId);
    syncState();
  }

  async function resolveClarification(candidateId: string): Promise<boolean> {
    const pending = state.value.pendingClarification;
    const conversationId = state.value.activeConversationId;
    if (
      !pending ||
      !conversationId ||
      !pending.candidates.some((candidate) => candidate.candidateId === candidateId)
    ) {
      return false;
    }
    const cached = editorToolRuns.get(pending.toolCallId);
    const observedRevision = cached?.result.data.documentRevision;
    const currentRevision = options.toolPort?.getDocumentRevision?.() ?? observedRevision;
    if (currentRevision !== undefined && observedRevision !== currentRevision) {
      return invalidateClarification(currentRevision);
    }
    const accepted = await sendManagementCommand({
      protocolVersion: negotiatedProtocolVersion(),
      commandId: createId(),
      commandType: "tool.resolve_clarification",
      documentRef: options.config.documentRef,
      conversationId,
      payload: {
        turnId: pending.turnId,
        toolCallId: pending.toolCallId,
        candidateId,
        ...(currentRevision === undefined ? {} : { documentRevision: currentRevision }),
      },
    });
    if (accepted) clearToolAttention();
    return accepted;
  }

  async function invalidateClarification(documentRevision: number): Promise<boolean> {
    const pending = state.value.pendingClarification;
    const conversationId = state.value.activeConversationId;
    if (!pending || !conversationId) return false;
    const cached = editorToolRuns.get(pending.toolCallId);
    if (!cached || cached.result.data.documentRevision === documentRevision) return false;
    const result = parseAgentEditorToolResult({
      toolCallId: cached.result.toolCallId,
      name: cached.result.name,
      status: "reconciliation_required",
      summary: "文档已变化，旧的候选目标已失效。",
      data: {
        documentRevision,
        error: {
          code: "stale_clarification",
          message: "The document revision changed while target clarification was pending.",
        },
      },
    });
    const commandId = createId();
    editorToolRuns.set(result.toolCallId, { result, commandId });
    const accepted = await sendManagementCommand({
      protocolVersion: negotiatedProtocolVersion(),
      commandId,
      commandType: "tool.result",
      documentRef: options.config.documentRef,
      conversationId,
      payload: { turnId: pending.turnId, result },
    });
    if (accepted) clearToolAttention();
    return accepted;
  }

  async function resolveActionProposal(
    decision: "approved" | "rejected" | "expired",
    documentRevision = options.toolPort?.getDocumentRevision?.() ?? 0,
  ): Promise<boolean> {
    const pending = state.value.pendingApproval;
    const conversationId = state.value.activeConversationId;
    if (!pending || !conversationId) return false;
    const accepted = await sendManagementCommand({
      protocolVersion: negotiatedProtocolVersion(),
      commandId: createId(),
      commandType: "tool.resolve_approval",
      documentRef: options.config.documentRef,
      conversationId,
      payload: {
        turnId: pending.turnId,
        proposalId: pending.proposal.proposalId,
        decision,
        documentRevision,
      },
    });
    if (accepted && (decision === "rejected" || decision === "expired")) {
      const record = approvalRecords.get(pending.proposal.proposalId);
      if (record) {
        approvalRecords.set(pending.proposal.proposalId, { ...record, decision });
      }
      if (state.value.pendingApproval?.proposal.proposalId === pending.proposal.proposalId) {
        state.value.pendingApproval = undefined;
      }
    }
    return accepted;
  }

  function approveActionProposal(): Promise<boolean> {
    return resolveActionProposal("approved");
  }

  function rejectActionProposal(): Promise<boolean> {
    return resolveActionProposal("rejected");
  }

  function invalidateApproval(documentRevision: number): Promise<boolean> {
    const pending = state.value.pendingApproval;
    if (!pending || pending.proposal.documentRevision === documentRevision) {
      return Promise.resolve(false);
    }
    return resolveActionProposal("expired", documentRevision);
  }

  async function stopAndStartNewTurn(content: string): Promise<boolean> {
    const conversationId = state.value.activeConversationId;
    if (!conversationId) throw new Error("Agent runtime is not ready.");
    const activeTurn = activeTurns.get(conversationId);
    if (!activeTurn || activeTurn.status === "stopping") return sendMessage(content);
    const normalizedContent = content.trim();
    if (!normalizedContent) throw new Error("Agent message cannot be empty.");
    const accepted = await sendManagementCommand({
      protocolVersion: negotiatedProtocolVersion(),
      commandId: createId(),
      commandType: "turn.stop_and_start",
      documentRef: options.config.documentRef,
      conversationId,
      payload: { turnId: activeTurn.id, content: normalizedContent },
    });
    if (accepted) {
      markTurnStopped(activeTurn.id);
      clearToolAttention();
    }
    return accepted;
  }

  async function stopAndSelectConversation(conversationId: string): Promise<boolean> {
    const sourceConversationId = state.value.activeConversationId;
    if (!sourceConversationId || sourceConversationId === conversationId) {
      return selectConversation(conversationId);
    }
    const activeTurn = activeTurns.get(sourceConversationId);
    if (!activeTurn || activeTurn.status === "stopping") {
      return selectConversationWithoutGuard(conversationId);
    }
    if (!(await stopTurnInConversation(sourceConversationId, activeTurn))) return false;
    return selectConversationWithoutGuard(conversationId);
  }

  async function stopAndCreateConversation(): Promise<string | undefined> {
    const sourceConversationId = state.value.activeConversationId;
    const activeTurn = sourceConversationId ? activeTurns.get(sourceConversationId) : undefined;
    if (
      sourceConversationId &&
      activeTurn &&
      activeTurn.status !== "stopping" &&
      !(await stopTurnInConversation(sourceConversationId, activeTurn))
    ) {
      return undefined;
    }
    return createConversationWithoutGuard();
  }

  async function archiveConversation(conversationId: string): Promise<boolean> {
    if (
      state.value.activeConversationId === conversationId &&
      state.value.activeTurn &&
      state.value.activeTurn.status !== "stopping"
    ) {
      return false;
    }
    return setConversationStatus(conversationId, "conversation.archive");
  }

  async function stopAndArchiveConversation(conversationId: string): Promise<boolean> {
    const activeTurn =
      state.value.activeConversationId === conversationId
        ? activeTurns.get(conversationId)
        : undefined;
    if (
      activeTurn &&
      activeTurn.status !== "stopping" &&
      !(await stopTurnInConversation(conversationId, activeTurn))
    ) {
      return false;
    }
    return setConversationStatus(conversationId, "conversation.archive");
  }

  function dispose(): void {
    if (disposed) return;
    stopWriteLeaseRenewal();
    stopWriteLeaseExpiry();
    const lease = state.value.writeLease;
    const conversationId = state.value.activeConversationId;
    if (lease.status === "owned" && conversationId) {
      void options.config.transport
        .sendCommand({
          protocolVersion: negotiatedProtocolVersion(),
          commandId: createId(),
          commandType: "write_lease.release",
          documentRef: options.config.documentRef,
          conversationId,
          payload: { ownerId, fencingToken: lease.fencingToken },
        })
        .catch(() => undefined);
    }
    clearToolAttention();
    disposed = true;
    unsubscribeTransport();
    seenEventIds.clear();
    pendingConversationSettingsEvents.clear();
    activeBlocks.clear();
    activeTurns.clear();
    partialTurns.clear();
    supersededAttempts.clear();
    replayEditorRequests.clear();
    editorToolExecutions.clear();
    approvalRecords.clear();
    proposalIdsByToolCall.clear();
    turnBatchIds.clear();
    interruptedTurnIds.clear();
    stoppedTurnIds.clear();
    conversations.clear();
    timelines.clear();
    protocolNegotiation = undefined;
    conversationSettingsCommandCapability = undefined;
    state.value = {
      status: "disposed",
      conversations: [],
      writeLease: { status: "none" },
      timeline: [],
    };
    listeners.clear();
  }

  return {
    getSnapshot: () => publishedSnapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getConversationSettingsCommandCapability: () => conversationSettingsCommandCapability,
    start,
    createConversation,
    selectConversation,
    renameConversation,
    archiveConversation,
    restoreConversation: (conversationId) =>
      setConversationStatus(conversationId, "conversation.restore"),
    deleteConversation,
    sendMessage,
    stopTurn,
    continueTurn,
    keepPartialResults,
    canUndoPartialResults,
    undoPartialResults,
    resolveClarification,
    invalidateClarification,
    approveActionProposal,
    rejectActionProposal,
    invalidateApproval,
    notifyDocumentRevisionChanged,
    resumeInterruptedTurn,
    acquireWriteLease,
    renewWriteLease,
    releaseWriteLease,
    takeoverWriteLease,
    clearHighlights: () => options.toolPort?.clearHighlights(),
    stopAndStartNewTurn,
    stopAndSelectConversation,
    stopAndCreateConversation,
    stopAndArchiveConversation,
    dispose,
  };
}
