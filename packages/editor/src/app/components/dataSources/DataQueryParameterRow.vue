<script setup lang="ts">
import { computed } from "vue";
import type {
  DataParameterLocationInput,
  DataParameterType,
  DataQueryMethod,
  QueryParameterForm,
} from "@ek-aiot/2d-editor-core";

import { useEditorUiRuntime } from "../../editorUiRuntimeContext";
import DataParameterValueInput from "./DataParameterValueInput.vue";
import { formatMessage, formatParameterType } from "./dataSourceMessages";

const props = defineProps<{
  parameter: QueryParameterForm;
  index: number;
  method: DataQueryMethod;
}>();

const emit = defineEmits<{
  patch: [patch: Partial<QueryParameterForm>];
  changeType: [type: DataParameterType];
  remove: [];
}>();

const uiRuntime = useEditorUiRuntime();
const msg = computed(() => uiRuntime.messages.dataSources);
const parameterTypes: readonly DataParameterType[] = ["string", "number", "boolean"];

function patch(next: Partial<QueryParameterForm>): void {
  emit("patch", next);
}

function changeType(type: DataParameterType): void {
  emit("changeType", type);
}

function toggleOverride(event: Event): void {
  const override = (event.target as HTMLInputElement).checked;
  patch({
    override,
    ...(override && props.parameter.type === "boolean" && !props.parameter.overrideText
      ? { overrideText: "false" }
      : {}),
  });
}
</script>

<template>
  <div
    class="ek-ds-parameter-row"
    role="group"
    :aria-label="formatMessage(msg.requestParameterGroup, { index })"
  >
    <label class="ek-ds-field">
      <span class="ek-ds-field-label">{{
        formatMessage(msg.requestParameterName, { index })
      }}</span>
      <input
        type="text"
        class="ek-ds-input"
        :aria-label="formatMessage(msg.requestParameterName, { index })"
        :value="parameter.name"
        @input="patch({ name: ($event.target as HTMLInputElement).value })"
      />
    </label>

    <label class="ek-ds-field">
      <span class="ek-ds-field-label">{{
        formatMessage(msg.requestParameterType, { index })
      }}</span>
      <select
        class="ek-ds-select"
        :aria-label="formatMessage(msg.requestParameterType, { index })"
        :value="parameter.type"
        @change="changeType(($event.target as HTMLSelectElement).value as DataParameterType)"
      >
        <option v-for="type in parameterTypes" :key="type" :value="type">
          {{ formatParameterType(msg, type) }}
        </option>
      </select>
    </label>

    <label class="ek-ds-field">
      <span class="ek-ds-field-label">{{
        formatMessage(msg.requestParameterLocation, { index })
      }}</span>
      <select
        class="ek-ds-select"
        :aria-label="formatMessage(msg.requestParameterLocation, { index })"
        :value="parameter.location"
        @change="
          patch({
            location: ($event.target as HTMLSelectElement).value as DataParameterLocationInput,
          })
        "
      >
        <option value="auto">{{ msg.requestParameterLocationAuto }}</option>
        <option value="path">{{ msg.requestParameterLocationPath }}</option>
        <option value="query">{{ msg.requestParameterLocationQuery }}</option>
        <option value="body" :disabled="method === 'GET'">
          {{ msg.requestParameterLocationBody }}
        </option>
      </select>
    </label>

    <div class="ek-ds-parameter-value">
      <label class="ek-ds-field">
        <span class="ek-ds-field-label">{{ msg.requestParameterLabelDefault }}</span>
        <DataParameterValueInput
          :id="`${parameter.id}-default`"
          :type="parameter.type"
          :value="parameter.defaultText"
          :disabled="!parameter.useDefault"
          :label="formatMessage(msg.requestParameterDefault, { index })"
          :true-label="msg.requestBooleanTrue"
          :false-label="msg.requestBooleanFalse"
          @change="patch({ defaultText: $event })"
        />
      </label>
      <label class="ek-ds-check">
        <input
          type="checkbox"
          :aria-label="formatMessage(msg.requestParameterUseDefault, { index })"
          :checked="parameter.useDefault"
          @change="patch({ useDefault: ($event.target as HTMLInputElement).checked })"
        />
        <span>{{ formatMessage(msg.requestParameterUseDefault, { index }) }}</span>
      </label>
    </div>

    <div class="ek-ds-parameter-value">
      <label class="ek-ds-check">
        <input
          type="checkbox"
          :aria-label="formatMessage(msg.requestParameterOverride, { index })"
          :checked="parameter.override"
          @change="toggleOverride"
        />
        <span>{{ msg.requestParameterLabelOverride }}</span>
      </label>
      <label v-if="parameter.override" class="ek-ds-field">
        <span class="ek-ds-field-label">{{
          formatMessage(msg.requestParameterTestValue, { index })
        }}</span>
        <DataParameterValueInput
          :id="`${parameter.id}-override`"
          :type="parameter.type"
          :value="parameter.overrideText"
          :disabled="false"
          :label="formatMessage(msg.requestParameterTestValue, { index })"
          :true-label="msg.requestBooleanTrue"
          :false-label="msg.requestBooleanFalse"
          @change="patch({ overrideText: $event })"
        />
      </label>
    </div>

    <button
      type="button"
      class="ek-ds-btn ek-ds-btn--ghost"
      :aria-label="formatMessage(msg.requestParameterRemove, { index })"
      @click="emit('remove')"
    >
      {{ msg.requestParameterLabelRemove }}
    </button>
  </div>
</template>
