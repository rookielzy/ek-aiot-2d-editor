<script setup lang="ts">
import { computed, ref } from "vue";
import { Bot, ChevronDown, Send, X } from "@lucide/vue";

import type { EditorMessages } from "../../../types/ui";
import type { AgentTimelineItem, EditorAgentRuntime } from "../../agent";

const props = withDefaults(
  defineProps<{
    runtime: EditorAgentRuntime;
    messages: EditorMessages["agentWorkspace"];
    closable?: boolean;
  }>(),
  { closable: false },
);
const emit = defineEmits<{
  (event: "close"): void;
}>();

const draft = ref("");
const sending = ref(false);
type UserItem = Extract<AgentTimelineItem, { kind: "user" }>;
type AssistantItem = Extract<AgentTimelineItem, { kind: "assistant" }>;
type TraceItem = Extract<AgentTimelineItem, { kind: "reasoning" | "execution" }>;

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
const statusLabel = computed(() => {
  const status = props.runtime.state.value.status;
  if (status === "ready") return props.messages.ready;
  if (status === "error") return props.messages.error;
  return props.messages.connecting;
});

function executionStatus(item: Extract<AgentTimelineItem, { kind: "execution" }>): string {
  if (item.status === "completed") return props.messages.completed;
  if (item.status === "failed") return props.messages.failed;
  return props.messages.running;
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
</script>

<template>
  <section
    class="flex min-h-0 flex-1 flex-col bg-[var(--ek-panel-bg)]"
    data-testid="agent-workspace"
  >
    <header
      class="flex h-11 shrink-0 items-center justify-between border-b border-[var(--ek-panel-border)] px-3"
    >
      <div class="flex min-w-0 items-center gap-2">
        <Bot :size="17" aria-hidden="true" />
        <h2 class="truncate text-sm font-semibold">{{ messages.title }}</h2>
      </div>
      <div class="flex items-center gap-2">
        <div class="flex items-center gap-1.5 text-xs text-[var(--ek-text-muted)]">
          <span
            class="h-2 w-2 rounded-full"
            :class="ready ? 'bg-[var(--ek-success)]' : 'bg-[var(--ek-warning)]'"
            aria-hidden="true"
          />
          <span>{{ statusLabel }}</span>
        </div>
        <button
          v-if="closable"
          type="button"
          class="flex h-11 w-11 items-center justify-center rounded hover:bg-[var(--ek-accent-soft)]"
          :aria-label="messages.close"
          :title="messages.close"
          @click="emit('close')"
        >
          <X :size="19" aria-hidden="true" />
        </button>
      </div>
    </header>

    <div class="min-h-0 flex-1 overflow-y-auto p-3" aria-live="polite">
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
                <div v-else class="flex items-start justify-between gap-3 text-sm">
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
              </div>
            </div>
          </details>

          <div
            v-for="item in turn.assistantItems"
            :key="item.id"
            data-testid="agent-assistant-message"
            class="mr-6 border-l-2 border-[var(--ek-accent)] px-3 py-1 text-sm leading-6 text-[var(--ek-text-primary)]"
          >
            {{ item.content }}
          </div>
        </div>
      </div>
    </div>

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
          @keydown.enter.exact.prevent="sendMessage"
        />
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
  </section>
</template>
