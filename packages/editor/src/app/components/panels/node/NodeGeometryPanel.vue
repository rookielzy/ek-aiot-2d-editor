<script setup lang="ts">
import { computed } from "vue";

import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { MaterialRenderType, NodeInstance } from "../../../../types/schema";
import { useGeometryDraft } from "../../../composables/useGeometryDraft";

const props = defineProps<{
  node: NodeInstance;
  renderType: MaterialRenderType | null;
  editable: boolean;
}>();

const store = useEditorScopedStore();

function patchVisual(patch: Partial<NodeInstance["visual"]>): void {
  if (!props.editable) return;
  store.patchNodesVisual([{ id: props.node.id, patch }]);
}

function sendToBack(): void {
  if (!props.editable) return;
  store.sendSelectedToBack();
}

function sendBackward(): void {
  if (!props.editable) return;
  store.sendSelectedBackward();
}

function bringForward(): void {
  if (!props.editable) return;
  store.bringSelectedForward();
}

function bringToFront(): void {
  if (!props.editable) return;
  store.bringSelectedToFront();
}

const nodeRef = computed(() => props.node);
const renderTypeRef = computed(() => props.renderType);
const editableRef = computed(() => props.editable);

const { draft, keepRatio, onFocus, onInput, onBlur, onKeydown } = useGeometryDraft({
  node: nodeRef,
  renderType: renderTypeRef,
  editable: editableRef,
  patchVisual,
});
</script>

<template>
  <div class="pt-2 text-xs font-semibold text-slate-700">几何</div>

  <div v-if="keepRatio" class="text-xs text-slate-500">保持比例：锁定</div>

  <div class="grid grid-cols-2 gap-2">
    <label class="block">
      <div class="text-slate-600">X</div>
      <input
        class="mt-1 w-full rounded border px-2 py-1"
        type="number"
        :disabled="!editable"
        :value="draft.x"
        @focus="onFocus('x')"
        @input="onInput('x', ($event.target as HTMLInputElement).value)"
        @blur="onBlur('x')"
        @keydown="onKeydown('x', $event)"
      />
    </label>
    <label class="block">
      <div class="text-slate-600">Y</div>
      <input
        class="mt-1 w-full rounded border px-2 py-1"
        type="number"
        :disabled="!editable"
        :value="draft.y"
        @focus="onFocus('y')"
        @input="onInput('y', ($event.target as HTMLInputElement).value)"
        @blur="onBlur('y')"
        @keydown="onKeydown('y', $event)"
      />
    </label>
    <label class="block">
      <div class="text-slate-600">W</div>
      <input
        class="mt-1 w-full rounded border px-2 py-1"
        type="number"
        min="8"
        :disabled="!editable"
        :value="draft.width"
        @focus="onFocus('width')"
        @input="onInput('width', ($event.target as HTMLInputElement).value)"
        @blur="onBlur('width')"
        @keydown="onKeydown('width', $event)"
      />
    </label>
    <label class="block">
      <div class="text-slate-600">H</div>
      <input
        class="mt-1 w-full rounded border px-2 py-1"
        type="number"
        min="8"
        :disabled="!editable"
        :value="draft.height"
        @focus="onFocus('height')"
        @input="onInput('height', ($event.target as HTMLInputElement).value)"
        @blur="onBlur('height')"
        @keydown="onKeydown('height', $event)"
      />
    </label>
  </div>

  <label class="block">
    <div class="text-slate-600">角度</div>
    <input
      class="mt-1 w-full rounded border px-2 py-1"
      type="number"
      :disabled="!editable"
      :value="draft.rotation"
      @focus="onFocus('rotation')"
      @input="onInput('rotation', ($event.target as HTMLInputElement).value)"
      @blur="onBlur('rotation')"
      @keydown="onKeydown('rotation', $event)"
    />
  </label>

  <div class="pt-2 text-xs font-semibold text-slate-700">图层</div>

  <div class="grid grid-cols-2 gap-2">
    <button
      type="button"
      class="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      :disabled="!editable"
      @click="sendToBack"
    >
      置底
    </button>
    <button
      type="button"
      class="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      :disabled="!editable"
      @click="sendBackward"
    >
      下移
    </button>
    <button
      type="button"
      class="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      :disabled="!editable"
      @click="bringForward"
    >
      上移
    </button>
    <button
      type="button"
      class="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      :disabled="!editable"
      @click="bringToFront"
    >
      置顶
    </button>
  </div>

  <div class="pt-2 text-[11px] text-slate-500">置顶/置底按当前渲染顺序处理层级</div>
  <div class="pt-2 text-[11px] text-slate-500">上移/下移：按当前渲染顺序相邻交换</div>
</template>
