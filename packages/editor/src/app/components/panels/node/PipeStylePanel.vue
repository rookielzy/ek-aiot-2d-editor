<script setup lang="ts">
import { computed, ref, watch } from "vue";

import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { NodeInstance, PipeFlowControlValue } from "../../../../types/schema";
import { parseFiniteNumber } from "../../../../utils/numberInput";

const props = defineProps<{
  node: NodeInstance;
  editable: boolean;
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const pipeStyleMessages = computed(() => uiRuntime.messages.pipeStyle);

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
const speedMode = computed(() =>
  pipeGeometry.value?.flowSpeedMode === "value" ? "value" : "fixed",
);
const directionConfigEnabled = computed(
  () => Boolean(pipeGeometry.value) && flowEnabled.value && props.editable,
);

type FlowDraftField = "bindingKey" | "activeValues" | "reverseValues";
type SpeedDraftField = "speed" | "speedBindingKey";

const flowBindingKeyDraft = ref("");
const flowActiveValuesDraft = ref("");
const flowReverseValuesDraft = ref("");
const flowEditingField = ref<FlowDraftField | null>(null);

const flowSpeedDraft = ref("");
const flowSpeedBindingKeyDraft = ref("");
const speedEditingField = ref<SpeedDraftField | null>(null);

function formatFlowValueList(values: PipeFlowControlValue[] | undefined): string {
  if (!values || values.length === 0) return "";
  return values.map((value) => String(value)).join(", ");
}

function formatFlowSpeed(value: number | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "";
  return String(value);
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

function syncSpeedDraftFromNode(): void {
  const geometry = pipeGeometry.value;
  if (!geometry) {
    flowSpeedDraft.value = "";
    flowSpeedBindingKeyDraft.value = "";
    return;
  }

  flowSpeedDraft.value = formatFlowSpeed(geometry.flowSpeed);
  flowSpeedBindingKeyDraft.value = geometry.flowSpeedBindingKey ?? "";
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

function patchFlowSpeedMode(event: Event): void {
  if (!directionConfigEnabled.value) return;
  const raw = (event.target as HTMLSelectElement).value;
  const flowSpeedMode = raw === "value" ? "value" : "fixed";
  store.patchPipeGeometryStyle({
    id: props.node.id,
    patch: { flowSpeedMode },
  });
}

function commitFlowSpeed(): void {
  if (!directionConfigEnabled.value) return;
  const trimmed = flowSpeedDraft.value.trim();
  if (trimmed.length === 0) {
    store.patchPipeGeometryStyle({ id: props.node.id, patch: { flowSpeed: undefined } });
    return;
  }

  const value = parseFiniteNumber(trimmed);
  if (value === null) {
    syncSpeedDraftFromNode();
    return;
  }
  store.patchPipeGeometryStyle({ id: props.node.id, patch: { flowSpeed: value } });
}

function commitFlowSpeedBindingKey(): void {
  if (!directionConfigEnabled.value) return;
  if (speedMode.value !== "value") return;
  store.patchPipeGeometryStyle({
    id: props.node.id,
    patch: { flowSpeedBindingKey: flowSpeedBindingKeyDraft.value },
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

function onSpeedFocus(field: SpeedDraftField): void {
  speedEditingField.value = field;
}

function onSpeedInput(field: SpeedDraftField, raw: string): void {
  if (field === "speed") flowSpeedDraft.value = raw;
  if (field === "speedBindingKey") flowSpeedBindingKeyDraft.value = raw;
}

function onSpeedBlur(field: SpeedDraftField): void {
  speedEditingField.value = null;
  if (!directionConfigEnabled.value) {
    syncSpeedDraftFromNode();
    return;
  }

  if (field === "speed") commitFlowSpeed();
  if (field === "speedBindingKey") commitFlowSpeedBindingKey();
}

function onSpeedKeydown(_field: SpeedDraftField, event: KeyboardEvent): void {
  if (event.key === "Enter") {
    if (event.cancelable) event.preventDefault();
    const target = event.target;
    if (target instanceof HTMLInputElement) target.blur();
    return;
  }

  if (event.key === "Escape") {
    if (event.cancelable) event.preventDefault();
    syncSpeedDraftFromNode();
  }
}

watch(
  () => props.node.id,
  () => {
    flowEditingField.value = null;
    speedEditingField.value = null;
    syncFlowDraftFromNode();
    syncSpeedDraftFromNode();
  },
  { immediate: true },
);

watch(
  () => props.node,
  () => {
    if (flowEditingField.value !== null || speedEditingField.value !== null) return;
    syncFlowDraftFromNode();
    syncSpeedDraftFromNode();
  },
);

watch(
  () => props.editable,
  (editable) => {
    if (editable) return;
    flowEditingField.value = null;
    speedEditingField.value = null;
    syncFlowDraftFromNode();
    syncSpeedDraftFromNode();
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
  <div :class="ui.sectionTitle">{{ pipeStyleMessages.title }}</div>

  <label class="block">
    <div :class="ui.fieldLabel">{{ pipeStyleMessages.color }}</div>
    <input
      :class="ui.inputCompact"
      type="color"
      :disabled="!editable"
      :value="node.visual.stroke"
      @input="patchStroke"
    />
  </label>

  <label class="block">
    <div :class="ui.fieldLabel">{{ pipeStyleMessages.strokeWidth }}</div>
    <input
      :class="ui.input"
      type="number"
      min="1"
      max="16"
      step="1"
      :disabled="!editable"
      :value="node.visual.strokeWidth"
      @input="patchStrokeWidth"
    />
  </label>

  <label :class="ui.rowCard">
    <div :class="ui.fieldLabel">{{ pipeStyleMessages.dashed }}</div>
    <input
      type="checkbox"
      :disabled="!editable || !pipeGeometry"
      :checked="dashed"
      @change="patchDashed"
    />
  </label>

  <label :class="ui.rowCard">
    <div :class="ui.fieldLabel">{{ pipeStyleMessages.rounded }}</div>
    <input
      type="checkbox"
      :disabled="!editable || !pipeGeometry"
      :checked="rounded"
      @change="patchRounded"
    />
  </label>

  <label :class="ui.rowCard">
    <div :class="ui.fieldLabel">{{ pipeStyleMessages.arrowStart }}</div>
    <input
      type="checkbox"
      :disabled="!editable || !pipeGeometry"
      :checked="arrowStart"
      @change="patchArrowStart"
    />
  </label>

  <label :class="ui.rowCard">
    <div :class="ui.fieldLabel">{{ pipeStyleMessages.arrowEnd }}</div>
    <input
      type="checkbox"
      :disabled="!editable || !pipeGeometry"
      :checked="arrowEnd"
      @change="patchArrowEnd"
    />
  </label>

  <label :class="ui.rowCard">
    <div :class="ui.fieldLabel">{{ pipeStyleMessages.flowEnabled }}</div>
    <input
      type="checkbox"
      :disabled="!editable || !pipeGeometry"
      :checked="flowEnabled"
      @change="patchFlowEnabled"
    />
  </label>

  <div :class="[ui.card, !directionConfigEnabled ? 'opacity-60' : '']">
    <div :class="ui.fieldLabel">{{ pipeStyleMessages.directionControl }}</div>

    <div v-if="!flowEnabled" class="mt-1" :class="ui.helperText">
      {{ pipeStyleMessages.enableFlowHint }}
    </div>
    <div v-else class="mt-1" :class="ui.helperText">
      {{ pipeStyleMessages.directionHint }}
    </div>

    <label class="mt-2 block">
      <div :class="ui.fieldLabel">{{ pipeStyleMessages.bindingKey }}</div>
      <input
        :class="ui.input"
        type="text"
        :placeholder="pipeStyleMessages.bindingKeyPlaceholder"
        :disabled="!directionConfigEnabled"
        :value="flowBindingKeyDraft"
        @focus="onFlowFocus('bindingKey')"
        @input="onFlowInput('bindingKey', ($event.target as HTMLInputElement).value)"
        @blur="onFlowBlur('bindingKey')"
        @keydown="onFlowKeydown('bindingKey', $event)"
      />
    </label>

    <label class="mt-2 block">
      <div :class="ui.fieldLabel">{{ pipeStyleMessages.forwardValues }}</div>
      <input
        :class="ui.input"
        type="text"
        :placeholder="pipeStyleMessages.forwardValuesPlaceholder"
        :disabled="!directionConfigEnabled"
        :value="flowActiveValuesDraft"
        @focus="onFlowFocus('activeValues')"
        @input="onFlowInput('activeValues', ($event.target as HTMLInputElement).value)"
        @blur="onFlowBlur('activeValues')"
        @keydown="onFlowKeydown('activeValues', $event)"
      />
    </label>

    <label class="mt-2 block">
      <div :class="ui.fieldLabel">{{ pipeStyleMessages.reverseValues }}</div>
      <input
        :class="ui.input"
        type="text"
        :placeholder="pipeStyleMessages.reverseValuesPlaceholder"
        :disabled="!directionConfigEnabled"
        :value="flowReverseValuesDraft"
        @focus="onFlowFocus('reverseValues')"
        @input="onFlowInput('reverseValues', ($event.target as HTMLInputElement).value)"
        @blur="onFlowBlur('reverseValues')"
        @keydown="onFlowKeydown('reverseValues', $event)"
      />
    </label>
  </div>

  <div :class="['mt-2', ui.card, !directionConfigEnabled ? 'opacity-60' : '']">
    <div :class="ui.fieldLabel">{{ pipeStyleMessages.speedMapping }}</div>

    <div v-if="!flowEnabled" class="mt-1" :class="ui.helperText">
      {{ pipeStyleMessages.enableFlowHint }}
    </div>
    <div v-else class="mt-1" :class="ui.helperText">
      {{ pipeStyleMessages.speedHint }}
    </div>

    <label class="mt-2 block">
      <div :class="ui.fieldLabel">{{ pipeStyleMessages.speedMode }}</div>
      <select
        :class="ui.select"
        :disabled="!directionConfigEnabled"
        :value="speedMode"
        @change="patchFlowSpeedMode"
      >
        <option value="fixed">{{ pipeStyleMessages.speedModeFixed }}</option>
        <option value="value">{{ pipeStyleMessages.speedModeValue }}</option>
      </select>
    </label>

    <label class="mt-2 block">
      <div :class="ui.fieldLabel">
        {{ speedMode === "value" ? pipeStyleMessages.maxSpeedLabel : pipeStyleMessages.speedLabel }}
      </div>
      <input
        :class="ui.input"
        type="number"
        min="0"
        max="2000"
        step="1"
        :disabled="!directionConfigEnabled"
        :value="flowSpeedDraft"
        @focus="onSpeedFocus('speed')"
        @input="onSpeedInput('speed', ($event.target as HTMLInputElement).value)"
        @blur="onSpeedBlur('speed')"
        @keydown="onSpeedKeydown('speed', $event)"
      />
      <div class="mt-1" :class="ui.helperText">{{ pipeStyleMessages.speedValueHint }}</div>
    </label>

    <label class="mt-2 block">
      <div :class="ui.fieldLabel">{{ pipeStyleMessages.speedBindingKey }}</div>
      <input
        :class="ui.input"
        type="text"
        :placeholder="pipeStyleMessages.speedBindingKeyPlaceholder"
        :disabled="!directionConfigEnabled || speedMode !== 'value'"
        :value="flowSpeedBindingKeyDraft"
        @focus="onSpeedFocus('speedBindingKey')"
        @input="onSpeedInput('speedBindingKey', ($event.target as HTMLInputElement).value)"
        @blur="onSpeedBlur('speedBindingKey')"
        @keydown="onSpeedKeydown('speedBindingKey', $event)"
      />
      <div v-if="speedMode !== 'value'" class="mt-1" :class="ui.helperText">
        {{ pipeStyleMessages.speedBindingKeyHint }}
      </div>
    </label>
  </div>
</template>
