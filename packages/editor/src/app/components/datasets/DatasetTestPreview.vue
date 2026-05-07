<script setup lang="ts">
import { computed } from "vue";

import { editorUiClassNames as ui } from "../../editorUiClassNames";
import { useEditorUiRuntime } from "../../editorUiRuntimeContext";
import type {
  RuntimeDatasetTestResult,
  RuntimeDatasetTestStatus,
} from "../../composables/useRuntimeDatasetTestSession";
import type { BindingValues } from "../../../types/runtime";
import type {
  RuntimeDatasetKeyConflict,
  RuntimeDatasetVariableValues,
} from "@ek-aiot/2d-editor-core";

const props = defineProps<{
  result: RuntimeDatasetTestResult | null;
  variables: RuntimeDatasetVariableValues;
  placeholderNames: readonly string[];
  requiredKeys: readonly string[];
  mergedValues: BindingValues;
  conflicts: readonly RuntimeDatasetKeyConflict[];
  editable: boolean;
  testing: boolean;
  onSetVariable: (name: string, value: string) => void;
  onTest: () => void;
  onClearResult: () => void;
}>();

const uiRuntime = useEditorUiRuntime();
const messages = computed(() => uiRuntime.messages.dataSources);
const status = computed<RuntimeDatasetTestStatus>(() => props.result?.status ?? "idle");
const statusLabel = computed(() => {
  if (status.value === "loading") return messages.value.loading;
  if (status.value === "success") return messages.value.success;
  if (status.value === "error") return messages.value.error;
  return messages.value.idle;
});
const mappedValuesJson = computed(() => JSON.stringify(props.result?.values ?? {}, null, 2));
const mergedValuesJson = computed(() => JSON.stringify(props.mergedValues, null, 2));
const rawText = computed(() => props.result?.rawText ?? "");
</script>

<template>
  <section :class="ui.card">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        <div :class="ui.sectionTitle">{{ messages.test }}</div>
        <span
          class="rounded px-2 py-0.5 text-[11px] font-medium"
          :class="
            status === 'error'
              ? 'bg-[var(--ek-danger)]/10 text-[var(--ek-danger)]'
              : status === 'success'
                ? 'bg-[var(--ek-success)]/10 text-[var(--ek-success)]'
                : 'bg-[var(--ek-panel-bg)] text-[var(--ek-text-muted)]'
          "
        >
          {{ statusLabel }}
        </span>
      </div>
      <div class="flex items-center gap-2">
        <button
          type="button"
          :class="ui.buttonPrimary"
          :disabled="!editable || testing"
          @click="onTest"
        >
          {{ messages.testDataset }}
        </button>
        <button
          type="button"
          :class="ui.buttonSecondaryCompact"
          :disabled="testing"
          @click="onClearResult"
        >
          {{ messages.clearResult }}
        </button>
      </div>
    </div>

    <div class="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
      <div>
        <div :class="ui.fieldLabel">{{ messages.sessionVariables }}</div>
        <div v-if="placeholderNames.length === 0" class="mt-1" :class="ui.helperText">-</div>
        <div v-else class="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
          <label v-for="name in placeholderNames" :key="name" class="block">
            <div class="truncate text-[11px] text-[var(--ek-text-muted)]">{{ name }}</div>
            <input
              :class="ui.inputCompact"
              type="text"
              :disabled="!editable || testing"
              :placeholder="messages.variablePlaceholder"
              :value="variables[name] ?? ''"
              @input="onSetVariable(name, ($event.target as HTMLInputElement).value)"
            />
          </label>
        </div>
      </div>

      <div>
        <div :class="ui.fieldLabel">{{ messages.requiredKeys }}</div>
        <div v-if="requiredKeys.length === 0" class="mt-1" :class="ui.helperText">
          {{ messages.noRequiredKeys }}
        </div>
        <div v-else class="mt-2 flex max-h-24 flex-wrap gap-1 overflow-auto">
          <span
            v-for="key in requiredKeys"
            :key="key"
            class="rounded bg-[var(--ek-panel-bg)] px-2 py-1 font-mono text-[11px] text-[var(--ek-text-muted)]"
          >
            {{ key }}
          </span>
        </div>
      </div>
    </div>

    <div v-if="result?.requestUrl" class="mt-3">
      <div :class="ui.fieldLabel">{{ messages.requestUrl }}</div>
      <div
        class="mt-1 break-all rounded bg-[var(--ek-panel-bg)] px-2 py-1 font-mono text-[11px] text-[var(--ek-text-muted)]"
      >
        {{ result.requestUrl }}
      </div>
    </div>

    <div
      v-if="result?.error"
      class="mt-3 rounded border border-[var(--ek-danger)]/40 bg-[var(--ek-danger)]/5 p-2"
    >
      <div class="text-[11px] font-semibold text-[var(--ek-danger)]">
        {{ result.error.kind }}{{ result.error.status ? ` ${result.error.status}` : "" }}
      </div>
      <div class="mt-1 break-words text-[11px] text-[var(--ek-danger)]">
        {{ result.error.path ? `${result.error.path}: ` : "" }}{{ result.error.message }}
      </div>
    </div>

    <div class="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
      <div>
        <div :class="ui.fieldLabel">{{ messages.mappedValues }}</div>
        <pre
          class="mt-1 max-h-44 overflow-auto rounded bg-[var(--ek-panel-bg)] p-2 font-mono text-[11px] text-[var(--ek-text-primary)]"
          >{{ mappedValuesJson }}</pre
        >
      </div>
      <div>
        <div :class="ui.fieldLabel">{{ messages.mergedValues }}</div>
        <pre
          class="mt-1 max-h-44 overflow-auto rounded bg-[var(--ek-panel-bg)] p-2 font-mono text-[11px] text-[var(--ek-text-primary)]"
          >{{ mergedValuesJson }}</pre
        >
      </div>
    </div>

    <div class="mt-3">
      <div :class="ui.fieldLabel">{{ messages.conflicts }}</div>
      <div v-if="conflicts.length === 0" class="mt-1" :class="ui.helperText">
        {{ messages.noConflicts }}
      </div>
      <div v-else class="mt-2 space-y-1">
        <div
          v-for="conflict in conflicts"
          :key="conflict.key"
          class="rounded border border-[var(--ek-warning)]/50 bg-[var(--ek-warning)]/5 p-2 text-[11px] text-[var(--ek-warning)]"
        >
          <span class="font-mono">{{ conflict.key }}</span>
          <span> · {{ conflict.datasetNames.join(" / ") }}</span>
        </div>
      </div>
    </div>

    <div class="mt-3">
      <div :class="ui.fieldLabel">{{ messages.rawResponse }}</div>
      <pre
        class="mt-1 max-h-44 overflow-auto rounded bg-[var(--ek-panel-bg)] p-2 font-mono text-[11px] text-[var(--ek-text-primary)]"
        >{{ rawText }}</pre
      >
    </div>
  </section>
</template>
