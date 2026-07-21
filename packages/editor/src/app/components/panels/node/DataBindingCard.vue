<script setup lang="ts">
import { computed } from "vue";

import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import type { DataBindingItem } from "../../../../types/schema";
import { formatNumberForInput } from "../../../../utils/numberInput";
import type {
  DataBindingDraft,
  DataBindingDraftField,
} from "../../../composables/useDataBindingDrafts";

defineProps<{
  binding: DataBindingItem;
  draft: DataBindingDraft | null;
  enabled: boolean;
  onRemove: (bindingId: string) => void;
  onFocus: (bindingId: string, field: string) => void;
  onInput: (bindingId: string, field: DataBindingDraftField, raw: string) => void;
  onAlignChange: (bindingId: string, event: Event) => void;
  onVisibleChange: (bindingId: string, event: Event) => void;
  onBlur: (bindingId: string, field: DataBindingDraftField) => void;
  onKeydown: (bindingId: string, field: DataBindingDraftField, event: KeyboardEvent) => void;
}>();

const uiRuntime = useEditorUiRuntime();
const dataBindingCardMessages = computed(() => uiRuntime.messages.dataBindingCard);
</script>

<template>
  <div :class="ui.card">
    <div class="flex items-center justify-between gap-2">
      <div class="min-w-0 flex-1 truncate text-[11px] font-medium text-[var(--ek-text-primary)]">
        {{ binding.propertyName || binding.propertyId || dataBindingCardMessages.fallbackTitle }}
      </div>
      <button
        type="button"
        :class="ui.buttonDangerText"
        :disabled="!enabled"
        @click="onRemove(binding.id)"
      >
        {{ dataBindingCardMessages.remove }}
      </button>
    </div>

    <div class="mt-2 grid grid-cols-2 gap-2">
      <label class="block">
        <div :class="ui.fieldLabel">{{ dataBindingCardMessages.propertyId }}</div>
        <input
          :class="ui.input"
          type="text"
          :disabled="!enabled"
          :value="draft?.propertyId ?? binding.propertyId"
          @focus="onFocus(binding.id, 'propertyId')"
          @input="onInput(binding.id, 'propertyId', ($event.target as HTMLInputElement).value)"
          @blur="onBlur(binding.id, 'propertyId')"
          @keydown="onKeydown(binding.id, 'propertyId', $event)"
        />
      </label>
      <label class="block">
        <div :class="ui.fieldLabel">{{ dataBindingCardMessages.propertyName }}</div>
        <input
          :class="ui.input"
          type="text"
          :disabled="!enabled"
          :value="draft?.propertyName ?? binding.propertyName"
          @focus="onFocus(binding.id, 'propertyName')"
          @input="onInput(binding.id, 'propertyName', ($event.target as HTMLInputElement).value)"
          @blur="onBlur(binding.id, 'propertyName')"
          @keydown="onKeydown(binding.id, 'propertyName', $event)"
        />
      </label>
    </div>

    <div class="mt-2 grid grid-cols-2 gap-2">
      <label class="block">
        <div :class="ui.fieldLabel">X</div>
        <input
          :class="ui.input"
          type="number"
          :disabled="!enabled"
          :value="draft?.x ?? formatNumberForInput(binding.relativeVisual.x)"
          @focus="onFocus(binding.id, 'x')"
          @input="onInput(binding.id, 'x', ($event.target as HTMLInputElement).value)"
          @blur="onBlur(binding.id, 'x')"
          @keydown="onKeydown(binding.id, 'x', $event)"
        />
      </label>
      <label class="block">
        <div :class="ui.fieldLabel">Y</div>
        <input
          :class="ui.input"
          type="number"
          :disabled="!enabled"
          :value="draft?.y ?? formatNumberForInput(binding.relativeVisual.y)"
          @focus="onFocus(binding.id, 'y')"
          @input="onInput(binding.id, 'y', ($event.target as HTMLInputElement).value)"
          @blur="onBlur(binding.id, 'y')"
          @keydown="onKeydown(binding.id, 'y', $event)"
        />
      </label>
      <label class="block">
        <div :class="ui.fieldLabel">{{ dataBindingCardMessages.fontSize }}</div>
        <input
          :class="ui.input"
          type="number"
          min="8"
          step="1"
          :disabled="!enabled"
          :value="draft?.fontSize ?? formatNumberForInput(binding.relativeVisual.fontSize)"
          @focus="onFocus(binding.id, 'fontSize')"
          @input="onInput(binding.id, 'fontSize', ($event.target as HTMLInputElement).value)"
          @blur="onBlur(binding.id, 'fontSize')"
          @keydown="onKeydown(binding.id, 'fontSize', $event)"
        />
      </label>
      <label class="block">
        <div :class="ui.fieldLabel">{{ dataBindingCardMessages.align }}</div>
        <select
          :class="ui.select"
          :disabled="!enabled"
          :value="draft?.align ?? binding.relativeVisual.align"
          @focus="onFocus(binding.id, 'align')"
          @change="onAlignChange(binding.id, $event)"
        >
          <option value="left">{{ dataBindingCardMessages.alignLeft }}</option>
          <option value="center">{{ dataBindingCardMessages.alignCenter }}</option>
          <option value="right">{{ dataBindingCardMessages.alignRight }}</option>
        </select>
      </label>
    </div>

    <div class="mt-2 grid grid-cols-2 gap-2">
      <label class="block">
        <div :class="ui.fieldLabel">{{ dataBindingCardMessages.color }}</div>
        <input
          :class="ui.inputCompact"
          type="color"
          :disabled="!enabled"
          :value="draft?.fill ?? binding.relativeVisual.fill"
          @focus="onFocus(binding.id, 'fill')"
          @input="onInput(binding.id, 'fill', ($event.target as HTMLInputElement).value)"
          @blur="onBlur(binding.id, 'fill')"
          @keydown="onKeydown(binding.id, 'fill', $event)"
        />
      </label>
      <label :class="ui.rowCard">
        <div :class="ui.fieldLabel">{{ dataBindingCardMessages.visible }}</div>
        <input
          type="checkbox"
          :disabled="!enabled"
          :checked="draft?.visible ?? binding.relativeVisual.visible"
          @focus="onFocus(binding.id, 'visible')"
          @change="onVisibleChange(binding.id, $event)"
        />
      </label>
    </div>

    <label class="mt-2 block">
      <div :class="ui.fieldLabel">{{ dataBindingCardMessages.fontFamily }}</div>
      <input
        :class="ui.input"
        type="text"
        :disabled="!enabled"
        :value="draft?.fontFamily ?? binding.relativeVisual.fontFamily"
        @focus="onFocus(binding.id, 'fontFamily')"
        @input="onInput(binding.id, 'fontFamily', ($event.target as HTMLInputElement).value)"
        @blur="onBlur(binding.id, 'fontFamily')"
        @keydown="onKeydown(binding.id, 'fontFamily', $event)"
      />
    </label>

    <div class="mt-2 grid grid-cols-2 gap-2">
      <label class="block">
        <div :class="ui.fieldLabel">{{ dataBindingCardMessages.unit }}</div>
        <input
          :class="ui.input"
          type="text"
          :disabled="!enabled"
          :value="draft?.unit ?? binding.format.unit"
          @focus="onFocus(binding.id, 'unit')"
          @input="onInput(binding.id, 'unit', ($event.target as HTMLInputElement).value)"
          @blur="onBlur(binding.id, 'unit')"
          @keydown="onKeydown(binding.id, 'unit', $event)"
        />
      </label>
      <label class="block">
        <div :class="ui.fieldLabel">{{ dataBindingCardMessages.precision }}</div>
        <input
          :class="ui.input"
          type="number"
          min="0"
          step="1"
          :disabled="!enabled"
          :value="draft?.precision ?? formatNumberForInput(binding.format.precision)"
          @focus="onFocus(binding.id, 'precision')"
          @input="onInput(binding.id, 'precision', ($event.target as HTMLInputElement).value)"
          @blur="onBlur(binding.id, 'precision')"
          @keydown="onKeydown(binding.id, 'precision', $event)"
        />
      </label>
    </div>

    <div class="mt-2 grid grid-cols-2 gap-2">
      <label class="block">
        <div :class="ui.fieldLabel">{{ dataBindingCardMessages.prefix }}</div>
        <input
          :class="ui.input"
          type="text"
          :disabled="!enabled"
          :value="draft?.prefix ?? binding.format.prefix ?? ''"
          @focus="onFocus(binding.id, 'prefix')"
          @input="onInput(binding.id, 'prefix', ($event.target as HTMLInputElement).value)"
          @blur="onBlur(binding.id, 'prefix')"
          @keydown="onKeydown(binding.id, 'prefix', $event)"
        />
      </label>
      <label class="block">
        <div :class="ui.fieldLabel">{{ dataBindingCardMessages.suffix }}</div>
        <input
          :class="ui.input"
          type="text"
          :disabled="!enabled"
          :value="draft?.suffix ?? binding.format.suffix ?? ''"
          @focus="onFocus(binding.id, 'suffix')"
          @input="onInput(binding.id, 'suffix', ($event.target as HTMLInputElement).value)"
          @blur="onBlur(binding.id, 'suffix')"
          @keydown="onKeydown(binding.id, 'suffix', $event)"
        />
      </label>
    </div>
  </div>
</template>
