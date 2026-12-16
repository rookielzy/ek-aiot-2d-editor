<script setup lang="ts">
import { computed, reactive, ref, toRefs, useId, watch, type DeepReadonly } from "vue";
import type { AgentReasoningEffort } from "@ek-aiot/agent-protocol";
import {
  Archive,
  ArchiveRestore,
  Bot,
  Check,
  ChevronDown,
  List,
  Lock,
  MessageSquarePlus,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Send,
  Settings,
  Square,
  TriangleAlert,
  Trash2,
  Undo2,
  Unlock,
  X,
} from "@lucide/vue";

import type { EditorMessages } from "../../../types/ui";
import type { AgentTimelineItem, EditorAgentRuntime } from "../../agent";
import { Sheet, SheetOverlay, SheetContent, SheetTitle } from "../../../components/ui/sheet";
import AgentFormattedReply from "./AgentFormattedReply.vue";

const props = withDefaults(
  defineProps<{
    runtime: EditorAgentRuntime;
    messages: EditorMessages["agentWorkspace"];
    closable?: boolean;
    composerState?: { draft: string; sending: boolean };
  }>(),
  { closable: false, composerState: undefined },
);
const emit = defineEmits<{
  (event: "close"): void;
}>();

const workspaceRoot = ref<HTMLElement>();
let confirmationTrigger: HTMLElement | null = null;
function rememberConfirmationFocus(): void {
  confirmationTrigger =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
}
function restoreConfirmationFocus(event: Event): void {
  event.preventDefault();
  if (confirmationTrigger?.isConnected) confirmationTrigger.focus();
  else workspaceRoot.value?.focus();
}
const { draft, sending } = toRefs(props.composerState ?? reactive({ draft: "", sending: false }));
const leaseChanging = ref(false);
const conversationPanelOpen = ref(false);
const settingsPanelOpen = ref(false);
const closeButton = ref<HTMLButtonElement>();
const settingsChanging = ref(false);
const pendingThinkingMode = ref<"enabled" | "disabled">();
const pendingReasoningEffort = ref<AgentReasoningEffort>();
const settingsError = ref<string>();
const reasoningEffortGroupName = useId();
const settingsPanelId = useId();
const conversationView = ref<"active" | "archived">("active");
const editingConversationId = ref<string>();
const editingTitle = ref("");
const deleteConversationId = ref<string>();
type PendingNavigation =
  | { kind: "select"; conversationId: string }
  | { kind: "create" }
  | { kind: "archive"; conversationId: string };
const pendingNavigation = ref<PendingNavigation>();
type UserItem = Extract<AgentTimelineItem, { kind: "user" }>;
type AssistantItem = Extract<AgentTimelineItem, { kind: "assistant" }>;
type TraceItem = DeepReadonly<
  Extract<
    AgentTimelineItem,
    {
      kind: "reasoning" | "execution" | "error" | "plan" | "budget" | "batch" | "interruption";
    }
  >
>;
type PlanItem = DeepReadonly<Extract<AgentTimelineItem, { kind: "plan" }>>;
type BatchItem = DeepReadonly<Extract<AgentTimelineItem, { kind: "batch" }>>;

interface TimelineTurn {
  id: string;
  userItems: UserItem[];
  assistantItems: AssistantItem[];
  traceItems: TraceItem[];
}

const turns = computed<TimelineTurn[]>(() => {
  const result: TimelineTurn[] = [];
  const byTurnId = new Map<string, TimelineTurn>();
  let currentTurn: TimelineTurn | undefined;

  for (const item of props.runtime.state.value.timeline) {
    let turn = item.turnId ? byTurnId.get(item.turnId) : undefined;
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
        result.push(turn);
        if (item.turnId) byTurnId.set(item.turnId, turn);
      }
    }
    currentTurn = turn;
    if (item.kind === "user") turn.userItems.push(item);
    else if (item.kind === "assistant") turn.assistantItems.push(item);
    else turn.traceItems.push(item);
  }

  return result;
});
const ready = computed(() => props.runtime.state.value.status === "ready");
const activeConversation = computed(() =>
  props.runtime.state.value.conversations.find(
    (conversation) => conversation.id === props.runtime.state.value.activeConversationId,
  ),
);
const settingsCapability = computed(() => {
  void props.runtime.state.value.status;
  return props.runtime.getConversationSettingsCommandCapability();
});
const confirmedSettings = computed(
  () => activeConversation.value?.settings ?? settingsCapability.value?.defaultSettings,
);
const displayedThinkingMode = computed(
  () => pendingThinkingMode.value ?? confirmedSettings.value?.thinkingMode ?? "disabled",
);
const displayedReasoningEffort = computed(
  () => pendingReasoningEffort.value ?? confirmedSettings.value?.reasoningEffort ?? "high",
);
watch(confirmedSettings, () => {
  settingsError.value = undefined;
});
const settingsDisabled = computed(
  () =>
    !ready.value ||
    settingsChanging.value ||
    Boolean(props.runtime.state.value.activeTurn) ||
    !activeConversation.value?.settings,
);
const reasoningEffortDisabled = computed(
  () => settingsDisabled.value || displayedThinkingMode.value === "disabled",
);
const reasoningEffortOptions = computed(() =>
  [
    { value: "low" as const, label: props.messages.reasoningEffortLow },
    { value: "high" as const, label: props.messages.reasoningEffortHigh },
    { value: "max" as const, label: props.messages.reasoningEffortMax },
  ].filter((option) => settingsCapability.value?.supportedEfforts.includes(option.value)),
);
const visibleConversations = computed(() =>
  props.runtime.state.value.conversations.filter(
    (conversation) => conversation.status === conversationView.value,
  ),
);
const deleteConversation = computed(() =>
  props.runtime.state.value.conversations.find(
    (conversation) => conversation.id === deleteConversationId.value,
  ),
);
const statusLabel = computed(() => {
  const status = props.runtime.state.value.status;
  if (status === "ready") return props.messages.ready;
  if (status === "error") return props.messages.error;
  return props.messages.connecting;
});
const writeLeaseLabel = computed(() => {
  const lease = props.runtime.state.value.writeLease;
  if (lease.status === "owned") return props.messages.writeLeaseOwned;
  if (lease.status === "other") return props.messages.writeLeaseOther;
  return props.messages.writeLeaseAvailable;
});
const writeLeaseActionLabel = computed(() => {
  const status = props.runtime.state.value.writeLease.status;
  if (status === "owned") return props.messages.releaseWriteLease;
  if (status === "other") return props.messages.takeoverWriteLease;
  return props.messages.acquireWriteLease;
});
const awaitingWriteLeaseLabel = computed(
  () => props.messages.awaitingWriteLease ?? props.messages.writeLeaseOther,
);
const awaitingWriteLeaseHint = computed(
  () => props.messages.awaitingWriteLeaseHint ?? props.messages.acquireWriteLease,
);

