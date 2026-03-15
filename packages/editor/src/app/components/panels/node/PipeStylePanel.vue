<script setup lang="ts">
import { computed } from "vue";

import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { NodeInstance } from "../../../../types/schema";

const props = defineProps<{
  node: NodeInstance;
  editable: boolean;
}>();

const store = useEditorScopedStore();

const pipeGeometry = computed(() => {
  const geometry = props.node.geometryData;
  if (!geometry || geometry.kind !== "pipe_path") return null;
  return geometry;
});

const dashed = computed(() => pipeGeometry.value?.dashed ?? false);
const rounded = computed(() => {
  const geometry = pipeGeometry.value;
  if (!geometry) return true;
  return geometry.cornerRadius === 0;
});
const arrowStart = computed(() => pipeGeometry.value?.arrowStart ?? false);
const arrowEnd = computed(() => pipeGeometry.value?.arrowEnd ?? false);
const flowEnabled = computed(() => pipeGeometry.value?.flowEnabled ?? false);

function patchStroke(event: Event): void {
  if (!props.editable) return;
  const stroke = (event.target as HTMLInputElement).value;
  store.patchNodesVisual([{ id: props.node.id, patch: { stroke } }]);
}

function patchStrokeWidth(event: Event): void {
  if (!props.editable) return;
  const value = Number((event.target as HTMLInputElement).value);
  if (!Number.isFinite(value)) return;
  const strokeWidth = Math.max(1, Math.min(16, value));
  store.patchNodesVisual([{ id: props.node.id, patch: { strokeWidth } }]);
}

function patchDashed(event: Event): void {
  if (!props.editable) return;
  if (!pipeGeometry.value) return;
  const dashed = (event.target as HTMLInputElement).checked;
  store.patchPipeGeometryStyle({ id: props.node.id, patch: { dashed } });
}

function patchRounded(event: Event): void {
  if (!props.editable) return;
  if (!pipeGeometry.value) return;
  const on = (event.target as HTMLInputElement).checked;
  store.patchPipeGeometryStyle({ id: props.node.id, patch: { cornerRadius: on ? 0 : 1 } });
}

function patchArrowStart(event: Event): void {
  if (!props.editable) return;
  if (!pipeGeometry.value) return;
  const arrowStart = (event.target as HTMLInputElement).checked;
  store.patchPipeGeometryStyle({ id: props.node.id, patch: { arrowStart } });
}

function patchArrowEnd(event: Event): void {
  if (!props.editable) return;
  if (!pipeGeometry.value) return;
  const arrowEnd = (event.target as HTMLInputElement).checked;
  store.patchPipeGeometryStyle({ id: props.node.id, patch: { arrowEnd } });
}

function patchFlowEnabled(event: Event): void {
  if (!props.editable) return;
  if (!pipeGeometry.value) return;
  const flowEnabled = (event.target as HTMLInputElement).checked;
  store.patchPipeGeometryStyle({ id: props.node.id, patch: { flowEnabled } });
}
</script>

<template>
  <div class="text-xs font-semibold text-slate-700">管道样式</div>

  <label class="block">
    <div class="text-slate-600">颜色</div>
    <input
      class="mt-1 h-8 w-full rounded border px-2 py-1"
      type="color"
      :disabled="!editable"
      :value="node.visual.stroke"
      @input="patchStroke"
    />
  </label>

  <label class="block">
    <div class="text-slate-600">线宽</div>
    <input
      class="mt-1 w-full rounded border px-2 py-1"
      type="number"
      min="1"
      max="16"
      step="1"
      :disabled="!editable"
      :value="node.visual.strokeWidth"
      @input="patchStrokeWidth"
    />
  </label>

  <label class="flex items-center justify-between rounded border p-2">
    <div class="text-slate-600">虚线</div>
    <input
      type="checkbox"
      :disabled="!editable || !pipeGeometry"
      :checked="dashed"
      @change="patchDashed"
    />
  </label>

  <label class="flex items-center justify-between rounded border p-2">
    <div class="text-slate-600">圆角</div>
    <input
      type="checkbox"
      :disabled="!editable || !pipeGeometry"
      :checked="rounded"
      @change="patchRounded"
    />
  </label>

  <label class="flex items-center justify-between rounded border p-2">
    <div class="text-slate-600">起点箭头</div>
    <input
      type="checkbox"
      :disabled="!editable || !pipeGeometry"
      :checked="arrowStart"
      @change="patchArrowStart"
    />
  </label>

  <label class="flex items-center justify-between rounded border p-2">
    <div class="text-slate-600">终点箭头</div>
    <input
      type="checkbox"
      :disabled="!editable || !pipeGeometry"
      :checked="arrowEnd"
      @change="patchArrowEnd"
    />
  </label>

  <label class="flex items-center justify-between rounded border p-2">
    <div class="text-slate-600">流向动画</div>
    <input
      type="checkbox"
      :disabled="!editable || !pipeGeometry"
      :checked="flowEnabled"
      @change="patchFlowEnabled"
    />
  </label>
</template>
