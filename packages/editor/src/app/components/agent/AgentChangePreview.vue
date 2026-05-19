<script setup lang="ts">
import { computed } from "vue";

import { EditorMode, type EditorMode as EditorModeValue } from "../../../types/interaction";
import type { EditorAgentDocumentDiffRecord } from "../../../types/agent";
import type {
  EditorAgentProposalState,
  EditorAgentSessionProposal,
} from "../../composables/useEditorAgentSession";
import { editorUiClassNames as ui } from "../../editorUiClassNames";
import { useEditorUiRuntime } from "../../editorUiRuntimeContext";

const props = defineProps<{
  proposal: EditorAgentSessionProposal | null;
  proposalState: EditorAgentProposalState;
  mode: EditorModeValue;
  nodeNamesById: Readonly<Record<string, string>>;
  applying: boolean;
  onApprove: () => void | Promise<void>;
  onReject: () => void | Promise<void>;
}>();

const uiRuntime = useEditorUiRuntime();
const messages = computed(() => uiRuntime.messages.agent);

const groupedDiff = computed(() => {
  const groups = new Map<string, EditorAgentDocumentDiffRecord[]>();
  for (const record of props.proposal?.summary.diff.records ?? []) {
    const list = groups.get(record.kind) ?? [];
    list.push(record);
    groups.set(record.kind, list);
  }
  return [...groups.entries()].map(([kind, records]) => ({ kind, records }));
});

const approveDisabledReason = computed(() => {
  if (props.proposalState.canApply) return "";
  if (props.proposalState.reason === "readonly") return messages.value.applyDisabledReadonly;
  if (props.proposalState.reason === "stale") return messages.value.applyDisabledStale;
  if (props.proposalState.reason === "malformed") return messages.value.applyDisabledMalformed;
  if (props.proposalState.reason === "empty-diff") return messages.value.applyDisabledEmpty;
  return messages.value.applyDisabledStatus;
});

const riskLabel = computed(() => {
  if (!props.proposal) return "";
  if (props.proposal.risk === "high") return messages.value.riskHigh;
  if (props.proposal.risk === "medium") return messages.value.riskMedium;
  if (props.proposal.risk === "low") return messages.value.riskLow;
  return messages.value.riskNone;
});

const canReject = computed(() => props.proposal?.status === "pending");
const canApprove = computed(
  () => props.proposalState.canApply && props.mode === EditorMode.EDIT && !props.applying,
);

function affectedLabel(record: EditorAgentDocumentDiffRecord): string {
  const labels = record.affected.map((item: EditorAgentDocumentDiffRecord["affected"][number]) => {
    if (item.label) return item.label;
    if (item.kind === "node" && item.id) return props.nodeNamesById[item.id] ?? item.id;
    return item.id ?? item.parentId ?? item.kind;
  });
  return labels.length > 0 ? labels.join(", ") : messages.value.unknownNode;
}
</script>

<template>
  <section :class="ui.card">
    <div class="flex items-start justify-between gap-3">
      <div>
        <div :class="ui.sectionTitle">{{ messages.proposal }}</div>
        <div v-if="proposal" class="mt-1 text-xs text-[var(--ek-text-primary)]">
          {{ proposal.summary.title || messages.summary }}
        </div>
        <div v-else :class="['mt-1', ui.helperText]">{{ messages.proposalEmpty }}</div>
      </div>
      <div v-if="proposal" class="rounded bg-[var(--ek-accent-soft)] px-2 py-1 text-[11px]">
        {{ messages.risk }}: {{ riskLabel }}
      </div>
    </div>

    <template v-if="proposal">
      <div v-if="proposal.summary.rationale" class="mt-2 text-[11px] text-[var(--ek-text-muted)]">
        {{ messages.rationale }}: {{ proposal.summary.rationale }}
      </div>

      <div v-if="approveDisabledReason" class="mt-2 text-[11px] text-[var(--ek-warning)]">
        {{ approveDisabledReason }}
      </div>

      <div class="mt-3 space-y-2">
        <div class="flex items-center justify-between">
          <div :class="ui.fieldLabel">{{ messages.diff }}</div>
          <div :class="ui.helperText">
            {{ proposal.summary.diff.summary.total }}
          </div>
        </div>

        <div v-if="groupedDiff.length === 0" :class="ui.helperText">
          {{ messages.noChanges }}
        </div>

        <details
          v-for="group in groupedDiff"
          :key="group.kind"
          class="rounded border border-[var(--ek-panel-border)] bg-[var(--ek-shell-bg)]"
          open
        >
          <summary
            class="cursor-pointer px-2 py-1 text-[11px] font-semibold text-[var(--ek-text-primary)]"
          >
            {{ group.kind }} · {{ group.records.length }}
          </summary>
          <div class="space-y-2 border-t border-[var(--ek-panel-border)] p-2">
            <article v-for="record in group.records" :key="record.id" class="text-[11px]">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="font-medium text-[var(--ek-text-primary)]">
                  {{ record.path }}
                </div>
                <div
                  :class="
                    record.risk === 'high'
                      ? 'text-[var(--ek-danger)]'
                      : 'text-[var(--ek-text-muted)]'
                  "
                >
                  {{ record.risk }}
                </div>
              </div>
              <div class="mt-1 text-[var(--ek-text-muted)]">
                {{ messages.affected }}: {{ affectedLabel(record) }}
              </div>
              <div class="mt-1 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div class="rounded bg-[var(--ek-panel-surface)] p-2">
                  <div class="font-medium text-[var(--ek-text-muted)]">{{ messages.before }}</div>
                  <div class="mt-1 break-words text-[var(--ek-text-primary)]">
                    {{ record.beforeSummary ?? "-" }}
                  </div>
                </div>
                <div class="rounded bg-[var(--ek-panel-surface)] p-2">
                  <div class="font-medium text-[var(--ek-text-muted)]">{{ messages.after }}</div>
                  <div class="mt-1 break-words text-[var(--ek-text-primary)]">
                    {{ record.afterSummary ?? "-" }}
                  </div>
                </div>
              </div>
            </article>
          </div>
        </details>
      </div>

      <div class="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" :class="ui.buttonPrimary" :disabled="!canApprove" @click="onApprove">
          {{ messages.approve }}
        </button>
        <button
          type="button"
          :class="ui.buttonSecondary"
          :disabled="!canReject || applying"
          @click="onReject"
        >
          {{ messages.reject }}
        </button>
        <div v-if="proposal.status === 'applied'" :class="ui.statusSuccess">
          {{ messages.approved }}
        </div>
        <div v-if="proposal.status === 'denied'" :class="ui.statusMuted">
          {{ messages.denied }}
        </div>
      </div>
    </template>
  </section>
</template>
