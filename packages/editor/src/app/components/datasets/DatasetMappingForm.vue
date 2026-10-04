<script setup lang="ts">
import { computed } from "vue";

import { editorUiClassNames as ui } from "../../editorUiClassNames";
import { useEditorUiRuntime } from "../../editorUiRuntimeContext";
import type {
  RuntimeDatasetDraft,
  RuntimeDatasetDraftField,
} from "../../composables/useRuntimeDatasetDrafts";

const props = defineProps<{
  draft: RuntimeDatasetDraft;
  editable: boolean;
  onSetField: (field: RuntimeDatasetDraftField, value: string | boolean) => void;
  onFocus: (field: string) => void;
  onBlur: () => void;
  onKeydown: (event: KeyboardEvent) => void;
}>();

const uiRuntime = useEditorUiRuntime();
const messages = computed(() => uiRuntime.messages.dataSources);

function onInput(field: RuntimeDatasetDraftField, event: Event): void {
  props.onSetField(field, (event.target as HTMLInputElement).value);
}
</script>

<template>
  <section :class="ui.card" :aria-label="messages.mapping">
    <div :class="ui.sectionTitle">{{ messages.mapping }}</div>

    <div class="mt-3 grid grid-cols-1 gap-2 md:grid-cols-3">
      <label class="block">
        <div :class="ui.fieldLabel">{{ messages.mode }}</div>
        <select
          :aria-label="messages.mode"
          :class="ui.select"
          :disabled="!editable"
          :value="draft.mappingMode"
          @focus="onFocus('mappingMode')"
          @change="onSetField('mappingMode', ($event.target as HTMLSelectElement).value)"
          @blur="onBlur"
          @keydown="onKeydown"
        >
          <option value="v1">{{ messages.modeV1 }}</option>
          <option value="object">{{ messages.modeObject }}</option>
          <option value="array">{{ messages.modeArray }}</option>
        </select>
      </label>

      <label v-if="draft.mappingMode === 'object'" class="block md:col-span-2">
        <div :class="ui.fieldLabel">{{ messages.objectPath }}</div>
        <input
          :class="ui.input"
          type="text"
          :disabled="!editable"
          :value="draft.objectPath"
          @focus="onFocus('objectPath')"
          @input="onInput('objectPath', $event)"
          @blur="onBlur"
          @keydown="onKeydown"
        />
      </label>

      <template v-if="draft.mappingMode === 'array'">
        <label class="block">
          <div :class="ui.fieldLabel">{{ messages.arrayPath }}</div>
          <input
            :class="ui.input"
            type="text"
            :disabled="!editable"
            :value="draft.arrayPath"
            @focus="onFocus('arrayPath')"
            @input="onInput('arrayPath', $event)"
            @blur="onBlur"
            @keydown="onKeydown"
          />
        </label>
        <label class="block">
          <div :class="ui.fieldLabel">{{ messages.keyField }}</div>
          <input
            :class="ui.input"
            type="text"
            :disabled="!editable"
            :value="draft.keyField"
            @focus="onFocus('keyField')"
            @input="onInput('keyField', $event)"
            @blur="onBlur"
            @keydown="onKeydown"
          />
        </label>
        <label class="block">
          <div :class="ui.fieldLabel">{{ messages.valueField }}</div>
          <input
            :class="ui.input"
            type="text"
            :disabled="!editable"
            :value="draft.valueField"
            @focus="onFocus('valueField')"
            @input="onInput('valueField', $event)"
            @blur="onBlur"
            @keydown="onKeydown"
          />
        </label>
      </template>
    </div>
  </section>
</template>
