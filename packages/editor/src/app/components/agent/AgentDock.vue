<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from "vue";

import type {
  AgentTranscriptItem,
  CanvasAgentSnapshot,
  CanvasAgentStatus,
} from "@ek-aiot/2d-editor-agent";

import type { EditorMessages } from "../../../types/ui";

const props = defineProps<{
  snapshot: CanvasAgentSnapshot;
  messages: EditorMessages["agent"];
}>();

const emit = defineEmits<{
  submit: [message: string];
  respond: [answer: string];
  approve: [options: { readonly enhancedConfirmation?: boolean }];
  cancel: [];
  reset: [];
}>();

const expanded = ref(true);
const draft = ref("");
const enhancedConfirmed = ref(false);
const inputRef = ref<HTMLTextAreaElement | null>(null);
const conversationRef = ref<HTMLElement | null>(null);
const followLatestMessage = ref(true);
const promptId = useId();

const statusText = computed(() => {
  const statusMessages: Record<CanvasAgentStatus, string> = {
    idle: props.messages.statusIdle,
    analyzing: props.messages.statusAnalyzing,
    awaiting_clarification: props.messages.statusClarification,
    planning: props.messages.statusPlanning,
    validating: props.messages.statusValidating,
    awaiting_approval: props.messages.statusApproval,
    executing: props.messages.statusExecuting,
    cancel_pending: props.messages.statusCancelPending,
    succeeded: props.messages.statusSucceeded,
    failed: props.messages.statusFailed,
    cancelled: props.messages.statusCancelled,
  };
  return statusMessages[props.snapshot.status];
});

const active = computed(() =>
  ["analyzing", "planning", "validating", "executing", "cancel_pending"].includes(
    props.snapshot.status,
  ),
);
const awaitingClarification = computed(() => props.snapshot.status === "awaiting_clarification");
const awaitingApproval = computed(() => props.snapshot.status === "awaiting_approval");
const requiresEnhancedConfirmation = computed(
  () => props.snapshot.impactSummary?.requiresEnhancedConfirmation === true,
);
const executeDisabled = computed(
  () => requiresEnhancedConfirmation.value && !enhancedConfirmed.value,
);
const planningReplyActive = computed(() =>
  ["analyzing", "planning", "validating"].includes(props.snapshot.status),
);

function transcriptLabel(item: AgentTranscriptItem): string {
  if (item.role === "user") return props.messages.userLabel;
  if (item.role === "agent") return props.messages.agentLabel;
  return props.messages.systemLabel;
}

function transcriptText(item: AgentTranscriptItem): string {
  if (item.kind !== "status") return item.text;
  const labels = {
    plan_revising: props.messages.planRevising,
    execution_succeeded: props.messages.executionSucceeded,
    operation_cancelled: props.messages.operationCancelled,
    request_failed: props.messages.requestFailed,
  };
  const label = labels[item.status];
  return item.detail ? `${label}: ${item.detail}` : label;
}

function structuredTranscriptTitle(item: AgentTranscriptItem): string {
  if (item.kind === "plan_candidate") return props.messages.planCandidate;
  return props.messages.validationFeedback;
}

function isStructuredTranscript(item: AgentTranscriptItem): boolean {
  return item.kind === "plan_candidate" || item.kind === "validation_feedback";
}

function onConversationScroll(): void {
  const conversation = conversationRef.value;
  if (!conversation) return;
  followLatestMessage.value =
    conversation.scrollHeight - conversation.scrollTop - conversation.clientHeight < 32;
}

async function scrollToLatestMessage(force = false): Promise<void> {
  await nextTick();
  const conversation = conversationRef.value;
  if (!conversation || (!force && !followLatestMessage.value)) return;
  conversation.scrollTop = conversation.scrollHeight;
}

