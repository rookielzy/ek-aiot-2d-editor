<script setup lang="ts">
import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import type {
  useDataBindingDraft,
  DataBindingDraftField,
} from "../../../composables/useDataBindingDrafts";
export type FieldSpec = {
  field: DataBindingDraftField;
  label: string;
  type?: string;
  min?: number;
  step?: number;
  wide?: boolean;
};

defineProps<{
  spec: FieldSpec;
  enabled: boolean;
  session: ReturnType<typeof useDataBindingDraft>["sessions"][DataBindingDraftField];
}>();
</script>
<template>
  <label class="block" :class="spec.wide ? 'ek-binding-field-wide' : ''">
    <div :class="ui.fieldLabel">{{ spec.label }}</div>
    <input
      :ref="spec.type === 'color' ? session.colorInputRef : undefined"
      :class="spec.type === 'color' ? ui.inputCompact : ui.input"
      :aria-label="spec.label"
      :type="spec.type ?? 'text'"
      :min="spec.min"
      :step="spec.step"
      :disabled="!enabled"
      :value="session.value.value"
      @input="spec.type !== 'color' && session.onInput(($event.target as HTMLInputElement).value)"
      @blur="spec.type !== 'color' && session.onBlur()"
      @keydown="spec.type !== 'color' && session.onKeydown($event)"
    />
  </label>
</template>
