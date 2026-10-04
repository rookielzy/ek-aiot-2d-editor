<script setup lang="ts">
import { computed } from "vue";

import { editorUiClassNames as ui } from "../../editorUiClassNames";
import { useEditorUiRuntime } from "../../editorUiRuntimeContext";
import type {
  RuntimeDatasetDraft,
  RuntimeDatasetDraftEntryField,
  RuntimeDatasetDraftField,
  RuntimeDatasetEntryTarget,
} from "../../composables/useRuntimeDatasetDrafts";

const props = defineProps<{
  draft: RuntimeDatasetDraft;
  editable: boolean;
  onSetField: (field: RuntimeDatasetDraftField, value: string | boolean) => void;
  onSetEntryField: (params: {
    target: RuntimeDatasetEntryTarget;
    entryId: string;
    field: RuntimeDatasetDraftEntryField;
    value: string | boolean;
  }) => void;
  onAddEntry: (target: RuntimeDatasetEntryTarget) => void;
  onRemoveEntry: (target: RuntimeDatasetEntryTarget, entryId: string) => void;
  onFocus: (field: string) => void;
  onBlur: () => void;
  onKeydown: (event: KeyboardEvent) => void;
}>();

const uiRuntime = useEditorUiRuntime();
const messages = computed(() => uiRuntime.messages.dataSources);

function onFieldInput(field: RuntimeDatasetDraftField, event: Event): void {
  props.onSetField(field, (event.target as HTMLInputElement | HTMLTextAreaElement).value);
}

function onFieldSelect(field: RuntimeDatasetDraftField, event: Event): void {
  props.onSetField(field, (event.target as HTMLSelectElement).value);
}

function onEntryInput(
  target: RuntimeDatasetEntryTarget,
  entryId: string,
  field: RuntimeDatasetDraftEntryField,
  event: Event,
): void {
  props.onSetEntryField({
    target,
    entryId,
    field,
    value: (event.target as HTMLInputElement).value,
  });
}

function onEntryEnabled(target: RuntimeDatasetEntryTarget, entryId: string, event: Event): void {
  props.onSetEntryField({
    target,
    entryId,
    field: "enabled",
    value: (event.target as HTMLInputElement).checked,
  });
}
</script>