function countLabel(count: number, singular: string, plural: string): string {
  const label = count === 1 ? singular : plural;
  const separator = /^[\u3400-\u9fff]/u.test(label) ? "" : " ";
  return `${count}${separator}${label}`;
}

const impactEntries = computed(() => {
  const impact = props.snapshot.impactSummary;
  if (!impact) return [];
  const removedConnections = new Set([...impact.deletedConnectionIds, ...impact.cascadedPipeIds])
    .size;
  const entries: Array<readonly [number, string]> = [
    [
      impact.createdNodeIds.length,
      countLabel(
        impact.createdNodeIds.length,
        props.messages.createdNode,
        props.messages.createdNodes,
      ),
    ],
    [
      impact.modifiedNodeIds.length,
      countLabel(
        impact.modifiedNodeIds.length,
        props.messages.modifiedNode,
        props.messages.modifiedNodes,
      ),
    ],
    [
      impact.deletedNodeIds.length,
      countLabel(
        impact.deletedNodeIds.length,
        props.messages.deletedNode,
        props.messages.deletedNodes,
      ),
    ],
    [
      impact.createdConnectionIds.length,
      countLabel(
        impact.createdConnectionIds.length,
        props.messages.createdConnection,
        props.messages.createdConnections,
      ),
    ],
    [
      removedConnections,
      countLabel(
        removedConnections,
        props.messages.removedConnection,
        props.messages.removedConnections,
      ),
    ],
    [
      impact.upsertedBindings.length,
      countLabel(
        impact.upsertedBindings.length,
        props.messages.updatedBinding,
        props.messages.updatedBindings,
      ),
    ],
    [
      impact.deletedBindings.length,
      countLabel(
        impact.deletedBindings.length,
        props.messages.removedBinding,
        props.messages.removedBindings,
      ),
    ],
    [
      impact.pendingBindingIds.length,
      countLabel(
        impact.pendingBindingIds.length,
        props.messages.pendingBinding,
        props.messages.pendingBindings,
      ),
    ],
    [
      impact.defaultsApplied.length,
      countLabel(
        impact.defaultsApplied.length,
        props.messages.defaultApplied,
        props.messages.defaultsApplied,
      ),
    ],
    [
      impact.warnings.length,
      countLabel(impact.warnings.length, props.messages.warning, props.messages.warnings),
    ],
  ];
  return entries.filter(([count]) => count > 0).map(([, label]) => label);
});

function submitDraft(): void {
  const message = draft.value.trim();
  if (!message || active.value || awaitingApproval.value) return;
  if (awaitingClarification.value) emit("respond", message);
  else emit("submit", message);
  draft.value = "";
}

function onInputKeydown(event: KeyboardEvent): void {
  if (event.key !== "Enter" || (!event.ctrlKey && !event.metaKey)) return;
  event.preventDefault();
  submitDraft();
}

function approve(): void {
  emit("approve", { enhancedConfirmation: enhancedConfirmed.value });
}

watch(
  () => props.snapshot.compiledPlan?.compiledPlanId,
  () => {
    enhancedConfirmed.value = false;
  },
);

watch(
  () => props.snapshot.pendingQuestion?.id,
  async (questionId) => {
    if (!questionId) return;
    expanded.value = true;
    await nextTick();
    inputRef.value?.focus();
  },
);

watch(
  () => props.snapshot.transcript.length,
  (length, previousLength) => {
    if (length > previousLength) void scrollToLatestMessage();
  },
);

watch(expanded, (isExpanded) => {
  if (isExpanded) void scrollToLatestMessage(true);
});
</script>