function executionStatus(
  item: DeepReadonly<Extract<AgentTimelineItem, { kind: "execution" }>>,
): string {
  if (item.status === "completed") return props.messages.completed;
  if (item.status === "failed") return props.messages.failed;
  if (item.status === "reconciliation_required") return props.messages.reconciliationRequired;
  if (item.status === "rejected") return props.messages.rejected;
  if (item.status === "expired") return props.messages.expired;
  if (item.status === "awaiting_approval") return props.messages.awaitingApproval;
  if (item.status === "awaiting_clarification") return props.messages.awaitingClarification;
  return props.messages.running;
}

function formatted(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

function currentPlan(item: PlanItem): PlanItem["versions"][number] | undefined {
  return item.versions.find((version) => version.version === item.currentVersion);
}

function planStepStatus(status: PlanItem["versions"][number]["steps"][number]["status"]): string {
  if (status === "completed") return props.messages.completed;
  if (status === "in_progress") return props.messages.running;
  if (status === "skipped") return props.messages.skipped;
  return props.messages.pending;
}

function planChangeLabel(change: PlanItem["versions"][number]["change"]): string {
  if (change === "created") return props.messages.planCreated;
  if (change === "replanned") return props.messages.planReplanned;
  return props.messages.planStepUpdated;
}

function budgetLabel(item: Extract<AgentTimelineItem, { kind: "budget" }>): string {
  if (item.exhausted === "model_continuations") return props.messages.budgetModel;
  if (item.exhausted === "tool_calls") return props.messages.budgetTools;
  return props.messages.budgetTime;
}

function canContinue(item: Extract<AgentTimelineItem, { kind: "budget" }>): boolean {
  const activeTurn = props.runtime.state.value.activeTurn;
  return (
    activeTurn?.status === "awaiting_continue" &&
    activeTurn.id === item.turnId &&
    activeTurn.batchId === item.batchId
  );
}

function canResumeInterruptedTurn(
  item: DeepReadonly<Extract<AgentTimelineItem, { kind: "interruption" }>>,
): boolean {
  const activeTurn = props.runtime.state.value.activeTurn;
  return activeTurn?.status === "interrupted" && activeTurn.id === item.turnId;
}

function batchStatus(item: BatchItem): string {
  if (item.status === "partially_completed") return props.messages.partiallyCompleted;
  if (item.status === "kept") return props.messages.kept;
  if (item.status === "undone") return props.messages.undone;
  if (item.status === "completed") return props.messages.completed;
  return props.messages.running;
}

function isCurrentPartialBatch(item: BatchItem): boolean {
  return (
    item.status === "partially_completed" &&
    props.runtime.state.value.partialTurn?.batchId === item.batchId
  );
}

function toggleConversationPanel(): void {
  conversationPanelOpen.value = !conversationPanelOpen.value;
  if (conversationPanelOpen.value) settingsPanelOpen.value = false;
}

function toggleSettingsPanel(): void {
  settingsPanelOpen.value = !settingsPanelOpen.value;
  if (settingsPanelOpen.value) conversationPanelOpen.value = false;
  settingsError.value = undefined;
}

async function toggleThinkingMode(): Promise<void> {
  const capability = settingsCapability.value;
  const settings = confirmedSettings.value;
  if (!capability || !settings || settingsDisabled.value) return;
  const thinkingMode = settings.thinkingMode === "enabled" ? "disabled" : "enabled";
  pendingThinkingMode.value = thinkingMode;
  settingsChanging.value = true;
  settingsError.value = undefined;
  try {
    const accepted = await capability.update(activeConversation.value!.id, {
      thinkingMode,
      reasoningEffort: settings.reasoningEffort,
    });
    if (!accepted) settingsError.value = props.messages.thinkingUpdateFailed;
  } catch {
    settingsError.value = props.messages.thinkingUpdateFailed;
  } finally {
    pendingThinkingMode.value = undefined;
    settingsChanging.value = false;
  }
}

async function updateReasoningEffort(reasoningEffort: AgentReasoningEffort): Promise<void> {
  const capability = settingsCapability.value;
  const settings = confirmedSettings.value;
  if (
    !capability ||
    !settings ||
    reasoningEffortDisabled.value ||
    settings.reasoningEffort === reasoningEffort ||
    !capability.supportedEfforts.includes(reasoningEffort)
  ) {
    return;
  }
  pendingReasoningEffort.value = reasoningEffort;
  settingsChanging.value = true;
  settingsError.value = undefined;
  try {
    const accepted = await capability.update(activeConversation.value!.id, {
      thinkingMode: settings.thinkingMode,
      reasoningEffort,
    });
    if (!accepted) settingsError.value = props.messages.thinkingUpdateFailed;
  } catch {
    settingsError.value = props.messages.thinkingUpdateFailed;
  } finally {
    pendingReasoningEffort.value = undefined;
    settingsChanging.value = false;
  }
}

async function updateBudget(key: "modelContinuations" | "toolCalls", value: number): Promise<void> {
  const capability = settingsCapability.value;
  const settings = confirmedSettings.value;
  if (
    !capability ||
    !settings ||
    settingsDisabled.value ||
    !Number.isSafeInteger(value) ||
    value < 1
  ) {
    return;
  }
  settingsChanging.value = true;
  settingsError.value = undefined;
  try {
    const accepted = await capability.update(activeConversation.value!.id, {
      ...settings,
      [key]: value,
    });
    if (!accepted) settingsError.value = props.messages.thinkingUpdateFailed;
  } catch {
    settingsError.value = props.messages.thinkingUpdateFailed;
  } finally {
    settingsChanging.value = false;
  }
}

function updateBudgetFromEvent(key: "modelContinuations" | "toolCalls", event: Event): void {
  if (!(event.target instanceof HTMLInputElement)) return;
  void updateBudget(key, event.target.valueAsNumber);
}

function keepPartialResults(): void {
  props.runtime.keepPartialResults();
}

function undoPartialResults(): void {
  props.runtime.undoPartialResults();
}

async function sendMessage(): Promise<void> {
  if (!ready.value || sending.value || !draft.value.trim()) return;
  sending.value = true;
  try {
    const sent = await props.runtime.sendMessage(draft.value);
    if (sent) draft.value = "";
  } finally {
    sending.value = false;
  }
}

async function stopTurn(): Promise<void> {
  if (!ready.value || sending.value || !props.runtime.state.value.activeTurn) return;
  sending.value = true;
  try {
    await props.runtime.stopTurn();
  } finally {
    sending.value = false;
  }
}

async function continueTurn(): Promise<void> {
  if (!ready.value || sending.value) return;
  sending.value = true;
  try {
    await props.runtime.continueTurn();
  } finally {
    sending.value = false;
  }
}

async function resumeInterruptedTurn(): Promise<void> {
  if (!ready.value || sending.value) return;
  sending.value = true;
  try {
    await props.runtime.resumeInterruptedTurn();
  } finally {
    sending.value = false;
  }
}

async function resolveClarification(candidateId: string): Promise<void> {
  if (!ready.value || sending.value) return;
  sending.value = true;
  try {
    await props.runtime.resolveClarification(candidateId);
  } finally {
    sending.value = false;
  }
}

async function resolveActionProposal(decision: "approved" | "rejected"): Promise<void> {
  if (!ready.value || sending.value) return;
  sending.value = true;
  try {
    if (decision === "approved") await props.runtime.approveActionProposal();
    else await props.runtime.rejectActionProposal();
  } finally {
    sending.value = false;
  }
}

async function changeWriteLease(): Promise<void> {
  if (!ready.value || leaseChanging.value) return;
  leaseChanging.value = true;
  try {
    const status = props.runtime.state.value.writeLease.status;
    if (status === "owned") await props.runtime.releaseWriteLease();
    else if (status === "other") await props.runtime.takeoverWriteLease();
    else await props.runtime.acquireWriteLease();
  } finally {
    leaseChanging.value = false;
  }
}

async function stopAndStartNewTurn(): Promise<void> {
  if (!ready.value || sending.value || !draft.value.trim()) return;
  sending.value = true;
  try {
    const sent = await props.runtime.stopAndStartNewTurn(draft.value);
    if (sent) draft.value = "";
  } finally {
    sending.value = false;
  }
}

async function createConversation(): Promise<void> {
  if (
    props.runtime.state.value.activeTurn &&
    props.runtime.state.value.activeTurn.status !== "stopping"
  ) {
    pendingNavigation.value = { kind: "create" };
    return;
  }
  await props.runtime.createConversation();
  conversationView.value = "active";
}

async function selectConversation(conversationId: string): Promise<void> {
  if (
    conversationId !== props.runtime.state.value.activeConversationId &&
    props.runtime.state.value.activeTurn &&
    props.runtime.state.value.activeTurn.status !== "stopping"
  ) {
    pendingNavigation.value = { kind: "select", conversationId };
    return;
  }
  if (await props.runtime.selectConversation(conversationId)) conversationPanelOpen.value = false;
}

async function stopAndSwitchConversation(): Promise<void> {
  const navigation = pendingNavigation.value;
  if (!navigation) return;
  const navigated =
    navigation.kind === "select"
      ? await props.runtime.stopAndSelectConversation(navigation.conversationId)
      : navigation.kind === "create"
        ? Boolean(await props.runtime.stopAndCreateConversation())
        : await props.runtime.stopAndArchiveConversation(navigation.conversationId);
  if (navigated) {
    pendingNavigation.value = undefined;
    if (navigation.kind === "create") conversationView.value = "active";
    if (navigation.kind === "select") conversationPanelOpen.value = false;
  }
}

async function archiveConversation(conversationId: string): Promise<void> {
  if (
    conversationId === props.runtime.state.value.activeConversationId &&
    props.runtime.state.value.activeTurn &&
    props.runtime.state.value.activeTurn.status !== "stopping"
  ) {
    pendingNavigation.value = { kind: "archive", conversationId };
    return;
  }
  if (await props.runtime.archiveConversation(conversationId)) {
    conversationPanelOpen.value = false;
  }
}

function beginRename(conversationId: string, title: string): void {
  editingConversationId.value = conversationId;
  editingTitle.value = title;
}

async function saveTitle(): Promise<void> {
  if (!editingConversationId.value || !editingTitle.value.trim()) return;
  if (await props.runtime.renameConversation(editingConversationId.value, editingTitle.value)) {
    editingConversationId.value = undefined;
  }
}

async function restoreConversation(conversationId: string): Promise<void> {
  await props.runtime.restoreConversation(conversationId);
}

async function confirmDelete(): Promise<void> {
  if (!deleteConversationId.value) return;
  if (await props.runtime.deleteConversation(deleteConversationId.value)) {
    deleteConversationId.value = undefined;
  }
}

function focusCloseButton(): void {
  closeButton.value?.focus();
}

defineExpose({ focusCloseButton });
</script>

<template>
  <section
    ref="workspaceRoot"
    tabindex="-1"
    class="ek-agent-workspace relative flex min-h-0 flex-1 flex-col bg-[var(--ek-panel-bg)]"
    data-testid="agent-workspace"
  >
    <header
      class="flex h-11 min-w-0 shrink-0 items-center justify-between overflow-hidden border-b border-[var(--ek-panel-border)] px-3"
    >
      <button
        type="button"
        data-testid="agent-conversation-menu"
        class="flex min-w-0 flex-1 items-center gap-2 overflow-hidden text-left hover:text-[var(--ek-accent)]"
        :aria-expanded="conversationPanelOpen"
        :title="messages.conversations"
        @click="toggleConversationPanel"
      >
        <Bot class="shrink-0" :size="17" aria-hidden="true" />
        <h2 class="truncate text-sm font-semibold">
          {{ activeConversation?.title ?? messages.title }}
        </h2>
        <List class="shrink-0" :size="15" aria-hidden="true" />
      </button>
      <div class="flex shrink-0 items-center gap-1 sm:gap-2">
        <button
          v-if="settingsCapability"
          type="button"
          data-testid="agent-thinking-settings-button"
          class="flex h-11 w-11 shrink-0 items-center justify-center rounded hover:bg-[var(--ek-accent-soft)]"
          :aria-label="messages.thinkingSettings"
          :title="messages.thinkingSettings"
          :aria-expanded="settingsPanelOpen"
          :aria-controls="settingsPanelId"
          @click="toggleSettingsPanel"
        >
          <Settings :size="17" aria-hidden="true" />
        </button>
        <div class="flex shrink-0 items-center gap-1.5 text-xs text-[var(--ek-text-muted)]">
          <span
            class="h-2 w-2 rounded-full"
            :class="ready ? 'bg-[var(--ek-success)]' : 'bg-[var(--ek-warning)]'"
            aria-hidden="true"
          />
          <span class="sr-only sm:not-sr-only">{{ statusLabel }}</span>
        </div>
        <button
          v-if="closable"
          ref="closeButton"
          type="button"
          data-testid="agent-workspace-close"
          class="flex h-11 w-11 shrink-0 items-center justify-center rounded hover:bg-[var(--ek-accent-soft)]"
          :aria-label="messages.close"
          :title="messages.close"
          @click="emit('close')"
        >
          <X :size="19" aria-hidden="true" />
        </button>
      </div>
    </header>

    <section
      v-if="settingsPanelOpen && settingsCapability"
      :id="settingsPanelId"
      data-testid="agent-thinking-settings-panel"
      class="min-w-0 shrink-0 overflow-x-hidden border-b border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] px-3 py-2"
      :aria-label="messages.thinkingSettings"
      :aria-busy="settingsChanging"
    >
      <div class="flex min-h-11 items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="text-sm font-medium text-[var(--ek-text-primary)]">
            {{ messages.thinkingMode }}
          </div>
          <div class="text-sm text-[var(--ek-text-muted)]">
            {{
              displayedThinkingMode === "enabled"
                ? messages.thinkingEnabled
                : messages.thinkingDisabled
            }}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          data-testid="agent-thinking-mode-toggle"
          class="relative h-11 w-12 shrink-0 disabled:cursor-not-allowed disabled:opacity-40"
          :aria-label="messages.thinkingMode"
          :aria-checked="displayedThinkingMode === 'enabled'"
          :disabled="settingsDisabled"
          @click="toggleThinkingMode"
        >
          <span
            class="absolute inset-x-0 top-2 h-7 rounded-full border border-[var(--ek-panel-border)] transition-colors"
            :class="
              displayedThinkingMode === 'enabled'
                ? 'bg-[var(--ek-accent)]'
                : 'bg-[var(--ek-panel-bg)]'
            "
            aria-hidden="true"
          />
          <span
            class="absolute top-3 h-5 w-5 rounded-full bg-white shadow transition-[left]"
            :class="displayedThinkingMode === 'enabled' ? 'left-6' : 'left-0.5'"
            aria-hidden="true"
          />
        </button>
      </div>
      <fieldset class="mt-2 min-w-0">
        <legend class="text-sm font-medium text-[var(--ek-text-primary)]">
          {{ messages.reasoningEffort }}
        </legend>
        <div
          data-testid="agent-reasoning-effort-group"
          class="mt-1 grid grid-cols-3 rounded border border-[var(--ek-panel-border)]"
        >
          <label
            v-for="option in reasoningEffortOptions"
            :key="option.value"
            class="min-w-0 border-l border-[var(--ek-panel-border)] first:border-l-0"
          >
            <input
              :name="reasoningEffortGroupName"
              type="radio"
              class="peer sr-only"
              :data-testid="`agent-reasoning-effort-${option.value}`"
              :value="option.value"
              :checked="displayedReasoningEffort === option.value"
              :disabled="reasoningEffortDisabled"
              @change="updateReasoningEffort(option.value)"
            />
            <span
              class="flex min-h-11 min-w-0 cursor-pointer items-center justify-center break-words px-2 text-center text-sm leading-tight text-[var(--ek-text-muted)] peer-checked:bg-[var(--ek-accent)] peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-inset peer-focus-visible:ring-[var(--ek-accent)] peer-disabled:cursor-not-allowed peer-disabled:opacity-40"
            >
              {{ option.label }}
            </span>
          </label>
        </div>
      </fieldset>
      <div class="mt-2 grid grid-cols-2 gap-2">
        <label class="min-w-0 text-sm text-[var(--ek-text-primary)]">
          <span class="block truncate">{{ messages.modelContinuationsLimit }}</span>
          <input
            type="number"
            min="1"
            :max="settingsCapability?.defaultSettings.modelContinuations ?? 50"
            :value="
              confirmedSettings?.modelContinuations ??
              settingsCapability?.defaultSettings.modelContinuations ??
              50
            "
            :disabled="settingsDisabled"
            data-testid="agent-model-continuations-limit"
            class="mt-1 min-h-9 w-full rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] px-2"
            @change="updateBudgetFromEvent('modelContinuations', $event)"
          />
        </label>
        <label class="min-w-0 text-sm text-[var(--ek-text-primary)]">
          <span class="block truncate">{{ messages.toolCallsLimit }}</span>
          <input
            type="number"
            min="1"
            :max="settingsCapability?.defaultSettings.toolCalls ?? 200"
            :value="
              confirmedSettings?.toolCalls ?? settingsCapability?.defaultSettings.toolCalls ?? 200
            "
            :disabled="settingsDisabled"
            data-testid="agent-tool-calls-limit"
            class="mt-1 min-h-9 w-full rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] px-2"
            @change="updateBudgetFromEvent('toolCalls', $event)"
          />
        </label>
      </div>
      <p v-if="settingsChanging" role="status" aria-live="polite" class="sr-only">
        {{ messages.thinkingSaving }}
      </p>
      <p
        v-if="settingsError"
        role="alert"
        data-testid="agent-thinking-settings-error"
        class="mt-1 break-words text-sm text-[var(--ek-danger)]"
      >
        {{ settingsError }}
      </p>
    </section>

    <div
      class="flex min-h-10 shrink-0 items-center justify-between gap-3 border-b border-[var(--ek-panel-border)] px-3 text-xs"
      data-testid="agent-write-lease"
    >
      <div class="flex min-w-0 items-center gap-2 text-[var(--ek-text-muted)]">
        <Lock
          v-if="runtime.state.value.writeLease.status !== 'none'"
          :size="15"
          aria-hidden="true"
        />
        <Unlock v-else :size="15" aria-hidden="true" />
        <span class="truncate">{{ writeLeaseLabel }}</span>
      </div>
      <button
        type="button"
        data-testid="agent-write-lease-action"
        class="min-h-8 shrink-0 rounded px-2 font-medium text-[var(--ek-accent)] hover:bg-[var(--ek-accent-soft)] disabled:cursor-not-allowed disabled:opacity-40"
        :disabled="!ready || leaseChanging"
        :title="writeLeaseActionLabel"
        @click="changeWriteLease"
      >
        {{ writeLeaseActionLabel }}
      </button>
    </div>

    <section
      v-if="conversationPanelOpen"
      class="shrink-0 border-b border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)]"
      :aria-label="messages.conversations"
    >
      <div class="flex items-center gap-1 border-b border-[var(--ek-panel-border)] p-2">
        <button
          type="button"
          class="min-h-11 flex-1 rounded px-2 text-xs font-medium"
          :class="
            conversationView === 'active'
              ? 'bg-[var(--ek-panel-bg)] text-[var(--ek-text-primary)]'
              : 'text-[var(--ek-text-muted)]'
          "
          @click="conversationView = 'active'"
        >
          {{ messages.activeConversations }}
        </button>
        <button
          type="button"
          data-testid="agent-show-archived"
          class="min-h-11 flex-1 rounded px-2 text-xs font-medium"
          :class="
            conversationView === 'archived'
              ? 'bg-[var(--ek-panel-bg)] text-[var(--ek-text-primary)]'
              : 'text-[var(--ek-text-muted)]'
          "
          @click="conversationView = 'archived'"
        >
          {{ messages.archivedConversations }}
        </button>
        <button
          type="button"
          data-testid="agent-new-conversation"
          class="flex h-11 w-11 shrink-0 items-center justify-center rounded hover:bg-[var(--ek-accent-soft)]"
          :title="messages.newConversation"
          :aria-label="messages.newConversation"
          :disabled="!ready"
          @click="createConversation"
        >
          <Plus :size="17" aria-hidden="true" />
        </button>
      </div>

      <div class="max-h-56 overflow-y-auto p-2">
        <div
          v-if="visibleConversations.length === 0"
          class="px-2 py-5 text-center text-xs text-[var(--ek-text-muted)]"
        >
          {{ messages.emptyConversations }}
        </div>
        <div
          v-for="conversation in visibleConversations"
          :key="conversation.id"
          data-testid="agent-conversation-item"
          :data-conversation-id="conversation.id"
          class="flex min-h-11 items-center gap-1 border-b border-[var(--ek-panel-border)] last:border-b-0"
        >
          <form
            v-if="editingConversationId === conversation.id"
            data-testid="agent-conversation-title-form"
            class="flex min-w-0 flex-1 items-center gap-1"
            @submit.prevent="saveTitle"
          >
            <input
              v-model="editingTitle"
              data-testid="agent-conversation-title-input"
              maxlength="160"
              class="h-11 min-w-0 flex-1 rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] px-2 text-sm outline-none focus:border-[var(--ek-accent)]"
            />
            <button
              type="submit"
              class="flex h-11 w-11 items-center justify-center rounded hover:bg-[var(--ek-accent-soft)]"
              :title="messages.renameConversation"
            >
              <Check :size="16" aria-hidden="true" />
            </button>
          </form>
          <button
            v-else
            type="button"
            data-testid="agent-conversation-select"
            class="min-h-11 min-w-0 flex-1 truncate px-2 text-left text-sm"
            :class="
              conversation.id === runtime.state.value.activeConversationId
                ? 'font-semibold text-[var(--ek-accent)]'
                : 'text-[var(--ek-text-primary)]'
            "
            :disabled="!ready || conversation.status === 'archived'"
            @click="selectConversation(conversation.id)"
          >
            {{ conversation.title }}
          </button>
          <button
            type="button"
            data-testid="agent-rename-conversation"
            class="flex h-11 w-11 shrink-0 items-center justify-center rounded hover:bg-[var(--ek-accent-soft)]"
            :title="messages.renameConversation"
            :aria-label="messages.renameConversation"
            :disabled="!ready"
            @click="beginRename(conversation.id, conversation.title)"
          >
            <Pencil :size="15" aria-hidden="true" />
          </button>
          <button
            v-if="conversation.status === 'active'"
            type="button"
            data-testid="agent-archive-conversation"
            class="flex h-11 w-11 shrink-0 items-center justify-center rounded hover:bg-[var(--ek-accent-soft)]"
            :title="messages.archiveConversation"
            :aria-label="messages.archiveConversation"
            :disabled="!ready"
            @click="archiveConversation(conversation.id)"
          >
            <Archive :size="15" aria-hidden="true" />
          </button>
          <button
            v-else
            type="button"
            data-testid="agent-restore-conversation"
            class="flex h-11 w-11 shrink-0 items-center justify-center rounded hover:bg-[var(--ek-accent-soft)]"
            :title="messages.restoreConversation"
            :aria-label="messages.restoreConversation"
            :disabled="!ready"
            @click="restoreConversation(conversation.id)"
          >
            <ArchiveRestore :size="15" aria-hidden="true" />
          </button>
          <button
            type="button"
            data-testid="agent-delete-conversation"
            class="flex h-11 w-11 shrink-0 items-center justify-center rounded text-[var(--ek-danger)] hover:bg-[var(--ek-danger)]/10"
            :title="messages.deleteConversation"
            :aria-label="messages.deleteConversation"
            :disabled="!ready"
            @click="deleteConversationId = conversation.id"
          >
            <Trash2 :size="15" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>

    <section
      v-if="runtime.state.value.status === 'error'"
      role="alert"
      class="shrink-0 border-b border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] p-3 text-sm"
    >
      <strong>{{ messages.connectionFailed }}</strong>
      <p class="mt-1 text-[var(--ek-text-muted)]">{{ messages.reconnectHint }}</p>
      <button
        type="button"
        data-testid="agent-reconnect"
        class="mt-2 min-h-11 rounded px-3 text-[var(--ek-accent)]"
        :disabled="sending"
        @click="runtime.start()"
      >
        {{ messages.reconnect }}
      </button>
    </section>
    <div class="min-h-0 flex-1 overflow-y-auto p-3" aria-live="polite">
      <p v-if="turns.length === 0" class="text-center text-sm text-[var(--ek-text-muted)]">
        {{ messages.emptyTimeline }}
      </p>
      <div class="space-y-3">
        <div v-for="turn in turns" :key="turn.id" class="space-y-3">
          <div
            v-for="item in turn.userItems"
            :key="item.id"
            data-testid="agent-user-message"
            class="ml-8 rounded border border-[var(--ek-panel-border)] bg-[var(--ek-accent-soft)] px-3 py-2 text-sm leading-6 text-[var(--ek-text-primary)]"
          >
            {{ item.content }}
          </div>

          <details
            v-if="turn.traceItems.length > 0"
            open
            data-testid="agent-execution-trace"
            class="rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)]"
          >
            <summary
              class="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-medium"
            >
              <span>{{ messages.executionTrace }}</span>
              <ChevronDown :size="16" aria-hidden="true" />
            </summary>
            <div class="space-y-3 border-t border-[var(--ek-panel-border)] px-3 py-3">
              <div v-for="item in turn.traceItems" :key="item.id">
                <template v-if="item.kind === 'reasoning'">
                  <div class="mb-1 text-xs font-semibold text-[var(--ek-warning)]">
                    {{ messages.rawReasoning }}
                  </div>
                  <p class="whitespace-pre-wrap text-sm leading-6 text-[var(--ek-text-muted)]">
                    {{ item.content }}
                  </p>
                </template>
                <div
                  v-else-if="item.kind === 'error'"
                  data-testid="agent-turn-error"
                  class="border-l-2 border-[var(--ek-danger)] pl-3 text-sm"
                >
                  <div class="font-mono text-xs font-semibold text-[var(--ek-danger)]">
                    {{ messages.failed }} · {{ item.code }}
                  </div>
                  <p class="mt-1 whitespace-pre-wrap leading-6 text-[var(--ek-text-primary)]">
                    {{ item.message }}
                  </p>
                </div>
                <section
                  v-else-if="item.kind === 'interruption'"
                  data-testid="agent-turn-interrupted"
                  class="border-l-2 border-[var(--ek-warning)] pl-3 text-sm"
                >
                  <div class="font-medium text-[var(--ek-text-primary)]">
                    {{ messages.interrupted }}
                  </div>
                  <p class="mt-1 leading-5 text-[var(--ek-text-muted)]">
                    {{ messages.documentRevisionChanged }} · {{ messages.revision }}
                    {{ item.documentRevision }}
                  </p>
                  <button
                    v-if="canResumeInterruptedTurn(item)"
                    type="button"
                    data-testid="agent-resume-interrupted-turn"
                    class="mt-2 inline-flex min-h-9 items-center gap-2 rounded bg-[var(--ek-accent)] px-3 text-xs font-medium text-[var(--ek-accent-text)] hover:bg-[var(--ek-accent-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                    :disabled="!ready || sending"
                    @click="resumeInterruptedTurn"
                  >
                    <RefreshCw :size="14" aria-hidden="true" />
                    {{ messages.resumeOnLatestRevision }}
                  </button>
                </section>
                <section
                  v-else-if="item.kind === 'plan'"
                  data-testid="agent-plan"
                  class="border-l-2 border-[var(--ek-accent)] pl-3 text-sm"
                >
                  <div class="flex items-center justify-between gap-3">
                    <span class="font-medium text-[var(--ek-text-primary)]">
                      {{ messages.plan }} · {{ messages.version }} {{ item.currentVersion }}
                    </span>
                    <span class="text-xs text-[var(--ek-text-muted)]">
                      {{ currentPlan(item) ? planChangeLabel(currentPlan(item)!.change) : "" }}
                    </span>
                  </div>
                  <ul class="mt-2 space-y-1.5">
                    <li
                      v-for="step in currentPlan(item)?.steps ?? []"
                      :key="step.stepId"
                      class="flex items-start justify-between gap-3"
                    >
                      <span class="min-w-0 text-[var(--ek-text-primary)]">{{ step.title }}</span>
                      <span class="shrink-0 text-xs text-[var(--ek-text-muted)]">
                        {{ planStepStatus(step.status) }}
                      </span>
                    </li>
                  </ul>
                  <details v-if="item.versions.length > 1" class="mt-2 text-xs">
                    <summary class="min-h-8 cursor-pointer py-1 text-[var(--ek-text-muted)]">
                      {{ messages.planHistory }}
                    </summary>
                    <div class="space-y-2 border-l border-[var(--ek-panel-border)] pl-3">
                      <div
                        v-for="version in item.versions.filter(
                          (version) => version.version !== item.currentVersion,
                        )"
                        :key="version.version"
                      >
                        <div class="font-medium text-[var(--ek-text-muted)]">
                          {{ messages.version }} {{ version.version }} ·
                          {{ planChangeLabel(version.change) }}
                        </div>
                        <div
                          v-for="step in version.steps"
                          :key="step.stepId"
                          class="mt-1 flex justify-between gap-3 text-[var(--ek-text-muted)]"
                        >
                          <span>{{ step.title }}</span>
                          <span class="shrink-0">{{ planStepStatus(step.status) }}</span>
                        </div>
                      </div>
                    </div>
                  </details>
                </section>
                <section
                  v-else-if="item.kind === 'budget'"
                  data-testid="agent-budget-waiting"
                  class="border-l-2 border-[var(--ek-warning)] pl-3 text-sm"
                >
                  <div class="font-medium text-[var(--ek-text-primary)]">
                    {{ budgetLabel(item) }} · {{ item.used }}/{{ item.limit }}
                  </div>
                  <p class="mt-1 leading-5 text-[var(--ek-text-muted)]">{{ item.summary }}</p>
                  <button
                    v-if="canContinue(item)"
                    type="button"
                    data-testid="agent-continue-turn"
                    class="mt-2 inline-flex min-h-9 items-center gap-2 rounded bg-[var(--ek-accent)] px-3 text-xs font-medium text-[var(--ek-accent-text)] hover:bg-[var(--ek-accent-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                    :disabled="!ready || sending"
                    @click="continueTurn"
                  >
                    <Play :size="14" aria-hidden="true" />
                    {{ messages.continue }}
                  </button>
                </section>
                <section
                  v-else-if="item.kind === 'batch'"
                  data-testid="agent-partial-batch"
                  class="border-l-2 pl-3 text-sm"
                  :class="
                    item.status === 'partially_completed'
                      ? 'border-[var(--ek-warning)]'
                      : 'border-[var(--ek-accent)]'
                  "
                >
                  <div class="flex items-start justify-between gap-3">
                    <span class="font-medium text-[var(--ek-text-primary)]">
                      {{ messages.executionBatch }}
                    </span>
                    <span class="shrink-0 text-xs text-[var(--ek-text-muted)]">
                      {{ batchStatus(item) }}
                    </span>
                  </div>
                  <div v-if="item.effects.length > 0" class="mt-2">
                    <div class="text-xs font-medium text-[var(--ek-text-muted)]">
                      {{ messages.completedEffects }} · {{ item.committedEffectCount }}
                    </div>
                    <ul class="mt-1 space-y-1">
                      <li
                        v-for="effect in item.effects"
                        :key="effect.toolCallId"
                        class="flex items-start gap-2 text-xs leading-5 text-[var(--ek-text-primary)]"
                      >
                        <Check
                          :size="13"
                          class="mt-1 shrink-0 text-[var(--ek-success)]"
                          aria-hidden="true"
                        />
                        <span>{{ effect.summary }}</span>
                      </li>
                    </ul>
                  </div>
                  <div v-if="item.incomplete?.length" class="mt-2">
                    <div class="text-xs font-medium text-[var(--ek-text-muted)]">
                      {{ messages.incompleteEffects }} · {{ item.incomplete.length }}
                    </div>
                    <ul class="mt-1 space-y-1">
                      <li
                        v-for="effect in item.incomplete"
                        :key="effect.toolCallId"
                        class="flex items-start gap-2 text-xs leading-5 text-[var(--ek-text-primary)]"
                      >
                        <X
                          :size="13"
                          class="mt-1 shrink-0 text-[var(--ek-danger)]"
                          aria-hidden="true"
                        />
                        <span>{{ effect.summary }}</span>
                      </li>
                    </ul>
                  </div>
                  <p v-if="item.error" class="mt-2 text-xs leading-5 text-[var(--ek-danger)]">
                    <span class="font-mono font-semibold">{{ item.error.code }}</span>
                    · {{ item.error.message }}
                  </p>
                  <div v-if="isCurrentPartialBatch(item)" class="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      data-testid="agent-keep-partial"
                      class="inline-flex min-h-9 items-center gap-2 rounded bg-[var(--ek-accent)] px-3 text-xs font-medium text-[var(--ek-accent-text)] hover:bg-[var(--ek-accent-hover)]"
                      @click="keepPartialResults"
                    >
                      <Check :size="14" aria-hidden="true" />
                      {{ messages.keepResults }}
                    </button>
                    <button
                      type="button"
                      data-testid="agent-undo-partial"
                      class="inline-flex min-h-9 items-center gap-2 rounded border border-[var(--ek-panel-border)] px-3 text-xs font-medium text-[var(--ek-text-primary)] hover:bg-[var(--ek-accent-soft)] disabled:cursor-not-allowed disabled:opacity-40"
                      :disabled="!runtime.canUndoPartialResults()"
                      @click="undoPartialResults"
                    >
                      <Undo2 :size="14" aria-hidden="true" />
                      {{ messages.undoBatch }}
                    </button>
                  </div>
                </section>
                <div v-else-if="item.kind === 'execution'" class="text-sm">
                  <div class="flex items-start justify-between gap-3">
                    <div class="min-w-0">
                      <div class="font-mono text-xs text-[var(--ek-text-primary)]">
                        {{ item.name }}
                      </div>
                      <div class="mt-1 text-xs leading-5 text-[var(--ek-text-muted)]">
                        {{ item.summary }}
                      </div>
                    </div>
                    <span class="shrink-0 text-xs text-[var(--ek-text-muted)]">
                      {{ executionStatus(item) }}
                    </span>
                  </div>
                  <details
                    v-if="item.arguments || item.result"
                    data-testid="agent-tool-details"
                    class="mt-2 text-xs"
                  >
                    <summary class="min-h-8 cursor-pointer py-1 text-[var(--ek-text-muted)]">
                      {{ messages.arguments }} / {{ messages.result }}
                    </summary>
                    <div class="space-y-2 border-l border-[var(--ek-panel-border)] pl-3">
                      <div v-if="item.arguments">
                        <div class="font-medium text-[var(--ek-text-muted)]">
                          {{ messages.arguments }}
                        </div>
                        <pre
                          class="mt-1 overflow-x-auto whitespace-pre-wrap text-[var(--ek-text-primary)]"
                          >{{ formatted(item.arguments) }}</pre
                        >
                      </div>
                      <div v-if="item.result">
                        <div class="font-medium text-[var(--ek-text-muted)]">
                          {{ messages.result }}
                        </div>
                        <pre
                          class="mt-1 overflow-x-auto whitespace-pre-wrap text-[var(--ek-text-primary)]"
                          >{{ formatted(item.result) }}</pre
                        >
                      </div>
                    </div>
                  </details>
                  <details
                    v-if="item.status === 'reconciliation_required'"
                    data-testid="agent-reconciliation-entry"
                    class="mt-3 border-l-2 border-[var(--ek-warning)] pl-3 text-xs"
                  >
                    <summary
                      class="flex min-h-9 cursor-pointer items-center gap-2 py-1 font-medium text-[var(--ek-text-primary)]"
                    >
                      <TriangleAlert
                        :size="14"
                        class="shrink-0 text-[var(--ek-warning)]"
                        aria-hidden="true"
                      />
                      {{ messages.reconciliationRequired }}
                    </summary>
                    <p class="pb-1 leading-5 text-[var(--ek-text-muted)]">
                      {{ messages.reconciliationHint }}
                    </p>
                  </details>
                  <section
                    v-if="item.status === 'awaiting_approval' && item.proposal"
                    data-testid="agent-approval-gate"
                    class="mt-3 border-l-2 border-[var(--ek-warning)] pl-3"
                  >
                    <div class="flex items-center gap-2 font-medium text-[var(--ek-text-primary)]">
                      <Lock :size="14" aria-hidden="true" />
                      <span>{{ messages.awaitingApproval }} · {{ item.proposal.toolName }}</span>
                    </div>
                    <p class="mt-1 text-xs leading-5 text-[var(--ek-text-muted)]">
                      {{ item.proposal.impact.summary }}
                    </p>
                    <div class="mt-2 text-xs font-medium text-[var(--ek-text-muted)]">
                      {{ messages.approvalTargets }}
                    </div>
                    <div class="mt-1 flex flex-wrap gap-1.5">
                      <code
                        v-for="targetId in item.proposal.targetIds"
                        :key="targetId"
                        class="rounded bg-[var(--ek-accent-soft)] px-1.5 py-1 text-xs text-[var(--ek-text-primary)]"
                        >{{ targetId }}</code
                      >
                    </div>
                    <div class="mt-2 text-xs font-medium text-[var(--ek-text-muted)]">
                      {{ messages.arguments }}
                    </div>
                    <pre
                      class="mt-1 max-h-40 overflow-auto whitespace-pre-wrap text-xs text-[var(--ek-text-primary)]"
                      >{{ formatted(item.proposal.arguments) }}</pre
                    >
                    <div
                      v-if="
                        runtime.state.value.pendingApproval?.proposal.proposalId ===
                        item.proposal.proposalId
                      "
                      class="mt-3 flex flex-wrap gap-2"
                    >
                      <button
                        type="button"
                        data-testid="agent-approve-action"
                        class="inline-flex min-h-10 items-center gap-2 rounded bg-[var(--ek-accent)] px-3 text-xs font-medium text-[var(--ek-accent-text)] hover:bg-[var(--ek-accent-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                        :disabled="!ready || sending"
                        @click="resolveActionProposal('approved')"
                      >
                        <Check :size="14" aria-hidden="true" />
                        {{ messages.approveAction }}
                      </button>
                      <button
                        type="button"
                        data-testid="agent-reject-action"
                        class="inline-flex min-h-10 items-center gap-2 rounded border border-[var(--ek-danger)]/45 px-3 text-xs font-medium text-[var(--ek-danger)] hover:bg-[var(--ek-danger)]/10 disabled:cursor-not-allowed disabled:opacity-40"
                        :disabled="!ready || sending"
                        @click="resolveActionProposal('rejected')"
                      >
                        <X :size="14" aria-hidden="true" />
                        {{ messages.rejectAction }}
                      </button>
                    </div>
                  </section>
                </div>
              </div>
            </div>
          </details>

          <AgentFormattedReply
            v-for="item in turn.assistantItems"
            :key="item.id"
            :content="item.content"
            data-testid="agent-assistant-message"
            class="mr-6 border-l-2 border-[var(--ek-accent)] px-3 py-1 text-sm leading-6 text-[var(--ek-text-primary)]"
          />
        </div>
      </div>
    </div>

    <section
      v-if="runtime.state.value.activeTurn?.status === 'awaiting_write_lease'"
      data-testid="agent-write-lease-waiting"
      class="shrink-0 border-t border-[var(--ek-panel-border)] bg-[var(--ek-warning)]/5 px-3 py-2"
    >
      <div class="flex items-center gap-2 text-sm font-medium text-[var(--ek-text-primary)]">
        <Lock :size="15" aria-hidden="true" />
        {{ awaitingWriteLeaseLabel }}
      </div>
      <p class="mt-1 text-xs leading-5 text-[var(--ek-text-muted)]">
        {{ awaitingWriteLeaseHint }}
      </p>
    </section>

    <section
      v-if="runtime.state.value.pendingClarification"
      data-testid="agent-clarification"
      class="max-h-[45%] shrink-0 overflow-y-auto border-t border-[var(--ek-panel-border)] bg-[var(--ek-warning)]/5 p-3"
    >
      <div class="text-xs font-medium text-[var(--ek-text-primary)]">
        {{ messages.clarification }}
      </div>
      <div class="mt-2 grid gap-2">
        <button
          v-for="candidate in runtime.state.value.pendingClarification.candidates"
          :key="candidate.candidateId"
          type="button"
          data-testid="agent-clarification-candidate"
          :disabled="!ready || sending"
          :aria-label="`${messages.chooseCandidate}: ${candidate.label}`"
          class="flex min-h-10 items-center gap-2 rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] px-3 text-left text-sm text-[var(--ek-text-primary)] hover:border-[var(--ek-warning)] disabled:cursor-not-allowed disabled:opacity-40"
          @click="resolveClarification(candidate.candidateId)"
        >
          <Check :size="15" aria-hidden="true" />
          <span class="min-w-0 break-words">{{ candidate.label }}</span>
        </button>
      </div>
    </section>

    <form
      data-testid="agent-message-form"
      class="shrink-0 border-t border-[var(--ek-panel-border)] p-3"
      @submit.prevent="sendMessage"
    >
      <div
        class="flex items-end gap-2 rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] p-2 focus-within:border-[var(--ek-accent)]"
      >
        <textarea
          v-model="draft"
          data-testid="agent-message-input"
          rows="2"
          :disabled="!ready || sending"
          :aria-label="messages.title"
          class="max-h-32 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-1 py-2 text-base leading-5 text-[var(--ek-text-primary)] outline-none disabled:cursor-not-allowed disabled:opacity-60 xl:text-sm"
          @keydown.enter.exact="
            (event) => {
              if (!event.isComposing) {
                event.preventDefault();
                void sendMessage();
              }
            }
          "
        />
        <button
          v-if="runtime.state.value.activeTurn"
          type="button"
          data-testid="agent-stop-turn"
          :disabled="!ready || sending || runtime.state.value.activeTurn.status === 'stopping'"
          :aria-label="messages.stop"
          :title="messages.stop"
          class="flex h-11 w-11 shrink-0 items-center justify-center rounded border border-[var(--ek-danger)]/35 text-[var(--ek-danger)] hover:bg-[var(--ek-danger)]/10 disabled:cursor-not-allowed disabled:opacity-40"
          @click="stopTurn"
        >
          <Square :size="16" :stroke-width="2.25" aria-hidden="true" />
        </button>
        <button
          v-if="runtime.state.value.activeTurn"
          type="button"
          data-testid="agent-stop-and-start-turn"
          :disabled="!ready || sending || !draft.trim()"
          :aria-label="messages.stopAndStart"
          :title="messages.stopAndStart"
          class="flex h-11 w-11 shrink-0 items-center justify-center rounded border border-[var(--ek-panel-border)] text-[var(--ek-text-primary)] hover:bg-[var(--ek-accent-soft)] disabled:cursor-not-allowed disabled:opacity-40"
          @click="stopAndStartNewTurn"
        >
          <MessageSquarePlus :size="18" aria-hidden="true" />
        </button>
        <button
          type="submit"
          :disabled="!ready || sending || !draft.trim()"
          :aria-label="messages.send"
          :title="messages.send"
          class="flex h-11 w-11 shrink-0 items-center justify-center rounded bg-[var(--ek-accent)] text-[var(--ek-accent-text)] hover:bg-[var(--ek-accent-hover)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Send :size="18" aria-hidden="true" />
        </button>
      </div>
    </form>

    <Sheet
      :open="Boolean(pendingNavigation)"
      @update:open="
        (value) => {
          if (!value) pendingNavigation = undefined;
        }
      "
    >
      <SheetOverlay class="ek-agent-confirmation-backdrop">
        <SheetContent
          role="alertdialog"
          data-testid="agent-switch-confirmation"
          class="ek-agent-confirmation"
          :aria-describedby="undefined"
          @open-auto-focus="rememberConfirmationFocus"
          @close-auto-focus="restoreConfirmationFocus"
        >
          <SheetTitle>{{ messages.switchConversationTitle }}</SheetTitle>
          <p>{{ messages.switchConversationBody }}</p>
          <div>
            <button
              type="button"
              data-testid="agent-stay-current"
              @click="pendingNavigation = undefined"
            >
              {{ messages.stayCurrent }}
            </button>
            <button
              type="button"
              data-testid="agent-stop-and-switch"
              @click="stopAndSwitchConversation"
            >
              {{ messages.stopAndSwitch }}
            </button>
          </div>
        </SheetContent>
      </SheetOverlay>
    </Sheet>
    <Sheet
      :open="Boolean(deleteConversation)"
      @update:open="
        (value) => {
          if (!value) deleteConversationId = undefined;
        }
      "
    >
      <SheetOverlay class="ek-agent-confirmation-backdrop">
        <SheetContent
          role="alertdialog"
          data-testid="agent-delete-confirmation"
          class="ek-agent-confirmation"
          :aria-describedby="undefined"
          @open-auto-focus="rememberConfirmationFocus"
          @close-auto-focus="restoreConfirmationFocus"
        >
          <SheetTitle>{{ messages.deleteConversationTitle }}</SheetTitle>
          <p>{{ messages.deleteConversationBody }}</p>
          <div>
            <button type="button" @click="deleteConversationId = undefined">
              {{ messages.cancel }}
            </button>
            <button type="button" data-testid="agent-confirm-delete" @click="confirmDelete">
              {{ messages.confirmDelete }}
            </button>
          </div>
        </SheetContent>
      </SheetOverlay>
    </Sheet>
  </section>
</template>
