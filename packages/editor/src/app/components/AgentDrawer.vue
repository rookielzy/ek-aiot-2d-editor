<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";

import { editorUiClassNames as ui } from "../editorUiClassNames";
import { useEditorUiRuntime } from "../editorUiRuntimeContext";
import type { AgentReviewController } from "../composables/useAgentReview";
import type { AgentDomainDiffItem } from "@ek-aiot/2d-editor-core";

const props = defineProps<{
  open: boolean;
  editable: boolean;
  review: AgentReviewController;
}>();

const emit = defineEmits<{
  close: [];
}>();

interface DiffGroup {
  key: string;
  label: string;
  items: readonly AgentDomainDiffItem[];
}

const uiRuntime = useEditorUiRuntime();
const messages = computed(() => uiRuntime.messages.agent);
const promptRef = ref<HTMLTextAreaElement | null>(null);

const targetSummary = computed(() => {
  const target = props.review.target.value;
  if (!target) return messages.value.targetRequired;
  if (target.kind === "selection") {
    return `${messages.value.targetSelection}: ${target.nodeIds.length}`;
  }
  const rect = target.rect;
  return `${messages.value.targetRect}: ${rect.x},${rect.y} ${rect.width}x${rect.height}`;
});

const statusLabel = computed(() => {
  switch (props.review.status.value) {
    case "running":
      return messages.value.loading;
    case "partial_proposal":
      return messages.value.partialProposal;
    case "proposal_ready":
      return messages.value.proposalReady;
    case "not_configured":
      return messages.value.notConfigured;
    case "agent_runtime_incompatible":
      return messages.value.incompatible;
    case "provider_error":
      return messages.value.providerError;
    case "apply_failed":
      return messages.value.applyFailed;
    case "stale":
      return messages.value.stale;
    case "applied":
      return messages.value.applied;
    case "rejected":
      return messages.value.rejected;
    default:
      return messages.value.idle;
  }
});

const statusClass = computed(() => {
  if (props.review.status.value === "proposal_ready" || props.review.status.value === "applied") {
    return ui.statusSuccess;
  }
  if (
    props.review.status.value === "provider_error" ||
    props.review.status.value === "apply_failed" ||
    props.review.status.value === "stale" ||
    props.review.status.value === "agent_runtime_incompatible"
  ) {
    return ui.statusDanger;
  }
  return ui.statusMuted;
});

const diffGroups = computed<DiffGroup[]>(() => {
  const diff = props.review.proposal.value?.domainDiff;
  if (!diff) return [];
  return [
    { key: "createdNodes", label: messages.value.createdNodes, items: diff.createdNodes },
    { key: "movedNodes", label: messages.value.movedNodes, items: diff.movedNodes },
    { key: "createdPipes", label: messages.value.createdPipes, items: diff.createdPipes },
    {
      key: "reconnectedPipes",
      label: messages.value.reconnectedPipes,
      items: diff.reconnectedPipes,
    },
    { key: "textChanges", label: messages.value.textChanges, items: diff.textChanges },
    { key: "nameChanges", label: messages.value.nameChanges, items: diff.nameChanges },
    {
      key: "deviceInfoChanges",
      label: messages.value.deviceInfoChanges,
      items: diff.deviceInfoChanges,
    },
  ].filter((group) => group.items.length > 0);
});

const riskItems = computed<readonly AgentDomainDiffItem[]>(
  () => props.review.proposal.value?.domainDiff.risks ?? [],
);

const canReject = computed(
  () =>
    props.review.proposal.value !== null &&
    props.review.status.value !== "applied" &&
    props.review.status.value !== "rejected",
);

const applyDisabledReason = computed(() => {
  if (!props.editable) return messages.value.applyDisabledReadonly;
  if (props.review.status.value === "running") return messages.value.loading;
  if (props.review.status.value === "stale") return messages.value.applyDisabledStale;
  if (props.review.status.value === "applied" || props.review.status.value === "rejected") {
    return messages.value.applyDisabledStatus;
  }
  if (!props.review.proposal.value) return messages.value.applyDisabledMalformed;
  if (props.review.proposal.value.steps.length === 0) return messages.value.applyDisabledEmpty;
  return "";
});

const runDisabled = computed(() => !props.editable || !props.review.canRun.value);
const applyDisabled = computed(() => !props.editable || !props.review.canApply.value);