<template>
  <section
    class="w-full shrink-0 border-t border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] text-[var(--ek-text-primary)]"
    :aria-label="messages.title"
  >
    <header class="flex min-h-11 items-center justify-between gap-3 px-3">
      <div class="min-w-0">
        <span class="text-xs font-semibold">{{ messages.title }}</span>
        <span class="ml-2 text-xs text-[var(--ek-text-muted)]" aria-live="polite">
          {{ statusText }}
        </span>
      </div>
      <button
        type="button"
        class="h-11 w-11 shrink-0 border border-[var(--ek-panel-border)] text-sm hover:bg-[var(--ek-hover-bg)]"
        :title="expanded ? messages.collapse : messages.expand"
        :aria-label="expanded ? messages.collapse : messages.expand"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
      >
        {{ expanded ? "−" : "+" }}
      </button>
    </header>

    <div
      v-if="expanded"
      class="grid max-h-[45vh] min-h-72 grid-cols-1 overflow-y-auto border-t border-[var(--ek-panel-border)] lg:h-[45vh] lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.8fr)] lg:overflow-hidden"
    >
      <div class="flex min-h-0 min-w-0 flex-col p-3">
        <div
          v-if="snapshot.transcript.length || planningReplyActive"
          ref="conversationRef"
          class="mb-3 min-h-28 max-h-48 flex-1 space-y-3 overflow-y-auto border-b border-[var(--ek-panel-border)] pb-3 text-xs lg:max-h-none"
          role="log"
          :aria-label="messages.conversation"
          aria-live="polite"
          aria-relevant="additions text"
          @scroll="onConversationScroll"
        >
          <article
            v-for="item in snapshot.transcript"
            :key="item.id"
            class="flex"
            :class="item.role === 'user' ? 'justify-end' : 'justify-start'"
            :data-transcript-id="item.id"
            :data-role="item.role"
            :data-kind="item.kind"
          >
            <div
              v-if="item.role !== 'system'"
              class="max-w-[88%] border px-3 py-2"
              :class="
                item.role === 'user'
                  ? 'rounded-md border-[var(--ek-accent)] bg-[var(--ek-hover-bg)]'
                  : 'rounded-md border-[var(--ek-panel-border)] bg-[var(--ek-input-bg)]'
              "
            >
              <template v-if="isStructuredTranscript(item)">
                <details open>
                  <summary
                    class="cursor-pointer select-none text-[11px] font-semibold text-[var(--ek-text-primary)]"
                  >
                    {{ structuredTranscriptTitle(item) }}
                  </summary>
                  <pre
                    class="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words border-t border-[var(--ek-panel-border)] pt-2 font-mono text-xs leading-5 text-[var(--ek-text-muted)]"
                    >{{ transcriptText(item) }}</pre
                  >
                </details>
              </template>
              <template v-else>
                <div class="mb-1 text-[11px] font-semibold text-[var(--ek-text-primary)]">
                  {{ transcriptLabel(item) }}
                </div>
                <p
                  class="whitespace-pre-wrap break-words text-sm leading-5 text-[var(--ek-text-muted)]"
                >
                  {{ transcriptText(item) }}
                </p>
              </template>
            </div>
            <div
              v-else
              class="w-full border-l-2 border-[var(--ek-panel-border)] px-3 py-1.5 text-[var(--ek-text-muted)]"
            >
              <span class="font-semibold text-[var(--ek-text-primary)]">
                {{ transcriptLabel(item) }}:
              </span>
              <span class="ml-1">{{ transcriptText(item) }}</span>
            </div>
          </article>
          <div v-if="planningReplyActive" class="flex justify-start" aria-hidden="true">
            <div
              class="max-w-[88%] rounded-md border border-[var(--ek-panel-border)] bg-[var(--ek-input-bg)] px-3 py-2"
            >
              <div class="mb-1 text-[11px] font-semibold">{{ messages.agentLabel }}</div>
              <div class="flex items-center gap-2 text-sm text-[var(--ek-text-muted)]">
                <span class="inline-block h-3 w-0.5 animate-pulse bg-[var(--ek-accent)]"></span>
                <span>{{ statusText }}</span>
              </div>
            </div>
          </div>
        </div>
        <label class="sr-only" :for="promptId">{{ messages.promptPlaceholder }}</label>
        <textarea
          :id="promptId"
          ref="inputRef"
          v-model="draft"
          class="min-h-20 w-full resize-y border border-[var(--ek-panel-border)] bg-[var(--ek-input-bg)] p-2 text-sm outline-none focus:border-[var(--ek-accent)]"
          :placeholder="messages.promptPlaceholder"
          :disabled="active || awaitingApproval"
          @keydown="onInputKeydown"
        />
        <div class="mt-2 flex flex-wrap items-center gap-2">
          <button
            v-if="!awaitingApproval"
            type="button"
            class="min-h-11 border border-[var(--ek-accent)] bg-[var(--ek-accent)] px-3 py-1.5 text-xs font-medium text-[var(--ek-accent-text)] disabled:cursor-not-allowed disabled:opacity-50"
            :disabled="!draft.trim() || active"
            @click="submitDraft"
          >
            {{ awaitingClarification ? messages.answer : messages.submit }}
          </button>
          <button
            v-if="active"
            type="button"
            class="min-h-11 border border-[var(--ek-panel-border)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--ek-hover-bg)]"
            @click="emit('cancel')"
          >
            {{ messages.cancel }}
          </button>
          <button
            v-if="['succeeded', 'failed', 'cancelled'].includes(snapshot.status)"
            type="button"
            class="min-h-11 border border-[var(--ek-panel-border)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--ek-hover-bg)]"
            @click="emit('reset')"
          >
            {{ messages.reset }}
          </button>
        </div>
        <div v-if="snapshot.error" class="mt-2 text-xs text-[var(--ek-danger)]" role="alert">
          <p>{{ snapshot.error.message }}</p>
          <p v-if="snapshot.error.diagnosticId" class="mt-1 font-mono">
            {{ messages.diagnosticId }}: {{ snapshot.error.diagnosticId }}
          </p>
        </div>
        <p
          v-if="snapshot.recoveryStatus === 'unconfirmed'"
          class="mt-2 text-xs font-medium text-[var(--ek-danger)]"
          role="alert"
        >
          {{ messages.recoveryUnconfirmed }}
        </p>
      </div>

      <div
        class="min-h-0 min-w-0 overflow-y-auto border-t border-[var(--ek-panel-border)] p-3 lg:border-l lg:border-t-0"
      >
        <template v-if="snapshot.proposedPlan">
          <h3 class="text-xs font-semibold">{{ messages.intentSummary }}</h3>
          <p class="mt-1 text-sm text-[var(--ek-text-muted)]">
            {{ snapshot.proposedPlan.intentSummary }}
          </p>
        </template>
        <template v-if="snapshot.impactSummary">
          <h3 class="mt-3 text-xs font-semibold">{{ messages.impactSummary }}</h3>
          <ul v-if="impactEntries.length" class="mt-1 space-y-1 text-xs">
            <li v-for="entry in impactEntries" :key="entry">{{ entry }}</li>
          </ul>
          <p v-else class="mt-1 text-xs text-[var(--ek-text-muted)]">{{ messages.noImpact }}</p>
        </template>
        <template v-if="awaitingApproval">
          <label
            v-if="requiresEnhancedConfirmation"
            class="mt-3 flex min-h-11 items-start gap-2 text-xs text-[var(--ek-danger)]"
          >
            <input v-model="enhancedConfirmed" class="mt-0.5" type="checkbox" />
            <span>{{ messages.enhancedConfirmation }}</span>
          </label>
          <button
            type="button"
            class="mt-3 min-h-11 border border-[var(--ek-accent)] bg-[var(--ek-accent)] px-3 py-1.5 text-xs font-medium text-[var(--ek-accent-text)] disabled:cursor-not-allowed disabled:opacity-50"
            :disabled="executeDisabled"
            @click="approve"
          >
            {{ messages.execute }}
          </button>
        </template>
      </div>
    </div>
  </section>
</template>
