<script setup lang="ts">
import { computed, ref, onMounted } from "vue";
import { Button } from "../../../../components/ui/button";
import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { MeasurementField } from "@ek-aiot/2d-editor-core";
import type { DataBindingItem } from "../../../../types/schema";
import {
  useDataBindingDraft,
  type DataBindingDraftField,
} from "../../../composables/useDataBindingDrafts";

const props = defineProps<{
  nodeId: string;
  fields: readonly MeasurementField[];
  binding: DataBindingItem;
  enabled: boolean;
  focusField: boolean;
  owner: string;
  occupied: ReadonlySet<string>;
  onChangeField: (key: string) => void;
  onRemove: () => void;
  onBack: () => void;
}>();
const picker = ref<HTMLSelectElement>();
onMounted(() => {
  if (props.focusField) picker.value?.focus();
});
const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const msg = computed(() => uiRuntime.messages.dataBindingCard);
const title = computed(
  () => props.binding.propertyName || props.binding.propertyId || msg.value.fallbackTitle,
);
const { sessions, commitDiscrete } = useDataBindingDraft({
  nodeId: computed(() => props.nodeId),
  binding: computed(() => props.binding),
  enabled: computed(() => props.enabled),
  patchBinding: (binding) => store.patchNodeDataBinding({ nodeId: props.nodeId, binding }),
  resolveFreshBinding: () =>
    store.nodes
      .find((n) => n.id === props.nodeId)
      ?.businessData.dataBindings.find((b) => b.id === props.binding.id) ?? null,
});
type FieldSpec = {
  field: DataBindingDraftField;
  label: string;
  type?: string;
  min?: number;
  step?: number;
  wide?: boolean;
};
const formatFields = computed<FieldSpec[]>(() => [
  { field: "propertyName", label: msg.value.propertyName },
  { field: "fontSize", label: msg.value.fontSize, type: "number", min: 8, step: 1 },
  { field: "fill", label: msg.value.color, type: "color" },
]);
const formatExtras = computed<FieldSpec[]>(() => [
  { field: "x", label: "X", type: "number" },
  { field: "y", label: "Y", type: "number" },
  { field: "fontFamily", label: msg.value.fontFamily, wide: true },
  { field: "unit", label: msg.value.unit },
  { field: "precision", label: msg.value.precision, type: "number", min: 0, step: 1 },
  { field: "prefix", label: msg.value.prefix },
  { field: "suffix", label: msg.value.suffix },
]);
</script>

<template>
  <section class="ek-binding-card" :class="ui.card" :aria-label="title">
    <div class="ek-binding-heading">
      <Button type="button" size="sm" variant="ghost" @click="onBack">{{ msg.back }}</Button>
      <span class="ek-point-name" :title="owner">{{ owner }}</span>
    </div>
    <label class="block">
      <div :class="ui.fieldLabel">{{ uiRuntime.messages.dataBindings.selectProperty }}</div>
      <select
        ref="picker"
        :class="ui.select"
        :aria-label="uiRuntime.messages.dataBindings.selectProperty"
        :disabled="!enabled || !fields.length"
        :value="binding.propertyId"
        @change="onChangeField(($event.target as HTMLSelectElement).value)"
      >
        <option
          v-if="!fields.some((field) => field.key === binding.propertyId)"
          :value="binding.propertyId"
          disabled
        >
          {{ binding.propertyId || uiRuntime.messages.dataBindings.selectProperty }}
        </option>

        <option
          v-for="field in fields"
          :key="field.key"
          :value="field.key"
          :disabled="occupied.has(field.key)"
        >
          {{ field.label }} · {{ field.sample
          }}{{ occupied.has(field.key) ? " · " + msg.attached : "" }}
        </option>
      </select></label
    >
    <div class="ek-binding-fields">
      <template v-for="spec in formatFields" :key="spec.field">
        <label class="block" :class="spec.wide ? 'ek-binding-field-wide' : ''">
          <div :class="ui.fieldLabel">{{ spec.label }}</div>
          <input
            :ref="spec.type === 'color' ? sessions[spec.field].colorInputRef : undefined"
            :class="spec.type === 'color' ? ui.inputCompact : ui.input"
            :aria-label="spec.label"
            :type="spec.type ?? 'text'"
            :min="spec.min"
            :step="spec.step"
            :disabled="!enabled"
            :value="sessions[spec.field].value.value"
            @input="
              spec.type !== 'color' &&
              sessions[spec.field].onInput(($event.target as HTMLInputElement).value)
            "
            @blur="spec.type !== 'color' && sessions[spec.field].onBlur()"
            @keydown="spec.type !== 'color' && sessions[spec.field].onKeydown($event)"
          />
        </label>

        <label v-if="spec.field === 'propertyName'" class="ek-point-switch">
          <input
            type="checkbox"
            :aria-label="msg.showLabel"
            :disabled="!enabled"
            :checked="binding.format.showLabel !== false"
            @change="commitDiscrete('showLabel', ($event.target as HTMLInputElement).checked)"
          />
          {{ msg.showLabel }}
        </label>
      </template>
    </div>
    <label :class="ui.rowCard"
      >{{ msg.visible }}
      <input
        type="checkbox"
        :aria-label="msg.visible"
        :disabled="!enabled"
        :checked="binding.relativeVisual.visible"
        @change="commitDiscrete('visible', ($event.target as HTMLInputElement).checked)"
      />
    </label>
    <details>
      <summary class="ek-point-more">{{ msg.more }}</summary>
      <div class="ek-binding-fields">
        <label
          v-for="spec in formatExtras"
          :key="spec.field"
          class="block"
          :class="spec.wide ? 'ek-binding-field-wide' : ''"
        >
          <div :class="ui.fieldLabel">{{ spec.label }}</div>
          <input
            :ref="spec.type === 'color' ? sessions[spec.field].colorInputRef : undefined"
            :class="spec.type === 'color' ? ui.inputCompact : ui.input"
            :aria-label="spec.label"
            :type="spec.type ?? 'text'"
            :min="spec.min"
            :step="spec.step"
            :disabled="!enabled"
            :value="sessions[spec.field].value.value"
            @input="
              spec.type !== 'color' &&
              sessions[spec.field].onInput(($event.target as HTMLInputElement).value)
            "
            @blur="spec.type !== 'color' && sessions[spec.field].onBlur()"
            @keydown="spec.type !== 'color' && sessions[spec.field].onKeydown($event)"
          />
        </label>

        <label class="block">
          <div :class="ui.fieldLabel">{{ msg.align }}</div>
          <select
            :aria-label="msg.align"
            :class="ui.select"
            :disabled="!enabled"
            :value="binding.relativeVisual.align"
            @change="
              commitDiscrete(
                'align',
                ($event.target as HTMLSelectElement)
                  .value as DataBindingItem['relativeVisual']['align'],
              )
            "
          >
            <option value="left">{{ msg.alignLeft }}</option>
            <option value="center">{{ msg.alignCenter }}</option>
            <option value="right">{{ msg.alignRight }}</option>
          </select>
        </label>
      </div>
    </details>
    <Button
      type="button"
      variant="outline"
      class="ek-point-delete"
      :disabled="!enabled"
      @click="onRemove"
      >{{ msg.deletePoint }}</Button
    >
  </section>
</template>