function onPromptInput(event: Event): void {
  props.review.setPrompt((event.target as HTMLTextAreaElement).value);
}

function onClose(): void {
  emit("close");
}

function onReject(): void {
  props.review.reject();
}

function onApply(): void {
  props.review.confirm();
}

watch(
  () => props.open,
  async (open, _previous, onCleanup) => {
    if (!open) return;
    await nextTick();
    promptRef.value?.focus();

    const onKeydown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      emit("close");
    };
    window.addEventListener("keydown", onKeydown);
    onCleanup(() => window.removeEventListener("keydown", onKeydown));
  },
  { immediate: true },
);
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-50 flex justify-end bg-black/25">
      <aside
        class="flex h-full w-full max-w-3xl flex-col border-l border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] text-[var(--ek-text-primary)] shadow-2xl"
        :style="uiRuntime.cssVars"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ek-agent-drawer-title"
      >
        <header
          class="flex h-12 shrink-0 items-center justify-between border-b border-[var(--ek-panel-border)] px-3"
        >
          <div class="flex min-w-0 items-center gap-3">
            <div id="ek-agent-drawer-title" :class="ui.sectionTitle">
              {{ messages.title }}
            </div>
            <div class="truncate text-[11px] font-medium" :class="statusClass">
              {{ statusLabel }}
            </div>
          </div>
          <button type="button" :class="ui.buttonSecondaryToolbar" @click="onClose">
            {{ messages.close }}
          </button>
        </header>

        <main class="min-h-0 flex-1 space-y-4 overflow-auto p-3">
          <section class="space-y-2 border-b border-[var(--ek-panel-border)] pb-3">
            <div class="flex flex-wrap items-end gap-2">
              <label class="min-w-0 flex-1">
                <div :class="ui.fieldLabel">{{ messages.prompt }}</div>
                <textarea
                  ref="promptRef"
                  class="mt-1 min-h-24 w-full resize-y rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] px-2 py-2 text-sm text-[var(--ek-text-primary)] placeholder:text-[var(--ek-text-muted)] disabled:cursor-not-allowed disabled:opacity-60"
                  :value="review.prompt.value"
                  :placeholder="messages.promptPlaceholder"
                  :disabled="!editable || review.status.value === 'running'"
                  @input="onPromptInput"
                />
              </label>
              <button
                type="button"
                :class="ui.buttonPrimaryToolbar"
                class="min-h-10 shrink-0"
                :disabled="runDisabled"
                @click="review.run()"
              >
                {{ messages.run }}
              </button>
            </div>
            <div
              class="flex flex-wrap items-center gap-2 text-[11px]"
              :class="review.target.value ? ui.statusMuted : ui.warningText"
            >
              <span class="font-medium">{{ messages.target }}:</span>
              <span>{{ targetSummary }}</span>
              <span v-if="!editable" class="font-medium text-[var(--ek-warning)]">
                {{ messages.readonly }}
              </span>
            </div>
          </section>

          <section class="space-y-2">
            <div :class="ui.sectionTitle">{{ messages.timeline }}</div>
            <ol v-if="review.timeline.value.length > 0" class="space-y-2">
              <li
                v-for="event in review.timeline.value"
                :key="event.id"
                class="rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] p-2"
              >
                <div class="text-xs font-medium text-[var(--ek-text-primary)]">
                  {{ event.safeSummary }}
                </div>
                <details v-if="event.tool" class="mt-2 text-[11px] text-[var(--ek-text-muted)]">
                  <summary class="cursor-pointer font-medium">
                    {{ messages.toolSummary }} - {{ event.tool.toolName }}
                  </summary>
                  <div v-if="event.tool.inputSummary" class="mt-1">
                    {{ event.tool.inputSummary }}
                  </div>
                  <div v-if="event.tool.outputSummary" class="mt-1">
                    {{ event.tool.outputSummary }}
                  </div>
                  <div v-if="event.tool.outputCount !== undefined" class="mt-1">
                    {{ event.tool.outputCount }}
                  </div>
                </details>
              </li>
            </ol>
            <div v-else :class="ui.helperText">{{ messages.emptyTimeline }}</div>
          </section>

          <section class="space-y-2">
            <div :class="ui.sectionTitle">{{ messages.domainDiff }}</div>
            <div v-if="diffGroups.length > 0" class="space-y-3">
              <div v-for="group in diffGroups" :key="group.key" class="space-y-1">
                <div class="text-[11px] font-semibold text-[var(--ek-text-muted)]">
                  {{ group.label }}
                </div>
                <div
                  v-for="item in group.items"
                  :key="item.id"
                  class="rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] p-2 text-xs"
                >
                  <div class="font-medium">{{ item.safeSummary }}</div>
                  <div
                    v-if="item.before !== undefined || item.after !== undefined"
                    class="mt-1 truncate text-[11px] text-[var(--ek-text-muted)]"
                  >
                    <span v-if="item.before !== undefined"
                      >{{ messages.before }}: {{ item.before }}</span
                    >
                    <span v-if="item.after !== undefined" class="ml-2">
                      {{ messages.after }}: {{ item.after }}
                    </span>
                  </div>
                </div>
              </div>
            </div>
            <div v-else :class="ui.helperText">{{ messages.noChanges }}</div>
          </section>

          <section class="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div class="space-y-2">
              <div :class="ui.sectionTitle">{{ messages.unresolved }}</div>
              <ul v-if="review.unresolved.value.length > 0" class="space-y-1">
                <li
                  v-for="item in review.unresolved.value"
                  :key="`${item.code}-${item.targetId ?? item.safeSummary}`"
                  class="rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] p-2 text-xs"
                >
                  {{ item.safeSummary }}
                </li>
              </ul>
              <div v-else :class="ui.helperText">{{ messages.emptyUnresolved }}</div>
            </div>

            <div class="space-y-2">
              <div :class="ui.sectionTitle">{{ messages.warnings }}</div>
              <ul
                v-if="
                  review.warnings.value.length > 0 ||
                  review.validationIssues.value.length > 0 ||
                  riskItems.length > 0 ||
                  review.skipped.value.length > 0
                "
                class="space-y-1"
              >
                <li
                  v-for="item in review.warnings.value"
                  :key="`warning-${item.code}-${item.path ?? item.safeSummary}`"
                  class="rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] p-2 text-xs text-[var(--ek-warning)]"
                >
                  {{ item.safeSummary }}
                </li>
                <li
                  v-for="item in review.validationIssues.value"
                  :key="`issue-${item.code}-${item.path ?? item.safeSummary}`"
                  class="rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] p-2 text-xs text-[var(--ek-danger)]"
                >
                  {{ item.safeSummary }}
                </li>
                <li
                  v-for="item in riskItems"
                  :key="`risk-${item.id}`"
                  class="rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] p-2 text-xs text-[var(--ek-warning)]"
                >
                  {{ item.safeSummary }}
                </li>
                <li
                  v-for="item in review.skipped.value"
                  :key="`skipped-${item.kind}-${item.id}`"
                  class="rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] p-2 text-xs text-[var(--ek-text-muted)]"
                >
                  {{ messages.skipped }}: {{ item.safeSummary }}
                </li>
              </ul>
              <div v-else :class="ui.helperText">{{ messages.emptyWarnings }}</div>
            </div>
          </section>

          <section v-if="review.runtimeErrors.value.length > 0" class="space-y-2">
            <div :class="ui.sectionTitle">{{ messages.runtimeErrors }}</div>
            <ul class="space-y-1">
              <li
                v-for="error in review.runtimeErrors.value"
                :key="error.code"
                class="rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] p-2 text-xs text-[var(--ek-danger)]"
              >
                {{ error.safeSummary }}
              </li>
            </ul>
          </section>
        </main>

        <footer
          class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--ek-panel-border)] p-3"
        >
          <button
            type="button"
            :class="ui.buttonSecondary"
            class="min-h-10"
            :disabled="!canReject"
            @click="onReject"
          >
            {{ messages.reject }}
          </button>
          <div class="flex min-w-0 flex-wrap items-center justify-end gap-2">
            <div v-if="applyDisabledReason" class="text-[11px] text-[var(--ek-text-muted)]">
              {{ applyDisabledReason }}
            </div>
            <button type="button" :class="ui.buttonSecondary" class="min-h-10" @click="onClose">
              {{ messages.cancel }}
            </button>
            <button
              type="button"
              :class="ui.buttonPrimaryToolbar"
              class="min-h-10"
              :disabled="applyDisabled"
              :title="applyDisabledReason"
              @click="onApply"
            >
              {{ messages.apply }}
            </button>
          </div>
        </footer>
      </aside>
    </div>
  </Teleport>
</template>
