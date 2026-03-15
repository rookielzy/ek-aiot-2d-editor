<script setup lang="ts">
import { computed, ref, watch } from "vue";

import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { NodeInstance, PipeFlowControlValue } from "../../../../types/schema";
import { parseFiniteNumber } from "../../../../utils/numberInput";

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
const directionConfigEnabled = computed(
  () => Boolean(pipeGeometry.value) && flowEnabled.value && props.editable,
);

type FlowDraftField = "bindingKey" | "activeValues" | "reverseValues";

const flowBindingKeyDraft = ref("");
const flowActiveValuesDraft = ref("");
const flowReverseValuesDraft = ref("");
const flowEditingField = ref<FlowDraftField | null>(null);

function formatFlowValueList(values: PipeFlowControlValue[] | undefined): string {
  if (!values || values.length === 0) return "";
  return values.map((value) => String(value)).join(", ");
}

function syncFlowDraftFromNode(): void {
  const geometry = pipeGeometry.value;
  if (!geometry) {
    flowBindingKeyDraft.value = "";
    flowActiveValuesDraft.value = "";
    flowReverseValuesDraft.value = "";
    return;
  }

  flowBindingKeyDraft.value = geometry.flowBindingKey ?? "";
  flowActiveValuesDraft.value = formatFlowValueList(geometry.flowActiveValues);
  flowReverseValuesDraft.value = formatFlowValueList(geometry.flowReverseValues);
}

function parseFlowValueList(raw: string): PipeFlowControlValue[] {
  const parts = raw
    .split(/[,，]/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

  const values: PipeFlowControlValue[] = [];
  for (const token of parts) {
    const lowered = token.toLowerCase();
    if (lowered === "true") {
      values.push(true);
      continue;
    }
    if (lowered === "false") {
      values.push(false);
      continue;
    }

    const numberValue = parseFiniteNumber(token);
    if (numberValue !== null) {
      values.push(numberValue);
      continue;
    }

    values.push(token);
  }

  return values;
}

function commitFlowBindingKey(): void {
  if (!directionConfigEnabled.value) return;
  store.patchPipeGeometryStyle({
    id: props.node.id,
    patch: { flowBindingKey: flowBindingKeyDraft.value },
  });
}

function commitFlowActiveValues(): void {
  if (!directionConfigEnabled.value) return;
  store.patchPipeGeometryStyle({
    id: props.node.id,
    patch: { flowActiveValues: parseFlowValueList(flowActiveValuesDraft.value) },
  });
}

function commitFlowReverseValues(): void {
  if (!directionConfigEnabled.value) return;
  store.patchPipeGeometryStyle({
    id: props.node.id,
    patch: { flowReverseValues: parseFlowValueList(flowReverseValuesDraft.value) },
  });
}

function onFlowFocus(field: FlowDraftField): void {
  flowEditingField.value = field;
}

function onFlowInput(field: FlowDraftField, raw: string): void {
  if (field === "bindingKey") flowBindingKeyDraft.value = raw;
  if (field === "activeValues") flowActiveValuesDraft.value = raw;
  if (field === "reverseValues") flowReverseValuesDraft.value = raw;
}

function onFlowBlur(field: FlowDraftField): void {
  flowEditingField.value = null;
  if (!directionConfigEnabled.value) {
    syncFlowDraftFromNode();
    return;
  }

  if (field === "bindingKey") commitFlowBindingKey();
  if (field === "activeValues") commitFlowActiveValues();
  if (field === "reverseValues") commitFlowReverseValues();
}

function onFlowKeydown(_field: FlowDraftField, event: KeyboardEvent): void {
  if (event.key === "Enter") {
    if (event.cancelable) event.preventDefault();
    const target = event.target;
    if (target instanceof HTMLInputElement) target.blur();
    return;
  }

  if (event.key === "Escape") {
    if (event.cancelable) event.preventDefault();
    syncFlowDraftFromNode();
  }
}

watch(
  () => props.node.id,
  () => {
    flowEditingField.value = null;
    syncFlowDraftFromNode();
  },
  { immediate: true },
);

watch(
  () => props.node,
  () => {
    if (flowEditingField.value !== null) return;
    syncFlowDraftFromNode();
  },
);

watch(
  () => props.editable,
  (editable) => {
    if (editable) return;
    flowEditingField.value = null;
    syncFlowDraftFromNode();
  },
);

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

  <div class="rounded border p-2" :class="!directionConfigEnabled ? 'opacity-60' : ''">
    <div class="text-slate-600">方向控制</div>

    <div v-if="!flowEnabled" class="mt-1 text-[11px] text-slate-500">先开启流向动画</div>
    <div v-else class="mt-1 text-[11px] text-slate-500">
      匹配规则：严格相等；reverse 优先；未配置 bindingKey 默认 forward
    </div>

    <label class="mt-2 block">
      <div class="text-slate-600">bindingKey</div>
      <input
        class="mt-1 w-full rounded border px-2 py-1"
        type="text"
        placeholder="如 CHILLER_01:flow_state"
        :disabled="!directionConfigEnabled"
        :value="flowBindingKeyDraft"
        @focus="onFlowFocus('bindingKey')"
        @input="onFlowInput('bindingKey', ($event.target as HTMLInputElement).value)"
        @blur="onFlowBlur('bindingKey')"
        @keydown="onFlowKeydown('bindingKey', $event)"
      />
    </label>

    <label class="mt-2 block">
      <div class="text-slate-600">forward values</div>
      <input
        class="mt-1 w-full rounded border px-2 py-1"
        type="text"
        placeholder="如 1,true,forward"
        :disabled="!directionConfigEnabled"
        :value="flowActiveValuesDraft"
        @focus="onFlowFocus('activeValues')"
        @input="onFlowInput('activeValues', ($event.target as HTMLInputElement).value)"
        @blur="onFlowBlur('activeValues')"
        @keydown="onFlowKeydown('activeValues', $event)"
      />
    </label>

    <label class="mt-2 block">
      <div class="text-slate-600">reverse values</div>
      <input
        class="mt-1 w-full rounded border px-2 py-1"
        type="text"
        placeholder="如 -1,reverse"
        :disabled="!directionConfigEnabled"
        :value="flowReverseValuesDraft"
        @focus="onFlowFocus('reverseValues')"
        @input="onFlowInput('reverseValues', ($event.target as HTMLInputElement).value)"
        @blur="onFlowBlur('reverseValues')"
        @keydown="onFlowKeydown('reverseValues', $event)"
      />
    </label>
  </div>
</template>
