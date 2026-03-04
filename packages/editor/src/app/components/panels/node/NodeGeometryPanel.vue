<script setup lang="ts">
import { computed } from "vue";

import { useEditorStore } from "../../../../stores/editor.store";
import type { MaterialRenderType, NodeInstance } from "../../../../types/schema";
import { useGeometryDraft } from "../../../composables/useGeometryDraft";

const props = defineProps<{
  node: NodeInstance;
  renderType: MaterialRenderType | null;
}>();

const store = useEditorStore();

function patchVisual(patch: Partial<NodeInstance["visual"]>): void {
  store.patchNodesVisual([{ id: props.node.id, patch }]);
}

const nodeRef = computed(() => props.node);
const renderTypeRef = computed(() => props.renderType);

const { draft, keepRatio, onFocus, onInput, onBlur, onKeydown } = useGeometryDraft({
  node: nodeRef,
  renderType: renderTypeRef,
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
      :value="draft.rotation"
      @focus="onFocus('rotation')"
      @input="onInput('rotation', ($event.target as HTMLInputElement).value)"
      @blur="onBlur('rotation')"
      @keydown="onKeydown('rotation', $event)"
    />
  </label>
</template>
