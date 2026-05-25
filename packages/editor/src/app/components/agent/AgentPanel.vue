<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";

import { EditorMode, type EditorMode as EditorModeValue } from "../../../types/interaction";
import type { EditorAgentToolCallTrace } from "../../../types/agent";
import type { EditorAgentSession } from "../../composables/useEditorAgentSession";
import { editorUiClassNames as ui } from "../../editorUiClassNames";
import { useEditorUiRuntime } from "../../editorUiRuntimeContext";
import AgentChangePreview from "./AgentChangePreview.vue";
import AgentIssueList from "./AgentIssueList.vue";

const props = defineProps<{
  open: boolean;
  mode: EditorModeValue;
  session: EditorAgentSession;
  nodeNamesById: Readonly<Record<string, string>>;
  onApplyProposal: () => void | Promise<void>;
}>();

const emit = defineEmits<{
  close: [];
}>();

const uiRuntime = useEditorUiRuntime();
const messages = computed(() => uiRuntime.messages.agent);
const prompt = ref("");

const busy = computed(
  () =>
    props.session.status.value === "loading" ||
    props.session.status.value === "thinking" ||
    props.session.status.value === "streaming" ||
    props.session.applying.value,
);
const canRun = computed(() => prompt.value.trim().length > 0 && !busy.value);
const canPropose = computed(() => canRun.value && props.mode === EditorMode.EDIT);
const issues = computed(() => props.session.latestAudit.value?.issues ?? []);
const toolCalls = computed<readonly EditorAgentToolCallTrace[]>(
  () => props.session.currentToolCalls.value,
);
const auditRecordId = computed(() => {
  const response = props.session.latestResponse.value;
  return response?.ok ? response.auditRecordId : response?.auditRecordId;
});

function statusLabel(): string {
  if (props.session.status.value === "loading") return messages.value.loading;
  if (props.session.status.value === "thinking") return messages.value.thinking;
  if (props.session.status.value === "streaming") return messages.value.streaming;
  if (props.session.status.value === "success") return messages.value.success;
  if (props.session.status.value === "error") return messages.value.error;
  return messages.value.idle;
}

async function runAudit(): Promise<void> {
  if (!canRun.value) return;
  await props.session.runAudit(prompt.value);
}

async function runProposal(): Promise<void> {
  if (!canPropose.value) return;
  await props.session.runProposal(prompt.value);
}

async function rejectProposal(): Promise<void> {
  await props.session.rejectProposal();
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape" && props.open) emit("close");
}

watch(
  () => props.open,
  (open) => {
    if (open) window.addEventListener("keydown", onKeydown);
    else window.removeEventListener("keydown", onKeydown);
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown);
});
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-50 flex justify-end bg-black/25">
      <aside
        class="flex h-full w-full max-w-2xl flex-col border-l border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] text-[var(--ek-text-primary)] shadow-2xl"
        :style="uiRuntime.cssVars"
        role="dialog"
        aria-modal="true"
        :aria-label="messages.title"
      >
        <header
          class="flex h-12 shrink-0 items-center justify-between border-b border-[var(--ek-panel-border)] px-3"
        >
          <div class="flex min-w-0 items-center gap-3">
            <div :class="ui.sectionTitle">{{ messages.title }}</div>
            <div class="rounded bg-[var(--ek-accent-soft)] px-2 py-1 text-[11px]">
              {{ statusLabel() }}
            </div>
          </div>
          <button type="button" :class="ui.buttonSecondaryToolbar" @click="emit('close')">
            {{ messages.close }}
          </button>
        </header>

        <main class="min-h-0 flex-1 overflow-auto p-3">
          <div class="space-y-3">
            <section class="space-y-2">
              <label class="block">
                <div :class="ui.fieldLabel">{{ messages.prompt }}</div>
                <textarea
                  v-model="prompt"
                  :class="[ui.input, 'min-h-24 resize-y']"
                  :placeholder="messages.promptPlaceholder"
                  :disabled="busy"
                />
              </label>

              <div class="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  :class="ui.buttonPrimary"
                  :disabled="!canRun"
                  @click="runAudit"
                >
                  {{ messages.audit }}
                </button>
                <button
                  type="button"
                  :class="ui.buttonSecondary"
                  :disabled="!canPropose"
                  @click="runProposal"
                >
                  {{ messages.propose }}
                </button>
              </div>
            </section>

            <section v-if="session.error.value" :class="ui.card">
              <div class="text-xs font-semibold text-[var(--ek-danger)]">
                {{ session.error.value.message }}
              </div>
              <div
                v-if="session.error.value.auditRecordId"
                class="mt-1 text-[11px] text-[var(--ek-text-muted)]"
              >
                {{ messages.auditId }}: {{ session.error.value.auditRecordId }}
              </div>
            </section>

            <section v-if="session.auditWarning.value" :class="ui.card">
              <div class="text-xs font-semibold text-[var(--ek-warning)]">
                {{ messages.auditWarning }}
              </div>
              <div class="mt-1 text-[11px] text-[var(--ek-text-muted)]">
                {{ session.auditWarning.value }}
              </div>
            </section>

            <section
              v-if="
                session.currentAnswer.value ||
                session.status.value === 'thinking' ||
                session.status.value === 'streaming'
              "
              :class="ui.card"
            >
              <div :class="ui.sectionTitle">{{ messages.answer }}</div>
              <div class="mt-2 whitespace-pre-wrap text-xs text-[var(--ek-text-secondary)]">
                {{ session.currentAnswer.value || statusLabel() }}
              </div>
            </section>

            <section :class="ui.card">
              <div class="flex items-center justify-between gap-3">
                <div :class="ui.sectionTitle">{{ messages.auditResults }}</div>
                <div :class="ui.helperText">{{ messages.issues }}: {{ issues.length }}</div>
              </div>

              <div
                class="mt-2 grid grid-cols-1 gap-2 text-[11px] text-[var(--ek-text-muted)] sm:grid-cols-2"
              >
                <div v-if="auditRecordId">{{ messages.auditId }}: {{ auditRecordId }}</div>
                <div v-if="toolCalls.length > 0">
                  {{ messages.toolCalls }}:
                  {{ toolCalls.map((item) => item.name).join(", ") }}
                </div>
              </div>

              <AgentIssueList :issues="issues" :node-names-by-id="nodeNamesById" />
            </section>

            <AgentChangePreview
              :proposal="session.pendingProposal.value"
              :proposal-state="session.proposalState.value"
              :mode="mode"
              :node-names-by-id="nodeNamesById"
              :applying="session.applying.value"
              :on-approve="onApplyProposal"
              :on-reject="rejectProposal"
            />
          </div>
        </main>
      </aside>
    </div>
  </Teleport>
</template>
