<script setup lang="ts">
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
  onBlur: (bindingId: string) => void;
  onKeydown: (bindingId: string, event: KeyboardEvent) => void;
}>();
</script>

<template>
  <div class="rounded border p-2">
    <div class="flex items-center justify-between gap-2">
      <div class="min-w-0 flex-1 truncate text-[11px] font-medium text-slate-700">
        {{ binding.propertyName || binding.propertyId || "测点" }}
      </div>
      <button
        type="button"
        class="text-[11px] font-medium text-rose-600 hover:text-rose-700 disabled:text-slate-400"
        :disabled="!enabled"
        @click="onRemove(binding.id)"
      >
        删除
      </button>
    </div>

    <div class="mt-2 grid grid-cols-2 gap-2">
      <label class="block">
        <div class="text-slate-600">测点标识</div>
        <input
          class="mt-1 w-full rounded border px-2 py-1"
          type="text"
          :disabled="!enabled"
          :value="draft?.propertyId ?? binding.propertyId"
          @focus="onFocus(binding.id, 'propertyId')"
          @input="onInput(binding.id, 'propertyId', ($event.target as HTMLInputElement).value)"
          @blur="onBlur(binding.id)"
          @keydown="onKeydown(binding.id, $event)"
        />
      </label>
      <label class="block">
        <div class="text-slate-600">测点名称</div>
        <input
          class="mt-1 w-full rounded border px-2 py-1"
          type="text"
          :disabled="!enabled"
          :value="draft?.propertyName ?? binding.propertyName"
          @focus="onFocus(binding.id, 'propertyName')"
          @input="onInput(binding.id, 'propertyName', ($event.target as HTMLInputElement).value)"
          @blur="onBlur(binding.id)"
          @keydown="onKeydown(binding.id, $event)"
        />
      </label>
    </div>

    <div class="mt-2 grid grid-cols-2 gap-2">
      <label class="block">
        <div class="text-slate-600">X</div>
        <input
          class="mt-1 w-full rounded border px-2 py-1"
          type="number"
          :disabled="!enabled"
          :value="draft?.x ?? formatNumberForInput(binding.relativeVisual.x)"
          @focus="onFocus(binding.id, 'x')"
          @input="onInput(binding.id, 'x', ($event.target as HTMLInputElement).value)"
          @blur="onBlur(binding.id)"
          @keydown="onKeydown(binding.id, $event)"
        />
      </label>
      <label class="block">
        <div class="text-slate-600">Y</div>
        <input
          class="mt-1 w-full rounded border px-2 py-1"
          type="number"
          :disabled="!enabled"
          :value="draft?.y ?? formatNumberForInput(binding.relativeVisual.y)"
          @focus="onFocus(binding.id, 'y')"
          @input="onInput(binding.id, 'y', ($event.target as HTMLInputElement).value)"
          @blur="onBlur(binding.id)"
          @keydown="onKeydown(binding.id, $event)"
        />
      </label>
      <label class="block">
        <div class="text-slate-600">字号</div>
        <input
          class="mt-1 w-full rounded border px-2 py-1"
          type="number"
          min="8"
          step="1"
          :disabled="!enabled"
          :value="draft?.fontSize ?? formatNumberForInput(binding.relativeVisual.fontSize)"
          @focus="onFocus(binding.id, 'fontSize')"
          @input="onInput(binding.id, 'fontSize', ($event.target as HTMLInputElement).value)"
          @blur="onBlur(binding.id)"
          @keydown="onKeydown(binding.id, $event)"
        />
      </label>
      <label class="block">
        <div class="text-slate-600">对齐</div>
        <select
          class="mt-1 w-full rounded border px-2 py-1"
          :disabled="!enabled"
          :value="draft?.align ?? binding.relativeVisual.align"
          @focus="onFocus(binding.id, 'align')"
          @change="onAlignChange(binding.id, $event)"
          @blur="onBlur(binding.id)"
          @keydown="onKeydown(binding.id, $event)"
        >
          <option value="left">左</option>
          <option value="center">中</option>
          <option value="right">右</option>
        </select>
      </label>
    </div>

    <div class="mt-2 grid grid-cols-2 gap-2">
      <label class="block">
        <div class="text-slate-600">颜色</div>
        <input
          class="mt-1 h-8 w-full rounded border px-2 py-1"
          type="color"
          :disabled="!enabled"
          :value="draft?.fill ?? binding.relativeVisual.fill"
          @focus="onFocus(binding.id, 'fill')"
          @input="onInput(binding.id, 'fill', ($event.target as HTMLInputElement).value)"
          @blur="onBlur(binding.id)"
          @keydown="onKeydown(binding.id, $event)"
        />
      </label>
      <label class="flex items-center justify-between rounded border p-2">
        <div class="text-slate-600">显示</div>
        <input
          type="checkbox"
          :disabled="!enabled"
          :checked="draft?.visible ?? binding.relativeVisual.visible"
          @focus="onFocus(binding.id, 'visible')"
          @change="onVisibleChange(binding.id, $event)"
          @blur="onBlur(binding.id)"
          @keydown="onKeydown(binding.id, $event)"
        />
      </label>
    </div>

    <label class="mt-2 block">
      <div class="text-slate-600">字体</div>
      <input
        class="mt-1 w-full rounded border px-2 py-1"
        type="text"
        :disabled="!enabled"
        :value="draft?.fontFamily ?? binding.relativeVisual.fontFamily"
        @focus="onFocus(binding.id, 'fontFamily')"
        @input="onInput(binding.id, 'fontFamily', ($event.target as HTMLInputElement).value)"
        @blur="onBlur(binding.id)"
        @keydown="onKeydown(binding.id, $event)"
      />
    </label>

    <div class="mt-2 grid grid-cols-2 gap-2">
      <label class="block">
        <div class="text-slate-600">单位</div>
        <input
          class="mt-1 w-full rounded border px-2 py-1"
          type="text"
          :disabled="!enabled"
          :value="draft?.unit ?? binding.format.unit"
          @focus="onFocus(binding.id, 'unit')"
          @input="onInput(binding.id, 'unit', ($event.target as HTMLInputElement).value)"
          @blur="onBlur(binding.id)"
          @keydown="onKeydown(binding.id, $event)"
        />
      </label>
      <label class="block">
        <div class="text-slate-600">精度</div>
        <input
          class="mt-1 w-full rounded border px-2 py-1"
          type="number"
          min="0"
          step="1"
          :disabled="!enabled"
          :value="draft?.precision ?? formatNumberForInput(binding.format.precision)"
          @focus="onFocus(binding.id, 'precision')"
          @input="onInput(binding.id, 'precision', ($event.target as HTMLInputElement).value)"
          @blur="onBlur(binding.id)"
          @keydown="onKeydown(binding.id, $event)"
        />
      </label>
    </div>

    <div class="mt-2 grid grid-cols-2 gap-2">
      <label class="block">
        <div class="text-slate-600">前缀</div>
        <input
          class="mt-1 w-full rounded border px-2 py-1"
          type="text"
          :disabled="!enabled"
          :value="draft?.prefix ?? binding.format.prefix ?? ''"
          @focus="onFocus(binding.id, 'prefix')"
          @input="onInput(binding.id, 'prefix', ($event.target as HTMLInputElement).value)"
          @blur="onBlur(binding.id)"
          @keydown="onKeydown(binding.id, $event)"
        />
      </label>
      <label class="block">
        <div class="text-slate-600">后缀</div>
        <input
          class="mt-1 w-full rounded border px-2 py-1"
          type="text"
          :disabled="!enabled"
          :value="draft?.suffix ?? binding.format.suffix ?? ''"
          @focus="onFocus(binding.id, 'suffix')"
          @input="onInput(binding.id, 'suffix', ($event.target as HTMLInputElement).value)"
          @blur="onBlur(binding.id)"
          @keydown="onKeydown(binding.id, $event)"
        />
      </label>
    </div>
  </div>
</template>
