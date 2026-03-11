<script setup lang="ts">
import { computed } from "vue";

import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { MaterialRenderType, NodeInstance } from "../../../../types/schema";

const props = defineProps<{
  node: NodeInstance;
  renderType: MaterialRenderType | null;
  editable: boolean;
}>();

const store = useEditorScopedStore();

const canEditFill = computed(() => {
  const renderType = props.renderType;
  return (
    renderType === "rect" ||
    renderType === "circle" ||
    renderType === "polygon" ||
    renderType === "text"
  );
});

const canEditStroke = computed(() => {
  const renderType = props.renderType;
  return renderType === "rect" || renderType === "circle" || renderType === "polygon";
});

const borderEnabled = computed(() => props.node.visual.strokeWidth > 0);

const DEFAULT_BORDER_WIDTH = 2;

function patchVisual(patch: Partial<NodeInstance["visual"]>): void {
  if (!props.editable) return;
  store.patchNodesVisual([{ id: props.node.id, patch }]);
}

function onFillChange(event: Event): void {
  const fill = (event.target as HTMLInputElement).value;
  patchVisual({ fill });
}

function onStrokeChange(event: Event): void {
  const stroke = (event.target as HTMLInputElement).value;
  const patch: Partial<NodeInstance["visual"]> = { stroke };
  if (props.node.visual.strokeWidth <= 0) patch.strokeWidth = DEFAULT_BORDER_WIDTH;
  patchVisual(patch);
}

function onBorderEnabledChange(event: Event): void {
  const enabled = (event.target as HTMLInputElement).checked;
  patchVisual({ strokeWidth: enabled ? DEFAULT_BORDER_WIDTH : 0 });
}

function onVisibleChange(event: Event): void {
  const visible = (event.target as HTMLInputElement).checked;
  patchVisual({ visible });
}

function onOpacityInput(event: Event): void {
  const opacity = Number((event.target as HTMLInputElement).value);
  patchVisual({ opacity });
}
</script>

<template>
  <div class="text-xs font-semibold text-slate-700">外观</div>

  <label v-if="canEditFill" class="block">
    <div class="text-slate-600">填充</div>
    <input
      class="mt-1 h-8 w-full rounded border px-2 py-1"
      type="color"
      :disabled="!editable"
      :value="node.visual.fill"
      @input="onFillChange"
    />
  </label>

  <div v-if="canEditStroke" class="rounded border p-2">
    <label class="flex items-center justify-between">
      <div class="text-slate-600">边框</div>
      <input
        type="checkbox"
        :disabled="!editable"
        :checked="borderEnabled"
        @change="onBorderEnabledChange"
      />
    </label>

    <label class="mt-2 block">
      <div class="text-slate-600">边框色</div>
      <input
        class="mt-1 h-8 w-full rounded border px-2 py-1"
        type="color"
        :disabled="!editable"
        :value="node.visual.stroke"
        @input="onStrokeChange"
      />
    </label>
  </div>

  <label class="flex items-center justify-between rounded border p-2">
    <div class="text-slate-600">显示</div>
    <input
      type="checkbox"
      :disabled="!editable"
      :checked="node.visual.visible"
      @change="onVisibleChange"
    />
  </label>

  <label class="block">
    <div class="text-slate-600">透明度</div>
    <input
      class="mt-1 w-full rounded border px-2 py-1"
      type="number"
      min="0"
      max="1"
      step="0.05"
      :disabled="!editable"
      :value="node.visual.opacity"
      @input="onOpacityInput"
    />
  </label>
</template>
