<script setup lang="ts">
import { computed } from "vue";

import { editorUiClassNames as ui } from "../../editorUiClassNames";
import { useEditorUiRuntime } from "../../editorUiRuntimeContext";
import type { DeepReadonly } from "@ek-aiot/2d-editor-core";
import type { RuntimeHttpDataset } from "../../../types/schema";

type ReadonlyRuntimeHttpDataset = DeepReadonly<RuntimeHttpDataset>;

const props = defineProps<{
  datasets: readonly ReadonlyRuntimeHttpDataset[];
  selectedDatasetId: string | null;
  conflictKeysByDatasetId: Record<string, string[]>;
  testStatusByDatasetId: Record<string, string>;
  editable: boolean;
  onSelect: (datasetId: string) => void;
  onAdd: () => void;
  onSetEnabled: (datasetId: string, enabled: boolean) => void;
}>();

const uiRuntime = useEditorUiRuntime();
const messages = computed(() => uiRuntime.messages.dataSources);

function outputCount(dataset: ReadonlyRuntimeHttpDataset): string {
  const conflicts = props.conflictKeysByDatasetId[dataset.id]?.length ?? 0;
  return conflicts > 0 ? `${messages.value.conflicts}: ${conflicts}` : messages.value.noConflicts;
}
</script>

<template>
  <aside
    :aria-label="messages.title"
    class="flex max-h-64 min-h-0 w-full shrink-0 flex-col border-b border-[var(--ek-panel-border)] md:max-h-none md:w-64 md:border-b-0 md:border-r"
  >
    <div class="flex items-center justify-between gap-2 p-3">
      <div :class="ui.sectionTitle">{{ messages.title }}</div>
      <button type="button" :class="ui.buttonPrimary" :disabled="!editable" @click="onAdd">
        {{ messages.add }}
      </button>
    </div>

    <div class="min-h-0 flex-1 overflow-auto px-3 pb-3">
      <div v-if="datasets.length === 0" :class="[ui.card, ui.helperText]">
        {{ messages.empty }}
      </div>

      <div v-else class="space-y-2">
        <div
          v-for="dataset in datasets"
          :key="dataset.id"
          class="flex w-full items-start gap-2 rounded border p-2 text-left"
          :class="
            dataset.id === selectedDatasetId
              ? 'border-[var(--ek-accent)] bg-[var(--ek-accent-soft)]'
              : 'border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] hover:bg-[var(--ek-accent-soft)]'
          "
        >
          <button
            type="button"
            class="min-w-0 flex-1 border-0 bg-transparent p-0 text-left text-[var(--ek-text-primary)]"
            :aria-label="dataset.name || dataset.id"
            :aria-pressed="dataset.id === selectedDatasetId"
            @click="onSelect(dataset.id)"
          >
            <div>
              <div class="truncate text-xs font-semibold text-[var(--ek-text-primary)]">
                {{ dataset.name || dataset.id }}
              </div>
              <div class="mt-1 truncate text-[11px] text-[var(--ek-text-muted)]">
                {{ dataset.request.method }} · {{ outputCount(dataset) }}
              </div>
            </div>
            <div
              class="mt-2 inline-flex rounded px-2 py-0.5 text-[11px] font-medium"
              :class="
                testStatusByDatasetId[dataset.id] === 'error'
                  ? 'bg-[var(--ek-danger)]/10 text-[var(--ek-danger)]'
                  : testStatusByDatasetId[dataset.id] === 'success'
                    ? 'bg-[var(--ek-success)]/10 text-[var(--ek-success)]'
                    : 'bg-[var(--ek-panel-bg)] text-[var(--ek-text-muted)]'
              "
            >
              {{
                testStatusByDatasetId[dataset.id] === "loading"
                  ? messages.loading
                  : testStatusByDatasetId[dataset.id] === "success"
                    ? messages.success
                    : testStatusByDatasetId[dataset.id] === "error"
                      ? messages.error
                      : messages.idle
              }}
            </div>
          </button>
          <input
            class="mt-0.5 shrink-0"
            type="checkbox"
            :aria-label="`${dataset.name || dataset.id} ${messages.enabled}`"
            :disabled="!editable"
            :checked="dataset.enabled"
            :title="dataset.enabled ? messages.enabled : messages.disabled"
            @change="onSetEnabled(dataset.id, ($event.target as HTMLInputElement).checked)"
          />
        </div>
      </div>
    </div>
  </aside>
</template>