<template>
  <section :class="ui.card" :aria-label="messages.request">
    <div class="flex items-center justify-between">
      <div :class="ui.sectionTitle">{{ messages.request }}</div>
      <label :class="['flex items-center gap-2 text-[11px]', ui.fieldLabel]">
        <input
          type="checkbox"
          :disabled="!editable"
          :checked="draft.includeRequiredKeys"
          @change="onSetField('includeRequiredKeys', ($event.target as HTMLInputElement).checked)"
        />
        {{ messages.includeRequiredKeys }}
      </label>
    </div>

    <div class="mt-3 grid grid-cols-1 gap-2 md:grid-cols-[7rem_1fr]">
      <label class="block">
        <div :class="ui.fieldLabel">{{ messages.method }}</div>
        <select
          :aria-label="messages.method"
          :class="ui.select"
          :disabled="!editable"
          :value="draft.method"
          @focus="onFocus('method')"
          @change="onFieldSelect('method', $event)"
          @blur="onBlur"
          @keydown="onKeydown"
        >
          <option value="GET">GET</option>
          <option value="POST">POST</option>
        </select>
      </label>
      <label class="block">
        <div :class="ui.fieldLabel">{{ messages.url }}</div>
        <input
          :class="ui.input"
          type="text"
          :disabled="!editable"
          :value="draft.url"
          @focus="onFocus('url')"
          @input="onFieldInput('url', $event)"
          @blur="onBlur"
          @keydown="onKeydown"
        />
      </label>
    </div>

    <div class="mt-3 grid grid-cols-1 gap-2 md:grid-cols-3">
      <label class="block">
        <div :class="ui.fieldLabel">{{ messages.requiredKeysParamName }}</div>
        <input
          :class="ui.input"
          type="text"
          :disabled="!editable"
          :value="draft.requiredKeysParamName"
          @focus="onFocus('requiredKeysParamName')"
          @input="onFieldInput('requiredKeysParamName', $event)"
          @blur="onBlur"
          @keydown="onKeydown"
        />
      </label>
      <label class="block">
        <div :class="ui.fieldLabel">{{ messages.intervalMs }}</div>
        <input
          :class="ui.input"
          type="number"
          min="1"
          step="100"
          :disabled="!editable"
          :value="draft.intervalMs"
          @focus="onFocus('intervalMs')"
          @input="onFieldInput('intervalMs', $event)"
          @blur="onBlur"
          @keydown="onKeydown"
        />
      </label>
      <label class="block">
        <div :class="ui.fieldLabel">{{ messages.timeoutMs }}</div>
        <input
          :class="ui.input"
          type="number"
          min="1"
          step="100"
          :disabled="!editable"
          :value="draft.timeoutMs"
          @focus="onFocus('timeoutMs')"
          @input="onFieldInput('timeoutMs', $event)"
          @blur="onBlur"
          @keydown="onKeydown"
        />
      </label>
    </div>

    <div class="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
      <div>
        <div class="mb-2 flex items-center justify-between">
          <div :class="ui.fieldLabel">{{ messages.query }}</div>
          <button
            type="button"
            :class="ui.buttonSecondaryCompact"
            :disabled="!editable"
            @click="onAddEntry('query')"
          >
            {{ messages.addQuery }}
          </button>
        </div>
        <div class="space-y-2">
          <div
            v-for="(entry, index) in draft.query"
            :key="entry.id"
            class="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-1 rounded border border-[var(--ek-panel-border)] p-2"
          >
            <input
              class="mr-1"
              type="checkbox"
              :aria-label="`${messages.query} ${entry.key || messages.key} ${messages.enabled}`"
              :disabled="!editable"
              :checked="entry.enabled"
              @change="onEntryEnabled('query', entry.id, $event)"
              @blur="onBlur"
            />
            <input
              :class="ui.inputCompactInline"
              type="text"
              :disabled="!editable"
              :placeholder="messages.key"
              :aria-label="`${messages.query} ${messages.key} ${index + 1}`"
              :value="entry.key"
              @focus="onFocus(`query:${entry.id}:key`)"
              @input="onEntryInput('query', entry.id, 'key', $event)"
              @blur="onBlur"
              @keydown="onKeydown"
            />
            <input
              :class="ui.inputCompactInline"
              type="text"
              :disabled="!editable"
              :placeholder="messages.value"
              :aria-label="`${messages.query} ${messages.value} ${index + 1}`"
              :value="entry.value"
              @focus="onFocus(`query:${entry.id}:value`)"
              @input="onEntryInput('query', entry.id, 'value', $event)"
              @blur="onBlur"
              @keydown="onKeydown"
            />
            <button
              type="button"
              :class="[ui.buttonDangerText, 'rounded border-0 bg-transparent px-1 py-1']"
              :aria-label="`${messages.query} ${index + 1} ${messages.removeEntry}`"
              :disabled="!editable"
              @click="onRemoveEntry('query', entry.id)"
            >
              {{ messages.removeEntry }}
            </button>
          </div>
        </div>
      </div>

      <div>
        <div class="mb-2 flex items-center justify-between">
          <div :class="ui.fieldLabel">{{ messages.headers }}</div>
          <button
            type="button"
            :class="ui.buttonSecondaryCompact"
            :disabled="!editable"
            @click="onAddEntry('headers')"
          >
            {{ messages.addHeader }}
          </button>
        </div>
        <div class="space-y-2">
          <div
            v-for="(entry, index) in draft.headers"
            :key="entry.id"
            class="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-1 rounded border border-[var(--ek-panel-border)] p-2"
          >
            <input
              class="mr-1"
              type="checkbox"
              :aria-label="`${messages.headers} ${entry.key || messages.key} ${messages.enabled}`"
              :disabled="!editable"
              :checked="entry.enabled"
              @change="onEntryEnabled('headers', entry.id, $event)"
              @blur="onBlur"
            />
            <input
              :class="ui.inputCompactInline"
              type="text"
              :disabled="!editable"
              :placeholder="messages.key"
              :aria-label="`${messages.headers} ${messages.key} ${index + 1}`"
              :value="entry.key"
              @focus="onFocus(`headers:${entry.id}:key`)"
              @input="onEntryInput('headers', entry.id, 'key', $event)"
              @blur="onBlur"
              @keydown="onKeydown"
            />
            <input
              :class="ui.inputCompactInline"
              type="text"
              :disabled="!editable"
              :placeholder="messages.value"
              :aria-label="`${messages.headers} ${messages.value} ${index + 1}`"
              :value="entry.value"
              @focus="onFocus(`headers:${entry.id}:value`)"
              @input="onEntryInput('headers', entry.id, 'value', $event)"
              @blur="onBlur"
              @keydown="onKeydown"
            />
            <button
              type="button"
              :class="[ui.buttonDangerText, 'rounded border-0 bg-transparent px-1 py-1']"
              :aria-label="`${messages.headers} ${index + 1} ${messages.removeEntry}`"
              :disabled="!editable"
              @click="onRemoveEntry('headers', entry.id)"
            >
              {{ messages.removeEntry }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <label v-if="draft.method === 'POST'" class="mt-3 block">
      <div :class="ui.fieldLabel">{{ messages.bodyJson }}</div>
      <textarea
        :aria-label="messages.bodyJson"
        class="mt-1 min-h-24 w-full resize-y rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] px-2 py-1 font-mono text-[11px] text-[var(--ek-text-primary)] placeholder:text-[var(--ek-text-muted)] disabled:cursor-not-allowed disabled:opacity-60"
        :disabled="!editable"
        :value="draft.bodyJson"
        @focus="onFocus('bodyJson')"
        @input="onFieldInput('bodyJson', $event)"
        @blur="onBlur"
        @keydown="
          (event) => {
            if (event.key === 'Enter' && event.shiftKey) event.stopPropagation();
            else onKeydown(event);
          }
        "
      />
    </label>
  </section>
</template>
