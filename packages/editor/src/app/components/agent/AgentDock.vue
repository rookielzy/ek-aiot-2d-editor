<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from "vue";

import type { CanvasAgentSnapshot, CanvasAgentStatus } from "@ek-aiot/2d-editor-agent";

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
  return [
    countLabel(
      impact.createdNodeIds.length,
      props.messages.createdNode,
      props.messages.createdNodes,
    ),
    countLabel(
      impact.modifiedNodeIds.length,
      props.messages.modifiedNode,
      props.messages.modifiedNodes,
    ),
    countLabel(
      impact.deletedNodeIds.length,
      props.messages.deletedNode,
      props.messages.deletedNodes,
    ),
    countLabel(
      impact.createdConnectionIds.length,
      props.messages.createdConnection,
      props.messages.createdConnections,
    ),
    countLabel(
      removedConnections,
      props.messages.removedConnection,
      props.messages.removedConnections,
    ),
    countLabel(
      impact.upsertedBindings.length,
      props.messages.updatedBinding,
      props.messages.updatedBindings,
    ),
    countLabel(
      impact.deletedBindings.length,
      props.messages.removedBinding,
      props.messages.removedBindings,
    ),
    countLabel(
      impact.pendingBindingIds.length,
      props.messages.pendingBinding,
      props.messages.pendingBindings,
    ),
    countLabel(
      impact.defaultsApplied.length,
      props.messages.defaultApplied,
      props.messages.defaultsApplied,
    ),
    countLabel(impact.warnings.length, props.messages.warning, props.messages.warnings),
  ].filter((entry) => !entry.startsWith("0 "));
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
      class="grid max-h-[45vh] min-h-44 grid-cols-1 overflow-auto border-t border-[var(--ek-panel-border)] lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.8fr)]"
    >
      <div class="min-w-0 p-3">
        <div
          v-if="snapshot.transcript.length"
          class="mb-3 max-h-24 space-y-1 overflow-y-auto text-xs"
          :aria-label="messages.conversation"
        >
          <p v-for="(item, index) in snapshot.transcript" :key="`${index}-${item.role}`">
            <span class="font-semibold">
              {{ item.role === "user" ? messages.userLabel : messages.agentLabel }}:
            </span>
            <span class="ml-1 text-[var(--ek-text-muted)]">{{ item.text }}</span>
          </p>
        </div>
        <label class="sr-only" :for="promptId">{{ messages.promptPlaceholder }}</label>
        <p
          v-if="snapshot.pendingQuestion"
          class="mb-2 text-sm font-medium text-[var(--ek-text-primary)]"
        >
          {{ snapshot.pendingQuestion.prompt }}
        </p>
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
        <p v-if="snapshot.error" class="mt-2 text-xs text-[var(--ek-danger)]" role="alert">
          {{ snapshot.error.message }}
        </p>
        <p
          v-if="snapshot.recoveryStatus === 'unconfirmed'"
          class="mt-2 text-xs font-medium text-[var(--ek-danger)]"
          role="alert"
        >
          {{ messages.recoveryUnconfirmed }}
        </p>
      </div>

      <div class="min-w-0 border-t border-[var(--ek-panel-border)] p-3 lg:border-l lg:border-t-0">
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
